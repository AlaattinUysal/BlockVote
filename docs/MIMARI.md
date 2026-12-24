# Bir pusulanın yolu

```mermaid
flowchart LR
  V[Seçmenin tarayıcısı] -->|Şifreli pusula, ispat, imza| W[Node web uygulaması]
  W -->|Doğrulanmış baytlar| E[EVM seçim sözleşmesi]
  E -->|Olaylar ve kapanış| G[Üç adayın tarayıcıları]
  G -->|Toplama ait 3/3 çözme katkıları| W
  E -->|Kayıtları sırasıyla oku| D[Bağımsız doğrulayıcı]
  D --> S[Doğrulanmış aday toplamları]
```

**Gönderim.** `web/app.mjs → run('prepare')`, `src/protocol.mjs → prepare` üzerinden Helios'un `EncryptedVote` sınıfını çalıştırır. Oy ver düğmesi `run('cast')` içinde seçmen anahtarıyla imzalar. `scripts/server.mjs → route('/api/cast')` imzayı, yetkiyi, seçim dönemini ve varsa ilk makbuzu denetler. `src/chain.mjs → ledgerClient.cast` içindeki `verifyBallot` her seçeneğin 0 veya 1, üçünün toplamının tam 1 olduğunu doğrular. `contracts/Election.sol → cast` gönderici yetkisini ve seçmen imzasını denetleyip anahtarı atomik tüketir. İşlem makbuzu geldikten sonra kullanıcı blok numarasını görür.

**Denetim.** Ekran şifreli pusulanın takip kodunu iki seçenekten önce gösterir. Denetim seçildiğinde önce şifreli seçeneklerin özeti imzalanıp sözleşmede kullanıma kapanır. Sonra Helios `verifyEncryption` aynı şifreli metinleri açılıştaki tercih ve rastgelelikle yeniden üretir. İndirilen yerel açılış dosyası ayrı CLI ile de kontrol edilebilir. Yeni pusula yeni rastgelelik kullanır. Bu olasılıksal yöntem tarayıcının her pusulada doğru davrandığını garanti edemez. Seçmenin kendi başına dışarı çıkardığı açılış bilgisinin başka birine verilmesini yazılım engelleyemez.

**Hazırlık.** Seçmen imza anahtarı ve adayların ElGamal anahtarı ayrıdır. Ayrı bir yönetici veya görevli rolü yoktur. Temiz kurulumda beş seçmen anahtarlarını tarayıcılarında üretir; adaylık döneminde seçilen üç aday ayrıca kendi ElGamal anahtarını üretip adaylık adıyla birlikte imzalar. SQLite tek kullanımlık davetin özetini, rolünü ve bağlandığı açık anahtarın tanımlayıcısını tutar. Yeniden denemede aynı bağ ile ilk zincir kaydı uzlaştırılır. Tarayıcı yedeği PBKDF2-SHA-256 (310.000 tur), 16 bayt tuz ve AES-256-GCM (12 bayt IV) ile parola altında saklanır. Açık anahtar sırrı oturum belleğinde kalır; adaylık sonrası yedek hem seçmen hem aday anahtarını içerir. Hazır demo kurucusu aynı sözleşme kayıt ve imzalı adaylık yollarını yerel test anahtarlarıyla önceden çalıştırır.

**Baytlar ve zaman.** Ürün tek JSON gösterimini kabul eder. Helios'un `toJSONObject()` alan sırasıyla boşluksuz `JSON.stringify` çıktısı UTF-8 olarak alınır. Pusulada seçim kimliği ve BlockVote tanım özeti bulunur. İçe alınmış nesne tekrar serileştirildiğinde birebir eşleşmelidir. Takip kodu bu baytların SHA-256 özetinin dolgusuz Base64 gösterimidir. Sözleşme kayıt özeti aynı baytların Keccak-256 değeridir. Seçmen, ABI ile kodlanmış `(uint256 chainId,address contract,bytes32 electionId,bytes32 definition,string operation,bytes32 payloadHash)` özetinin 32 baytını Ethereum kişisel mesajı olarak imzalar. Adaylıkta tanım alanı sıfırdır ve yük aday adı ile açık anahtar özetinin birleşimidir. İşlem kimliğini EVM üretir. Takip kodundan aday okunamaz. Zaman aralıkları başlangıç dahil, bitiş hariçtir. Kabul anını işlemin dahil olduğu bloğun zamanı belirler.

