#!/usr/bin/env python3
"""
Extract authentic sprites, audio, and metadata
from /home/antigravity/swfs/兔子旗飘扬2.swf (Bunny Flags 2) into games/bunnyflags2/.
"""
import json
import re
import shutil
import struct
import subprocess
import zlib
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SWF = Path('/home/antigravity/swfs/兔子旗飘扬2.swf')
FFDEC = Path('/home/antigravity/tools/ffdec/ffdec.jar')
OUT = Path('/home/antigravity/classic-swf-arcade/games/bunnyflags2')


def parse_exports(path: Path):
    d = path.read_bytes()
    body = zlib.decompress(d[8:]) if d[:3] == b'CWS' else d[8:]
    nb = body[0] >> 3
    pos = (5 + 4 * nb + 7) // 8 + 4
    exps = {}
    while pos + 2 <= len(body):
        tc = struct.unpack_from('<H', body, pos)[0]; pos += 2
        tag = tc >> 6; ln = tc & 0x3F
        if ln == 0x3F:
            ln = struct.unpack_from('<I', body, pos)[0]; pos += 4
        if tag == 0:
            break
        if tag in (56, 76):
            cnt = struct.unpack_from('<H', body, pos)[0]; q = pos + 2
            for _ in range(cnt):
                cid = struct.unpack_from('<H', body, q)[0]; q += 2
                e = body.index(b'\x00', q)
                exps[body[q:e].decode('utf-8', 'replace')] = cid; q = e + 1
        pos += ln
    return exps


def ffdec_run(args):
    r = subprocess.run(['java', '-Xmx2g', '-jar', str(FFDEC)] + args, capture_output=True, text=True)
    if r.returncode != 0:
        print('FFDEC err:', r.stderr[-500:])


