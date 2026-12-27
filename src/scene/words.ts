/** Taraftarın kendi eliyle boyadığı sözler. Sert ya da şakacı ama küfürsüz; kimseyi kimliğiyle, memleketiyle hedef almaz. */
export const WORDS = [
  'CEHENNEME HOŞ GELDİNİZ', 'BURADAN ÇIKIŞ YOK', 'ACIMAK YOK', 'EZER GEÇERİZ',
  'KORKUNUN ECELE FAYDASI YOK', 'KALECİ, BU GECE UYKU YOK', 'BARAJINIZ BİZE VIZ GELİR', 'GELDİĞİNİZE PİŞMAN OLACAKSINIZ',
  'AĞLAMAK SERBEST, KAÇMAK YASAK', 'BURASI BİZİM, KURAL BİZİM', 'DİZ ÇÖKECEKSİNİZ', 'BU ÇİM SİZE DAR GELİR',
  'SUSUN DA TOP KONUŞSUN', 'KALECİ, ELLERİN TİTRESİN', 'KALE KÜÇÜK, DERT BÜYÜK', 'GELEN AĞAM, GİDEN ÜÇ PUAN',
  'BARAJ DEĞİL, PERDE BU', 'ANNEM SOFRAYI KURDU, ÇABUK AT', 'KALECİ KARDEŞ, SOLUNA BAK', 'BİZ BURAYA GOLE GELDİK',
  'DOKSANDA ÖRÜMCEK KALMADI', 'PATRON, YARIN GELEMEM', 'ÇAY DEMLENDİ, GOL NEREDE', 'BİR GOL, BİR SİMİT',
  'TOP YUVARLAK, NİYET KÖŞELİ', 'FİLELERE SELAM SÖYLE', 'DÜĞÜNÜ BIRAKTIK, GELDİK', 'KALECİ ELDİVENİ BOŞUNA GİYDİ',
  'SESİMİZ KISIK, AŞKIMIZ AÇIK', 'YAĞMUR ÇAMUR BİZE BAHANE', 'BARAJ ZIPLA, YİNE GEÇER', 'ŞUT GELİYOR, KENARA ÇEKİL',
  'TERLİKLE GELDİK, KUPAYLA DÖNERİZ', 'BU SEVDA DOKUZ ON BEŞ', 'VUR DA YER GÖK İNLESİN', 'ÜŞÜDÜK AMA DÖNMEDİK',
  'SON DOLMUŞ KAÇTI, DEVAM', 'KAPTAN, KÖŞEYİ UNUTMA', 'KALECİ, FİLEYİ TOPLA', 'BURADA HAVA HEP GOLLÜ',
  'EVE HABER VERİN, GEÇ GELECEĞİZ', 'GÖZÜM TOPTA, AKLIM KÖFTEDE', 'TURŞU SUYU GİBİ KESKİNİZ', 'MANGAL YANDI, SIRA SİZDE',
  'BARAJI AŞAN HERKES DOSTUMUZ', 'BİR FALSO, BİN NEŞE', 'SUSMAK BİZE YAKIŞMAZ', 'YORULMAK YOK, ZIPLAMAK VAR',
  'KALECİ UÇTU, TOP GEÇTİ', 'TARİH YAZILIR, KALEM BİZDE', 'DİREK BİLE BİZDEN YANA', 'HAKEM BEY, SAATİNİZ GÜZEL',
  'ÇEKİRDEK BİTTİ, UMUT BİTMEDİ', 'SEN VUR, GERİSİ BİZDE', 'KÖŞELER BİZİM TAPULU', 'GOL OLUR, GÖNLÜMÜZ DOLAR',
  'TAVLADA DA BÖYLEYİZ', 'KOMŞULAR KUSURA BAKMASIN', 'BU TRİBÜN HİÇ OTURMAZ', 'KALECİYE BİR ÇAY VERİN',
  'NE SAĞIN BELLİ NE SOLUN', 'BABAM DA BURADA BAĞIRDI', 'AŞK BİTER, FRİKİK BİTMEZ', 'KIRMIZI ÇİZGİMİZ GOL ÇİZGİSİ',
  'YA GOL YA GOL', 'KEMAN GİBİ FALSO, DAVUL GİBİ ŞUT', 'BİZ ÇOĞUZ, SİZ ON BİRSİNİZ', 'RÜYANDA BİLE KURTARAMAZSIN',
  'KALEYE DEĞİL, KALBE VUR', 'DOKSANA PARK ETMEK SERBEST', 'PİLAV ÜSTÜ FRİKİK', 'ADIM ADIM DOKUZ ON BEŞ',
  'SIRA BİZDE, SÖZ BİZDE', 'BARAJA MEKTUP VAR: ÜSTTEN GEÇTİ', 'YARIN İŞ VAR AMA OLSUN', 'GELİN GİBİ SÜZÜL, TOP GİBİ PATLA',
  'FİLE YIRTILIRSA BİZ DİKERİZ', 'GECE UZUN, NEFES BOL', 'BİZİM ÇOCUKLAR YAPAR', 'KALECİ TERLEDİ, HAVLU VERİN',
  'SAHA BİZİM, GECE BİZİM', 'DAYIM DA OLSA GOLÜ ATARIM', 'ÇİMLERE BASIN, GOL ATIN', 'BEKLEME YAPMA, VUR GEÇ',
  'KALPTEN BAĞLI, SESTEN KISIK', 'BU MAÇIN TEKRARI YOK', 'ŞEMSİYENİ AL, GOL YAĞACAK', 'AYRAN SOĞUK, MAÇ SICAK',
  'KALECİ, HAYALLERİN KÖŞEDE', 'BİZDE GERİ VİTES YOK', 'TOPA SOR, NEREYE GİTTİ', 'MAHALLEDE BÖYLE ATARDIK',
  'CAM KIRILIRSA AMCAM ÖDER', 'HERKES SUSAR, BİZ BAŞLARIZ', 'BİR DAHA AT, KAÇIRDIM', 'ÖRDEĞE DEĞİL, DOKSANA',
];

