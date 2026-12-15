import fs from 'node:fs';
import { build } from 'esbuild';
import solc from 'solc';

fs.mkdirSync('build', {recursive:true});
const vendor = name => fs.readFileSync('vendor/helios/' + name + '.js','utf8');
// Isolate the historical scripts and adapt their integer API to native-backed big-integer.
const glue = `
var integer = require('big-integer');
function BigInt(value, radix) { return integer(value,radix); }
BigInt.fromJSONObject = value => integer(value);
BigInt.ONE = integer.one; BigInt.ZERO = integer.zero;
Object.getPrototypeOf(integer.one).toJSONObject = function(){return this.toString();};
const numbers = Object.getPrototypeOf(integer.one);
numbers.modInverse = numbers.modInv;
const remainder = numbers.mod;
numbers.mod = function(n){const r=remainder.call(this,n);return r.isNegative()?r.add(n):r;};
var _ = list => ({each: fn => list.forEach(fn), map: fn => list.map(fn), include: value => list.includes(value)});
var Class, Random, ElGamal, HELIOS, BALLOT;
`;
const classes = vendor('class').replace('this.Class =', 'Class =').replace('function(prop)', 'function extend(prop)').replace('arguments.callee','extend');
fs.writeFileSync('build/helios.cjs',[glue,classes,vendor('sjcl'),vendor('sha1'),vendor('random'),vendor('elgamal'),vendor('helios'),'module.exports={ElGamal,HELIOS,integer};'].join('\n'));
const file='Election.sol';
const input={language:'Solidity',sources:{[file]:{content:fs.readFileSync('contracts/'+file,'utf8')}},settings:{evmVersion:'shanghai',optimizer:{enabled:true,runs:200},outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object']}}}};
const compiled=JSON.parse(solc.compile(JSON.stringify(input)));
for(const err of compiled.errors??[]) if(err.severity==='error') throw Error(err.formattedMessage);
const contract=compiled.contracts[file].Election;
fs.writeFileSync('build/contract.json',JSON.stringify({abi:contract.abi,bytecode:'0x'+contract.evm.bytecode.object,runtime:'0x'+contract.evm.deployedBytecode.object}));
if(fs.existsSync('web/app.mjs')) await build({entryPoints:['web/app.mjs'],outfile:'build/app.js',bundle:true,platform:'browser',format:'iife',target:'es2022'});

