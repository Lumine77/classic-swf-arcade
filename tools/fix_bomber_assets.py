#!/usr/bin/env python3
"""
Fix Bomber at War 1 & 2 extracted assets so zero Hit_Body red boxes, pink vision cones,
grey SmokeGenerator rects, or off-stage MovieClip letterbox margins remain.
Exports exact clean visual `Body` child character IDs via FFDec and rebuilds atlases,
bgs, UI backdrops, and hub preview banners.
"""
import json
import shutil
import struct
import subprocess
import zlib
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ARCADE = Path('/home/antigravity/classic-swf-arcade')
OUT = ARCADE / 'games' / 'bomber'
FFDEC = Path('/home/antigravity/tools/ffdec/ffdec.jar')

B1_SWF = Path('/tmp/bomber1_inner.swf')
B2_SWF = Path('/home/antigravity/swfs/轰炸机战争2.swf')

# Exact clean visual child cids discovered via SWF PlaceObject2/3 inspection
B1_CLEAN_MAP = {
    'PBomber': 4488,
    'Enemy': 2497,
    'EnemyBW': 2941,
    'Enemy_bf110': 1056,
    'Enemy_Stuka': 3239,
    'Enemy_Stuka2': 3312,
    'Enemy_He': 2870,
    'Enemy_B29': 2644,
    'Avionosec_A': 1324,
    'Building_ElectroStation_A': 1479,
    'Building_ElectroStation_B': 1468,
    'Building_ElectroStation_C': 1490,
    'Building_Camp': 1817,
    'Building_Barak': 964,
}

B2_CLEAN_MAP = {
    'PBomber1': 2360,
    'PBomber2': 2054,
    'PBomber3': 5328,
    'PBomber4': 2655,
    'PBomber5': 6065,
    'PBomber6': 2800,
    'PBomber7': 215,
    'Enemy': 2575,
    'EnemyBW': 2502,
    'Enemy_bf110': 1063,
    'Enemy_Stuka': 2798,
    'Enemy_Stuka2': 2943,
    'Enemy_He': 2358,
    'Enemy_A10': 5399,
    'Enemy_A10_g': 5399,
    'Enemy_ArierC': 2126,
    'Enemy_B29': 2206,
    'Enemy_B29_L': 2206,
    'Enemy_Stealth': 361,
    'Enemy_helicopter': 5580,
    'Enemy_helicopter2': 519,
    'Enemy_HeliBig': 5325,
    'air_carrier': 4757,
    'Boeng': 5300,
}


def parse_swf_exports(path: Path):
    data = path.read_bytes()
    body = zlib.decompress(data[8:]) if data[:3] == b'CWS' else data[8:]
    nbits = body[0] >> 3
    pos = (5 + 4 * nbits + 7) // 8 + 4
    exports = {}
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
        if tag == 56:
            cnt = struct.unpack_from('<H', body, pos)[0]
            p = pos + 2
            for _ in range(cnt):
                cid = struct.unpack_from('<H', body, p)[0]
                p += 2
                end = body.index(b'\x00', p)
                exports[body[p:end].decode('utf-8', 'replace')] = cid
                p = end + 1
        pos += length
    return exports


def find_sprite_png(root: Path, cid: int, frame=1):
    for d in [root / f'DefineSprite_{cid}', *root.glob(f'DefineSprite_{cid}_*')]:
        if d.exists():
            p = d / f'{frame}.png'
            if p.exists():
                return p
            pngs = sorted(d.glob('*.png'), key=lambda x: int(x.stem) if x.stem.isdigit() else 9999)
            if pngs:
                return pngs[0]
    return None


def ffdec_export(swf: Path, out_dir: Path, ids, zoom=1.0):
    out_dir.mkdir(parents=True, exist_ok=True)
    cmd = ['java', '-Xmx2g', '-jar', str(FFDEC)]
    if zoom != 1.0:
        cmd += ['-zoom', str(zoom)]
    cmd += ['-selectid', ','.join(str(i) for i in sorted(set(ids))), '-format', 'sprite:png', '-export', 'sprite', str(out_dir), str(swf)]
    print(f'[ffdec] {swf.name}: {len(set(ids))} clean cids -> {out_dir}')
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print('stderr:', r.stderr[-600:])


def strip_hitbox_tint(img: Image.Image) -> Image.Image:
    """Remove flat semi-transparent pink/grey hitbox overlays & text placeholders from composite sprites."""
    im = img.convert('RGBA')
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            # Semi-transparent red/pink vision box / hitbox overlay
            if a < 185 and r > 170 and g < 160 and b < 170:
                px[x, y] = (0, 0, 0, 0)
            # Flat grey SmokeGenerator box (very low alpha & desaturated grey)
            elif a < 95 and abs(r - g) < 12 and abs(g - b) < 12 and 120 <= r <= 235:
                px[x, y] = (0, 0, 0, 0)
    return im


