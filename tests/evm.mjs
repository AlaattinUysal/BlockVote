import ganache from 'ganache';

// Ölçümde şifreleme ve doğrulama uzun sürse bile RPC ayrı bir süreçte yanıt verebilmeli.
const server=ganache.server({logging:{quiet:true},chain:{chainId:31337},miner:{blockGasLimit:30000000}});
await server.listen(0,'127.0.0.1');
process.send({port:server.address().port});
process.on('disconnect',async()=>{await server.close();});
