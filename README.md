# 9.15
9.15 · 3D frikik oyunu. Developed by Gizem Özdemir

Telefonda ve bilgisayarda, tarayıcıdan oynanan 3D frikik oyunu. Topu bir parmak fiskesiyle vurursun; top parmağının çizdiği yoldan gider.

Adını, frikikte barajın topa olması gereken en az mesafeden alır: **9,15 metre**.

**[Oyna](https://915gol.com/)**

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

### iOS uygulaması

Aynı oyun [Capacitor](https://capacitorjs.com) ile iPhone uygulaması olarak da paketlenir. Oyunun bütün dosyaları uygulamanın içindedir; site kapalıyken ya da bağlantı yokken de açılır. Tarayıcı sürümü bundan etkilenmez: telefona özgü işler (titreşim, paylaşma, giriş penceresi) `src/platform` içindedir, tarayıcı paketine `web.ts`, uygulamaya `ios.ts` girer.

Kendi bilgisayarında denemek için Mac, Xcode 26 ve Node.js 24 gerekir.

```bash
npm install
npm run ios        # oyunu dist-app/ klasörüne derler, ios/ projesine kopyalar
npx cap open ios   # Xcode'da açar
```

Oyunun kodu her değiştiğinde `npm run ios` yeniden çalıştırılır. Mağazadaki sürüm geriden gelebileceği için sunucu değişiklikleri yayındaki uygulamayı bozmamalıdır.

#### App Store'a gönderme

GitHub'da Actions, **App Store**, Run workflow ile ya da `.github/surum-ios` dosyasındaki sürüm `main` dışındaki bir dalda değiştirilerek yapılır, Mac gerekmez (`.github/workflows/appstore.yml`). Yüklenen sürüm TestFlight'ta görünür; mağazaya oradan gönderilir. İlk göndermeden önce bir kez:

- [ ] Apple Geliştirici hesabı. Certificates, Identifiers & Profiles altında `com.gol915.frikik` kimliği, App Store Connect'te bu kimlikle yeni uygulama
- [ ] App Store Connect, Users and Access, Integrations altında **Admin** yetkili bir API anahtarı
- [ ] Repoda Settings, Secrets and variables, Actions: `APPLE_TEAM_ID`, `ASC_KEY_ID`, `ASC_ISSUER_ID` ve `ASC_KEY` (inen `.p8` dosyasının bütün içeriği)
- [ ] Supabase, Authentication, URL Configuration, Redirect URLs listesine `dokuzonbes://**`
- [ ] Apple ile giriş: aynı kimlikte **Sign in with Apple** yetkisi açılır. Supabase'de Apple sağlayıcısı açılıp **Client IDs** alanına `com.gol915.frikik` yazılır, gizli anahtar gerekmez. Apple açılmadıkça uygulamada Google düğmesi de görünmez (App Store 4.8)
- [ ] Hesap silinince Apple'daki iznin geri alınması: Keys altında "Sign in with Apple" için ayrı bir anahtar üretilir; `APPLE_TEAM_ID`, `APPLE_KEY_ID` ve `APPLE_KEY` Supabase'de sunucu işlevlerinin sırlarına yazılır, `npx supabase functions deploy apple` yayınlar

Mağaza sayfasının metinleri, inceleme notu ve sorulara verilecek yanıtlar: [docs/app-store.md](docs/app-store.md)

### Android uygulaması

iPhone'dakiyle aynı paket, `android/` projesinde. Telefona özgü ortak işler `src/platform/app.ts`, farklar (geri tuşu, giriş yolları) `android.ts` içindedir. Bilgisayarda denemek için Android Studio, Java 21 ve Node.js 24 gerekir.

```bash
npm install
npm run android        # oyunu dist-app/ klasörüne derler, android/ projesine kopyalar
npx cap open android   # Android Studio'da açar
```

Uygulama telefondaki Android System WebView ile çalışır; 111'den eskiyse oyun yerine güncelleme sayfası (`guncelle.html`) açılır. Her değişiklikte `.github/workflows/android.yml` uygulamayı telefon ve tablet benzetiminde açar, `tools/android_dene.mjs` geri tuşunu ve linkle dönüşü dener.

#### Google Play'e gönderme

`.github/surum-android` dosyasına sürüm (`1.0`) yazılıp gönderilince `.github/workflows/google-play.yml` imzalı paketi (`.aab`) hazırlar; paket Play Console'a elle yüklenir. İlk göndermeden önce bir kez:

- [ ] Play Console hesabı ve orada `com.gol915.frikik` kimlikli uygulama
- [ ] Yükleme anahtarı. Repoya konmaz, yedeği saklanır:
  ```sh
  openssl req -x509 -newkey rsa:4096 -nodes -days 10000 -subj '/CN=9.15 Frikik' -keyout anahtar.pem -out belge.pem
  openssl pkcs12 -export -name yukleme -inkey anahtar.pem -in belge.pem -out anahtar.p12
  rm anahtar.pem belge.pem
  ```
- [ ] Repoda Settings, Secrets and variables, Actions: `ANDROID_ANAHTAR` (`base64 < anahtar.p12 | tr -d '\n'` çıktısı) ve `ANDROID_ANAHTAR_PAROLASI`
- [ ] Supabase, Authentication, URL Configuration, Redirect URLs listesinde `dokuzonbes://**` (iPhone ile ortak)

Kurallar, mağaza metinleri ve formların yanıtları: [docs/google-play.md](docs/google-play.md)

## Oynanış

1. **Fiskeyi at:** Topa bas, kaleye doğru savur ve bırak. Top parmağının kalktığı yere gider.
2. **Hızlı savur:** Sertliği fiskenin hızı belirler. Ekranda oyalanan vuruş soğur, yavaş topa kaleci yetişir.
3. **Kavis çiz:** Yana açılan fiske topu da yana açar; top barajın etrafından dolanıp hedefe kıvrılır.
4. **Açını değiştir:** Topun uzağına basıp yana kaydırınca kamera topun çevresinde döner. Vuruşun ayarı değişmez.

Bırakmakla topun çıkışı arasında 0,07 saniye vardır ve top çıktıktan sonra yapılacak başka hareket yoktur. Çizerken topun yolu görünür, rengi sertliği gösterir: mavi sakin, turuncu sert. Rüzgârı göstermez. Başların üstünden çizilen top barajı her sertlikte aşar. Kalenin dibinde biten çizgi yerden gider ve sıçrayan barajın altından geçebilir. Kaleye varmadan biten hızlı fiske aynı yöne uzatılır.

Direk, doksan, kalecinin parmak ucu ve kıl payı auta giden toplar kendiliğinden ağır çekime girer. Sonuç ekrandayken yapılan dokunuş sıradaki topu getirir ve aynı hareketle vurulabilir.

### Modlar

| Mod | Kural |
| --- | --- |
| Oyna | Üç can, bitene kadar. Kaçırmadan vurulan her iki hedef bir can geri verir |
| Süreye karşı | İki dakikada en çok puan. Saat hiç durmaz; sonuca dokunmak vakit kazandırır |
| Günün maçı | O gün herkese aynı on frikik |
| Düello | İki kişi aynı yedi frikiği sırayla atar, biri vururken öteki izler; çok puan alan kazanır. Rakibi oyun bulur, çevrim içi arkadaşını çağırırsın ya da link gönderirsin |

Üçüncü atıştan sonra sürprizler gelir: rüzgâr, gezen hedef, altın top, altı kişilik baraj. Her beşinci atışta usta kaleci çıkar.

### Kontroller

| İşlem | Telefon | Bilgisayar |
| --- | --- | --- |
| Vuruş | Toptan kaleye savur ve bırak | Fareyle savur veya oklar (nişan), A D (falso), Boşluk (basılı tut, bırakınca vurur) |
| Sonucu ve tekrarı geç | Ekrana dokun | Tıkla veya Boşluk |
| Duraklat | Sağ üstteki düğme | Sağ üstteki düğme veya Esc |

### Puanlama

Gol 100 puandır, üstüne bonuslar eklenir ve toplam hedef çarpanıyla çarpılır. Değerler `src/core/scoring.ts` içindedir.

| Bonus | Puan |
| --- | --- |
| Hedef | 300, gezen hedef 500; üstüne çarpanı getirir |
| Doksan (iki direğe de en çok 60 cm) | 200 |
| Köşe | En fazla 70 |
| Barajın altından | 250 |
| Direkten içeri | 150 |
| Kalecinin parmak ucundan | 75 |
| Falso, 120 km/s üstü | 75'er |
| Uzaklık, dar açı | En fazla 100 ve 80 |
| Çarpan | Yalnızca hedefi vuran gole gelir: ×2, sonra kaçırmadan her isabette ×3, ×4, ×5. Hedefsiz gol çarpanı bozmaz, kaçan atış başa döndürür |
| Altın top | 2 kat |

Puanlar deneyime dönüşür. Seviye atladıkça yeni toplar açılır, üç görev hep açıktır (`src/core/progress.ts`). Rekorlar, seviye ve görevler yalnızca o cihazda saklanır; çevrimiçi bölüm açıksa puanlar lider tablosuna da gider.

## Teknoloji

| Alan | Seçim | Neden |
| --- | --- | --- |
| 3D | [Three.js](https://threejs.org), WebGL 2 | Tek kodla telefon ve bilgisayarda çalışır |
| Görüntü işleme | [postprocessing](https://github.com/pmndrs/postprocessing) | Parlama, ton eşleme ve oyuna özel mercek az geçişte birleşir |
| Dil | TypeScript | Fizik ve oyun durumunda hataları erken yakalar |
| Geliştirme | [Vite](https://vite.dev) | Hızlı geliştirme sunucusu ve statik çıktı |
| Fizik | Oyuna özel vuruş motoru ve çarpışmalar | Top parmağın çizdiği yolu izlesin diye |
| Arayüz | HTML ve CSS | Her ekran boyutunda net yazı ve düğmeler |
| Kayıt | `localStorage` | Rekor için sunucu gerekmez; giriş yapan oyuncunun seviyesi ve seçimleri hesabıyla eşitlenir (`src/net/cloud.ts`) |
| Çevrimiçi | [Supabase](https://supabase.com) | Hesap, veritabanı ve sunucu işlevi ücretsiz planda bir arada |

Oyun sunucusuz da çalışır. `.env` içindeki Supabase adresi ve anahtarı boşsa düello ve lider tablosu görünmez, geri kalan her şey aynıdır.

### Top fiziği

Vuruşun beş sayısı vardır: kale düzleminde varacağı yer (x, y), kavis, kavisin yeri ve sertlik. Fiske bu sayılara `src/input/stroke.ts` içinde çevrilir.

Top ilk çarpmaya ya da kale çizgisine kadar bu sayılardan üretilen bir yolu izler (`src/physics/strike.ts`). Yol kuvvetlerden değil doğrudan çizgiden doğar, bu yüzden top hep hedeflenen yere varır ve kavis sert vuruşta kaybolmaz. Hava direnci, yay ve rüzgâr payı bu yolun içindedir.

Çarpmadan sonrası fiziğe kalır: yer çekimi, hava direnci, Magnus kuvveti ve direk, baraj, kaleci, zemin, file çarpışmaları. Simülasyon sabit adımla çalışır (`src/physics/simulate.ts`), aynı vuruş 60 Hz ve 120 Hz ekranda aynı sonucu verir. Atışın tamamı vuruş anında hesaplanır; ekran, ağır çekim ve tekrar bu kaydı oynatır.

Kaleci hazır animasyon oynatmaz, gerçek bir gövdesi vardır (`src/physics/body.ts`): 80 kiloya dağılmış 15 eklem, boyu değişmeyen kemikler, gücü sınırlı kaslar. Topu okur, gerekirse yan adım atar, dış ayağıyla itilip atlar (`src/physics/keeper.ts`). Ayağı yerden kesildikten sonra yolunu yalnızca kalkış hızı ve yer çekimi belirler; çime düşer, kayar, direğe çarpar, doğrulur. Top ile eldiven karşılıklı itişir: sert şut kolu geri atar, zayıf uzanan el topu ancak sıyırır.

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
- Hız bulanıklığı, renk saçılması ve ağır çekimde soğuyan renkler
- Üç katlı kapalı çanak stat: dolu tribünler, her frikikte değişen taraftar pankartları (`src/scene/words.ts`), Türk bayrakları, meşaleler, Meksika dalgası, localar, kat kuşaklarında ve çatı halkasında LED ekranlar, skor ekranları
- Top izi, alev, kıvılcım, çim ve konfeti parçacıkları
- Biçme şeritli, yakında tek tek görünen çimler
- Topun çarpmasıyla dalgalanan file
- Her beş atışta değişen, formaları farklı beş rakip takım
- Hareket yakalama animasyonlu oyuncu ve baraj, fizikle hareket eden kaleci
- Sahada iki takımdan eşleşmiş oyuncular: vuruşla kaleye koşar, sonuca sevinir ya da üzülür. Topun yolundan uzak dururlar, sonucu etkilemezler (`src/actors/field.ts`)
- Golden sonra kamera golcüye döner. Altmış dört sevinç var, kimini takım birlikte yapar; sahneler bir turda birer kez, kısa sevinçler ile yöre oyunları (Kırşehir'in Gülleri, kolbastı, topal oyun havası, halay), balık avı ve krampon parlatma ikişer kez oynanır; davulu, kaşığı ve alkışı kodla üretilir, spiker onları her seferinde duyurur (`src/actors/party.ts`). Sekizi absürttür: UFO, roket ayakkabı, dev golcü, savunmanın uğurlanması, kendiyle röportaj, kopan bağlantı, VAR odası ve belediye çalışması (`src/actors/efsane.ts`, eşyaları `src/actors/esya.ts`). Otuz sekizi gündelik hayattan, rakibe takılan ya da ters giden küçük sahnelerdir: çay molası, kargo, kapıcı, dolmuş, okey masası, selfie kazası… (`src/actors/saka.ts`, eşyaları `src/actors/saka-esya.ts`, ortak parçalar `src/actors/parca.ts`)
- Açılışta yazı ne diyorsa statta o olur: ışıklar yanar, taraftar gelir, pankartlar açılır, takımlar çıkar. Dokununca geçilir (`src/scene/show.ts`)
- Güzel gollerden sonra ağır çekim tekrar
- Yayın kabininde üç kişi: maçı anlatan alaycı spiker, kaprisli Diva ve hiçbir şeyi umursamayan Dayı. Barajı, rüzgârı, golü ve kaçanı 450'ye yakın söz ve atışmayla tiye alır, birbirlerinin lafına girip atışırlar; altyazıda konuşanın adı yazar; sıradaki atışa sığmayacak söze başlamaz, başladıkları cümleyi yarıda bırakmazlar. Memleket şakaları da yapar: Niğde'nin patatesi, Kaman'ın cevizi, Maraş'ın dondurması. Ne söyleyeceğini o an sahada olan belirler (`src/core/spiker.ts`), sözler `src/core/lines.json` dosyasındadır. Her gole konuşmaz, güzel golleri kaçırmaz. Menüden susturulabilir
- Oyuncum: Seviye atladıkça açılan formalar, kramponlar ve toplar; ten, saç, saç rengi ve numara seçimi serbest. Takma ad formanın sırtında Türkçe harflerle yazar (`src/core/locker.ts`)
- Vuruş, direk, file ve seyirci sesleri; seriyle hızlanan tribün davulu

### Performans hedefleri

| | Telefon | Bilgisayar |
| --- | --- | --- |
| Kare hızı | Orta seviye cihazda 60 FPS, en az 30 FPS | 60 FPS |
| İlk yükleme | En fazla 15 MB | En fazla 30 MB |

Çim, oyuncu ve gölge ayrıntısı açılışta cihazın gücüne göre seçilir; çözünürlük oyun sırasında kare hızına göre ayarlanır. Adrese `?kalite=dusuk`, `?kalite=orta` veya `?kalite=yuksek` eklenerek elle seçilebilir. Modeller glTF, dokular KTX2 biçiminde sıkıştırılır. Ekran hem dikey hem yatay kullanımı destekler.

Derlenen oyunun tamamı yaklaşık 7,6 MB'dir, yani ilk yükleme iki hedefin de altındadır. Kare hızı hedefleri gerçek cihazlarda henüz ölçülmedi.

## Yol haritası

- [x] **1. Temel:** Vite ve Three.js kurulumu, saha, kale, kamera
- [x] **2. Vuruş:** Yön, temas noktası, güç, top fiziği ve falso
- [x] **3. Rakip:** Baraj, kaleci ve çarpışmalar
- [x] **4. Oyun döngüsü:** 10 atış, puanlama, rekor, sonuç ekranı
- [x] **5. Görsellik:** Modeller, animasyonlar, ışık, çim, file, ses
- [x] **6. Oynanış:** Fiskeyle vuruş, sonsuz mod, süreye karşı, günlük maç, görevler, gece maçı
- [ ] **7. Yayın:** Mobil performans, gerçek cihaz testleri, web yayını
- [ ] **8. App Store:** iPhone uygulaması hazır, yayımlanmadı
- [x] **8. Çevrimiçi:** Misafir hesabı, haftalık ve tüm zamanlar lider tablosu, düello tablosu (oynadı, kazandı, kaybetti), canlı düello, arkadaşlar, oyuncu listesi, şikâyet ve engelleme, Google ile giriş (uygulamada Apple ile de)

### Çevrimiçi bölüm

Oyuncu ilk oyununda sessizce misafir hesabı alır; e-posta istenmez. Takma adı yalnızca üyeler verir; misafirlerin eskiden yazdığı adlar tabloda "Misafir 12345" gibi numaraya çevrildi. Misafir oynadığını bilmeyen oyuncuya oyun bitince arada bir üyelik anlatılır (`src/core/nudge.ts`). Misafir hesabı o tarayıcıya bağlıdır; Google ya da Apple ile girilince puanlar o hesaba taşınır. Hesap oyunun içinden bütün puanlarıyla silinebilir. Düello ve arkadaşlık üyelik ister: misafir oyuncu listesine bakar ama arkadaş ekleyemez ve eklenemez, düelloya giremez; bunu sunucu da denetler.

Her oyuncu, misafir de olsa, bir başkasını şikâyet edebilir ve engelleyebilir (`src/ui/player.ts`). Engellenenle birbirini listede görmez, düelloda eşleşmez. Bir adı üç ayrı üye uygunsuz diye bildirirse ad kendiliğinden numaraya döner. Öteki şikâyetlere oyunun sahibi bakar: `select * from private.open_reports;`. Adı kaldırmanın ve hesabı kapatmanın komutları `supabase/migrations/20270109090000_report_block.sql` dosyasının başındadır.

Düelloda iki oyuncu bekleme odasında buluşur ve sunucunun verdiği ortak anda başlar. Sırayı ve vuruşları sunucu tutar: vuranın vuruşu (altı sayı) rakibe gider, rakibin telefonu aynı atışı aynı fizikle oynatır. Çizilen iz rakibe gösterilmez. Her tur başlayan değişir (A B, B A, ...). On saniyede vurmayanın hakkı yanar; on beş saniye kopan ya da çıkan yenilir. Maç bitince iki puanı da sunucu, kendi tuttuğu vuruşlardan hesaplar.

Puanı tarayıcı bildirmez. Oyun biterken yalnızca atışlar gider, `finish` sunucu işlevi (`server/finish.ts`) oyunu aynı fizikle yeniden oynayıp puanı kendisi hesaplar. Bunun için fizik her tarayıcıda son basamağına kadar aynı sonucu vermelidir: `src/physics` içinde `Math.sin` gibi işlevler yerine `src/physics/num.ts` kullanılır. Tablolar dışarıya kapalıdır, oyun yalnızca `supabase/migrations` içindeki işlevleri çağırabilir.

Kurulum:

1. Supabase projesinde **Authentication → Sign In / Providers → Allow anonymous sign-ins** açılır.
2. `supabase/migrations` içindeki SQL çalıştırılır.
3. `npm run sunucu` işlevleri `supabase/functions` altına paketler, `npx supabase functions deploy finish` yayınlar. Paket de repoda durur; yayındaki işlev onu belli bir commit'ten yükler.
4. Giriş isteniyorsa aynı sayfada Google açılır (Apple yalnızca uygulamadadır), **Authentication → URL Configuration → Site URL** oyunun adresi yapılır. Açılmayan girişin düğmesi oyunda görünmez.
5. Projenin adresi ve herkese açık (publishable) anahtarı `.env` dosyasına yazılır. Gizli (secret) anahtar repoya hiç girmez.

Bir vuruşun sonucunu değiştiren her düzenlemede `src/core/judge.ts` içindeki `ENGINE` artırılır ve işlev yeniden yayınlanır; unutulursa test uyarır.

Yerel deneme (Docker gerekir): `npm run sunucu`, `npx supabase start`, sonra çıkan adres ve anahtarla `SUPABASE_URL=... SUPABASE_KEY=... npx vitest run tests/online.test.ts`.

### Web yayını

`dist/` klasörü herhangi bir statik sunucuya konabilir. GitHub Pages için hazır iş akışı `.github/workflows/pages.yml` dosyasındadır: `main` dalına her gönderimde testleri çalıştırır, oyunu derler ve yayınlar. İlk yayından önce depo ayarlarında **Settings → Pages → Source** altında bir kez **GitHub Actions** seçilmelidir.

`915gol.com` Cloudflare'dadır (`wrangler.jsonc`): depo Cloudflare'a bağlıdır, `main` dalına her gönderimde orası da kendi derler. Telefondaki kayıt adrese bağlı olduğu için eski adresten gelen oyuncunun kaydını `src/net/move.ts` taşır.

Yayın adresi: <https://915gol.com/>

## Klasör yapısı

```text
public/        Modeller, dokular, hareket klipleri ve lisanslar
src/
  core/        Oyun döngüsü, puanlama, kayıt ve ses
  physics/     Top uçuşu ve çarpışmalar
  net/         Supabase bağlantısı
  scene/       Saha, kale, ışık ve kamera
  actors/      Oyuncu, baraj ve kaleci
  input/       Dokunma, fare ve klavye
  ui/          Skor ve menüler
  fonts/       Yazı tipleri
server/        Sunucu işlevleri: puanı doğrulayan, Apple iznini geri alan
supabase/      Veritabanı ve yerel sunucu ayarları
tests/         Fizik, puanlama ve çevrimiçi testleri
tools/         Modelleri, klipleri, dokuları ve spikerin sesini üreten betikler
```

`physics` klasörü Three.js'e bağımlı değildir. Böylece ayrı test edilir ve puanı doğrulayan sunucuda da aynısı çalışır.

Spikere söz eklemek için `src/core/lines.json` dosyasına yaz (`S:` spiker, `D:` Diva, `R:` Dayı; ardından köşeli ayraçta İngilizce oyunculuk notu gelir, atışma dizi olarak yazılır), sonra `tools/build_spiker.py` ile seslendirip paketle (ElevenLabs anahtarı gerekir); sesi olmayan söz testten geçmez.

Logo `tools/build_logo.py` ile yazıtipinden üretilir; iPhone ana ekranı için `public/apple-touch-icon.png` kullanılır.

`tools/` yalnızca varlıkları yeniden üretmek için gerekir; oyunu çalıştırmak veya derlemek için kullanılmaz.

## İçerik kuralı

Oyunda gerçek kulüp, sponsor, futbolcu veya spiker adı, logosu ve sesi kullanılmaz. Dışarıdan alınan her model, doku ve sesin kaynağı ve lisansı repoda belirtilir: [public/assets/LICENSES.md](public/assets/LICENSES.md). Spiker kadrosunun sesleri ElevenLabs yapay zekâsıyla üretilmiştir, gerçek kişileri taklit etmez; diğer sesler kodla üretilir.
