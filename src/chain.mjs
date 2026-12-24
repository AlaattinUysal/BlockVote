import {Contract,ContractFactory,JsonRpcProvider,Wallet,ZeroHash,id,randomBytes,hexlify} from 'ethers';
import cfg from '../build/contract.json' with {type:'json'};
import {context,definition,events,readLedger,verify} from './ledger.mjs';
import {check,cipherHash,contribution,decrypt,hash,json,newCandidateKey,nominationPayload,prepare,signatureOK,signing,verifyBallot,verifyCandidateKey,verifyShare} from './protocol.mjs';

export const rpc=url=>new JsonRpcProvider(url,undefined,{cacheTimeout:-1,pollingInterval:50,batchStallTime:1});
export const timestamp=async p=>Number((await p.send('eth_getBlockByNumber',['latest',false])).timestamp);
export async function advance(p,to){
    const now=await timestamp(p);
    if(to>now)await p.send('evm_increaseTime',[to-now]);
    await p.send('evm_mine',[]);
}
export async function deployed(provider,signer,{title,nomination,start,end}){
    const contract=await new ContractFactory(cfg.abi,cfg.bytecode,signer).deploy(hexlify(randomBytes(32)),title,nomination,start,end);
    await contract.waitForDeployment();
    return {chain:Number((await provider.getNetwork()).chainId),contract:await contract.getAddress()};
}
export function ledgerClient(p,ctx,signer){
    const c=new Contract(ctx.contract,cfg.abi,signer);
    const read=()=>readLedger(p,ctx);
    const tx=async (name,...args)=>{
        const response=await c[name](...args,{gasLimit:18000000});
        const receipt=await response.wait();
        return {tx:receipt.hash,height:receipt.blockNumber,gas:Number(receipt.gasUsed)};
    };
    const register=address=>tx('register',address);
    const nominate=(address,name,pub,signature)=>{verifyCandidateKey(pub);return tx('nominate',address,name,json(pub),signature);};
    const freeze=async()=>{
        const d=definition(await read());
        check(d.candidates.length===3 && d.keys.length===3 && new Set(d.keys.map(k=>k.y)).size===3,'Üç farklı aday ve şifreleme anahtarı gerekli.');
        return tx('freeze',json(d));
    };
    const cast=async(d,address,ballot,sig)=>{
        const start=performance.now();
        verifyBallot(d,ballot);
        const verified=performance.now();
        const receipt=await tx('cast',address,cipherHash(ballot),json(ballot),sig);
        return {...receipt,proofMs:verified-start,receiptMs:performance.now()-verified};
    };
    const share=async(seat,part,sig)=>{
        const {definition:d,total}=verify(await read(),{mode:'closed'});
        verifyShare(d,seat,total,part);
        check(signatureOK(context(d),'share',hash(part),sig,d.candidateVoters[seat]),'Aday katkı imzası geçersiz.');
        return tx('share',seat,json(part),sig);
    };
    const publish=async()=>{
        const {definition:d,total,shares,receipts}=verify(await read(),{mode:'closed'});
        return tx('publish',json(decrypt(d,total,shares,receipts.length)));
    };
    return {p,c,read,tx,register,nominate,freeze,cast,share,publish};
}
export async function nomination(client,d,wallet,name,key=newCandidateKey()){
    const sig=await wallet.signMessage(signing({...context(d),digest:ZeroHash},'nominate',nominationPayload(name,key.public)));
    await client.nominate(wallet.address,name,key.public,sig);
    return key;
}
export async function signedShare(d,wallet,seat,secret,total){
    const part=contribution(secret,total);
    return {seat,part,sig:await wallet.signMessage(signing(context(d),'share',hash(part)))};
}
export async function signedVote(d,wallet,index){
    const prepared=prepare(d,index);
    return {...prepared,sig:await wallet.signMessage(signing(context(d),'cast',hash(prepared.ballot)))};
}
export const fiction=['Deniz Arın','Ekin Yalın','Meriç Işık'];
export async function fixture(p,signer,n=5,days=1){
    const now=await timestamp(p), schedule={title:'BlockVote • Başkanlık Seçimi',nomination:now+3600,start:now+7200,end:now+7200+days*86400};
    const ctx=await deployed(p,signer,schedule), client=ledgerClient(p,ctx,signer);
    const voters=Array.from({length:Math.max(3,n)},()=>new Wallet(hexlify(randomBytes(32))));
    for(const voter of voters)await client.register(voter.address);
    await advance(p,schedule.nomination);
    const prep=definition(await client.read()), candidates=[];
    for(const [seat,name] of fiction.entries()){
        const key=await nomination(client,prep,voters[seat],name);
        candidates.push({seat,wallet:voters[seat],name,secret:key.secret,public:key.public});
    }
    await advance(p,schedule.start);await client.freeze();
    return {ctx,client,voters,candidates,d:definition(await client.read())};
}

