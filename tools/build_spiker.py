"""Spikerin sözlerini seslendirir ve public/assets/spiker.bin olarak paketler.

Kurulum: pip install supertonic faster-whisper librosa soundfile pyworld "setuptools<80"; ffmpeg gerekir.
Ses modeli: Supertone/supertonic-3 (OpenRAIL-M), modelin kendi hazır sesi M1.
  python tools/build_spiker.py uret KLASOR [parça/toplam]   her söz birkaç kez söylenir, doğru okunanların en coşkulusu kalır
  python tools/build_spiker.py nida KLASOR                  uzun "gol" haykırışları
  python tools/build_spiker.py coz KLASOR [parça/toplam]    okunuşu çıldırtır: hâlâ anlaşılan en uçuk hâl kalır
  python tools/build_spiker.py paketle KLASOR
Paket: u32 başlık uzunluğu, JSON {söz: [başlangıç, uzunluk, saniye]}, ardından MP3'ler.
"""
import difflib, hashlib, json, re, struct, subprocess, sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
LINES = json.loads((ROOT / 'src/core/lines.json').read_text())
SR = 44100
TAKES = 6
# Paketlerken ses bu kadar incelip hızlanır
LIFT = 1.06
# Çılgınlık ayarları, uçuktan durguna: incelme (yarım ton), tonun gezme katsayısı, cümle sonunun uzaması, hız
MOODS = [(9.5, 1.85, 2.8, 1.16), (7.5, 1.6, 2.3, 1.12), (5.5, 1.35, 1.7, 1.08), (3, 1.15, 1.3, 1.04)]

# Elle seçilen okunuşlar: söz, (tohum, hız)
PICKED = {"Bunu Ezel'in kör annesi Meliha bile atardı be oğlum!": (2, 1.0)}
# Kahkaha ağırdan alınır
LAUGH = (14, 2, 2.2, 0.72)


def name(text):
    return hashlib.sha1(text.encode()).hexdigest()[:12]


def lower(s):
    return s.replace('I', 'ı').replace('İ', 'i').lower()


def plain(s):
    s = lower(s).replace('90', 'doksan').replace("'", '').replace('â', 'a').replace('î', 'i')
    return re.sub(r'\s+', ' ', re.sub(r'[^a-zçğıöşü ]', ' ', s)).strip()


def uret(out, part):
    import librosa, soundfile as sf
    from faster_whisper import WhisperModel
    from supertonic import TTS
    k, n = map(int, part.split('/'))
    todo = [(c, t) for c, ts in LINES.items() if c != 'nida' for t in ts][k::n]
    voice = TTS(auto_download=True, intra_op_num_threads=1)
    style, ear = voice.get_voice_style(voice_name='M1'), WhisperModel('large-v3-turbo', device='cpu', compute_type='int8', cpu_threads=1)
    for cat, text in todo:
        log = out / f'{name(text)}.json'
        if log.exists():
            continue
        takes = []
        for seed, speed in [PICKED[text]] if text in PICKED else [(x, 1.15) for x in range(TAKES)]:
            np.random.seed(seed)
            wav = np.ravel(voice.synthesize(text, voice_style=style, lang='tr', speed=speed)[0]).astype(np.float32)
            wav = librosa.effects.trim(wav, top_db=38)[0]
            low = librosa.resample(wav, orig_sr=SR, target_sr=16000)
            f0, voiced, _ = librosa.pyin(low, fmin=65, fmax=400, sr=16000, frame_length=1024)
            f0 = f0[voiced]
            # Fısıltı gibi çıkan okuyuş elenir
            if voiced.mean() < 0.25:
                continue
            # Coşku: tiz ve tonu çok gezen okuyuş
            takes.append((12 * np.log2(np.percentile(f0, 90) / 80) + 6 * np.log2(np.percentile(f0, 90) / np.percentile(f0, 10)), seed, wav, low))
        if not takes:
            sys.exit(f'Sesli okunamadı: {text}')
        best = None
        for zest, seed, wav, low in sorted(takes, key=lambda x: -x[0]):
            segs, _ = ear.transcribe(low, language='tr', beam_size=1)
            heard = ' '.join(s.text for s in segs).strip()
            match = difflib.SequenceMatcher(None, plain(text).replace(' ', ''), plain(heard).replace(' ', '')).ratio()
            if best is None or match > best['match']:
                best = dict(cat=cat, text=text, match=match, zest=zest, seed=seed, sec=len(wav) / SR, heard=heard)
                sf.write(out / f'{name(text)}.wav', wav, SR)
            if match >= 0.97:
                break
        log.write_text(json.dumps(best, ensure_ascii=False))
        print(f"{best['match']:.2f} coşku {best['zest']:.0f} {best['sec']:.1f} sn {cat}: {text} | {best['heard']}", flush=True)


