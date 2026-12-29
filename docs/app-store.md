# App Store'a gönderirken

Kurallara Aralık 2026'da bakıldı (kuralların son güncellemesi 16 Ekim 2026). İngilizce metinler olduğu gibi yapıştırılabilir.

## Kurallar ve oyundaki karşılığı

| Kural | Apple ne istiyor | Oyunda |
| --- | --- | --- |
| 1.2 | Kullanıcının yazdığı içerikte süzgeç, şikâyet, engelleme, iletişim bilgisi | Yasaklı ad süzgeci, şikâyet ve engelleme, destek sayfası |
| 1.5 | Destek adresinde kolay ulaşım yolu | `destek.html` |
| 2.1 | Bitmiş, çökmeyen uygulama; inceleyen her yeri görebilmeli | Aşağıdaki inceleme notu ve düello videosu |
| 2.3.1 | Yenilikler inceleme notunda açık açık anlatılmalı | Her sürümde not güncellenir |
| 2.5.2 | Uygulama dışarıdan kod indirmemeli | Oyunun bütün dosyaları pakettedir |
| 4.2 | Paketlenmiş web sitesi olmamalı | İnternetsiz oynanır; titreşim, paylaşma ve Apple girişi yereldir |
| 4.8 | Google girişinin yanında gizliliğe uygun bir giriş | Apple ile giriş; Apple kapalıysa Google da görünmez |
| 5.1.1 | Gizlilik sayfası uygulamada ve mağazada; giriş zorunlu olmamalı; hesap uygulamadan silinmeli | Ayarlar'da bağlantılar, misafir oyunu, hesap silme ve Apple izninin geri alınması |
| 5.2 | Başkasının telifli içeriği olmamalı | Kulüp, oyuncu, marka ve dizi repliği yok; kaynaklar `public/assets/LICENSES.md` |
| SDK | Xcode 26 ve iOS 26 SDK | GitHub'daki Mac'in Xcode sürümü `ios.yml` kaydında görünür |

## İnceleme notu (App Review, Notes)

> 9.15 is a 3D free-kick football game. The user interface is in Turkish.
>
> HOW TO PLAY: Tap "Oyna", then draw a line from the ball to the goal with your finger. The whole game is bundled in the app and works offline. It uses native haptics, the native share sheet and native Sign in with Apple. No code is downloaded.
>
> ACCOUNT: No login is needed to play. To review member features, tap "Üye ol" (top right) and use Sign in with Apple. An account is created at once, so no demo account is required.
>
> ACCOUNT DELETION: Ayarlar (gear icon) > Hesap > "Hesabımı ve puanlarımı sil", then tap again to confirm. Deletion is immediate and the Sign in with Apple token is revoked.
>
> USER-GENERATED CONTENT: Nicknames are the only text players can enter. There is no chat. Nicknames pass a server-side filter. To report or block a player, tap a name in "Liderler" (leaderboard), or the "⋯" button in the player list ("... kişi çevrim içi"). Names reported by several members are removed automatically and we review all other reports.
>
> DUELS: "Düello" is a live one-on-one match and needs two signed-in players at the same time. To test it, use two devices and tap "Düello" > "Rakip bul" on both. A video of a full duel is attached.

Düello videosu App Review Information altındaki **Attachment** alanına eklenir. İki telefonla baştan sona bir maç yeter.

## Mağaza sayfası

- **Ad:** 9.15 Frikik (en çok 30 harf)
- **Alt başlık:** Fiskeyi at, doksana as
- **Kategori:** Games, Sports
- **Destek adresi:** <https://oguzcanozdemir.github.io/9.15/destek.html>
- **Gizlilik adresi:** <https://oguzcanozdemir.github.io/9.15/gizlilik.html>
- **Ekran görüntüleri:** Oyunun içinden olmalı; yalnızca açılış ya da giriş ekranı reddedilir. Fiyat, başka marka ve başka telefon görünmemeli.
- **Açıklama:** Tarayıcı sürümünden, Android'den ve gerçek kulüplerden söz edilmez.

## Gizlilik soruları (App Privacy)

İzleme (tracking): **hayır**. Toplananların hepsi **App Functionality** için ve hesaba bağlıdır: Name, Email Address, User ID, Gameplay Content. Paketteki `PrivacyInfo.xcprivacy` ile aynı olmalıdır.

## Yaş derecelendirmesi soruları

- User-Generated Content: **evet** (takma adlar). Messaging and Chat: **hayır**
- Profanity or Crude Humor: **seyrek** (spikerin iğnelemeleri)
- Şiddet, cinsellik, kumar, alkol, korku, sağlık, sınırsız web: **hayır**
- Reklam ve satın alma: **yok**

## Ülkelere göre

- **Avrupa Birliği:** App Store Connect tacir (trader) olup olmadığını sorar, yanıtlanmadan AB ülkelerinde yayımlanmaz.
- **Türkiye:** 5651 sayılı Kanun'a eklenen oyun kuralları 1 Kasım 2026'da yürürlüğe girdi, oyunların yaşa göre derecelendirilmesini istiyor. Geliştiriciye düşen adım için BTK'nın yönetmeliğine bakılmalıdır.
