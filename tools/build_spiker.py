"""Spiker kadrosunun sözlerini seslendirir ve public/assets/spiker.bin olarak paketler.

Kurulum: pip install faster-whisper librosa soundfile, ffmpeg.
Sesler ElevenLabs'ten gelir. Anahtar ELEVENLABS_API_KEY değişkeninden okunur, dosyaya yazılmaz.
  python tools/build_spiker.py tasarla KLASOR   kadronun seslerini tarifinden tasarlar (ücretli paket ister), örnekleri KLASOR'e koyar
  python tools/build_spiker.py sec B 1 KLASOR   beğenilen örneği kaydeder, kimliğini tools/sesler.json dosyasına yazar
  python tools/build_spiker.py uret KLASOR      eksik sözleri okutur, keser, yazıya dökerek denetler; yanlış okunanı yeniden okutur
  python tools/build_spiker.py paketle KLASOR
Paket: u32 başlık uzunluğu, JSON {söz: [başlangıç, uzunluk, saniye]}, ardından MP3'ler.
"""
import base64, difflib, hashlib, json, os, re, struct, subprocess, sys, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
LINES = json.loads((ROOT / 'src/core/lines.json').read_text())
CHOSEN = ROOT / 'tools/sesler.json'
API = 'https://api.elevenlabs.io/v1/'
MODEL = os.environ.get('SPIKER_MODEL', 'eleven_v4')
SR = 44100
# Bir istekte okutulan söz; kısa söz yalnız okutulunca cansız çıkar
BATCH = 8
# Bundan kötü anlaşılan söz yeniden okutulur
CLEAR = 0.8
TRIES = 3
# Son 60 ms'si sözün gövdesinden bu kadar kısık değilse sonu kırpılmıştır, dB
TAIL = -10

# Kadronun ses tarifleri; tasarlanıp seçilen seslerin kimlikleri tools/sesler.json dosyasında
CAST = {
    'S': dict(ad='Spiker', pace=1.05, tarif='A wild Turkish football commentator in his forties, native Turkish. Raspy, cracking, worn-out voice from years of screaming, out of breath, jumping out of his seat, laughing while talking, goes completely mad on goals. Comedic. Real human performance, natural and spontaneous, close microphone, perfect audio quality.'),
    'B': dict(ad='Mırtaza', pace=1.0, tarif='A skinny, hysterical Turkish man in his thirties from Diyarbakır with a naturally high, nasal, raspy voice. Thick Southeastern Anatolian accent, native Turkish. A brilliant sitcom comedian: constantly panicking, shouting, voice cracking, wheezing squeaky laughter. Real human performance, close microphone, perfect audio quality.'),
    'D': dict(ad='Diva', pace=1.04, tarif='A spoiled young Turkish celebrity-gossip TV presenter, native Istanbul Turkish. Bright, nasal, sugary voice, exaggerated rich-girl drawl, eye-rolling sarcasm, squeals, fake crying and giggling. Comedy actress. Real human performance, natural and spontaneous, close microphone, perfect audio quality.'),
    'R': dict(ad='Dayı', pace=1.06, tarif="An old mustached Turkish coffeehouse uncle in his seventies, native Turkish with a soft Central Anatolian accent. Deep, gravelly smoker's voice, very slow, completely unbothered, dry deadpan humor, wheezy chuckle. Real human performance, close microphone, perfect audio quality."),
}
VOICE = json.loads(CHOSEN.read_text()) if CHOSEN.exists() else {}


def talks():
    for ts in LINES.values():
        for t in ts:
            yield [t] if isinstance(t, str) else t


def name(key):
    return hashlib.sha1(f"{key}|{VOICE.get(key[0])}".encode()).hexdigest()[:12]


def spoken(key):
    """Konuşanın harfi ve oyunculuk notu atılmış söz"""
    return re.sub(r'\[.*?\] *', '', key[3:])


def lower(s):
    return s.replace('I', 'ı').replace('İ', 'i').lower()


def plain(s):
    s = lower(s).replace('â', 'a').replace('î', 'i')
    for digit, word in (('90', 'doksan'), ('1', 'bir'), ('2', 'iki'), ('6', 'altı')):
        s = s.replace(digit, word)
    # Uzatılan harfler tek sayılır, yazıya dökmenin boşlukları önemsenmez
    return re.sub(r'(.)\1+', r'\1', re.sub(r'[^a-zçğıöşü]', '', s))


