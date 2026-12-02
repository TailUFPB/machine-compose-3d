"""Padrões geométricos originais. CC0-1.0. Requer Pillow apenas para regenerar."""
from pathlib import Path
from PIL import Image, ImageDraw
import math

DESTINO = Path(__file__).resolve().parents[2] / 'frontend/public/tela-gabinete'
DESTINO.mkdir(parents=True, exist_ok=True)

def grade(fase=0):
    im = Image.new('RGB', (320, 180), '#071321')
    d = ImageDraw.Draw(im)
    for x in range(-180, 500, 24):
        d.line((x, 0, x + 180, 180), fill='#17415c', width=1)
    for y in range(0, 180, 24):
        d.line((0, y, 320, y), fill='#17415c', width=1)
    for r in range(62, 2, -10):
        v = r + int(fase * 5)
        d.ellipse((160-v, 90-v, 160+v, 90+v), outline='#5eead4', width=2)
    return im

grade().save(DESTINO / 'orbita.png')
im = Image.new('RGB', (320, 180), '#141127')
d = ImageDraw.Draw(im)
for i in range(8):
    x = 12 + i * 42
    d.polygon([(x, 170), (x+60, 10), (x+84, 10), (x+24, 170)], fill=('#a78bfa' if i % 2 else '#38bdf8'))
im.save(DESTINO / 'faixas.png')
frames = [grade(math.sin(i * math.tau / 16)) for i in range(16)]
frames[0].save(DESTINO / 'pulso.gif', save_all=True, append_images=frames[1:], duration=100, loop=0, disposal=2)
frames[0].save(DESTINO / 'pulso-miniatura.png')
