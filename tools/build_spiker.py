"""Spikerin sözlerini seslendirir ve public/assets/spiker.bin olarak paketler.

Kurulum: pip install supertonic faster-whisper librosa soundfile pyworld "setuptools<80"; ffmpeg gerekir.
Ses modeli: Supertone/supertonic-3 (OpenRAIL-M), modelin kendi hazır sesi M1.
  python tools/build_spiker.py uret KLASOR [parça/toplam]   her söz birkaç kez söylenir, doğru okunanların en coşkulusu kalır
  python tools/build_spiker.py nida KLASOR                  uzun "gol" haykırışları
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
# Heyecan: ses iki yarım ton incelir, konuşma hızlanır
LIFT = 2 ** (2 / 12)
PACE = 1.08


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
        for seed in range(TAKES):
            np.random.seed(seed)
            wav = np.ravel(voice.synthesize(text, voice_style=style, lang='tr', speed=1.15)[0]).astype(np.float32)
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


# Her haykırış: hece süresi (sn) ve tonun çıktığı tepe (Hz)
SHOUTS = {
    'Gooooool!': [(1.55, 265)],
    'Gol! Gol! Gol!': [(0.4, 225), (0.4, 245), (0.62, 270)],
    'Goooool! Gol!': [(1.2, 260), (0.5, 240)],
    'Gol! Gooooool!': [(0.42, 225), (1.45, 275)],
}


def nida(out):
    """Model uzun haykıramaz: söylediği "gol"ün ünlüsü uzatılır, tonu spiker gibi tırmandırılır."""
    import librosa, pyworld as pw, soundfile as sf
    from supertonic import TTS
    voice = TTS(auto_download=True)
    np.random.seed(3)
    wav = np.ravel(voice.synthesize('Goooooooool!', voice_style=voice.get_voice_style(voice_name='M1'), lang='tr', speed=0.7)[0])
    wav = librosa.effects.trim(wav, top_db=35)[0].astype(np.float64)
    f, t = pw.dio(wav, SR, f0_floor=65, f0_ceil=450)
    f = pw.stonemask(wav, f, t, SR)
    env, air = pw.cheaptrick(wav, f, t, SR), pw.d4c(wav, f, t, SR)
    n = len(f)
    # Bağırırken tizler güçlenir
    env = env * 10 ** (np.interp(np.fft.rfftfreq((env.shape[1] - 1) * 2, 1 / SR), [500, 1500, 5000], [0, 7, 7]) / 10)
    for text in LINES['nida']:
        parts = []
        for sec, peak in SHOUTS[text]:
            m = int(sec / 0.005)
            head, tail = min(int(0.22 * n), m // 4), min(int(0.3 * n), m // 2)
            # Baş ve son olduğu gibi kalır, ortadaki ünlü ileri geri gezilerek uzar
            mid = m - head - tail
            a, b = int(0.3 * n), int(0.7 * n)
            walk = a + (b - a) * (0.5 - 0.5 * np.cos(np.pi * np.arange(mid) * 0.005 / 0.35 if sec > 0.9 else np.linspace(0, np.pi, mid)))
            at = np.concatenate([np.linspace(0, a, head, endpoint=False), walk, np.linspace(walk[-1], n - 1, tail)])
            i = np.clip(np.round(at).astype(int), 0, n - 1)
            x = np.linspace(0, 1, m)
            tone = np.interp(x, [0, 0.18, 0.8, 1], [0.68 * peak, 0.95 * peak, peak, 0.72 * peak])
            tone *= 1 + 0.022 * np.sin(2 * np.pi * 5.6 * np.arange(m) * 0.005) * np.clip(x * 3, 0, 1)
            tone = np.where(f[i] > 0, tone, 0)
            y = pw.synthesize(tone, env[i].copy(order='C'), air[i].copy(order='C'), SR)
            y[-SR // 50:] *= np.linspace(1, 0, SR // 50)
            parts += [y / np.abs(y).max() * 0.8, np.zeros(int(0.05 * SR))]
        y = np.concatenate(parts[:-1]).astype(np.float32)
        sf.write(out / f'{name(text)}.wav', y, SR)
        (out / f'{name(text)}.json').write_text(json.dumps(dict(cat='nida', text=text, match=1, sec=len(y) / SR), ensure_ascii=False))


def paketle(out):
    head, body = {}, b''
    # Mikrofon tınısı: dipteki uğultu kesilir, sözler tribünün üstüne çıkar, konuşma biraz hızlanır
    fx = f'asetrate={SR * LIFT:.0f},aresample={SR},atempo={PACE / LIFT:.4f},highpass=f=110,equalizer=f=3000:t=q:w=1:g=3,acompressor=threshold=-20dB:ratio=4:attack=4:release=90'
    for text in (t for ts in LINES.values() for t in ts):
        run = lambda args, data=None: subprocess.run(['ffmpeg', '-v', 'error', *args, '-'], input=data, check=True, capture_output=True).stdout
        pcm = np.frombuffer(run(['-i', str(out / f'{name(text)}.wav'), '-af', fx, '-ar', '24000', '-ac', '1', '-f', 'f32le']), np.float32)
        # Bütün sözler aynı düzeyde: duraklar sayılmadan ölçülür, sivri uçlar bastırılır
        loud = np.abs(pcm) > 0.05 * np.abs(pcm).max()
        pcm = np.tanh(pcm * 0.2 / np.sqrt((pcm[loud] ** 2).mean())) * 0.95
        mp3 = run(['-f', 'f32le', '-ar', '24000', '-ac', '1', '-i', '-', '-b:a', '48k', '-map_metadata', '-1', '-f', 'mp3'], pcm.astype(np.float32).tobytes())
        sec = json.loads((out / f'{name(text)}.json').read_text())['sec'] / PACE
        head[text] = [len(body), len(mp3), round(sec, 2)]
        body += mp3
    h = json.dumps(head, ensure_ascii=False, separators=(',', ':')).encode()
    to = ROOT / 'public/assets/spiker.bin'
    to.write_bytes(struct.pack('<I', len(h)) + h + body)
    print(len(head), 'söz,', to.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    job, folder = sys.argv[1], Path(sys.argv[2])
    folder.mkdir(parents=True, exist_ok=True)
    if job == 'uret':
        uret(folder, sys.argv[3] if len(sys.argv) > 3 else '0/1')
    else:
        {'nida': nida, 'paketle': paketle}[job](folder)
