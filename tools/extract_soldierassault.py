#!/usr/bin/env python3
"""
Extract authentic XML level/weapon data, embedded bitmap backgrounds/sprites,
and audio from /home/antigravity/swfs/士兵突袭.swf (Commando Assault) into games/soldierassault/.
"""
import json
import re
import shutil
import struct
import subprocess
import xml.etree.ElementTree as ET
import zlib
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SWF = Path('/home/antigravity/swfs/士兵突袭.swf')
FFDEC = Path('/home/antigravity/tools/ffdec/ffdec.jar')
OUT = Path('/home/antigravity/classic-swf-arcade/games/soldierassault')


def parse_swf(path: Path):
    data = path.read_bytes()
    body = zlib.decompress(data[8:]) if data[:3] == b'CWS' else data[8:]
    nb = body[0] >> 3
    pos = (5 + 4 * nb + 7) // 8 + 4
    exports = {}
    bindata = {}
    while pos + 2 <= len(body):
        tc = struct.unpack_from('<H', body, pos)[0]; pos += 2
        tag = tc >> 6; ln = tc & 0x3F
        if ln == 0x3F:
            ln = struct.unpack_from('<I', body, pos)[0]; pos += 4
        if tag == 0:
            break
        if tag == 87:
            cid = struct.unpack_from('<H', body, pos)[0]
            bindata[cid] = body[pos + 6:pos + ln]
        elif tag in (56, 76):
            cnt = struct.unpack_from('<H', body, pos)[0]; p = pos + 2
            for _ in range(cnt):
                cid = struct.unpack_from('<H', body, p)[0]; p += 2
                end = body.index(b'\x00', p)
                exports[body[p:end].decode('utf-8', 'replace')] = cid
                p = end + 1
        pos += ln
    return exports, bindata


def ffdec_run(args):
    r = subprocess.run(['java', '-Xmx2g', '-jar', str(FFDEC)] + args, capture_output=True, text=True)
    if r.returncode != 0:
        print('FFDEC err:', r.stderr[-500:])


def parse_level_xml(raw: str):
    raw = re.sub(r'<!--.*?-->', '', raw, flags=re.S).strip()
    root = ET.fromstring(raw)
    lv = root.find('Level')
    if lv is None:
        return {'floors': 1, 'segments': []}
    floors = int(lv.attrib.get('floors', '1'))
    segs = []
    for seg in lv.findall('Segment'):
        pts = [[int(float(p.attrib['x'])), int(float(p.attrib['y']))] for p in seg.findall('Point')]
        if pts:
            segs.append(pts)
    return {'floors': floors, 'segments': segs}


def parse_weapons_xml(raw: str):
    # Handle commented-out block gently by stripping outer <!-- --> only if entire root is commented
    txt = raw.strip()
    if txt.startswith('<!--') and '-->' in txt:
        txt = txt.replace('<!--', '').replace('-->', '')
    weapons = []
    try:
        root = ET.fromstring(txt)
        for w in root.findall('.//Weapon'):
            a = w.attrib
            if 'name' not in a:
                continue
            weapons.append({
                'name': a['name'],
                'damage': int(float(a.get('damage', 12))),
                'clip': int(float(a.get('clipsize', 20))),
                'reload': int(float(a.get('reloadtime', 35))),
                'rof': max(2, int(float(a.get('rateoffire', 8)))),
                'speed': float(a.get('bulletspeed', 16)),
                'ammo': int(float(a.get('maxammo', 0))),
            })
    except Exception as e:
        print('[sa] weaponsXML parse fallback:', e)
    return weapons


def parse_shop_xml(raw: str):
    txt = re.sub(r'<!--.*?-->', '', raw, flags=re.S).strip()
    items = []
    try:
        root = ET.fromstring(txt)
        for cat in root:
            for w in cat.findall('Weapon'):
                a = w.attrib
                items.append({
                    'cat': cat.tag,
                    'name': (a.get('name01', '') + ' ' + a.get('name02', '')).strip(),
                    'dmg': int(float(a.get('damage', 15))),
                    'ammo': int(float(a.get('ammo', 30))),
                    'cost': int(float(a.get('cost', 0))),
                    'level': int(float(a.get('level', 1))),
                    'idx': int(float(a.get('index', len(items)))),
                })
    except Exception as e:
        print('[sa] shopTabXML parse err:', e)
    return items


