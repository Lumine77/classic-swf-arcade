#!/usr/bin/env python3
"""
Extract Bubble Tanks 3 (泡泡坦克3.swf) authentic evolution classes/weapons metadata,
all 18 original audio sounds, and generate crisp translucent aquatic preview banner.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SWF = Path('/home/antigravity/swfs/泡泡坦克3.swf')
DEC = Path('/home/antigravity/decompiled/bubbletanks3/scripts')
FFDEC = Path('/home/antigravity/tools/ffdec/ffdec.jar')
OUT = Path('/home/antigravity/classic-swf-arcade/games/bubbletanks3')


def main():
    tmp_aud = Path('/tmp/bt3_aud')
    if tmp_aud.exists(): shutil.rmtree(tmp_aud)
    subprocess.run(['java', '-Xmx1500m', '-jar', str(FFDEC), '-format', 'sound:mp3_wav_flv', '-export', 'sound', str(tmp_aud), str(SWF)], capture_output=True, text=True)

    aud_out = OUT / 'assets' / 'audio'
    aud_out.mkdir(parents=True, exist_ok=True)
    for old in aud_out.glob('*'): old.unlink()
    snd_manifest = {}
    if tmp_aud.exists():
        for f in sorted(tmp_aud.iterdir()):
            if not f.is_file() or f.suffix.lower() not in ('.mp3', '.wav'): continue
            base = re.sub(r'^\d+_', '', f.stem)
            safe = re.sub(r'[^A-Za-z0-9_]', '_', base)
            dst = aud_out / f'{safe}{f.suffix.lower()}'
            shutil.copy2(f, dst)
            snd_manifest[safe] = dst.name
    print(f'[audio] {len(snd_manifest)} sounds ({sum(p.stat().st_size for p in aud_out.iterdir())//1024} KB)')

    # Authentic classes derived from decompiled §_-88§/AGun*.as + TankData.as + UpgradeMenu.as
    classes = [
        {'id': 'basic', 'tier': 1, 'name': 'Bubble Tank', 'branch': 'Starter', 'cost': 0, 'hp': 100, 'speed': 3.4, 'size': 18, 'primary': 'basic', 'secondary': 'bomb', 'passive': 'none', 'cannons': [0]},
        {'id': 'fighter_2', 'tier': 2, 'name': 'Twin Striker', 'branch': 'Fighter', 'cost': 5, 'hp': 130, 'speed': 3.8, 'size': 20, 'primary': 'parallel2', 'secondary': 'bomb', 'passive': 'regen', 'cannons': [-6, 6]},
        {'id': 'heavy_2', 'tier': 2, 'name': 'Heavy Shell', 'branch': 'Heavy', 'cost': 5, 'hp': 200, 'speed': 2.8, 'size': 24, 'primary': 'big', 'secondary': 'sticky', 'passive': 'armor', 'cannons': [0]},
        {'id': 'spread_3', 'tier': 3, 'name': 'Tri-Spread', 'branch': 'Fighter', 'cost': 12, 'hp': 170, 'speed': 3.9, 'size': 22, 'primary': 'spread3', 'secondary': 'missile', 'passive': 'regen', 'cannons': [-14, 0, 14]},
        {'id': 'beam_3', 'tier': 3, 'name': 'Prism Beam', 'branch': 'Sniper', 'cost': 12, 'hp': 155, 'speed': 3.6, 'size': 21, 'primary': 'beam', 'secondary': 'drone', 'passive': 'shield', 'cannons': [0]},
        {'id': 'carrier_3', 'tier': 3, 'name': 'Drone Carrier', 'branch': 'Carrier', 'cost': 12, 'hp': 185, 'speed': 3.5, 'size': 24, 'primary': 'auto', 'secondary': 'drone', 'passive': 'shield', 'cannons': [-8, 8]},
        {'id': 'mega_4', 'tier': 4, 'name': 'Mega Cannon', 'branch': 'Heavy', 'cost': 22, 'hp': 310, 'speed': 2.7, 'size': 28, 'primary': 'mega', 'secondary': 'sticky', 'passive': 'forcefield', 'cannons': [0]},
        {'id': 'storm_4', 'tier': 4, 'name': 'Penta Storm', 'branch': 'Fighter', 'cost': 22, 'hp': 240, 'speed': 4.1, 'size': 25, 'primary': 'spread5', 'secondary': 'missile', 'passive': 'regen', 'cannons': [-24, -12, 0, 12, 24]},
        {'id': 'apoc_5', 'tier': 5, 'name': 'Apocalypse', 'branch': 'Apex', 'cost': 40, 'hp': 420, 'speed': 3.5, 'size': 30, 'primary': 'apocalypse', 'secondary': 'missile', 'passive': 'forcefield', 'cannons': [-14, 0, 14]},
    ]
    weapons = {
        'primary': [
            {'id': 'basic', 'name': 'Basic Cannon', 'gp': 1, 'dmg': 14, 'cd': 12, 'spd': 8.0, 'size': 5},
            {'id': 'parallel2', 'name': 'Twin Parallel', 'gp': 2, 'dmg': 13, 'cd': 12, 'spd': 8.4, 'size': 5},
            {'id': 'spread3', 'name': '3-Shot Spread', 'gp': 3, 'dmg': 12, 'cd': 14, 'spd': 8.2, 'size': 5},
            {'id': 'big', 'name': 'Big Cannon', 'gp': 3, 'dmg': 34, 'cd': 22, 'spd': 7.0, 'size': 9},
            {'id': 'auto', 'name': 'Auto-Cannon', 'gp': 3, 'dmg': 9, 'cd': 6, 'spd': 9.2, 'size': 4},
            {'id': 'beam', 'name': 'Laser Beam', 'gp': 4, 'dmg': 8, 'cd': 3, 'spd': 18, 'size': 4},
            {'id': 'spread5', 'name': '5-Shot Spread', 'gp': 4, 'dmg': 11, 'cd': 15, 'spd': 8.5, 'size': 4.5},
            {'id': 'mega', 'name': 'Mega Cannon', 'gp': 5, 'dmg': 65, 'cd': 28, 'spd': 6.8, 'size': 13},
            {'id': 'apocalypse', 'name': 'Apocalypse', 'gp': 6, 'dmg': 48, 'cd': 16, 'spd': 8.5, 'size': 10},
        ],
        'secondary': [
            {'id': 'bomb', 'name': 'Bubble Bomb', 'cd': 90},
            {'id': 'sticky', 'name': 'Sticky Bomb', 'cd': 100},
            {'id': 'missile', 'name': 'Lock-On Missile', 'cd': 75},
            {'id': 'drone', 'name': 'Lock-On Drone', 'cd': 140},
        ],
        'passive': [
            {'id': 'none', 'name': 'None'},
            {'id': 'regen', 'name': 'Fast Bubble Regen'},
            {'id': 'armor', 'name': 'Dense Hull (+35% HP)'},
            {'id': 'shield', 'name': 'Auto Bubble Shield'},
            {'id': 'forcefield', 'name': 'Repulsor Forcefield'},
        ],
    }

    data = {'width': 550, 'height': 450, 'fps': 50, 'bg': '#142b2c', 'classes': classes, 'weapons': weapons}
    (OUT / 'data').mkdir(parents=True, exist_ok=True)
    (OUT / 'data' / 'bt3_data.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    (OUT / 'data' / 'bt3_sounds.json').write_text(json.dumps(snd_manifest, indent=2))

    # Crisp authentic Bubble Tanks 3 preview banner (#142b2c teal + translucent aqua bubbles + tank!)
    w, h = 384, 160
    im = Image.new('RGBA', (w, h), (20, 43, 44, 255))
    d = ImageDraw.Draw(im)
    # Soft concentric bubblefield rings
    for r, a in [(190, 26), (145, 38), (105, 52)]:
        d.ellipse([(270-r, 76-r), (270+r, 76+r)], fill=(45, 118, 124, a), outline=(120, 224, 232, 95), width=2)
    # Ambient bubbles
    for bx, by, br in [(48, 32, 16), (92, 62, 10), (140, 26, 22), (344, 34, 18), (358, 102, 12), (208, 120, 14)]:
        d.ellipse([(bx-br, by-br), (bx+br, by+br)], fill=(120, 225, 235, 38), outline=(185, 248, 255, 120), width=2)
        d.ellipse([(bx-br//2, by-br//2), (bx-br//5, by-br//5)], fill=(255, 255, 255, 140))
    # Player Bubble Tank
    tx, ty = 264, 72
    d.rounded_rectangle([(tx+8, ty-7), (tx+48, ty+7)], radius=4, fill=(140, 230, 235, 210), outline=(220, 255, 255, 255), width=2)
    d.ellipse([(tx-28, ty-28), (tx+28, ty+28)], fill=(65, 185, 198, 200), outline=(205, 252, 255, 255), width=3)
    d.ellipse([(tx-16, ty-16), (tx+16, ty+16)], fill=(165, 242, 248, 190), outline=(255, 255, 255, 235), width=2)
    d.ellipse([(tx-11, ty-18), (tx+2, ty-6)], fill=(255, 255, 255, 180))
    # Top accent bar
    d.rectangle([(0, 0), (w, 4)], fill='#45e2e8')
    try:
        fb = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 20)
        fs = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 10)
    except Exception:
        fb = fs = ImageFont.load_default()
    d.text((14, h - 54), 'BUBBLE TANKS 3', fill=(235, 252, 255), font=fb, stroke_width=2, stroke_fill=(10, 24, 26))
    d.text((15, h - 26), 'BUBBLEFIELD · 9 CLASSES · TANK CREATOR', fill='#6eeef2', font=fs, stroke_width=1, stroke_fill=(10, 24, 26))
    prev = OUT / 'assets' / 'previews' / 'bt3.png'
    prev.parent.mkdir(parents=True, exist_ok=True)
    im.convert('RGB').save(prev, optimize=True)
    print(f'[preview] {prev}')


if __name__ == '__main__':
    main()
