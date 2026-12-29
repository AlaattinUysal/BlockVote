# BlockVote

Türkçe, tek makamlı bir sınıf seçimi. Her seçmen üç adaydan birini tarayıcısında şifreler. Yerel EVM şifreli pusulayı, ispatları ve seçmen imzasını saklar. **Ayrı bir yönetici veya görevli rolü yoktur:** aday olan üç seçmen sayım anahtarını 3/3 olarak birlikte tutar; dondurma, kapanış ve sonuç yayımlama takvim/katkı tamamlanınca otomatik gerçekleşir.

## Windows'ta ilk çalıştırma

Node.js 24.x (npm dahil) kurulu olmalı. ZIP'i yazılabilir bir klasöre çıkarın. **Baslat.ps1 dosyasının bulunduğu klasörde** PowerShell açın. İlk kurulum npm paketlerini indirir.

```powershell
powershell -ExecutionPolicy Bypass -File .\Baslat.ps1
```

Uygulamayı **http://127.0.0.1:4173** adresinde açın. Düğüm **http://127.0.0.1:8545** üzerinde çalışır. Hazır demo beş kayıtlı seçmen (ilk üçü aday ve sayım anahtarı sahibi) ve boş sandıkla başlar. İkinci bir PowerShell penceresinde yerel rol kartlarını okuyun.

```powershell
Get-Content -Raw -Encoding utf8 .\.local\cards.json
```

**Oturum aç → Rol kartı** ekranında bir seçmen kartı seçip parolasını girin. İkinci seçmen için ayrı bir tarayıcı profili kullanın veya **Oturumum → Çıkış yap** ile kart değiştirin. Gözlemci oturum açmadan **Makbuz** ekranından sorgulama yapabilir. Hazır demoda tüm oylar verildikten sonra **BlockVote → Demo saatini ilerlet → Evet, ilerlet** yoluyla oylamayı bitirin. Kapanıştan sonra ilk üç seçmen **Sonuçlar** ekranından katkı sunar. Üçüncü katkıda sonuç otomatik yayımlanır.

## Kayıt ve adaylıktan başlamak

Yeni bir proje kopyasında aşağıdaki komutu çalıştırın. Aynı veri klasöründe yeniden başlatmak mevcut seçimi sürdürür. İki kopya aynı anda çalışacaksa farklı bağlantı noktaları kullanın.

```powershell
powershell -ExecutionPolicy Bypass -File .\Baslat.ps1 -Temiz
```

1. Kart dosyasında beş seçmen daveti bulunur. Her katılımcı **Davetle kayıt** bölümünde kendi parolasını belirler. Anahtar cihazda üretilir. **Şifreli anahtarı indir** ile yedek alın. Yenilemeden sonra parolayla açın veya **Yedekten geri yükle** bölümünü kullanın. Ortak cihazda **Çıkış yap** yerel anahtar kopyasını siler.
2. Ana sayfada **Demo saatini ilerlet → Evet, ilerlet** ile adaylık başlangıcına geçin. Üç ayrı kayıtlı seçmen **Oturumum → Adaylık başvurusu** üzerinden kurgusal adlarını imzalasın. Bu adımda her aday kendi şifreleme anahtarını tarayıcısında üretir ve yedeğini tekrar indirir.
3. Saati oy verme başlangıcına taşıyın. Üç aday hazır olduğunda tanım otomatik dondurulur ve pusula açılır.
4. Seçim bitişine geçin; seçim otomatik kapanır. Üç adayın tamamı **Sonuçlar → Kapanışı doğrula ve katkı sun** işlemini yapınca sonuç otomatik yayımlanır.

İlk kurulumdan önce başlık ve süreleri değiştirmek için `config.example.ps1` dosyasını kendi PowerShell oturumunuzda çalıştırabilirsiniz. Normal takvimde aşama sınırlarını blok zamanı belirler. Demo saati yalnızca yerel düğümü ilerletir.

## Komutlar

| Amaç | Proje klasöründe komut |
| --- | --- |
| Sabit bağımlılıkları kur / yeniden derle | `npm.cmd ci` ve ardından `npm.cmd run build` |
| Var olan seçimi çalıştır | `npm.cmd start` |
| Web'i durdur, zinciri açık tut | `npm.cmd run stop:web` |
| Web ve yerel zinciri durdur | `npm.cmd run stop` |
| Yalnız bu kopyanın .local verisini kalıcı olarak sıfırla | `npm.cmd run reset` |
| Gerçek zincirli seçimler, aynı blokta çakışma, kapanış sınırı ve 56 küçük oy dağılımı | `npm.cmd test` |
| Beş seçmenli Chrome testi | `npm.cmd run browser` |
| Chrome ve Edge ile kart eşleştirme, rol, yedek, çift oy ve iki farklı kazanan testi | `node tests/roles.mjs` |
| Davet ve adaylık dahil Chrome testi | `npm.cmd run browser -- --clean` |
| 10 × 3 ve 100 × 1 uçtan uca ölçüm | `npm.cmd run benchmark` |
| Ek 1.000 seçmen denemesi | `npm.cmd run benchmark -- --large` |

Tarayıcı testi her çalışmada ayrı bir `.browser-test-…` klasörü ve 4274/8646 bağlantı noktalarını kullanır. Ekran görüntüleri ve yalnız o teste ait yerel anahtarlar bu klasörde kalır. Otomasyon için Chrome veya Edge gerekir. Farklı bir Chromium kurulumu için `CHROME_PATH` tanımlayın. Normal seçmen güncel bir tarayıcı kullanır. Windows, Node 24 ve Chromium tabanlı tarayıcılar bu teslimde sınandı.

### Doğruluk testlerini yorumlama

