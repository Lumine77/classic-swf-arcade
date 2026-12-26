#!/usr/bin/env python3
"""
Extract authentic audio SFX from downloaded flash.homes SWFs AND generate crisp
local 384x160 arcade preview cards from each SWF's official flash.homes screenshot
(converted & stored locally — zero external requests at runtime!).
Usage: python3 tools/extract_fh_assets.py <batch_number>
"""
import io
import json
import re
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

FFDEC = Path('/home/antigravity/tools/ffdec/ffdec.jar')
SWF_DIR = Path('/home/antigravity/swfs/flash_homes')
ARCADE = Path('/home/antigravity/classic-swf-arcade')
MANIFEST = json.loads(Path('/tmp/fh_manifest.json').read_text())

META = {
    # Batch 8
    'crazy_flasher2':  ('CRAZY FLASHER 2',   'STREET BRAWLER · COMBOS & GUNS',    '#d94a38'),
    'crazy_flasher3':  ('CRAZY FLASHER 3',   'RING FIGHT · ARMORY & MERCENARIES', '#e07b2b'),
    'electricman2':    ('ELECTRICMAN 2 HS',  'SLOW-MO STICKMAN TOURNAMENT',       '#e8b838'),
    'kof_wing':        ('KOF WING v1.3',     'KY0 · IORI · MAI · MAX DESPERATION','#d93829'),
    'bvn':             ('BLEACH vs NARUTO',  '10 FIGHTERS · ASSISTS · BANKAI',    '#e08a2b'),
    'double_edged':    ('DOUBLE EDGED',      'NITROME 2P SPARTAN BRAWLER',        '#c99632'),
    'stick_badminton': ('STICK BADMINTON 2', 'PHYSICS 1P/2P SMASH TOURNAMENT',    '#4ea8de'),
    'dream_journey2':  ('DREAM JOURNEY 2',   'WUKONG · SANZANG · BAJIE ARPG',     '#e89834'),
    # Batch 9
    'strike_force':    ('STRIKE FORCE',      '4 CLASSES · TDM / CTF / DOMINATION','#5698c9'),
    'contra_flash':    ('CONTRA 2P',         'S/L/M WEAPONS · CLASSIC RUN-N-GUN', '#d94a38'),
    'metal_slug_fl':   ('METAL SLUG FLASH',  'H/R/S WEAPONS · POWs · SLUG TANK',  '#d98b2b'),
    'raiden_flash':    ('RAIDEN CLASSIC',    'VERTICAL SHMUP · VULCAN / LASER',   '#3b9fc9'),
    'tank_battle':     ('FULL METAL TANK',   'EAGLE BASE · BRICK/STEEL · 2P',     '#6ba84f'),
    'stick_sniper':    ('STICK SNIPER 4',    'SCOPE ZOOM · WIND · TACTICAL OPS',  '#c94432'),
    'mario_classic':   ('SUPER MARIO',       'MUSHROOM · FIRE FLOWER · 4 WORLDS', '#d93d2f'),
    'dino_cadillac':   ('CADILLACS & DINOS', '2P ARCADE BEAT-EM-UP · WEAPONS',    '#d48e2a'),
    # Batch 10
    'kingdom_rush':    ('KINGDOM RUSH',      '4 TOWER TREES · METEOR & BARRACKS', '#d9a42f'),
    'bloons_td4':      ('BLOONS TD 4',       'MONKEY TOWERS · MOAB POPPING',      '#4eb848'),
    'age_of_war2':     ('AGE OF WAR 2',      '5 AGES EVOLUTION · BASE TURRETS',   '#c95e2b'),
    'stick_war':       ('STICK WAR',         'MINERS · SWORD · ARCHER · GIANT',   '#d4a234'),
    'carrot_td':       ('CARROT FANTASY',    'BOTTLE / FAN / SUN · CLEAR PROPS',  '#e8832c'),
    'pvz_flash':       ('PLANTS vs ZOMBIES', '5-LANE LAWN · SUNFLOWERS & PEAS',   '#58b847'),
    'gem_defense':     ('GEMCRAFT DEFENSE',  'COMBINE GEMS · POISON/ICE/CHAIN',   '#39b8b0'),
    'castle_defend':   ('DEFEND CASTLE',     'GRAB & FLING · ARCHERS & WIZARDS',  '#c94a32'),
    # Batch 11
    'magic_tower':     ('MAGIC TOWER',       '21 FLOORS · KEYS & TACTICAL RPG',   '#d99c2b'),
    'gold_miner2p':    ('GOLD MINER 2P',     '1P/2P CLAW · DIAMONDS & SHOP',      '#e8b82e'),
    'doodle_jump':     ('DOODLE JUMP',       'SPRINGS · JETPACK · INFINITE CLIMB','#66b848'),
    'big_fish':        ('FEEDING FRENZY',    'EAT SMALLER · GROW · DODGE SHARKS', '#3b9fc9'),
    'down100':         ('NS-SHAFT 100F',     'SPIKES · SPRINGS · CONVEYOR DROP',  '#d9532f'),
    'zuma_classic':    ('ZUMA CLASSIC',      '360° MARBLE CHAIN MATCH-3',         '#d98b2b'),
    'hardest_game2':   ('HARDEST GAME 2',    'PRECISION DODGE · 10 STAGES',       '#4a89d9'),
    'money_movers':    ('MONEY MOVERS',      '2P CO-OP PRISON BREAK PUZZLE',      '#e08e2b'),
}

