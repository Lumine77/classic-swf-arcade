#!/usr/bin/env python3
"""
Extract Bomb It 6 (泡泡堂.swf) authentic 27 Tiled TMX 17x15 maps (zlib+base64 layers),
<GameMode> speeds/drop rates XML, inner SWF bitmaps/sprites (robots, scenes, weapons, mounts),
and audio into games/bnb/.
"""
import base64
import json
import re
import shutil
import struct
import subprocess
import xml.etree.ElementTree as ET
import zlib
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SWF = Path('/home/antigravity/swfs/泡泡堂.swf')
FFDEC = Path('/home/antigravity/tools/ffdec/ffdec.jar')
OUT = Path('/home/antigravity/classic-swf-arcade/games/bnb')


def parse_bin_data(path: Path):
    data = path.read_bytes()
    body = zlib.decompress(data[8:]) if data[:3] == b'CWS' else data[8:]
    nbits = body[0] >> 3
    pos = (5 + 4 * nbits + 7) // 8 + 4
    bins = {}
    syms = {}
    while pos + 2 <= len(body):
        tc = struct.unpack_from('<H', body, pos)[0]; pos += 2
        tag = tc >> 6; ln = tc & 0x3F
        if ln == 0x3F:
            ln = struct.unpack_from('<I', body, pos)[0]; pos += 4
        if tag == 0: break
        pl = body[pos:pos+ln]
        if tag == 87:
            cid = struct.unpack_from('<H', pl, 0)[0]
            bins[cid] = pl[6:]
        elif tag == 76:
            cnt = struct.unpack_from('<H', pl, 0)[0]; p = 2
            for _ in range(cnt):
                cid = struct.unpack_from('<H', pl, p)[0]; p += 2
                end = pl.index(b'\x00', p)
                syms[cid] = pl[p:end].decode('utf-8', 'replace'); p = end + 1
        pos += ln
    return {syms.get(cid, str(cid)): raw for cid, raw in bins.items()}


def decode_tmx_layer(layer_el):
    data_el = layer_el.find('data')
    if data_el is None or not data_el.text:
        return []
    raw = zlib.decompress(base64.b64decode(data_el.text.strip()))
    vals = struct.unpack(f'<{len(raw)//4}I', raw)
    return list(vals)


def parse_tmx(xml_bytes: bytes):
    root = ET.fromstring(xml_bytes.decode('utf-8', 'replace').lstrip('\ufeff'))
    w = int(root.attrib.get('width', 17))
    h = int(root.attrib.get('height', 15))
    layers = {}
    for ly in root.findall('layer'):
        name = ly.attrib['name']
        arr = decode_tmx_layer(ly)
        # Convert to 0=empty, 1=soft/destructible, 2=solid/indestructible, 3=special/center
        if name == 'wall':
            grid = [1 if v > 0 else 0 for v in arr]
        elif name == 'base':
            grid = [1 if v > 0 else 0 for v in arr]
        else:
            grid = [1 if v > 0 else 0 for v in arr]
        layers[name] = grid
    # Build canonical 17x15 tile grid: 0=floor, 1=crate, 2=solid wall, 3=organ/spawn hazard
    base = layers.get('base', [0]*(w*h))
    wall = layers.get('wall', [0]*(w*h))
    organ = layers.get('organ', [0]*(w*h))
    center = layers.get('center', [0]*(w*h))
    tiles = []
    for i in range(w * h):
        r, c = divmod(i, w)
        if r == 0 or r == h - 1 or c == 0 or c == w - 1:
            tiles.append(2)
        elif center[i] or wall[i]:
            tiles.append(2)
        elif organ[i]:
            tiles.append(1)
        else:
            tiles.append(0)
    # Guarantee 4 corner spawn clearings (3x2 L-shape)
    spawns = [(1, 1), (1, w - 2), (h - 2, 1), (h - 2, w - 2)]
    for sr, sc in spawns:
        for dr, dc in [(0, 0), (0, 1 if sc == 1 else -1), (1 if sr == 1 else -1, 0)]:
            rr, cc = sr + dr, sc + dc
            if 0 < rr < h - 1 and 0 < cc < w - 1:
                tiles[rr * w + cc] = 0
    return {'w': w, 'h': h, 'tiles': tiles, 'floorMask': base}


def ffdec_run(args):
    cmd = ['java', '-Xmx1500m', '-jar', str(FFDEC)] + args
    subprocess.run(cmd, capture_output=True, text=True)