def trim_and_center(img: Image.Image):
    im = img.convert('RGBA')
    w, h = im.size
    bb = im.getbbox()
    if not bb:
        return None, 0, 0
    cx, cy = w / 2.0, h / 2.0
    crop = im.crop(bb)
    return crop, round(cx - bb[0], 1), round(cy - bb[1], 1)


def pack_atlas(items, out_png: Path, max_w=2048, pad=3):
    items = [it for it in items if it[1] is not None and it[1].width > 0 and it[1].height > 0]
    items.sort(key=lambda t: t[1].height, reverse=True)
    x = pad; y = pad; row_h = 0; used_w = 0; placed = []
    for key, im, ox, oy in items:
        if x + im.width + pad > max_w and x > pad:
            x = pad; y += row_h + pad; row_h = 0
        placed.append((key, im, x, y, ox, oy))
        x += im.width + pad; used_w = max(used_w, x); row_h = max(row_h, im.height)
    atlas = Image.new('RGBA', (max(64, used_w), max(64, y + row_h + pad)), (0, 0, 0, 0))
    frames = {}
    for key, im, px, py, ox, oy in placed:
        atlas.paste(im, (px, py))
        frames[key] = {'x': px, 'y': py, 'w': im.width, 'h': im.height, 'ox': ox, 'oy': oy}
    atlas.save(out_png, optimize=True)
    print(f'[atlas] {out_png}: {len(frames)} frames, {atlas.width}x{atlas.height}, {out_png.stat().st_size // 1024} KB')
    return frames


def save_cropped_ui(src: Path, dst: Path, fallback_bg=(20, 26, 22)):
    if not src or not src.exists():
        return
    im = Image.open(src).convert('RGBA')
    bb = im.getbbox()
    if bb:
        im = im.crop(bb)
    out = Image.new('RGB', (640, 480), fallback_bg)
    sc = max(640 / max(1, im.width), 480 / max(1, im.height))
    nw, nh = int(im.width * sc), int(im.height * sc)
    rs = im.resize((nw, nh), Image.Resampling.LANCZOS)
    cx, cy = (nw - 640) // 2, (nh - 480) // 2
    crop = rs.crop((cx, cy, cx + 640, cy + 480))
    out.paste(crop.convert('RGB'), (0, 0), crop.split()[3])
    out.save(dst, quality=86, optimize=True)
    print(f'[ui] {dst} (cropped from {im.size})')


