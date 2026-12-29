# İki kişiyle beş dakikalık gösterim

Hazır demoyu başlatın. **Oturum aç → Rol kartı** üzerinden giriş yapın. Beş seçmen kartından ilk üçü aynı zamanda adaydır ve sayım anahtarını birlikte (3/3) tutar. **Oturumum → Çıkış yap** ile kart değiştirin. 2–2–1 beraberliği için Seçmen 1 ve 3 Deniz Arın'a, Seçmen 2 ve 5 Ekin Yalın'a, Seçmen 4 Meriç Işık'a oy versin.

| Süre | Gösteren | İşlem |
| --- | --- | --- |
| 0:00–1:00 | Birinci kişi | İlk seçmenle aday seçip şifreli pusulayı hazırlayın. Parmak izini gösterin. **Bu pusulayı denetle** ile açılışı indirin ve okunabilen tercihi kontrol edin. Yeni pusulada takip kodunun değiştiğini gösterin. |
| 1:00–2:00 | Birinci kişi | **Oyumu gönder** deyin. Gerçek blok numarası ve makbuzu gösterin. Aynı yetkiyle pusulaya dönün. Kayıtlı oy ekranı gelir. Ham istekle iki farklı pusulayı aynı anda gönderen test için `npm.cmd run browser` kullanılır. |
| 2:00–3:00 | İkinci kişi | Başka bir oturumda **Makbuz → Kaydı bul** ile takip kodunu sorgulayın. **Zincirde göster** ile işlem kimliği ve şifreli kayıt özetini bulun. Üstte 5 / 5 göründüğünde **BlockVote → Demo saatini ilerlet → Evet, ilerlet** ile bitişe geçin. Seçim otomatik kapanır. |
| 3:00–4:00 | İkinci kişi | İlk üç seçmen sırayla **Sonuçlar → Kapanışı doğrula ve katkı sun** işlemini yapar. 2 / 3 katkıda sayımın beklediğini gösterin. Üçüncü katkıda 2–2–1 beraberliği otomatik yayımlanır. **Zincirden doğrula** ile beş pusulayı denetleyin. |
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

