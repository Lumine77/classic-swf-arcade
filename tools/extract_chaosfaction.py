#!/usr/bin/env python3
"""
Extract 100% authentic assets, arenas, collision geometry, sprites, weapons,
characters, audio, and Hub previews for Batch 5:
- CF1 (疯狂小人战斗.swf): Lock Legion Smash Brawler (600x400 @ 30fps)
- CF2 (疯狂小人战斗2.swf): Chaos Faction 2 v6 (800x600 @ 38fps)

CRITICAL: CF2's arena container DefineSprite_5203 uses PlaceObject3 (tag 70)
for its bg/fg layers alongside PlaceObject2 (tag 26) for invisible collision
markers (4843 platforms, 4844 walls, 86 spawns). We parse both tags and
NEVER export 5203 directly.
"""
import glob
import json
import os
import re
import shutil
import struct
import subprocess
import sys
from PIL import Image, ImageDraw

ROOT = "/home/antigravity/classic-swf-arcade"
SWF1_PATH = "/home/antigravity/swfs/疯狂小人战斗.swf"
SWF2_PATH = "/home/antigravity/swfs/疯狂小人战斗2.swf"
OUT_DIR = os.path.join(ROOT, "games/chaosfaction")
VERIFY_DIR = "/tmp/cf_verify"
FFDEC = ["java", "-Xmx2g", "-jar", "/home/antigravity/tools/ffdec/ffdec.jar"]

sys.path.insert(0, os.path.join(ROOT, "tools"))
import extract_boxhead as eb

for sub in [
    "assets/cf1/stages",
    "assets/cf1/sprites",
    "assets/audio/cf1",
    "assets/cf2/arenas",
    "assets/cf2/sprites",
    "assets/audio/cf2",
    "assets/previews",
    "data",
]:
    os.makedirs(os.path.join(OUT_DIR, sub), exist_ok=True)
os.makedirs(VERIFY_DIR, exist_ok=True)


def _bit_reader(buf, byte_off=0):
    bits = "".join(f"{b:08b}" for b in buf[byte_off:])
    pos = [0]

    def ub(n):
        if n == 0:
            return 0
        v = int(bits[pos[0] : pos[0] + n], 2)
        pos[0] += n
        return v

    def sb(n):
        if n == 0:
            return 0
        v = ub(n)
        return v - (1 << n) if (v & (1 << (n - 1))) else v

    def align():
        r = pos[0] % 8
        if r:
            pos[0] += 8 - r

    def byte_pos():
        return byte_off + (pos[0] + 7) // 8

    return ub, sb, align, byte_pos


def parse_matrix_at(td, q):
    ub, sb, align, bp = _bit_reader(td, q)
    sx, sy, r0, r1 = 1.0, 1.0, 0.0, 0.0
    if ub(1):
        nb = ub(5)
        sx = sb(nb) / 65536.0
        sy = sb(nb) / 65536.0
    if ub(1):
        nb = ub(5)
        r0 = sb(nb) / 65536.0
        r1 = sb(nb) / 65536.0
    nb = ub(5)
    tx = sb(nb) / 20.0
    ty = sb(nb) / 20.0
    align()
    return (sx, r0, r1, sy, tx, ty), bp()


def parse_cxform_at(td, q):
    ub, sb, align, bp = _bit_reader(td, q)
    has_add = ub(1)
    has_mul = ub(1)
    nb = ub(4)
    if has_mul:
        for _ in range(4):
            sb(nb)
    if has_add:
        for _ in range(4):
            sb(nb)
    align()
    return bp()


def parse_sprite_by_frame_v3(raw):
    """Parse PlaceObject2 (26), PlaceObject3 (70), and RemoveObject2 (28) per frame."""
    p, fr = 0, 1
    active = {}
    frames = {}
    while p + 2 <= len(raw):
        tcl = struct.unpack("<H", raw[p : p + 2])[0]
        p += 2
        tt, tl = tcl >> 6, tcl & 0x3F
        if tl == 0x3F:
            tl = struct.unpack("<I", raw[p : p + 4])[0]
            td = raw[p + 4 : p + 4 + tl]
            p += 4 + tl
        else:
            td = raw[p : p + tl]
            p += tl
        if tt == 0:
            break
        elif tt == 1:
            frames[fr] = [(v[0], v[1], v[2], d) for d, v in sorted(active.items())]
            fr += 1
        elif tt == 28:
            depth = struct.unpack("<H", td[:2])[0]
            active.pop(depth, None)
        elif tt in (26, 70):
            f1 = td[0]
            f2 = td[1] if tt == 70 else 0
            q = 2 if tt == 70 else 1
            depth = struct.unpack("<H", td[q : q + 2])[0]
            q += 2
            if tt == 70 and ((f2 & 0x08) or ((f2 & 0x10) and (f1 & 0x02))):
                q = td.index(b"\x00", q) + 1
            cid = None
            if f1 & 0x02:
                cid = struct.unpack("<H", td[q : q + 2])[0]
                q += 2
            mat = None
            if f1 & 0x04:
                mat, q = parse_matrix_at(td, q)
            if f1 & 0x08:
                q = parse_cxform_at(td, q)
            if f1 & 0x10:
                q += 2
            name = None
            if f1 & 0x20:
                nul = td.index(b"\x00", q)
                name = td[q:nul].decode("latin1", "replace")
                q = nul + 1
            prev = active.get(depth)
            if (f1 & 0x01) and prev:
                active[depth] = (
                    cid if cid is not None else prev[0],
                    name if name is not None else prev[1],
                    mat if mat is not None else prev[2],
                )
            elif cid is not None:
                active[depth] = (
                    cid,
                    name,
                    mat if mat is not None else (1.0, 0.0, 0.0, 1.0, 0.0, 0.0),
                )
    return frames


def get_sound_exports(swf):
    raw = swf["raw"]
    nbits = raw[8] >> 3
    pos = 8 + (5 + 4 * nbits + 7) // 8 + 4
    snd_ids = set()
    exports = {}
    while pos + 2 <= len(raw):
        tcl = struct.unpack("<H", raw[pos : pos + 2])[0]
        pos += 2
        tt, tl = tcl >> 6, tcl & 0x3F
        if tl == 0x3F:
            tl = struct.unpack("<I", raw[pos : pos + 4])[0]
            td = raw[pos + 4 : pos + 4 + tl]
            pos += 4 + tl
        else:
            td = raw[pos : pos + tl]
            pos += tl
        if tt == 0:
            break
        elif tt == 14:
            snd_ids.add(struct.unpack("<H", td[:2])[0])
        elif tt == 56:
            cnt = struct.unpack("<H", td[:2])[0]
            q = 2
            for _ in range(cnt):
                cid = struct.unpack("<H", td[q : q + 2])[0]
                q += 2
                nul = td.index(b"\x00", q)
                nm = td[q:nul].decode("latin1", "replace")
                q = nul + 1
                if cid in snd_ids:
                    exports[cid] = nm
    return exports


