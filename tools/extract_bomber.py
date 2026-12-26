#!/usr/bin/env python3
"""
Extract authentic sprites, backgrounds, sounds, aircraft/weapon catalogs,
mission tables (LEVELS), and medal definitions from:
  - /tmp/bomber1_inner.swf (Bomber at War 1)
  - /home/antigravity/swfs/轰炸机战争2.swf (Bomber at War 2)

Outputs under /home/antigravity/classic-swf-arcade/games/bomber/
Supports --skip-ffdec, --skip-audio, --only b1|b2.
"""
import argparse
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import zlib
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ARCADE = Path('/home/antigravity/classic-swf-arcade')
OUT = ARCADE / 'games' / 'bomber'
FFDEC = Path('/home/antigravity/tools/ffdec/ffdec.jar')

B1_SWF = Path('/tmp/bomber1_inner.swf')
B2_SWF = Path('/home/antigravity/swfs/轰炸机战争2.swf')
B1_DEC = Path('/home/antigravity/decompiled/bomber1_inner/scripts')
B2_DEC = Path('/home/antigravity/decompiled/bomber2/scripts')


def parse_swf_exports(path: Path):
    data = path.read_bytes()
    body = zlib.decompress(data[8:]) if data[:3] == b'CWS' else data[8:]
    nbits = body[0] >> 3
    pos = (5 + 4 * nbits + 7) // 8 + 4
    exports = {}
    sprites = {}
    while pos < len(body):
        tc = struct.unpack_from('<H', body, pos)[0]
        pos += 2
        tag = tc >> 6
        length = tc & 0x3F
        if length == 0x3F:
            length = struct.unpack_from('<I', body, pos)[0]
            pos += 4
        if tag == 0:
            break
        if tag == 39:
            cid = struct.unpack_from('<H', body, pos)[0]
            fc = struct.unpack_from('<H', body, pos + 2)[0]
            sprites[cid] = fc
        elif tag == 56:
            count = struct.unpack_from('<H', body, pos)[0]
            p = pos + 2
            for _ in range(count):
                cid = struct.unpack_from('<H', body, p)[0]
                p += 2
                end = body.index(b'\x00', p)
                name = body[p:end].decode('utf-8', 'replace')
                p = end + 1
                exports[name] = cid
        pos += length
    return exports, sprites


def run_ffdec(swf: Path, export_type: str, out_dir: Path, select_ids=None, zoom=1.0, frame_limit=None):
    out_dir.mkdir(parents=True, exist_ok=True)
    cmd = ['java', '-Xmx2g', '-jar', str(FFDEC)]
    if zoom != 1.0:
        cmd += ['-zoom', str(zoom)]
    if select_ids:
        cmd += ['-selectid', ','.join(str(x) for x in select_ids)]
    if export_type == 'sprite':
        cmd += ['-format', 'sprite:png']
    elif export_type == 'sound':
        cmd += ['-format', 'sound:mp3_wav_flv']
    cmd += ['-export', export_type, str(out_dir), str(swf)]
    print(f'[ffdec] {swf.name} -> {export_type} ({len(select_ids) if select_ids else "all"} ids)')
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print('FFDEC stderr:', r.stderr[-800:])
    return r.returncode == 0


def trim_and_center(img: Image.Image):
    """Trim transparent margins while returning (cropped_img, ox, oy) relative to original center."""
    img = img.convert('RGBA')
    w, h = img.size
    bbox = img.getbbox()
    if not bbox:
        return None, 0, 0
    cx, cy = w / 2.0, h / 2.0
    crop = img.crop(bbox)
    ox = cx - bbox[0]
    oy = cy - bbox[1]
    return crop, round(ox, 1), round(oy, 1)


def find_sprite_png(root: Path, cid: int, frame=1):
    d = root / f'DefineSprite_{cid}'
    if not d.exists():
        # Match DefineSprite_{cid}_*
        matches = list(root.glob(f'DefineSprite_{cid}_*'))
        if not matches:
            return None
        d = matches[0]
    p = d / f'{frame}.png'
    if p.exists():
        return p
    pngs = sorted(d.glob('*.png'), key=lambda x: int(x.stem) if x.stem.isdigit() else 9999)
    return pngs[0] if pngs else None


