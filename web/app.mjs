import {JsonRpcProvider,Wallet,ZeroHash,hexlify,id,randomBytes} from 'ethers';
import {audit,check,cipherHash,contribution,hash,json,newCandidateKey,nominationPayload,prepare,signing,tracker} from '../src/protocol.mjs';
import {context,live} from '../src/ledger.mjs';
import {seal,unlock} from '../src/vault.mjs';

const main=document.querySelector('main'), nav=document.querySelector('nav'), $=s=>document.querySelector(s);
const sections={home:['⌂','Seçim merkezi'],account:['⚿','Kayıt ve oturum'],vote:['✓','Oy pusulası'],track:['⌕','Makbuz takibi'],result:['≡','Sonuçlar'],ledger:['▤','Zincir kayıtları']};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(action,label,secondary=false)=>'<button data-action="'+action+'" class="'+(secondary?'secondary':'')+'">'+label+'</button>';
const input=(key,label,type='text')=>'<label for="'+key+'">'+label+'</label><input id="'+key+'" type="'+type+'" autocomplete="off">';
const panel=(title,body)=>'<section class="panel"><h2>'+title+'</h2>'+body+'</section>';
const fmt=t=>new Date(t*1000).toLocaleString('tr-TR',{dateStyle:'medium',timeStyle:'short'});
const val=id=>$('#'+id)?.value||'';
let meta,s,user,sessionPass='',draft,auditNote='',receipt,observed,locked=false,screen,noticeTimer,lookup='',found;
let localVault;
function notify(msg){clearTimeout(noticeTimer);$('#notice').textContent=msg;if(msg)noticeTimer=setTimeout(()=>$('#notice').textContent='',8500);}
async function api(path,body){
    let r;try{r=await fetch('/api/'+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:json(body)});}catch{throw Error('Bağlantı kesildi. Yeniden deneyin.');}
    const reply=await r.json();if(!r.ok)throw Error(reply.error);return reply;
}
const go=key=>{if(location.hash==='#'+key)render();else location.hash=key;};
function phase(){return s.result?'Sonuç açıklandı':s.closed?'Sayım':s.time>=s.d.end?'Oy verme sona erdi':s.frozen?'Oy verme açık':s.time>=s.d.start?'Otomatik dondurma bekleniyor':s.time>=s.d.nomination?'Adaylık açık':'Kayıt açık';}
function save(name,value){const url=URL.createObjectURL(new Blob([json(value)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
const wallet=()=>new Wallet(user.key);
const candidateSeat=()=>user?s.d.candidateVoters.indexOf(wallet().address):-1;
const ownReceipt=()=>user && s.casts.find(r=>r.voter===wallet().address);
const vaultKey=()=> 'blockvote:'+meta.contract;
function clearSession(){user=null;sessionPass='';localVault=null;draft=null;receipt=null;found=undefined;lookup='';observed=null;auditNote='';sessionStorage.removeItem(vaultKey()+':pending');sessionStorage.removeItem(vaultKey()+':nomPending');}
function home(){
    const title=s.d.title.replace(/^BlockVote\s*•\s*/,''), action=s.result||s.closed?'result':s.frozen?'vote':'account';
    return '<h1>Seçim merkezi</h1><div class="hero"><span class="tag">'+phase()+'</span><h2>'+esc(title)+'</h2><p>'+(!s.frozen?'Aşamalar takvim zamanına göre otomatik ilerler. Aday olan üç seçmen sayım anahtarını birlikte tutar.':s.closed?'Kapanış kaydını ve üç adayın sayım katkılarını inceleyin.':'Üç aday arasından seçiminizi yapın. Şifreli oyunuzu makbuzunuzla takip edin.')+'</p>'+btn('go-'+action,s.closed?'Sayımı incele':s.frozen?'Pusulaya git →':'Kayıt ve adaylık →')+'</div><div class="grid">'+[['Kayıtlı seçmen',s.d.voters.length],['Kabul edilen oy',s.casts.length],['Aday',s.d.candidates.length+' / 3']].map(([k,v])=>'<div class="card"><span>'+k+'</span><strong>'+v+'</strong></div>').join('')+'</div>'+panel('Seçim takvimi','<ul class="steps">'+[['Adaylık başlangıcı',s.d.nomination],['Oy verme başlangıcı',s.d.start],['Oy verme bitişi',s.d.end]].map(([k,v])=>'<li>'+k+'<time>'+fmt(v)+'</time></li>').join('')+'</ul>'+(s.time<s.d.end?'<p>Dondurma, kapanış ve sonuç yayımlama otomatiktir. Yerel test düğümünde beklememek için saati ileri alabilirsiniz.</p>'+btn('advance','Demo saatini ilerlet',true):''))+panel('Oyunuzu takip edin','<p>Makbuzdaki takip koduyla kabul kaydını başka bir oturumdan da bulabilirsiniz.</p>'+btn('go-track','Makbuz takibine git',true));
}
function account(){
    if(user){
        const seat=candidateSeat(), isCand=seat>=0;
        const primary=s.closed && isCand && !s.shares.includes(seat)?btn('go-result','Sayım katkısı sun'):btn('go-vote','Pusulaya git');
        return '<h1>Oturumunuz</h1>'+panel(isCand?'Kayıtlı seçmen · Aday ('+esc(s.d.candidates[seat])+')':'Kayıtlı seçmen','<p>Seçime özgü yerel anahtarınız bu oturumda açık.</p><code>'+wallet().address+'</code><div class="actions">'+primary+btn('backup','Şifreli anahtarı indir',true)+btn('logout','Çıkış yap',true)+'</div>')+panel('Adaylık başvurusu',isCand?'<p>İmzalı başvurunuz ve aday şifreleme anahtarınız zincirde kayıtlı. Güncel şifreli anahtar yedeğinizi indirmeyi unutmayın.</p>':phase()==='Adaylık açık' && s.d.candidates.length<3?input('name','Kurgusal aday adı')+btn('nominate','Başvuruyu imzala'):s.d.candidates.length===3?'<p>Üç aday başvurusu tamamlandı.</p>':'<p>Adaylık başvuruları takvimdeki adaylık döneminde alınır.</p>');
    }
    const names=Object.keys(meta.vaults), backup=localStorage.getItem(vaultKey());
    return '<h1>Kayıt ve oturum</h1><p class="intro">Seçmen anahtarınızı bu cihazda açın veya davetinizle oluşturun.</p>'+
       (names.length?panel('Sınıf demosu','<label for="identity">Rol kartı</label><select id="identity">'+names.map(n=>'<option>'+esc(n)+'</option>').join('')+'</select>'+input('demoPass','Kart parolası','password')+btn('demo-login','Oturum aç')+'<p>Kart parolaları kurulum klasöründeki <code>.local/cards.json</code> dosyasında.</p>'):'')+
       (backup?panel('Bu tarayıcıdaki anahtar',input('savedPass','Anahtar parolası','password')+btn('saved-login','Anahtarımı aç')):'')+
       panel('Davetle kayıt',input('invite','Tek kullanımlık davet','password')+input('password','Yeni anahtar parolası (en az 10 karakter)','password')+btn('register','Anahtar üret ve kaydol'))+
       panel('Yedekten geri yükle',input('backupFile','Şifreli anahtar dosyası','file')+input('importPass','Dosya parolası','password')+btn('restore','Yedeği aç',true));
}
function vote(){
    let body='<h1>Oy pusulası</h1><p class="intro">'+esc(s.d.title)+'</p>';
    if(!user)return body+panel('Seçmen oturumu gerekli','<p>Oy vermek için bu seçime kayıtlı anahtarınızı açın.</p>'+btn('go-account','Oturum aç'));
    const saved=ownReceipt();
    if(saved)return body+panel('Oyunuz kaydedildi',receiptHTML(saved));
    if(phase()!=='Oy verme açık')return body+panel(phase(),'<p>Oy verme işlemi bu aşamada kapalı.</p>');
    if(draft)return body+panel('Şifreli pusulanız hazır','<p>Tercihiniz: <b>'+esc(s.d.candidates[draft.index])+'</b></p><p>Bu pusulanın takip kodu</p><code>'+esc(tracker(draft.ballot))+'</code><p>Denetim seçerseniz bu pusula açılır ve gönderime kapanır. Oy vermek için yeni bir pusula hazırlarsınız.</p><div class="actions">'+btn('cast','Oyumu gönder')+btn('audit','Bu pusulayı denetle',true)+btn('discard','Seçimimi değiştir',true)+'</div>');
    return body+(auditNote?'<p class="note">'+esc(auditNote)+'</p>':'')+panel('Bir aday seçin','<fieldset><legend>Tek tercih</legend>'+s.d.candidates.map((c,i)=>'<label class="choice"><input type="radio" name="pick" value="'+i+'">'+esc(c)+'</label>').join('')+'</fieldset>'+btn('prepare','Şifreli pusulayı hazırla')+'<details><summary>Kriptografik ayrıntıları göster</summary><p>Cihazınız üç seçeneği ayrı ayrı şifreler ve toplamın bir olduğunu gösteren ispat üretir. Pusulayı denetlemek cihazın davranışını örnekleme yoluyla sınar.</p></details>');
}
function receiptHTML(r){return '<p>Takip kodu</p><code>'+esc(r.code)+'</code><p>Blok '+r.height+' · '+(s.closed?'Kapanış kümesine dahil':'Kabul edildi')+'</p><details><summary>İşlem ve seçim kimliği</summary><code>'+esc(r.tx)+'</code><p><code>'+esc(s.d.id)+'</code></p></details><div class="actions">'+btn('verify-receipt','Oyumu doğrula')+btn('copy','Kodu kopyala',true)+btn('download-receipt','Makbuzu indir',true)+'</div>';}
function track(){return '<h1>Makbuz takibi</h1>'+panel('Kaydı sorgula',input('code','Pusula takip kodu')+btn('lookup','Kaydı bul')+(found===undefined?'':found?'<p class="note">Kayıt bulundu · Blok '+found.height+' · '+(s.closed?'Kapanış kümesine dahil':'Kabul edildi')+'</p><code>'+esc(found.tx)+'</code>':'<p class="note">Bu kodla eşleşen kabul kaydı bulunamadı.</p>'));}
function result(){
    const result=s.result, seat=candidateSeat();
    let body;
    if(result){
        const leaders=s.d.candidates.filter((_,i)=>result[i]===Math.max(...result));
        body='<div class="results">'+result.map((v,i)=>'<div><b>'+esc(s.d.candidates[i])+'</b><span>'+v+' oy · %'+(s.casts.length?100*v/s.casts.length:0).toLocaleString('tr-TR',{maximumFractionDigits:1})+'</span></div>').join('')+'</div>'+'<p class="note">'+(!s.casts.length?'Oy kullanılmadı. Kazanan yok.':leaders.length>1?'Beraberlik · '+leaders.map(esc).join(', '):'En yüksek oy · '+esc(leaders[0]))+'</p><p>Oranların paydası '+s.casts.length+' kabul edilmiş pusuladır. Küçük gruplarda toplamlar tercihleri gösterebilir.</p>';
    }else if(!s.closed){
        body='<p>Oy verme süresi dolduğunda seçim otomatik kapanır; ardından üç aday sayım katkısı sunar.</p>';
    }else{
        const statusList='<ul class="steps">'+s.d.candidates.map((c,i)=>'<li>'+esc(c)+'<span>'+(s.shares.includes(i)?'Katkı kaydedildi':'Bekleniyor')+'</span></li>').join('')+'</ul>';
        const action=seat>=0?(!s.shares.includes(seat)?btn('share','Kapanışı doğrula ve katkı sun'):'<p class="note">Katkınız kaydedildi. Diğer adayların katkısı bekleniyor.</p>'):!user?btn('go-account','Aday oturumu aç',true):'<p>Yalnızca üç aday sayım katkısı sunabilir. Üçüncü katkı gelince sonuç otomatik yayımlanır.</p>';
        body='<p>Üç adayın tamamının katkısı gelince sonuç otomatik yayımlanır.</p>'+statusList+action;
    }
    return '<h1>Seçim sonuçları</h1>'+panel(result?'Doğrulanmış sonuç':phase(),body)+panel('Bağımsız kontrol','<p>Katılım '+s.casts.length+' / '+s.d.voters.length+' kayıtlı seçmen. Aday katkısı '+s.shares.length+' / 3.</p>'+(s.closed?'<p>Kapanış bloğu '+s.closed+'</p><code>'+esc(s.closeHash)+'</code>':'')+'<div class="actions">'+btn('verify','Zincirden doğrula')+btn('export','Denetim paketini indir',true)+'</div>'+(observed?'<p class="note">'+esc(observed)+'</p>':''));
}
function ledger(){return '<h1>Zincir kayıtları</h1><p class="intro">Sözleşmedeki işlemler, en yeniden en eskiye.</p>'+panel('İşlem geçmişi',s.logs.slice().reverse().map(r=>'<div class="record"><b>'+esc(({Created:'Seçim oluşturuldu',Registered:'Seçmen kaydı',Candidate:'İmzalı adaylık ve anahtar',Frozen:'Tanım donduruldu',Spoiled:'Pusula denetimi',Cast:'Şifreli oy',Closed:'Kapanış',Share:'Aday sayım katkısı',Result:'Sonuç kaydı'})[r.type])+'</b> · Blok '+r.height+'<code>'+esc(r.tx)+'</code>'+(r.digest?'<small>Kayıt özeti</small><code>'+esc(r.digest)+'</code>':'')+'</div>').join(''));}
const pages={home,account,vote,track,result,ledger};
function render(){
    screen=location.hash.slice(1);if(!Object.hasOwn(pages,screen))screen='home';
    nav.innerHTML=Object.entries(sections).map(([k,[icon,label]])=>'<a href="#'+k+'" '+(screen===k?'aria-current="page"':'')+'><i aria-hidden="true">'+icon+'</i>'+label+'</a>').join('');
    main.innerHTML=pages[screen]();$('#session').textContent=user?'Oturumum':'Oturum aç';
    if(locked)main.querySelectorAll('button').forEach(b=>b.disabled=true);
    if($('#code'))$('#code').value=lookup;
}
let stateRequest=0;
async function refresh(){
    const sequence=++stateRequest,next=await api('state');
    if(sequence!==stateRequest)return;
    s=next;render();
}
const provider=()=>new JsonRpcProvider(meta.rpc,meta.chain,{cacheTimeout:-1,batchStallTime:1});
async function fromChain(mode){const p=provider();try{return await live(p,meta,mode);}finally{p.destroy();}}
async function enter(vault,password){
    const who=await unlock(vault,password);check(who.contract===meta.contract,'Anahtar başka seçime ait.');
    const pendingKey=vaultKey()+':nomPending', pending=sessionStorage.getItem(pendingKey);
    if(!who.secret && pending){
        try{
            const v=await unlock(JSON.parse(pending),password);
            const addr=new Wallet(who.key).address, seat=s?.d?.candidateVoters?.indexOf(addr)??-1;
            if(v.address===addr && seat>=0 && s.d.keys[seat]?.y===v.secret.public_key.y){
                who.secret=v.secret;
                vault=await seal(who,password);
                localStorage.setItem(vaultKey(),json(vault));
                sessionStorage.removeItem(pendingKey);
            }
        }catch{}
    }
    user=who;sessionPass=password;localVault=vault;localStorage.setItem(vaultKey(),json(vault));go('account');
}
async function run(action){
    if(action.startsWith('go-'))return go(action.slice(3));
    if(action==='demo-login')return enter(meta.vaults[val('identity')],val('demoPass'));
    if(action==='saved-login')return enter(JSON.parse(localStorage.getItem(vaultKey())),val('savedPass'));
    if(action==='restore'){const f=$('#backupFile').files[0];check(f,'Anahtar dosyasını seçin.');return enter(JSON.parse(await f.text()),val('importPass'));}
    if(action==='backup')return save('blockvote-anahtar.json',localVault);
    if(action==='logout'){clearSession();localStorage.removeItem(vaultKey());go('account');return;}
    if(action==='register'){
        const invite=val('invite'), password=val('password'),{role}=await api('role',{invite});
        const saved=sessionStorage.getItem(vaultKey()+':pending');let req,who;
        if(saved){const v=await unlock(JSON.parse(saved),password);check(v.invite===invite,'Bu oturumda başka bir davetle kayıt bekliyor.');({req,who}=v);}
        else{
            const w=new Wallet(hexlify(randomBytes(32)));who={role,key:w.privateKey,contract:meta.contract};
            req={address:w.address,sig:await w.signMessage(signing({...context(s.d),digest:ZeroHash},'register',id(invite)))};
            sessionStorage.setItem(vaultKey()+':pending',json(await seal({invite,req,who},password)));
        }
        const v=await seal(who,password);await api('register',{invite,...req});sessionStorage.removeItem(vaultKey()+':pending');
        await enter(v,password);await refresh();return;
    }
    if(action==='nominate'){
        const w=wallet(), name=val('name').trim();
        check(name.length>=2 && name.length<=40,'Kurgusal ad 2–40 karakter olmalı.');
        const pendingKey=vaultKey()+':nomPending';
        const saved=sessionStorage.getItem(pendingKey);
        let req,secret;
        if(saved){
            const v=await unlock(JSON.parse(saved),sessionPass);
            if(v.address===w.address && v.name===name)({req,secret}=v);
        }
        if(!req){
            const k=newCandidateKey();secret=k.secret;
            const sig=await w.signMessage(signing({...context(s.d),digest:ZeroHash},'nominate',nominationPayload(name,k.public)));
            req={address:w.address,name,key:k.public,sig};
            sessionStorage.setItem(pendingKey,json(await seal({address:w.address,name,req,secret},sessionPass)));
        }
        await api('nominate',req);
        sessionStorage.removeItem(pendingKey);
        user={...user,secret};
        localVault=await seal(user,sessionPass);
        localStorage.setItem(vaultKey(),json(localVault));
        notify('Adaylığınız ve şifreleme anahtarınız kaydedildi. Güncel yedeğinizi indirmeniz önerilir.');
        return refresh();
    }
    if(action==='prepare'){const pick=$('input[name=pick]:checked');check(pick,'Bir aday seçin.');const index=Number(pick.value);draft={...prepare(s.d,index),index};auditNote='';return render();}
    if(action==='discard'){draft=null;return render();}
    if(action==='audit'){
        const w=wallet(),cipher=cipherHash(draft.ballot),sig=await w.signMessage(signing(context(s.d),'audit',cipher));
        await api('audit',{cipher,address:w.address,sig});
        const index=audit(s.d,draft.ballot,draft.opening);
        const attestation={definition:s.d,ballot:draft.ballot,opening:draft.opening};
        draft=null;save('yerel-pusula-denetimi.json',attestation);
        auditNote='Denetim geçti. Şifrelenen tercih: '+s.d.candidates[index]+'. Dosya yalnızca cihazınıza indirildi. Oy vermek için yeni pusula hazırlayın.';return render();
    }
    if(action==='cast'){
        const w=wallet(),ballot=draft.ballot;
        const sig=await w.signMessage(signing(context(s.d),'cast',hash(ballot)));notify('Gönderiliyor…');
        receipt=await api('cast',{address:w.address,ballot,sig});draft=null;auditNote='';await refresh();notify('Kaydedildi · Blok '+receipt.height);return;
    }
    if(action==='verify-receipt'){lookup=(ownReceipt()||receipt).code;found=undefined;go('track');return;}
    if(action==='copy')return navigator.clipboard.writeText((ownReceipt()||receipt).code).then(()=>notify('Takip kodu kopyalandı.'));
    if(action==='download-receipt')return save('blockvote-makbuz.json',{election:s.d.id,...(ownReceipt()||receipt)});
    if(action==='lookup'){lookup=val('code').trim();check(lookup,'Takip kodunu girin.');const {checked}=await fromChain(s.closed?'closed':'open');found=checked.receipts.find(r=>r.code===lookup)||null;return render();}
    if(action==='verify'){
        const {checked}=await fromChain('result');
        if(json(checked.result)!==json(s.result)){observed='Ekrandaki sonuç zincirle uyuşmuyor. Zincirde doğrulanan sayılar: '+checked.result.join(', ');s.result=checked.result;return render();}
        observed=checked.receipts.length+' pusulanın yetkisi, imzası, geçerlilik ispatı, kapanış özeti, üç aday katkısı ve aday toplamları zincirden doğrulandı.';return render();
    }
    if(action==='export')return save('blockvote-denetim.json',await api('package'));
    if(action==='share'){
        const seat=candidateSeat();check(seat>=0,'Yalnızca bu seçimin adayları sayım katkısı sunabilir.');
        check(user.secret,'Bu yedek adaylık öncesine ait; adaylık sonrası yedeğinizi yükleyin.');
        const {checked}=await fromChain('closed');
        check(checked.anchor.block===s.closeHash && checked.definition.keys[seat].y===user.secret.public_key.y,'Kapanış veya aday anahtarı eşleşmedi.');
        if(checked.shares[seat]){notify('Önceki katkınız zincirde doğrulandı.');return refresh();}
        const part=contribution(user.secret,checked.total);
        const sig=await wallet().signMessage(signing(context(checked.definition),'share',hash(part)));
        await api('share',{seat,part,sig});notify('Katkınız kaydedildi.');return refresh();
    }
    if(action==='advance'){await api('advance',{});notify('Zincir durumu güncellendi.');return refresh();}
}
async function act(event){
    const button=event.target.closest('[data-action]');if(!button||locked)return;
    locked=true;main.setAttribute('aria-busy','true');main.querySelectorAll('button').forEach(b=>b.disabled=true);
    try{await run(button.dataset.action);}catch(err){notify(err.message||'İşlem tamamlanamadı.');}
    finally{locked=false;main.removeAttribute('aria-busy');main.querySelectorAll('button').forEach(b=>b.disabled=false);}
}
document.addEventListener('click',act);$('#session').onclick=()=>go('account');
window.addEventListener('hashchange',()=>{if(s){refresh().then(()=>main.focus()).catch(e=>notify(e.message));}});
async function boot(){try{meta=await api('meta');await refresh();}catch{main.innerHTML='<h1>Bağlantı kurulamadı</h1><p>Zincir ile web uygulamasının çalıştığını kontrol edin.</p><button id="retry">Yeniden dene</button>';$('#retry').onclick=boot;}}
boot();

