#!/usr/bin/env python3
"""
Extract authentic sprites, map artwork, audio, and GameData stats
from /home/antigravity/swfs/坦克战队.swf (Minions / Tank Squad) into games/tanksquad/.
"""
import json
import re
import shutil
import struct
import subprocess
import zlib
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SWF = Path('/home/antigravity/swfs/坦克战队.swf')
GAMEDATA = Path('/home/antigravity/decompiled/tank_squad/scripts/__Packages/GameData.as')
FFDEC = Path('/home/antigravity/tools/ffdec/ffdec.jar')
OUT = Path('/home/antigravity/classic-swf-arcade/games/tanksquad')


def parse_exports(path: Path):
    data = path.read_bytes()
    body = zlib.decompress(data[8:]) if data[:3] == b'CWS' else data[8:]
    nb = body[0] >> 3
    pos = (5 + 4 * nb + 7) // 8 + 4
    exports = {}
    while pos + 2 <= len(body):
        tc = struct.unpack_from('<H', body, pos)[0]; pos += 2
        tag = tc >> 6; ln = tc & 0x3F
        if ln == 0x3F:
            ln = struct.unpack_from('<I', body, pos)[0]; pos += 4
        if tag == 0:
            break
        if tag in (56, 76):
            cnt = struct.unpack_from('<H', body, pos)[0]; p = pos + 2
            for _ in range(cnt):
                cid = struct.unpack_from('<H', body, p)[0]; p += 2
                end = body.index(b'\x00', p)
                exports[body[p:end].decode('utf-8', 'replace')] = cid
                p = end + 1
        pos += ln
    return exports


def ffdec_run(args):
    r = subprocess.run(['java', '-Xmx2g', '-jar', str(FFDEC)] + args, capture_output=True, text=True)
    if r.returncode != 0:
        print('FFDEC err:', r.stderr[-600:])


def find_frame_png(root: Path, cid: int, frame=1):
    for d in [root / f'DefineSprite_{cid}', *root.glob(f'DefineSprite_{cid}_*')]:
        if d.exists():
            p = d / f'{frame}.png'
            if p.exists():
                return p
            pngs = sorted([x for x in d.glob('*.png') if x.stem.isdigit()], key=lambda x: int(x.stem))
            if pngs:
                return pngs[0]
    return None


