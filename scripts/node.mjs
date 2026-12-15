import http from 'node:http';
import fs from 'node:fs';
import ganache from 'ganache';
import {parseEther} from 'ethers';
import {file,read,write,rpcPort,origin} from './local.mjs';
const conf=read('operator.json');
const evm=ganache.provider({chain:{chainId:31337},wallet:{accounts:[{secretKey:conf.relay,balance:parseEther('1000000')}],lock:true},database:{dbPath:file('chain')},logging:{quiet:true},miner:{blockGasLimit:30000000}});
let offset=fs.existsSync(file('clock-offset.json'))?read('clock-offset.json'):0;
if(offset)await evm.request({method:'evm_setTime',params:[Date.now()+offset*1000]});
// In instamine mode an idle election otherwise has no block at a natural time boundary.
const boundaryTimer=setInterval(async()=>{
    if(!fs.existsSync(file('schedule.json')))return;
    try{
        const {nomination,start,end}=read('schedule.json');
        const last=await evm.request({method:'eth_getBlockByNumber',params:['latest',false]});
        const now=Date.now()/1000+offset;
        if([nomination,start,end].some(t=>Number(last.timestamp)<t && t<=now))await evm.request({method:'evm_mine',params:[]});
    }catch{/* The next tick retries a transient node error. */}
},3000);
const methods=new Set(['eth_chainId','net_version','eth_blockNumber','eth_getBlockByNumber','eth_getBlockByHash','eth_getLogs','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getCode','eth_call','eth_estimateGas','eth_getTransactionCount','eth_gasPrice','eth_maxPriorityFeePerGas','eth_getBalance','eth_sendRawTransaction']);
const server=http.createServer(async(req,res)=>{
    if(req.headers.host!=='127.0.0.1:'+rpcPort || (req.headers.origin && req.headers.origin!==origin)){res.writeHead(403).end();return;}
    res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','content-type');
    if(req.method==='OPTIONS'){res.writeHead(204).end();return;}
    if(req.method!=='POST'){res.writeHead(405).end();return;}
    try{
        let body='';for await(const part of req){body+=part;if(body.length>2000000)throw Error();}
        const data=JSON.parse(body);
        const respond=async({id,method,params=[]})=>{
            try{
                if(method==='blockvote_stop' && req.headers['x-clock-token']===conf.clock){
                    setTimeout(stop,120);return {id,jsonrpc:'2.0',result:true};
                }
                if(!methods.has(method) && !(req.headers['x-clock-token']===conf.clock && ['evm_increaseTime','evm_mine'].includes(method)))throw Error('RPC yöntemine izin verilmedi.');
                const result=await evm.request({method,params});
                if(method==='evm_increaseTime'){offset=Number(result);write('clock-offset.json',offset);}
                return {id,jsonrpc:'2.0',result};
            }catch(err){return {id,jsonrpc:'2.0',error:{code:-32000,message:err.message}};}
        };
        res.setHeader('content-type','application/json');
        res.end(JSON.stringify(Array.isArray(data)?await Promise.all(data.map(respond)):await respond(data)));
    }catch{res.writeHead(400).end();}
});
server.listen(rpcPort,'127.0.0.1');
async function stop(){clearInterval(boundaryTimer);server.close();await evm.disconnect();process.exit();}
process.on('SIGINT',stop);process.on('SIGTERM',stop);