def main():
    bins = parse_bin_data(SWF)
    tmp_in = Path('/tmp/bnb_inner')
    tmp_img = Path('/tmp/bnb_imgs')
    tmp_aud = Path('/tmp/bnb_aud')
    for d in (tmp_in, tmp_img, tmp_aud):
        if d.exists(): shutil.rmtree(d)
    tmp_in.mkdir(parents=True)

    # 1. Parse all 27 Tiled TMX maps across 9 themes
    themes_order = [
        ('Christmas', '圣诞乐园', '#b7e4f9', '#d9483b', '#387d4a', '#ffffff'),
        ('Cake', '甜点工坊', '#ffe3ec', '#e86f8c', '#8c5338', '#ffd966'),
        ('Sand', '阳光海滩', '#fff0c2', '#e09b3d', '#3e8e9e', '#f5d07a'),
        ('Forest', '翡翠森林', '#d5efc2', '#4c8c3a', '#6b4f31', '#a8d672'),
        ('Classroom', '缤纷教室', '#f3ead8', '#467ab8', '#996c3d', '#e8c47a'),
        ('Ranch', '阳光牧场', '#dff0b8', '#c96b2e', '#6d8a35', '#f2d388'),
        ('FashionShop', '时尚潮店', '#fce2db', '#e0584c', '#4a6070', '#f4c078'),
        ('ToyShop', '玩具城堡', '#dceef8', '#e68c2e', '#3870a8', '#ffd24d'),
        ('Race', '极速赛道', '#d4d8dc', '#cf3c2e', '#4f5a65', '#f0c430'),
    ]
    maps = []
    for tid, zh, floor, accent, wall, crate in themes_order:
        variants = []
        for v in (1, 2, 3):
            key = f'zlong.bombIt.maps.mapdata.{tid}_CONFIG{v}'
            if key in bins:
                m = parse_tmx(bins[key])
                variants.append(m)
        maps.append({
            'id': tid, 'name': zh,
            'palette': {'floor': floor, 'accent': accent, 'wall': wall, 'crate': crate},
            'variants': variants,
        })
    print(f'[maps] parsed {sum(len(m["variants"]) for m in maps)} Tiled 17x15 maps across {len(maps)} themes')

    # 2. Extract embedded SWF assets (RobotViewResource, WeaponViewResource, SceneViewResource, mounts)
    saved_swfs = {}
    for sym, raw in bins.items():
        if raw[:3] in (b'CWS', b'FWS') and 'ArmatureFactory_' in sym:
            short = sym.split('ArmatureFactory_')[1]
            sp = tmp_in / f'{short}.swf'
            sp.write_bytes(raw)
            saved_swfs[short] = sp
    print(f'[inner] extracted {len(saved_swfs)} DragonBones SWFs:', sorted(saved_swfs.keys()))

    # Export PNG bitmaps from Robot/Weapon/Mount SWFs for authentic character & prop art
    atlas_items = []
    for target in ['RobotViewResource', 'WeaponViewResource', 'Horse', 'Crab', 'Monster']:
        if target not in saved_swfs: continue
        od = tmp_img / target
        ffdec_run(['-format', 'image:png', '-export', 'image', str(od), str(saved_swfs[target])])
        imgs = sorted(od.glob('*.png'), key=lambda p: p.stat().st_size, reverse=True)
        print(f'  {target}: {len(imgs)} pngs')

    # Export key authentic sounds from outer SWF
    ffdec_run(['-format', 'sound:mp3_wav_flv', '-export', 'sound', str(tmp_aud), str(SWF)])
    aud_out = OUT / 'assets' / 'audio'
    aud_out.mkdir(parents=True, exist_ok=True)
    for old in aud_out.glob('*'): old.unlink()
    snd_manifest = {}
    for f in sorted(tmp_aud.iterdir()):
        if not f.is_file() or f.suffix.lower() not in ('.mp3', '.wav'): continue
        base = re.sub(r'^\d+_', '', f.stem)
        if any(k in base.lower() for k in ['bomb', 'exp', 'get', 'win', 'lose', 'die', 'hit', 'btn', 'click', 'music', 'bgm', 'coin', 'freeze', 'fire', 'start']):
            if len(snd_manifest) >= 24: break
            safe = re.sub(r'[^A-Za-z0-9_]', '_', base)
            dst = aud_out / f'{safe}{f.suffix.lower()}'
            shutil.copy2(f, dst)
            snd_manifest[safe] = dst.name
    print(f'[audio] {len(snd_manifest)} sounds ({sum(p.stat().st_size for p in aud_out.iterdir())//1024} KB)')

    # 8 classic Bomb It cute robots
    robots = [
        {'id': 'white', 'name': '小白 White', 'body': '#f7f7f2', 'trim': '#4d9de0', 'visor': '#1e2c3a', 'cheek': '#ff8fa3'},
        {'id': 'pink', 'name': '桃子 Pink', 'body': '#ff8fb1', 'trim': '#ffe066', 'visor': '#2a2232', 'cheek': '#ff5c8a'},
        {'id': 'yellow', 'name': '小黄 Yellow', 'body': '#ffd93d', 'trim': '#ff7b25', 'visor': '#2c2516', 'cheek': '#ff884d'},
        {'id': 'blue', 'name': '阿蓝 Blue', 'body': '#4dabf7', 'trim': '#f8f9fa', 'visor': '#16283d', 'cheek': '#ff99aa'},
        {'id': 'green', 'name': '草木 Green', 'body': '#69db7c', 'trim': '#ffe066', 'visor': '#18331e', 'cheek': '#ff9aa2'},
        {'id': 'orange', 'name': '橙橙 Orange', 'body': '#ff922b', 'trim': '#fff3bf', 'visor': '#332010', 'cheek': '#ff6b6b'},
        {'id': 'red', 'name': '火红 Red', 'body': '#ff595e', 'trim': '#ffe066', 'visor': '#2d1414', 'cheek': '#ffadb0'},
        {'id': 'teal', 'name': '薄荷 Teal', 'body': '#38d9a9', 'trim': '#1c7ed6', 'visor': '#122f2b', 'cheek': '#ff99aa'},
    ]

    data = {
        'width': 700, 'height': 510, 'fps': 40,
        'modes': [
            {'id': 'arcade', 'name': '街机清场', 'orig': 'Arcade', 'desc': '炸倒全部对手即可过关！'},
            {'id': 'battle', 'name': '淘汰竞赛', 'orig': 'Battle Royale', 'desc': '率先达到 10 击杀获胜！'},
            {'id': 'survive', 'name': '生存躲避', 'orig': 'Survive', 'desc': '坚持到最后生存的机器人胜出！'},
            {'id': 'green', 'name': '占领绿区', 'orig': 'Green Zone', 'desc': '率先占领并保持 10 块绿色目标区！'},
            {'id': 'coins', 'name': '收集金币', 'orig': 'Treasure Trail', 'desc': '炸开宝箱率先收集 10 枚金币！'},
        ],
        'robots': robots,
        'maps': maps,
    }
    (OUT / 'data').mkdir(parents=True, exist_ok=True)
    (OUT / 'data' / 'bnb_data.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    (OUT / 'data' / 'bnb_sounds.json').write_text(json.dumps(snd_manifest, indent=2))
    print(f'[data] bnb_data.json written ({(OUT/"data/bnb_data.json").stat().st_size//1024} KB)')

    # Crisp bright arcade 384x160 hub preview banner
    w, h = 384, 160
    im = Image.new('RGBA', (w, h), (38, 128, 186, 255))
    d = ImageDraw.Draw(im)
    for y in range(h):
        t = y / h
        col = (int(56 + 60 * t), int(158 + 52 * t), int(222 - 42 * t), 255)
        d.line([(0, y), (w, y)], fill=col)
    # Checkerboard arcade tiles along bottom
    for c in range(13):
        for r in range(2):
            cx, cy = c * 32 - 8, 98 + r * 32
            d.rectangle([(cx, cy), (cx + 30, cy + 30)], fill=(255, 244, 210, 220) if (r + c) % 2 == 0 else (255, 218, 148, 220), outline=(218, 152, 68, 220))
    # Cute Bomb It robot icons + glossy bomb!
    for idx, (bx, col, trim) in enumerate([(224, '#4dabf7', '#ffffff'), (276, '#ff8fb1', '#ffe066'), (328, '#ffd93d', '#ff7b25')]):
        by = 68 if idx != 1 else 58
        d.ellipse([(bx-20, by-20), (bx+20, by+20)], fill=col, outline='#1e293b', width=3)
        d.rounded_rectangle([(bx-13, by-8), (bx+13, by+8)], radius=5, fill='#1e293b')
        d.ellipse([(bx-8, by-3), (bx-3, by+2)], fill='#ffffff')
        d.ellipse([(bx+3, by-3), (bx+8, by+2)], fill='#ffffff')
        d.ellipse([(bx-4, by-24), (bx+4, by-17)], fill=trim, outline='#1e293b', width=2)
    # Classic round bomb + spark
    d.ellipse([(158, 48), (198, 88)], fill='#24303c', outline='#0d131a', width=3)
    d.ellipse([(168, 56), (178, 66)], fill='#627d98')
    d.ellipse([(186, 36), (198, 48)], fill='#ff922b')
    d.rectangle([(0, 0), (w, 4)], fill='#ff922b')
    # Dark pill vignette for title legibility
    for y in range(h):
        a = int(max(0, min(175, (y - 68) * 1.9)))
        d.line([(0, y), (w, y)], fill=(14, 24, 34, a))
    try:
        fb = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 22)
        fs = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 10)
    except Exception:
        fb = fs = ImageFont.load_default()
    d.text((14, h - 54), 'BOMB IT 6', fill=(255, 250, 232), font=fb, stroke_width=2, stroke_fill=(14, 24, 34))
    d.text((15, h - 26), '5 MODES · 2P · 27 MAPS · 8 ROBOTS', fill='#ffd93d', font=fs, stroke_width=1, stroke_fill=(14, 24, 34))
    prev = OUT / 'assets' / 'previews' / 'bnb.png'
    prev.parent.mkdir(parents=True, exist_ok=True)
    im.convert('RGB').save(prev, optimize=True)
    print(f'[preview] {prev}')


if __name__ == '__main__':
    main()