def main():
    exports = parse_exports(SWF)
    tmp_spr = Path('/tmp/ts_spr')
    tmp_aud = Path('/tmp/ts_aud')
    for d in (tmp_spr, tmp_aud):
        if d.exists():
            shutil.rmtree(d)

    spr_names = ['HeroUnitMC', 'SpawnUnitMC', 'Tower', 'TowerBase', 'gfxCraterSmall', 'gfxCraterLarge',
                 'map1-blue1', 'map1-blue2', 'map1-blue3', 'map1-blue4', 'map2']
    ids = [exports[n] for n in spr_names if n in exports]
    print(f'[ts] exporting {len(ids)} sprites...')
    ffdec_run(['-selectid', ','.join(str(i) for i in ids), '-format', 'sprite:png', '-export', 'sprite', str(tmp_spr), str(SWF)])

    print('[ts] exporting sounds...')
    ffdec_run(['-format', 'sound:mp3_wav_flv', '-export', 'sound', str(tmp_aud), str(SWF)])

    # Check HeroUnitMC frames and pack clean atlas
    atlas_items = []
    hero_cid = exports.get('HeroUnitMC')
    hero_dir = next((d for d in [tmp_spr / f'DefineSprite_{hero_cid}', *tmp_spr.glob(f'DefineSprite_{hero_cid}_*')] if d.exists()), None)
    if hero_dir:
        pngs = sorted([p for p in hero_dir.glob('*.png') if p.stem.isdigit()], key=lambda x: int(x.stem))
        print(f'[ts] HeroUnitMC frames: {len(pngs)}')
        for p in pngs[:32]:
            im = Image.open(p).convert('RGBA')
            bb = im.getbbox()
            if not bb:
                continue
            c = im.crop(bb)
            if max(c.width, c.height) > 76:
                sc = 76 / max(c.width, c.height)
                c = c.resize((max(1, int(c.width * sc)), max(1, int(c.height * sc))), Image.Resampling.LANCZOS)
            atlas_items.append((f'hero_f{p.stem}', c))

    for key in ['SpawnUnitMC', 'Tower', 'TowerBase', 'gfxCraterSmall', 'gfxCraterLarge']:
        cid = exports.get(key)
        if not cid:
            continue
        p = find_frame_png(tmp_spr, cid, 1)
        if p:
            im = Image.open(p).convert('RGBA')
            bb = im.getbbox()
            if bb:
                c = im.crop(bb)
                maxd = 88 if 'Tower' in key else 48
                if max(c.width, c.height) > maxd:
                    sc = maxd / max(c.width, c.height)
                    c = c.resize((max(1, int(c.width * sc)), max(1, int(c.height * sc))), Image.Resampling.LANCZOS)
                atlas_items.append((key, c))

    # Pack atlas
    pad = 4; max_w = 1024; x = pad; y = pad; rh = 0; used_w = 0; placed = []
    atlas_items.sort(key=lambda t: t[1].height, reverse=True)
    for k, im in atlas_items:
        if x + im.width + pad > max_w and x > pad:
            x = pad; y += rh + pad; rh = 0
        placed.append((k, im, x, y))
        x += im.width + pad; used_w = max(used_w, x); rh = max(rh, im.height)
    atlas = Image.new('RGBA', (max(64, used_w), max(64, y + rh + pad)), (0, 0, 0, 0))
    frames = {}
    for k, im, px, py in placed:
        atlas.alpha_composite(im, (px, py))
        frames[k] = {'x': px, 'y': py, 'w': im.width, 'h': im.height}
    (OUT / 'assets').mkdir(parents=True, exist_ok=True)
    atlas_path = OUT / 'assets' / 'atlas.png'
    atlas.save(atlas_path, optimize=True)
    print(f'[atlas] {atlas_path}: {len(frames)} frames {atlas.size}')

    # Export map thumbnail / tile texture
    maps_out = OUT / 'assets' / 'maps'
    maps_out.mkdir(parents=True, exist_ok=True)
    for mn in ['map2', 'map1-blue1']:
        cid = exports.get(mn)
        if cid:
            p = find_frame_png(tmp_spr, cid, 1)
            if p:
                im = Image.open(p).convert('RGB')
                if im.width > 900:
                    sc = 900 / im.width
                    im = im.resize((900, max(1, int(im.height * sc))), Image.Resampling.LANCZOS)
                dst = maps_out / f'{mn}.jpg'
                im.save(dst, quality=80, optimize=True)
                print(f'[map] {dst} {im.size}')

    # Copy key audio
    aud_out = OUT / 'assets' / 'audio'
    aud_out.mkdir(parents=True, exist_ok=True)
    for old in aud_out.glob('*'):
        old.unlink()
    keep = {
        'M_Menu.wav': 'bgm_menu', 'M_Lobby.wav': 'bgm_lobby', 'M_Ending.wav': 'bgm_end',
        'cannon_1.wav': 'cannon1', 'cannon_2.wav': 'cannon2', 'cannon_3.wav': 'cannon3',
        'big_cannon.wav': 'big_cannon', 'tower_cannon.wav': 'tower_cannon',
        'tower_destroyed.wav': 'tower_down', 'base_destroyed.wav': 'base_down',
        'unit_destroyed.wav': 'unit_down', 'unit_respawn.wav': 'respawn',
        'unit_upgrade.wav': 'upgrade', 'level_up.wav': 'level_up',
        'small_explosion.wav': 'explode', 'missile_launch.wav': 'missile',
        'laser.wav': 'laser', 'EMP_activation.wav': 'emp', 'smoke_activation.wav': 'smoke',
        'boost_activation.wav': 'boost', 'shield_activation.wav': 'shield',
        'heal_activation.wav': 'heal', 'group_heal_activation.wav': 'group_heal',
        'teleport_activation.wav': 'teleport', 'warning_siren.wav': 'siren',
        'button_click.wav': 'click', 'grenade_launch.wav': 'grenade',
    }
    snd_map = {}
    for f in sorted(tmp_aud.iterdir()):
        if not f.is_file() or f.suffix.lower() not in ('.mp3', '.wav'):
            continue
        base = re.sub(r'^\d+_', '', f.stem)
        alias = keep.get(base) or keep.get(f'{base}.wav')
        if alias and alias not in snd_map:
            dst = aud_out / f'{alias}{f.suffix.lower()}'
            shutil.copy2(f, dst)
            snd_map[alias] = dst.name
    print(f'[audio] {len(snd_map)} sounds ({sum(p.stat().st_size for p in aud_out.iterdir())//1024} KB)')

    # Build authentic GameData JSON (from decompiled tank_squad/scripts/__Packages/GameData.as)
    heroes = [
        {'id': 'shouty', 'name': 'Shouty', 'role': 'Assault', 'hp': 150, 'armor': 4, 'spd': 1.0, 'range': 11, 'dmg': 12, 'rate': 1.5, 'vis': 11, 'size': 2, 'color': '#d9532f', 'skills': ['smoke', 'apshells', 'nitro']},
        {'id': 'sneaky', 'name': 'Sneaky', 'role': 'Skirmisher', 'hp': 150, 'armor': 5, 'spd': 1.12, 'range': 6.5, 'dmg': 20, 'rate': 0.75, 'vis': 10, 'size': 1, 'color': '#3b9fc9', 'skills': ['invis', 'emp', 'nitro']},
        {'id': 'splodge', 'name': 'Splodge', 'role': 'Heavy Tank', 'hp': 250, 'armor': 6, 'spd': 0.92, 'range': 8.5, 'dmg': 15, 'rate': 1.0, 'vis': 11, 'size': 3, 'color': '#5da846', 'skills': ['armor', 'glue', 'frenzy']},
        {'id': 'stinger', 'name': 'Stinger', 'role': 'Artillery', 'hp': 150, 'armor': 3, 'spd': 0.96, 'range': 10.5, 'dmg': 12, 'rate': 1.1, 'vis': 11, 'size': 2, 'color': '#e0a82e', 'skills': ['missile', 'sight', 'heshells']},
        {'id': 'basher', 'name': 'Basher', 'role': 'Dual Cannon', 'hp': 190, 'armor': 5, 'spd': 1.02, 'range': 8.5, 'dmg': 25, 'rate': 1.0, 'vis': 10, 'size': 3, 'color': '#e07b2b', 'skills': ['emp', 'exo', 'heshells']},
        {'id': 'doc', 'name': 'Doc', 'role': 'Support', 'hp': 200, 'armor': 4, 'spd': 0.96, 'range': 10, 'dmg': 10, 'rate': 0.75, 'vis': 11, 'size': 3, 'color': '#2fb59b', 'skills': ['heal', 'nanobots', 'frenzy']},
        {'id': 'cutter', 'name': 'Cutter', 'role': 'Saw Brawler', 'hp': 200, 'armor': 5, 'spd': 1.12, 'range': 3.5, 'dmg': 20, 'rate': 1.0, 'vis': 11, 'size': 3, 'color': '#c9382e', 'skills': ['sap', 'engine', 'frenzy']},
        {'id': 'dash', 'name': 'Dash', 'role': 'Sniper', 'hp': 125, 'armor': 5, 'spd': 1.1, 'range': 10.5, 'dmg': 20, 'rate': 1.3, 'vis': 11, 'size': 3, 'color': '#56b4d3', 'skills': ['teleport', 'apshells', 'sight']},
    ]
    skills = {
        'smoke': {'name': 'Smoke', 'type': 'active', 'cd': 15, 'dur': 3, 'desc': '烟雾隐蔽降低敌方视野'},
        'apshells': {'name': 'AP Shells', 'type': 'active', 'cd': 20, 'dur': 5, 'desc': '穿甲弹无视敌方护甲'},
        'nitro': {'name': 'Nitro', 'type': 'active', 'cd': 5, 'dur': 2.0, 'desc': '氮气加速并提升炮击伤害'},
        'emp': {'name': 'EMP', 'type': 'active', 'cd': 12, 'dur': 2.2, 'desc': '电磁脉冲眩晕周边敌军'},
        'frenzy': {'name': 'Frenzy', 'type': 'active', 'cd': 24, 'dur': 3.0, 'desc': '狂热大幅提高射速'},
        'invis': {'name': 'Cloak', 'type': 'active', 'cd': 16, 'dur': 3.5, 'desc': '光学迷彩隐身突袭'},
        'glue': {'name': 'Glue Bomb', 'type': 'active', 'cd': 14, 'dur': 3.0, 'desc': '粘液减速范围敌军'},
        'missile': {'name': 'Missile', 'type': 'active', 'cd': 10, 'dur': 0, 'desc': '发射高爆溅射导弹'},
        'heal': {'name': 'Repair', 'type': 'active', 'cd': 14, 'dur': 0, 'desc': '团队纳米修复生命值'},
        'teleport': {'name': 'Blink', 'type': 'active', 'cd': 12, 'dur': 0, 'desc': '短距传送突进或撤离'},
        'armor': {'name': 'Armor', 'type': 'passive', 'cd': 0, 'dur': 0, 'desc': '永久提升坦克护甲'},
        'sight': {'name': 'Sight', 'type': 'passive', 'cd': 0, 'dur': 0, 'desc': '永久扩大视野与射程'},
        'heshells': {'name': 'HE Shells', 'type': 'passive', 'cd': 0, 'dur': 0, 'desc': '永久提升炮弹伤害'},
        'exo': {'name': 'Exo', 'type': 'passive', 'cd': 0, 'dur': 0, 'desc': '强化装甲与机动速度'},
        'nanobots': {'name': 'Nanobots', 'type': 'passive', 'cd': 0, 'dur': 0, 'desc': '每秒持续自动维修'},
        'sap': {'name': 'Energy Sap', 'type': 'passive', 'cd': 0, 'dur': 0, 'desc': '攻击吸血修复自身'},
        'engine': {'name': 'Engine', 'type': 'passive', 'cd': 0, 'dur': 0, 'desc': '永久提升移动速度'},
    }
    data = {
        'width': 700, 'height': 500, 'fps': 40,
        'atlas': {'img': 'assets/atlas.png?v=1', 'frames': frames},
        'base': {'hp': 1000, 'armor': 10, 'range': 13, 'dmg': 40, 'rate': 1.25},
        'tower': {'hp': 400, 'armor': 10, 'range': 12, 'dmg': 30, 'rate': 1.25},
        'minions': [
            {'id': 'normal', 'name': 'Normal Minion', 'hp': 100, 'dmg': 5, 'range': 2.2, 'rate': 1.5, 'spd': 1.0},
            {'id': 'canon', 'name': 'Canon Minion', 'hp': 140, 'dmg': 6, 'range': 10, 'rate': 0.5, 'spd': 0.7},
            {'id': 'rocket', 'name': 'Rocket Minion', 'hp': 200, 'dmg': 15, 'range': 10, 'rate': 2.0, 'spd': 0.7},
        ],
        'heroes': heroes,
        'skills': skills,
    }
    (OUT / 'data').mkdir(parents=True, exist_ok=True)
    (OUT / 'data' / 'tanksquad_data.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    (OUT / 'data' / 'tanksquad_sounds.json').write_text(json.dumps(snd_map, indent=2))
    print('[data] tanksquad_data.json written')

    # Preview 384x160
    w, h = 384, 160
    cv = Image.new('RGBA', (w, h), (38, 52, 38, 255))
    d = ImageDraw.Draw(cv)
    for gx in range(0, w, 24):
        d.line([(gx, 0), (gx, h)], fill=(48, 66, 48, 255))
    for gy in range(0, h, 24):
        d.line([(0, gy), (w, gy)], fill=(48, 66, 48, 255))
    d.line([(0, h - 18), (w, 18)], fill=(122, 108, 78, 255), width=26)
    d.line([(0, h - 18), (w, 18)], fill=(96, 84, 58, 255), width=18)
    # Draw stylized top-down tanks + overlay towers/sprites from atlas
    for idx, (cx, cy, col) in enumerate([(225, 100, '#3b9fc9'), (275, 72, '#e0a82e'), (328, 48, '#d9532f')]):
        d.ellipse([(cx - 24, cy - 24), (cx + 24, cy + 24)], outline=(240, 210, 120, 90), width=1)
        d.rectangle([(cx - 14, cy - 11), (cx + 14, cy + 11)], fill='#1f2622', outline='#0d110e', width=2)
        d.rounded_rectangle([(cx - 11, cy - 8), (cx + 11, cy + 8)], radius=3, fill=col, outline='#111512', width=2)
        d.line([(cx, cy), (cx + 18, cy - 10)], fill='#141815', width=6)
        d.line([(cx, cy), (cx + 17, cy - 9)], fill='#d8dfd4', width=3)
        d.ellipse([(cx - 5, cy - 5), (cx + 5, cy + 5)], fill='#f4f0e4', outline='#111512', width=1)
    # Composite real Tower sprite if extracted
    tw_fr = frames.get('Tower')
    if tw_fr:
        c = atlas.crop((tw_fr['x'], tw_fr['y'], tw_fr['x'] + tw_fr['w'], tw_fr['y'] + tw_fr['h']))
        sc = min(68 / c.width, 68 / c.height)
        c = c.resize((max(1, int(c.width * sc)), max(1, int(c.height * sc))), Image.Resampling.LANCZOS)
        cv.alpha_composite(c, (310, 92))
    vig = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    vd = ImageDraw.Draw(vig)
    for y in range(h):
        a = int(max(0, min(195, (y - 60) * 2.1)))
        vd.line([(0, y), (w, y)], fill=(12, 18, 14, a))
    vd.rectangle([(0, 0), (w, 4)], fill='#d4a63d')
    cv = Image.alpha_composite(cv, vig)
    d = ImageDraw.Draw(cv)
    try:
        fb = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 22)
        fs = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 10)
    except Exception:
        fb = fs = ImageFont.load_default()
    d.text((14, h - 56), 'TANK SQUAD', fill=(246, 242, 226), font=fb, stroke_width=2, stroke_fill=(14, 18, 14))
    d.text((15, h - 26), '8 HEROES · 3v3 MOBA · TOWERS & SKILLS', fill='#e5b84b', font=fs, stroke_width=1, stroke_fill=(14, 18, 14))
    prev = OUT / 'assets' / 'previews' / 'tanksquad.png'
    prev.parent.mkdir(parents=True, exist_ok=True)
    cv.convert('RGB').save(prev, optimize=True)
    print(f'[preview] {prev}')


if __name__ == '__main__':
    main()
