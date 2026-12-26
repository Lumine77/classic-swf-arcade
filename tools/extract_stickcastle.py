#!/usr/bin/env python3
"""
Extract authentic sprites, terrain maps, audio, and challenge data
from /home/antigravity/swfs/火柴人领军守城.swf (Territory War) into games/stickcastle/.
"""
import json
import re
import shutil
import struct
import subprocess
import zlib
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SWF = Path('/home/antigravity/swfs/火柴人领军守城.swf')
FFDEC = Path('/home/antigravity/tools/ffdec/ffdec.jar')
OUT = Path('/home/antigravity/classic-swf-arcade/games/stickcastle')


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
        print('FFDEC err:', r.stderr[-500:])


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
    tmp_spr = Path('/tmp/sc_spr')
    tmp_aud = Path('/tmp/sc_aud')
    for d in (tmp_spr, tmp_aud):
        if d.exists():
            shutil.rmtree(d)

    spr_names = ['BG1', 'BG2', 'BG3', 'BG4', 'BG5', 'BG6', 'MAP1', 'MAP2', 'MAP3', 'MAP4', 'MAP5', 'MAP6', 'GRENADE', 'whitering', 'bullet', 'lolbaum']
    ids = [exports[n] for n in spr_names if n in exports]
    print(f'[sc] exporting {len(ids)} sprites...')
    ffdec_run(['-selectid', ','.join(str(i) for i in ids), '-format', 'sprite:png', '-export', 'sprite', str(tmp_spr), str(SWF)])

    print('[sc] exporting sounds...')
    ffdec_run(['-format', 'sound:mp3_wav_flv', '-export', 'sound', str(tmp_aud), str(SWF)])

    bg_dir = OUT / 'assets' / 'maps'
    bg_dir.mkdir(parents=True, exist_ok=True)
    maps_meta = []
    map_titles = [
        'Green Hills', 'Canyon Bridge', 'Twin Peaks',
        'Desert Fortress', 'Arctic Ridge', 'Volcanic Isle',
    ]
    for idx in range(1, 7):
        bg_cid = exports.get(f'BG{idx}')
        mp_cid = exports.get(f'MAP{idx}')
        bg_ok = False
        if bg_cid:
            p = find_frame_png(tmp_spr, bg_cid, 1)
            if p:
                im = Image.open(p).convert('RGBA')
                canvas = Image.new('RGB', (650, 500), (140, 195, 232))
                bb = im.getbbox()
                if bb:
                    im = im.crop(bb)
                sc = max(650 / max(1, im.width), 500 / max(1, im.height))
                rs = im.resize((max(1, int(im.width * sc)), max(1, int(im.height * sc))), Image.Resampling.LANCZOS)
                cx = (rs.width - 650) // 2
                cy = (rs.height - 500) // 2
                crop = rs.crop((cx, cy, cx + 650, cy + 500))
                canvas.paste(crop.convert('RGB'), (0, 0), crop.split()[3])
                canvas.save(bg_dir / f'bg{idx}.jpg', quality=82, optimize=True)
                bg_ok = True
        mp_ok = False
        if mp_cid:
            p = find_frame_png(tmp_spr, mp_cid, 1)
            if p:
                im = Image.open(p).convert('RGBA')
                # Keep exact terrain silhouette scaled onto 650x500 canvas
                terr = Image.new('RGBA', (650, 500), (0, 0, 0, 0))
                bb = im.getbbox()
                if bb:
                    c = im.crop(bb)
                    sc = min(610 / max(1, c.width), 290 / max(1, c.height))
                    rs = c.resize((max(1, int(c.width * sc)), max(1, int(c.height * sc))), Image.Resampling.LANCZOS)
                    tx = (650 - rs.width) // 2
                    ty = 470 - rs.height
                    terr.alpha_composite(rs, (tx, ty))
                terr.save(bg_dir / f'map{idx}.png', optimize=True)
                mp_ok = True
        maps_meta.append({
            'id': idx,
            'name': map_titles[idx - 1],
            'bg': f'assets/maps/bg{idx}.jpg?v=1' if bg_ok else None,
            'terrain': f'assets/maps/map{idx}.png?v=1' if mp_ok else None,
        })
        print(f'[map {idx}] bg={bg_ok} terrain={mp_ok}')

    # Copy sounds cleanly
    aud_out = OUT / 'assets' / 'audio'
    aud_out.mkdir(parents=True, exist_ok=True)
    for old in aud_out.glob('*'):
        old.unlink()
    keep = {
        'menuloop': 'menu', 'explosion': 'explosion', 'ring': 'ring', 'buzzer': 'buzzer',
        'tink': 'tink', 'complete': 'complete', 'addplayer': 'addplayer', 'duck': 'duck',
        'A1': 'shot1', 'A2': 'shot2', 'A3': 'kick', 'A4': 'grenade', 'A5': 'splash', 'A6': 'jump',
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

    challenges = [
        {'id': 1, 'name': 'Grenade Toss 1', 'type': 'grenade_rings', 'mapId': 1, 'brief': 'This is the first level of grenade tossing. Just toss a grenade through all the rings on screen as fast as you can.'},
        {'id': 2, 'name': 'Grenade Toss 2', 'type': 'grenade_rings', 'mapId': 2, 'brief': 'Level two of grenade tossing. Some of them are harder to reach, and there\'s more too.'},
        {'id': 3, 'name': 'Rifle Marksman', 'type': 'rifle_targets', 'mapId': 3, 'brief': 'Knock out all 5 enemy stickmen using precise rifle shots before the timer runs out.'},
        {'id': 4, 'name': 'Boot Ring-Out', 'type': 'boot_ringout', 'mapId': 4, 'brief': 'Close the distance and kick all enemy guards off the cliff with your Boot!'},
    ]
    data = {
        'width': 650, 'height': 500, 'fps': 40,
        'maps': maps_meta,
        'challenges': challenges,
        'weapons': [
            {'id': 'rifle', 'key': '1', 'name': 'Rifle', 'dmg': 25, 'kb': 10},
            {'id': 'grenade', 'key': '2', 'name': 'Grenade', 'dmg': 45, 'kb': 16},
            {'id': 'boot', 'key': '3', 'name': 'Boot', 'dmg': 15, 'kb': 20},
        ],
    }
    (OUT / 'data').mkdir(parents=True, exist_ok=True)
    (OUT / 'data' / 'stickcastle_data.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    (OUT / 'data' / 'stickcastle_sounds.json').write_text(json.dumps(snd_map, indent=2))
    print('[data] stickcastle_data.json written')

    # Preview 384x160
    w, h = 384, 160
    cv = Image.new('RGBA', (w, h), (105, 165, 215, 255))
    bg1 = bg_dir / 'bg1.jpg'
    mp1 = bg_dir / 'map1.png'
    if bg1.exists():
        cv.alpha_composite(Image.open(bg1).convert('RGBA').resize((w, h), Image.Resampling.LANCZOS))
    if mp1.exists():
        t = Image.open(mp1).convert('RGBA').resize((w, h), Image.Resampling.LANCZOS)
        cv.alpha_composite(t)
    d = ImageDraw.Draw(cv)
    # Draw two crisp stickmen dueling with rifle & grenade arc
    for sx, sy, col, dir_x in [(230, 86, '#1e69b8', 1), (326, 92, '#c83428', -1)]:
        d.ellipse([(sx - 7, sy - 26), (sx + 7, sy - 12)], fill='#141414')
        d.line([(sx, sy - 12), (sx, sy + 6)], fill='#141414', width=4)
        d.line([(sx, sy + 6), (sx - 7, sy + 20)], fill='#141414', width=4)
        d.line([(sx, sy + 6), (sx + 7, sy + 20)], fill='#141414', width=4)
        d.line([(sx, sy - 6), (sx + dir_x * 16, sy - 4)], fill='#141414', width=3)
        d.line([(sx - dir_x * 8, sy - 22), (sx + dir_x * 8, sy - 22)], fill=col, width=4)
        if dir_x == 1:
            d.line([(sx + 8, sy - 4), (sx + 28, sy - 10)], fill='#30343a', width=4)
    # Dashed grenade arc
    for i in range(0, 10, 2):
        px = 250 + i * 7
        py = 72 - int(32 * (1 - ((i - 4.5) / 4.5) ** 2))
        d.ellipse([(px - 2, py - 2), (px + 2, py + 2)], fill='#ffd64d')
    vig = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    vd = ImageDraw.Draw(vig)
    for y in range(h):
        a = int(max(0, min(195, (y - 60) * 2.1)))
        vd.line([(0, y), (w, y)], fill=(12, 16, 22, a))
    vd.rectangle([(0, 0), (w, 4)], fill='#e08a2b')
    cv = Image.alpha_composite(cv, vig)
    d = ImageDraw.Draw(cv)
    try:
        fb = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 22)
        fs = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 10)
    except Exception:
        fb = fs = ImageFont.load_default()
    d.text((14, h - 56), 'TERRITORY WAR', fill=(250, 246, 236), font=fb, stroke_width=2, stroke_fill=(12, 16, 22))
    d.text((15, h - 26), 'CAMPAIGN · CHALLENGES · 2P HOTSEAT', fill='#f2b84b', font=fs, stroke_width=1, stroke_fill=(12, 16, 22))
    prev = OUT / 'assets' / 'previews' / 'stickcastle.png'
    prev.parent.mkdir(parents=True, exist_ok=True)
    cv.convert('RGB').save(prev, optimize=True)
    print(f'[preview] {prev}')


if __name__ == '__main__':
    main()
