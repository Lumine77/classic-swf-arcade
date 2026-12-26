#!/usr/bin/env python3
"""
Extract authentic sprites, stage backdrops, audio, and the 36-weapon catalog
from /home/antigravity/swfs/二战前线2.swf (Commando 2) into games/commando2/.
"""
import json
import re
import shutil
import struct
import subprocess
import zlib
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SWF = Path('/home/antigravity/swfs/二战前线2.swf')
DEC = Path('/home/antigravity/decompiled/commando2/scripts/frame_1/DoAction.as')
FFDEC = Path('/home/antigravity/tools/ffdec/ffdec.jar')
OUT = Path('/home/antigravity/classic-swf-arcade/games/commando2')


def parse_exports(path: Path):
    data = path.read_bytes()
    body = zlib.decompress(data[8:]) if data[:3] == b'CWS' else data[8:]
    nbits = body[0] >> 3
    pos = (5 + 4 * nbits + 7) // 8 + 4
    exports = {}
    while pos + 2 <= len(body):
        tc = struct.unpack_from('<H', body, pos)[0]; pos += 2
        tag = tc >> 6; ln = tc & 0x3F
        if ln == 0x3F:
            ln = struct.unpack_from('<I', body, pos)[0]; pos += 4
        if tag == 0: break
        if tag == 56:
            cnt = struct.unpack_from('<H', body, pos)[0]; p = pos + 2
            for _ in range(cnt):
                cid = struct.unpack_from('<H', body, p)[0]; p += 2
                end = body.index(b'\x00', p)
                exports[body[p:end].decode('utf-8', 'replace')] = cid; p = end + 1
        pos += ln
    return exports


def ffdec_run(args):
    cmd = ['java', '-Xmx2g', '-jar', str(FFDEC)] + args
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print('FFDEC err:', r.stderr[-600:])


def find_png(root: Path, cid: int, frame=1):
    for d in [root / f'DefineSprite_{cid}', *root.glob(f'DefineSprite_{cid}_*')]:
        if d.exists():
            p = d / f'{frame}.png'
            if p.exists(): return p
            pngs = sorted([x for x in d.glob('*.png') if x.stem.isdigit()], key=lambda x: int(x.stem))
            if pngs: return pngs[0]
    return None


def trim_center(im: Image.Image, max_dim=180):
    im = im.convert('RGBA')
    bb = im.getbbox()
    if not bb: return None, 0, 0
    w, h = im.size
    cx, cy = w / 2.0, h / 2.0
    crop = im.crop(bb)
    ox, oy = cx - bb[0], cy - bb[1]
    if max(crop.width, crop.height) > max_dim:
        sc = max_dim / max(crop.width, crop.height)
        crop = crop.resize((max(1, int(crop.width * sc)), max(1, int(crop.height * sc))), Image.Resampling.LANCZOS)
        ox *= sc; oy *= sc
    return crop, round(ox, 1), round(oy, 1)


def pack_atlas(items, out_png: Path, max_w=2048, pad=4):
    items = [it for it in items if it[1] is not None]
    items.sort(key=lambda t: t[1].height, reverse=True)
    x = pad; y = pad; rh = 0; used_w = 0; placed = []
    for k, im, ox, oy in items:
        if x + im.width + pad > max_w and x > pad:
            x = pad; y += rh + pad; rh = 0
        placed.append((k, im, x, y, ox, oy))
        x += im.width + pad; used_w = max(used_w, x); rh = max(rh, im.height)
    atlas = Image.new('RGBA', (max(64, used_w), max(64, y + rh + pad)), (0, 0, 0, 0))
    frames = {}
    for k, im, px, py, ox, oy in placed:
        atlas.paste(im, (px, py))
        frames[k] = {'x': px, 'y': py, 'w': im.width, 'h': im.height, 'ox': ox, 'oy': oy}
    out_png.parent.mkdir(parents=True, exist_ok=True)
    atlas.save(out_png, optimize=True)
    print(f'[atlas] {out_png}: {len(frames)} frames {atlas.width}x{atlas.height} ({out_png.stat().st_size//1024} KB)')
    return frames


