"""Logoyu yazıtipinin çizgilerinden üretir: public/icon.svg, src/logo.svg ve telefon simgeleri.

Kurulum: pip install fonttools brotli; simgeler için node + playwright.
  python tools/build_logo.py
"""
import math, subprocess, tempfile
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
FONT = instantiateVariableFont(TTFont(ROOT / 'src/fonts/sofia-sans-extra-condensed-latin-wght-normal.woff2'), {'wght': 950})
GLYPHS, CMAP = FONT.getGlyphSet(), FONT.getBestCmap()
CAP = FONT['OS/2'].sCapHeight
INK, VOLT = '#ffffff', '#d8ff3e'


TALL = 1.22


def digits(text, x, base, size, track=0.0):
    """Yazının çizgileri ve bittiği x; size: rakam yüksekliği (TALL kadar uzatılmış)"""
    k, out = size / CAP, []
    for c in text:
        g, pen = GLYPHS[CMAP[ord(c)]], SVGPathPen(GLYPHS, ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.'))
        g.draw(TransformPen(pen, (k / TALL, 0, 0, -k, x, base)))
        out.append(pen.getCommands())
        x += g.width * k / TALL + track * size
    return ''.join(out), x


def ball(cx, cy, r):
    """Noktanın yerine geçen top"""
    P = lambda a, d: f'{cx + math.sin(a) * d * r:.1f} {cy - math.cos(a) * d * r:.1f}'
    step = 2 * math.pi / 5
    core = 'M' + 'L'.join(P(i * step, 0.4) for i in range(5)) + 'z'
    seams = ''.join(f'M{P(i * step, 0.4)}L{P(i * step, 0.72)}' for i in range(5))
    rim = ''.join('M' + 'L'.join([P(i * step - 0.3, 1.0), P(i * step - 0.24, 0.76), P(i * step + 0.24, 0.76), P(i * step + 0.3, 1.0)]) + 'z' for i in range(5))
    return (f'<clipPath id="t"><circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}"/></clipPath><circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="{VOLT}"/>'
            f'<g clip-path="url(#t)" fill="#0a1020"><path d="{core}{rim}"/><path d="{seams}" stroke="#0a1020" stroke-width="{r * 0.13:.1f}"/></g>')


def mark(x, base, size):
    """9 (top) 15: bütün logo ve genişliği"""
    a, x1 = digits('9', x, base, size, -0.012)
    r = size * 0.135
    b, x2 = digits('15', x1 + 2 * r + size * 0.012, base, size, -0.02)
    return f'<path fill="{INK}" d="{a}{b}"/>' + ball(x1 + r, base - r, r), x2 - x


def icon(pad):
    """pad: kenar boşluğu; Android'in yuvarlak kırptığı simgede artar"""
    _, w = mark(0, 0, 100)
    size = (512 - 2 * pad) / w * 100
    base = 256 + size / 2 - 6
    body, _ = mark(pad, base, size)
    # Topun soldan kıvrılarak gelen izi; topa doğru kalınlaşır
    _, x1 = digits('9', pad, base, size, -0.012)
    r = size * 0.135
    cx, cy = x1 + r, base - r
    trail = f'M-10 {base + 26:.0f}Q{cx * 0.55:.0f} {base + 62:.0f} {cx + r * 0.72:.0f} {cy + r * 0.66:.0f}L{cx - r * 0.95:.0f} {cy:.0f}Q{cx * 0.5:.0f} {base + 44:.0f} -10 {base + 26:.0f}z'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><radialGradient id="z" cx=".5" cy=".12" r="1"><stop offset="0" stop-color="#2450c8"/><stop offset=".55" stop-color="#0f2262"/><stop offset="1" stop-color="#070d22"/></radialGradient></defs>'
            f'<rect width="512" height="512" fill="url(#z)"/><path d="M0 {base + 84:.0f}Q256 {base + 52:.0f} 512 {base + 84:.0f}V512H0z" fill="#157a40"/><path d="M0 {base + 84:.0f}Q256 {base + 52:.0f} 512 {base + 84:.0f}" fill="none" stroke="#fff" stroke-width="7"/><path d="{trail}" fill="{VOLT}"/>{body}</svg>')


def png(svg, size, to):
    with tempfile.NamedTemporaryFile('w', suffix='.cjs', delete=False) as f:
        html = f'<body style="margin:0">{svg.replace("<svg ", f"<svg width={size} height={size} style=display:block ", 1)}'
        f.write(f"const {{chromium}}=require('playwright');(async()=>{{const b=await chromium.launch();const p=await b.newPage({{viewport:{{width:{size},height:{size}}}}});await p.setContent({html!r});await p.screenshot({{path:{str(to)!r}}});await b.close()}})()")
    subprocess.run(['node', f.name], check=True)


if __name__ == '__main__':
    body, w = mark(0, 100, 100)
    (ROOT / 'src/logo.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -1 {w:.1f} 102">{body}</svg>\n')
    square = icon(24)
    (ROOT / 'public/icon.svg').write_text(square + '\n')
    # iPhone simgesi saydam olamaz ve svg kabul etmez
    png(square, 180, ROOT / 'public/apple-touch-icon.png')
    png(square, 192, ROOT / 'public/icon-192.png')
    png(square, 512, ROOT / 'public/icon-512.png')
    png(icon(84), 512, ROOT / 'public/icon-maskable.png')
