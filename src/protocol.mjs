import legacy from '../build/helios.cjs';
import group from './group.json' with {type:'json'};
import {AbiCoder, ZeroHash, encodeBase64, getBytes, id, keccak256, sha256, toUtf8Bytes, verifyMessage} from 'ethers';
const {ElGamal:EG, HELIOS:H, integer:I}=legacy;
const params=EG.Params.fromJSONObject(group);
export const check=(ok,msg)=>{if(!ok) throw Error(msg);};
export const json=JSON.stringify;
export const hash=value=>id(json(value));
export const tracker=ballot=>encodeBase64(sha256(toUtf8Bytes(json(ballot)))).replace(/=+$/,'');
export const cipherHash=ballot=>hash(ballot.answers[0].choices);
const abi=AbiCoder.defaultAbiCoder();
export const nominationPayload=(name,pub)=>keccak256(abi.encode(['bytes32','bytes32'],[id(name),hash(pub)]));
export const nextRoot=(root,address,digest)=>keccak256(abi.encode(['bytes32','address','bytes32'],[root,address,digest]));
export const signing=(ctx,action,payload)=>getBytes(keccak256(abi.encode(['uint256','address','bytes32','bytes32','string','bytes32'],[ctx.chain,ctx.contract,ctx.id,ctx.digest??ZeroHash,action,payload])));
export const signatureOK=(ctx,action,payload,sig,address)=>verifyMessage(signing(ctx,action,payload),sig)===address;
const scalar=v=>typeof v==='string' && /^(0|[1-9][0-9]{0,77})$/.test(v) && I(v).lesser(params.q);
const element=v=>typeof v==='string' && /^[1-9][0-9]{0,616}$/.test(v) && I(v).lesser(params.p);
const subgroup=v=>element(v) && I(v).modPow(params.q,params.p).equals(1);
function validProof(p){return p && scalar(p.response) && scalar(p.challenge) && element(p.commitment?.A) && element(p.commitment?.B);}
export function newCandidateKey(){
    const secret=params.generate();
    return {secret:secret.toJSONObject(),public:{y:secret.pk.y.toString(),proof:secret.proveKnowledge(EG.fiatshamir_dlog_challenge_generator).toJSONObject()}};
}
function pk(y){return EG.PublicKey.fromJSONObject({...group,y});}
export function verifyCandidateKey(t){
    check(t && typeof t==='object' && t.proof && subgroup(t.y) && t.y!=='1' && scalar(t.proof.response) && scalar(t.proof.challenge) && subgroup(t.proof.commitment),'Aday anahtar biçimi geçersiz.');
    check(pk(t.y).verifyKnowledgeOfSecretKey(EG.DLogProof.fromJSONObject(t.proof),EG.fiatshamir_dlog_challenge_generator),'Aday anahtar sahipliği ispatı geçersiz.');
}
export function election(d){
    check(Array.isArray(d.keys) && d.keys.length===3,'Üç aday anahtarı gerekli.');
    const public_key=pk(d.keys[0].y).multiply(pk(d.keys[1].y)).multiply(pk(d.keys[2].y));
    return {uuid:d.id,get_hash:()=>hash(d),public_key,questions:[{answers:d.candidates,min:1,max:1}]};
}
export function prepare(d,index){
    check(Number.isInteger(index) && index>=0 && index<3,'Bir aday seçin.');
    const v=new H.EncryptedVote(election(d),[[index]]);
    return {ballot:v.toJSONObject(),opening:v.get_audit_trail()};
}
export function audit(d,ballot,opening){
    verifyBallot(d,ballot);
    const e=election(d), v=H.EncryptedVote.fromJSONObject(opening,e);
    const answer=opening.answers[0];
    check(json(v.toJSONObject())===json(ballot) && answer.answer.length===1 && [0,1,2].includes(answer.answer[0]) && answer.randomness.length===3 && answer.randomness.every(scalar) && v.verifyEncryption(e.questions,e.public_key),'Denetim eşleşmedi.');
    return answer.answer[0];
}
export function verifyBallot(d,b){
    check(b.election_uuid===d.id && b.election_hash===hash(d),'Pusula başka seçime ait.');
    const e=election(d);
    const a=b.answers?.[0];
    check(b.answers.length===1 && a.choices.length===3 && a.choices.every(c=>element(c.alpha)&&element(c.beta)) &&
      a.individual_proofs.length===3 && a.individual_proofs.every(p=>p.length===2 && p.every(validProof)) &&
      a.overall_proof.length===1 && a.overall_proof.every(validProof),'Pusula veya ispat biçimi geçersiz.');
    const v=H.EncryptedVote.fromJSONObject(b,e);
    check(json(v.toJSONObject())===json(b),'Pusula serileştirmesi geçersiz.');
    check(v.verifyProofs(e.public_key,()=>{}),'Pusula geçerlilik ispatı reddedildi.');
}
export function aggregate(d,ballots){
    const key=election(d).public_key;
    const total=Array.from({length:3},()=>new EG.Ciphertext(I.one,I.one,key));
    for(const b of ballots) b.answers[0].choices.forEach((c,i)=>total[i]=total[i].multiply(EG.Ciphertext.fromJSONObject(c,key)));
    return total;
}
export function contribution(secret,total){
    const sk=EG.SecretKey.fromJSONObject(secret);
    return total.map(c=>{
        const v=sk.decryptionFactorAndProof(c,EG.fiatshamir_challenge_generator);
        return {factor:v.decryption_factor.toString(),proof:v.decryption_proof.toJSONObject()};
    });
}
export function verifyShare(d,seat,total,share){
    check(Array.isArray(share) && share.length===3,'Aday katkısı eksik.');
    const key=pk(d.keys[seat].y);
    share.forEach((s,i)=>check(subgroup(s.factor) && validProof(s.proof) && key.verifyDecryptionFactor(total[i],I(s.factor),EG.Proof.fromJSONObject(s.proof),EG.fiatshamir_challenge_generator),'Aday çözme ispatı geçersiz.'));
}
export function decrypt(d,total,shares,count){
    check(shares[0] && shares[1] && shares[2],'Üç aday katkısı gerekli.');
    shares.forEach((s,i)=>verifyShare(d,i,total,s));
    const lookup=new Map(); let power=I.one;
    for(let i=0;i<=count;i++){lookup.set(power.toString(),i);power=power.multiply(params.g).mod(params.p);}
    const result=total.map((c,i)=>lookup.get(c.decrypt(shares.map(s=>I(s[i].factor))).m.toString()));
    check(result.every(Number.isInteger) && result.reduce((a,b)=>a+b,0)===count,'Toplam kayıt sayısıyla uyuşmuyor.');
    return result;
}

