import {encodeBase64,decodeBase64,randomBytes} from 'ethers';
const iterations=310000;
async function key(password,salt){
    const source=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations,salt},source,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function seal(account,password){
    if(password.length<10)throw Error('Anahtar parolası en az 10 karakter olmalı.');
    const iv=randomBytes(12),salt=randomBytes(16);
    const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(password,salt),new TextEncoder().encode(JSON.stringify(account)));
    return {version:1,salt:encodeBase64(salt),iv:encodeBase64(iv),data:encodeBase64(new Uint8Array(bytes))};
}
export async function unlock(vault,password){
    if(vault.version!==1)throw Error('Anahtar dosyası biçimi geçersiz.');
    try{
        const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:decodeBase64(vault.iv)},await key(password,decodeBase64(vault.salt)),decodeBase64(vault.data));
        return JSON.parse(new TextDecoder().decode(bytes));
    }catch{throw Error('Anahtar açılamadı. Parolayı ve dosyayı kontrol edin.');}
}