def parse_weapons():
    txt = DEC.read_text(errors='replace')
    weapons = []
    cat_map = {
        1: ('melee', 26, 22, 18, 0), 2: ('melee', 42, 20, 22, 0),
        3: ('grenade', 95, 36, 40, 250), 4: ('grenade', 85, 38, 45, 350),
        8: ('pistol', 16, 14, 1, 150), 9: ('pistol', 22, 14, 2, 300), 10: ('pistol', 28, 13, 3, 550), 11: ('pistol', 36, 12, 4, 800),
        15: ('pistol', 18, 14, 1, 0), 16: ('pistol', 24, 13, 2, 250), 17: ('pistol', 30, 12, 3, 500), 18: ('pistol', 42, 12, 4, 850),
        22: ('mg', 14, 5, 1, 450), 23: ('mg', 16, 4, 1, 700), 24: ('mg', 19, 4, 2, 950), 25: ('mg', 22, 4, 3, 1250), 26: ('mg', 28, 3, 6, 1800),
        30: ('bow', 48, 22, 1, 600), 31: ('bow', 68, 20, 4, 1100),
        35: ('shotgun', 20, 20, 4, 900), 36: ('shotgun', 18, 18, 2, 700), 37: ('shotgun', 24, 16, 1, 800), 38: ('shotgun', 28, 16, 5, 1350), 39: ('shotgun', 36, 16, 8, 1900),
        43: ('rocket', 95, 28, 1, 1100), 44: ('rocket', 110, 26, 3, 1500), 45: ('rocket', 128, 25, 5, 2100),
        46: ('mg', 24, 3, 7, 2200), 47: ('mg', 28, 3, 9, 2600), 51: ('mg', 34, 2, 10, 3200),
        52: ('flame', 14, 3, 6, 2000), 53: ('flame', 18, 3, 9, 2500), 54: ('rocket', 145, 24, 11, 3000),
        58: ('rocket', 185, 26, 12, 4000), 59: ('laser', 36, 3, 13, 4500), 60: ('laser', 45, 2, 13, 5500),
    }
    for m in re.finditer(r'weapon_amr\[(\d+)\]\s*=\s*\[(\d+),(\d+),"([^"]+)"\]', txt):
        wid, tier, ammo, name = int(m.group(1)), int(m.group(2)), int(m.group(3)), m.group(4)
        kind, dmg, cd, _, cost = cat_map.get(wid, ('rifle', 22, 10, tier, 500))
        weapons.append({
            'id': wid, 'name': name, 'tier': tier, 'kind': kind,
            'ammo': -1 if ammo > 9999 else ammo,
            'dmg': dmg, 'cd': cd, 'cost': cost,
        })
    return weapons


