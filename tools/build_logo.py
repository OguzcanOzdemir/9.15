"""Logoyu yazıtipinin çizgilerinden üretir: public/icon.svg, src/logo.svg (menü),
src/logo-acilis.svg (açılış, hareketli), telefon simgeleri ve Google Play'in tanıtım görseli.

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
VOLT, NIGHT = '#d8ff3e', '#0a1020'
# Rakamların boyu 100; uzatma ve eğim
TALL, LEAN = 1.32, math.tan(math.radians(9))
# Top: noktanın yarıçapı ve çevresindeki boşluk
R, GAP = 13.5, 4.5


def digit(c, x):
    """Rakamın çizgileri ve eni"""
    k, g, pen = 100 / CAP, GLYPHS[CMAP[ord(c)]], SVGPathPen(GLYPHS, ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.'))
    g.draw(TransformPen(pen, (k / TALL, 0, k * LEAN, -k, x, 100)))
    return pen.getCommands(), g.width * k / TALL


def mark(ink, ball, moving=False):
    """Eğik 9.15: nokta toptur, izi 9'u kesip geçer. Logo ve eni. moving: açılışta rakamlar oturur, top gelip 9'u keser"""
    nine, w9 = digit('9', 0)
    cx, cy = w9 + R - 1, 100 - R
    one, w1 = digit('1', w9 + 2 * R - 2)
    five, w5 = digit('5', w9 + 2 * R + w1 - 5)
    width = w9 + 2 * R + w1 + w5 - 5 + 9
    # Topa doğru kalınlaşan iz
    cut = f'M-14 48Q{cx * 0.3:.1f} {cy + 2:.1f} {cx} {cy + 6:.1f}V{cy - 6:.1f}Q{cx * 0.36:.1f} {cy - 9:.1f} -14 46z'
    hole = f'<circle cx="{cx:.1f}" cy="{cy}" r="{R + GAP}"/>'
    dot = f'<circle class="t" cx="{cx:.1f}" cy="{cy}" r="{R}" fill="{ball}"/>'
    mask = f'<mask id="k" maskUnits="userSpaceOnUse" x="-20" y="-20" width="240" height="140"><path fill="#fff" d="M-20-20h240v140H-20z"/><path class="i" d="{cut}"/>{hole}</mask>'
    style = ''
    if moving:
        style = (f'<style>path[id],.t{{animation:a .5s cubic-bezier(.2,1.5,.4,1) both}}#b{{animation-delay:.09s}}#c{{animation-delay:.18s}}'
                 f'@keyframes a{{0%{{transform:translateY(46px);opacity:0}}40%{{opacity:1}}}}'
                 f'.t{{animation:t .36s .6s linear both}}@keyframes t{{0%{{transform:translate(-190px,-62px);opacity:0}}1%{{opacity:1}}30%{{transform:translate(-118px,-28px)}}65%{{transform:translate(-48px,-6px)}}}}'
                 f'.i,mask circle{{animation:i .01s .84s both}}@keyframes i{{0%{{opacity:0}}}}'
                 f'@media(prefers-reduced-motion:reduce){{*{{animation:none!important}}}}</style>')
    digits = ''.join(f'<path id="{n}" d="{d}"/>' for n, d in zip('abc', (nine, one, five))) if moving else f'<path d="{nine}{one}{five}"/>'
    return f'{style}{mask}<g mask="url(#k)" fill="{ink}">{digits}</g>{dot}', width


def logo(ink, ball, moving=False):
    body, w = mark(ink, ball, moving)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{'-4 -14' if moving else '-1 -1'} {w + (8 if moving else 2):.0f} {128 if moving else 102}">{body}</svg>\n'


def icon(pad):
    """Lacivert zemin, beyaz rakamlar, sarı top. pad: kenar boşluğu; Android'in yuvarlak kırptığı simgede artar"""
    body, w = mark('#fff', VOLT)
    k = (512 - 2 * pad) / w
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="{NIGHT}" d="M0 0h512v512H0z"/>'
            f'<g transform="translate({pad} {256 - 50 * k:.1f}) scale({k:.3f})">{body}</g></svg>')


def layer(ink, ball):
    """Android simgesinin üst katmanı ve açılış logosu: zeminsiz. Telefon kenarı keser, logo ortadaki dairede kalır"""
    body, w = mark(ink, ball)
    k = 270 / w
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g transform="translate(121 {256 - 50 * k:.1f}) scale({k:.3f})">{body}</g></svg>'


def banner():
    """Google Play sayfasının üst görseli, 1024x500"""
    body, w = mark('#fff', VOLT)
    k = 560 / w
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 500"><path fill="{NIGHT}" d="M0 0h1024v500H0z"/>'
            f'<g transform="translate(232 {250 - 50 * k:.1f}) scale({k:.3f})">{body}</g></svg>')


def png(svg, size, to, height=None):
    with tempfile.NamedTemporaryFile('w', suffix='.cjs', delete=False) as f:
        html = f'<body style="margin:0">{svg.replace("<svg ", f"<svg width={size} height={height or size} style=display:block ", 1)}'
        f.write(f"const {{chromium}}=require('playwright');(async()=>{{const b=await chromium.launch();const p=await b.newPage({{viewport:{{width:{size},height:{height or size}}}}});await p.setContent({html!r});await p.screenshot({{path:{str(to)!r},omitBackground:true}});await b.close()}})()")
    subprocess.run(['node', f.name], check=True)


if __name__ == '__main__':
    (ROOT / 'src/logo.svg').write_text(logo('#fff', VOLT))
    (ROOT / 'src/logo-acilis.svg').write_text(logo('#fff', VOLT, True))
    square = icon(34)
    (ROOT / 'public/icon.svg').write_text(square + '\n')
    # iPhone simgesi saydam olamaz ve svg kabul etmez
    png(square, 180, ROOT / 'public/apple-touch-icon.png')
    png(square, 192, ROOT / 'public/icon-192.png')
    png(square, 512, ROOT / 'public/icon-512.png')
    png(icon(92), 512, ROOT / 'public/icon-maskable.png')
    app = ROOT / 'android/app/src/main/res/drawable-xxxhdpi'
    png(layer('#fff', VOLT), 432, app / 'logo.png')
    png(layer('#fff', '#fff'), 432, app / 'logo_tek_renk.png')
    png(banner(), 1024, ROOT / 'docs/google-play-tanitim.png', 500)
