import fs from 'node:fs';
import {parseArgs} from 'node:util';
import {audit,check,json} from '../src/protocol.mjs';
import {Incomplete,live,verify} from '../src/ledger.mjs';
import {rpc} from '../src/chain.mjs';
import {read,url} from './local.mjs';
const load=f=>{
    // PowerShell dosyaları UTF-8 BOM ile dışa aktarabilir.
    const text=fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'');
    try{return JSON.parse(text);}catch{throw Error('Dosyanın JSON biçimi geçersiz.');}
};
let provider;
try{
    const options=Object.fromEntries(['anchor','package','audit','contract','chain','rpc','export'].map(name=>[name,{type:'string'}]));
    const {values}=parseArgs({options});
    const value=k=>values[k.slice(2)];
    check(Object.values(values).every(v=>v.trim().length>0),'Boş komut seçeneği.');
    check(!values.audit || Object.keys(values).length===1,'Pusula açılışı denetimi ayrı çalıştırılır.');
    check(!values.package || !['rpc','contract','chain','export'].some(k=>k in values),'Paket doğrulamasında yalnızca kapanış referansı verilebilir.');
    check(Boolean(values.contract)===Boolean(values.chain),'Sözleşme adresi ve zincir kimliği birlikte gerekli.');
    if(value('--audit')){
        const {definition,ballot,opening}=load(value('--audit'));
        console.log('Yerel pusula açılışı eşleşti:',definition.candidates[audit(definition,ballot,opening)]);
    }else{
        const anchor=value('--anchor')?load(value('--anchor')):undefined;
        const pkgFile=value('--package');let checked;
        if(pkgFile){
            checked=verify(load(pkgFile),{anchor});
            console.log('Paket iç tutarlılığı doğrulandı.'+(anchor?' Verilen kapanış referansı eşleşti.':' Haricî zincir referansı verilmedi.'));
        }else{
            const ctx=value('--contract')?{contract:value('--contract'),chain:Number(value('--chain'))}:read('election.json');
            provider=rpc(value('--rpc')||url);
            const out=await live(provider,ctx,'result',anchor);checked=out.checked;
            if(value('--export'))fs.writeFileSync(value('--export'),json(out.pkg));
            console.log('Zincir, sözleşme kodu ve kapanış durumu eşleşti.'+(anchor?' Haricî referans eşleşti.':' Güven başlangıcı seçilen yerel sözleşmedir.'));
        }
        console.log('✓ Seçim tanımı, yetkiler, iki görevlinin anahtar ispatı');
        console.log('✓ İmzalar, sıra, zaman, tek oy ve pusula ispatları:',checked.receipts.length);
        console.log('✓ Sıralı kapanış özeti:',checked.anchor.root);
        console.log('✓ Homomorfik toplam, iki çözme ispatı ve yayımlanan sonuç');
        checked.result.forEach((v,i)=>console.log(checked.definition.candidates[i],v));
    }
}catch(e){process.exitCode=e instanceof Incomplete || ['ENOENT','ECONNREFUSED','NETWORK_ERROR'].includes(e.code)?3:2;console.error('Doğrulanamadı:',e.code==='ENOENT'?'Dosya eksik.':e.message);}
finally{provider?.destroy();}

