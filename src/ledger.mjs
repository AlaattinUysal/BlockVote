import {Contract, Interface, ZeroHash, id, isAddress, isHexString} from 'ethers';
import cfg from '../build/contract.json' with {type:'json'};
import {aggregate,check,cipherHash,decrypt,hash,json,nextRoot,nominationPayload,signatureOK,tracker,verifyBallot,verifyCandidateKey,verifyShare} from './protocol.mjs';
export const abi=cfg.abi;
const iface=new Interface(abi);
const eventArity=new Map(abi.filter(item=>item.type==='event').map(item=>[item.name,item.inputs.length]));
const natural=n=>Number.isSafeInteger(n) && n>=0;
const numeric=x=>typeof x==='bigint'?Number(x):x;
export async function readLedger(provider,ctx){
    const tip=Number(await provider.send('eth_blockNumber',[]));
    const head=await provider.getBlock(tip);
    check(head && Number((await provider.getNetwork()).chainId)===ctx.chain && (await provider.getCode(ctx.contract,tip))===cfg.runtime,'Zincir veya sözleşme kodu uyuşmuyor.');
    const records=[];
    // Tam pusulalar büyük olaylar üretir. RPC yanıtını ve aynı anda istenen başlık sayısını sınırla.
    for(let from=0;from<=tip;from+=64){
        const raw=await provider.getLogs({address:ctx.contract,fromBlock:from,toBlock:Math.min(tip,from+63)});
        const heights=[...new Set(raw.map(l=>l.blockNumber))];
        const blocks=new Map(await Promise.all(heights.map(async n=>[n,await provider.getBlock(n)])));
        for(const l of raw){
            const event=iface.parseLog(l), block=blocks.get(l.blockNumber);
            check(block?.hash===l.blockHash,'Zincir okuma sırasında değişti.');
            records.push({type:event.name,args:Array.from(event.args,numeric),height:l.blockNumber,block:l.blockHash,time:block.timestamp,tx:l.transactionHash,index:l.index});
        }
    }
    check((await provider.getBlock(tip))?.hash===head.hash,'Okunan blok zincirden ayrıldı.');
    return {version:1,chain:ctx.chain,contract:ctx.contract,tip,records};
}
export const events=(pkg,type)=>pkg.records.filter(x=>x.type===type);
export function definition(pkg){
    const [id,title,nomination,start,end]=events(pkg,'Created')[0].args;
    const candidates=[], candidateVoters=[], keys=[];
    for(const {args:[seat,voter,name,key]} of events(pkg,'Candidate')){
        candidates[seat]=name; candidateVoters[seat]=voter; keys[seat]=JSON.parse(key);
    }
    return {protocol:'BlockVote/Helios-v2-3of3',chain:pkg.chain,contract:pkg.contract,id,title,nomination,start,end,
        candidates,candidateVoters,keys,voters:events(pkg,'Registered').map(x=>x.args[0])};
}
export const context=d=>({chain:d.chain,contract:d.contract,id:d.id,digest:hash(d)});
export class Incomplete extends Error {}
function need(value,message){if(!value) throw new Incomplete(message);}
export function verify(pkg,{mode='result',anchor}={}){
    check(['open','closed','result'].includes(mode),'Doğrulama aşaması tanınmıyor.');
    check(pkg?.version===1 && natural(pkg.chain) && isAddress(pkg.contract) && Array.isArray(pkg.records),'Paket biçimi tanınmıyor.');
    need(pkg.records[0]?.type==='Created','Seçim oluşturma kaydı eksik.');
    for(const [i,r] of pkg.records.entries()){
        check(r && eventArity.has(r.type) && Array.isArray(r.args) && r.args.length===eventArity.get(r.type) &&
            natural(r.height) && natural(r.index) && natural(r.time) && isHexString(r.block,32) && isHexString(r.tx,32),
            'Kayıt '+(i+1)+': Olay veya blok bilgileri geçersiz.');
        if(r.type==='Candidate')check([0,1,2].includes(r.args[0]),'Kayıt '+(i+1)+': Aday sırası geçersiz.');
        if(r.type==='Share')check([0,1,2].includes(r.args[0]),'Kayıt '+(i+1)+': Aday katkı sırası geçersiz.');
    }
    const d=definition(pkg), ctx=context(d), seen=new Set(), voters=new Set(), candidates=new Set(), candidateKeyYs=new Set(), candidateVoters=[], spent=new Set(), banned=new Set();
    const ballots=[], shares=[], receipts=[]; let root=ZeroHash, freeze,close,total,result,previous;
    check([d.nomination,d.start,d.end].every(natural) && d.nomination<d.start && d.start<d.end,'Takvim geçersiz.');
    for(const [i,r] of pkg.records.entries()){
        try{
            check(!previous || (r.time>=previous.time && (r.height>previous.height || (r.height===previous.height && r.time===previous.time && r.block===previous.block && r.index>previous.index))),'Kayıt sırası geçersiz.');
            check(!seen.has(r.tx+':'+r.index),'Kayıt yinelendi.');seen.add(r.tx+':'+r.index);
            previous=r;
            const [a,b,c,data,sig]=r.args;
            switch(r.type){
            case 'Created': check(i===0 && r.time<d.nomination,'Başlangıç kaydı geçersiz.');break;
            case 'Registered': check(!freeze && r.time<d.nomination && !voters.has(a),'Kayıt dönemi veya yetki geçersiz.');voters.add(a);break;
            case 'Candidate':{
                check(!freeze && r.time>=d.nomination && r.time<d.start && a===candidates.size && a<3 && voters.has(b) && !candidates.has(b),'Adaylık doğrulanamadı.');
                const pub=JSON.parse(data);
                check(json(pub)===data,'Aday anahtar serileştirmesi geçersiz.');
                verifyCandidateKey(pub);
                check(!candidateKeyYs.has(pub.y),'Aday anahtarı yinelendi.');
                check(signatureOK({...ctx,digest:ZeroHash},'nominate',nominationPayload(c,pub),sig,b),'Adaylık imzası doğrulanamadı.');
                candidates.add(b);candidateKeyYs.add(pub.y);candidateVoters[a]=b;break;
            }
            case 'Frozen':
                check(!freeze && r.time>=d.start && r.time<d.end && candidates.size===3 && new Set(d.candidates).size===3 && d.keys.length===3 && new Set(d.keys.map(k=>k.y)).size===3 && json(d)===b && hash(d)===a,'Dondurulmuş tanım uyuşmuyor.');freeze=r;break;
            case 'Spoiled':
                check(freeze && !close && r.time<d.end && voters.has(a) && signatureOK(ctx,'audit',b,c,a) && !banned.has(b),'Denetim kaydı geçersiz.');banned.add(b);break;
            case 'Cast':{
                const ballot=JSON.parse(data);
                check(freeze && !close && r.time>=d.start && r.time<d.end && voters.has(a) && !spent.has(a) && !banned.has(c),'Pusula yetkisi, dönem veya sıra geçersiz.');
                check(hash(ballot)===b && json(ballot)===data && cipherHash(ballot)===c && signatureOK(ctx,'cast',b,sig,a),'Pusula özeti veya imzası geçersiz.');
                verifyBallot(d,ballot); ballots.push(ballot);spent.add(a);banned.add(c);root=nextRoot(root,a,b);receipts.push({code:tracker(ballot),tx:r.tx,height:r.height});break;
            }
            case 'Closed':
                check(freeze && !close && r.time>=d.end && a===ballots.length && b===root,'Kapanış kayıt sayısı veya sıralı özeti uyuşmuyor.');close=r;total=aggregate(d,ballots);break;
            case 'Share':{
                check(close && [0,1,2].includes(a) && !shares[a],'Katkı sırası geçersiz.');
                check(signatureOK(ctx,'share',id(b),c,candidateVoters[a]),'Aday katkı imzası geçersiz.');
                const share=JSON.parse(b);check(json(share)===b,'Aday katkı serileştirmesi geçersiz.');
                verifyShare(d,a,total,share);shares[a]=share;break;
            }
            case 'Result':
                check(close && !result,'Sonuç sırası geçersiz.');need(shares[0]&&shares[1]&&shares[2],'Aday katkısı eksik.');
                result=decrypt(d,total,shares,ballots.length);check(json(result)===a,'Yayımlanan sonuç şifreli toplamla uyuşmuyor.');break;
            default: throw Error('Bilinmeyen kayıt.');
            }
        }catch(err){if(err instanceof Incomplete)throw err;throw Error('Kayıt '+(i+1)+' ('+r.type+'): '+(err instanceof SyntaxError?'JSON biçimi geçersiz.':err.message));}
    }
    need(freeze,'Tanım henüz dondurulmadı.');
    if(mode!=='open') need(close,'Kapanış kaydı eksik.');
    if(anchor!==undefined) check(anchor && close && anchor.chain===pkg.chain && anchor.contract===pkg.contract && anchor.digest===ctx.digest && anchor.block===close.block && anchor.root===root && anchor.count===ballots.length,'Bağımsız güven kaydı eşleşmedi.');
    if(mode==='result') need(result,'Sonuç veya aday katkısı eksik.');
    return {definition:d,total,shares,result,receipts,anchor:close && {chain:d.chain,contract:d.contract,digest:ctx.digest,block:close.block,root,count:ballots.length}};
}
export async function live(provider,ctx,mode='result',anchor){
    const pkg=await readLedger(provider,ctx), checked=verify(pkg,{mode,anchor});
    const contract=new Contract(ctx.contract,abi,provider);
    const at={blockTag:pkg.tip};
    check(await contract.definition(at)===hash(checked.definition) && Number(await contract.count(at))===checked.receipts.length,'Zincir durumu ile olaylar uyuşmuyor.');
    if(checked.anchor)check(await contract.root(at)===checked.anchor.root && Number(await contract.closedBlock(at))===events(pkg,'Closed')[0].height,'Kapanış durumu uyuşmuyor.');
    return {pkg,checked};
}

