"""Spiker kadrosunun sözlerini seslendirir ve public/assets/spiker.bin olarak paketler.

Kurulum: pip install faster-whisper librosa soundfile; rubberband süzgeçli ffmpeg gerekir.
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
MODEL = os.environ.get('SPIKER_MODEL', 'eleven_v4_turbo')
SR = 44100
# Bir istekte okutulan söz; talimat her istekte bir kez ücretlenir
BATCH = 8
# Bundan kötü anlaşılan söz yeniden okutulur
CLEAR = 0.8
TRIES = 3

# voice: hazır ElevenLabs sesi; tools/sesler.json varsa tasarlanan ses onun yerine geçer.
# lift: hazır sesi çizgi filme çeviren inceltme; tasarlanan ses zaten ince olduğu için ona uygulanmaz.
CAST = {
    'S': dict(ad='Spiker', voice='SOYHLrjzK2X1ezoPC6cr', lift=1.0, pace=1.06, tag='native Turkish accent, excited sports commentator', reply='native Turkish accent, dry deadpan commentator',
              tarif='An over-excited middle-aged male Turkish football commentator, native Istanbul Turkish. Warm, powerful, slightly hoarse stadium broadcast voice, fast, energetic, theatrical, booming goal calls, ironic deadpan humor. Clear studio recording.'),
    'B': dict(ad='Hamdi', voice='IKne3meq5aSn9XLyUdCD', lift=1.28, pace=1.0, tag='strong southeastern Turkish accent, panicked shouting', reply='strong southeastern Turkish accent, panicked shouting',
              tarif='A high-pitched, nasal, raspy and extremely expressive male cartoon cockroach voice. Speaks Turkish with a humorous Southeastern Anatolian accent. Fast-paced, panicked, exaggerated shouting, unexpected voice cracks, squeaky laughter and absurd comedic reactions. Clear studio recording.'),
    'D': dict(ad='Diva', voice='pFZP5JQG7iQjIQuC4Bku', lift=1.14, pace=1.05, tag='native Turkish accent, spoiled dramatic diva', reply='native Turkish accent, spoiled dramatic diva',
              tarif='A flamboyant, theatrical cartoon diva cockroach. Shrill, sassy adult female voice speaking native Turkish, drawn-out vowels, dramatic gasps, haughty laughter, spoiled pop star attitude, very expressive and comedic. Clear studio recording.'),
}
for who, v in (json.loads(CHOSEN.read_text()) if CHOSEN.exists() else {}).items():
    CAST[who].update(voice=v, lift=1.0)


def talks():
    for ts in LINES.values():
        for t in ts:
            yield [t] if isinstance(t, str) else t


def name(key):
    return hashlib.sha1(f"{key}|{CAST[key[0]]['voice']}".encode()).hexdigest()[:12]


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
    chosen = json.loads(CHOSEN.read_text()) if CHOSEN.exists() else {}
    CHOSEN.write_text(json.dumps(chosen | {who: made['voice_id']}, indent=2) + '\n')


def read(who, tag, keys, seed):
    """Sözleri tek istekte okutur, aralarındaki en sessiz yerden keser."""
    text, spans = f'[{tag}] ', []
    for k in keys:
        spans.append((len(text), len(text) + len(k) - 3))
        text += k[3:] + '\n\n'
    got = ask(f"text-to-speech/{CAST[who]['voice']}/with-timestamps?output_format=mp3_44100_128", dict(text=text.strip(), model_id=MODEL, language_code='tr', seed=seed, voice_settings=dict(stability=0.35, similarity_boost=0.7)))
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', '-', '-ar', str(SR), '-ac', '1', '-f', 'f32le', '-'], input=base64.b64decode(got['audio_base64']), check=True, capture_output=True).stdout
    wav, at = np.frombuffer(raw, np.float32), got['alignment']
    if ''.join(at['characters']) != text.strip():
        sys.exit('Zaman damgaları metinle örtüşmüyor')
    hop = SR // 100
    rms = np.sqrt(np.convolve(wav ** 2, np.ones(hop * 3) / (hop * 3), 'same'))[::hop]
    begin, end = at['character_start_times_seconds'], at['character_end_times_seconds']
    cuts = [int(max(0, begin[spans[0][0]] - 0.15) * SR)]
    for (_, b), (a, _) in zip(spans, spans[1:]):
        lo, hi = int((end[b - 1] - 0.05) * 100), int((begin[a] + 0.05) * 100) + 1
        cuts.append((lo + int(np.argmin(rms[lo:hi]))) * hop)
    return [wav[a:b] for a, b in zip(cuts, [*cuts[1:], len(wav)])]


def uret(out):
    import librosa, soundfile as sf
    from faster_whisper import WhisperModel
    keys = list(dict.fromkeys(u for t in talks() for u in t))
    first = {t[0] for t in talks()}
    load = lambda k: json.loads(p.read_text()) if (p := out / f'{name(k)}.json').exists() else None
    ear = WhisperModel('large-v3-turbo', device='cpu', compute_type='int8', cpu_threads=os.cpu_count())
    for turn in range(TRIES):
        groups = {}
        for k in keys:
            had = load(k)
            if had is None or (had['match'] < CLEAR and had['tries'] <= turn):
                groups.setdefault((k[0], CAST[k[0]]['tag' if k in first else 'reply']), []).append(k)
        jobs = [(who, tag, ks[i:i + BATCH], 11 + turn) for (who, tag), ks in groups.items() for i in range(0, len(ks), BATCH)]
        with ThreadPoolExecutor(2) as pool:
            for (who, _, ks, _), wavs in zip(jobs, pool.map(lambda j: read(*j), jobs)):
                for k, wav in zip(ks, wavs):
                    wav = librosa.effects.trim(wav, top_db=36)[0]
                    segs, _ = ear.transcribe(librosa.resample(wav, orig_sr=SR, target_sr=16000), language='tr', beam_size=1)
                    heard = ' '.join(s.text for s in segs).strip()
                    match = difflib.SequenceMatcher(None, plain(k[3:]), plain(heard)).ratio()
                    had = load(k)
                    if had is None or match > had['match']:
                        sf.write(out / f'{name(k)}.wav', wav, SR)
                        had = dict(key=k, match=match, sec=len(wav) / SR, heard=heard)
                    (out / f'{name(k)}.json').write_text(json.dumps(had | {'tries': turn + 1}, ensure_ascii=False))
                    print(f"{match:.2f} {len(wav) / SR:.1f} sn {k} | {heard}", flush=True)


def paketle(out):
    keys = list(dict.fromkeys(u for t in talks() for u in t))

    def pack(k):
        c = CAST[k[0]]
        lift = f"rubberband=pitch={c['lift']}:formant=shifted," if c['lift'] != 1 else ''
        # Mikrofon tınısı: dipteki uğultu kesilir, sözler tribünün üstüne çıkar, konuşma biraz hızlanır
        fx = f"{lift}atempo={c['pace']},highpass=f=110,equalizer=f=3000:t=q:w=1:g=3,acompressor=threshold=-20dB:ratio=4:attack=4:release=90"
        run = lambda args, data=None: subprocess.run(['ffmpeg', '-v', 'error', *args, '-'], input=data, check=True, capture_output=True).stdout
        pcm = np.frombuffer(run(['-i', str(out / f'{name(k)}.wav'), '-af', fx, '-ar', '24000', '-ac', '1', '-f', 'f32le']), np.float32)
        # Bütün sözler aynı düzeyde: duraklar sayılmadan ölçülür, sivri uçlar bastırılır
        loud = np.abs(pcm) > 0.05 * np.abs(pcm).max()
        pcm = np.tanh(pcm * 0.2 / np.sqrt((pcm[loud] ** 2).mean())) * 0.95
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
