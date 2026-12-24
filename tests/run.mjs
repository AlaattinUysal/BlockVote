import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {additionalChecks,testClosingBlock} from './accuracy.mjs';
import {Wallet,ZeroHash} from 'ethers';
import {advance,fixture,rpc,signedShare,signedVote} from '../src/chain.mjs';
import {context,events,live,verify,Incomplete} from '../src/ledger.mjs';
import {audit,cipherHash,hash,json,newCandidateKey,prepare,signing,tracker,verifyBallot} from '../src/protocol.mjs';
const bench=process.argv.includes('--bench');
const node=fork(new URL('./evm.mjs',import.meta.url),[],{windowsHide:true});
const stopped=once(node,'exit');
const [{port}]=await Promise.race([once(node,'message'),stopped.then(()=>{throw Error('Test düğümü başlatılamadı.');})]);
const p=rpc('http://127.0.0.1:'+port);
const signer=await p.getSigner();
const results=[];
const clone=structuredClone;
async function run(n,round,negative){
    console.log('Başladı:',n,'seçmen, koşu',round);
    const {ctx,client,voters,candidates,d}=await fixture(p,signer,n);
    const sequence=n===3?[0,1,0]:n===5?[0,1,0,2,1]:Array.from({length:n},(_,i)=>i%3);
    if(bench)console.log('Kayıt ve dondurma tamamlandı:',n);
    const expected=[0,0,0],rows=[];
    if(negative && n){
        const v=voters[0], first=await signedVote(d,v,0), second=await signedVote(d,v,0);
        assert.notEqual(tracker(first.ballot),tracker(second.ballot));verifyBallot(d,second.ballot);
        assert.equal(audit(d,first.ballot,first.opening),0);
        const wrong=clone(first.opening);wrong.answers[0].answer=[1];assert.throws(()=>audit(d,first.ballot,wrong));
        const key=cipherHash(first.ballot);
        await client.tx('spoil',v.address,key,await v.signMessage(signing(context(d),'audit',key)));
        await assert.rejects(client.cast(d,v.address,first.ballot,first.sig));
        await assert.rejects(client.register(Wallet.createRandom().address));
        await assert.rejects(client.nominate(v.address,'Geç',newCandidateKey().public,first.sig));
        const bad=clone(second.ballot);bad.answers[0].overall_proof[0].response='0';
        await assert.rejects(client.cast(d,v.address,bad,second.sig));
        await assert.rejects(client.cast(d,v.address,second.ballot,first.sig));
        const outsider=Wallet.createRandom(),unauthorized=await signedVote(d,outsider,1);
        await assert.rejects(client.cast(d,outsider.address,unauthorized.ballot,unauthorized.sig));
        const foreign=await v.signMessage(signing({...context(d),id:ZeroHash},'cast',hash(second.ballot)));
        await assert.rejects(client.cast(d,v.address,second.ballot,foreign));
        await assert.rejects(client.c.connect(await p.getSigner(1)).cast(v.address,cipherHash(second.ballot),json(second.ballot),second.sig));
        assert.equal(await client.c.count(),0n);
    }
    const start=performance.now();
    for(const [i,pick] of sequence.entries()){
        const begin=performance.now(),v=voters[i],b=prepare(d,pick);
        const encMs=performance.now()-begin;
        b.sig=await v.signMessage(signing(context(d),'cast',hash(b.ballot)));
        let r;
        if(negative && n===3 && i===0){
            // Gözlemci yüksekliği aldıktan sonra gerçek bir oy aynı zincire girsin.
            const reader=rpc('http://127.0.0.1:'+port);
            const fetchLogs=reader.getLogs.bind(reader);
            reader.getLogs=async filter=>{
                if(!r)r=await client.cast(d,v.address,b.ballot,b.sig);
                return fetchLogs(filter);
            };
            try{
                const snapshot=await live(reader,ctx,'open');
                assert.equal(snapshot.checked.receipts.length,0);
                assert.equal(Number(await client.c.count()),1);
            }finally{reader.destroy();}
        }else r=await client.cast(d,v.address,b.ballot,b.sig);
        rows.push({encMs,proofMs:r.proofMs,receiptMs:r.receiptMs,gas:r.gas,latency:performance.now()-begin});expected[pick]++;
        if(bench && (i+1)%100===0)console.log('Makbuz:',i+1,'/',n);
        if(i===0 && negative){
            const copy=voters[1];const sig=await copy.signMessage(signing(context(d),'cast',hash(b.ballot)));
            await assert.rejects(client.cast(d,copy.address,b.ballot,sig));
            const stored=events(await client.read(),'Cast')[0];
            assert.equal(stored.args[3],json(b.ballot));assert.equal(tracker(JSON.parse(stored.args[3])),tracker(b.ballot));
        }
    }
    const votingMs=performance.now()-start;
    const last=negative ? await signedVote(d,voters[0],0) : null;
    await advance(p,d.end);
    if(negative){
        await assert.rejects(client.cast(d,voters[0].address,last.ballot,last.sig));
        assert.equal(Number(await client.c.count()),n);
    }
    await client.tx('close');
    if(bench)console.log('Kapanış kaydedildi:',n);
    const begin=performance.now(), closed=verify(await client.read(),{mode:'closed'}),tallyMs=performance.now()-begin;
    const opening=performance.now();
    for(const [i,c] of candidates.entries()){
        const {part,sig}=await signedShare(d,c.wallet,i,c.secret,closed.total);
        if(negative && i===0){
            const broken=clone(part);broken[0].proof.response='0';
            const brokenSig=await c.wallet.signMessage(signing(context(d),'share',hash(broken)));
            await assert.rejects(client.share(0,broken,brokenSig));
            const wrongSig=await candidates[1].wallet.signMessage(signing(context(d),'share',hash(part)));
            await assert.rejects(client.share(0,part,wrongSig));
            await assert.rejects(client.publish());
        }
        await client.share(i,part,sig);
        if(negative && i===1)await assert.rejects(client.publish());
        if(bench)console.log('Aday katkısı:',i+1);
    }
    await client.publish();
    const openMs=performance.now()-opening, vStart=performance.now(),{pkg,checked}=await live(p,ctx,'result',closed.anchor);
    const verifyMs=performance.now()-vStart;assert.deepEqual(checked.result,expected);
    const altered=clone(pkg), changed=[...expected];
    if(n>0){
        const from=n===3?0:1;
        changed[from]--;changed[1-from]++;
        assert.equal(changed.reduce((sum,v)=>sum+v,0),n);
    }else changed[0]=1;
    events(altered,'Result')[0].args[0]=json(changed);
    assert.throws(()=>verify(altered),/Yayımlanan sonuç/);
    if(negative && n){
        const bad=clone(pkg);bad.records.splice(bad.records.findIndex(r=>r.type==='Cast'),1);assert.throws(()=>verify(bad));
        const dup=clone(pkg);dup.records.push(events(dup,'Cast')[0]);assert.throws(()=>verify(dup));
        const corrupt=clone(pkg);events(corrupt,'Cast')[0].args[3]+=' ';assert.throws(()=>verify(corrupt));
        const missing=clone(pkg);missing.records=missing.records.filter(r=>r.type!=='Share'&&r.type!=='Result');assert.throws(()=>verify(missing),Incomplete);
        assert.deepEqual(verify(pkg).result,expected);
    }
    if(negative && n===5)await additionalChecks(d,candidates,pkg,closed.anchor);
    const quant=(field,k)=>rows.map(r=>r[field]).sort((a,b)=>a-b)[Math.max(0,Math.ceil(k*n)-1)]??0;
    const row={n,round,result:expected,votesPerSec:n*1000/votingMs,clientMedian:quant('latency',.5),clientP95:quant('latency',.95),encMedian:quant('encMs',.5),proofMedian:quant('proofMs',.5),receiptMedian:quant('receiptMs',.5),gasMedian:quant('gas',.5),tallyMs,openMs,verifyMs,rows};
    console.log('PASS',n,'oy',expected.join('/'),Math.round(votingMs)+' ms');return row;
}
try{
    const sizes=bench?(process.argv.includes('--large')?[10,10,10,100,1000]:[10,10,10,100]):[3,5,0];
    for(const [i,n] of sizes.entries()){
        results.push(await run(n,i+1,!bench));
        if(bench){fs.mkdirSync('measurements',{recursive:true});fs.writeFileSync('measurements/raw.json',JSON.stringify({cpu:os.cpus()[0].model,ramGiB:Math.round(os.totalmem()/2**30),platform:os.platform(),node:process.version,chain:'Ganache 7.9.2, instamine, 30M gas',concurrency:1,candidates:3,results},null,2));}
    }
    if(bench)await import('../scripts/report.mjs');
    else await testClosingBlock(p,signer);
}finally{p.destroy();if(node.connected)node.disconnect();await stopped;}

