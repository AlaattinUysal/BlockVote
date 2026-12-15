import fs from 'node:fs';
import path from 'node:path';
import {dir,file,origin,read,url} from './local.mjs';
const cmd=process.argv[2],conf=read('operator.json');
async function stopWeb(){
    try{const res=await fetch(origin+'/api/stop',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:conf.admin})});if(!res.ok)throw Error('Web uygulaması durdurulamadı.');}
    catch(e){if(e.cause?.code!=='ECONNREFUSED')throw e;}
}
async function stopChain(){
    try{const res=await fetch(url,{method:'POST',headers:{'x-clock-token':conf.clock},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'blockvote_stop'})});if(!(await res.json()).result)throw Error('Düğüm durdurulamadı.');}
    catch(e){if(e.cause?.code!=='ECONNREFUSED')throw e;}
}
if(!['stop','stop-web','reset'].includes(cmd))throw Error('Komut geçersiz.');
if(cmd==='reset' && (dir!==path.resolve('.local') || !process.argv.includes('--confirm') || fs.lstatSync(dir).isSymbolicLink()))throw Error('Yalnızca proje içindeki .local için --confirm ile sıfırlanabilir.');
await stopWeb();
if(cmd!=='stop-web')await stopChain();
if(cmd==='reset'){
    await new Promise(r=>setTimeout(r,700));
    fs.rmSync(dir,{recursive:true,maxRetries:5,retryDelay:300});
}
console.log('Tamamlandı.');

