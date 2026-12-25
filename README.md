# 9.15

Telefonda ve bilgisayarda, tarayıcıdan oynanan 3D frikik oyunu. Vuruşunu seçip parmağınla çizersin, tam anında dokunup topa vurursun, top havadayken zamanı yavaşlatıp onu bükersin.

Adını, frikikte barajın topa olması gereken en az mesafeden alır: **9,15 metre**.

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

## Oynanış

1. **Vuruşunu seç:** Plase bol falso alır. Füze sert ve düz gider. Yaprak barajın üstünden aşıp birden düşer.
2. **Çiz:** Topa bas, kaleye doğru çiz ve bırak. Top çizginin bittiği yere gider.
Çizgiyi yana açarsan top kavis alır, barajın etrafından dolanır.
3. **Vur:** Oyuncu koşarken topun çevresinde bir halka kapanır. Yeşil banda oturunca dokun: tam vuruş çizdiğin yere gider, biraz sertleşir ve kaleciyi bir an geç bırakır. Erken dokunuş topu yükseltir, geç dokunuş zayıflatır ve ortaya kaçırır (`src/core/strike.ts`).
4. **Zamanı bük:** Top havadayken ekrana basılı tut. Zaman beşte bire iner, parmağını kaydırdığın yöne top bükülür. Kaleci atlayacağı yere topun o anki yoluna bakarak karar verir; sonradan bükülen topa yetişemez. Göstergeyi goller doldurur.

Çizerken topun yolu görünür: sarı kaleyi bulur, turuncu dışarı gider, kırmızı baraja takılır. İlk atışlarda yolun tamamı görünür, zorlaştıkça ucu kaybolur. Kılavuz kalecinin atlayışını hesaba katmaz. Kale çizgisinin önüne çizilen top yerden gider ve sıçrayan barajın altından geçebilir.

### Modlar

| Mod | Kural |
| --- | --- |
| Oyna | Üç can, bitene kadar. Art arda beş gol bir can geri verir |
| On atış | On frikikte en yüksek puan |
| Günün maçı | O gün herkese aynı on frikik |

Üçüncü atıştan sonra sürprizler gelir: rüzgâr, gezen hedef, altın top, altı kişilik baraj. Her beşinci atışta usta kaleci çıkar.

### Kontroller

| İşlem | Telefon | Bilgisayar |
| --- | --- | --- |
| Vuruş türü | Alttaki düğmeler | Düğmeler veya 1 2 3 |
| Nişan | Toptan kaleye çiz | Fareyle çiz veya oklar (nişan), A D (falso), Boşluk (koşuyu başlatır) |
| Vurma | Halka oturunca dokun | Tıkla veya Boşluk |
| Havada bükme | Basılı tut ve kaydır | Fareyle basılı tut ve sürükle veya oklar |
| Tekrarı geç | Ekrana dokun | Tıkla veya Boşluk |
| Duraklat | Sağ üstteki düğme | Sağ üstteki düğme veya Esc |

### Puanlama

Gol 100 puandır, üstüne bonuslar eklenir ve toplam seri çarpanıyla çarpılır. Değerler `src/core/scoring.ts` içindedir.

| Bonus | Puan |
| --- | --- |
| Tam vuruş | 50 |
| Hedef | 150, gezen hedef 250 |
| Doksan (iki direğe de en çok 60 cm) | 200 |
| Köşe | En fazla 70 |
| Barajın altından | 250 |
| Direkten içeri | 150 |
| Havada bükme | 100 |
| Falso, 115 km/s üstü | 75'er |
| Uzaklık, dar açı | En fazla 100 ve 80 |
| Seri | Üst üste her golde çarpan 0,5 artar, en fazla 5 kat; üçüncü golde top alev alır |
| Altın top | 2 kat |

Puanlar deneyime dönüşür. Seviye atladıkça yeni toplar açılır, üç görev hep açıktır (`src/core/progress.ts`). Rekorlar, seviye ve görevler yalnızca o cihazda saklanır.

## Teknoloji