| Sınanan durum | Başarı ölçütü |
| --- | --- |
| Üç aday, sıfır ile beş arasında oy | Olası 56 toplam dağılımının her birinde üç adayın açtığı sayılar bağımsız beklenen üç sayıyla eşleşir. |
| Aynı seçmenden aynı blokta iki farklı tercih | İlk işlemin makbuzu başarılı, ikincisininki başarısızdır. Sandıkta yalnız ilk pusulanın takip kodu ve tercihi sayılır. |
| Bitişten önce gönderilmiş, bekleyen işlem | Bitişten bir saniye önceki blok kabul eder. Tam bitiş saniyesindeki blok reddeder ve seçmen yetkisi kullanılmamış kalır. |
| Zincir okunurken yeni oy gelmesi | Gözlemci başladığı yüksekliğin kayıtlarını ve aynı yükseklikteki sözleşme durumunu karşılaştırır. |
| Kabul yanıtının tarayıcıya ulaşmaması | Aynı istek ilk makbuza döner. Kayıt, aday katkısı ve kapanışın yeniden denenmesi ikinci bir zincir kaydı oluşturmaz. |
| Kapalı web ve çevrimdışı paket | CLI gerçek sonucu yeniden hesaplar. Oy sayısı sabitken adaylar arasında bir oy kaydırılması doğrulamayı durdurur. |

56 dağılım kriptografi katmanında sınanır. Ayrı zincir ve tarayıcı testleri kayıt, takvim, kullanıcı oturumları ve makbuzları kapsar. Performans sütunlarının ölçüm sınırları [ölçüm tablosunda](measurements/SONUCLAR.md) açıklanmıştır.

İndirilen bir pakette sayım aritmetiğini ikinci bir uygulamayla kontrol etmek için Python 3.8+ ile `python tests/tally_oracle.py sandik.json` çalıştırabilirsiniz. Bu test Python standart kütüphanesiyle üç şifreli sütunu birleştirir ve yayımlanmış üç aday katkısıyla sayıları çıkarır. Seçmen imzalarını, zamanları ve kriptografik ispatları denetleyen tam araç `scripts/verify.mjs` dosyasıdır.

**14 Aralık 2026 doğrulaması.** Temiz Windows kurulumunda her iki tarayıcı akışı geçti. 1.000 ayrı seçmen yetkisinin 1.000 makbuzu oluştu. Sonuç 334 / 333 / 333 çıktı. Tam doğrulayıcı ile ayrı Python hesabı aynı üç sayıyı buldu. Dışa aktarılan pakette yalnız yayımlanan sonucu 333 / 334 / 333 yapmak doğrulamayı son adımda durdurdu. Ölçüm tek gönderenle alındı. Aynı makinede başka kabul testleri de çalışıyordu. Uzun koşuda Ganache test düğümü bir Node dinleyici sayısı uyarısı verdi. Koşu ve sonuç doğrulaması tamamlandı.

## Web kapalıyken doğrulama

Kapanışta `.local/anchor.json` oluşur. Gözlemci seçim özeti, zincir kimliği, sözleşme, kapanış blok hash'i, kayıt sayısı ve sıralı özeti güvenilir bir kanaldan edinip ayrı saklamalıdır. Aynı bilgisayarda üretilen kopya sınıf demosunun referansıdır.

```powershell
npm.cmd run stop:web
node scripts/verify.mjs --anchor .local/anchor.json --export sandik.json
node scripts/verify.mjs --package sandik.json
node scripts/verify.mjs --package sandik.json --anchor .local/anchor.json
```

İlk komuttan sonra zincir çalışmayı sürdürür. Canlı doğrulayıcı varsayılan adresi `.local/election.json` dosyasından okur. Başka bir gözlemci bunu `--rpc http://127.0.0.1:8545 --chain 31337 --contract 0x…` ile kendisi verebilir. İkinci doğrulama yolu paket iç tutarlılığını sınar. Kapanış referansı verilirse ayrıca eşleşmesini denetler. Çıkış kodları başarı için 0, tutarsız veri için 2, eksik veri için 3'tür. Denetlenen ve kullanılmayan pusulanın yerel dosyasını `node scripts/verify.mjs --audit yerel-pusula-denetimi.json` ile sınayabilirsiniz. Bu dosya açık denetim tercihini içerir ve kişiye özeldir.

## Kurulum sorunları

- **Seçmen girişi reddediliyor.** Açık seçimin kendi veri klasöründeki kartı kullanın. Hazır demo kartı parola, temiz seçim kartı davet içerir.
- **Port kullanımda.** Önce ilgili kopyada `npm.cmd run stop` çalıştırın veya `BLOCKVOTE_PORT` ile `BLOCKVOTE_RPC_PORT` değerlerini birlikte değiştirin. Tarayıcıda tam olarak `127.0.0.1` adresini kullanın.
- **Yerel zincir yanıt vermiyor.** `.local/chain.log` dosyasını inceleyin. Çalışan web'i durdurup aynı klasörden başlatın. Kabul edilen oylar zincirden okunur. Yeniden kurulum için sandığı sıfırlamak gerekmez.
- **µWS uyarısı.** Ganache bu Node sürümünde JavaScript ağ uygulamasına döner. Ölçümler bu yolla alındı.
- **Temiz seçim eksik adayla oy zamanına geçti.** Takvim geri alınamaz. Yeni seçimde üç adayın kaydını adaylık dönemi bitmeden tamamlayın. Sıfırlama öncesinde saklamak istediğiniz denetim paketini ve kapanış referansını dışarı alın.

[Beş dakikalık demo](docs/DEMO.md) · [Mimari ve güven varsayımları](docs/MIMARI.md) · [Ölçüm tablosu](measurements/SONUCLAR.md)

