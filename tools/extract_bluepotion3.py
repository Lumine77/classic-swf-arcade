#!/usr/bin/env python3
"""
Extract authentic 31 XML RLE maps, title art, fighter sprites, and audio
from /home/antigravity/swfs/蓝色药水3第二部.swf (Test Subject Arena II) into games/bluepotion3/.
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

SWF = Path('/home/antigravity/swfs/蓝色药水3第二部.swf')
FFDEC = Path('/home/antigravity/tools/ffdec/ffdec.jar')
OUT = Path('/home/antigravity/classic-swf-arcade/games/bluepotion3')


def parse_swf(path: Path):
    d = path.read_bytes()
    body = zlib.decompress(d[8:]) if d[:3] == b'CWS' else d[8:]
    nb = body[0] >> 3
    pos = (5 + 4 * nb + 7) // 8 + 4
    exps, bind = {}, {}
    while pos + 2 <= len(body):
        tc = struct.unpack_from('<H', body, pos)[0]; pos += 2
        tag = tc >> 6; ln = tc & 0x3F
        if ln == 0x3F:
            ln = struct.unpack_from('<I', body, pos)[0]; pos += 4
        if tag == 0:
            break
        if tag == 87:
            cid = struct.unpack_from('<H', body, pos)[0]
            bind[cid] = body[pos + 6:pos + ln]
        elif tag in (56, 76):
            cnt = struct.unpack_from('<H', body, pos)[0]; q = pos + 2
            for _ in range(cnt):
                cid = struct.unpack_from('<H', body, q)[0]; q += 2
                e = body.index(b'\x00', q)
                exps[body[q:e].decode('utf-8', 'replace')] = cid; q = e + 1
        pos += ln
    return exps, bind


def expand_rle(txt: str):
    out = []
    if not txt:
        return out
    for tok in txt.strip().split(','):
        tok = tok.strip()
        if not tok:
            continue
        if ':' in tok:
            val, cnt = tok.split(':', 1)
            try:
                out.extend([val] * int(cnt))
            except Exception:
                out.append(val)
        else:
            out.append(tok)
    return out


def ffdec_run(args):
    r = subprocess.run(['java', '-Xmx2g', '-jar', str(FFDEC)] + args, capture_output=True, text=True)
    if r.returncode != 0:
        print('FFDEC err:', r.stderr[-500:])


def main():
    exps, bind = parse_swf(SWF)
    tmp_spr = Path('/tmp/bp3_spr')
    tmp_aud = Path('/tmp/bp3_aud')
    for d in (tmp_spr, tmp_aud):
        if d.exists():
            shutil.rmtree(d)

    spr_names = ['T_Arena2_Bg', 'com.view.PlayerBlue', 'com.view.PlayerGreen', 'com.view.PlayerOrange',
                 'com.view.PlayerSoldier', 'com.view.PlayerProff', 'com.view.PlayerNastidious',
                 'com.view.PlayerRex', 'com.view.PlayerProffRex']
    ids = [exps[n] for n in spr_names if n in exps]
    print(f'[bp3] exporting {len(ids)} key sprites...')
    ffdec_run(['-selectid', ','.join(str(i) for i in ids), '-format', 'sprite:png', '-export', 'sprite', str(tmp_spr), str(SWF)])

    print('[bp3] exporting sounds...')
    ffdec_run(['-format', 'sound:mp3_wav_flv', '-export', 'sound', str(tmp_aud), str(SWF)])

    spr_dir = OUT / 'assets' / 'sprites'
    spr_dir.mkdir(parents=True, exist_ok=True)
    fighters_meta = [
        ('blue', 'BLUE', 'com.view.PlayerBlue', '#3cb8f0', 4, 4, 4, 3, 'Enzyme Blaster'),
        ('orange', 'ORANGE', 'com.view.PlayerOrange', '#f08c2b', 3, 5, 3, 4, 'Slime Burst'),
        ('green', 'GREEN', 'com.view.PlayerGreen', '#68cc45', 4, 3, 4, 4, 'Acid Glob'),
        ('soldier', 'SOLDIER', 'com.view.PlayerSoldier', '#8da08c', 3, 4, 5, 3, 'Burst Rifle'),
        ('proff', 'PROFESSOR', 'com.view.PlayerProff', '#5cc4b0', 5, 3, 3, 2, 'Cryo Ray'),
        ('nastidious', 'DR. NASTIDIOUS', 'com.view.PlayerNastidious', '#a89f78', 5, 4, 3, 3, 'Laser Pod'),
        ('rex', 'REX', 'com.view.PlayerRex', '#d95345', 3, 5, 2, 5, 'Mega Chomp'),
        ('proffrex', 'PROFF-REX', 'com.view.PlayerProffRex', '#e8c448', 5, 5, 4, 4, 'Apex Beam'),
    ]
    fighters = []
    for fid, label, sym, col, abil, wp, ws, ml, weap in fighters_meta:
        cid = exps.get(sym)
        ok = False
        if cid:
            for d in [tmp_spr / f'DefineSprite_{cid}', *tmp_spr.glob(f'DefineSprite_{cid}_*')]:
                p = d / '1.png'
                if p.exists():
                    im = Image.open(p).convert('RGBA')
                    bb = im.getbbox()
                    if bb:
                        c = im.crop(bb)
                        sc = min(64 / c.width, 64 / c.height)
                        c = c.resize((max(1, int(c.width * sc)), max(1, int(c.height * sc))), Image.Resampling.NEAREST)
                        c.save(spr_dir / f'{fid}.png', optimize=True)
                        ok = True
                    break
        fighters.append({
            'id': fid, 'name': label, 'color': col,
            'ability': abil, 'power': wp, 'speed': ws, 'melee': ml, 'weapon': weap,
            'img': f'assets/sprites/{fid}.png?v=1' if ok else None,
        })

    # Export title background
    bg_dir = OUT / 'assets' / 'bgs'
    bg_dir.mkdir(parents=True, exist_ok=True)
    t_ok = False
    tcid = exps.get('T_Arena2_Bg')
    if tcid:
        for d in [tmp_spr / f'DefineSprite_{tcid}', *tmp_spr.glob(f'DefineSprite_{tcid}_*')]:
            p = d / '1.png'
            if p.exists():
                Image.open(p).convert('RGB').resize((550, 550), Image.Resampling.NEAREST).save(bg_dir / 'title.jpg', quality=85)
                t_ok = True
                break

    # Copy compact sound effects (first 20 distinct sounds)
    aud_out = OUT / 'assets' / 'audio'
    aud_out.mkdir(parents=True, exist_ok=True)
    for old in aud_out.glob('*'):
        old.unlink()
    snd_map = {}
    all_snds = sorted([f for f in tmp_aud.iterdir() if f.is_file() and f.suffix.lower() in ('.mp3', '.wav')], key=lambda p: p.stat().st_size)
    aliases = ['shoot', 'hit', 'jump', 'pickup', 'explode', 'win', 'select', 'ko']
    for i, f in enumerate(all_snds[:len(aliases)]):
        dst = aud_out / f'{aliases[i]}{f.suffix.lower()}'
        shutil.copy2(f, dst)
        snd_map[aliases[i]] = dst.name
    print(f'[audio] {len(snd_map)} sounds ({sum(p.stat().st_size for p in aud_out.iterdir())//1024} KB)')

    # Parse all 31 XML RLE levels into compact solid/wrap/platform rects
    levels = []
    for li in range(1, 32):
        cid = exps.get(f'com.model.Levels_Level{li}')
        if not cid or cid not in bind:
            continue
        raw = bind[cid].decode('utf-8', 'replace')
        try:
            root = ET.fromstring(raw)
        except Exception:
            continue
        gw = int(root.attrib.get('w', '36'))
        gh = int(root.attrib.get('h', '36'))
        act = expand_rle(root.findtext('active', ''))
        # Compact solids & wrap edges as [x,y,kind] where kind: 1=solid, 2=plat, 3=wrap
        solids = []
        theme = 'lab'
        img_txt = root.findtext('image', '')
        if 'evil' in img_txt: theme = 'evil'
        elif 'home' in img_txt: theme = 'home'
        elif 'boss' in img_txt: theme = 'boss'
        elif 'building' in img_txt: theme = 'city'
        for idx, tok in enumerate(act[:gw * gh]):
            if tok == '-' or not tok:
                continue
            gx = idx % gw; gy = idx // gw
            if 'wrapedge' in tok:
                solids.append([gx, gy, 3])
            elif 'plat' in tok or 'scaff' in tok:
                solids.append([gx, gy, 2])
            elif tok.startswith('a_'):
                solids.append([gx, gy, 1])
        levels.append({'id': li, 'name': f'Arena {li:02d}', 'theme': theme, 'w': gw, 'h': gh, 'cells': solids})
    print(f'[bp3] parsed {len(levels)} XML RLE levels')

    data = {'width': 550, 'height': 550, 'fps': 30, 'titleBg': 'assets/bgs/title.jpg?v=1' if t_ok else None, 'fighters': fighters, 'levels': levels}
    (OUT / 'data').mkdir(parents=True, exist_ok=True)
    (OUT / 'data' / 'bp3_data.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    (OUT / 'data' / 'bp3_sounds.json').write_text(json.dumps(snd_map, indent=2))

    # Preview 384x160
    w, h = 384, 160
    cv = Image.new('RGBA', (w, h), (38, 44, 34, 255))
    d = ImageDraw.Draw(cv)
    for gx in range(0, w, 24): d.line([(gx, 0), (gx, h)], fill=(48, 56, 42, 255))
    for gy in range(0, h, 24): d.line([(0, gy), (w, gy)], fill=(48, 56, 42, 255))
    # Hex accent backing matching Nitrome title!
    d.rectangle([(0, 0), (w, 4)], fill='#4dc2f0')
    # Paste real extracted Blue, Orange, Green, Rex sprites
    for idx, f in enumerate(fighters[:4]):
        sp = spr_dir / f"{f['id']}.png"
        if sp.exists():
            im = Image.open(sp).convert('RGBA')
            sc = min(64 / im.width, 64 / im.height)
            im = im.resize((max(1, int(im.width * sc)), max(1, int(im.height * sc))), Image.Resampling.NEAREST)
            cv.alpha_composite(im, (148 + idx * 58, 28 + (idx % 2) * 18))
    vig = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    vd = ImageDraw.Draw(vig)
    for y in range(h):
        a = int(max(0, min(200, (y - 62) * 2.1)))
        vd.line([(0, y), (w, y)], fill=(12, 16, 12, a))
    cv = Image.alpha_composite(cv, vig)
    d = ImageDraw.Draw(cv)
    fb = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 19)
    fs = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 10)
    d.text((14, h - 54), 'TEST SUBJECT ARENA II', fill=(242, 248, 252), font=fb, stroke_width=2, stroke_fill=(12, 16, 12))
    d.text((15, h - 24), '1-4P BRAWLER · 8 FIGHTERS · 31 ARENAS', fill='#8be26b', font=fs, stroke_width=1, stroke_fill=(12, 16, 12))
    prev = OUT / 'assets' / 'previews' / 'bluepotion3.png'
    prev.parent.mkdir(parents=True, exist_ok=True)
    cv.convert('RGB').save(prev, optimize=True)
    print(f'[preview] {prev}')


if __name__ == '__main__':
    main()
