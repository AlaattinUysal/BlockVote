import fs from 'node:fs';
const data=JSON.parse(fs.readFileSync('measurements/raw.json','utf8'));
const num=(x,k=0)=>x.toLocaleString('tr-TR',{minimumFractionDigits:k,maximumFractionDigits:k});
const rows=data.results.map(r=>[r.n,r.round,r.result.join(' / '),num(r.votesPerSec,2),num(r.clientMedian),num(r.clientP95),num(r.encMedian),num(r.proofMedian),num(r.receiptMedian),num(r.gasMedian),num(r.tallyMs/1000,2),num(r.openMs/1000,2),num(r.verifyMs/1000,2)]);
const largest=data.results.at(-1);
const report=['# Yerel uçtan uca ölçüm','',
data.cpu+' · '+data.ramGiB+' GiB · Windows · Node '+data.node+' · '+data.chain+'. Üç aday, iki görevli, eşzamanlılık 1. Zincir ve istemci aynı bilgisayarda.','',
'| Oy | Koşu | A / B / C | Oy/sn | İstemci p50 ms | p95 ms | Şifreleme + ispat p50 ms | İspat kontrolü p50 ms | İşlem → makbuz p50 ms | Gas p50 | Sayım s | Açma s | Doğrulama s |',
'|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
...rows.map(r=>'| '+r.join(' | ')+' |'),'',
'Her oy ayrı yetki ile taze şifrelenip imzalanır ve gerçek sözleşmeye yazılır. Oy/sn penceresi ilk şifrelemeden son makbuza uzanır. Kurulum ve kapanış bu pencerenin dışındadır. İstemci p50/p95, pusulayı hazırlamadan makbuza kadar geçen sürelerdir. Üretim ve kontrol sütunları ayrı ölçülür. Yük sürücüsü aynı JavaScript istemci ve gönderici kodunu Node içinde çalıştırır. Tarayıcı otomasyonu ve HTTP kullanıcı oturumu gecikmesi bu ölçüme dahil değildir. Kasıtlı retler ayrı kabul testlerindedir.','',
'Sayım zincirden okuma, tüm geçerlilik denetimleri ve homomorfik toplamı içerir. Açma iki görevli katkısı, sunucudaki tekrar kontroller ve sonuç işlemini içerir. Son doğrulama bağımsız okumayı ve yeniden hesaplamayı içerir. '+largest.n+' oyda açma evresi '+num(largest.openMs/1000,2)+' s, tek bağımsız doğrulama '+num(largest.verifyMs/1000,2)+' s sürdü. Açma sırasında kabul kümesinin her katkı ve yayımlama için tekrar denetlenmesi maliyeti artırır.','',
'Bu ölçümde doğrulanan en büyük seçim '+largest.n+' seçmendir. Yerel sonuçlar ülke düzeyinde kapasite tahmini vermez.','',
'Ham oy başına değerler [raw.json](raw.json) içindedir. Yeniden çalıştırmak için proje kökünde `npm.cmd run benchmark` kullanın.',''];
fs.writeFileSync('measurements/SONUCLAR.md',report.join('\n'));

