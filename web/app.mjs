import {JsonRpcProvider,Wallet,ZeroHash,hexlify,id,randomBytes} from 'ethers';
import {audit,check,cipherHash,contribution,hash,json,newTrustee,prepare,signing,tracker} from '../src/protocol.mjs';
import {context,live} from '../src/ledger.mjs';
import {seal,unlock} from '../src/vault.mjs';

const main=document.querySelector('main'), nav=document.querySelector('nav'), $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=t=>new Date(t*1000).toLocaleString('tr-TR',{dateStyle:'medium',timeStyle:'short'});
const val=id=>$('#'+id)?.value||'';
let meta,s,user,draft,auditNote='',receipt,observed,locked=false,screen,noticeTimer,adminKey='',lookup='',found;
let localVault,issuedInvite='';
function notify(msg,error=false){$('#notice').classList.toggle('error',error);clearTimeout(noticeTimer);$('#notice').textContent=msg;if(msg)noticeTimer=setTimeout(()=>$('#notice').textContent='',8500);}
async function api(path,body){
    let r;try{r=await fetch('/api/'+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:json(body)});}catch{throw Error('Bağlantı kesildi. Yeniden deneyin.');}
    const reply=await r.json();if(!r.ok)throw Error(reply.error);return reply;
}
const go=key=>{if(location.hash==='#'+key)render();else location.hash=key;};
function phase(){return s.result?'Sonuç açıklandı':s.closed?'Sayım':s.time>=s.d.end?'Oy verme sona erdi':s.frozen?'Oy verme açık':s.time>=s.d.start?'Dondurma bekleniyor':s.time>=s.d.nomination?'Adaylık açık':'Kayıt açık';}
function save(name,value){const url=URL.createObjectURL(new Blob([json(value)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
const wallet=()=>new Wallet(user.key);
const ownReceipt=()=>user?.role==='voter' && s.casts.find(r=>r.voter===wallet().address);
const vaultKey=()=> 'blockvote:'+meta.contract;
function clearSession(){loginPath=null;verified=null;shareError='';audited=null;pendingAdmin=null;user=null;adminKey='';issuedInvite='';localVault=null;draft=null;receipt=null;found=undefined;lookup='';observed=null;auditNote='';sessionStorage.removeItem(vaultKey()+':pending');}

const routes={
    home:['Block','Vote','BlockVote, Seçim merkezi','BlockVote','Seçim merkezi'],
    vote:['Pu','sula','Oy pusulası','Oy pusulası'],
    track:['Mak','buz','Makbuz takibi','Makbuz'],
    result:['Sonuç','lar','Seçim sonuçları','Sonuçlar','Sonuçlar'],
    ledger:['Zin','cir','Zincir kayıtları','Zincir'],
    account:['Otu','rum','Kayıt ve oturum','Oturum aç'],
    trustee:['Görev','li','Görevli işlemleri','Görevli'],
    admin:['Yöne','tim','Seçim yönetimi','Yönetim','Yönetim'],
    offline:['Kop','tu','Bağlantı kurulamadı']
};
let scenario=0, loginPath=null, audited=null, busyAction='', verified=null, shareError='';
let logFilter='all', logPage=0, selectedTx='', pendingAdmin=null;
const btn=(action,label,secondary=false)=>`<button type="button" data-action="${esc(action)}" class="${secondary?'secondary':''}">${esc(label)}</button>`;
const actions=(...items)=>'<div class="actions">'+items.join('')+'</div>';
const h2=text=>'<h2>'+esc(text)+'</h2>';
const word=(text,error=false,label='')=>`<h2 class="word${error?' error':''}"${label?' aria-label="'+esc(label)+'"':''}>${esc(text)}</h2>`;
const hint=text=>'<p class="hint">'+esc(text)+'</p>';
const lead=text=>'<p class="lead">'+esc(text)+'</p>';
const mono=text=>'<span class="mono">'+esc(text)+'</span>';
const code=text=>'<code>'+esc(text)+'</code>';
const input=(key,label,type='text')=>`<label for="${key}">${esc(label)}</label><input id="${key}" type="${type}" autocomplete="off">`;
const list=rows=>'<div class="edge list">'+rows.join('')+'</div>';
function row(action,title,detail,active,compact=false){
    return `<button type="button" class="row${compact?' compact':''}" data-action="${esc(action)}" aria-pressed="${active}"><strong>${esc(title)}</strong><span class="meta${compact?' truncate':''}">${esc(detail)}</span></button>`;
}
function facts(pairs,extra=''){
    return '<dl class="numbers '+extra+'">'+pairs.map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
}
function layout(route,left,right){
    const [a,b,title]=routes[route],label=route==='account' && user?'Oturumunuz':title;
    return `<h1 class="${route}" aria-label="${esc(label)}"><span aria-hidden="true">${a}</span><span aria-hidden="true">${b}</span></h1>
    <div class="split"><section class="pane dark" aria-label="Bilgi ve seçenekler">${left}</section>
    <section class="pane light ${['vote','trustee','admin'].includes(route)?'first-mobile':''}" aria-label="İşlem ve sonuç" tabindex="-1">${right}</section></div>`;
}
function footer(title,subtitle,button){
    return '<div class="foot"><p><strong>'+esc(title)+'</strong><span>'+esc(subtitle)+'</span></p>'+button+'</div>';
}
const scenarios=[
    ['İkinci kez oy ver','oyunu değiştirme','Reddedildi','Her seçmenin tek oy hakkı var. Gönderilen ilk oy geçerlidir.','İlk oy','Sayılır','İkinci oy','Sandığa girmez'],
    ['Başkasının yerine oy ver','kimlik taklidi','Reddedildi','Pusula kayıtlı seçmenin kendi anahtarıyla imzalanır.','Kayıtlı imza','Kabul edilir','Başka imza','Reddedilir'],
    ['Süre dolunca oy ver','geç kalan oy','Reddedildi','Oy verme bitişine ulaşan blokta yeni oy kabul edilmez.','Süresinde','Kabul edilir','Süre dolunca','Sandığa girmez'],
    ['Sandığı tek başına aç','tek görevli','Kapalı','Toplamı açmak için iki görevlinin de katkısı gerekir.','Tek katkı','Beklenir','İki katkı','Toplam açılır'],
    ['Sonucu değiştir','oy kaydırma','Yakalandı','Toplam oy aynı kalsa bile değişiklik denetimde ortaya çıkar.','Gerçek sonuç','Doğrulanır','Değiştirilen sonuç','Reddedilir']
];
function home(){
    const [, ,answer,description,first,v1,second,v2]=scenarios[scenario];
    const left=list(scenarios.map(([title,detail],i)=>row('scenario-'+i,title,detail,i===scenario)))+
        footer('Oyunuz sandıkta mı?','Takip koduyla kontrol edin, oturum gerekmez',btn('go-track','Makbuzu sorgula',true));
    const destination=s.closed?'result':phase()==='Oy verme açık'?'vote':'account';
    return layout('home',left,word(answer,scenario!==3)+lead(description)+facts([[first,esc(v1)],[second,esc(v2)]],scenario===3?'home-facts':'home-facts rejected')+
        footer(s.d.title.replace(/^BlockVote\s*•\s*/,''),s.d.candidates.length+' aday · Kapanış '+fmt(s.d.end),
        btn('go-'+destination,{result:'Sayımı incele',vote:'Oy ver',account:'Oturuma git'}[destination])));
}
function cipherRows(values,placeholder,openIndex){
    return list(s.d.candidates.map((name,i)=>{
        const value=values?.[i];
        const pair=value?['alpha','beta'].map((part,j)=>`<span class="mono truncate" title="${esc(value[part])}">${j?'β':'α'} ${esc(value[part])}</span>`).join(''):mono(placeholder);
        return '<div class="cipher"><div><strong>'+esc(name)+'</strong>'+pair+'</div>'+(openIndex===undefined?'':'<b class="digit">'+Number(i===openIndex)+'</b>')+'</div>';
    }));
}
function choices(){
    return h2('Adayınızı seçin')+'<fieldset class="edge list"><legend class="sr-only">Adaylar, tek tercih</legend>'+
        s.d.candidates.map((name,i)=>`<label class="choice"><input name="pick" type="radio" value="${i}">${esc(name)}</label>`).join('')+'</fieldset>'+
        actions(btn('prepare','Şifreli pusulayı hazırla'))+hint('Tercihiniz bu tarayıcıda şifrelenir. Hazırlamak oy göndermez.');
}
function vote(){
    const saved=ownReceipt()||receipt, preview=draft||audited;
    const left=saved
        ? h2('Şifreli pusulanız zincirde')+'<div class="code-note">Takip kodu'+code(saved.code)+'</div>'
        : h2('Zincire giden')+cipherRows(preview?.ballot.answers[0].choices,'Şifre bekleniyor',audited?.index)+
          '<div class="code-note">Takip kodu'+mono(preview?tracker(preview.ballot):'Pusula hazırlanınca oluşur')+'</div>';
    let right;
    if(user?.role!=='voter')right=h2('Seçmen oturumu gerekli')+word('Önce oturum')+lead('Oy vermek için bu seçime kayıtlı anahtarınızı açın.')+actions(btn('go-account','Oturum aç'));
    else if(saved)right=h2('Zincir kabul etti')+word('Kaydedildi',false,'Oyunuz kaydedildi')+facts([['Blok',esc(saved.height)],['İşlem',mono(saved.tx)]])+
        actions(btn('verify-receipt','Oyumu doğrula'),btn('copy','Kodu kopyala',true),btn('download-receipt','Makbuzu indir',true))+hint('Takip kodunu saklayın. Kod tercihinizi göstermez.');
    else if(phase()!=='Oy verme açık')right=h2(phase())+word('Kapalı')+lead('Oy verme işlemi bu aşamada kapalı.')+actions(btn('go-result','Sonuçlara git'));
    else if(busyAction==='cast')right=h2('İmzalanıyor ve zincire yazılıyor')+word('Gönderiliyor')+lead('Bu pencereyi kapatmayın. Yanıt gelmezse aynı pusulayı yeniden gönderebilirsiniz.');
    else if(draft)right=h2('Pusulanız hazır, henüz gönderilmedi')+word(s.d.candidates[draft.index])+lead('Gönderirseniz oyunuz değişmez. Denetlerseniz bu pusula açılır, oy vermek için yenisini hazırlarsınız.')+
        actions(btn('cast','Oyumu gönder'),btn('audit','Bu pusulayı denetle',true),btn('discard','Seçimimi değiştir',true));
    else if(auditNote)right=h2('Denetim geçti, bu pusula artık gönderilemez')+word('Tutarlı')+lead(auditNote)+hint('Açılış dosyası tercihinizi gösterir. Paylaşmayın.')+actions(btn('new-ballot','Yeni pusula hazırla'))+'<div class="block">'+choices()+'</div>';
    else right=choices();
    return layout('vote',left,right);
}
function track(){
    const recent=s.casts.slice(-5).reverse();
    const left=h2('Takip kodunuz')+'<form id="lookup-form"><label class="sr-only" for="code">Pusula takip kodu</label><div class="lookup"><input id="code" class="mono" autocomplete="off" spellcheck="false" placeholder="Pusula takip kodu"><button type="submit" data-action="lookup">Kaydı bul</button></div></form>'+
        hint('Oturum açmanız gerekmez. Kod tercihinizi göstermez.')+'<div class="block">'+h2('Sandıktaki pusulalar')+'</div>'+
        list(recent.map(r=>row('receipt-'+r.tx,'Blok '+r.height,r.code,r.code===lookup,true)));
    let right=h2('Zincirin yanıtı');
    if(busyAction==='lookup')right+=word('Okunuyor')+lead('Kayıtlar doğrudan zincirden okunup doğrulanıyor.');
    else if(found===undefined)right+=word('Kod girin')+lead('Makbuzdaki 43 karakterlik takip kodunu yapıştırın.');
    else if(!found)right+=word('Kayıt yok',true)+lead('Bu kodla eşleşen kabul kaydı bulunamadı.')+hint('Büyük ve küçük harflere dikkat edin.');
    else right+=word('Sandıkta')+lead('Kayıt bulundu · Blok '+found.height+' · Kabul edildi')+
        facts([['Durum',s.closed?'Kapanış kümesine dahil':'Kabul edildi, kapanışı bekliyor'],['Takip kodu',mono(found.code)],['İşlem',code(found.tx)]])+
        actions(btn('show-ledger','Zincirde göster'),btn('save-found','Makbuzu indir',true));
    return layout('track',left,right);
}


const paths={
    kart:['Rol kartı','sınıf demosu'],kayitli:['Bu tarayıcıdaki anahtar','daha önce girdiniz'],
    davet:['Davetle kayıt','ilk kez'],yedek:['Yedekten geri yükle','şifreli dosya']
};
function account(){
    const names=Object.keys(meta.vaults),hasSaved=Boolean(localStorage.getItem(vaultKey()));
    const available=Object.keys(paths).filter(k=>(k!=='kart'||names.length)&&(k!=='kayitli'||hasSaved));
    const path=available.includes(loginPath)?loginPath:hasSaved?'kayitli':names.length?'kart':'davet';
    const left=h2('Nasıl gireceksiniz?')+list(available.map(k=>user?
        '<div class="row"><strong>'+paths[k][0]+'</strong><span class="meta">'+paths[k][1]+'</span></div>':
        row('yol-'+k,...paths[k],k===path)))+hint('Ortak cihazda işiniz bitince çıkış yapın. Çıkış, bu cihazdaki anahtar kopyasını siler.');
    let right='';
    if(user){
        const voter=user.role==='voter';
        const items=voter?[['İmza adresi',code(wallet().address)],['Oy hakkı',ownReceipt()?'Kullanıldı':'Kullanılmadı']]:[];
        right=h2(voter?'Kayıtlı seçmen':'Görevli '+(user.seat+1))+word('Oturum açık')+facts([...items,['Seçim dönemi',esc(phase())]]);
        if(voter && s.nominated.includes(wallet().address))right+=lead('İmzalı başvurunuz zincirde kayıtlı.');
        else if(voter && phase()==='Adaylık açık')right+=h2('Adaylık başvurusu')+input('name','Kurgusal aday adı, 2–40 karakter')+actions(btn('nominate','Başvuruyu imzala'));
        right+=actions(btn(voter?'go-vote':'go-trustee',voter?'Pusulaya git':'Görevli işlemleri'),btn('backup','Şifreli anahtarı indir',true),btn('logout','Çıkış yap',true));
    }else{
        right=h2(paths[path][0]);
        if(path==='kart')right+=lead('Sınıf demosu için size verilen kartı seçip parolasını girin.')+
            '<label for="identity">Rol kartı</label><select id="identity">'+names.map(n=>'<option>'+esc(n)+'</option>').join('')+'</select>'+
            input('demoPass','Kart parolası','password')+actions(btn('demo-login','Oturum aç'));
        if(path==='kayitli')right+=lead('Anahtarınız burada şifreli duruyor. Parolanız onu yalnız bu sekmede açar.')+
            input('savedPass','Anahtar parolası','password')+actions(btn('saved-login','Anahtarımı aç'));
        if(path==='davet')right+=lead('Anahtarınız bu cihazda üretilir. Daveti bir kez kullanabilirsiniz.')+input('invite','Davet','password')+
            input('password','Yeni parola, en az 10 karakter','password')+actions(btn('register','Anahtar üret ve kaydol'));
        if(path==='yedek')right+=lead('Daha önce indirdiğiniz şifreli anahtar dosyasını açın.')+input('backupFile','Anahtar dosyası','file')+
            input('importPass','Dosya parolası','password')+actions(btn('restore','Yedeği aç'));
        right='<div class="form-body">'+right+'</div>';
    }
    return layout('account',left,right);
}
function seats(){
    return '<div class="seats">'+[0,1].map(i=>{
        const done=s.shares.includes(i);
        return '<div class="'+(done?'done':'')+'"><strong>Görevli '+(i+1)+'</strong>'+(done?'Katkı sundu':s.closed?'Katkı bekleniyor':'Kapanışı bekliyor')+'</div>';
    }).join('')+'</div>';
}
function passed(labels){
    return '<div class="checks">'+labels.map(label=>'<div><strong>'+esc(label)+'</strong>Geçti</div>').join('')+'</div>';
}
function trustee(){
    const anchor=verified?.anchor;
    const items=[['Kapanış bloğu',esc(s.closed||'Henüz yok')],['Blok özeti',mono(s.closeHash||'Kapanışta oluşur')]];
    if(anchor && anchor.block===s.closeHash)items.push(['Sıralı özet',mono(anchor.root)]);
    items.push(['Pusula',esc(s.casts.length+' / '+s.d.voters.length)]);
    const left=h2('Kapanış kümesi')+facts(items)+h2('Katkılar')+seats();
    let right;
    if(user?.role!=='trustee')right=h2('Görevli oturumu gerekli')+word('Önce oturum')+lead('Görevli anahtarınızla oturum açın.')+actions(btn('go-account','Görevli oturumu aç'));
    else{
        right=h2('Görevli '+(user.seat+1));
        if(busyAction==='share')right+=word('Doğrulanıyor');
        else if(s.shares.includes(user.seat)){
            right+=word('Katkı kayıtlı')+lead('Katkınız kaydedildi')+hint(s.shares.length===2?'İki katkı tamam.':'Diğer görevlinin katkısı bekleniyor.');
            if(verified?.shareSeat===user.seat)right+=passed(['Seçmen yetkileri','İmzalar','Geçerlilik ispatları','Kapanış özeti','Görevli anahtarı','Şifreli toplam']);
            right+=actions(btn('go-result','Sonuçlara git'));
        }else if(!s.closed)right+=word('Bekleyin')+lead('Kapanış zincire yazılınca katkınızı buradan sunabilirsiniz.');
        else right+=(shareError?word('Durduruldu',true)+lead(shareError):word('Sıra sizde')+lead('Kapanış kümesi bu tarayıcıda doğrulanır. Ardından yalnız şifreli toplam için katkınız üretilir.'))+
            actions(btn('share','Kapanışı doğrula ve katkı sun'))+hint('Kapanış bloğunun özetini diğer görevliyle karşılaştırın.');
        right+=actions(btn('backup','Şifreli anahtarı indir',true));
    }
    return layout('trustee',left,right);
}
const stages=['Kayıt açık','Adaylık açık','Dondurma bekleniyor','Oy verme açık','Oy verme sona erdi','Sayım','Sonuç açıklandı'];
const adminLabels={advance:'Demo saatini ilerlet',freeze:'Tanımı dondur',close:'Seçimi kapat',publish:'Sonucu doğrula ve yayımla'};
function admin(){
    const stage=phase(),current=stages.indexOf(stage);
    const dates=[null,s.d.nomination,s.d.start,s.d.start,s.d.end];
    const left=h2('Takvim')+list(stages.map((name,i)=>{
        const stamp=i===0?'Davetle kayıt':dates[i]?fmt(dates[i]):i===5?'görevliler':'zincirde';
        return '<div class="row'+(i===current?' current':'')+'"><strong>'+esc(name)+'</strong><span class="meta">'+esc(i<current?'Tamam':stamp)+'</span></div>';
    }));
    let right=h2('Şu anki aşama')+word(stage)+facts([['Seçmen',s.d.voters.length+' kayıtlı'],['Aday',s.d.candidates.length+' / 3'],['Görevli',s.closed?s.shares.length+' / 2 katkı sundu':s.d.trustees.filter(Boolean).length+' / 2']]);
    const hints=['Seçmenler davetle kaydolur. Saat ilerleyince kayıt kapanır.','Oy verme saatine geçmeden önce üç adayın imzalı başvurusunu tamamlayın.','Tanım dondurulunca seçmenler, adaylar ve görevliler sabitlenir.',
        s.casts.length+' / '+s.d.voters.length+' oy kabul edildi. Saat ilerlerse oy verme biter.','Kapanış, sandıktaki pusulaları ve sıralı özeti zincire yazar.',
        s.shares.length===2?'İki katkı tamam. Sonuç yayımlanabilir.':'İki görevlinin katkısı bekleniyor.','Sonuç zincire yazıldı.'];
    right+=lead(hints[current])+input('adminKey','Yerel yönetici anahtarı','password');
    if(pendingAdmin){
        const warnings={advance:'Takvim bir sonraki döneme ilerleyecek.',freeze:'Seçim tanımı sabitlenecek.',close:'Sandık kapanacak.',publish:'Doğrulanan sonuç yayımlanacak.'};
        right+='<p class="warning block">'+(pendingAdmin==='advance'&&s.frozen?'Oy verme hemen bitecek.':warnings[pendingAdmin])+' Bu işlem geri alınamaz.</p>'+
            actions(btn('admin-confirm','Onayla · '+adminLabels[pendingAdmin]),btn('cancel-confirm','Vazgeç',true));
    }else{
        const buttons=[];
        if(s.time<s.d.end)buttons.push(btn('admin-advance',adminLabels.advance));
        if(!s.frozen && s.time>=s.d.start && s.time<s.d.end)buttons.push(btn('admin-freeze',adminLabels.freeze));
        if(s.frozen && !s.closed && s.time>=s.d.end)buttons.push(btn('admin-close',adminLabels.close));
        if(s.closed && !s.result && s.shares.length===2)buttons.push(btn('admin-publish',adminLabels.publish));
        if(s.closed && s.anchorReady===false)buttons.push(btn('admin-close','Referansı zincirden yeniden oluştur',true));
        if(s.time<s.d.nomination)buttons.push(btn('admin-invite','Seçmen daveti oluştur',true));
        if(s.result)buttons.push(btn('go-result','Sonuçları aç'));
        if(buttons.length)right+=actions(...buttons);
    }
    right+='<div id="admin-session"></div>';
    if(issuedInvite)right+=facts([['Tek kullanımlık davet',mono(issuedInvite)]]);
    right+='<div class="block"><strong>Adaylar</strong><p>'+s.d.candidates.map(esc).join(' · ')+'</p><details><summary>Kayıtlı imza adresleri ('+s.d.voters.length+')</summary>'+s.d.voters.map(v=>'<p>'+mono(v)+'</p>').join('')+'</details></div>';
    return layout('admin',left,right);
}
function result(){
    const tally=s.result, total=verified?.anchor?.block===s.closeHash?verified?.total:undefined;
    const left=h2('Şifreli toplam')+cipherRows(total,s.closed?'Doğrulayınca görünür':'Kapanışta hesaplanır')+
        '<div class="block">'+h2('Açmak için iki anahtar')+seats()+'</div>';
    let right=h2(tally?'Açılan toplam':'Toplam kapalı')+'<div class="results">'+s.d.candidates.map((name,i)=>{
        if(!tally)return '<div><b>'+esc(name)+'</b><div class="track-bar sealed" aria-hidden="true"></div></div>';
        const count=tally[i],percent=s.casts.length?100*count/s.casts.length:0;
        return '<div><b>'+esc(name)+'</b><div class="track-bar" aria-hidden="true"><i data-percent="'+esc(percent)+'"></i></div>'+
            '<span><em>'+esc(count)+'</em> oy · %'+esc(percent.toLocaleString('tr-TR',{maximumFractionDigits:1}))+'</span></div>';
    }).join('')+'</div>';
    if(tally){
        const leaders=s.d.candidates.filter((_,i)=>tally[i]===Math.max(...tally));
        if(!s.casts.length)right+=word('Oy kullanılmadı');
        else if(leaders.length>1)right+=word('Beraberlik')+lead(leaders.join(' ve '));
        else right+=lead('En yüksek oy · '+leaders[0])+word(leaders[0]);
        right+=hint('Katılım '+s.casts.length+' / '+s.d.voters.length+'. Küçük gruplarda toplamlar tercihleri gösterebilir.');
    }else right+=lead(!s.closed?'Görevliler şifreli toplamı oy verme kapanınca açar.':s.shares.length<2?'İki görevlinin katkısı bekleniyor.':'Katkılar hazır. Yönetici sonucu yayımlayabilir.');
    if(busyAction==='verify')right+=lead('Doğrulanıyor');
    else if(observed){
        right+=lead(observed);
        if(verified?.matchesResult)right+=passed(['Seçmen yetkileri','İmzalar','Geçerlilik ispatları','Kapanış özeti','İki görevli katkısı','Aday toplamları']);
    }
    if(tally)right+=actions(btn('verify','Zincirden doğrula'),btn('export','Denetim paketini indir',true));
    else right+=actions(btn('export','Denetim paketini indir',true));
    return layout('result',left,right);
}


const eventNames={Created:'Seçim oluşturuldu',Registered:'Seçmen kaydı',Candidate:'İmzalı adaylık',Trustee:'Görevli anahtarı',Frozen:'Tanım donduruldu',Spoiled:'Pusula denetimi',Cast:'Şifreli oy',Closed:'Kapanış',Share:'Görevli katkısı',Result:'Sonuç kaydı'};
const setupTypes=['Created','Registered','Candidate','Trustee','Frozen'];
function ledger(){
    const all=s.logs.slice().reverse(), votes=all.filter(r=>r.type==='Cast'),setup=all.filter(r=>setupTypes.includes(r.type));
    const groups={all,votes,setup}, records=groups[logFilter];
    logPage=Math.min(logPage,Math.max(0,Math.ceil(records.length/10)-1));
    const selectedIndex=records.findIndex(r=>r.tx===selectedTx);
    if(selectedIndex>=0)logPage=Math.floor(selectedIndex/10);
    const offset=logPage*10,page=records.slice(offset,offset+10);
    const record=page.find(r=>r.tx===selectedTx)||page[0];
    selectedTx=record?.tx||'';
    const filters=Object.entries({all:'Tümü',votes:'Oylar',setup:'Kurulum'}).map(([key,title])=>
        `<button class="secondary" data-action="filter-${key}" aria-pressed="${logFilter===key}">${title} ${groups[key].length}</button>`).join('');
    const rows=page.map(r=>`<button type="button" class="row record" data-action="event-${esc(r.tx)}" aria-pressed="${r.tx===selectedTx}">
        <b>${esc(r.height)}</b><span>${esc(eventNames[r.type])}</span><span class="meta truncate">${esc(r.tx)}</span>
    </button>`);
    const left='<div class="ledger-header">'+h2('Kayıtlar')+'<div class="filters" role="group" aria-label="Kayıt süzgeci">'+filters+'</div></div>'+
        list(rows)+
        '<div class="pager">'+(logPage?btn('newer','Daha yeni',true):'')+mono((page.length?offset+1:0)+'–'+(offset+page.length)+' / '+records.length)+
        (offset+10<records.length?btn('older','Daha eski',true):'')+'</div>';
    if(!record)return layout('ledger',left,word('Kayıt yok'));
    const cast=record.type==='Cast' && s.casts.find(r=>r.tx===record.tx);
    const details=[];
    if(cast)details.push(['Takip kodu',mono(cast.code)]);
    if(record.digest)details.push(['Kayıt özeti',mono(record.digest)]);
    if(cast)details.push(['Seçmen adresi',mono(cast.voter)]);
    details.push(['İşlem',mono(record.tx)]);
    let right=h2(eventNames[record.type])+word('Blok '+record.height);
    if(cast)right+=lead('Şifreli pusula, geçerlilik ispatı ve seçmen imzası yazıldı. Tercih okunamaz.');
    if(record.type==='Frozen')right+=lead('Adaylar, seçmenler ve görevliler sabitlendi.');
    return layout('ledger',left,right+facts(details)+actions(cast?btn('show-receipt','Makbuzda aç'):'',btn('copy-tx','İşlemi kopyala',true)));
}
const pages={home,account,vote,track,result,ledger,trustee,admin};
function navigation(){
    const link=k=>{
        const route=routes[k],name=k==='account'&&user?'Oturumum':route[3];
        return `<a href="#${k}" class="${k==='home'?'brand':''}" aria-label="${esc(route[4]||route[2])}"${screen===k?' aria-current="page"':''}>${esc(name)}</a>`;
    };
    const status=s?'<span class="status">'+esc(phase()+', '+s.casts.length+' / '+s.d.voters.length)+'</span>':'<span class="status error">Bağlantı kurulamadı</span>';
    nav.innerHTML='<div class="nav-group dark">'+['home','vote','track','result','ledger'].map(link).join('')+'</div>'+
        '<div class="nav-group light">'+status+
        ['trustee','admin','account'].map(link).join('')+'</div>';
}
function render(){
    const route=location.hash.slice(1), next=Object.hasOwn(pages,route)?route:'home';
    const enteredKey=next==='admin' && screen==='admin' && $('#adminKey')?val('adminKey'):adminKey;
    if(screen!==next){pendingAdmin=null;loginPath=null;}
    screen=next;
    navigation();
    main.innerHTML=pages[screen]();
    if($('#code'))$('#code').value=lookup;
    if($('#adminKey')){
        $('#adminKey').value=enteredKey;
        showAdminLogout(enteredKey);
    }
    for(const bar of main.querySelectorAll('[data-percent]'))bar.style.width=bar.dataset.percent+'%';
    if(locked)main.querySelectorAll('button').forEach(b=>b.disabled=true);
}
function focusPanel(){
    const panel=main.querySelector('.light');
    if(!panel)return;
    panel.focus({preventScroll:true});
    const top=panel.getBoundingClientRect().top;
    if(top<0 || top>innerHeight-80)panel.scrollIntoView({block:'start'});
}

let stateRequest=0;
async function refresh(){
    const sequence=++stateRequest,next=await api('state');
    if(sequence!==stateRequest)return;
    if(s && (s.closeHash!==next.closeHash || json(s.result)!==json(next.result))){verified=null;observed=null;}
    s=next;render();
}
const provider=()=>new JsonRpcProvider(meta.rpc,meta.chain,{cacheTimeout:-1,batchStallTime:1});
async function fromChain(mode){const p=provider();try{return await live(p,meta,mode);}finally{p.destroy();}}
async function enter(vault,password){
    const who=await unlock(vault,password);check(who.contract===meta.contract,'Anahtar başka seçime ait.');
    user=who;localVault=vault;localStorage.setItem(vaultKey(),json(vault));go(who.role==='voter'?'account':'trustee');
}
async function run(action){
    if(action.startsWith('scenario-')){scenario=Number(action.slice(9));return render();}
    if(action.startsWith('yol-')){loginPath=action.slice(4);return render();}
    if(action==='new-ballot'){audited=null;auditNote='';return render();}
    if(action.startsWith('filter-')){logFilter=action.slice(7);logPage=0;selectedTx='';return render();}
    if(action==='older'||action==='newer'){logPage+=action==='older'?1:-1;selectedTx='';return render();}
    if(action.startsWith('event-')){selectedTx=action.slice(6);return render();}
    if(action==='copy-tx')return navigator.clipboard.writeText(selectedTx);
    if(action==='save-found')return save('blockvote-makbuz.json',{election:s.d.id,...found});
    if(action==='show-ledger'){
        selectedTx=found.tx;logFilter='all';
        logPage=0;
        return go('ledger');
    }
    if(action==='show-receipt'){lookup=s.casts.find(r=>r.tx===selectedTx).code;found=undefined;return go('track');}
    if(action.startsWith('receipt-')){lookup=s.casts.find(r=>r.tx===action.slice(8)).code;action='lookup';}
    else if(action==='lookup')lookup=val('code').trim();
    if(action==='cancel-confirm'){pendingAdmin=null;return render();}
    if(action==='admin-confirm'){
        check(pendingAdmin,'Onaylanacak işlem yok.');action='admin-'+pendingAdmin;pendingAdmin=null;
    }else if(action.startsWith('admin-') && Object.hasOwn(adminLabels,action.slice(6)) && !(action==='admin-close' && s.closed && s.anchorReady===false)){
        pendingAdmin=action.slice(6);return render();
    }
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
            if(role==='voter'){const w=new Wallet(hexlify(randomBytes(32)));who={role,key:w.privateKey};req={address:w.address,sig:await w.signMessage(signing({...context(s.d),digest:ZeroHash},'register',id(invite)))};}
            else{const t=newTrustee();who={role:'trustee',seat:Number(role.at(-1)),secret:t.secret};req={public:t.public};}
            who.contract=meta.contract;
            sessionStorage.setItem(vaultKey()+':pending',json(await seal({invite,req,who},password)));
        }
        const v=await seal(who,password);await api('register',{invite,...req});sessionStorage.removeItem(vaultKey()+':pending');
        await enter(v,password);await refresh();return;
    }
    if(action==='nominate'){const w=wallet(),name=val('name').trim();await api('nominate',{name,address:w.address,sig:await w.signMessage(signing({...context(s.d),digest:ZeroHash},'nominate',id(name)))});notify('Başvurunuz kaydedildi.');return refresh();}
    if(action==='prepare'){const pick=$('input[name=pick]:checked');check(pick,'Bir aday seçin.');const index=Number(pick.value);draft={...prepare(s.d,index),index};auditNote='';audited=null;return render();}
    if(action==='discard'){draft=null;return render();}
    if(action==='audit'){
        const w=wallet(),cipher=cipherHash(draft.ballot),sig=await w.signMessage(signing(context(s.d),'audit',cipher));
        await api('audit',{cipher,address:w.address,sig});
        const index=audit(s.d,draft.ballot,draft.opening);
        const attestation={definition:s.d,ballot:draft.ballot,opening:draft.opening};
        audited={ballot:draft.ballot,index};draft=null;save('yerel-pusula-denetimi.json',attestation);
        auditNote='Denetim geçti. Şifrelenen tercih: '+s.d.candidates[index]+'. Dosya yalnızca cihazınıza indirildi. Oy vermek için yeni pusula hazırlayın.';return render();
    }
    if(action==='cast'){
        const w=wallet(),ballot=draft.ballot;busyAction='cast';render();
        const sig=await w.signMessage(signing(context(s.d),'cast',hash(ballot)));notify('Gönderiliyor…');
        receipt=await api('cast',{address:w.address,ballot,sig});draft=null;auditNote='';await refresh();notify('Kaydedildi · Blok '+receipt.height);return;
    }
    if(action==='verify-receipt'){lookup=(ownReceipt()||receipt).code;found=undefined;go('track');return;}
    if(action==='copy')return navigator.clipboard.writeText((ownReceipt()||receipt).code).then(()=>notify('Takip kodu kopyalandı.'));
    if(action==='download-receipt')return save('blockvote-makbuz.json',{election:s.d.id,...(ownReceipt()||receipt)});
    if(action==='lookup'){check(lookup,'Takip kodunu girin.');busyAction='lookup';found=undefined;render();const {checked}=await fromChain(s.closed?'closed':'open');found=checked.receipts.find(r=>r.code===lookup)||null;return render();}
    if(action==='verify'){
        busyAction='verify';observed=null;render();
        const {checked}=await fromChain('result');
        verified={anchor:checked.anchor,total:checked.total,matchesResult:json(checked.result)===json(s.result)};
        if(json(checked.result)!==json(s.result)){observed='Ekrandaki sonuç zincirle uyuşmuyor. Zincirde doğrulanan sayılar: '+checked.result.join(', ');s.result=checked.result;return render();}
        observed=checked.receipts.length+' pusulanın yetkisi, imzası, geçerlilik ispatı, kapanış özeti, iki görevli katkısı ve aday toplamları zincirden doğrulandı.';return render();
    }
    if(action==='export')return save('blockvote-denetim.json',await api('package'));
    if(action==='share'){
        busyAction='share';shareError='';render();
        const {checked}=await fromChain('closed');check(checked.anchor.block===s.closeHash && checked.definition.trustees[user.seat].y===user.secret.public_key.y,'Kapanış veya görevli anahtarı eşleşmedi.');
        verified={anchor:checked.anchor,total:checked.total,shareSeat:user.seat};
        if(checked.shares[user.seat]){notify('Önceki katkınız zincirde doğrulandı.');return refresh();}
        await api('share',{seat:user.seat,part:contribution(user.secret,checked.total)});notify('Görevli katkısı kaydedildi.');return refresh();
    }
    if(action==='admin-logout'){
        adminKey='';issuedInvite='';pendingAdmin=null;
        $('#adminKey').value='';
        return render();
    }
    if(action.startsWith('admin-')){
        const candidateKey=val('adminKey'),out=await api('admin',{key:candidateKey,action:action.slice(6)});
        adminKey=candidateKey;issuedInvite=out.invite||'';notify(out.invite?'Davet hazır.':'Zincir durumu güncellendi.');return refresh();
    }
}

async function perform(action){
    if(locked)return;
    locked=true;
    const originalScreen=screen,previousContent=main.firstElementChild;
    main.setAttribute('aria-busy','true');
    main.querySelectorAll('button').forEach(b=>b.disabled=true);
    try{await run(action);}
    catch(err){
        if(action==='share' && err.message==='Kapanış veya görevli anahtarı eşleşmedi.')shareError=err.message;
        if(action==='admin-confirm')render();
        notify(err.message||'İşlem tamamlanamadı.',true);
    }
    finally{
        locked=false;
        if(busyAction){busyAction='';render();}
        main.removeAttribute('aria-busy');
        main.querySelectorAll('button').forEach(b=>b.disabled=false);
        if(originalScreen===screen && previousContent!==main.firstElementChild)focusPanel();
    }
}
document.addEventListener('click',event=>{
    const button=event.target.closest('[data-action]');
    if(button){event.preventDefault();perform(button.dataset.action);}
});
document.addEventListener('submit',event=>{
    if(event.target.id==='lookup-form'){event.preventDefault();perform('lookup');}
});
function showAdminLogout(value){
    $('#admin-session').innerHTML=value?btn('admin-logout','Yönetici oturumunu kapat',true):'';
}
document.addEventListener('input',event=>{
    if(event.target.id==='adminKey'){
        adminKey='';
        showAdminLogout(event.target.value);
    }
});
$('.skip').onclick=event=>{event.preventDefault();main.focus();};
window.addEventListener('hashchange',()=>{if(s){refresh().then(()=>main.focus()).catch(e=>notify(e.message,true));}});
async function boot(){
    try{meta=await api('meta');await refresh();}
    catch{
        screen='offline';navigation();
        main.innerHTML=layout('offline',h2('Kontrol edin')+list([
            ['Yerel seçim uygulaması','Çalıştığını kontrol edin'],['Seçim adresi',location.origin]
        ].map(([name,detail])=>'<div class="row"><strong>'+esc(name)+'</strong>'+mono(detail)+'</div>')),
        h2('Bağlantı kurulamadı')+word('Oylar yerinde')+lead('Kabul edilen oylar zincirden okunur. Bağlantı geldiğinde yeniden deneyin.')+
        '<div class="actions"><button id="retry">Yeniden dene</button></div>');
        $('#retry').onclick=boot;
    }
}
boot();