/** Maça değil muhabbete gelenler. Her an tribündeki bezlerin üçte biri bunlardandır; \n iki satıra böler. */
export const FUN = [
  'ABİ FORMANI VERİR MİSİN', 'ABİ KRAMPON KAÇ NUMARA', 'ABİ BİR SELFİE ÇEKELİM Mİ', 'ABİ BENİ DE OYUNA AL',
  'FORMA OLMAZSA ÇORAP DA OLUR', 'ABİ GOLÜ BANA ARMAĞAN ET', 'KALECİ ABİ, ELDİVENİ VER', 'ABİ KARDEŞİME DE FORMA',
  'ABİ TOPU BİZE AT, KAÇALIM', 'FORMANI VER AMA ÜŞÜTME',
  "MAÇ TV'DE İZLENİR,\nBİZİM BURDA NE İŞİMİZ VAR", 'KUMANDA EVDE KALDI,\nMECBUR GELDİK', 'EVDE KANEPE VARDI,\nBURADA AYAKTAYIZ',
  'KONSER SANDIK, MAÇ ÇIKTI', 'EVDEKİLER BENİ MARKETTE SANIYOR', 'REKLAM ARASI YOK MU BURADA', 'ÖNDEKİ ABİ OTURUR MUSUN',
  'SPİKERİ DUYAMIYORUZ,\nNE DİYOR', 'BİRİ BANA OFSAYTI ANLATSIN', 'TEKRARINI KİM GÖSTERECEK',
  // "Gibi" dizisinin bilinen replikleri
  "SEN IBAN'A AYBEN Mİ DİYORSUN?", 'ÇAY VAR. İÇİN?', 'SAAT DAHA SABAH 8,\nBÜYÜCÜLER AÇILMAMIŞTIR', 'BİR SAYGI, İKİ SAYGI, ÜÇ SAYGI',
  'PRENSİPLİ BİR İNSAN\nOLDUĞUM İÇİN ÖZÜR DİLERİM', 'DEVEDEN BÜYÜK FİL VAR', 'SENİN EĞİTİM DURUMUN\nNE CİMCİME?', 'BENİ BU 10 LİRADAN KURTAR',
  'HİLTİ SESİNİN BİR TAZMİNATI\nOLMASI LAZIM', 'BU NE SEMBOLİZM YA?', 'BİR ŞEYİN TAM TERSİNİ SÖYLE,\nAL SANA FARKLI BAKIŞ AÇISI',
  'BEN YANLIŞ GELDİĞİMİ ANLADIM DA\nSİZ ÇOK YANLIŞ GÖZÜKÜYORSUNUZ',
];

/** Hiç eksik olmayan pankart: her atışta başka yerlerde, hep büyük bezlerde açılır */
export const STAR = 'SEN Mİ VURACAKSIN ABİ';

/** Saha kenarındaki ve kat kuşaklarındaki ışıklı panolar. Oyuna özgüdür, sponsor adı yoktur. */
export const LED = [
  'SAVUR · DOKSANA AS', 'BARAJ 9,15 METRE', 'SERT VUR, AF YOK', 'FALSOYU VER, GOLÜ AL',
  'KÖŞE BOŞ, AT GİTSİN', 'BARAJIN ÜSTÜ AÇIK', 'BİR ADIM, BİR ŞUT', 'KALECİYE ACELE POSTA',
  'HEDEFİ VUR, KATLA', 'DOKSAN SENİ BEKLER', 'DİREK DİBİ SERBEST', 'TOPU ÖP, YERİNE KOY',
  'NEFES AL VE VUR', 'FİLELER HAZIR', 'ÜST ÜSTE AT, COŞ', 'KISA PAS YOK, ŞUT VAR',
];
export const RING = [
  'FRİKİK GECESİ', 'HERKES AYAĞA', 'HAYDİ BASTIR', 'ELLER HAVAYA', 'SES VER TRİBÜN', 'BU GECE BİZİM',
  'GOL GOL GOL', 'ZIPLA ZIPLA', 'ATKILAR HAVAYA', 'DAVUL SUSMASIN', 'HEP BERABER', 'BİR DAHA BİR DAHA',
];

/** Listeyi karışık sırayla dağıtır; hepsi çıkmadan hiçbiri yinelenmez, az önce çıkanlar da hemen geri gelmez. */
export class Shuffle {
  private left: string[] = [];
  private seen: string[] = [];
  constructor(private readonly all: readonly string[], private readonly rnd: () => number = Math.random) {}

  /** n söz; aralarında yinelenen olmaz */
  take(n: number): string[] {
    if (this.left.length < n) {
      const old = [...this.left, ...this.seen];
      const fresh = this.mix(this.all.filter((x) => !old.includes(x)));
      this.left.push(...fresh, ...this.mix(this.seen));
    }
    return (this.seen = this.left.splice(0, n));
  }

  private mix(list: string[]): string[] {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.rnd() * (i + 1));
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
  }
}
