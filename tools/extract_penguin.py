#!/usr/bin/env python3
"""
Extract authentic audio & metadata from /tmp/penguin_game_1.swf (Crazy Penguin Catapult)
into games/penguin/.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SWF = Path('/tmp/penguin_game_1.swf')
FFDEC = Path('/home/antigravity/tools/ffdec/ffdec.jar')
OUT = Path('/home/antigravity/classic-swf-arcade/games/penguin')


def main():
    tmp_aud = Path('/tmp/pg_aud')
    if tmp_aud.exists():
        shutil.rmtree(tmp_aud)
    print('[penguin] exporting sounds...')
    subprocess.run(['java', '-Xmx2g', '-jar', str(FFDEC), '-format', 'sound:mp3_wav_flv', '-export', 'sound', str(tmp_aud), str(SWF)], capture_output=True, text=True)

    aud_out = OUT / 'assets' / 'audio'
    aud_out.mkdir(parents=True, exist_ok=True)
    for old in aud_out.glob('*'):
        old.unlink()
    keep = {
        'CatapultTheme': 'bgm_catapult', 'DivingMusic': 'bgm_diving', 'PopupMusic': 'bgm_popup',
        'CatapultSwing1': 'swing', 'CatapultFly1': 'fly', 'CatapultFlyTwins': 'twins',
        'PenguinBounce': 'bounce', 'PenguinFireRing': 'firering', 'PenguinHitWall': 'hitwall',
        'BearHit': 'bearhit', 'CageExplosion': 'cage', 'Explosion': 'explosion',
        'Falling': 'fall', 'Salute': 'win',
    }
    snd_map = {}
    for f in sorted(tmp_aud.iterdir()):
        if not f.is_file() or f.suffix.lower() not in ('.mp3', '.wav'):
            continue
        base = re.sub(r'^\d+_', '', f.stem)
        clean = base.split('.')[-1]
        if clean in keep and keep[clean] not in snd_map:
            dst = aud_out / f'{keep[clean]}{f.suffix.lower()}'
            shutil.copy2(f, dst)
            snd_map[keep[clean]] = dst.name
    print(f'[audio] {len(snd_map)} sounds ({sum(p.stat().st_size for p in aud_out.iterdir())//1024} KB)')

    stages = [
        {'id': i + 1, 'name': f'Arctic Stage {i + 1}',
         'penguins': 5 + (i // 3),
         'bears': 2 + (i // 2),
         'iceBlocks': 4 + i,
         'cages': 1 if i % 2 == 1 else 0,
         'fireRing': i >= 2,
         'gapH': max(95, 165 - i * 5),
         'boss': i in (5, 11)}
        for i in range(12)
    ]
    data = {'width': 550, 'height': 500, 'fps': 30, 'stages': stages}
    (OUT / 'data').mkdir(parents=True, exist_ok=True)
    (OUT / 'data' / 'penguin_data.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    (OUT / 'data' / 'penguin_sounds.json').write_text(json.dumps(snd_map, indent=2))

    # Crisp sunset Arctic preview 384x160 matching Ruffle playtest!
    w, h = 384, 160
    cv = Image.new('RGBA', (w, h), (90, 175, 224, 255))
    d = ImageDraw.Draw(cv)
    for y in range(62):
        r = 250; g = int(162 + y * 1.4); b = int(42 + y * 1.6)
        d.line([(0, y), (w, y)], fill=(r, g, b, 255))
    d.rectangle([(0, 62), (w, h)], fill='#46a7d9')
    # Icebergs
    d.polygon([(195, 110), (240, 64), (275, 110)], fill='#e9f7fc', outline='#8dc9e3')
    d.polygon([(275, 118), (320, 48), (370, 118)], fill='#f4fcff', outline='#8dc9e3')
    # Fire ring
    d.ellipse([(228, 30), (258, 76)], outline='#ff7a18', width=6)
    d.ellipse([(231, 33), (255, 73)], outline='#ffd447', width=3)
    # Flying penguin
    px, py = 266, 56
    d.ellipse([(px - 14, py - 10), (px + 14, py + 10)], fill='#1a2028', outline='#0d1115', width=2)
    d.ellipse([(px - 8, py - 4), (px + 9, py + 8)], fill='#f7fbff')
    d.polygon([(px + 12, py - 3), (px + 22, py + 1), (px + 12, py + 5)], fill='#ff9f1c')
    # Polar bear
    bx, by = 322, 108
    d.ellipse([(bx - 16, by - 12), (bx + 16, by + 18)], fill='#f4f8fa', outline='#9ab0ba', width=2)
    d.ellipse([(bx - 11, by - 26), (bx + 11, by - 6)], fill='#f4f8fa', outline='#9ab0ba', width=2)
    vig = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    vd = ImageDraw.Draw(vig)
    for y in range(h):
        a = int(max(0, min(190, (y - 62) * 2.1)))
        vd.line([(0, y), (w, y)], fill=(12, 26, 40, a))
    vd.rectangle([(0, 0), (w, 4)], fill='#ff9e24')
    cv = Image.alpha_composite(cv, vig)
    d = ImageDraw.Draw(cv)
    fb = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 19)
    fs = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 10)
    d.text((14, h - 54), 'PENGUIN CATAPULT', fill=(252, 250, 240), font=fb, stroke_width=2, stroke_fill=(12, 28, 42))
    d.text((15, h - 24), '12 STAGES · CATAPULT & DIVE · UPGRADES', fill='#9cf07a', font=fs, stroke_width=1, stroke_fill=(12, 28, 42))
    prev = OUT / 'assets' / 'previews' / 'penguin.png'
    prev.parent.mkdir(parents=True, exist_ok=True)
    cv.convert('RGB').save(prev, optimize=True)
    print(f'[preview] {prev}')


if __name__ == '__main__':
    main()