def parse_allies_xml(raw: str):
    txt = re.sub(r'<!--.*?-->', '', raw, flags=re.S).strip()
    allies = []
    try:
        root = ET.fromstring(txt)
        for al in root.findall('Ally'):
            a = al.attrib
            allies.append({
                'name': a.get('name', 'Ally'),
                'hp': int(float(a.get('health', 120))),
                'dmg': int(float(a.get('damage', 15))),
                'spd': float(a.get('speed', 2.5)),
            })
    except Exception as e:
        print('[sa] alliesXML parse err:', e)
    return allies


def main():
    exports, bindata = parse_swf(SWF)
    tmp_img = Path('/tmp/sa_img')
    tmp_aud = Path('/tmp/sa_aud')
    for d in (tmp_img, tmp_aud):
        if d.exists():
            shutil.rmtree(d)

    # Export key background + sprite images
    img_keys = [
        'src.data.BackgroundData_assault_level01_seg01',
        'src.data.BackgroundData_assault_level01_seg02',
        'src.data.BackgroundData_assault_level02_seg01',
        'src.data.BackgroundData_wave_level01_seg01',
        'src.data.BackgroundData_wave_level02_seg01',
        'src.data.BackgroundData_payload_level02_seg01',
        'src.data.ImageData_mainBackground',
        'src.data.ImageData_playerHead',
        'src.data.ImageData_playerJacketFront',
        'src.data.ImageData_playerLegs',
        'src.data.ImageData_juggernaut',
        'src.data.ImageData_enemySoldier01',
        'src.data.ImageData_enemySoldier02',
        'src.data.ImageData_enemyLargeTank',
        'src.data.ImageData_allySoldier01',
        'src.data.ImageData_allyHumvee',
        'src.data.ImageData_payloadCart',
        'src.data.ImageData_bossTank',
        'src.data.ImageData_bossChopper',
        'src.data.ImageData_playerBaseFront',
        'src.data.ImageData_enemyBaseFront',
    ]
    ids = [exports[k] for k in img_keys if k in exports]
    print(f'[sa] exporting {len(ids)} images...')
    ffdec_run(['-selectid', ','.join(str(i) for i in ids), '-format', 'image:png', '-export', 'image', str(tmp_img), str(SWF)])

    print('[sa] exporting sounds...')
    ffdec_run(['-format', 'sound:mp3_wav_flv', '-export', 'sound', str(tmp_aud), str(SWF)])

    def find_img(cid):
        for p in tmp_img.glob(f'{cid}_*'):
            if p.suffix.lower() in ('.png', '.jpg'):
                return p
        for p in tmp_img.glob(f'{cid}.*'):
            if p.suffix.lower() in ('.png', '.jpg'):
                return p
        return None

    bg_dir = OUT / 'assets' / 'bgs'
    bg_dir.mkdir(parents=True, exist_ok=True)
    bg_map = {}
    for alias, sym in [
        ('assault1', 'src.data.BackgroundData_assault_level01_seg01'),
        ('assault2', 'src.data.BackgroundData_assault_level02_seg01'),
        ('wave1', 'src.data.BackgroundData_wave_level01_seg01'),
        ('wave2', 'src.data.BackgroundData_wave_level02_seg01'),
        ('payload2', 'src.data.BackgroundData_payload_level02_seg01'),
        ('title', 'src.data.ImageData_mainBackground'),
    ]:
        cid = exports.get(sym)
        p = find_img(cid) if cid else None
        if p:
            im = Image.open(p).convert('RGB')
            # Crop cleanly to 680x520 (or keep wide scrolling strip up to 1020x520)
            if im.height > 520:
                sc = 520 / im.height
                im = im.resize((max(680, int(im.width * sc)), 520), Image.Resampling.LANCZOS)
            elif im.height < 520:
                sc = 520 / im.height
                im = im.resize((max(680, int(im.width * sc)), 520), Image.Resampling.LANCZOS)
            if im.width > 1200:
                im = im.crop((0, 0, 1200, 520))
            dst = bg_dir / f'{alias}.jpg'
            im.save(dst, quality=80, optimize=True)
            bg_map[alias] = f'assets/bgs/{alias}.jpg?v=1'
            print(f'[bg] {dst} {im.size} ({dst.stat().st_size//1024} KB)')

    # Copy compact unit/vehicle icon sheets into atlas? Just save crisp standalone PNGs in sprites/
    spr_dir = OUT / 'assets' / 'sprites'
    spr_dir.mkdir(parents=True, exist_ok=True)
    spr_map = {}
    for alias, sym in [
        ('player_head', 'src.data.ImageData_playerHead'),
        ('player_body', 'src.data.ImageData_playerJacketFront'),
        ('juggernaut', 'src.data.ImageData_juggernaut'),
        ('enemy1', 'src.data.ImageData_enemySoldier01'),
        ('enemy2', 'src.data.ImageData_enemySoldier02'),
        ('ally1', 'src.data.ImageData_allySoldier01'),
        ('payload_cart', 'src.data.ImageData_payloadCart'),
        ('humvee', 'src.data.ImageData_allyHumvee'),
        ('boss_tank', 'src.data.ImageData_bossTank'),
        ('boss_chopper', 'src.data.ImageData_bossChopper'),
        ('base_ally', 'src.data.ImageData_playerBaseFront'),
        ('base_enemy', 'src.data.ImageData_enemyBaseFront'),
    ]:
        cid = exports.get(sym)
        p = find_img(cid) if cid else None
        if p:
            im = Image.open(p).convert('RGBA')
            # Keep compact
            if max(im.width, im.height) > 512:
                sc = 512 / max(im.width, im.height)
                im = im.resize((max(1, int(im.width * sc)), max(1, int(im.height * sc))), Image.Resampling.LANCZOS)
            dst = spr_dir / f'{alias}.png'
            im.save(dst, optimize=True)
            spr_map[alias] = {'src': f'assets/sprites/{alias}.png?v=1', 'w': im.width, 'h': im.height}
            print(f'[spr] {dst} {im.size}')

    # Audio
    aud_out = OUT / 'assets' / 'audio'
    aud_out.mkdir(parents=True, exist_ok=True)
    for old in aud_out.glob('*'):
        old.unlink()
    keep = {
        'menuBGM': 'bgm_menu', 'jungleBGM': 'bgm_jungle', 'docksBGM': 'bgm_docks', 'airportBGM': 'bgm_airport',
        'bossAlert': 'boss_alert', 'chopper': 'chopper', 'flamethrower': 'flame',
        'SoundData_pistol': 'pistol', 'SoundData_smg': 'smg', 'SoundData_rifle': 'rifle',
        'SoundData_shotgun': 'shotgun', 'SoundData_grenade': 'grenade', 'SoundData_grenadeLauncher': 'gl',
        'SoundData_explosion': 'explosion', 'SoundData_missile': 'missile', 'SoundData_emp': 'emp',
        'SoundData_landmine': 'mine', 'SoundData_turret': 'turret', 'SoundData_blade': 'blade',
        'SoundData_ammoPickup': 'ammo', 'SoundData_healthPickup': 'health',
        'SoundData_purchase': 'buy', 'SoundData_victory': 'victory', 'SoundData_fail': 'fail',
        'SoundData_playerDamage01': 'hurt', 'SoundData_soldierDeath01': 'kill', 'SoundData_pause': 'pause',
    }
    snd_map = {}
    for f in sorted(tmp_aud.iterdir()):
        if not f.is_file() or f.suffix.lower() not in ('.mp3', '.wav'):
            continue
        base = re.sub(r'^\d+_', '', f.stem)
        clean = base.replace('src.data.', '')
        alias = keep.get(clean)
        if alias and alias not in snd_map:
            dst = aud_out / f'{alias}{f.suffix.lower()}'
            shutil.copy2(f, dst)
            snd_map[alias] = dst.name
    print(f'[audio] {len(snd_map)} sounds ({sum(p.stat().st_size for p in aud_out.iterdir())//1024} KB)')

    def xml_str(sym):
        cid = exports.get(sym)
        if cid and cid in bindata:
            return bindata[cid].decode('utf-8', 'replace')
        return ''

    levels = [
        {'id': 'assault1', 'mode': 'assault', 'name': 'Jungle Assault', 'bg': 'assault1', 'bgm': 'bgm_jungle', **parse_level_xml(xml_str('src.data.XMLData_assault_level01'))},
        {'id': 'assault2', 'mode': 'assault', 'name': 'Docks Stronghold', 'bg': 'assault2', 'bgm': 'bgm_docks', **parse_level_xml(xml_str('src.data.XMLData_assault_level02'))},
        {'id': 'wave1', 'mode': 'wave', 'name': 'Outpost Siege', 'bg': 'wave1', 'bgm': 'bgm_jungle', **parse_level_xml(xml_str('src.data.XMLData_wave_level01'))},
        {'id': 'wave2', 'mode': 'wave', 'name': 'Airfield Defense', 'bg': 'wave2', 'bgm': 'bgm_airport', **parse_level_xml(xml_str('src.data.XMLData_wave_level02'))},
        {'id': 'payload1', 'mode': 'payload', 'name': 'Canyon Payload', 'bg': 'assault1', 'bgm': 'bgm_docks', **parse_level_xml(xml_str('src.data.XMLData_payload_level01'))},
        {'id': 'payload2', 'mode': 'payload', 'name': 'Runway Payload', 'bg': 'payload2', 'bgm': 'bgm_airport', **parse_level_xml(xml_str('src.data.XMLData_payload_level02'))},
    ]
    weapons = parse_weapons_xml(xml_str('src.data.XMLData_weaponsXML'))
    shop = parse_shop_xml(xml_str('src.data.XMLData_shopTabXML'))
    allies = parse_allies_xml(xml_str('src.data.XMLData_alliesXML'))
    if not shop:
        shop = [
            {'cat': 'Primary', 'name': 'M4 CARBINE', 'dmg': 18, 'ammo': 90, 'cost': 0, 'level': 1, 'idx': 0},
            {'cat': 'Primary', 'name': 'MP5 SMG', 'dmg': 12, 'ammo': 160, 'cost': 400, 'level': 1, 'idx': 1},
            {'cat': 'Heavy', 'name': 'SHOTGUN', 'dmg': 36, 'ammo': 32, 'cost': 650, 'level': 2, 'idx': 2},
            {'cat': 'Heavy', 'name': 'ROCKET LAUNCHER', 'dmg': 95, 'ammo': 12, 'cost': 1200, 'level': 3, 'idx': 3},
            {'cat': 'Explosive', 'name': 'HAND GRENADE', 'dmg': 80, 'ammo': 6, 'cost': 0, 'level': 1, 'idx': 4},
        ]

    data = {
        'width': 680, 'height': 520, 'fps': 30,
        'bgs': bg_map,
        'sprites': spr_map,
        'levels': levels,
        'weapons': weapons[:30],
        'shop': shop,
        'allies': allies[:8],
    }
    (OUT / 'data').mkdir(parents=True, exist_ok=True)
    (OUT / 'data' / 'soldierassault_data.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    (OUT / 'data' / 'soldierassault_sounds.json').write_text(json.dumps(snd_map, indent=2))
    print(f'[data] levels={len(levels)} weapons={len(weapons)} shop={len(shop)} allies={len(allies)}')

    # Preview 384x160
    w, h = 384, 160
    cv = Image.new('RGBA', (w, h), (42, 48, 38, 255))
    tpath = bg_dir / 'title.jpg'
    apath = bg_dir / 'assault1.jpg'
    use_bg = tpath if tpath.exists() else apath
    if use_bg.exists():
        im = Image.open(use_bg).convert('RGBA')
        sc = max(w / im.width, h / im.height)
        rs = im.resize((int(im.width * sc), int(im.height * sc)), Image.Resampling.LANCZOS)
        cv.alpha_composite(rs.crop(((rs.width - w) // 2, (rs.height - h) // 2, (rs.width - w) // 2 + w, (rs.height - h) // 2 + h)))
    vig = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    vd = ImageDraw.Draw(vig)
    for y in range(h):
        a = int(max(0, min(205, (y - 45) * 2.1)))
        vd.line([(0, y), (w, y)], fill=(12, 16, 12, a))
    vd.rectangle([(0, 0), (w, 4)], fill='#e8a234')
    cv = Image.alpha_composite(cv, vig)
    d = ImageDraw.Draw(cv)
    try:
        fb = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 20)
        fs = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 10)
    except Exception:
        fb = fs = ImageFont.load_default()
    d.text((14, h - 54), 'COMMANDO ASSAULT', fill=(248, 244, 232), font=fb, stroke_width=2, stroke_fill=(12, 14, 12))
    d.text((15, h - 26), 'ASSAULT · WAVE · PAYLOAD · 6 MAPS', fill='#f2b84b', font=fs, stroke_width=1, stroke_fill=(12, 14, 12))
    prev = OUT / 'assets' / 'previews' / 'soldierassault.png'
    prev.parent.mkdir(parents=True, exist_ok=True)
    cv.convert('RGB').save(prev, optimize=True)
    print(f'[preview] {prev}')


if __name__ == '__main__':
    main()