def ask(path, body):
    req = urllib.request.Request(API + path, json.dumps(body).encode(), {'Content-Type': 'application/json', 'xi-api-key': os.environ.get('ELEVENLABS_API_KEY', '')})
    try:
        return json.load(urllib.request.urlopen(req, timeout=180))
    except urllib.error.HTTPError as e:
        sys.exit(f'ElevenLabs {e.code}: {e.read()[:300].decode()}')


def tasarla(out):
    for who, c in CAST.items():
        mine = [u[3:] for t in talks() for u in t if u[0] == who]
        text = ' '.join(mine)[:400].rsplit('!', 1)[0] + '!'
        got = ask('text-to-voice/design?output_format=mp3_44100_128', dict(voice_description=c['tarif'], text=text, model_id='eleven_ttv_v4', guidance_scale=4))['previews']
        for i, p in enumerate(got):
            (out / f'ornek-{who}{i}.mp3').write_bytes(base64.b64decode(p['audio_base_64']))
        (out / f'ornek-{who}.json').write_text(json.dumps([p['generated_voice_id'] for p in got]))
        print(c['ad'], len(got), 'örnek')


def sec(who, i, out):
    c = CAST[who]
    made = ask('text-to-voice', dict(voice_name=f"9.15 {c['ad']}", voice_description=c['tarif'], generated_voice_id=json.loads((out / f'ornek-{who}.json').read_text())[int(i)]))
    CHOSEN.write_text(json.dumps(VOICE | {who: made['voice_id']}, indent=2) + '\n')


def read(out, who, keys, seed):
    """Sözleri tek istekte okutur, aralarındaki en sessiz yerden keser. Gelen ses saklanır: iş yarıda kalırsa kredi boşa gitmez."""
    text, spans = '', []
    for k in keys:
        spans.append((len(text), len(text) + len(k) - len(spoken(k)) - 3, len(text) + len(k) - 3))
        text += k[3:] + '\n\n'
    kept = out / f"ham-{hashlib.sha1(f'{MODEL}|{VOICE[who]}|{seed}|{text}'.encode()).hexdigest()[:12]}.json"
    if not kept.exists():
        kept.write_text(json.dumps(ask(f"text-to-speech/{VOICE[who]}/with-timestamps?output_format=mp3_44100_128", dict(text=text.strip(), model_id=MODEL, language_code='tr', seed=seed, voice_settings=dict(stability=0.35, similarity_boost=0.7)))))
    got = json.loads(kept.read_text())
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', '-', '-ar', str(SR), '-ac', '1', '-f', 'f32le', '-'], input=base64.b64decode(got['audio_base64']), check=True, capture_output=True).stdout
    wav, at = np.frombuffer(raw, np.float32), got['alignment']
    if ''.join(at['characters']) != text.strip():
        sys.exit('Zaman damgaları metinle örtüşmüyor')
    hop = SR // 100
    rms = np.sqrt(np.convolve(wav ** 2, np.ones(hop * 3) / (hop * 3), 'same'))[::hop]
    begin, end = at['character_start_times_seconds'], at['character_end_times_seconds']
    cuts = [0]
    # Nottan doğan gülme ya da iç çekme, notun sahibi olan söze kalır
    for (_, _, b), (a, w, _) in zip(spans, spans[1:]):
        lo, hi = int((end[b - 1] - 0.05) * 100), int(min(begin[a] + 0.3, begin[w] + 0.05) * 100) + 1
        cuts.append((lo + int(np.argmin(rms[lo:hi]))) * hop)
    return [wav[a:b] for a, b in zip(cuts, [*cuts[1:], len(wav)])]