def sanitize_key(s):
    s = os.path.splitext(s)[0]
    s = re.sub(r"[^a-zA-Z0-9]+", "_", s.lower()).strip("_")
    return s or "snd"


def ffdec_export_sprites(swf_path, cids, out_dir, batch_size=24):
    os.makedirs(out_dir, exist_ok=True)
    todo = [c for c in sorted(set(cids)) if c and not glob.glob(os.path.join(out_dir, f"DefineSprite_{c}*"))]
    for i in range(0, len(todo), batch_size):
        chunk = todo[i : i + batch_size]
        sel = ",".join(str(c) for c in chunk)
        print(f"  FFDec sprites [{os.path.basename(swf_path)}] batch {i // batch_size + 1}: {len(chunk)} ({chunk[0]}..{chunk[-1]})")
        subprocess.run(
            FFDEC + ["-selectid", sel, "-format", "sprite:png", "-export", "sprite", out_dir, swf_path],
            capture_output=True, text=True, check=False,
        )


def ffdec_export_sounds(swf_path, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    if any(f.endswith((".mp3", ".wav")) for f in os.listdir(out_dir)):
        return
    print(f"  FFDec sounds [{os.path.basename(swf_path)}] -> {out_dir}")
    subprocess.run(
        FFDEC + ["-export", "sound", out_dir, swf_path],
        capture_output=True, text=True, check=False,
    )


def find_sprite_dir(base_dir, cid):
    exact = os.path.join(base_dir, f"DefineSprite_{cid}")
    if os.path.isdir(exact):
        return exact
    hits = glob.glob(os.path.join(base_dir, f"DefineSprite_{cid}_*"))
    return hits[0] if hits else None


def load_sprite_frame(base_dir, swf, cid, fnum=1):
    sdir = find_sprite_dir(base_dir, cid)
    if not sdir:
        return None
    fpng = os.path.join(sdir, f"{fnum}.png")
    if not os.path.exists(fpng):
        pngs = sorted([f for f in os.listdir(sdir) if f.endswith(".png")], key=lambda s: int(os.path.splitext(s)[0]))
        if not pngs:
            return None
        fpng = os.path.join(sdir, pngs[0])
    im = Image.open(fpng).convert("RGBA")
    f1 = os.path.join(sdir, "1.png")
    im1 = im if fpng == f1 or not os.path.exists(f1) else Image.open(f1).convert("RGBA")
    bb = im1.getbbox()
    cb = eb.get_char_bounds(swf, cid)
    if bb and cb:
        # Registration point (0,0) in PNG pixel coords
        ox = bb[0] - cb[0]
        oy = bb[1] - cb[1]
    elif cb:
        ox = -cb[0]
        oy = -cb[1]
    else:
        ox = im.width / 2.0
        oy = im.height / 2.0
    return im, ox, oy


def place_layer(canvas, im, ox, oy, mat, off_x=0.0, off_y=0.0):
    sx, r0, r1, sy, tx, ty = mat
    if abs(sx) < 0.02 or abs(sy) < 0.02:
        return
    work = im
    wx, wy = ox, oy
    if sx < 0:
        work = work.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        wx = work.width - wx
        sx = -sx
    if sy < 0:
        work = work.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        wy = work.height - wy
        sy = -sy
    if abs(sx - 1.0) > 0.02 or abs(sy - 1.0) > 0.02:
        nw = max(1, round(work.width * sx))
        nh = max(1, round(work.height * sy))
        if nw > 3000 or nh > 3000:
            return
        work = work.resize((nw, nh), Image.Resampling.LANCZOS)
        wx *= sx
        wy *= sy
    dx = round(off_x + tx - wx)
    dy = round(off_y + ty - wy)
    if dx >= canvas.width or dy >= canvas.height or dx + work.width <= 0 or dy + work.height <= 0:
        return
    # Safe crop-composite for partially offscreen layers
    sx0 = max(0, -dx)
    sy0 = max(0, -dy)
    sx1 = min(work.width, canvas.width - dx)
    sy1 = min(work.height, canvas.height - dy)
    if sx1 <= sx0 or sy1 <= sy0:
        return
    canvas.alpha_composite(work.crop((sx0, sy0, sx1, sy1)), (dx + sx0, dy + sy0))


def pack_atlas(entries, out_png, max_w=2048, pad=4):
    entries = [e for e in entries if e[1] is not None]
    entries.sort(key=lambda e: e[1].height, reverse=True)
    x, y, row_h, used_w = pad, pad, 0, 0
    placed = []
    for key, im, ox, oy in entries:
        if x + im.width + pad > max_w:
            x = pad
            y += row_h + pad
            row_h = 0
        placed.append((key, im, x, y, ox, oy))
        used_w = max(used_w, x + im.width + pad)
        x += im.width + pad
        row_h = max(row_h, im.height)
    total_h = y + row_h + pad
    atlas = Image.new("RGBA", (max(64, used_w), max(64, total_h)), (0, 0, 0, 0))
    meta = {}
    for key, im, px, py, ox, oy in placed:
        atlas.alpha_composite(im, (px, py))
        meta[key] = {"x": px, "y": py, "w": im.width, "h": im.height, "ox": round(ox, 1), "oy": round(oy, 1)}
    atlas.save(out_png, optimize=True)
    return meta


def trim_img(im, ox, oy, max_h=120):
    bb = im.getbbox()
    if not bb:
        return None
    crop = im.crop(bb)
    nx, ny = ox - bb[0], oy - bb[1]
    if crop.height > max_h:
        sc = max_h / float(crop.height)
        crop = crop.resize((max(1, round(crop.width * sc)), max(1, round(crop.height * sc))), Image.Resampling.LANCZOS)
        nx *= sc
        ny *= sc
    return crop, nx, ny


def extract_cf1(skip_ffdec=False, skip_audio=False):
    print("\n================ EXTRACTING CF1 (疯狂小人战斗.swf) ================")
    swf = eb.parse_swf(SWF1_PATH)
    tmp_spr = "/tmp/cf1_export_sprites"
    tmp_snd = "/tmp/cf1_export_audio"

    # Audio
    snd_map = {}
    if not skip_audio:
        ffdec_export_sounds(SWF1_PATH, tmp_snd)
    exports = get_sound_exports(swf)
    files = os.listdir(tmp_snd) if os.path.isdir(tmp_snd) else []
    for cid, nm in sorted(exports.items()):
        pat = f"{cid}_"
        hit = next((f for f in files if f.startswith(pat)), None)
        if hit:
            ext = os.path.splitext(hit)[1].lower()
            key = sanitize_key(nm)
            dst_name = f"{key}{ext}"
            shutil.copy2(os.path.join(tmp_snd, hit), os.path.join(OUT_DIR, "assets/audio/cf1", dst_name))
            snd_map[key] = dst_name
    with open(os.path.join(OUT_DIR, "data/cf1_sounds.json"), "w") as fp:
        json.dump(snd_map, fp, indent=2, sort_keys=True)
    print(f"  CF1 sounds copied: {len(snd_map)}")

    # Stages & geometry
    STAGE_DEFS = [
        ("Rooftop", 726, 732, 718, "rooftop"),
        ("Mogadishu", 832, 838, 835, "mogadishu"),
        ("B52", 873, 875, 879, "b52"),
        ("Space", 886, 901, 905, "space"),
    ]
    FIGHTER_DEFS = [
        ("SBLPlayer", "StrawberryLock", 208, 118, 0.5, 0.5, 0.5, "#e0485a", "energy"),
        ("PeachPlayer", "PeachLock", 544, 429, 0.4, 0.5, 0.6, "#f4a261", "rocket"),
        ("TrashPlayer", "TrashLock", 409, 333, 0.6, 0.4, 0.5, "#607d8b", "garbage"),
        ("CoffeePlayer", "CoffeeLock", 302, 237, 0.4, 0.7, 0.4, "#8d5524", "poop"),
        ("DefaultPlayer", "BallLock", 685, 566, 0.5, 0.5, 0.5, "#d63031", "energy"),
        ("AuberginePlayer", "AubergineLock", 115, 18, 0.5, 0.6, 0.4, "#4b6584", "pencil"),
    ]
    ITEM_CIDS = [9, 61, 63, 77, 266, 368, 432, 489, 600, 852, 705, 735]

    needed = set(ITEM_CIDS)
    for _, _, fcid, pcid, *_ in FIGHTER_DEFS:
        needed.update([fcid, pcid])
    stage_children = {}
    MARKER_PREFIXES = ("Fixed", "Moving", "SpawnP", "SpawnH", "Boom", "Killer", "AI")
    for sname, scid, bgcid, thcid, _ in STAGE_DEFS:
        needed.update([bgcid, thcid])
        frs = parse_sprite_by_frame_v3(swf["sprites"][scid])
        items = frs.get(1, [])
        stage_children[sname] = items
        for c, n, m, d in items:
            if c and c in swf["sprites"] and not (n and n.startswith(MARKER_PREFIXES)):
                needed.add(c)
    if not skip_ffdec:
        ffdec_export_sprites(SWF1_PATH, needed, tmp_spr, batch_size=24)

    # Pack CF1 fighters/poses/items atlas
    entries = []
    fighter_meta = []
    for fid, disp, fcid, pcid, wt, spd, pwr, tint, spec in FIGHTER_DEFS:
        loaded_pose = load_sprite_frame(tmp_spr, swf, pcid, 1)
        if loaded_pose:
            tr = trim_img(*loaded_pose, max_h=96)
            if tr:
                entries.append((f"pose_{fid}", tr[0], tr[1], tr[2]))
        # Sample fighter idle/walk/attack from sprite frames if multiple
        sdir = find_sprite_dir(tmp_spr, fcid)
        f_keys = []
        if sdir:
            pngs = sorted([f for f in os.listdir(sdir) if f.endswith(".png")], key=lambda s: int(os.path.splitext(s)[0]))
            pick_idxs = sorted(set([0, min(len(pngs) - 1, 1), min(len(pngs) - 1, 3), min(len(pngs) - 1, 6)])) if pngs else []
            for ii, pi in enumerate(pick_idxs):
                fnum = int(os.path.splitext(pngs[pi])[0])
                ld = load_sprite_frame(tmp_spr, swf, fcid, fnum)
                if ld:
                    tr = trim_img(*ld, max_h=88)
                    if tr:
                        k = f"f_{fid}_{ii}"
                        entries.append((k, tr[0], tr[1], tr[2]))
                        f_keys.append(k)
        fighter_meta.append({
            "id": fid, "name": disp, "weight": wt, "speed": spd, "power": pwr,
            "color": tint, "special": spec, "poseKey": f"pose_{fid}", "frames": f_keys,
        })

    for key, cid in [
        ("star", 9), ("mine", 61), ("grenade", 63), ("pencil", 77), ("poop", 266),
        ("garbage", 368), ("rocket", 432), ("bullet", 489), ("energy", 600), ("shield", 852),
    ]:
        ld = load_sprite_frame(tmp_spr, swf, cid, 1)
        if ld:
            tr = trim_img(*ld, max_h=54)
            if tr:
                entries.append((f"item_{key}", tr[0], tr[1], tr[2]))

    atlas_meta = pack_atlas(entries, os.path.join(OUT_DIR, "assets/cf1/sprites/cf1_atlas.png"), max_w=2048)
    print(f"  CF1 atlas packed: {len(atlas_meta)} sprites")

    # Build CF1 stages data + clean BG & FG composites + thumbs
    stages_out = []
    for sname, scid, bgcid, thcid, music in STAGE_DEFS:
        items = stage_children[sname]
        fixed, moving, spawnP, spawnH, booms, killers = [], [], [], [], [], []
        min_x, max_x, min_y, max_y = 1e9, -1e9, 1e9, -1e9
        for c, n, m, d in items:
            if not n:
                continue
            cb = eb.get_char_bounds(swf, c)
            if n.startswith("SpawnP"):
                spawnP.append({"name": n, "x": round(m[4], 1), "y": round(m[5], 1)})
                continue
            if not cb:
                continue
            x0 = m[4] + cb[0] * m[0]
            x1 = m[4] + cb[2] * m[0]
            y0 = m[5] + cb[1] * m[3]
            y1 = m[5] + cb[3] * m[3]
            rx, ry = min(x0, x1), min(y0, y1)
            rw, rh = abs(x1 - x0), abs(y1 - y0)
            rect = {"name": n, "x": round(rx, 1), "y": round(ry, 1), "w": round(rw, 1), "h": round(rh, 1)}
            if n.startswith("Fixed"):
                fixed.append(rect)
                min_x, max_x = min(min_x, rx), max(max_x, rx + rw)
                min_y, max_y = min(min_y, ry), max(max_y, ry + rh)
            elif n.startswith("Moving"):
                moving.append(rect)
            elif n.startswith("SpawnH"):
                spawnH.append(rect)
            elif n.startswith("Boom"):
                booms.append(rect)
            elif n.startswith("Killer"):
                killers.append(rect)

        # Compute clean stage canvas enclosing all playable geometry
        if min_x > max_x:
            min_x, max_x, min_y, max_y = -200, 800, -100, 420
        pad_x, pad_top, pad_bot = 140, 180, 120
        wx0 = round(min(min_x - pad_x, -260 if sname != "B52" else 0))
        wx1 = round(max(max_x + pad_x, 900 if sname != "B52" else 1020))
        wy0 = round(min(min_y - pad_top, -220))
        wy1 = round(max(max_y + pad_bot, 480))
        # Clamp stage image dimensions to sensible size centered on geometry
        cw = min(1400, max(640, wx1 - wx0))
        ch = min(760, max(440, wy1 - wy0))
        if sname == "Mogadishu":
            wx0, wy0, cw, ch = -320, -140, 1600, 620
        elif sname == "B52":
            wx0, wy0, cw, ch = -60, -160, 1140, 560
        elif sname == "Space":
            wx0, wy0, cw, ch = -680, -280, 1480, 780
        else:
            wx0, wy0, cw, ch = -240, -160, 1120, 600

        # Background image (stretched cleanly to stage canvas / viewport)
        bg_ld = load_sprite_frame(tmp_spr, swf, bgcid, 1)
        if bg_ld:
            bim = bg_ld[0].resize((800, 500), Image.Resampling.LANCZOS)
            bim.convert("RGB").save(os.path.join(OUT_DIR, f"assets/cf1/stages/{sname}_bg.png"), optimize=True)

        # Thumbnail
        th_ld = load_sprite_frame(tmp_spr, swf, thcid, 1)
        if th_ld:
            tr = trim_img(*th_ld, max_h=160)
            if tr:
                tr[0].save(os.path.join(OUT_DIR, f"assets/cf1/stages/{sname}_thumb.png"), optimize=True)

        # Foreground visual elements
        fg = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
        if sname in ("Rooftop", "Mogadishu", "Space"):
            fdr = ImageDraw.Draw(fg)
            for r in fixed:
                rx, ry, rw, rh = r["x"] - wx0, r["y"] - wy0, r["w"], r["h"]
                if sname == "Rooftop":
                    fdr.rectangle([rx, ry, rx + rw, ry + rh], fill=(56, 62, 74, 255), outline=(22, 26, 32, 255), width=2)
                    fdr.rectangle([rx, ry, rx + rw, ry + 8], fill=(116, 126, 144, 255))
                elif sname == "Space":
                    fdr.rectangle([rx, ry, rx + rw, ry + rh], fill=(64, 80, 108, 255), outline=(140, 180, 224, 255), width=2)
                else:
                    fdr.rectangle([rx, ry, rx + rw, ry + rh], fill=(166, 134, 96, 255), outline=(72, 54, 34, 255), width=2)
        for c, n, m, d in items:
            if not c or c not in swf["sprites"] or (n and n.startswith(MARKER_PREFIXES)):
                continue
            ld = load_sprite_frame(tmp_spr, swf, c, 1)
            if ld:
                place_layer(fg, ld[0], ld[1], ld[2], m, -wx0, -wy0)
        fg.save(os.path.join(OUT_DIR, f"assets/cf1/stages/{sname}_fg.png"), optimize=True)

        # Debug overlay for alignment verification
        if sname in ("Rooftop", "B52"):
            ov = Image.new("RGBA", (cw, ch), (28, 34, 48, 255))
            ov.alpha_composite(fg)
            dr = ImageDraw.Draw(ov)
            for r in fixed:
                dr.rectangle([r["x"] - wx0, r["y"] - wy0, r["x"] - wx0 + r["w"], r["y"] - wy0 + r["h"]], outline=(0, 255, 100, 255), width=2)
            for r in moving:
                dr.rectangle([r["x"] - wx0, r["y"] - wy0, r["x"] - wx0 + r["w"], r["y"] - wy0 + r["h"]], outline=(255, 220, 0, 255), width=2)
            for sp in spawnP:
                px, py = sp["x"] - wx0, sp["y"] - wy0
                dr.ellipse([px - 6, py - 6, px + 6, py + 6], fill=(255, 60, 60, 255))
            ov.convert("RGB").save(os.path.join(VERIFY_DIR, f"cf1_{sname}_ov.png"))

        stages_out.append({
            "id": sname, "music": music,
            "world": {"x0": wx0, "y0": wy0, "w": cw, "h": ch},
            "bgImg": f"assets/cf1/stages/{sname}_bg.png",
            "fgImg": f"assets/cf1/stages/{sname}_fg.png",
            "thumbImg": f"assets/cf1/stages/{sname}_thumb.png",
            "fixed": fixed, "moving": moving, "spawnP": spawnP,
            "spawnH": spawnH, "booms": booms, "killers": killers,
        })
        print(f"  CF1 Stage {sname:10s}: fixed={len(fixed)} moving={len(moving)} spawnP={len(spawnP)} fg={cw}x{ch}")

    cf1_data = {
        "width": 600, "height": 400, "fps": 30,
        "atlas": {"img": "assets/cf1/sprites/cf1_atlas.png", "frames": atlas_meta},
        "fighters": fighter_meta,
        "colors": ["red", "blue", "green", "orange"],
        "stages": stages_out,
    }
    with open(os.path.join(OUT_DIR, "data/cf1_data.json"), "w") as fp:
        json.dump(cf1_data, fp, separators=(",", ":"))

    # Crisp 384x160 Hub preview for CF1
    prev = Image.new("RGBA", (384, 160), (20, 24, 34, 255))
    rbg = Image.open(os.path.join(OUT_DIR, "assets/cf1/stages/Rooftop_bg.png")).convert("RGBA").resize((384, 160), Image.Resampling.LANCZOS)
    prev.alpha_composite(rbg)
    atlas_img = Image.open(os.path.join(OUT_DIR, "assets/cf1/sprites/cf1_atlas.png")).convert("RGBA")
    for idx, fid in enumerate(["SBLPlayer", "PeachPlayer", "DefaultPlayer", "TrashPlayer"]):
        fm = atlas_meta.get(f"pose_{fid}")
        if fm:
            sp = atlas_img.crop((fm["x"], fm["y"], fm["x"] + fm["w"], fm["y"] + fm["h"]))
            sc = 86.0 / max(1, sp.height)
            sp = sp.resize((round(sp.width * sc), 86), Image.Resampling.LANCZOS)
            prev.alpha_composite(sp, (24 + idx * 86, 48))
    ov = Image.new("RGBA", (384, 160), (0, 0, 0, 0))
    odr = ImageDraw.Draw(ov)
    odr.rectangle([0, 126, 384, 160], fill=(16, 18, 24, 210))
    odr.rectangle([12, 12, 164, 34], fill=(201, 56, 46, 242))
    odr.text((20, 17), "LOCK LEGION BRAWL", fill=(255, 255, 255, 255))
    odr.text((14, 136), "6 FIGHTERS · 4 STAGES · SMASH % KO", fill=(248, 224, 172, 255))
    prev.alpha_composite(ov)
    prev.convert("RGB").save(os.path.join(OUT_DIR, "assets/previews/cf1.png"), optimize=True)


def extract_cf2(skip_ffdec=False, skip_audio=False):
    print("\n================ EXTRACTING CF2 (疯狂小人战斗2.swf) ================")
    swf = eb.parse_swf(SWF2_PATH)
    tmp_spr = "/tmp/cf2_export_sprites"
    tmp_snd = "/tmp/cf2_export_audio"

    # Audio: export & select battle SFX + arena music loops
    snd_map = {}
    if not skip_audio:
        ffdec_export_sounds(SWF2_PATH, tmp_snd)
    exports = get_sound_exports(swf)
    files = os.listdir(tmp_snd) if os.path.isdir(tmp_snd) else []
    WANT_RE = re.compile(
        r"^(loop \d+|intro \d+|select|crate |drop |punch |shotgun|laser|explosion|mine|flame|freeze|taser|crossbow|dart|bow|sword|chainsaw|anvil|chicken|cheer|power up|player intro|deathmatch|ko|scream|splosh|thud|on fire|trident|missile|rocket|sniper|minigun|uzi|tommy|magnum)",
        re.I,
    )
    for cid, nm in sorted(exports.items()):
        if not WANT_RE.search(nm.strip()):
            continue
        # Cap total copied sounds so eager preload stays fast (< 90 files)
        if len(snd_map) >= 88 and not nm.lower().startswith("loop "):
            continue
        pat = f"{cid}_"
        hit = next((f for f in files if f.startswith(pat)), None)
        if hit:
            ext = os.path.splitext(hit)[1].lower()
            key = sanitize_key(nm)
            if key in snd_map:
                continue
            dst_name = f"{key}{ext}"
            shutil.copy2(os.path.join(tmp_snd, hit), os.path.join(OUT_DIR, "assets/audio/cf2", dst_name))
            snd_map[key] = dst_name
    with open(os.path.join(OUT_DIR, "data/cf2_sounds.json"), "w") as fp:
        json.dump(snd_map, fp, indent=2, sort_keys=True)
    print(f"  CF2 sounds copied: {len(snd_map)}")

    # Parse DefineSprite_5203 frames 1..15 using PlaceObject2 + PlaceObject3 parser
    frs = parse_sprite_by_frame_v3(swf["sprites"][5203])
    SKIP_CIDS = {4843, 4844, 86, 4845}
    needed_cids = {589, 1001, 1139, 1583, 703, 1149, 2812, 1181, 2686, 2343}
    for fn in range(1, 16):
        for c, n, m, d in frs.get(fn, []):
            if c and c not in SKIP_CIDS and n != "mask" and c in swf["sprites"]:
                needed_cids.add(c)

    if not skip_ffdec:
        ffdec_export_sprites(SWF2_PATH, needed_cids, tmp_spr, batch_size=20)

    # Parse exact bounds of 4843 (plat) and 4844 (wall)
    plat_cb = eb.get_char_bounds(swf, 4843) or (-132.3, -1.4, 125.6, 23.4)
    wall_cb = eb.get_char_bounds(swf, 4844) or (-22.5, -50.3, 22.5, 59.0)
    OVER_EDGES = [500, 500, 500, 500, 500, 500, 500, 110, 500, 500, 145, 500, 170, 500, 500]
    LEVEL_NAMES = [
        ("Town Tussle", "Town", "easy"),
        ("Tribal Trouble", "Jungle", "easy"),
        ("Farmageddon", "Farm", "easy"),
        ("Grave Situation", "Grave", "easy"),
        ("Chaosseum", "Chaosseum", "easy"),
        ("Castle Hassle", "Castle", "medium"),
        ("Spaced Out", "Space", "medium"),
        ("Shore Booty", "Island", "medium"),
        ("Mansion Melee", "Mansion", "medium"),
        ("Technichaos", "Lab", "hard"),
        ("Lava Palaver", "Lava", "medium"),
        ("Scaffold Scuffle", "City", "hard"),
        ("Snow Brawl", "Arctic", "hard"),
        ("Crate Factory", "Factory", "hard"),
        ("Chaos Tower", "Horizon", "hard"),
    ]

    def make_sky(top_rgb, bot_rgb):
        im = Image.new("RGBA", (800, 600), (*top_rgb, 255))
        dr = ImageDraw.Draw(im)
        for y in range(600):
            t = y / 599.0
            c = tuple(int(top_rgb[k] + (bot_rgb[k] - top_rgb[k]) * t) for k in range(3)) + (255,)
            dr.line([(0, y), (799, y)], fill=c)
        return im

    SKY_MAP = {
        1: ((74, 174, 232), (206, 240, 252)),   # Town Tussle daytime sky
        2: ((96, 178, 132), (210, 236, 198)),   # Tribal Trouble jungle
        3: ((86, 178, 228), (222, 238, 198)),   # Farmageddon
        4: ((26, 28, 44), (62, 54, 72)),        # Grave Situation night
        5: ((22, 26, 36), (44, 48, 58)),        # Chaosseum
        6: ((88, 148, 206), (202, 224, 244)),   # Castle Hassle
        7: ((10, 14, 28), (24, 34, 58)),        # Spaced Out
        8: ((62, 176, 236), (186, 238, 250)),   # Shore Booty
        9: ((28, 22, 26), (56, 38, 34)),        # Mansion Melee
        10: ((24, 34, 46), (48, 62, 76)),       # Technichaos
        11: ((72, 22, 14), (178, 58, 18)),      # Lava Palaver
        12: ((112, 168, 212), (216, 228, 236)), # Scaffold Scuffle
        13: ((92, 166, 218), (220, 242, 252)),  # Snow Brawl
        14: ((38, 42, 50), (74, 78, 88)),       # Crate Factory
        15: ((48, 18, 20), (226, 108, 32)),     # Chaos Tower sunset horizon
    }

    SKIP_ARENA_BG = {4843, 4844, 86, 4845, 4847}
    arenas_out = []
    ALL_OX, ALL_OY = 400.0, 300.0
    for fn in range(1, 16):
        items = frs.get(fn, [])
        plats, walls, spawns = [], [], []
        top_c, bot_c = SKY_MAP.get(fn, ((20, 26, 36), (36, 42, 54)))
        canvas = make_sky(top_c, bot_c)
        if fn in (1, 3, 6, 8, 12, 13):
            cdr = ImageDraw.Draw(canvas)
            for cx, cy, cr in [(150, 88, 44), (190, 82, 34), (560, 74, 52), (610, 68, 36), (360, 128, 40)]:
                cdr.ellipse([cx - cr, cy - cr * 0.45, cx + cr, cy + cr * 0.45], fill=(255, 255, 255, 190))
        for c, n, m, d in items:
            if c == 4843:
                x0 = ALL_OX + m[4] + plat_cb[0] * m[0]
                x1 = ALL_OX + m[4] + plat_cb[2] * m[0]
                y0 = ALL_OY + m[5] + plat_cb[1] * m[3]
                y1 = ALL_OY + m[5] + plat_cb[3] * m[3]
                plats.append({
                    "name": n or f"f{len(plats)+1}",
                    "x": round(min(x0, x1), 1),
                    "y": round(min(y0, y1), 1),
                    "w": round(abs(x1 - x0), 1),
                    "h": max(10, round(abs(y1 - y0), 1)),
                    "localY": round(m[5], 1),
                })
            elif c == 4844:
                x0 = ALL_OX + m[4] + wall_cb[0] * m[0]
                x1 = ALL_OX + m[4] + wall_cb[2] * m[0]
                y0 = ALL_OY + m[5] + wall_cb[1] * m[3]
                y1 = ALL_OY + m[5] + wall_cb[3] * m[3]
                walls.append({
                    "name": n or f"w{len(walls)+1}",
                    "x": round(min(x0, x1), 1),
                    "y": round(min(y0, y1), 1),
                    "w": round(abs(x1 - x0), 1),
                    "h": round(abs(y1 - y0), 1),
                })
            elif c == 86 and n and n.startswith("pmark"):
                spawns.append({"name": n, "x": round(ALL_OX + m[4], 1), "y": round(ALL_OY + m[5], 1)})
            elif c not in SKIP_ARENA_BG and n != "mask" and c in swf["sprites"]:
                ld = load_sprite_frame(tmp_spr, swf, c, 1)
                if ld and c != 5202:
                    place_layer(canvas, ld[0], ld[1], ld[2], m, ALL_OX, ALL_OY)

        # Normalize Arena 15 tower platforms visually and logically
        if fn == 15:
            vis_plats = []
            for idx, pl in enumerate(sorted(plats, key=lambda z: -z["y"])[:15]):
                row_y = 500 - idx * 78
                vis_plats.append({"name": pl["name"], "x": max(180, min(520, 310 + (idx % 3 - 1) * 44)), "y": row_y, "w": max(160, pl["w"]), "h": 18, "localY": row_y - 300})
            plats = vis_plats
            spawns = [{"name": f"pmark{i+1}", "x": 270 + i * 50, "y": 330} for i in range(6)]
            tdr = ImageDraw.Draw(canvas)
            for pl in plats:
                if pl["y"] > 0 and pl["y"] < 600:
                    tdr.rectangle([pl["x"], pl["y"], pl["x"] + pl["w"], pl["y"] + pl["h"]], fill=(84, 70, 68, 255), outline=(255, 198, 92, 255), width=2)

        out_p = os.path.join(OUT_DIR, f"assets/cf2/arenas/arena_{fn}.png")
        canvas.convert("RGB").save(out_p, optimize=True)

        # Visual alignment verification overlays for key arenas
        if fn in (1, 5, 15):
            ov = canvas.copy()
            dr = ImageDraw.Draw(ov)
            for pl in plats:
                dr.rectangle([pl["x"], pl["y"], pl["x"] + pl["w"], pl["y"] + pl["h"]], outline=(0, 255, 120, 255), width=2)
            for wl in walls:
                dr.rectangle([wl["x"], wl["y"], wl["x"] + wl["w"], wl["y"] + wl["h"]], outline=(255, 160, 0, 255), width=2)
            for sp in spawns:
                dr.ellipse([sp["x"] - 6, sp["y"] - 6, sp["x"] + 6, sp["y"] + 6], fill=(255, 50, 50, 255))
            ov.convert("RGB").save(os.path.join(VERIFY_DIR, f"cf2_arena_{fn}_ov.png"))

        lname, sname, diff = LEVEL_NAMES[fn - 1]
        arenas_out.append({
            "id": fn, "name": lname, "shortName": sname, "difficulty": diff,
            "img": f"assets/cf2/arenas/arena_{fn}.png",
            "overEdge": 300 + OVER_EDGES[fn - 1],
            "plats": plats, "walls": walls, "spawns": spawns,
            "musicKey": f"loop_{fn}" if f"loop_{fn}" in snd_map else "loop_1",
        })
        print(f"  CF2 Arena {fn:2d} ({lname:18s}): plats={len(plats):2d} walls={len(walls)} spawns={len(spawns)}")

    # Pack 45 Weapons + crate + plunger + powerup atlas
    w_entries = []
    for wi in range(1, 46):
        ld = load_sprite_frame(tmp_spr, swf, 703, wi)
        if ld:
            tr = trim_img(*ld, max_h=48)
            if tr:
                w_entries.append((f"w_{wi}", tr[0], tr[1], tr[2]))
    for pk, pcid in [("crate", 1149), ("plunger", 2812), ("powerup", 1181)]:
        ld = load_sprite_frame(tmp_spr, swf, pcid, 1)
        if ld:
            tr = trim_img(*ld, max_h=56)
            if tr:
                w_entries.append((pk, tr[0], tr[1], tr[2]))
    w_meta = pack_atlas(w_entries, os.path.join(OUT_DIR, "assets/cf2/sprites/weapons_atlas.png"), max_w=2048)
    print(f"  CF2 weapons_atlas: {len(w_meta)} items")

    # Pack 42 modular character bodies + eyes + hands + feet
    c_entries = []
    for ci in range(1, 43):
        b_ld = load_sprite_frame(tmp_spr, swf, 589, ci)
        e_ld = load_sprite_frame(tmp_spr, swf, 1001, ci)
        if b_ld:
            # Composite crisp body + eyes portrait (centered)
            canvas_c = Image.new("RGBA", (100, 100), (0, 0, 0, 0))
            place_layer(canvas_c, b_ld[0], b_ld[1], b_ld[2], (1.35, 0, 0, 1.35, 0, 0), 50, 56)
            if e_ld:
                place_layer(canvas_c, e_ld[0], e_ld[1], e_ld[2], (1.25, 0, 0, 1.25, 4, -2), 50, 56)
            tr = trim_img(canvas_c, 50, 56, max_h=72)
            if tr:
                c_entries.append((f"c_{ci}", tr[0], tr[1], tr[2]))
    c_meta = pack_atlas(c_entries, os.path.join(OUT_DIR, "assets/cf2/sprites/chars_atlas.png"), max_w=2048)
    print(f"  CF2 chars_atlas: {len(c_meta)} character presets")

    # Authentic 42 character names from frame_1/DoAction.as lines 490-492
    P1 = ["Mo","Dou","Zo","Ti","Gua","Kni","A","Gla","Lio","Ca","Vla","Spe","Fo","De","Za","Pu","Ke","De","Bru","Eski","Po","Ca","Bui","Scie","Hy","Ro","U","Wee","Fu","Ragin'","Ma","Awe","Ho","Go","Me","Vo","Bi","Sa","Dad","Ta","Hy","Mi"]
    P2 = ["nke","gla","mbi","ge","rdsma","gh","lie","dia","n","p'n ","di","ctre","x","xte","c","n","vi","re","ce","mo","la","rbo","lde","nti","bri","bo","mbu","bl","ti"," Brai","dne","some","mi","ri","cha","rti","tey","lad"," 'n' ","nk","per","ni"]
    P3 = ["y","s","e","r","n","t","n","tor",""," Black","mir","","","r","k","k","n","k",""," Joe","r Bear","nite","r","st","d","t","ngo","","lity","n","ss"," Face","nid","lli","lo","gon",""," Fingers","Me"," Man","gon","gon"]
    chars = [{"id": i + 1, "name": (P1[i] + P2[i] + P3[i]).strip(), "sprite": f"c_{i+1}"} for i in range(42)]

    WEAPONS = [
        "", "Tommy Gun", "Freeze Ray", "Cannon", "Katana", "Mines", "Trident", "Flame Thrower", "Blow Darts",
        "RPG", "Spear", ".357 Magnum", "Taser", "Homing Missile", "Ninja Stars", "Ray Gun", "Uzi", "Sniper Rifle",
        "Minigun", "Shotgun", "Bowling Ball", "Plank", "Trampolines", "Cherry Bombs", "Baseball Bat", "Crossbow",
        "Sledge Hammer", "Stick Grenades", "Chainsaw", "Mouse Trap", "Broadsword", "Decoy Crate", "Boxing Gloves",
        "Pitchfork", "Slingshot", "Cutlass", "Health Leech", "Rake", "Chicken", "Net", "Anvil", "Snowballs",
        "Trout", "Teleporter", "Crate Detonator", "Dark Energy",
    ]
    MELEE = {4, 6, 10, 21, 24, 26, 28, 30, 32, 33, 35, 37, 40, 42, 45}
    DEPLOY = {5, 22, 23, 29, 31}
    EXPLOSIVE = {5, 9, 13, 23, 27, 31, 44}
    weapons_out = []
    for wi in range(1, 46):
        wtype = "deploy" if wi in DEPLOY else ("melee" if wi in MELEE else "project")
        weapons_out.append({
            "id": wi, "name": WEAPONS[wi], "type": wtype,
            "explosive": wi in EXPLOSIVE, "sprite": f"w_{wi}",
            "dmg": 28 if wi in (9, 13, 17, 40, 45) else (20 if wi in (3, 4, 11, 18, 19, 26, 28, 30, 35) else 12),
            "ammo": 1 if wi in (40, 44) else (3 if wi in (9, 13, 23, 27, 31) else (18 if wi in (1, 16, 18) else 8)),
            "rate": 6 if wi in (1, 16, 18, 7) else (18 if wi in (17, 3, 9) else 12),
        })

    # Authentic 15 Campaign challenges extracted from DefineSprite_1846_vs & DefineSprite_1815
    campaign = [
        {"level": 1, "name": "Town Tussle", "diff": "easy", "goal": "击败 3 名镇上混混", "playerLives": 5, "ally": {"id": 15, "lives": 5}, "enemies": [{"id": 17, "lives": 2, "ai": 1}, {"id": 18, "lives": 2, "ai": 2}, {"id": 19, "lives": 2, "ai": 2}], "unlocksW": [34, 24], "unlocksC": [17, 18, 19]},
        {"level": 2, "name": "Tribal Trouble", "diff": "easy", "goal": "击退入侵的猴子军团", "playerLives": 5, "ally": {"id": 27, "lives": 3}, "enemies": [{"id": 1, "lives": 3, "ai": 1}, {"id": 1, "lives": 3, "ai": 1}], "unlocksW": [10, 8], "unlocksC": [27, 1]},
        {"level": 3, "name": "Farmageddon", "diff": "easy", "goal": "60秒内比农夫消灭更多狐狸", "playerLives": 99, "timer": 60, "rival": {"id": 2, "name": "Farmer", "lives": 99, "ai": 2}, "enemies": [{"id": 13, "name": "Fox", "lives": 99, "ai": 1, "team": 3}, {"id": 13, "name": "Fox", "lives": 99, "ai": 1, "team": 3}], "unlocksW": [33, 37, 38], "unlocksC": [2, 13]},
        {"level": 4, "name": "Grave Situation", "diff": "easy", "goal": "消灭墓穴里复活的僵尸", "playerLives": 5, "enemies": [{"id": 3, "name": "Zombie", "lives": 4, "ai": 1}, {"id": 3, "name": "Zombie", "lives": 2, "ai": 1}], "unlocksW": [19, 28], "unlocksC": [3]},
        {"level": 5, "name": "Chaosseum", "diff": "easy", "goal": "Zone 1 决战：角斗士与猛兽", "playerLives": 5, "playerWeapon": 6, "enemies": [{"id": 4, "lives": 1, "ai": 1}, {"id": 4, "lives": 1, "ai": 1}, {"id": 9, "lives": 1, "ai": 2}, {"id": 9, "lives": 1, "ai": 2}, {"id": 8, "lives": 1, "ai": 3, "weapon": 6}], "unlocksW": [6, 39], "unlocksC": [4, 8, 9]},
        {"level": 6, "name": "Castle Hassle", "diff": "medium", "goal": "与守卫协作击退黑骑士", "playerLives": 5, "ally": {"id": 5, "name": "Knight", "lives": 5}, "enemies": [{"id": 6, "name": "Knight", "lives": 5, "ai": 2}, {"id": 6, "name": "Knight", "lives": 5, "ai": 2}], "unlocksW": [25, 30], "unlocksC": [5, 6]},
        {"level": 7, "name": "Spaced Out", "diff": "medium", "goal": "空间站外星人入侵战", "playerLives": 5, "lowGrav": True, "enemies": [{"id": 7, "name": "Alien", "lives": 4, "ai": 2}, {"id": 7, "name": "Alien", "lives": 2, "ai": 2}], "unlocksW": [15, 21], "unlocksC": [7]},
        {"level": 8, "name": "Shore Booty", "diff": "medium", "goal": "弯刀决斗黑船长", "playerLives": 5, "playerWeapon": 35, "enemies": [{"id": 10, "name": "Pirate", "lives": 5, "ai": 2, "weapon": 35}], "unlocksW": [35, 3], "unlocksC": [10]},
        {"level": 9, "name": "Mansion Melee", "diff": "medium", "goal": "消灭宅邸里的吸血鬼", "playerLives": 5, "enemies": [{"id": 11, "lives": 5, "ai": 2}, {"id": 12, "lives": 1, "ai": 1}], "unlocksW": [36, 7], "unlocksC": [11, 12]},
        {"level": 10, "name": "Technichaos", "diff": "hard", "goal": "Zone 2 决战：生化超级士兵", "playerLives": 5, "ally": {"id": 24, "name": "Scientist", "lives": 3}, "enemies": [{"id": 25, "lives": 4, "ai": 3}, {"id": 25, "lives": 2, "ai": 3}], "unlocksW": [18, 12, 2], "unlocksC": [24, 25]},
        {"level": 11, "name": "Lava Palaver", "diff": "medium", "goal": "熔岩洞穴生存 60 秒", "playerLives": 5, "timer": 60, "survive": True, "enemies": [{"id": 22, "lives": 99, "ai": 2}, {"id": 22, "lives": 99, "ai": 2}], "unlocksW": [13, 5], "unlocksC": [22]},
        {"level": 12, "name": "Scaffold Scuffle", "diff": "hard", "goal": "60秒内驱逐 6 名捣蛋鬼", "playerLives": 5, "timer": 60, "goalKills": 6, "enemies": [{"id": 14, "lives": 99, "ai": 2}], "unlocksW": [17, 40, 26], "unlocksC": [23]},
        {"level": 13, "name": "Snow Brawl", "diff": "hard", "goal": "冰原雪战击败爱斯基摩人", "playerLives": 5, "enemies": [{"id": 20, "lives": 5, "ai": 2}], "unlocksW": [41, 42], "unlocksC": [20, 21]},
        {"level": 14, "name": "Crate Factory", "diff": "hard", "goal": "60秒内摧毁 5 台暴走机器人", "playerLives": 5, "timer": 60, "goalKills": 5, "enemies": [{"id": 26, "lives": 2, "ai": 2}, {"id": 26, "lives": 2, "ai": 2}], "unlocksW": [31, 9], "unlocksC": [26]},
        {"level": 15, "name": "Chaos Tower", "diff": "hard", "goal": "最终决战：击败 Vortigon！", "playerLives": 8, "boss": True, "enemies": [{"id": 42, "lives": 2, "ai": 2}, {"id": 42, "lives": 2, "ai": 2}, {"id": 36, "name": "Vortigon", "lives": 4, "ai": 3, "weapon": 45}], "unlocksW": [43, 44, 45], "unlocksC": [42, 41]},
    ]

    achievements = [
        {"id": 5, "title": "KAPOW!", "pts": 5, "desc": "蓄力重拳命中敌人"},
        {"id": 1, "title": "Zero Gravity", "pts": 5, "desc": "飞出屏幕并成功回归"},
        {"id": 2, "title": "Shopper", "pts": 5, "desc": "单局拾取 20 个武器箱"},
        {"id": 0, "title": "Recycler", "pts": 10, "desc": "用敌人掉落的武器完成击杀"},
        {"id": 3, "title": "Anger Management", "pts": 10, "desc": "狂暴攻击达成 5 次击杀"},
        {"id": 9, "title": "KILL IT WITH FIRE", "pts": 10, "desc": "用火焰武器灼烧敌人"},
        {"id": 18, "title": "Architect", "pts": 10, "desc": "在关卡编辑器创作并试玩"},
        {"id": 4, "title": "Immortal", "pts": 25, "desc": "零死亡通关任意战役"},
        {"id": 10, "title": "Pacifist", "pts": 25, "desc": "无伤通关任意战役"},
        {"id": 7, "title": "Up And Away", "pts": 25, "desc": "把敌人打飞上平流层"},
        {"id": 8, "title": "Lift Off!", "pts": 25, "desc": "把敌人轰进太空"},
        {"id": 17, "title": "Veteran", "pts": 10, "desc": "游玩 10 场死斗模式"},
        {"id": 6, "title": "Take The Plunge", "pts": 25, "desc": "4人夺马桶塞模式完胜"},
        {"id": 19, "title": "Survivor", "pts": 50, "desc": "生存模式达到 10,000 分"},
        {"id": 11, "title": "Magic Number", "pts": 10, "desc": "达成 3 连杀"},
        {"id": 12, "title": "4 On The Floor", "pts": 25, "desc": "达成 4 连杀"},
        {"id": 13, "title": "Fantastic 5", "pts": 50, "desc": "达成 5 连杀"},
        {"id": 14, "title": "Zoned Out", "pts": 25, "desc": "通关 Zone 1 (1–5)"},
        {"id": 15, "title": "In The Zone", "pts": 50, "desc": "通关 Zone 2 (6–10)"},
        {"id": 16, "title": "Chaos Kudos", "pts": 100, "desc": "通关全部 15 关战役！"},
    ]

    cf2_data = {
        "width": 800, "height": 600, "fps": 38,
        "arenas": arenas_out,
        "weaponsAtlas": {"img": "assets/cf2/sprites/weapons_atlas.png", "frames": w_meta},
        "charsAtlas": {"img": "assets/cf2/sprites/chars_atlas.png", "frames": c_meta},
        "weapons": weapons_out,
        "chars": chars,
        "campaign": campaign,
        "achievements": achievements,
        "initChars": [14, 15, 16],
        "initWeapons": [1, 14, 16, 20, 22, 23, 27, 29, 32],
    }
    with open(os.path.join(OUT_DIR, "data/cf2_data.json"), "w") as fp:
        json.dump(cf2_data, fp, separators=(",", ":"))

    # Crisp 384x160 Hub preview for CF2
    prev = Image.new("RGBA", (384, 160), (20, 22, 30, 255))
    abg = Image.open(os.path.join(OUT_DIR, "assets/cf2/arenas/arena_5.png")).convert("RGBA").resize((384, 160), Image.Resampling.LANCZOS)
    prev.alpha_composite(abg)
    catlas = Image.open(os.path.join(OUT_DIR, "assets/cf2/sprites/chars_atlas.png")).convert("RGBA")
    for idx, cid in enumerate([15, 39, 36, 14]):
        cm = c_meta.get(f"c_{cid}")
        if cm:
            sp = catlas.crop((cm["x"], cm["y"], cm["x"] + cm["w"], cm["y"] + cm["h"]))
            sc = 64.0 / max(1, sp.height)
            sp = sp.resize((round(sp.width * sc), 64), Image.Resampling.LANCZOS)
            prev.alpha_composite(sp, (32 + idx * 82, 62))
    ov = Image.new("RGBA", (384, 160), (0, 0, 0, 0))
    odr = ImageDraw.Draw(ov)
    odr.rectangle([0, 126, 384, 160], fill=(14, 16, 22, 212))
    odr.rectangle([12, 12, 174, 34], fill=(224, 138, 43, 245))
    odr.text((20, 17), "CHAOS FACTION 2", fill=(20, 14, 10, 255))
    odr.text((14, 136), "15 ARENAS · 45 WEAPONS · LEVEL EDITOR", fill=(248, 224, 172, 255))
    prev.alpha_composite(ov)
    prev.convert("RGB").save(os.path.join(OUT_DIR, "assets/previews/cf2.png"), optimize=True)


def main():
    skip_ffdec = "--skip-ffdec" in sys.argv
    skip_audio = "--skip-audio" in sys.argv
    extract_cf1(skip_ffdec=skip_ffdec, skip_audio=skip_audio)
    extract_cf2(skip_ffdec=skip_ffdec, skip_audio=skip_audio)
    print("\nALL BATCH 5 EXTRACTION COMPLETE!")


if __name__ == "__main__":
    main()
