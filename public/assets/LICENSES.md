# Dış kaynaklar ve lisanslar

Oyunda gerçek kulüp, sponsor, futbolcu veya spiker adı, logosu ve sesi yoktur. Spiker kadrosunun sesleri yapay zekâyla üretilmiştir, gerçek kişilerin taklidi değildir.

| Dosyalar | Kaynak | Lisans | Yapılan değişiklik |
| --- | --- | --- | --- |
| `player-*.glb`, `keeper.glb`, `hair.glb` | [MakeHuman](https://github.com/makehumancommunity/makehuman) temel gövdesi ve hedefleri, MakeHuman sistem varlıklarındaki kıyafet, ayakkabı, saç ve kaşlar | CC0 1.0 | Gövde ölçüleri birleştirildi, forma, şort, çorap ve eldiven yeniden biçimlendirildi, 22 kemikli iskelete bağlandı, sıkıştırıldı |
| `skin-*.ktx2`, `eye.ktx2`, `hair-*.ktx2`, `brow-*.ktx2`, `kit-ao.webp` | MakeHuman ve MakeHuman sistem varlıkları | CC0 1.0 | Yeniden boyutlandırıldı, KTX2'ye çevrildi; seçilebilen saçların rengi alındı; `kit-ao` görselindeki yazı kapatıldı |
| `clips.bin` | [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu), Bruce Hahne'nin (cgspeed) BVH dönüşümü | Ücretsiz kullanım; ticari ürünlerde de kullanılabilir, ham verinin kendisi satılamaz | Kesildi, oyunun iskeletine aktarıldı, 60 kare/sn'de paketlendi |
| `grass.ktx2`, `grass-normal.ktx2` | [ambientCG, Grass 004](https://ambientcg.com/view?id=Grass004) | CC0 1.0 | KTX2'ye çevrildi |
| `spiker.bin` | Sözler projede yazıldı; [ElevenLabs](https://elevenlabs.io) hazır sesleriyle seslendirildi | [ElevenLabs kullanım koşulları](https://elevenlabs.io/terms-of-use): ücretsiz paketle üretildi, yalnızca ticari olmayan kullanım, kaynak belirtilir | Hızlandırıldı, Hamdi ile Diva'nın sesi inceltildi, tek dosyada paketlendi (`tools/build_spiker.py`) |
| `src/fonts/*.woff2` | [Sofia Sans ve Sofia Sans Extra Condensed](https://github.com/lettersoup/Sofia-Sans), Copyright 2019 The Sofia Sans Project Authors | [SIL OFL 1.1](../licenses/sofia-sans-OFL.txt) | Yok (Fontsource alt kümeleri) |
| Oyun kodundaki 3D kitaplığı | [Three.js](https://threejs.org) | [MIT](../licenses/three-MIT.txt) | Yok |
| Görüntü işleme kitaplığı | [postprocessing](https://github.com/pmndrs/postprocessing) | [Zlib](../licenses/postprocessing-zlib.txt) | Yok |
| `public/basis/*` | [Basis Universal](https://github.com/BinomialLLC/basis_universal) çözücüsü, Three.js paketinden | Apache 2.0 | Yok |

Kullanılan hareket kayıtları: `10_05` (vuruş), `16_01` (sıçrama), `40_10` (bekleme), `102_28` (kaleci duruşu), `143_06` (sevinç).

> The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

## Projede üretilenler

Dışarıdan alınmadı, kodla üretilir: forma desenleri ve numaralar, ayakkabı ve eldiven renkleri, top, kale ve file, stat, seyirciler, reklam panoları, ortam ışığı ve spikerin dışındaki bütün sesler (`src/core/audio.ts`).
MakeHuman ayakkabısının özgün dokusunda marka işareti olduğu için o doku kullanılmadı.
