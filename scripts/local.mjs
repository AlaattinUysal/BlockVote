import fs from 'node:fs';
import path from 'node:path';
import {hexlify, randomBytes} from 'ethers';
export const dir=path.resolve(process.env.BLOCKVOTE_DATA || '.local');
export const rpcPort=Number(process.env.BLOCKVOTE_RPC_PORT||8545);
export const port=Number(process.env.BLOCKVOTE_PORT||4173);
export const url='http://127.0.0.1:'+rpcPort;
export const origin='http://127.0.0.1:'+port;
export const file=name=>path.join(dir,name);
export const read=name=>JSON.parse(fs.readFileSync(file(name),'utf8'));
export function write(name,data){fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(file(name)+'.tmp',JSON.stringify(data,null,2),{mode:0o600});fs.renameSync(file(name)+'.tmp',file(name));}
export const token=()=>hexlify(randomBytes(20)).slice(2);