def tail(wav):
    """Sözün sonunun gövdesine göre düzeyi, dB"""
    db = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-6)
    return db(wav[-SR * 6 // 100:]) - db(wav[np.abs(wav) > 0.05 * np.abs(wav).max()])


def uret(out):
    import librosa, soundfile as sf
    from faster_whisper import WhisperModel
    keys = list(dict.fromkeys(u for t in talks() for u in t))
    load = lambda k: json.loads(p.read_text()) if (p := out / f'{name(k)}.json').exists() else None
    ear = WhisperModel('large-v3-turbo', device='cpu', compute_type='int8', cpu_threads=max(1, os.cpu_count() // 2), num_workers=2)

    def alike(k, heard):
        return difflib.SequenceMatcher(None, plain(spoken(k)), plain(heard)).ratio()

    def listen(ks, wavs):
        """Bir isteğin sözlerini aralarına sus koyup tek seferde yazıya döker"""
        gap, pcm, spans = np.zeros(12800, np.float32), [], []
        for w in wavs:
            at = sum(map(len, pcm)) / 16000
            pcm += [librosa.resample(w, orig_sr=SR, target_sr=16000), gap]
            spans.append((at - 0.4, at + len(pcm[-2]) / 16000 + 0.4))
        segs, _ = ear.transcribe(np.concatenate(pcm), language='tr', beam_size=1, word_timestamps=True)
        words = [w for s in segs for w in s.words]
        return [''.join(w.word for w in words if a <= (w.start + w.end) / 2 < b).strip() for a, b in spans]

    def keep(k, wav, heard, turn):
        # Toplu dinlemede tam çıkmayan söz tek başına yeniden dinlenir
        if alike(k, heard) < 0.97:
            segs, _ = ear.transcribe(librosa.resample(wav, orig_sr=SR, target_sr=16000), language='tr', beam_size=1)
            heard = ' '.join(s.text for s in segs).strip()
        match = alike(k, heard)
        # Sonu kırpılan söz anlaşılsa da yeniden okutulur
        if tail(wav) > TAIL:
            match *= 0.75
        had = load(k)
        if had is None or match > had['match']:
            sf.write(out / f'{name(k)}.wav', wav, SR)
            had = dict(key=k, match=match, sec=len(wav) / SR, heard=heard)
        (out / f'{name(k)}.json').write_text(json.dumps(had | {'tries': turn + 1}, ensure_ascii=False))
        print(f"{match:.2f} {len(wav) / SR:.1f} sn {k} | {heard}", flush=True)

    for turn in range(TRIES):
        groups = {}
        for k in keys:
            had = load(k)
            if had is None or (had['match'] < CLEAR and had['tries'] <= turn):
                groups.setdefault(k[0], []).append(k)
        jobs = [(who, ks[i:i + BATCH], 11 + turn) for who, ks in groups.items() for i in range(0, len(ks), BATCH)]
        with ThreadPoolExecutor(3) as pool, ThreadPoolExecutor(2) as ears:
            for (_, ks, _), wavs in zip(jobs, pool.map(lambda j: read(out, *j), jobs)):
                wavs = [librosa.effects.trim(w, top_db=36)[0] for w in wavs]
                list(ears.map(keep, ks, wavs, listen(ks, wavs), [turn] * len(ks)))


def paketle(out):
    keys = list(dict.fromkeys(u for t in talks() for u in t))

    def pack(k):
        c = CAST[k[0]]
        # Mikrofon tınısı: dipteki uğultu kesilir, sözler tribünün üstüne çıkar, konuşma biraz hızlanır
        fx = f"atempo={c['pace']},highpass=f=110,equalizer=f=3000:t=q:w=1:g=3,acompressor=threshold=-20dB:ratio=4:attack=4:release=90"
        run = lambda args, data=None: subprocess.run(['ffmpeg', '-v', 'error', *args, '-'], input=data, check=True, capture_output=True).stdout
        pcm = np.frombuffer(run(['-i', str(out / f'{name(k)}.wav'), '-af', fx, '-ar', '24000', '-ac', '1', '-f', 'f32le']), np.float32)
        # Bütün sözler aynı düzeyde: duraklar sayılmadan ölçülür, sivri uçlar bastırılır
        loud = np.abs(pcm) > 0.05 * np.abs(pcm).max()
        pcm = np.tanh(pcm * 0.2 / np.sqrt((pcm[loud] ** 2).mean())) * 0.95
        fade = 24000 * 4 // 100
        pcm[-fade:] *= np.linspace(1, 0, fade)
        return run(['-f', 'f32le', '-ar', '24000', '-ac', '1', '-i', '-', '-b:a', '48k', '-map_metadata', '-1', '-f', 'mp3'], pcm.astype(np.float32).tobytes()), len(pcm) / 24000

    head, body = {}, b''
    with ThreadPoolExecutor(os.cpu_count()) as pool:
        for k, (mp3, sec) in zip(keys, pool.map(pack, keys)):
            head[k] = [len(body), len(mp3), round(sec, 2)]
            body += mp3
    h = json.dumps(head, ensure_ascii=False, separators=(',', ':')).encode()
    to = ROOT / 'public/assets/spiker.bin'
    to.write_bytes(struct.pack('<I', len(h)) + h + body)
    print(len(head), 'söz,', to.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    job, *rest = sys.argv[1:]
    folder = Path(rest[-1])
    folder.mkdir(parents=True, exist_ok=True)
    {'tasarla': tasarla, 'sec': sec, 'uret': uret, 'paketle': paketle}[job](*rest[:-1], folder)
