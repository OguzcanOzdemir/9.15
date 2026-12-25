# 9.15

Telefonda ve bilgisayarda, tarayıcıdan oynanan gerçekçi 3D frikik oyunu.

Adını, frikikte barajın topa olması gereken en az mesafeden alır: **9,15 metre**. 2000'lerin tarayıcı frikik oyunlarından esinlenir: topu sürüklemezsin, neresine ve ne sertlikte vuracağını seçersin.

**[Oyna](https://oguzcanozdemir.github.io/9.15/)**

> **Durum:** İlk sürüm oynanabilir durumda. Gerçek telefonlarda kare hızı denemesi henüz yapılmadı.

## Çalıştırma

[Node.js](https://nodejs.org) 22 veya üstü gerekir.

```bash
npm install
npm run dev        # geliştirme sunucusu
npm test           # fizik ve puanlama testleri
npm run build      # tür denetimi ve dist/ klasörüne statik çıktı
npm run preview    # derlenmiş sürümü yerelde açar
```

Aynı ağdaki telefondan denemek için `npm run dev -- --host` ile açılan adresi kullan.

## Kapsam

| İlk sürümde var | Sonraya bırakıldı |
| --- | --- |
| Tek kişilik mod | Karşılıklı online mod |
| Skor ve cihazda saklanan rekor | Üyelik ve sıralama tablosu |
| Mobil ve masaüstü tarayıcı | App Store ve Google Play paketleri |
| Gerçekçi saha, ışık ve top fiziği | Tribün, karakter ve takım seçimi |

## Oynanış

Bir oyun 10 frikikten oluşur. Her atışta topun yeri, barajın dizilişi ve kalecinin konumu değişir.

Vuruş tek parmak hareketidir:

1. **Bas (temas noktası):** Büyük topta vuracağın yere bas ve basılı tut.
2. **Kaydır (yön):** Parmağını kaldırmadan sağa sola kaydır.
3. **Bırak (güç):** Gösterge yeşil bölgedeyken bırak.

Nişan alırken noktalar topun yolunu gösterir: beyaz kaleyi bulur, turuncu dışarı gider, kırmızı baraja takılır. Topun çevresindeki yeşil bölge kaleyi bulan güçtür. Kılavuz kaleciyi hesaba katmaz; köşeye göndermek yine oyuncunun işidir. İlk üç atışta yolun tamamı görünür, sonra kısalır. Kaleci de ilk atışlarda daha yavaştır, sona doğru ustalaşır.

| Temas noktası | Sonuç |
| --- | --- |
| Alt | Top yükselir, barajı aşar |
| Üst | Top alçaktan gider |
| Sol | Top sağa falso alır |
| Sağ | Top sola falso alır |
| Orta | Düz ve sert şut |

### Kontroller

| İşlem | Telefon | Bilgisayar |
| --- | --- | --- |
| Yön | Basılı tutarken veya sahada kaydır | Fareyle sürükle veya ← → |
| Temas noktası | Topun o yerine bas | Topun o yerine bas veya W A S D |
| Güç | Basılı tut, bırak | Topa ya da Boşluk tuşuna basılı tut, bırak |
| Tekrarı geç | Ekrana dokun | Tıkla veya Boşluk |
| Duraklat | Sağ üstteki düğme | Sağ üstteki düğme veya Esc |

### Puanlama

Gol olmayan atış 0 puandır. Golün puanı zorluğuna göre artar:

- **Mesafe:** Kaleden uzaklaştıkça
- **Açı:** Kaleyi gören açı daraldıkça
- **İsabet:** Top köşelere, özellikle doksana yaklaştıkça
- **Hedef:** Kaledeki kırmızı beyaz hedeften geçince
- **Seri:** Üst üste gol attıkça

| Bileşen | Puan |
| --- | --- |
| Gol | 100 |
| Mesafe | 17 metreden sonra her metre için 9, en fazla 120 |
| Açı | Kaleyi gören açı 23 derecenin altına indikçe her derece için 9, en fazla 100 |
| İsabet | Doksanda 150, alt köşede en fazla 105, köşeden uzaklaştıkça 0 |
| Hedef | 100 |
| Seri | Üst üste her golde çarpan 0,2 artar, en fazla 2 kat |

Bileşenler 5'e yuvarlanır. Değerler `src/core/scoring.ts` içindedir.

## Teknoloji

| Alan | Seçim | Neden |
| --- | --- | --- |
| 3D | [Three.js](https://threejs.org), WebGL 2 | Tek kodla telefon ve bilgisayarda çalışır |
| Dil | TypeScript | Fizik ve oyun durumunda hataları erken yakalar |
| Geliştirme | [Vite](https://vite.dev) | Hızlı geliştirme sunucusu ve statik çıktı |
| Fizik | Oyuna özel top simülasyonu | Falsoyu doğrudan ayarlayabilmek için |
| Arayüz | HTML ve CSS | Her ekran boyutunda net yazı ve düğmeler |
| Kayıt | `localStorage` | Rekor için sunucu gerekmez |

İlk sürüm sunucu gerektirmez; statik dosya olarak yayınlanabilir.

### Top fiziği

Uçuş sırasında topa üç kuvvet etki eder:

- **Yer çekimi**
- **Hava direnci:** Hızın karesiyle artar ve topu yavaşlatır
- **Magnus kuvveti:** Dönen topu yana veya aşağı büker, yani falsoyu oluşturur

Simülasyon sabit zaman adımıyla çalışır. Böylece aynı vuruş 60 Hz ve 120 Hz ekranda aynı sonucu verir. Direk, baraj, kaleci, zemin ve file çarpışmaları ayrıca hesaplanır.

### Saha ölçüleri

Sahnede 1 birim 1 metredir.

| Öğe | Ölçü |
| --- | --- |
| Kale | 7,32 × 2,44 m |
| Baraj mesafesi | 9,15 m |
| Ceza sahası | 40,32 × 16,5 m |
| Penaltı noktası | 11 m |
| Top çevresi | 68-70 cm |

## Gerçekçi görüntü

- Fiziksel tabanlı malzemeler (PBR) ve HDR ortam ışığı
- Güneşli gündüz maçı: mavi gökyüzü, bulutlar ve yumuşak gölgeler
- Dolu tribünler, dalgalanan bayraklar ve canlı skor tabelası
- Biçme şeritli, yakında tek tek görünen çimler
- Topun çarpmasıyla dalgalanan file
- Hareket yakalama animasyonlu oyuncu, baraj ve kaleci
- Golden sonra ağır çekim tekrar
- Vuruş, direk, file ve seyirci sesleri

### Performans hedefleri

| | Telefon | Bilgisayar |
| --- | --- | --- |
| Kare hızı | Orta seviye cihazda 60 FPS, en az 30 FPS | 60 FPS |
| İlk yükleme | En fazla 15 MB | En fazla 30 MB |

Çim, seyirci ve gölge ayrıntısı açılışta cihazın gücüne göre seçilir; çözünürlük oyun sırasında kare hızına göre ayarlanır. Adrese `?kalite=dusuk`, `?kalite=orta` veya `?kalite=yuksek` eklenerek elle seçilebilir. Modeller glTF, dokular KTX2 biçiminde sıkıştırılır. Ekran hem dikey hem yatay kullanımı destekler.

Derlenen oyunun tamamı yaklaşık 5,5 MB'dir, yani ilk yükleme iki hedefin de altındadır. Kare hızı hedefleri gerçek cihazlarda henüz ölçülmedi.

## Yol haritası

- [x] **1. Temel:** Vite ve Three.js kurulumu, saha, kale, kamera
- [x] **2. Vuruş:** Yön, temas noktası, güç, top fiziği ve falso
- [x] **3. Rakip:** Baraj, kaleci ve çarpışmalar
- [x] **4. Oyun döngüsü:** 10 atış, puanlama, rekor, sonuç ekranı
- [x] **5. Görsellik:** Modeller, animasyonlar, ışık, çim, file, ses
- [ ] **6. Yayın:** Mobil performans, gerçek cihaz testleri, web yayını
- [ ] **Sonra:** Mağaza paketleri (Capacitor)
- [ ] **Sonra:** Karşılıklı online mod

### Web yayını

`dist/` klasörü herhangi bir statik sunucuya konabilir. GitHub Pages için hazır iş akışı `.github/workflows/pages.yml` dosyasındadır: `main` dalına her gönderimde testleri çalıştırır, oyunu derler ve yayınlar. İlk yayından önce depo ayarlarında **Settings → Pages → Source** altında bir kez **GitHub Actions** seçilmelidir.

Yayın adresi: <https://oguzcanozdemir.github.io/9.15/>

## Klasör yapısı

```text
public/        Modeller, dokular, hareket klipleri ve lisanslar
src/
  core/        Oyun döngüsü, puanlama, kayıt ve ses
  physics/     Top uçuşu ve çarpışmalar
  scene/       Saha, kale, ışık ve kamera
  actors/      Oyuncu, baraj ve kaleci
  input/       Dokunma, fare ve klavye
  ui/          Skor, güç göstergesi ve menüler
  fonts/       Yazı tipleri
tests/         Fizik ve puanlama testleri
tools/         Modelleri, klipleri ve dokuları üreten betikler
```

`physics` klasörü Three.js'e bağımlı değildir. Böylece ayrı test edilir ve ileride online modda sunucuda da çalıştırılabilir. Bir atışın tamamı vuruş anında hesaplanır; ekran ve tekrar yalnızca bu kaydı oynatır.

`tools/` yalnızca varlıkları yeniden üretmek için gerekir; oyunu çalıştırmak veya derlemek için kullanılmaz.

## İçerik kuralı

Oyunda gerçek kulüp, sponsor, futbolcu veya spiker adı, logosu ve sesi kullanılmaz. Dışarıdan alınan her model, doku ve sesin kaynağı ve lisansı repoda belirtilir: [public/assets/LICENSES.md](public/assets/LICENSES.md). Sesler kodla üretilir.
