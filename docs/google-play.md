# Google Play'e gönderirken

Kurallara 1 Ocak 2027'de bakıldı. İngilizce metinler olduğu gibi yapıştırılabilir. App Store'un karşılığı: [app-store.md](app-store.md)

## Kurallar ve oyundaki karşılığı

| Konu | Google ne istiyor | Oyunda |
| --- | --- | --- |
| Hedef sürüm | En az Android 16 (API 36); Ağustos 2027'den sonra API 37 | API 37 (`android/variables.gradle`) |
| Kişisel hesap | Yayından önce en az 12 kişiyle, aralıksız 14 gün kapalı test | Aşağıdaki sıra |
| Paketlenmiş site | Başkasının sitesini gösteren uygulama olmamalı; çökmemeli, boş kalmamalı | Oyun pakettedir, internetsiz oynanır; `android.yml` telefonda ve tablette dener |
| Kullanıcı içeriği | Uygulama içinden şikâyet ve engelleme | Takma adlar süzgeçten geçer; oyuncu şikâyet edilir, engellenir |
| Hesap silme | Hem uygulamadan hem web adresinden | Ayarlar, Hesap; `hesap-silme.html` |
| Veri güvenliği | Form gizlilik sayfasıyla ve uygulamayla aynı şeyi söylemeli | Aşağıdaki yanıtlar |
| İzinler | Yalnızca gerekenler | İnternet ve titreşim |
| Fikrî haklar | Başkasının telifli içeriği olmamalı | Kulüp, oyuncu ve marka yok; kaynaklar `public/assets/LICENSES.md` |

## Sıra

1. Play Console'da kişisel hesap açılır (bir kez 25 dolar, kimlik doğrulaması, Android telefonla cihaz doğrulaması). Yasal ad, ülke ve geliştirici e-postası mağazada görünür; para kazanılırsa açık adres de görünür.
2. Uygulama oluşturulur: ad **9.15 Frikik**, dil Türkçe, tür **Oyun**, **Ücretsiz**. Play App Signing açık kalır.
3. Yükleme anahtarı üretilir ve GitHub sırlarına yazılır ([README](../README.md)). `.github/surum-android` dosyasına sürüm (`1.0`) yazılıp gönderilince imzalı paket (`.aab`) hazırlanır; **Google Play** akışının sayfasından indirilir.
4. Paket **Closed testing** kanalına yüklenir. En az 12 kişi davet linkinden katılır ve 14 gün boyunca ayrılmaz; birkaç kişi fazlası iyi olur. Oyunu gerçekten oynamaları ve geri bildirim yazmaları istenir.
5. 14 gün dolunca **Apply for production** ile yayın izni istenir, testte öğrenilenler anlatılır.

Uygulama kapalı teste girmeden önce sunucuda `20270114090000_name_filter.sql` geçişi kurulu olmalıdır; yoksa liderler tablosunda küfürlü adlar görünür.

## Uygulamaya erişim (App access)

**All functionality is available without special access** seçilmez, çünkü düello ve arkadaşlar üyelik ister. Kısıtlı bölüm için yönerge:

> The game is playable without any login: tap "Oyna" and draw a line from the ball to the goal.
>
> Member features (nickname on the leaderboard, friends, live duels) need Google sign-in: tap "Üye ol" (top right). Any Google account works and the account is created at once. There is no password, approval or payment.
>
> Account deletion: Ayarlar (sliders icon, top right) > Hesap > Hesap ayarları > "Hesabımı sil", then confirm with "Evet, hesabımı sil".
>
> Report or block a player: tap a name in "Liderler" (leaderboard), or the "⋯" button in the player list. Nicknames are the only text players can enter; there is no chat.
>
> A duel ("Düello" > "Rakip bul") needs two signed-in players at the same time.

## Mağaza sayfası

- **Ad:** 9.15 Frikik (en çok 30 harf)
- **Kısa açıklama** (en çok 80 harf): Fiskeyi at, topu doksana as! Rekor kır, arkadaşınla canlı düello yap.
- **Kategori:** Sports
- **Gizlilik adresi:** <https://915gol.com/gizlilik>
- **Web sitesi:** <https://915gol.com/>
- **Simge:** `public/icon-512.png`
- **Üst görsel** (1024 × 500): `docs/google-play-tanitim.png`
- **Ekran görüntüleri:** En az iki, dört ya da daha fazlası iyi. Kısa kenar en az 1080 piksel, uzun kenar kısanın en çok 2,3 katı. Oyunun içinden olmalı.
- **Uzun açıklama:**

> Baraj 9.15 metrede, top önünde. Parmağını savur, topu barajın üstünden kıvır, doksana as.
>
> Öğrenmesi bir saniye: topa bas, kaleye doğru çiz ve bırak. Hızlı çizersen top sert gider, kavis çizersen falso alır. Kaleci uçar, baraj sıçrar, rüzgâr eser.
>
> • Sonsuz, süreli ve günün oyunu
> • Arkadaşınla ya da o an oynayan biriyle canlı düello
> • Üyelere açık liderler tablosu
> • Seviye atladıkça açılan saçlar, formalar, kramponlar ve toplar
> • Her vuruşa laf yetiştiren Türkçe spiker
> • İnternetsiz de oynanır
>
> Ücretsizdir. Reklam ve satın alma yoktur.

Ad, açıklama ve görsellerde "en iyi", "1 numara", fiyat, başka marka ve gerçek kulüp adı geçmez.

## Veri güvenliği formu (Data safety)

- Veri toplanıyor mu: **evet**. Yolda şifreli mi: **evet**. Silinebiliyor mu: **evet**
- Hesap açma yolu: **OAuth**. Hesap silme adresi: <https://915gol.com/hesap-silme>
- Paylaşılan veri: **yok** (Supabase yalnızca oyun adına saklar)

| Veri | Zorunlu mu | Amaç |
| --- | --- | --- |
| Name (Google'daki ad ve takma ad) | İsteğe bağlı | App functionality, Account management |
| Email address | İsteğe bağlı | Account management |
| User IDs | Zorunlu | App functionality, Account management |
| Other personal info (profil resminin adresi) | İsteğe bağlı | Account management |
| Other actions (puanlar ve atışlar) | Zorunlu | App functionality, Fraud prevention |

Reklam kimliği (advertising ID): **kullanılmıyor**.

## Öteki sorular (App content)

- **Reklam:** yok
- **Hedef yaş:** 13-15, 16-17, 18 ve üstü. 13 yaş altı seçilmez; seçilirse Families kuralları ve ek onaylar gelir
- **İçerik derecelendirmesi:** Tür **Game**. Şiddet, cinsellik, kumar, korku, madde: **hayır**. Kaba dil: **hafif, seyrek** (spikerin iğnelemeleri). Kullanıcılar etkileşir mi: **evet**, takma ad görünür ve düello yapılır; sohbet yoktur. Konum paylaşımı ve satın alma: **hayır**
- **Haber, sağlık, finans, devlet uygulaması:** hayır

## Türkiye

5651 sayılı Kanun'a eklenen oyun kuralları 1 Kasım 2026'da yürürlüğe girdi, oyunların yaşa göre derecelendirilmesini istiyor. Yukarıdaki derecelendirme formu bu yüzden eksiksiz doldurulur; geliştiriciye düşen başka adım olup olmadığına çıkacak yönetmelikte bakılmalıdır.
