# Yerel uçtan uca ölçüm

Intel(R) Core(TM) i5-10300H CPU @ 2.50GHz · 16 GiB · Windows · Node v24.18.0 · Ganache 7.9.2, instamine, 30M gas. Üç aday, iki görevli, eşzamanlılık 1. Zincir ve istemci aynı bilgisayarda.

| Oy | Koşu | A / B / C | Oy/sn | İstemci p50 ms | p95 ms | Şifreleme + ispat p50 ms | İspat kontrolü p50 ms | İşlem → makbuz p50 ms | Gas p50 | Sayım s | Açma s | Doğrulama s |
|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 10 | 1 | 4 / 3 / 3 | 4,59 | 211 | 252 | 59 | 71 | 78 | 444.482 | 0,94 | 3,20 | 1,14 |
| 10 | 2 | 4 / 3 / 3 | 4,48 | 224 | 245 | 70 | 73 | 77 | 444.518 | 0,95 | 3,24 | 1,27 |
| 10 | 3 | 4 / 3 / 3 | 4,60 | 214 | 236 | 57 | 72 | 78 | 444.506 | 0,94 | 3,18 | 1,09 |
| 100 | 4 | 34 / 33 / 33 | 4,76 | 208 | 232 | 57 | 71 | 75 | 444.494 | 8,33 | 27,51 | 9,46 |
| 1000 | 5 | 334 / 333 / 333 | 4,25 | 232 | 282 | 63 | 80 | 77 | 444.494 | 108,12 | 306,52 | 123,20 |

Her oy ayrı yetki ile taze şifrelenip imzalanır ve gerçek sözleşmeye yazılır. Oy/sn penceresi ilk şifrelemeden son makbuza uzanır. Kurulum ve kapanış bu pencerenin dışındadır. İstemci p50/p95, pusulayı hazırlamadan makbuza kadar geçen sürelerdir. Üretim ve kontrol sütunları ayrı ölçülür. Yük sürücüsü aynı JavaScript istemci ve gönderici kodunu Node içinde çalıştırır. Tarayıcı otomasyonu ve HTTP kullanıcı oturumu gecikmesi bu ölçüme dahil değildir. Kasıtlı retler ayrı kabul testlerindedir.

Sayım zincirden okuma, tüm geçerlilik denetimleri ve homomorfik toplamı içerir. Açma iki görevli katkısı, sunucudaki tekrar kontroller ve sonuç işlemini içerir. Son doğrulama bağımsız okumayı ve yeniden hesaplamayı içerir. 1000 oyda açma evresi 306,52 s, tek bağımsız doğrulama 123,20 s sürdü. Açma sırasında kabul kümesinin her katkı ve yayımlama için tekrar denetlenmesi maliyeti artırır.

Bu ölçümde doğrulanan en büyük seçim 1000 seçmendir. Yerel sonuçlar ülke düzeyinde kapasite tahmini vermez.

Ham oy başına değerler [raw.json](raw.json) içindedir. Yeniden çalıştırmak için proje kökünde `npm.cmd run benchmark` kullanın.