def analiz(wav):
    import pyworld as pw
    wav = wav.astype(np.float64)
    f, t = pw.harvest(wav, SR, f0_floor=65, f0_ceil=420)
    f = pw.stonemask(wav, f, t, SR)
    return f, pw.cheaptrick(wav, f, t, SR), pw.d4c(wav, f, t, SR)


def bagir(env):
    """Bağırırken tizler güçlenir."""
    return env * 10 ** (np.interp(np.fft.rfftfreq((env.shape[1] - 1) * 2, 1 / SR), [500, 1500, 5000], [0, 7, 7]) / 10)


def cilgin(parts, mood, seed):
    """Tonu gezdirir, her cümleciğin son ünlüsünü uzatıp yukarı kaçırır. Kare aralığı 5 ms."""
    import pyworld as pw
    lift, wide, drag, speed = mood
    rng = np.random.default_rng(seed)
    f, env, air = parts
    n, voiced, idx = len(f), f > 0, np.arange(len(f))
    power = np.sqrt(env.sum(1))
    power /= power.max()
    # Cümlecikler 90 ms'den uzun sessizlikle ayrılır
    phrases, start, last = [], None, 0
    for i in [*np.flatnonzero(power >= 0.05), n + 99]:
        if start is None:
            start = i
        elif i - last > 18:
            if last - start > 40:
                phrases.append((start, last + 1))
            start = i
        last = i
    tone = np.interp(idx, idx[voiced], 12 * np.log2(f[voiced]))
    tone = np.convolve(np.pad(tone, 4, 'edge'), np.ones(9) / 9, 'valid')
    mid = np.median(tone[voiced])
    tone = mid + wide * (tone - mid) + lift
    rate, shake = np.full(n, 1 / speed), np.zeros(n)
    for a, b in phrases:
        s = a + int((b - a) * 0.62)
        loud = np.where(voiced[s:b], power[s:b], 0)
        if not loud.max():
            continue
        k = lo = hi = s + int(loud.argmax())
        while lo > s and voiced[lo - 1] and power[lo - 1] > 0.6 * power[k]:
            lo -= 1
        while hi < b - 1 and voiced[hi + 1] and power[hi + 1] > 0.6 * power[k]:
            hi += 1
        rate[lo:hi + 1] *= drag
        shake[lo:hi + 1] = 1
        # Çoğu kez tırmanır, arada bir çöker
        x = np.clip((idx - lo) / max(1, hi - lo), 0, 1)
        tone += np.where((idx >= lo) & (idx < b), rng.choice([3.5, 5, -2]) * np.sin(np.pi * np.minimum(x, 0.8) / 1.6), 0)
        head = min(30, b - a)
        tone[a:a + head] += np.linspace(3, 0, head)
    at = np.clip(np.interp(np.arange(0, rate.sum()), np.concatenate([[0], np.cumsum(rate)]), np.arange(n + 1)), 0, n - 1)
    i = np.round(at).astype(int)
    hz = 2 ** (np.interp(at, idx, tone) / 12)
    hz *= 1 + 0.035 * np.sin(2 * np.pi * 6 * np.arange(len(i)) * 0.005) * np.convolve(shake[i], np.ones(12) / 12, 'same')
    hz = np.where(voiced[i], np.clip(hz, 85, 450), 0)
    y = pw.synthesize(hz, bagir(env)[i].copy(order='C'), air[i].copy(order='C'), SR)
    return (y / np.abs(y).max() * 0.9).astype(np.float32), hz[hz > 0]


