# İki kişiyle beş dakikalık gösterim

Hazır demoyu başlatın. İki seçmen ve iki görevli kartını ayrı tarayıcı profillerinde açın. Süreyi kısaltmak için diğer üç seçmenin oyunu önceden kullanabilirsiniz. A, B, A, C, B dizisini göstermek için her kartın hangi adayı kullanacağını önceden belirleyin. Demo başlangıcında sandık boştur.

| Süre | Gösteren | İşlem |
| --- | --- | --- |
| 0:00–1:00 | Birinci kişi | İlk seçmenle aday seçip şifreli pusulayı hazırlayın. Parmak izini gösterin. **Bu pusulayı denetle** ile açılışı indirin ve okunabilen tercihi kontrol edin. Yeni pusulada takip kodunun değiştiğini gösterin. |
| 1:00–2:00 | Birinci kişi | **Oyumu gönder** deyin. Gerçek blok numarası ve makbuzu gösterin. Aynı yetkiyle pusulaya dönün. Kayıtlı oy ekranı gelir. Ham istekle iki farklı pusulayı aynı anda gönderen test için `npm.cmd run browser` kullanılır. |
| 2:00–3:00 | İkinci kişi | Başka bir oturumda takip kodunu sorgulayın. **Zincir** ekranında ilgili oy satırını seçip işlem kimliği ve şifreli kayıt özetini bulun. Beş oy tamamlanınca yönetici anahtarıyla saati bitişe taşıyın ve seçimi kapatın. Her iki işlemi de onaylayın. |
| 3:00–4:00 | İkinci kişi | İki görevli profilinde kapanış blok hash'ini karşılaştırın ve ayrı ayrı katkı sunun. Yönetimden sonucu yayımlamayı seçip onaylayın. **Sonuçlar** ekranında 2–2–1 beraberliğini ve beş pusulayı denetleyin. |
| 4:00–5:00 | Birlikte | Web'i kapatıp zincirden doğrulayın. Aynı toplam oy sayısını koruyan değişikliğin reddedildiğini ve orijinalin tekrar geçtiğini gösterin. |

```powershell
npm.cmd run stop:web
node scripts/verify.mjs --anchor .local/anchor.json --export sandik.json
node -e "const fs=require('fs'),p=JSON.parse(fs.readFileSync('sandik.json'));p.records.find(x=>x.type==='Result').args[0]='[3,1,1]';fs.writeFileSync('degistirilmis.json',JSON.stringify(p))"
node scripts/verify.mjs --package degistirilmis.json
$LASTEXITCODE
node scripts/verify.mjs --package sandik.json --anchor .local/anchor.json
```

Değiştirilmiş pakette dönüş kodu 2, özgün pakette 0 olmalıdır. Aday toplamlarını değiştirirken sadece bir JSON dosyasının kopyasını kullanın. Uygulamayı tekrar açmak için `npm.cmd start` çalıştırın.

Ölçümü `npm.cmd run benchmark` ile tekrarlayın. [Özet tablo](../measurements/SONUCLAR.md) ve [oy başına ham veriler](../measurements/raw.json) proje içindedir.

