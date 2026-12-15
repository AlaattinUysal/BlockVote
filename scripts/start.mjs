import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {file,read,write,url,origin} from './local.mjs';
const mode=process.argv.includes('--clean')?'clean':'demo';
const code=await new Promise(resolve=>spawn(process.execPath,['scripts/build.mjs'],{stdio:'inherit',windowsHide:true}).on('exit',resolve));
if(code!==0)process.exit(1);
const {operator,setup}=await import('./setup.mjs');
operator();
async function ready(){
    try{const r=await fetch(url,{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_chainId',params:[]})});return (await r.json()).result==='0x7a69';}catch{return false;}
}
if(!await ready()){
    const out=fs.openSync(file('chain.log'),'a');
    const child=spawn(process.execPath,['scripts/node.mjs'],{detached:true,windowsHide:true,stdio:['ignore',out,out]});child.unref();write('node-pid.json',child.pid);fs.closeSync(out);
    for(let i=0;i<100 && !await ready();i++)await delay(150);
    if(!await ready())throw Error('Zincir başlatılamadı. .local/chain.log dosyasını inceleyin.');
}else if(!fs.existsSync(file('node-pid.json')))throw Error('RPC bağlantı noktası başka bir düğüm tarafından kullanılıyor.');
await setup(mode);
console.log('BlockVote '+origin+' | Yerel rol kartları: '+file('cards.json'));
await import('./server.mjs');