def make_preview(bg_path: Path, title: str, sub: str, accent: str, plane_img: Image.Image, out_path: Path):
    w, h = 384, 160
    canvas = Image.new('RGBA', (w, h), (22, 34, 48, 255))
    if bg_path and bg_path.exists():
        bg = Image.open(bg_path).convert('RGBA')
        sc = max(w / bg.width, h / bg.height)
        bw, bh = int(bg.width * sc), int(bg.height * sc)
        bg = bg.resize((bw, bh), Image.Resampling.LANCZOS)
        crop = bg.crop(((bw - w) // 2, (bh - h) // 2, (bw - w) // 2 + w, (bh - h) // 2 + h))
        canvas.alpha_composite(crop)
    overlay = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    for y in range(h):
        a = int(max(0, min(195, (y - 68) * 2.1)))
        d.line([(0, y), (w, y)], fill=(10, 14, 18, a))
    d.rectangle([(0, 0), (w, 4)], fill=accent)
    canvas = Image.alpha_composite(canvas, overlay)
    if plane_img is not None:
        pw = min(195, max(120, plane_img.width * 1.45))
        sc = pw / plane_img.width
        pl = plane_img.resize((max(1, int(plane_img.width * sc)), max(1, int(plane_img.height * sc))), Image.Resampling.LANCZOS)
        pl = pl.rotate(8, expand=True, resample=Image.Resampling.BICUBIC)
        canvas.alpha_composite(pl, (w - pl.width - 14, max(14, (h - pl.height) // 2 - 12)))
    d = ImageDraw.Draw(canvas)
    try:
        f_big = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 20)
        f_sm = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 11)
    except Exception:
        f_big = ImageFont.load_default(); f_sm = f_big
    d.text((14, h - 50), title, fill=(255, 250, 235), font=f_big, stroke_width=2, stroke_fill=(12, 16, 20))
    d.text((15, h - 24), sub, fill=accent, font=f_sm, stroke_width=1, stroke_fill=(12, 16, 20))
    canvas.convert('RGB').save(out_path, optimize=True)
    print(f'[preview] {out_path}')


def process_ver(ver: str, swf: Path, clean_map: dict, ui_clean_ids: dict, tmp_spr: Path, tmp_bg: Path):
    is_b2 = (ver == 'b2')
    out_dir = OUT / 'assets' / ver
    clean_tmp = Path(f'/tmp/{ver}_clean')
    if clean_tmp.exists():
        shutil.rmtree(clean_tmp)
    all_ids = list(clean_map.values()) + list(ui_clean_ids.values())
    ffdec_export(swf, clean_tmp, all_ids, zoom=1.0)

    exports = parse_swf_exports(swf)
    data_path = OUT / 'data' / f'{ver}_data.json'
    data = json.loads(data_path.read_text())

    # Rebuild atlas with clean visual Body sprites + tint-stripped remaining sprites
    old_keys = list(data['atlas']['frames'].keys())
    atlas_items = []
    preview_plane = None
    for key in old_keys:
        if key.endswith('_L'):
            continue
        if key in clean_map:
            p = find_sprite_png(clean_tmp, clean_map[key], 1)
            if p:
                im, ox, oy = trim_and_center(Image.open(p))
                if im:
                    if im.width > 420:
                        sc = 420.0 / im.width
                        im = im.resize((int(im.width * sc), max(1, int(im.height * sc))), Image.Resampling.LANCZOS)
                        ox, oy = round(ox * sc, 1), round(oy * sc, 1)
                    atlas_items.append((key, im, ox, oy))
                    if (is_b2 and key == 'PBomber1') or (not is_b2 and key == 'PBomber'):
                        preview_plane = im.copy()
                    continue
        if key in exports:
            p = find_sprite_png(tmp_spr, exports[key], 1)
            if p:
                raw = strip_hitbox_tint(Image.open(p))
                im, ox, oy = trim_and_center(raw)
                if im:
                    if im.width > 420:
                        sc = 420.0 / im.width
                        im = im.resize((int(im.width * sc), max(1, int(im.height * sc))), Image.Resampling.LANCZOS)
                        ox, oy = round(ox * sc, 1), round(oy * sc, 1)
                    atlas_items.append((key, im, ox, oy))

    frames = pack_atlas(atlas_items, out_dir / 'atlas.png', max_w=2048, pad=3)
    data['atlas']['img'] = f'assets/{ver}/atlas.png?v=2'
    data['atlas']['frames'] = frames

    # Re-crop UI backdrops cleanly (no dark offstage borders!)
    # Menu: sky + plane composite
    menu_bg_p = find_sprite_png(clean_tmp, ui_clean_ids['menu_sky'], 1)
    menu_pl_p = find_sprite_png(clean_tmp, ui_clean_ids['menu_plane'], 1)
    if menu_bg_p:
        sky = Image.open(menu_bg_p).convert('RGBA')
        bb = sky.getbbox()
        if bb:
            sky = sky.crop(bb)
        canvas = Image.new('RGBA', (640, 480), (28, 56, 88, 255))
        sc = max(640 / max(1, sky.width), 480 / max(1, sky.height))
        sw, sh = int(sky.width * sc), int(sky.height * sc)
        s_rs = sky.resize((sw, sh), Image.Resampling.LANCZOS)
        canvas.alpha_composite(s_rs.crop(((sw - 640) // 2, (sh - 480) // 2, (sw - 640) // 2 + 640, (sh - 480) // 2 + 480)))
        if menu_pl_p:
            pl = Image.open(menu_pl_p).convert('RGBA')
            pbb = pl.getbbox()
            if pbb:
                pl = pl.crop(pbb)
                psc = min(400 / pl.width, 280 / pl.height)
                pl = pl.resize((max(1, int(pl.width * psc)), max(1, int(pl.height * psc))), Image.Resampling.LANCZOS)
                canvas.alpha_composite(pl, (640 - pl.width - 10, (480 - pl.height) // 2 - 10))
        canvas.convert('RGB').save(out_dir / 'menu_bg.jpg', quality=88, optimize=True)
        print(f'[ui] {out_dir / "menu_bg.jpg"} composited clean')

    save_cropped_ui(find_sprite_png(clean_tmp, ui_clean_ids['map'], 1), out_dir / 'map_bg.jpg')

    # Hangar: crop tightly around actual non-blank Hangar panel from existing tmp_spr export!
    hg_src = find_sprite_png(tmp_spr, exports['Avio_Inventory'], 1)
    if hg_src:
        hg = Image.open(hg_src).convert('RGBA')
        bb = hg.getbbox()
        if bb:
            hg = hg.crop(bb)
        # In B1 & B2, Avio_Inventory had the hangar graphic on top (or upper-right) and bonus/warning below
        # Pick the top 640x480 region!
        if not is_b2:
            # Find non-transparent bbox inside right half where hangar schematic lives
            w, h = hg.size
            crop = hg.crop((int(w * 0.46), 0, int(w * 0.80), int(h * 0.44)))
            cbb = crop.getbbox()
            if cbb:
                crop = crop.crop(cbb)
            crop.convert('RGB').resize((640, 480), Image.Resampling.LANCZOS).save(out_dir / 'hangar_bg.jpg', quality=86, optimize=True)
        else:
            w, h = hg.size
            crop = hg.crop((int(w * 0.30), 0, int(w * 0.72), int(h * 0.42)))
            cbb = crop.getbbox()
            if cbb:
                crop = crop.crop(cbb)
            crop.convert('RGB').resize((640, 480), Image.Resampling.LANCZOS).save(out_dir / 'hangar_bg.jpg', quality=86, optimize=True)
        print(f'[ui] {out_dir / "hangar_bg.jpg"} cropped tight')

    # Re-crop ALL mission backgrounds cleanly to their non-empty bbox!
    bg_cid = exports['InGameBackground']
    bg_dir = next((d for d in [tmp_bg / f'DefineSprite_{bg_cid}', *tmp_bg.glob(f'DefineSprite_{bg_cid}*')] if d.exists()), None)
    out_bgs = out_dir / 'bgs'
    out_bgs.mkdir(parents=True, exist_ok=True)
    for old in out_bgs.glob('*'):
        old.unlink()
    bg_map = {}
    fallback_good = None
    if bg_dir:
        pngs = sorted([p for p in bg_dir.glob('*.png') if p.stem.isdigit()], key=lambda x: int(x.stem))
        for p in pngs:
            fi = int(p.stem)
            if fi > (37 if is_b2 else 22):
                continue
            im = Image.open(p).convert('RGBA')
            bb = im.getbbox()
            if not bb:
                continue
            cropped = im.crop(bb)
            if cropped.width < 120 or cropped.height < 80:
                continue
            # Composite onto daytime gradient behind any sky alpha
            sky = Image.new('RGB', cropped.size, (86, 134, 186))
            sky.paste(cropped.convert('RGB'), (0, 0), cropped.split()[3])
            if sky.width > 1280:
                sc = 1280 / sky.width
                sky = sky.resize((1280, max(260, int(sky.height * sc))), Image.Resampling.LANCZOS)
            out_file = out_bgs / f'bg_{fi}.jpg'
            sky.save(out_file, quality=78, optimize=True)
            bg_map[str(fi)] = f'assets/{ver}/bgs/bg_{fi}.jpg'
            if fallback_good is None:
                fallback_good = str(fi)
    # Fill bg_1 if missing (e.g. B2 frame 1 blank)
    if '1' not in bg_map and fallback_good:
        bg_map['1'] = bg_map[fallback_good]
    tot_kb = sum(x.stat().st_size for x in out_bgs.glob('*.jpg')) // 1024
    print(f'[bgs] {out_bgs}: {len(bg_map)} cropped bgs ({tot_kb} KB)')
    data['bgs'] = bg_map
    data['ui']['menu'] = f'assets/{ver}/menu_bg.jpg?v=2'
    data['ui']['map'] = f'assets/{ver}/map_bg.jpg?v=2'
    data['ui']['hangar'] = f'assets/{ver}/hangar_bg.jpg?v=2'
    data_path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))

    # Preview banner on clean menu sky + hitbox-free plane!
    if is_b2:
        make_preview(out_dir / 'menu_bg.jpg', 'BOMBER AT WAR 2', '37 MISSIONS · 7 JETS · ROCKETS & FLARES', '#f0b429', preview_plane, OUT / 'assets' / 'previews' / 'bomber2.png')
    else:
        make_preview(out_dir / 'menu_bg.jpg', 'BOMBER AT WAR', '20 WWII MISSIONS · 8-SLOT HANGAR · 25 MEDALS', '#e0a83d', preview_plane, OUT / 'assets' / 'previews' / 'bomber1.png')


def main():
    process_ver(
        'b1', B1_SWF, B1_CLEAN_MAP,
        {'menu_sky': 4337, 'menu_plane': 4364, 'map': 4144},
        Path('/tmp/b1_sprites'), Path('/tmp/b1_bg'),
    )
    process_ver(
        'b2', B2_SWF, B2_CLEAN_MAP,
        {'menu_sky': 4433, 'menu_plane': 4439, 'map': 4497},
        Path('/tmp/b2_sprites'), Path('/tmp/b2_bg'),
    )


if __name__ == '__main__':
    main()