| Alan | Seçim | Neden |
| --- | --- | --- |
| 3D | [Three.js](https://threejs.org), WebGL 2 | Tek kodla telefon ve bilgisayarda çalışır |
| Görüntü işleme | [postprocessing](https://github.com/pmndrs/postprocessing) | Parlama, ton eşleme ve oyuna özel mercek az geçişte birleşir |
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
- **Magnus kuvveti:** Dönen topu yana veya aşağı büker
- **Falso desteği:** Gerçekte sert vuruşta falso az görünür. Top, çizilen kavisi izlesin diye uçuş süresine göre ek bir yana çekiş alır

Simülasyon sabit zaman adımıyla çalışır. Böylece aynı vuruş 60 Hz ve 120 Hz ekranda aynı sonucu verir. Direk, baraj, kaleci, zemin ve file çarpışmaları ayrıca hesaplanır. Çizilen noktaya giden yön ve çıkış açısı Newton yöntemiyle bulunur (`src/physics/shot.ts`). Uçuş oyun sırasında adım adım ilerler, havada verilen falso bu adımlara eklenir (`src/physics/simulate.ts`).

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

- Fiziksel tabanlı malzemeler (PBR), HDR işleme hattı, parlama ve ACES ton eşleme
- Projektörlü gece maçı: ışık huzmeleri, birden çok gölge, şehir ışıkları
- Hız bulanıklığı, renk saçılması ve zaman bükülünce soğuyan renkler
- Üç katlı kapalı çanak stat: dolu tribünler, taraftar pankartları, meşaleler, Meksika dalgası, localar, kat kuşaklarında ve çatı halkasında LED ekranlar, skor ekranları
- Top izi, alev, kıvılcım, çim ve konfeti parçacıkları
- Biçme şeritli, yakında tek tek görünen çimler
- Topun çarpmasıyla dalgalanan file
- Her beş atışta değişen, formaları farklı beş rakip takım
- Hareket yakalama animasyonlu oyuncu, baraj ve kaleci
- Güzel gollerden sonra ağır çekim tekrar
- Vuruş, direk, file ve seyirci sesleri; seriyle hızlanan tribün davulu

### Performans hedefleri

| | Telefon | Bilgisayar |
| --- | --- | --- |
| Kare hızı | Orta seviye cihazda 60 FPS, en az 30 FPS | 60 FPS |
| İlk yükleme | En fazla 15 MB | En fazla 30 MB |

Çim, seyirci ve gölge ayrıntısı açılışta cihazın gücüne göre seçilir; çözünürlük oyun sırasında kare hızına göre ayarlanır. Adrese `?kalite=dusuk`, `?kalite=orta` veya `?kalite=yuksek` eklenerek elle seçilebilir. Modeller glTF, dokular KTX2 biçiminde sıkıştırılır. Ekran hem dikey hem yatay kullanımı destekler.

Derlenen oyunun tamamı yaklaşık 5,7 MB'dir, yani ilk yükleme iki hedefin de altındadır. Kare hızı hedefleri gerçek cihazlarda henüz ölçülmedi.

## Yol haritası

- [x] **1. Temel:** Vite ve Three.js kurulumu, saha, kale, kamera
- [x] **2. Vuruş:** Yön, temas noktası, güç, top fiziği ve falso
- [x] **3. Rakip:** Baraj, kaleci ve çarpışmalar
- [x] **4. Oyun döngüsü:** 10 atış, puanlama, rekor, sonuç ekranı
- [x] **5. Görsellik:** Modeller, animasyonlar, ışık, çim, file, ses
- [x] **6. Oynanış:** Çizerek vuruş, zaman bükme, sonsuz mod, günlük maç, görevler, gece maçı
- [ ] **7. Yayın:** Mobil performans, gerçek cihaz testleri, web yayını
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
  ui/          Skor ve menüler
  fonts/       Yazı tipleri
tests/         Fizik ve puanlama testleri
tools/         Modelleri, klipleri ve dokuları üreten betikler
```

`physics` klasörü Three.js'e bağımlı değildir. Böylece ayrı test edilir ve ileride online modda sunucuda da çalıştırılabilir. Topun yolu, dokunuşun zamanı belli olunca hesaplanır; ekran ve tekrar yalnızca bu kaydı oynatır.

`tools/` yalnızca varlıkları yeniden üretmek için gerekir; oyunu çalıştırmak veya derlemek için kullanılmaz.

## İçerik kuralı

Oyunda gerçek kulüp, sponsor, futbolcu veya spiker adı, logosu ve sesi kullanılmaz. Dışarıdan alınan her model, doku ve sesin kaynağı ve lisansı repoda belirtilir: [public/assets/LICENSES.md](public/assets/LICENSES.md). Sesler kodla üretilir.