def coz(out, part):
    import librosa, soundfile as sf
    from faster_whisper import WhisperModel
    k, n = map(int, part.split('/'))
    ear = WhisperModel('large-v3-turbo', device='cpu', compute_type='int8', cpu_threads=1)
    for cat, text in [(c, t) for c, ts in LINES.items() if c != 'nida' for t in ts][k::n]:
        log = out / f'c_{name(text)}.json'
        if log.exists():
            continue
        wav, _ = librosa.load(out / f'{name(text)}.wav', sr=SR)
        parts, best = analiz(wav), None
        # Düz okunuş ne kadar anlaşılıyorsa çılgını da o kadar anlaşılmalı
        aim = min(0.97, json.loads((out / f'{name(text)}.json').read_text())['match'] - 0.01)
        if 'Keban' in text or 'Meliha' in text:
            aim = 0.98
        for level, mood in enumerate([LAUGH] if cat == 'kahkaha' else MOODS):
            y, hz = cilgin(parts, mood, int(name(text)[:6], 16))
            # Tribün uğultusunun altında dinlenir
            low = librosa.resample(y, orig_sr=SR, target_sr=16000)
            hum = np.convolve(np.random.default_rng(0).normal(size=len(low)), np.ones(12) / 12, 'same')
            low = (low + hum * 0.35 * np.sqrt((low ** 2).mean() / (hum ** 2).mean())).astype(np.float32)
            segs, _ = ear.transcribe(low, language='tr', beam_size=1)
            heard = ' '.join(s.text for s in segs).strip()
            match = difflib.SequenceMatcher(None, plain(text).replace(' ', ''), plain(heard).replace(' ', '')).ratio()
            if best is None or match > best['match']:
                best = dict(cat=cat, text=text, level=level, match=match, sec=len(y) / SR, hz=float(np.median(hz)), heard=heard)
                sf.write(out / f'c_{name(text)}.wav', y, SR)
            if match >= aim:
                break
        log.write_text(json.dumps(best, ensure_ascii=False))
        print(f"{best['match']:.2f} ayar {best['level']} {best['hz']:.0f} Hz {best['sec']:.1f} sn {cat}: {text} | {best['heard']}", flush=True)


O_HZ, O_DB = [250, 450, 1000, 1700, 2600, 5000], [0, 7, 7, -6, -5, -7]
L_END = 1.5
# Her haykırış: hece süresi (sn) ve tonun çıktığı tepe (Hz)
SHOUTS = {
    'Gooooool!': [(1.95, 330)],
    'Gol! Gol! Gol!': [(0.5, 235), (0.5, 265), (0.85, 310)],
    'Goooool! Gol!': [(1.45, 315), (0.55, 330)],
    'Gol! Gooooool!': [(0.5, 250), (1.65, 335)],
}


