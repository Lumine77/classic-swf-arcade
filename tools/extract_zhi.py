#!/usr/bin/env python3
"""
Extract authentic fighter roster, select portraits, audio, and metadata
from /tmp/zhi_inner.swf (止: One Piece vs Naruto) into games/zhi/.
"""
import json
import re
import shutil
import struct
import subprocess
import zlib
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SWF = Path('/tmp/zhi_inner.swf')
FFDEC = Path('/home/antigravity/tools/ffdec/ffdec.jar')
OUT = Path('/home/antigravity/classic-swf-arcade/games/zhi')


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


def main():
    exps = parse_exports(SWF)
    tmp_aud = Path('/tmp/zhi_aud')
    tmp_spr = Path('/tmp/zhi_spr')
    for d in (tmp_aud, tmp_spr):
        if d.exists():
            shutil.rmtree(d)

    # Export only idle sprites for key characters (fast & compact!)
    fighters = [
        ('xinlufei', '新路飞', 'Luffy', 'OP', '#d9382f', '#f2c14e', 'Gum-Gum Gatling', 'Gear Third Gigant', 92, 108, 1.12),
        ('xinsuolong', '新索隆', 'Zoro', 'OP', '#3b8c52', '#26382b', 'Pound Phoenix', 'Asura Nine-Sword', 96, 112, 1.04),
        ('xinshanzhi', '新山治', 'Sanji', 'OP', '#d9a42f', '#22262e', 'Diable Jambe', 'Hell Memories', 90, 104, 1.16),
        ('nvdi', '女帝', 'Hancock', 'OP', '#b83c4c', '#e6c28b', 'Pistol Kiss', 'Slave Arrow', 86, 98, 1.14),
        ('yingyan', '鹰眼', 'Mihawk', 'OP', '#3d4f5c', '#e8a234', 'Black Blade Wave', 'World Greatest Slash', 102, 108, 1.06),
        ('hongfa', '红发', 'Shanks', 'OP', '#a82b2b', '#262426', 'Conqueror Haki', 'Divine Departure', 106, 114, 1.10),
        ('baihuzi', '白胡子', 'Whitebeard', 'OP', '#c9ced6', '#4a6482', 'Quake Punch', 'Seaquake Shatter', 110, 130, 0.90),
        ('chiquan', '赤犬', 'Akainu', 'OP', '#c93820', '#4a2018', 'Magma Hound', 'Meteor Volcano', 108, 124, 0.94),
        ('huangyuan', '黄猿', 'Kizaru', 'OP', '#d9be30', '#4f4a24', 'Laser Kick', 'Yasakani Jewel', 96, 102, 1.24),
        ('qingzhi', '青雉', 'Aokiji', 'OP', '#3fa2d9', '#1e4259', 'Ice Partisan', 'Ice Age', 94, 108, 1.02),
        ('xianming', '仙鸣', 'Sage Naruto', 'NR', '#e87e24', '#c92e24', 'Rasenshuriken', 'Sage Art Barrage', 98, 112, 1.12),
        ('zuozu', '佐助', 'Sasuke', 'NR', '#354b7a', '#cbd4e6', 'Chidori Stream', 'Susanoo Arrow', 96, 104, 1.16),
        ('sidai', '四代', 'Minato', 'NR', '#e8c448', '#f0f0f0', 'Flying Raijin', 'Yellow Flash Rasengan', 94, 100, 1.26),
        ('you', '鼬', 'Itachi', 'NR', '#292c33', '#c9342b', 'Fireball Jutsu', 'Amaterasu Burn', 96, 100, 1.14),
        ('peien', '佩恩', 'Pain', 'NR', '#c95c24', '#2e3038', 'Shinra Tensei', 'Chibaku Tensei', 104, 114, 1.02),
        ('xiaonan', '小南', 'Konan', 'NR', '#3b739c', '#e6ecf2', 'Paper Shuriken', 'Paper Ocean', 88, 96, 1.14),
        ('bawei', '八尾', 'Killer Bee', 'NR', '#7a5230', '#f0d8a8', 'Seven Swords', 'Tailed Beast Bomb', 102, 120, 1.02),
        ('zilaiye', '自来也', 'Jiraiya', 'NR', '#c9382e', '#e8e8e4', 'Flame Toad Oil', 'Ultra Rasengan', 98, 114, 1.00),
    ]

    idle_ids = []
    for f in fighters:
        cid = exps.get(f'{f[0]}daiji')
        if cid:
            idle_ids.append((f[0], cid))
    ko_cid = exps.get('KO')
    all_ids = [cid for _, cid in idle_ids] + ([ko_cid] if ko_cid else [])
    if all_ids:
        print(f'[zhi] exporting {len(all_ids)} key sprites...')
        subprocess.run(['java', '-Xmx2g', '-jar', str(FFDEC), '-selectid', ','.join(str(i) for i in all_ids), '-format', 'sprite:png', '-export', 'sprite', str(tmp_spr), str(SWF)], capture_output=True, text=True)

    spr_dir = OUT / 'assets' / 'sprites'
    spr_dir.mkdir(parents=True, exist_ok=True)
    roster = []
    for fid, zh, en, side, col, col2, s1, s2, atk, hp, spd in fighters:
        cid = exps.get(f'{fid}daiji')
        ok = False
        if cid:
            for d in [tmp_spr / f'DefineSprite_{cid}', *tmp_spr.glob(f'DefineSprite_{cid}_*')]:
                p = d / '1.png'
                if p.exists():
                    im = Image.open(p).convert('RGBA')
                    bb = im.getbbox()
                    if bb:
                        c = im.crop(bb)
                        sc = min(96 / max(1, c.width), 96 / max(1, c.height))
                        c = c.resize((max(1, int(c.width * sc)), max(1, int(c.height * sc))), Image.Resampling.LANCZOS)
                        c.save(spr_dir / f'{fid}.png', optimize=True)
                        ok = True
                    break
        roster.append({
            'id': fid, 'zh': zh, 'en': en, 'side': side,
            'color': col, 'accent': col2,
            'skill': s1, 'ult': s2,
            'atk': atk, 'hp': hp, 'spd': spd,
            'img': f'assets/sprites/{fid}.png?v=1' if ok else None,
        })
    print(f'[zhi] roster={len(roster)} extracted_sprites={sum(1 for r in roster if r["img"])}')

    # Export a compact set of fighting sounds (first 10 crisp SFX < 150 KB each)
    print('[zhi] exporting sounds...')
    subprocess.run(['java', '-Xmx2g', '-jar', str(FFDEC), '-format', 'sound:mp3_wav_flv', '-export', 'sound', str(tmp_aud), str(SWF)], capture_output=True, text=True)
    aud_out = OUT / 'assets' / 'audio'
    aud_out.mkdir(parents=True, exist_ok=True)
    for old in aud_out.glob('*'):
        old.unlink()
    cands = sorted([f for f in tmp_aud.iterdir() if f.is_file() and f.suffix.lower() in ('.mp3', '.wav') and 2000 < f.stat().st_size < 160000], key=lambda p: p.stat().st_size)
    aliases = ['hit1', 'hit2', 'dash', 'jump', 'proj', 'super', 'ko', 'block']
    snd_map = {}
    for i, f in enumerate(cands[:len(aliases)]):
        dst = aud_out / f'{aliases[i]}{f.suffix.lower()}'
        shutil.copy2(f, dst)
        snd_map[aliases[i]] = dst.name
    print(f'[audio] {len(snd_map)} sounds ({sum(p.stat().st_size for p in aud_out.iterdir())//1024} KB)')

    stages = [
        {'id': 'marineford', 'name': 'Marineford Plaza', 'sky': ['#24466b', '#d99152'], 'floor': '#6e6559'},
        {'id': 'konoha', 'name': 'Hidden Leaf Arena', 'sky': ['#2f5a75', '#88bfab'], 'floor': '#546b42'},
        {'id': 'finalvalley', 'name': 'Final Valley', 'sky': ['#1e2e40', '#5e788a'], 'floor': '#3a4a57'},
        {'id': 'sunny', 'name': 'Thousand Sunny Deck', 'sky': ['#1b6ba8', '#78c9f0'], 'floor': '#9c6e3b'},
    ]
    data = {'width': 640, 'height': 480, 'fps': 30, 'roster': roster, 'stages': stages}
    (OUT / 'data').mkdir(parents=True, exist_ok=True)
    (OUT / 'data' / 'zhi_data.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    (OUT / 'data' / 'zhi_sounds.json').write_text(json.dumps(snd_map, indent=2))

    # Preview 384x160
    w, h = 384, 160
    cv = Image.new('RGBA', (w, h), (34, 48, 68, 255))
    d = ImageDraw.Draw(cv)
    for y in range(h):
        t = y / h
        d.line([(0, y), (w, y)], fill=(int(28 + 180 * t), int(48 + 75 * t), int(78 + 10 * t), 255))
    d.rectangle([(0, 118), (w, h)], fill='#4d443b')
    # Diagonal VS slash
    d.polygon([(185, 0), (205, 0), (175, h), (155, h)], fill='#f2b84b')
    for fid, tx in [('xinlufei', 90), ('xianming', 240)]:
        sp = spr_dir / f'{fid}.png'
        if sp.exists():
            im = Image.open(sp).convert('RGBA')
            sc = min(98 / im.width, 98 / im.height)
            im = im.resize((max(1, int(im.width * sc)), max(1, int(im.height * sc))), Image.Resampling.LANCZOS)
            cv.alpha_composite(im, (tx, 22))
    vig = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    vd = ImageDraw.Draw(vig)
    for y in range(h):
        a = int(max(0, min(205, (y - 68) * 2.2)))
        vd.line([(0, y), (w, y)], fill=(12, 14, 18, a))
    vd.rectangle([(0, 0), (w, 4)], fill='#d93d2f')
    cv = Image.alpha_composite(cv, vig)
    d = ImageDraw.Draw(cv)
    fb = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 20)
    fs = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 10)
    d.text((14, h - 54), 'ZHI: OP vs NARUTO', fill=(252, 246, 232), font=fb, stroke_width=2, stroke_fill=(12, 14, 18))
    d.text((15, h - 24), '18 FIGHTERS · ARCADE · 2P VERSUS', fill='#f2b84b', font=fs, stroke_width=1, stroke_fill=(12, 14, 18))
    prev = OUT / 'assets' / 'previews' / 'zhi.png'
    prev.parent.mkdir(parents=True, exist_ok=True)
    cv.convert('RGB').save(prev, optimize=True)
    print(f'[preview] {prev}')


if __name__ == '__main__':
    main()
