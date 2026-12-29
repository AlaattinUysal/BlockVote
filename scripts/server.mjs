import fs from 'node:fs';
import http from 'node:http';
import {Wallet,id} from 'ethers';
import {advance,ledgerClient,timestamp} from '../src/chain.mjs';
import {context,definition,events,live,verify} from '../src/ledger.mjs';
import {check,cipherHash,hash,json,nominationPayload,signatureOK,tracker,verifyCandidateKey} from '../src/protocol.mjs';
import {database,privilegedRpc} from './setup.mjs';
import {file,origin,port,read,rpcPort,write} from './local.mjs';
const conf=read('operator.json'), ctx=read('election.json'), p=privilegedRpc(), db=database();
const client=ledgerClient(p,ctx,new Wallet(conf.relay,p));
let serial=Promise.resolve();
const files={'/':['web/index.html','text/html'],'/style.css':['web/style.css','text/css'],'/app.js':['build/app.js','text/javascript']};
for(const name of ['chivo-latin','chivo-latin-ext','chivo-mono-latin','chivo-mono-latin-ext']){
    const font=name+'-wght-normal.woff2';
    files['/fonts/'+font]=['web/fonts/'+font,'font/woff2'];
}
const receipt=r=>({tx:r.tx,height:r.height,code:tracker(JSON.parse(r.args[3]))});
async function sync(){
    let pkg=await client.read(), d=definition(pkg);
    const now=await timestamp(p);
    let frozen=events(pkg,'Frozen').length>0;
    let end=events(pkg,'Closed')[0];
    let published=events(pkg,'Result').length>0;
    if(!frozen && now>=d.start && now<d.end && d.candidates.length===3){
        await client.freeze();
        pkg=await client.read();d=definition(pkg);frozen=true;
    }
    if(frozen && !end && now>=d.end){
        verify(pkg,{mode:'open'});
        await client.tx('close');
        pkg=await client.read();end=events(pkg,'Closed')[0];
    }
    if(end && !fs.existsSync(file('anchor.json'))){
        const {checked}=await live(p,ctx,'closed');
        write('anchor.json',checked.anchor);
    }
    if(end && !published && events(pkg,'Share').length===3){
        await client.publish();
    }
}
const autoTimer=setInterval(()=>{serial=serial.then(()=>sync()).catch(()=>{});},2500);
function needsSync(pkg,d,now){
    const frozen=events(pkg,'Frozen').length>0;
    const end=events(pkg,'Closed')[0];
    const published=events(pkg,'Result').length>0;
    return (!frozen && now>=d.start && now<d.end && d.candidates.length===3)
        || (frozen && !end && now>=d.end)
        || (Boolean(end) && !fs.existsSync(file('anchor.json')))
        || (Boolean(end) && !published && events(pkg,'Share').length===3);
}
async function route(path,b){
    if(path==='/api/stop'){check(b.key===conf.stop,'Durdurma anahtarı geçersiz.');clearInterval(autoTimer);setTimeout(()=>server.close(()=>{db.close();p.destroy();process.exit(0);}),100);return {};}
    if(path==='/api/meta')return {...ctx,rpc:'http://127.0.0.1:'+rpcPort,vaults:read('vaults.json')};
    let pkg=await client.read(), d=definition(pkg);
    if(path==='/api/package')return pkg;
    if(path==='/api/state'){
        let now=await timestamp(p);
        if(needsSync(pkg,d,now)){
            const task=serial.then(()=>sync());
            serial=task.catch(()=>{});
            await task;
            pkg=await client.read();d=definition(pkg);now=await timestamp(p);
        }
        const frozen=events(pkg,'Frozen').length>0;
        const end=events(pkg,'Closed')[0];
        const published=events(pkg,'Result').length>0;
        const result=published?verify(pkg).result:null;
        return {d,frozen,time:now,closed:end?.height||null,closeHash:end?.block,anchorReady:fs.existsSync(file('anchor.json')),result,shares:events(pkg,'Share').map(r=>r.args[0]),nominated:d.candidateVoters,casts:events(pkg,'Cast').map(r=>({...receipt(r),voter:r.args[0]})),logs:pkg.records.map(r=>({type:r.type,height:r.height,tx:r.tx,digest:r.type==='Cast'?r.args[1]:null}))};
    }
    const frozen=events(pkg,'Frozen').length>0;
    const end=events(pkg,'Closed')[0];
    if(path==='/api/register'){
        const h=id(b.invite), row=db.prepare('SELECT * FROM invites WHERE digest=?').get(h);check(row && row.role==='voter','Davet bulunamadı.');
        check(signatureOK({...context(d),digest:undefined},'register',h,b.sig,b.address),'Kayıt imzası geçersiz.');
        check(!row.binding || row.binding===b.address,'Davet kullanılmış.');
        if(row.binding && d.voters.includes(b.address))return {role:'voter'};
        check(!d.voters.includes(b.address) && await timestamp(p)<d.nomination,'Kayıt kapalı veya anahtar kayıtlı.');
        db.prepare('UPDATE invites SET binding=? WHERE digest=?').run(b.address,h);
        await client.register(b.address);return {role:'voter'};
    }
    if(path==='/api/role'){
        const row=db.prepare('SELECT role FROM invites WHERE digest=?').get(id(b.invite));
        check(row && row.role==='voter','Davet bulunamadı.');return {role:row.role};
    }
    if(path==='/api/nominate'){
        check(typeof b.name==='string' && b.name===b.name.trim() && b.name.length>=2 && b.name.length<=40,'Kurgusal ad 2–40 karakter olmalı.');
        verifyCandidateKey(b.key);
        check(signatureOK({...context(d),digest:undefined},'nominate',nominationPayload(b.name,b.key),b.sig,b.address),'Adaylık imzası geçersiz.');
        const prev=events(pkg,'Candidate').find(r=>r.args[1]===b.address);
        if(prev){
            check(prev.args[2]===b.name && prev.args[3]===json(b.key),'Bu seçmen zaten aday oldu.');
            return {seat:prev.args[0],tx:prev.tx,height:prev.height};
        }
        const now=await timestamp(p);
        check(!frozen && now>=d.nomination && now<d.start && d.candidates.length<3,'Adaylık dönemi kapalı veya üç aday doldu.');
        check(d.voters.includes(b.address),'Yalnızca kayıtlı seçmenler aday olabilir.');
        const res=await client.nominate(b.address,b.name,b.key,b.sig);
        return {...res,seat:d.candidates.length};
    }
    if(path==='/api/cast'){
        check(frozen,'Seçim dondurulmadı.');const digest=hash(b.ballot);
        check(signatureOK(context(d),'cast',digest,b.sig,b.address),'Seçmen imzası geçersiz.');
        const previous=events(pkg,'Cast').find(r=>r.args[0]===b.address);
        if(previous){check(previous.args[1]===digest,'Bu yetkiyle oy zaten kaydedildi.');return receipt(previous);}
        check(d.voters.includes(b.address),'Seçmen yetkisi bulunamadı.');
        check(!end && await timestamp(p)<d.end,'Oy verme dönemi kapandı.');
        const cipher=cipherHash(b.ballot);check(!events(pkg,'Spoiled').some(r=>r.args[1]===cipher),'Denetlenen pusula gönderilemez.');
        return {...await client.cast(d,b.address,b.ballot,b.sig),code:tracker(b.ballot)};
    }
    if(path==='/api/audit'){
        const prior=events(pkg,'Spoiled').find(r=>r.args[0]===b.address && r.args[1]===b.cipher && r.args[2]===b.sig);
        return prior?{tx:prior.tx}:client.tx('spoil',b.address,b.cipher,b.sig);
    }
    if(path==='/api/share'){
        check(end,'Seçim henüz kapanmadı.');
        check([0,1,2].includes(b.seat),'Aday sırası geçersiz.');
        check(signatureOK(context(d),'share',hash(b.part),b.sig,d.candidateVoters[b.seat]),'Aday katkı imzası geçersiz.');
        const first=events(pkg,'Share').find(r=>r.args[0]===b.seat);
        if(first){
            check(first.args[1]===json(b.part),'Bu aday için başka bir katkı kaydedilmiş.');
            verify(pkg,{mode:'closed'});
            await sync();
            return {tx:first.tx,height:first.height};
        }
        const res=await client.share(b.seat,b.part,b.sig);
        await sync();
        return res;
    }
    if(path==='/api/advance'){
        const t=await timestamp(p), next=[d.nomination,d.start,d.end].find(v=>v>t);check(next,'Takvim tamamlandı.');
        if(next===d.nomination)check(d.voters.length>=3,'Adaylık dönemine geçmek için en az 3 kayıtlı seçmen gerekli.');
        if(next===d.start)check(d.candidates.length===3,'Oy vermeye geçmek için 3 aday başvurusu gerekli.');
        await advance(p,next);
        await sync();
        return {};
    }
    throw Error('İşlem tanınmıyor.');
}
const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' http://127.0.0.1:"+rpcPort+"; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try{
        check(req.headers.host==='127.0.0.1:'+port && (!req.headers.origin || req.headers.origin===origin),'Yerel adresi kullanın.');
        const path=new URL(req.url,origin).pathname;
        if(req.method==='GET' && Object.hasOwn(files,path)){
            const [name,type]=files[path];res.setHeader('Content-Type',type+'; charset=utf-8');res.end(fs.readFileSync(name));return;
        }
        check(path.startsWith('/api/'),'Sayfa bulunamadı.');
        const get=['/api/meta','/api/package','/api/state'].includes(path);
        check(req.method===(get?'GET':'POST'),'Yöntem geçersiz.');
        let b={};
        if(!get){
            req.setEncoding('utf8');
            check(req.headers['content-type']?.startsWith('application/json'),'JSON isteği gerekli.');
            let body='';for await(const chunk of req){body+=chunk;if(body.length>80000)throw Error('İstek çok büyük.');}b=JSON.parse(body);
        }
        const task=get?route(path,b):serial.then(()=>route(path,b));
        if(!get)serial=task.catch(()=>{});
        const out=await task;res.setHeader('Content-Type','application/json; charset=utf-8');res.end(json(out));
    }catch(err){
        const safe=err instanceof SyntaxError?'JSON biçimi geçersiz.':err.code==='CALL_EXCEPTION'?'Sözleşme işlemi reddetti. Dönemi, yetkiyi ve önceki kayıtları kontrol edin.':(err.code || err instanceof TypeError)?'İşlem doğrulanamadı. Zincir bağlantısını ve veri biçimini kontrol edin.':err.message;
        res.writeHead(400,{'Content-Type':'application/json; charset=utf-8'}).end(json({error:safe}));
    }
});
server.listen(port,'127.0.0.1');

