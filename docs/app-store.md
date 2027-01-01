# App Store'a gönderirken

Kurallara 1 Ocak 2027'de bakıldı (kuralların son güncellemesi 16 Ekim 2026). İngilizce metinler olduğu gibi yapıştırılabilir.

## Kurallar ve oyundaki karşılığı

| Kural | Apple ne istiyor | Oyunda |
| --- | --- | --- |
| 1.2 | Kullanıcının yazdığı içerikte süzgeç, şikâyet, engelleme, iletişim bilgisi | Sunucuda ad süzgeci (`name_filter.sql`), şikâyet ve engelleme, destek sayfası ve e-postası |
| 1.5 | Destek adresinde kolay ulaşım yolu | <https://915gol.com/destek>, `info@915gol.com` |
| 2.1 | Bitmiş, çökmeyen uygulama; inceleyen her yeri görebilmeli | Aşağıdaki inceleme notu ve düello videosu |
| 2.3.1 | Yenilikler inceleme notunda açık açık anlatılmalı | Her sürümde not güncellenir |
| 2.5.2 | Uygulama dışarıdan kod indirmemeli | Oyunun bütün dosyaları pakettedir |
| 4.2 | Paketlenmiş web sitesi olmamalı | İnternetsiz oynanır; titreşim, paylaşma ve Apple girişi yereldir. Oyunun tarayıcıda oynandığını anlatan sayfa pakete girmez (`vite.config.ts`) |
| 4.8 | Google girişinin yanında gizliliğe uygun bir giriş | Apple ile giriş; Apple kapalıysa Google da görünmez |
| 5.1.1 | Gizlilik sayfası uygulamada ve mağazada; giriş zorunlu olmamalı; hesap uygulamadan silinmeli | Ayarlar'da bağlantılar, misafir oyunu, hesap silme ve Apple izninin geri alınması |
| 5.2 | Başkasının telifli içeriği olmamalı | Kulüp, oyuncu, marka ve dizi repliği yok; kaynaklar `public/assets/LICENSES.md` |
| SDK | Xcode 26 ve iOS 26 SDK | GitHub'daki Mac'in Xcode sürümü `ios.yml` kaydında görünür |

## Göndermeden önce

1. `20270114090000_name_filter.sql` canlı sunucuda kurulu olmalı: inceleyen ilk iş liderler tablosuna bakar, orada küfürlü ad görmemeli.
2. Supabase'de `APPLE_TEAM_ID`, `APPLE_KEY_ID` ve `APPLE_KEY` sırları olmalı. Yoksa aşağıdaki nottaki "token is revoked" doğru değildir.
3. Uygulama gerçek iPhone'da bir kez baştan sona denenmeli: oyun, Apple ve Google girişi, düello, hesap silme, uçak kipi.
4. İnceleme süresince sunucuda bakım yapılmaz, sunucu boyu küçültülmez.
5. Bekleyen şikâyetlere bakılır: `select * from private.open_reports;`
6. 1.0 (8) ya da sonrası seçilir: daha eski yapıların sertifikası geri verildi. Uygulama incelemedeyken yeni yükleme yapılmaz.

## İnceleme notu (App Review, Notes)

> 9.15 is a 3D free-kick football game. The user interface is in Turkish.
>
> HOW TO PLAY: Tap "Oyna", then draw a line from the ball to the goal with your finger. The whole game is bundled in the app and works offline. It uses native haptics, the native share sheet and native Sign in with Apple. No code is downloaded.
>
> ACCOUNT: No login is needed to play. To review member features, tap "Üye ol" (top right) and use Sign in with Apple. An account is created at once, so no demo account is required.
>
> ACCOUNT DELETION: Ayarlar (sliders icon, top right) > Hesap > Hesap ayarları > "Hesabımı sil", then confirm with "Evet, hesabımı sil". Deletion is immediate and the Sign in with Apple token is revoked.
>
> USER-GENERATED CONTENT: Nicknames are the only text players can enter. There is no chat, voice, image upload or profile text, so players matched in a duel can only see each other's nickname and shots. Nicknames pass a server-side filter. To report or block a player, tap a name in "Liderler" (leaderboard), or the "⋯" button in the player list ("... kişi çevrim içi"). Names reported by several members are removed automatically and we review all other reports.
>
> DUELS: "Düello" is a live one-on-one match and needs two signed-in players at the same time. To test it, use two devices and tap "Düello" > "Rakip bul" on both. A video of a full duel is attached.