def main():
    exports = parse_exports(SWF)
    tmp_spr = Path('/tmp/c2_spr')
    tmp_aud = Path('/tmp/c2_aud')
    tmp_ui = Path('/tmp/c2_ui')
    for d in (tmp_spr, tmp_aud, tmp_ui):
        if d.exists(): shutil.rmtree(d)

    # Key sprites mapped to clean ASCII keys
    spr_map = {
        'player1': 'player1', 'player2': 'player2',
        'rifleman': '敌人_步枪兵', 'mg_enemy': '敌人_机枪兵', 'sniper': '敌人_狙击手',
        'samurai': '敌人_日本武士军官', 'cavalry': '敌人_骑兵', 'paratrooper': '敌人_普通士兵_伞',
        'bunker': '敌人_碉堡小兵', 'barrel_soldier': '敌人_油桶士兵', 'sergeant': '敌人_军曹',
        'bandit': '敌人_黄包车强盗', 'croc': '敌人_鳄鱼', 'grenadier': '敌人_窗口手雷兵',
        'patrol_mg': '德军_巡逻机枪兵', 'traitor': '敌人_汉奸',
        'tank1': '德军_坦克1', 'tank2': '德军_坦克2', 'big_tank': '德军_巨型坦克',
        'truck': '敌人_运输卡车', 'jeep': '敌人_吉普车', 'plane': '敌人_运输机',
        'boss1': '敌人_BOSS1', 'boss2': '敌人_BOSS2', 'boss3': '敌人_BOSS3',
        'boss4_1': '敌人_BOSS4_1', 'boss4_2': '敌人_BOSS4_2', 'boss4_3': '敌人_BOSS4_3', 'boss4_4': '敌人_BOSS4_4',
        'boss_warning': 'boss_warning',
        'bullet_e': '敌人_枪械子弹', 'grenade_e': '敌人_手雷', 'rocket_e': '敌人_火箭_子弹', 'laser_e': '敌人_激光束',
        'stage1_bg': 'stage1_bg', 'stage2_bg': 'stage2_bg', 'stage3_bg': 'stage3_bg', 'stage4_bg': 'stage4_bg',
    }
    ids = [exports[v] for v in spr_map.values() if v in exports]
    print(f'[c2] exporting {len(ids)} sprites...')
    ffdec_run(['-selectid', ','.join(str(i) for i in ids), '-format', 'sprite:png', '-export', 'sprite', str(tmp_spr), str(SWF)])

    # Export sounds (only key sounds!)
    print('[c2] exporting sounds...')
    ffdec_run(['-format', 'sound:mp3_wav_flv', '-export', 'sound', str(tmp_aud), str(SWF)])

    # Export frame 1 title screenshot or first few frames for hero portrait banner
    # Use player1 + stage1_bg + dark crimson filter matching Ruffle site-lock!
    atlas_items = []
    stage_dir = OUT / 'assets' / 'stages'
    stage_dir.mkdir(parents=True, exist_ok=True)
    for k, zh in spr_map.items():
        if zh not in exports: continue
        p = find_png(tmp_spr, exports[zh], 1)
        if not p: continue
        if k.startswith('stage'):
            im = Image.open(p).convert('RGBA')
            bb = im.getbbox()
            if bb: im = im.crop(bb)
            # Keep compact crisp background strip
            bg = Image.new('RGB', (max(590, min(1180, im.width)), 400), (48, 36, 32))
            sc = max(bg.width / max(1, im.width), 400 / max(1, im.height))
            nw, nh = int(im.width * sc), int(im.height * sc)
            rs = im.resize((nw, nh), Image.Resampling.LANCZOS)
            crop = rs.crop(((nw - bg.width) // 2, max(0, (nh - 400) // 2), (nw - bg.width) // 2 + bg.width, max(0, (nh - 400) // 2) + 400))
            bg.paste(crop.convert('RGB'), (0, 0), crop.split()[3])
            dst = stage_dir / f'{k}.jpg'
            bg.save(dst, quality=82, optimize=True)
            print(f'[stage] {dst} {bg.size}')
        else:
            maxd = 210 if 'boss' in k or 'tank' in k else (90 if k.startswith(('player', 'rifleman', 'mg_', 'sniper', 'samurai', 'sergeant', 'traitor', 'grenadier', 'patrol', 'barrel')) else 150)
            im, ox, oy = trim_center(Image.open(p), max_dim=maxd)
            if im: atlas_items.append((k, im, ox, oy))

    frames = pack_atlas(atlas_items, OUT / 'assets' / 'atlas.png')

    # Pick & copy key sounds with clean ASCII names
    aud_out = OUT / 'assets' / 'audio'
    aud_out.mkdir(parents=True, exist_ok=True)
    for old in aud_out.glob('*'): old.unlink()
    keep = {
        'bgm1_1': 'bgm1', 'bgm2_1': 'bgm2', 'bgm3_1': 'bgm3', 'bgm4_1': 'bgm4',
        'bgm_win': 'win', 'bgm_lose': 'lose', 'BOSS警报': 'boss_alarm',
        '机枪1': 'mg1', '轻型枪械1': 'pistol', '中型枪械1': 'shotgun', '重型枪械1': 'heavy',
        '坦克射击': 'cannon', '空子弹': 'empty', '手枪上子弹': 'reload', '扔手雷': 'grenade', '小刀出刀': 'knife',
    }
    snd_manifest = {}
    for f in sorted(tmp_aud.iterdir()):
        if not f.is_file() or f.suffix.lower() not in ('.mp3', '.wav'): continue
        base = re.sub(r'^\d+_', '', f.stem)
        for zh, alias in keep.items():
            if base == zh and alias not in snd_manifest:
                dst = aud_out / f'{alias}{f.suffix.lower()}'
                shutil.copy2(f, dst)
                snd_manifest[alias] = dst.name
    print(f'[audio] {len(snd_manifest)} sounds ({sum(p.stat().st_size for p in aud_out.iterdir())//1024} KB)')

    weapons = parse_weapons()
    stages = [
        {'id': 1, 'name': 'STAGE 1 · 东亚战线', 'sub': 'Asia Frontline · Samurai & Bunker', 'bg': 'assets/stages/stage1_bg.jpg?v=1', 'bgm': 'bgm1', 'ground': 336, 'length': 2800,
         'sky': ['#5a392c', '#9c6c4e'], 'boss': {'key': 'boss1', 'name': 'IRON GENERAL', 'hp': 1200},
         'enemies': ['rifleman', 'mg_enemy', 'samurai', 'cavalry', 'paratrooper', 'barrel_soldier']},
        {'id': 2, 'name': 'STAGE 2 · 沦陷港口', 'sub': 'Occupied Docks · Snipers & Trucks', 'bg': 'assets/stages/stage2_bg.jpg?v=1', 'bgm': 'bgm2', 'ground': 336, 'length': 3100,
         'sky': ['#3c4b58', '#83919c'], 'boss': {'key': 'boss2', 'name': 'ARMORED GUNSHIP', 'hp': 1650},
         'enemies': ['rifleman', 'sniper', 'grenadier', 'bandit', 'traitor', 'truck']},
        {'id': 3, 'name': 'STAGE 3 · 热带雨林', 'sub': 'Jungle River · Crocs & Tribal Ambush', 'bg': 'assets/stages/stage3_bg.jpg?v=1', 'bgm': 'bgm3', 'ground': 336, 'length': 3300,
         'sky': ['#2b4c39', '#678d5f'], 'boss': {'key': 'boss3', 'name': 'JUNGLE DREADNOUGHT', 'hp': 2100},
         'enemies': ['croc', 'rifleman', 'patrol_mg', 'sergeant', 'paratrooper', 'mg_enemy']},
        {'id': 4, 'name': 'STAGE 4 · 秘密要塞', 'sub': 'German Fortress · Mega Tank & Laser Boss', 'bg': 'assets/stages/stage4_bg.jpg?v=1', 'bgm': 'bgm4', 'ground': 336, 'length': 3600,
         'sky': ['#3a282c', '#6e4544'], 'boss': {'key': 'boss4_1', 'name': 'PANZER OVERLORD', 'hp': 2800},
         'enemies': ['tank1', 'tank2', 'patrol_mg', 'sniper', 'sergeant', 'big_tank']},
    ]

    data = {
        'width': 590, 'height': 400, 'fps': 35,
        'atlas': {'img': 'assets/atlas.png?v=1', 'frames': frames},
        'weapons': weapons,
        'stages': stages,
    }
    (OUT / 'data').mkdir(parents=True, exist_ok=True)
    (OUT / 'data' / 'commando2_data.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    (OUT / 'data' / 'commando2_sounds.json').write_text(json.dumps(snd_manifest, indent=2))
    print(f'[data] commando2_data.json: {len(weapons)} weapons, {len(stages)} stages')

    # 384x160 preview using stage1 + male & female heroes
    w, h = 384, 160
    cv = Image.new('RGBA', (w, h), (58, 28, 22, 255))
    s1 = stage_dir / 'stage1_bg.jpg'
    if s1.exists():
        bg = Image.open(s1).convert('RGBA').resize((w, h), Image.Resampling.LANCZOS)
        cv.alpha_composite(bg)
    tint = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(tint)
    for y in range(h):
        a = int(max(0, min(200, (y - 50) * 2.0)))
        d.line([(0, y), (w, y)], fill=(18, 12, 10, a))
    d.rectangle([(0, 0), (w, 4)], fill='#d94a38')
    cv = Image.alpha_composite(cv, tint)
    atlas_im = Image.open(OUT / 'assets' / 'atlas.png').convert('RGBA')
    for idx, k in enumerate(['player1', 'player2', 'tank1']):
        fr = frames.get(k)
        if fr:
            c = atlas_im.crop((fr['x'], fr['y'], fr['x']+fr['w'], fr['y']+fr['h']))
            sc = min(84 / c.width, 86 / c.height)
            c = c.resize((max(1, int(c.width*sc)), max(1, int(c.height*sc))), Image.Resampling.LANCZOS)
            cv.alpha_composite(c, (205 + idx * 54, h - c.height - 20))
    d = ImageDraw.Draw(cv)
    try:
        fb = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 22)
        fs = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 10)
    except Exception:
        fb = fs = ImageFont.load_default()
    d.text((14, h - 54), 'COMMANDO 2', fill=(248, 240, 224), font=fb, stroke_width=2, stroke_fill=(18, 10, 8))
    d.text((15, h - 26), '4 CHAPTERS · 36 WEAPONS · 2 HEROES', fill='#f0a83a', font=fs, stroke_width=1, stroke_fill=(18, 10, 8))
    prev = OUT / 'assets' / 'previews' / 'commando2.png'
    prev.parent.mkdir(parents=True, exist_ok=True)
    cv.convert('RGB').save(prev, optimize=True)
    print(f'[preview] {prev}')


if __name__ == '__main__':
    main()