**Zincir ve sayım.** Oluşturma, yetkiler, imzalı aday adları ile üç adayın açık anahtarları ve sahiplik ispatları, dondurulan tanım, denetim özetleri, tam şifreli pusulalar, seçmen imzaları ve imzalı aday katkıları olaylardadır. Sözleşme sıralı kayıt özeti, oy sayısı ve kapanış yüksekliğini tutar. Kapanış blok hash'i düğümden okunur. Sunucu takvim sınırlarında dondurma ve kapanışı, üç aday katkısı tamamlandığında da sonuç yayımlamayı otomatik tetikler. Yetkili gönderici kabul ve sonuçların sunumunu geciktirebilir veya bilerek hatalı ispat geçirebilir. `src/ledger.mjs → verify` böyle bir kayıt gördüğünde durur ve kaydın sırasını bildirir. Veritabanında oy veya sonuç tablosu yoktur. Makbuzlar, sayaçlar ve sonuç zincirden yeniden oluşturulur.

Her aday `fromChain('closed')` ile sözleşmenin beklenen derlenmiş kodunu, tanımı, imzaları, ispatları, oy sırasını, tekrarları, zamanı ve kapanış kümesini kendi tarayıcısında denetler. Üç sütunu ayrı ayrı homomorfik çarpar. Katkı üretme ekranı, sunucudan keyfî bir şifreli metin almaz. Her aday bu üç toplama kısmi çözme, Chaum–Pedersen ispatı ve kendi seçmen anahtarıyla katkı imzası üretir. Bu model **3/3**'tür ve adayların dürüstçe katkı sunduğunu varsayar. Eksik katkıda sonuç yayımlanamaz. Sıfır pusulada her sütun çarpmanın birim elemanıdır. `scripts/verify.mjs` web ve SQLite kapalıyken aynı doğrulama kodunu ayrı süreçte çalıştırır. Ortak doğrulama kodundaki olası bir hata her iki yolu etkileyebilir.

**Dört kavram.** İmza bir seçmen yetkisinin belirli pusulaya onay verdiğini gösterir. Şifreleme üçüncü seçenek için üretilen 1 değerini zinciri okuyandan saklar. Geçerlilik ispatı 1'in konumunu göstermeden tam bir tercih olduğunu sınar. Hash tek bir baytı değiştirilen pusulanın makbuzuyla eşleşmesini bozar.

## Güven sınırları

Canlı doğrulayıcı başta bir blok yüksekliği seçer. Olayları en fazla 64 blokluk aralıklarla okur ve sözleşmedeki sayaçları aynı yükseklikte sorgular. Okuma sırasında yeni bir oy girse bile karşılaştırma aynı sandık görünümü üzerinden yapılır. Kapanış zincirde tamamlandıktan sonra yerel referans yazımı kesilirse yönetim ekranı referansı yeniden üretebilir. Daha önce saklanan referansın zincirle eşleşmesi ayrıca denetlenir.