def pack_atlas(items, out_png: Path, max_w=2048, pad=3):
    """items: list of (key, PIL.Image, ox, oy). Returns dict of frames."""
    items = [it for it in items if it[1] is not None and it[1].width > 0 and it[1].height > 0]
    items.sort(key=lambda t: t[1].height, reverse=True)
    x = pad
    y = pad
    row_h = 0
    placed = []
    used_w = 0
    for key, im, ox, oy in items:
        if x + im.width + pad > max_w and x > pad:
            x = pad
            y += row_h + pad
            row_h = 0
        placed.append((key, im, x, y, ox, oy))
        x += im.width + pad
        used_w = max(used_w, x)
        row_h = max(row_h, im.height)
    total_h = y + row_h + pad
    atlas = Image.new('RGBA', (max(64, used_w), max(64, total_h)), (0, 0, 0, 0))
    frames = {}
    for key, im, px, py, ox, oy in placed:
        atlas.paste(im, (px, py))
        frames[key] = {'x': px, 'y': py, 'w': im.width, 'h': im.height, 'ox': ox, 'oy': oy}
    out_png.parent.mkdir(parents=True, exist_ok=True)
    atlas.save(out_png, optimize=True)
    print(f'[atlas] {out_png}: {len(frames)} frames, {atlas.width}x{atlas.height}, {out_png.stat().st_size // 1024} KB')
    return frames


def parse_items_as(path: Path):
    txt = path.read_text(errors='replace')
    names = dict(re.findall(r'Item_NAME_(\d+)\s*=\s*"([^"]+)"', txt))
    costs = dict(re.findall(r'ItemCost_(\d+)\s*=\s*(\d+)', txt))
    types = dict(re.findall(r'Item_TYPE_(\d+)\s*=\s*(\d+)', txt))
    items = {}
    for k in sorted(names.keys(), key=int):
        ki = int(k)
        def g(pat):
            m = re.search(pat.format(k=k), txt)
            return m.group(1) if m else ''
        def gn(pat):
            s = g(pat)
            try:
                return float(s) if '.' in s else int(s)
            except Exception:
                return 0
        items[ki] = {
            'id': ki,
            'name': names[k],
            'cost': int(costs.get(k, 0)),
            'type': int(types.get(k, 1)),
            'aName': g(r'Item_Parem_A_Name_{k}\s*=\s*"([^"]+)"'),
            'aVal': gn(r'Item_Parem_A_VAR_{k}\s*=\s*([0-9.]+)'),
            'bName': g(r'Item_Parem_B_Name_{k}\s*=\s*"([^"]+)"'),
            'bVal': gn(r'Item_Parem_B_VAR_{k}\s*=\s*([0-9.]+)'),
            'cName': g(r'Item_Parem_C_Name_{k}\s*=\s*"([^"]+)"'),
            'cVal': gn(r'Item_Parem_C_VAR_{k}\s*=\s*([0-9.]+)'),
        }
    return items


def parse_medals_as(path: Path):
    txt = path.read_text(errors='replace')
    cnt_m = re.search(r'ACH_STATUS_COUNT\s*=\s*Array\(([^)]+)\)', txt)
    prc_m = re.search(r'ACH_STATUS_PRICE\s*=\s*Array\(([^)]+)\)', txt)
    counts = [int(x.strip()) for x in cnt_m.group(1).split(',')] if cnt_m else []
    prices = [int(x.strip()) for x in prc_m.group(1).split(',')] if prc_m else []
    medals = []
    for i in range(1, 26):
        m = re.search(rf'MDiscr_{i}\s*=\s*"([^"]*(?:\\"[^"]*)*)"', txt)
        raw = m.group(1) if m else f'Medal #{i}'
        # Resolve string concatenation expressions for clean display
        raw_clean = re.sub(r'"\s*\+\s*ACH_STATUS_COUNT\[(\d+)\]\s*\+\s*"', lambda mm: str(counts[int(mm.group(1))]) if int(mm.group(1)) < len(counts) else '', raw)
        raw_clean = re.sub(r'"\s*\+\s*ACH_STATUS_PRICE\[(\d+)\]\s*\+\s*"', lambda mm: str(prices[int(mm.group(1))]) if int(mm.group(1)) < len(prices) else '', raw_clean)
        raw_clean = re.sub(r'<[^>]+>', '', raw_clean).replace('\\r', ' ').replace("\\'", "'").strip()
        # Split title vs desc
        parts = [p.strip() for p in re.split(r'\s{2,}', raw_clean) if p.strip()]
        title = parts[0] if parts else f'MEDAL #{i}'
        desc = ' · '.join(parts[1:]) if len(parts) > 1 else ''
        medals.append({
            'id': i,
            'title': title,
            'desc': desc,
            'target': counts[i - 1] if i - 1 < len(counts) else 1,
            'bonus': prices[i - 1] if i - 1 < len(prices) else 500,
        })
    return medals


