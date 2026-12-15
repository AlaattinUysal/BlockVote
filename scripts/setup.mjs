import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {FetchRequest, Wallet, id, hexlify, randomBytes} from 'ethers';
import {deployed,fixture,ledgerClient,rpc,timestamp} from '../src/chain.mjs';
import {definition} from '../src/ledger.mjs';
import {seal} from '../src/vault.mjs';
import {file,read,token,url,write} from './local.mjs';
export function operator(){
    if(!fs.existsSync(file('operator.json')))write('operator.json',{relay:hexlify(randomBytes(32)),clock:token(),admin:token()});
    return read('operator.json');
}
export function privilegedRpc(){
    const request=new FetchRequest(url);request.setHeader('x-clock-token',operator().clock);return rpc(request);
}
export function database(){
    const db=new DatabaseSync(file('registry.db'));
    db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS invites (digest TEXT PRIMARY KEY, role TEXT NOT NULL, binding TEXT);');
    return db;
}
export async function setup(mode){
    if(fs.existsSync(file('election.json')))return;
    const conf=operator(),p=privilegedRpc(),signer=new Wallet(conf.relay,p), db=database();
    const cards=[],vaults={};
    const invite=(role)=>{const value=token();db.prepare('INSERT INTO invites(digest,role) VALUES(?,?)').run(id(value),role);return value;};
    let ctx;
    try{
        if(mode==='clean'){
            const now=await timestamp(p);
            const [reg,nom,vote]=['REG','NOM','VOTE'].map((k,i)=>Number(process.env['BLOCKVOTE_'+k+'_SECONDS']||[3600,3600,86400][i]));
            if(![reg,nom,vote].every(x=>Number.isSafeInteger(x)&&x>0))throw Error('Takvim süreleri pozitif tam sayı olmalı.');
            ctx=await deployed(p,signer,{title:process.env.BLOCKVOTE_TITLE||'BlockVote • Başkanlık Seçimi',nomination:now+reg,start:now+reg+nom,end:now+reg+nom+vote});
            for(let i=0;i<5;i++)cards.push({rol:'Seçmen '+(i+1),davet:invite('voter')});
            for(let seat=0;seat<2;seat++)cards.push({rol:'Görevli '+(seat+1),davet:invite('trustee'+seat)});
        }else{
            const f=await fixture(p,signer);ctx=f.ctx;
            const save=async(label,account)=>{const password=token().slice(0,16);cards.push({rol:label,parola:password});vaults[label]=await seal({...account,contract:ctx.contract},password);};
            for(const [i,w] of f.voters.entries())await save('Seçmen '+(i+1),{role:'voter',key:w.privateKey});
            for(const [seat,t] of f.trustees.entries())await save('Görevli '+(seat+1),{role:'trustee',seat,secret:t.secret});
        }
        const {nomination,start,end}=definition(await ledgerClient(p,ctx,signer).read());
        write('schedule.json',{nomination,start,end});
        write('cards.json',{yönetici:conf.admin,kartlar:cards});write('vaults.json',vaults);write('election.json',{...ctx,mode});
    }finally{db.close();p.destroy();}
}