def nida(out):
    """Model uzun haykıramaz: söylediği "gol"ün ünlüsü uzatılır, tonu spiker gibi tırmandırılır."""
    import librosa, pyworld as pw, soundfile as sf
    from supertonic import TTS
    voice = TTS(auto_download=True, intra_op_num_threads=1)
    np.random.seed(3)
    wav = np.ravel(voice.synthesize('Goooooooool!', voice_style=voice.get_voice_style(voice_name='M1'), lang='tr', speed=0.7)[0])
    wav = librosa.effects.trim(wav, top_db=35)[0].astype(np.float64)
    f, env, air = analiz(wav)
    n = len(f)
    # Tiz haykırışta ünlü "o" kalsın diye onun bölgesi güçlenir, üstü kısılır
    env = env * 10 ** (np.interp(np.fft.rfftfreq((env.shape[1] - 1) * 2, 1 / SR), O_HZ, O_DB) / 10)
    for text in LINES['nida']:
        parts = []
        for sec, peak in SHOUTS[text]:
            m = int(sec / 0.005)
            head, tail = min(int(0.3 * n), m // 4), min(int(0.42 * n), m // 2)
            # Baş ve son olduğu gibi kalır, ortadaki ünlü ileri geri gezilerek uzar
            mid = m - head - tail
            a, b = int(0.3 * n), int(0.6 * n)
            walk = a + (b - a) * (0.5 - 0.5 * np.cos(np.pi * np.arange(mid) * 0.005 / 0.35 if sec > 0.9 else np.linspace(0, np.pi, mid)))
            at = np.concatenate([np.linspace(0, a, head, endpoint=False), walk, np.linspace(max(walk[-1], n - 2 * tail), n - 1, tail)])
            i = np.clip(np.round(at).astype(int), 0, n - 1)
            x = np.linspace(0, 1, m)
            tone = np.interp(x, [0, 0.18, 0.8, 1], [0.68 * peak, 0.95 * peak, peak, 0.72 * peak])
            tone *= 1 + 0.04 * np.sin(2 * np.pi * 6.3 * np.arange(m) * 0.005) * np.clip(x * 3, 0, 1)
            # Uzun haykırışta ses iki yerde çatlar
            for crack in (0.46, 0.78) if sec > 0.9 else ():
                tone *= np.where(np.abs(x - crack) < 0.035 / sec, 1.25, 1)
            tone = np.where(f[i] > 0, tone, 0)
            y = pw.synthesize(tone, env[i].copy(order='C'), air[i].copy(order='C'), SR)
            # "g" patlar, "l" yutulmaz
            y *= np.interp(np.arange(len(y)) / SR, [0, 0.07, 0.13, sec - 0.2, sec - 0.12], [2.2, 2.2, 1, 1, L_END])
            y[-SR // 50:] *= np.linspace(1, 0, SR // 50)
            parts += [y / np.abs(y).max() * 0.8, np.zeros(int(0.05 * SR))]
        y = np.concatenate(parts[:-1]).astype(np.float32)
        sf.write(out / f'c_{name(text)}.wav', y, SR)
        (out / f'c_{name(text)}.json').write_text(json.dumps(dict(cat='nida', text=text, match=1, sec=len(y) / SR), ensure_ascii=False))


def paketle(out):
    head, body = {}, b''
    # Mikrofon tınısı: dipteki uğultu kesilir, sözler tribünün üstüne çıkar
    fx = f'asetrate={SR * LIFT:.0f},aresample={SR},highpass=f=110,equalizer=f=3000:t=q:w=1:g=3,acompressor=threshold=-20dB:ratio=4:attack=4:release=90'
    for text in (t for ts in LINES.values() for t in ts):
        run = lambda args, data=None: subprocess.run(['ffmpeg', '-v', 'error', *args, '-'], input=data, check=True, capture_output=True).stdout
        pcm = np.frombuffer(run(['-i', str(out / f'c_{name(text)}.wav'), '-af', fx, '-ar', '24000', '-ac', '1', '-f', 'f32le']), np.float32)
        # Bütün sözler aynı düzeyde: duraklar sayılmadan ölçülür, sivri uçlar bastırılır
        loud = np.abs(pcm) > 0.05 * np.abs(pcm).max()
        pcm = np.tanh(pcm * 0.2 / np.sqrt((pcm[loud] ** 2).mean())) * 0.95
        mp3 = run(['-f', 'f32le', '-ar', '24000', '-ac', '1', '-i', '-', '-b:a', '48k', '-map_metadata', '-1', '-f', 'mp3'], pcm.astype(np.float32).tobytes())
        sec = json.loads((out / f'c_{name(text)}.json').read_text())['sec'] / LIFT
        head[text] = [len(body), len(mp3), round(sec, 2)]
        body += mp3
    h = json.dumps(head, ensure_ascii=False, separators=(',', ':')).encode()
    to = ROOT / 'public/assets/spiker.bin'
    to.write_bytes(struct.pack('<I', len(h)) + h + body)
    print(len(head), 'söz,', to.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    job, folder = sys.argv[1], Path(sys.argv[2])
    folder.mkdir(parents=True, exist_ok=True)
    if job in ('uret', 'coz'):
        {'uret': uret, 'coz': coz}[job](folder, sys.argv[3] if len(sys.argv) > 3 else '0/1')
    else:
        {'nida': nida, 'paketle': paketle}[job](folder)