def parse_levels_as(world_path: Path, frame9_path: Path, max_lv: int, is_b2: bool):
    wtxt = world_path.read_text(errors='replace')
    ftxt = frame9_path.read_text(errors='replace')

    # Mission names & descriptions
    nprefix = 'mis_name_' if is_b2 else 'miss_name_'
    dprefix = 'mis_discript_' if is_b2 else 'miss_discr_'
    names = {}
    descs = {}
    for i in range(1, max_lv + 1):
        nm = re.search(rf'{nprefix}{i}\s*=\s*"([^"]+)"', ftxt)
        ds = re.search(rf'{dprefix}{i}\s*=\s*"((?:\\.|[^"])*)"', ftxt)
        names[i] = nm.group(1).replace("\\'", "'") if nm else f'Mission {i}'
        descs[i] = ds.group(1).replace("\\'", "'").strip() if ds else ''

    # Prices
    lp_m = re.search(r'LevelPrice\s*=\s*Array\(([^)]+)\)', ftxt)
    prices = [int(x.strip()) for x in lp_m.group(1).split(',')] if lp_m else []
    if is_b2:
        prices = [round(p / 2) for p in prices]

    lt_m = re.search(r'LevelType\s*=\s*Array\(([^)]+)\)', ftxt)
    ltypes = [int(x.strip()) for x in lt_m.group(1).split(',')] if lt_m else []
    ld_m = re.search(r'LevelDiff\s*=\s*Array\(([^)]+)\)', ftxt)
    ldiffs = [int(x.strip()) for x in ld_m.group(1).split(',')] if ld_m else []
    mn_m = re.search(r'MISSION_NUMNAMES\s*=\s*\[([^\]]+)\]', ftxt)
    numnames = [x.strip().strip('"') for x in mn_m.group(1).split(',')] if mn_m else [str(i) for i in range(max_lv + 1)]

    levels = []
    for i in range(1, max_lv + 1):
        lm = re.search(rf'LEVELS\[{i}\]\s*=\s*new Array\(([^)]+)\);', wtxt)
        if not lm:
            continue
        raw = lm.group(1)
        # Tokenize carefully respecting strings
        tokens = []
        for t in re.findall(r'"[^"]*"|-?\d+|_parent\.[A-Za-z0-9_]+\[[A-Za-z0-9_]+\]', raw):
            if t.startswith('"'):
                tokens.append(t.strip('"'))
            elif t.startswith('_parent.'):
                tokens.append(ltypes[i] if i < len(ltypes) else 1)
            else:
                tokens.append(int(t))
        ground_off = int(tokens[0]) if len(tokens) > 0 and isinstance(tokens[0], int) else 15
        env = str(tokens[1]) if len(tokens) > 1 else 'Ground'
        ltype = int(tokens[2]) if len(tokens) > 2 and isinstance(tokens[2], int) else 1
        entities = []
        idx = 3
        while idx + 2 < len(tokens):
            if isinstance(tokens[idx], int) and isinstance(tokens[idx + 1], str) and isinstance(tokens[idx + 2], int):
                entities.append({'x': tokens[idx], 'kind': tokens[idx + 1], 'flag': tokens[idx + 2]})
                idx += 3
            else:
                idx += 1
        levels.append({
            'id': i,
            'label': numnames[i] if i < len(numnames) else str(i),
            'name': names.get(i, f'Mission {i}'),
            'desc': descs.get(i, ''),
            'env': env,
            'groundOff': ground_off,
            'type': ltype,
            'diff': ldiffs[i] if i < len(ldiffs) else min(7, 1 + i // 4),
            'reward': prices[i] if i < len(prices) else 1000 + i * 250,
            'entities': entities,
        })
    return levels


def export_audio_set(swf: Path, out_audio_dir: Path, tmp_dir: Path, skip_ffdec: bool, allow_patterns, max_kb_single=600):
    if not skip_ffdec:
        if tmp_dir.exists():
            shutil.rmtree(tmp_dir)
        run_ffdec(swf, 'sound', tmp_dir)
    out_audio_dir.mkdir(parents=True, exist_ok=True)
    # Remove stale files
    for old in out_audio_dir.glob('*'):
        if old.is_file():
            old.unlink()
    manifest = {}
    if not tmp_dir.exists():
        return manifest
    files = sorted(tmp_dir.iterdir())
    for f in files:
        if not f.is_file() or f.suffix.lower() not in ('.mp3', '.wav', '.ogg'):
            continue
        # Strip leading numeric cid + underscore if FFDec added it: e.g. 123_mainTheme.mp3
        base = re.sub(r'^\d+_', '', f.stem)
        # Skip duplicate engine loop variations Eng2..Eng10 to keep eager load snappy; pitch-shift Eng1 in WebAudio!
        if re.fullmatch(r'Eng([2-9]|10)', base):
            continue
        if re.fullmatch(r'bullet_impact_[4-7]', base):
            continue
        if re.fullmatch(r'bombExpl_t1_[4-7]', base):
            continue
        if re.fullmatch(r'gun_T_(0[1-8]|1[0-5])', base):
            continue
        if re.fullmatch(r'b1_([4-9]|1[0-2])_buttons', base):
            continue
        if any(re.search(pat, base, re.I) for pat in allow_patterns):
            dst_name = f'{re.sub(r"[^A-Za-z0-9_]", "_", base)}{f.suffix.lower()}'
            size_kb = f.stat().st_size / 1024
            # Compress large mp3/wav music if needed via ffmpeg? Just check size
            dst = out_audio_dir / dst_name
            if shutil.which('ffmpeg') and size_kb > max_kb_single and f.suffix.lower() == '.wav':
                subprocess.run(['ffmpeg', '-y', '-i', str(f), '-ac', '1', '-ab', '64k', str(out_audio_dir / f'{dst.stem}.mp3')], capture_output=True)
                dst_name = f'{dst.stem}.mp3'
            elif shutil.which('ffmpeg') and size_kb > max_kb_single and f.suffix.lower() == '.mp3':
                subprocess.run(['ffmpeg', '-y', '-i', str(f), '-ac', '1', '-ab', '56k', '-ar', '22050', str(dst)], capture_output=True)
            else:
                shutil.copy2(f, dst)
            manifest[base] = dst_name
    print(f'[audio] {out_audio_dir}: {len(manifest)} sounds ({sum(p.stat().st_size for p in out_audio_dir.iterdir()) // 1024} KB)')
    return manifest


def make_preview(bg_path: Path, title: str, sub: str, accent: str, plane_img: Image.Image, out_path: Path):
    w, h = 384, 160
    canvas = Image.new('RGB', (w, h), (22, 30, 38))
    if bg_path and bg_path.exists():
        bg = Image.open(bg_path).convert('RGB')
        # Crop middle-left dramatic slice
        scale = max(w / bg.width, h / bg.height)
        bw, bh = int(bg.width * scale), int(bg.height * scale)
        bg = bg.resize((bw, bh), Image.Resampling.LANCZOS)
        canvas.paste(bg.crop(((bw - w) // 2, (bh - h) // 2, (bw - w) // 2 + w, (bh - h) // 2 + h)), (0, 0))
    # Subtle bottom-left vignette for text legibility
    overlay = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    for y in range(h):
        a = int(max(0, min(200, (y - 60) * 1.9)))
        d.line([(0, y), (w, y)], fill=(10, 14, 18, a))
    # Diagonal top highlight bar
    d.rectangle([(0, 0), (w, 4)], fill=accent)
    canvas = Image.alpha_composite(canvas.convert('RGBA'), overlay)
    if plane_img is not None:
        pw = min(195, plane_img.width * 1.55)
        sc = pw / plane_img.width
        pl = plane_img.resize((max(1, int(plane_img.width * sc)), max(1, int(plane_img.height * sc))), Image.Resampling.LANCZOS)
        # Slight upward dive angle
        pl = pl.rotate(10, expand=True, resample=Image.Resampling.BICUBIC)
        canvas.alpha_composite(pl, (w - pl.width - 14, 24))
    d = ImageDraw.Draw(canvas)
    try:
        f_big = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 20)
        f_sm = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 11)
    except Exception:
        f_big = ImageFont.load_default()
        f_sm = f_big
    d.text((14, h - 50), title, fill=(255, 250, 235), font=f_big, stroke_width=2, stroke_fill=(12, 16, 20))
    d.text((15, h - 24), sub, fill=accent, font=f_sm, stroke_width=1, stroke_fill=(12, 16, 20))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.convert('RGB').save(out_path, optimize=True)
    print(f'[preview] {out_path}')


def extract_game(ver: str, swf: Path, dec: Path, skip_ffdec: bool, skip_audio: bool):
    is_b2 = (ver == 'b2')
    exports, sprites = parse_swf_exports(swf)
    tmp_spr = Path(f'/tmp/{ver}_sprites')
    tmp_aud = Path(f'/tmp/{ver}_audio')
    tmp_bg = Path(f'/tmp/{ver}_bg')
    out_dir = OUT / 'assets' / ver
    out_dir.mkdir(parents=True, exist_ok=True)

    # Which entity sprites we need (single-frame exports)
    entity_names = sorted({
        e['kind']
        for lv in parse_levels_as(
            dec / ('DefineSprite_4425_WORLD/frame_1/DoAction.as' if is_b2 else 'DefineSprite_4893_WORLD/frame_1/DoAction.as'),
            dec / 'frame_9/DoAction.as',
            37 if is_b2 else 20,
            is_b2,
        )
        for e in lv['entities']
        if e['kind'] in exports and 'triger' not in e['kind'].lower()
    })
    extra_names = [
        'Bomb_1', 'Bomb_2', 'Bomb_3', 'Bomb_4', 'Bomb_5', 'Bomb_6',
        'RoundCannon', 'TailCannon', 'ParachuteBox', 'ParachuteMan', 'Arrow_G',
        'GameMainMenu', 'Game_MAP', 'Avio_Inventory', 'Ground',
        'Enemy_Tank_body', 'Enemy_Tank_tower', 'Tank_body', 'Tank_head',
        'Explosion_A', 'Explosion_W', 'Avionosec_A', 'Submarin',
        'Enemy_B29', 'Enemy_He', 'Enemy_bf110', 'Enemy_Stuka', 'Enemy_Stuka2', 'Enemy', 'EnemyBW',
        'Zeppelin', 'Zeppelin_pet', 'Enemy_Tank', 'Enemy_TankB', 'Enemy_Flak', 'Enemy_Zenitka', 'Enemy_ZenitkaB',
        'Enemy_Lodka_A', 'Train_A', 'Train_A1', 'Train_A2', 'Train_A3', 'Truck_A', 'Truck_B',
    ]
    if is_b2:
        extra_names += [
            'Bomb_7', 'Bomb_8',
            'Rocket_1', 'Rocket_2', 'Rocket_3', 'Rocket_4', 'Rocket_5', 'Rocket_6',
            'Rocket_1_e', 'Rocket_2_e', 'Rocket_3_e', 'Rocket_5_e',
            'Enemy_A10', 'Enemy_A10_g', 'Enemy_ArierC', 'Enemy_B29_L', 'Enemy_Stealth',
            'Enemy_helicopter', 'Enemy_helicopter2', 'Enemy_HeliBig', 'Enemy_Zrk', 'Enemy_Ezrk_stand',
            'Enemy_Lodka_B', 'Enemy_Lodka_C', 'Enemy_Lodka_D', 'Enemy_Lodka_F',
            'Boeng', 'air_carrier', 'Battle_Ship_B', 'Wind_energy_A', 'IskanderR',
            'SnowP', 'SunP',
        ]
    wanted_names = []
    seen = set()
    for n in entity_names + extra_names:
        if n in exports and n not in seen:
            wanted_names.append(n)
            seen.add(n)
    # Remove giant multi-frame sprites from single-frame export batch
    wanted_cids = [exports[n] for n in wanted_names if n not in ('GameMainMenu', 'Game_MAP', 'Avio_Inventory', 'InGameBackground')]

    # Player planes (frame 1 = straight right 0 deg!)
    plane_names = ['PBomber1', 'PBomber2', 'PBomber3', 'PBomber4', 'PBomber5', 'PBomber6', 'PBomber7'] if is_b2 else ['PBomber']
    plane_cids = [exports[p] for p in plane_names if p in exports]

    # Separate UI screens & Backgrounds
    ui_cids = [exports[n] for n in ('GameMainMenu', 'Game_MAP', 'Avio_Inventory') if n in exports]
    bg_cid = exports['InGameBackground']

    if not skip_ffdec:
        if tmp_spr.exists():
            shutil.rmtree(tmp_spr)
        if tmp_bg.exists():
            shutil.rmtree(tmp_bg)
        run_ffdec(swf, 'sprite', tmp_spr, select_ids=wanted_cids + plane_cids, zoom=1.0)
        run_ffdec(swf, 'sprite', tmp_spr, select_ids=ui_cids, zoom=1.0)
        # Backgrounds can be large; export at 0.5x? Better 0.65x so crisp and compact!
        run_ffdec(swf, 'sprite', tmp_bg, select_ids=[bg_cid], zoom=0.75)

    # Pack sprite atlas
    atlas_items = []
    for n in wanted_names:
        if n in ('GameMainMenu', 'Game_MAP', 'Avio_Inventory', 'Ground'):
            continue
        p = find_sprite_png(tmp_spr, exports[n], 1)
        if p:
            im, ox, oy = trim_and_center(Image.open(p))
            if im:
                # Cap huge carrier/zeppelin/building slightly only if >420px wide
                if im.width > 420:
                    sc = 420.0 / im.width
                    im = im.resize((int(im.width * sc), max(1, int(im.height * sc))), Image.Resampling.LANCZOS)
                    ox = round(ox * sc, 1)
                    oy = round(oy * sc, 1)
                atlas_items.append((n, im, ox, oy))
    # Player planes: frame 1 (facing right) and frame 37 (flipped upright facing left)
    plane_preview_img = None
    for idx, pname in enumerate(plane_names, 1):
        cid = exports[pname]
        p1 = find_sprite_png(tmp_spr, cid, 1)
        if p1:
            im, ox, oy = trim_and_center(Image.open(p1))
            if im:
                atlas_items.append((pname, im, ox, oy))
                if (is_b2 and idx == 1) or (not is_b2 and idx == 1):
                    plane_preview_img = im.copy()
        # Check frame 37 if exists
        p37 = find_sprite_png(tmp_spr, cid, 37)
        if p37 and p37 != p1:
            im, ox, oy = trim_and_center(Image.open(p37))
            if im:
                atlas_items.append((f'{pname}_L', im, ox, oy))

    frames = pack_atlas(atlas_items, out_dir / 'atlas.png', max_w=2048, pad=3)

    # Save UI backdrops (GameMainMenu, Game_MAP, Avio_Inventory) as JPEG q=85
    for ui_name, fname in [('GameMainMenu', 'menu_bg.jpg'), ('Game_MAP', 'map_bg.jpg'), ('Avio_Inventory', 'hangar_bg.jpg')]:
        p = find_sprite_png(tmp_spr, exports[ui_name], 1)
        if p:
            im = Image.open(p).convert('RGBA')
            bg = Image.new('RGB', (640, 480), (24, 28, 32))
            # Fit cleanly at 640x480
            if im.width >= 600 and im.height >= 440:
                crop = im.resize((640, 480), Image.Resampling.LANCZOS) if im.size != (640, 480) else im
                bg.paste(crop.convert('RGB'), (0, 0), crop.split()[3])
            else:
                bg.paste(im.convert('RGB'), ((640 - im.width) // 2, (480 - im.height) // 2), im.split()[3])
            bg.save(out_dir / fname, quality=86, optimize=True)
            print(f'[ui] {out_dir / fname}')

    # Save Ground tile if available
    gp = find_sprite_png(tmp_spr, exports['Ground'], 1)
    if gp:
        gim = Image.open(gp).convert('RGBA')
        gim.save(out_dir / 'ground.png', optimize=True)

    # Save mission backgrounds (pick unique visual frames by md5 or save representative env strips)
    bg_dir = tmp_bg / f'DefineSprite_{bg_cid}'
    if not bg_dir.exists():
        matches = list(tmp_bg.glob(f'DefineSprite_{bg_cid}*'))
        bg_dir = matches[0] if matches else bg_dir
    bg_map = {}
    if bg_dir.exists():
        out_bgs = out_dir / 'bgs'
        out_bgs.mkdir(parents=True, exist_ok=True)
        for old in out_bgs.glob('*'):
            old.unlink()
        pngs = sorted(bg_dir.glob('*.png'), key=lambda x: int(x.stem) if x.stem.isdigit() else 9999)
        for p in pngs:
            if not p.stem.isdigit():
                continue
            fi = int(p.stem)
            if fi > (37 if is_b2 else 22):
                continue
            im = Image.open(p).convert('RGBA')
            # Composite onto daytime sky fallback
            sky = Image.new('RGB', im.size, (108, 152, 198))
            sky.paste(im.convert('RGB'), (0, 0), im.split()[3])
            # Clamp width to 1280 for snappy eager preloading while preserving crisp scrolling
            if sky.width > 1280:
                sc = 1280 / sky.width
                sky = sky.resize((1280, max(240, int(sky.height * sc))), Image.Resampling.LANCZOS)
            out_file = out_bgs / f'bg_{fi}.jpg'
            sky.save(out_file, quality=76, optimize=True)
            bg_map[str(fi)] = f'assets/{ver}/bgs/bg_{fi}.jpg'
        # Deduplicate byte-identical frames? Keep lightweight (~30-60KB each, 20-36 files) — let's check total!
        tot_kb = sum(x.stat().st_size for x in out_bgs.glob('*.jpg')) // 1024
        print(f'[bgs] {out_bgs}: {len(bg_map)} backgrounds ({tot_kb} KB)')

    # Audio
    sound_manifest = {}
    if not skip_audio:
        allow = [
            r'^mainTheme$', r'^hangar$', r'^miss_fail$', r'^ocean_wind$', r'^desert$',
            r'^pressDropBomb$', r'^bombDropped', r'^bombExpl_t1_[1-3]$',
            r'^jammed_gun$', r'^flak_shot', r'^bullet_impact_[1-3]$',
            r'^gun_T_(09|16|0)$', r'^Eng1$', r'^b1_[0-3]_buttons$', r'^b1_1[34]_buttons$',
            r'^rocket', r'^flare', r'^alarm', r'^warning', r'^win', r'^medal', r'^buy', r'^sell', r'^train', r'^heli',
        ]
        sound_manifest = export_audio_set(swf, OUT / 'assets' / 'audio' / ver, tmp_aud, skip_ffdec, allow)
        (OUT / 'data').mkdir(parents=True, exist_ok=True)
        (OUT / 'data' / f'{ver}_sounds.json').write_text(json.dumps(sound_manifest, indent=2))

    # Parse metadata JSON
    inv_path = dec / ('DefineSprite_3965_Avio_Inventory/frame_1/DoAction.as' if is_b2 else 'DefineSprite_4142_Avio_Inventory/frame_1/DoAction.as')
    world_path = dec / ('DefineSprite_4425_WORLD/frame_1/DoAction.as' if is_b2 else 'DefineSprite_4893_WORLD/frame_1/DoAction.as')
    f9_path = dec / 'frame_9/DoAction.as'
    items = parse_items_as(inv_path)
    medals = parse_medals_as(f9_path)
    levels = parse_levels_as(world_path, f9_path, 37 if is_b2 else 20, is_b2)

    aircraft = []
    if is_b2:
        ftxt = f9_path.read_text(errors='replace')
        plane_labels = {
            1: ('F-4 Phantom', 'Balanced strike fighter'),
            2: ('MiG-29 Fulcrum', 'Fast interceptor'),
            3: ('A-10 Warthog', 'Heavy armored tank buster'),
            4: ('F-15 Eagle', 'Supersonic air superiority'),
            5: ('F-22 Raptor', 'Stealth multirole jet'),
            6: ('Su-34 Fullback', 'Heavy tactical bomber'),
            7: ('AV-8 Harrier', 'Agile armored attacker'),
        }
        for pid in range(1, 8):
            ms = re.search(rf'plane_maxSpeed_{pid}\s*=\s*(\d+)', ftxt)
            mw = re.search(rf'plane_maxWeight_{pid}\s*=\s*(\d+)', ftxt)
            ma = re.search(rf'plane_armor_{pid}\s*=\s*(\d+)', ftxt)
            mc = re.search(rf'plane_cost_{pid}\s*=\s*(\d+)', ftxt)
            aircraft.append({
                'id': pid,
                'sprite': f'PBomber{pid}',
                'name': plane_labels[pid][0],
                'role': plane_labels[pid][1],
                'maxSpeed': int(ms.group(1)) if ms else 1500,
                'maxWeight': int(mw.group(1)) if mw else 6000,
                'armor': int(ma.group(1)) if ma else 700,
                'cost': int(mc.group(1)) if mc else 10000,
            })
    else:
        aircraft.append({
            'id': 1, 'sprite': 'PBomber', 'name': 'B-25 / WWII Bomber', 'role': 'All-purpose heavy bomber',
            'maxSpeed': 530, 'maxWeight': 9000, 'armor': 500, 'cost': 0,
        })

    data_out = {
        'version': ver,
        'width': 640,
        'height': 480,
        'fps': 48,
        'atlas': {'img': f'assets/{ver}/atlas.png?v=1', 'frames': frames},
        'ui': {
            'menu': f'assets/{ver}/menu_bg.jpg?v=1',
            'map': f'assets/{ver}/map_bg.jpg?v=1',
            'hangar': f'assets/{ver}/hangar_bg.jpg?v=1',
            'ground': f'assets/{ver}/ground.png?v=1',
        },
        'bgs': bg_map,
        'aircraft': aircraft,
        'items': items,
        'medals': medals,
        'levels': levels,
    }
    (OUT / 'data').mkdir(parents=True, exist_ok=True)
    (OUT / 'data' / f'{ver}_data.json').write_text(json.dumps(data_out, ensure_ascii=False, separators=(',', ':')))
    print(f'[data] {ver}_data.json: {len(levels)} levels, {len(items)} items, {len(aircraft)} aircraft, {len(medals)} medals')

    # Preview banner
    sample_bg = out_dir / 'bgs' / ('bg_1.jpg' if not is_b2 else 'bg_1.jpg')
    if is_b2:
        make_preview(sample_bg, 'BOMBER AT WAR 2', '37 MISSIONS · 7 JETS · ROCKETS & FLARES', '#f0b429', plane_preview_img, OUT / 'assets' / 'previews' / 'bomber2.png')
    else:
        make_preview(sample_bg, 'BOMBER AT WAR', '20 WWII MISSIONS · 8-SLOT HANGAR · 25 MEDALS', '#e0a83d', plane_preview_img, OUT / 'assets' / 'previews' / 'bomber1.png')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--skip-ffdec', action='store_true')
    ap.add_argument('--skip-audio', action='store_true')
    ap.add_argument('--only', choices=['b1', 'b2'])
    args = ap.parse_args()
    if args.only in (None, 'b1'):
        extract_game('b1', B1_SWF, B1_DEC, args.skip_ffdec, args.skip_audio)
    if args.only in (None, 'b2'):
        extract_game('b2', B2_SWF, B2_DEC, args.skip_ffdec, args.skip_audio)


if __name__ == '__main__':
    main()
