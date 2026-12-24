import assert from 'node:assert/strict';
import {ZeroHash} from 'ethers';
import {aggregate,audit,cipherHash,contribution,decrypt,json,prepare,tracker,verifyBallot} from '../src/protocol.mjs';
import {events,verify} from '../src/ledger.mjs';
import {seal,unlock} from '../src/vault.mjs';
import {advance,fixture,signedShare,signedVote,timestamp} from '../src/chain.mjs';

export async function testClosingBlock(provider,relay){
    const {ctx,client,voters,candidates,d}=await fixture(provider,relay,3);
    const signed=await Promise.all(voters.slice(0,2).map((v,i)=>signedVote(d,v,i)));
    const race=await Promise.all([1,0].map(i=>signedVote(d,voters[2],i)));
    async function enqueue(voter,{ballot,sig}){
        verifyBallot(d,ballot);
        const data=client.c.interface.encodeFunctionData('cast',[voter.address,cipherHash(ballot),json(ballot),sig]);
        return provider.send('eth_sendTransaction',[{from:await relay.getAddress(),to:ctx.contract,data,gas:'0x112a880'}]);
    }
    await advance(provider,d.end-10);
    await provider.send('miner_stop',[]);
    try{
        // Aynı yetkinin B ve A tercihleri aynı bloğa girer. Makbuz ve toplam B'ye ait olmalı.
        const pending=[];
        for(const vote of race)pending.push(await enqueue(voters[2],vote));
        await provider.send('evm_mine',[d.end-5]);
        const [first,second]=await Promise.all(pending.map(tx=>provider.getTransactionReceipt(tx)));
        assert.equal(first.blockHash,second.blockHash);
        assert.ok(first.index<second.index);
        assert.deepEqual([first.status,second.status],[1,0]);
        for(const [i,when] of [d.end-1,d.end].entries()){
            assert.ok(await timestamp(provider)<d.end);
            const tx=await enqueue(voters[i],signed[i]);
            assert.equal(await provider.getTransactionReceipt(tx),null);
            await provider.send('evm_mine',[when]);
            const receipt=await provider.getTransactionReceipt(tx);
            assert.equal((await provider.getBlock(receipt.blockNumber)).timestamp,when);
            assert.equal(receipt.status,i===0?1:0);
        }
        assert.equal(await client.c.count(),2n);
        assert.equal(await client.c.used(voters[1].address),ZeroHash);
        const accepted=verify(await client.read(),{mode:'open'}).receipts;
        assert.deepEqual(accepted.map(r=>r.code),[tracker(race[0].ballot),tracker(signed[0].ballot)]);
        console.log('PASS · iki bekleyen işlem: bitişten 1 s önce kabul, bitiş bloğunda ret');
    }finally{await provider.send('miner_start',[1]);}
    await advance(provider,d.end+1);
    await client.tx('close');
    const {total}=verify(await client.read(),{mode:'closed'});
    for(const seat of [2,1]){
        const s=await signedShare(d,candidates[seat].wallet,seat,candidates[seat].secret,total);
        await client.share(s.seat,s.part,s.sig);
        await assert.rejects(client.publish(),/Üç aday/);
    }
    const last=await signedShare(d,candidates[0].wallet,0,candidates[0].secret,total);
    await client.share(last.seat,last.part,last.sig);
    await client.publish();
    assert.deepEqual(verify(await client.read()).result,[1,1,0]);
    console.log('PASS · aynı blokta iki farklı tercih, ilk oy sayıldı; ters aday sırası 1/1/0');
}

export async function additionalChecks(d,candidates,pkg,anchor){
    // Tüm 0–5 oy dağılımları için bağımsız beklenen sayılar. Her konum/aday için yeni şifreleme.
    const pool=Array.from({length:3},(_,candidate)=>Array.from({length:5},()=>{
        const {ballot,opening}=prepare(d,candidate);
        assert.equal(audit(d,ballot,opening),candidate);
        return ballot;
    }));
    assert.equal(new Set(pool.flat().map(tracker)).size,15);
    let distributions=0;
    for(let count=0;count<=5;count++){
        for(let a=0;a<=count;a++){
            for(let b=0;b<=count-a;b++){
                const expected=[a,b,count-a-b];
                const ballots=expected.flatMap((votes,seat)=>pool[seat].slice(0,votes));
                const total=aggregate(d,ballots);
                const shuffled=aggregate(d,ballots.toReversed());
                assert.deepEqual(total.map(c=>c.toJSONObject()),shuffled.map(c=>c.toJSONObject()));
                const shares=candidates.map(c=>contribution(c.secret,total));
                assert.deepEqual(decrypt(d,total,shares,count),expected);
                distributions++;
            }
        }
    }
    assert.equal(distributions,56);
    console.log('PASS · 56/56 olası dağılım, 15 farklı pusula açılışı, ters sıralı toplama');

    for(const [key,wrong] of Object.entries({chain:0,contract:'',digest:ZeroHash,block:ZeroHash,root:ZeroHash,count:0})){
        assert.throws(()=>verify(pkg,{anchor:{...anchor,[key]:wrong}}),/güven kaydı/);
    }
    assert.throws(()=>verify(pkg,{anchor:null}),/güven kaydı/);
    for(const key of ['height','index','time','block','tx']){
        const copy=structuredClone(pkg);
        delete events(copy,'Cast')[0][key];
        assert.throws(()=>verify(copy),/blok bilgileri/);
    }
    const invalidChoices=[-1,3,1.5,null,'0'];
    for(const v of invalidChoices)assert.throws(()=>prepare(d,v),/aday seçin/);
    assert.throws(()=>verifyBallot({...d,title:d.title+' 2'},pool[0][0]),/başka seçime/);
    assert.throws(()=>decrypt(d,aggregate(d,[]),[],0),/Üç aday/);
    const empty=aggregate(d,[]),oneVote=aggregate(d,[pool[0][0]]);
    assert.throws(()=>decrypt(d,oneVote,candidates.map(c=>contribution(c.secret,empty)),1),/ispatı/);
    const credentials={role:'voter',key:candidates[0].wallet.privateKey,secret:candidates[0].secret};
    const pass=crypto.randomUUID(),vault=await seal(credentials,pass);
    assert.deepEqual(await unlock(JSON.parse(json(vault)),pass),credentials);
    await assert.rejects(unlock(vault,crypto.randomUUID()),/açılamadı/);
    const bytes=Buffer.from(vault.data,'base64');bytes[0]^=1;
    await assert.rejects(unlock({...vault,data:bytes.toString('base64')},pass),/açılamadı/);
    console.log('PASS · referans alanları, eksik blok bilgisi, başka seçim/toplam ve şifreli yedek');
}