SND_ALIASES = ['hit', 'shoot', 'boom', 'jump', 'coin', 'super', 'win', 'lose', 'click']


def fetch_official_screenshot(code: str) -> Image.Image | None:
    try:
        req = urllib.request.Request(f'https://flash.homes/flash/{code}', headers={'User-Agent': 'Mozilla/5.0'})
        html = urllib.request.urlopen(req, timeout=12).read().decode('utf-8', 'replace')
        urls = re.findall(r'https://screenshots\.flash\.homes/[0-9a-f]{64}\.webp', html)
        for u in urls[:3]:
            try:
                raw = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=12).read()
                im = Image.open(io.BytesIO(raw)).convert('RGBA')
                if im.width >= 120 and im.height >= 80:
                    return im
            except Exception:
                pass
    except Exception:
        pass
    return None


def make_preview(slug: str, code: str, out_png: Path):
    title, sub, accent = META[slug]
    w, h = 384, 160
    cv = Image.new('RGBA', (w, h), (28, 32, 30, 255))
    shot = fetch_official_screenshot(code)
    if shot:
        sc = max(w / shot.width, h / shot.height)
        rs = shot.resize((max(w, int(shot.width * sc)), max(h, int(shot.height * sc))), Image.Resampling.LANCZOS)
        cx = (rs.width - w) // 2
        cy = (rs.height - h) // 2
        cv.alpha_composite(rs.crop((cx, cy, cx + w, cy + h)))
    else:
        d0 = ImageDraw.Draw(cv)
        for gx in range(0, w, 24): d0.line([(gx, 0), (gx, h)], fill=(38, 44, 42, 255))
        for gy in range(0, h, 24): d0.line([(0, gy), (w, gy)], fill=(38, 44, 42, 255))

    vig = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    vd = ImageDraw.Draw(vig)
    for y in range(h):
        a = int(max(0, min(220, (y - 54) * 2.25)))
        vd.line([(0, y), (w, y)], fill=(12, 14, 16, a))
    vd.rectangle([(0, 0), (w, 4)], fill=accent)
    cv = Image.alpha_composite(cv, vig)
    d = ImageDraw.Draw(cv)
    try:
        fb = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 21)
        fs = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 10)
    except Exception:
        fb = fs = ImageFont.load_default()
    d.text((13, h - 54), title, fill=(250, 246, 236), font=fb, stroke_width=2, stroke_fill=(10, 12, 14))
    d.text((14, h - 24), sub, fill='#f5c969', font=fs, stroke_width=1, stroke_fill=(10, 12, 14))
    out_png.parent.mkdir(parents=True, exist_ok=True)
    cv.convert('RGB').save(out_png, optimize=True)


def extract_sounds(slug: str, swf_path: Path, out_dir: Path):
    tmp = Path(f'/tmp/fh_aud_{slug}')
    if tmp.exists():
        shutil.rmtree(tmp)
    tmp.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ['timeout', '35', 'java', '-Xmx2g', '-jar', str(FFDEC), '-format', 'sound:mp3_wav_flv', '-export', 'sound', str(tmp), str(swf_path)],
        capture_output=True, text=True
    )
    aud_dir = out_dir / 'assets' / 'audio'
    aud_dir.mkdir(parents=True, exist_ok=True)
    for old in aud_dir.glob('*'):
        old.unlink()
    cands = sorted(
        [f for f in tmp.iterdir() if f.is_file() and f.suffix.lower() in ('.mp3', '.wav') and 800 < f.stat().st_size < 220000],
        key=lambda p: p.stat().st_size
    )
    snd_map = {}
    for i, f in enumerate(cands[:len(SND_ALIASES)]):
        alias = SND_ALIASES[i]
        dst = aud_dir / f'{alias}{f.suffix.lower()}'
        shutil.copy2(f, dst)
        snd_map[alias] = dst.name
    (out_dir / 'data').mkdir(parents=True, exist_ok=True)
    (out_dir / 'data' / 'sounds.json').write_text(json.dumps(snd_map, indent=2))
    return len(snd_map), sum(p.stat().st_size for p in aud_dir.iterdir()) // 1024


def main():
    batch = int(sys.argv[1]) if len(sys.argv) > 1 else 8
    items = [m for m in MANIFEST if m['batch'] == batch]
    for it in items:
        slug = it['slug']
        inner = Path(f'/tmp/fh_inner_{slug}.swf')
        swf = inner if inner.exists() and slug in ('contra_flash', 'mario_classic', 'pvz_flash') else (SWF_DIR / f'{slug}.swf')
        gdir = ARCADE / 'games' / slug
        gdir.mkdir(parents=True, exist_ok=True)
        make_preview(slug, it['code'], gdir / 'assets' / 'previews' / f'{slug}.png')
        n_snd, kb_snd = extract_sounds(slug, swf, gdir)
        print(f'[B{batch} {slug:16s}] preview=OK sounds={n_snd} ({kb_snd} KB)')


if __name__ == '__main__':
    main()
