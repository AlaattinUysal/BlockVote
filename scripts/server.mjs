import fs from 'node:fs';
import http from 'node:http';
import {Wallet,id} from 'ethers';
import {advance,ledgerClient,timestamp} from '../src/chain.mjs';
import {context,definition,events,live,verify} from '../src/ledger.mjs';
import {check,cipherHash,hash,json,signatureOK,tracker,verifyTrustee} from '../src/protocol.mjs';
import {database,privilegedRpc} from './setup.mjs';
import {file,origin,port,read,rpcPort,token,write} from './local.mjs';
const conf=read('operator.json'), ctx=read('election.json'), p=privilegedRpc(), db=database();
const client=ledgerClient(p,ctx,new Wallet(conf.relay,p));
let serial=Promise.resolve();
const files={'/':['web/index.html','text/html'],'/style.css':['web/style.css','text/css'],'/app.js':['build/app.js','text/javascript']};
for(const name of ['chivo-latin','chivo-latin-ext','chivo-mono-latin','chivo-mono-latin-ext']){
    const font=name+'-wght-normal.woff2';
    files['/fonts/'+font]=['web/fonts/'+font,'font/woff2'];
}
const admin=key=>check(key===conf.admin,'Yönetici anahtarı geçersiz.');
const receipt=r=>({tx:r.tx,height:r.height,code:tracker(JSON.parse(r.args[3]))});
async function route(path,b){
    if(path==='/api/stop'){admin(b.key);setTimeout(()=>server.close(()=>{db.close();p.destroy();process.exit(0);}),100);return {};}
    if(path==='/api/meta')return {...ctx,rpc:'http://127.0.0.1:'+rpcPort,vaults:read('vaults.json')};
    const pkg=await client.read(), d=definition(pkg), end=events(pkg,'Closed')[0];
    const frozen=events(pkg,'Frozen').length>0;
    if(path==='/api/package')return pkg;
    if(path==='/api/state'){
        const published=events(pkg,'Result').length>0;
        const result=published?verify(pkg).result:null;
        return {d,frozen,time:await timestamp(p),closed:end?.height||null,closeHash:end?.block,anchorReady:fs.existsSync(file('anchor.json')),result,shares:events(pkg,'Share').map(r=>r.args[0]),nominated:events(pkg,'Candidate').map(r=>r.args[0]),casts:events(pkg,'Cast').map(r=>({...receipt(r),voter:r.args[0]})),logs:pkg.records.map(r=>({type:r.type,height:r.height,tx:r.tx,digest:r.type==='Cast'?r.args[1]:null}))};
    }
    if(path==='/api/register'){
        const h=id(b.invite), row=db.prepare('SELECT * FROM invites WHERE digest=?').get(h);check(row,'Davet bulunamadı.');
        // Persist the binding before broadcast. Retrying the same key reconciles a lost response.
        if(row.role==='voter'){
            check(signatureOK({...context(d),digest:undefined},'register',h,b.sig,b.address),'Kayıt imzası geçersiz.');
            check(!row.binding || row.binding===b.address,'Davet kullanılmış.');
            if(row.binding && d.voters.includes(b.address))return {role:'voter'};
            check(!d.voters.includes(b.address) && await timestamp(p)<d.nomination,'Kayıt kapalı veya anahtar kayıtlı.');
            db.prepare('UPDATE invites SET binding=? WHERE digest=?').run(b.address,h);
            await client.register(b.address);return {role:'voter'};
        }
        const seat=Number(row.role.at(-1));verifyTrustee(b.public);
        check(!row.binding || row.binding===hash(b.public),'Davet kullanılmış.');
        if(row.binding && hash(d.trustees[seat]||null)===row.binding)return {role:'trustee',seat};
        check(!frozen && !d.trustees.some(t=>t?.y===b.public.y),'Görevli kaydı kapalı veya anahtar kullanılmış.');
        db.prepare('UPDATE invites SET binding=? WHERE digest=?').run(hash(b.public),h);
        await client.trustee(seat,b.public);return {role:'trustee',seat};
    }
    if(path==='/api/role'){
        const row=db.prepare('SELECT role FROM invites WHERE digest=?').get(id(b.invite));
        check(row,'Davet bulunamadı.');return {role:row.role};
    }
    if(path==='/api/nominate'){
        check(typeof b.name==='string' && b.name===b.name.trim() && b.name.length>=2 && b.name.length<=40,'Kurgusal ad 2–40 karakter olmalı.');
        return client.nominate(b.address,b.name,b.sig);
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
        const first=events(pkg,'Share').find(r=>r.args[0]===b.seat);
        if(first){
            check(first.args[1]===json(b.part),'Bu görevli için başka bir katkı kaydedilmiş.');
            verify(pkg,{mode:'closed'});
            return {tx:first.tx,height:first.height};
        }
        return client.share(b.seat,b.part);
    }
    if(path==='/api/admin'){
        admin(b.key);
        if(b.action==='invite'){
            check(!frozen && await timestamp(p)<d.nomination,'Seçmen kayıt dönemi kapandı.');
            const invite=token();db.prepare('INSERT INTO invites(digest,role) VALUES(?,?)').run(id(invite),'voter');
            return {invite};
        }
        if(b.action==='advance'){
            const t=await timestamp(p), next=[d.nomination,d.start,d.end].find(v=>v>t);check(next,'Takvim tamamlandı.');
            await advance(p,next);return {};
        }
        if(b.action==='freeze')return client.freeze();
        if(b.action==='close'){
            if(!end){verify(pkg,{mode:'open'});await client.tx('close');}
            const saved=fs.existsSync(file('anchor.json'))?read('anchor.json'):undefined;
            const {checked}=await live(p,ctx,'closed',saved);
            if(saved===undefined)write('anchor.json',checked.anchor);
            return {};
        }
        if(b.action==='publish'){
            const first=events(pkg,'Result')[0];
            if(first){verify(pkg);return {tx:first.tx,height:first.height};}
            return client.publish();
        }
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