Düello videosu App Review Information altındaki **Attachment** alanına eklenir. İki telefonla baştan sona bir maç yeter.

## Mağaza sayfası

- **Ad:** 9.15 Frikik (en çok 30 harf)
- **Alt başlık:** Fiskeyi at, doksana as
- **Kategori:** Games, Sports
- **Destek adresi:** <https://915gol.com/destek>
- **Gizlilik adresi:** <https://915gol.com/gizlilik>
- **Ekran görüntüleri:** Oyunun içinden olmalı; yalnızca açılış ya da giriş ekranı reddedilir. Fiyat, başka marka ve başka telefon görünmemeli. Liderler tablosu çekilecekse gerçek oyuncuların adları kullanılmaz.
- **Açıklama:** Tarayıcı sürümünden, Android'den ve gerçek kulüplerden söz edilmez.

**Tanıtım yazısı** (Promotional Text, en çok 170 harf; yeni sürüm göndermeden değiştirilebilir):

> Topa bas, kaleye savur, doksana as. Barajı aş, kaleciyi avla, arkadaşınla canlı düelloya çık. Her gole ayrı sevinç, her vuruşa laf yetiştiren Türkçe spiker.

**Anahtar kelimeler** (en çok 100 bayt, Türkçe harf iki bayt sayılır; ad ve alt başlıktaki kelimeler yinelenmez, virgülden sonra boşluk bırakılmaz):

```
futbol,maç,kaleci,düello,şut,gol,baraj,falso,top,spiker,stadyum,taraftar,vuruş,3d,çevrimdışı
```

**Açıklama** (en çok 4000 harf):

```
Baraj 9.15 metrede, top önünde, tribün ayakta. Parmağını savur, topu barajın üstünden kıvır, doksana as.

Öğrenmesi bir saniye: Topa bas, kaleye doğru savur ve bırak. Hızlı savurursan top sert gider, kavis çizersen falso alır. Kaleci uçar, baraj sıçrar, rüzgâr eser; gerisi senin parmağında.

MODLAR
• Oyna: Üç canın var. Işıklı hedefi vurdukça çarpanın büyür, üst üste gollerde top alev alır.
• Süreye karşı: İki dakikada toplayabildiğin kadar puan topla.
• Günün maçı: O gün herkes aynı on frikiği atar.
• Düello: Arkadaşınla ya da o an oynayan biriyle canlı, bire bir. Yedi frikik, sırayla.

SAHADA
• 3D stadyum, kıpır kıpır tribün, ağır çekim goller
• UFO'dan halaya, birbirinden farklı gol sevinçleri
• Her vuruşa laf yetiştiren Türkçe spiker
• Seviye atladıkça açılan formalar, kramponlar ve toplar
• Sırt adını, numaranı, saçını seç; sahaya kendi oyuncunla çık
• Günlük seri, görevler ve liderler tablosu

İnternetin yokken de oynarsın. Üye olmadan başlayabilirsin; düello yapmak, arkadaş eklemek ve adını liderler tablosuna yazdırmak için üye olman yeter.

Top sende. Doksana as!
```

## Gizlilik soruları (App Privacy)

İzleme (tracking): **hayır**. Toplananların hepsi **App Functionality** için ve hesaba bağlıdır: Name, Email Address, User ID, Gameplay Content. Paketteki `PrivacyInfo.xcprivacy` ile aynı olmalıdır.

## Yaş derecelendirmesi soruları

- User-Generated Content: **evet** (takma adlar). Messaging and Chat: **hayır**
- Profanity or Crude Humor: **seyrek** (spikerin iğnelemeleri)
- Shared Location: **hayır**. Dating and Relationships: **hayır** (Kasım 2026'da eklenen iki soru; 12 Ocak 2027'ye kadar yanıtlanması gerekir)
- Social Media, Contests, Loot Boxes, Parental Controls, Age Assurance: **hayır**
- Şiddet, cinsellik, kumar, alkol, korku, sağlık, sınırsız web: **hayır**
- Reklam ve satın alma: **yok**

## Ülkelere göre

- **Avrupa Birliği:** App Store Connect tacir (trader) olup olmadığını sorar, yanıtlanmadan AB ülkelerinde yayımlanmaz.
- **Türkiye:** 5651 sayılı Kanun'a eklenen oyun kuralları 1 Kasım 2026'da yürürlüğe girdi, oyunların yaşa göre derecelendirilmesini istiyor. Geliştiriciye düşen adım için BTK'nın yönetmeliğine bakılmalıdır.