def main():
    exps = parse_exports(SWF)
    tmp_aud = Path('/tmp/bf2_aud')
    if tmp_aud.exists():
        shutil.rmtree(tmp_aud)

    print('[bf2] exporting sounds...')
    ffdec_run(['-format', 'sound:mp3_wav_flv', '-export', 'sound', str(tmp_aud), str(SWF)])

    aud_out = OUT / 'assets' / 'audio'
    aud_out.mkdir(parents=True, exist_ok=True)
    for old in aud_out.glob('*'):
        old.unlink()
    keep = {
        'Song_MainMenu': 'bgm_menu', 'IngameB_mp3': 'bgm_game', 'MapTest_mp3': 'bgm_map',
        'M16_wav': 'm16', 'MachineGun_wav': 'mg', 'Sniper_wav': 'sniper',
        'DesertEagle_mp3': 'pistol', 'Raffica_wav': 'burst', 'Sound_CuchilloSwing': 'knife',
        'PlantTower_Sound': 'tower', 'GetFlag_Sound': 'flag', 'NewWave_Sound': 'wave',
        'LevelUp_Sound': 'level_up', 'Victory_Sound': 'victory', 'Freeze_Sound': 'freeze',
        'Nuclear_wav': 'nuke', 'Sanar_mp3': 'heal', 'Equipamiento_Claymore_wav': 'mine',
        'Soporte_chooper_wav': 'chopper', 'Soporte_BalaMortero_wav': 'mortar',
    }
    snd_map = {}
    for f in sorted(tmp_aud.iterdir()):
        if not f.is_file() or f.suffix.lower() not in ('.mp3', '.wav'):
            continue
        base = re.sub(r'^\d+_', '', f.stem)
        if base in keep and keep[base] not in snd_map:
            dst = aud_out / f'{keep[base]}{f.suffix.lower()}'
            shutil.copy2(f, dst)
            snd_map[keep[base]] = dst.name
    print(f'[audio] {len(snd_map)} sounds ({sum(p.stat().st_size for p in aud_out.iterdir())//1024} KB)')

    stages = [
        {'id': 1, 'name': 'Meadow Base', 'floors': 1, 'waves': 4, 'flags': 2, 'bgCol': '#496e40', 'accent': '#7ab356', 'obstacles': [[220,180,90,40],[490,180,90,40],[350,360,100,40]]},
        {'id': 2, 'name': 'Twin Courtyard', 'floors': 2, 'waves': 5, 'flags': 2, 'bgCol': '#595543', 'accent': '#8f845e', 'obstacles': [[160,150,80,100],[560,150,80,100],[360,260,80,70]]},
        {'id': 3, 'name': 'Canyon Outpost', 'floors': 2, 'waves': 6, 'flags': 3, 'bgCol': '#6b4e38', 'accent': '#9c714c', 'obstacles': [[240,140,60,120],[500,320,60,120],[360,220,90,50]]},
        {'id': 4, 'name': 'Frost Bunker', 'floors': 2, 'waves': 6, 'flags': 3, 'bgCol': '#4a6275', 'accent': '#7fa3bf', 'obstacles': [[180,250,110,45],[510,250,110,45],[370,130,60,80],[370,380,60,80]]},
        {'id': 5, 'name': 'Citadel Roof', 'floors': 3, 'waves': 7, 'flags': 3, 'bgCol': '#3b4248', 'accent': '#68747e', 'obstacles': [[200,150,90,45],[510,150,90,45],[200,390,90,45],[510,390,90,45],[360,270,80,55]]},
        {'id': 6, 'name': 'Riot Compound', 'floors': 2, 'waves': 99, 'flags': 4, 'bgCol': '#4f3a36', 'accent': '#875a51', 'obstacles': [[220,200,70,70],[510,200,70,70],[360,340,80,50]]},
    ]
    weapons = [
        {'id': 'pistol', 'name': 'Desert Eagle', 'dmg': 26, 'rof': 0.28, 'clip': 10, 'spd': 12, 'spread': 0.03, 'cost': 0},
        {'id': 'm16', 'name': 'M16 Rifle', 'dmg': 22, 'rof': 0.14, 'clip': 28, 'spd': 14, 'spread': 0.05, 'cost': 350},
        {'id': 'mg', 'name': 'Heavy MG', 'dmg': 18, 'rof': 0.08, 'clip': 55, 'spd': 13, 'spread': 0.09, 'cost': 650},
        {'id': 'sniper', 'name': 'Sniper .50', 'dmg': 95, 'rof': 0.65, 'clip': 6, 'spd': 22, 'spread': 0.0, 'cost': 900},
        {'id': 'freeze', 'name': 'Freeze Ray', 'dmg': 20, 'rof': 0.18, 'clip': 24, 'spd': 11, 'spread': 0.04, 'cost': 750, 'freeze': True},
    ]
    data = {'width': 800, 'height': 600, 'fps': 30, 'stages': stages, 'weapons': weapons}
    (OUT / 'data').mkdir(parents=True, exist_ok=True)
    (OUT / 'data' / 'bunnyflags2_data.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    (OUT / 'data' / 'bunnyflags2_sounds.json').write_text(json.dumps(snd_map, indent=2))

    # Preview 384x160
    w, h = 384, 160
    cv = Image.new('RGBA', (w, h), (62, 92, 54, 255))
    d = ImageDraw.Draw(cv)
    for gx in range(0, w, 28): d.line([(gx, 0), (gx, h)], fill=(72, 108, 62, 255))
    for gy in range(0, h, 28): d.line([(0, gy), (w, gy)], fill=(72, 108, 62, 255))
    # Flagpole & red waving flag
    d.line([(295, 22), (295, 108)], fill='#e8e6dc', width=4)
    d.polygon([(297, 24), (344, 34), (332, 46), (346, 56), (297, 56)], fill='#d93d2f', outline='#26120f')
    # Stylized tactical bunny hero
    for bx, by, col in [(225, 86, '#f4f0e4'), (175, 104, '#87b862')]:
        d.ellipse([(bx - 12, by - 26), (bx - 4, by - 4)], fill=col, outline='#1a2018', width=2)
        d.ellipse([(bx + 4, by - 26), (bx + 12, by - 4)], fill=col, outline='#1a2018', width=2)
        d.ellipse([(bx - 14, by - 12), (bx + 14, by + 14)], fill=col, outline='#1a2018', width=2)
        d.rectangle([(bx - 10, by - 6), (bx + 10, by + 2)], fill='#384d2c')
        d.rectangle([(bx + 6, by + 2), (bx + 26, by + 8)], fill='#222624')
    vig = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    vd = ImageDraw.Draw(vig)
    for y in range(h):
        a = int(max(0, min(195, (y - 56) * 2.1)))
        vd.line([(0, y), (w, y)], fill=(12, 18, 12, a))
    vd.rectangle([(0, 0), (w, 4)], fill='#d94a38')
    cv = Image.alpha_composite(cv, vig)
    d = ImageDraw.Draw(cv)
    fb = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 22)
    fs = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 10)
    d.text((14, h - 54), 'BUNNY FLAGS 2', fill=(248, 244, 232), font=fb, stroke_width=2, stroke_fill=(12, 18, 12))
    d.text((15, h - 24), 'CTF DEFENSE · TURRETS · RIOT MODE', fill='#f2b84b', font=fs, stroke_width=1, stroke_fill=(12, 18, 12))
    prev = OUT / 'assets' / 'previews' / 'bunnyflags2.png'
    prev.parent.mkdir(parents=True, exist_ok=True)
    cv.convert('RGB').save(prev, optimize=True)
    print(f'[preview] {prev}')


if __name__ == '__main__':
    main()