- Davetleri birer gerçek kişiye dağıtmak kayıt sorumlusunun işidir. Seçime özgü açık anahtar katılımı izlenebilir kılar. Kurgusal ad kullanın.
- Üç adayın gizli anahtarlarına birlikte erişen taraf tekil oyları da açabilir. Tek bilgisayardaki profiller kurumsal bağımsızlık sağlamaz. **3/3 modeli dürüst aday varsayımına dayanır:** tek bir adayın anahtarını kaybetmesi veya katkı sunmaması sayımı engeller. Küçük seçmen topluluklarında nihai toplam bireysel tercihi gösterebilir.
- Ele geçirilmiş tarayıcı, eklenti veya değiştirilmiş istemci açık tercihi okuyabilir. Uzaktan oy verme baskıyı, oy satın almayı veya seçmenin açılışı paylaşmasını önleyemez. Aynı şifreli seçenekler ikinci defa sayılamaz. Yetkili kişiler arasındaki önceden paylaşım ve kötü niyetli istemci davranışları bu eğitim modelinin dışındadır.
- SQLite davetleri ve yerel dosyalardaki rol kartları, tarayıcı kasaları ve yönetici anahtarı korunmalıdır. Sunucu normal oy gönderiminde istek gövdesi kaydetmez. Paket, tek düğüm, işletim sistemi ve kurulum sahibi ortak güven alanındadır. Düğümü yöneten kişi geçmişi değiştirebilir veya erişimi kesebilir. Bağımsız ve önceden edinilmiş kapanış referansı bu yüzden önemlidir. Çevrimdışı paket, tek başına blok başlıklarının konsensüsünü kanıtlamaz.
- Helios'un eski uyumluluk biçimi Fiat–Shamir sorgularında SHA-1 kullanır. Bağımsız güvenlik denetimi yapılmadı. Ganache arşivlenmiş bir geliştirme düğümüdür. Bu tasarım eğitim ve yerel gösterim kapsamındadır.

## Hangi kod nereden geliyor?

| Bileşen | Sürüm / lisans | Kullandığımız karar |
| --- | --- | --- |
| Helios tarayıcı kaynakları | `4b5956d3953a680b1d6e66ddd389ccd226e408a2`, Apache-2.0, dosya içi bildirimler korunur | Pusula, 0/1 ve toplam ispatları, denetim açılışı, homomorfik işlem, görevli sahiplik ve çözme ispatları. Standart sunucuda `Voter.store_vote` yeni oyla kaydı değiştirebilir. Kaynak testlerinde dondurma sonrası seçmen ekleme yolları da bulunur. BlockVote kuralları ayrı sözleşmede sınanır. [Sabit kaynak](https://github.com/benadida/helios-server/tree/4b5956d3953a680b1d6e66ddd389ccd226e408a2) |
| big-integer | 1.6.52, Unlicense | Derlemede eski Helios tamsayı arayüzüne uyarlanır. Grup parametreleri Helios `helios/views.py` dosyasındandır. [Kaynak](https://github.com/peterolson/BigInteger.js) |
| Ganache | 7.9.2, MIT | Windows'ta tek npm kurulumu, kalıcı EVM ve instamine. [Kaynak ve düğüm seçenekleri](https://github.com/ConsenSys-archive/ganache/tree/v7.9.2) |
| solc-js | 0.8.30, MIT | Shanghai hedefli sözleşme, olaylar ve zincir denetimleri. [Sözleşme belgeleri](https://docs.soliditylang.org/en/v0.8.30/contracts.html) |
| ethers | 6.15.0, MIT | Tek EVM istemcisi, secp256k1 imzası, makbuz ve olay okuma. [Sabit kaynak](https://github.com/ethers-io/ethers.js/tree/v6.15.0) |
| esbuild / Playwright Core | 0.25.9 MIT / 1.62.0 Apache-2.0 | Yerel tarayıcı paketi ve ayrı Chromium oturumları. [esbuild](https://github.com/evanw/esbuild), [Playwright](https://github.com/microsoft/playwright) |

`vendor/helios` upstream dosyalarını ve lisansını taşır. `scripts/build.mjs` klasik betikleri izole eder ve tamsayı, sınıf, liste arayüzlerini bağlar. Rastgelelik Helios/SJCL üzerinden işletim sisteminin Web Crypto entropisiyle başlatılır. Node web servisi, yerel RPC sınırı, SQLite davetleri, sözleşme, imzalı dış kayıt, arayüz, olay doğrulayıcı, testler ve ölçümler BlockVote kodudur. Kurulan bağımlılıkların sürüm ve bütünlük özetleri `package-lock.json` içindedir. [Helios akışı](https://github.com/benadida/helios-server/blob/4b5956d3953a680b1d6e66ddd389ccd226e408a2/docs/how-helios-works.md) · [Gizlilik varsayımları](https://vote.heliosvoting.org/privacy)

