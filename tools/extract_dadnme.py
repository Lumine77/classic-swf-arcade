#!/usr/bin/env python3
"""
Extract 100% original unmasked Dan Paladin artwork, atlases, 15,200px neighborhood
stage strips, parallax layers, Hub previews, and world data for Batch 4:
Dad 'n Me (狂扁小豆豆 & 狂扁小豆豆无敌版, 640x480 @ 30fps).

CRITICAL: Never export masked parent sprites (370, 815, 1663, 1717) directly!
Their child (49, 'mask') is a chain-link ClipDepth mask that blanks/crosshatches
FFDec output. We export only their unmasked visual child sprites in batches of 20.
"""
import glob
import json
import os
import shutil
import struct
import subprocess
import sys
from PIL import Image, ImageDraw, ImageFont

ROOT = "/home/antigravity/classic-swf-arcade"
SWF_PATH = "/home/antigravity/swfs/狂扁小豆豆.swf"
OUT_DIR = os.path.join(ROOT, "games/dadnme")
FFDEC = ["java", "-Xmx2g", "-jar", "/home/antigravity/tools/ffdec/ffdec.jar"]

sys.path.insert(0, os.path.join(ROOT, "tools"))
import extract_boxhead as eb
import extract_gunmayhem as eg

for sub in ["assets/sprites", "assets/stage", "assets/previews", "data"]:
    os.makedirs(os.path.join(OUT_DIR, sub), exist_ok=True)

SKIP_CIDS = {49, 62, 249, 1467}
SKIP_NAMES = {"mask", "zone"}


def get_frame_labels(raw):
    p, fr, labels = 0, 1, {}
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
            fr += 1
        elif tt == 43:
            labels[fr] = td.split(b"\x00")[0].decode("latin1", "replace")
    return labels


def ffdec_export_batched(cids, out_dir, batch_size=20):
    os.makedirs(out_dir, exist_ok=True)
    todo = [c for c in sorted(set(cids)) if c and not glob.glob(os.path.join(out_dir, f"DefineSprite_{c}*"))]
    for i in range(0, len(todo), batch_size):
        chunk = todo[i : i + batch_size]
        sel = ",".join(str(c) for c in chunk)
        print(f"  FFDec exporting sprites batch {i // batch_size + 1}: {len(chunk)} cids ({chunk[0]}..{chunk[-1]})")
        res = subprocess.run(
            FFDEC + ["-selectid", sel, "-format", "sprite:png", "-export", "sprite", out_dir, SWF_PATH],
            capture_output=True, text=True, check=False,
        )
        if res.returncode != 0:
            print(f"    WARN FFDec exit {res.returncode}: {res.stderr[-240:]}")


def find_sprite_dir(base_dir, cid):
    exact = os.path.join(base_dir, f"DefineSprite_{cid}")
    if os.path.isdir(exact):
        return exact
    hits = glob.glob(os.path.join(base_dir, f"DefineSprite_{cid}_*"))
    return hits[0] if hits else None


def load_sprite_frame(base_dir, swf, cid, frame_num=1, cache=None):
    """Return (PIL.RGBA, origin_x, origin_y) where (origin_x, origin_y) is local (0,0) in PNG coords."""
    if cache is not None and (cid, frame_num) in cache:
        return cache[(cid, frame_num)]
    sdir = find_sprite_dir(base_dir, cid)
    if not sdir:
        return None
    fpng = os.path.join(sdir, f"{frame_num}.png")
    if not os.path.exists(fpng):
        pngs = sorted([f for f in os.listdir(sdir) if f.endswith(".png")], key=lambda s: int(os.path.splitext(s)[0]))
        if not pngs:
            return None
        fpng = os.path.join(sdir, pngs[0])
    im = Image.open(fpng).convert("RGBA")
    # Compute local registration point (0,0) from frame 1 bbox vs SWF char bounds
    f1 = os.path.join(sdir, "1.png")
    im1 = im if fpng == f1 or not os.path.exists(f1) else Image.open(f1).convert("RGBA")
    bb = im1.getbbox()
    cb = eb.get_char_bounds(swf, cid)
    if bb and cb:
        ox = bb[0] - cb[0]
        oy = bb[1] - cb[1]
    elif bb:
        ox = (bb[0] + bb[2]) / 2.0
        oy = float(bb[3])
    else:
        ox = im.width / 2.0
        oy = float(im.height)
    res = (im, ox, oy)
    if cache is not None:
        cache[(cid, frame_num)] = res
    return res


def trim_and_scale(im, ox, oy, scale=1.0, max_h=170):
    bb = im.getbbox()
    if not bb:
        return None
    crop = im.crop(bb)
    nx = ox - bb[0]
    ny = oy - bb[1]
    if crop.height * scale > max_h:
        scale = max_h / float(crop.height)
    if abs(scale - 1.0) > 0.01:
        nw = max(1, round(crop.width * scale))
        nh = max(1, round(crop.height * scale))
        crop = crop.resize((nw, nh), Image.Resampling.LANCZOS)
        nx *= scale
        ny *= scale
    return (crop, round(nx, 1), round(ny, 1))


def composite_unmasked_frame(base_dir, swf, children, max_h=150, cache=None):
    """Composite child sprites of a labeled parent frame into a single tight RGBA frame + anchor (ox, oy)."""
    parts = []
    min_x, min_y, max_x, max_y = 1e9, 1e9, -1e9, -1e9
    for cid, name, mat, depth in children:
        if not cid or cid in SKIP_CIDS or (name in SKIP_NAMES):
            continue
        # Only place simple positive-scale transforms accurately; apply flip if negative xscale
        loaded = load_sprite_frame(base_dir, swf, cid, 1, cache)
        if not loaded:
            continue
        im, ox, oy = loaded
        sx, sy = mat[0], mat[3]
        tx, ty = mat[4], mat[5]
        if abs(sx) < 0.05 or abs(sy) < 0.05:
            continue
        if sx < 0:
            im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            ox = im.width - ox
            sx = -sx
        if sy < 0:
            im = im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
            oy = im.height - oy
            sy = -sy
        if abs(sx - 1.0) > 0.04 or abs(sy - 1.0) > 0.04:
            im = im.resize((max(1, round(im.width * sx)), max(1, round(im.height * sy))), Image.Resampling.LANCZOS)
            ox *= sx
            oy *= sy
        x0 = round(tx - ox)
        y0 = round(ty - oy)
        parts.append((depth, im, x0, y0))
        min_x = min(min_x, x0)
        min_y = min(min_y, y0)
        max_x = max(max_x, x0 + im.width)
        max_y = max(max_y, y0 + im.height)
    if not parts:
        return None
    cw = max(1, int(max_x - min_x))
    ch = max(1, int(max_y - min_y))
    if cw > 900 or ch > 900:
        # Guard against stray far-away child marker
        parts = sorted(parts, key=lambda p: p[1].width * p[1].height, reverse=True)[:1]
        _, im, x0, y0 = parts[0]
        return trim_and_scale(im, -x0, -y0, max_h=max_h)
    canvas = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    for _, im, x0, y0 in sorted(parts, key=lambda p: p[0]):
        canvas.alpha_composite(im, (int(x0 - min_x), int(y0 - min_y)))
    return trim_and_scale(canvas, -min_x, -min_y, max_h=max_h)


def sample_child_anim(base_dir, swf, children, max_frames=4, max_h=150, cache=None):
    """If frame has a single animated child sprite, sample up to max_frames keyframes."""
    vis = [(c, n, m, d) for c, n, m, d in children if c and c not in SKIP_CIDS and n not in SKIP_NAMES]
    if not vis:
        return []
    if len(vis) == 1:
        cid, name, mat, _ = vis[0]
        sdir = find_sprite_dir(base_dir, cid)
        if not sdir:
            return []
        pngs = sorted([f for f in os.listdir(sdir) if f.endswith(".png")], key=lambda s: int(os.path.splitext(s)[0]))
        if not pngs:
            return []
        idxs = [0] if len(pngs) == 1 else sorted(set(round(i * (len(pngs) - 1) / (min(max_frames, len(pngs)) - 1)) for i in range(min(max_frames, len(pngs)))))
        frames_out = []
        for idx in idxs:
            fnum = int(os.path.splitext(pngs[idx])[0])
            loaded = load_sprite_frame(base_dir, swf, cid, fnum, cache)
            if not loaded:
                continue
            im, ox, oy = loaded
            sx, sy, tx, ty = mat[0], mat[3], mat[4], mat[5]
            if sx < 0:
                im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
                ox = im.width - ox
                sx = -sx
            if abs(sx - 1.0) > 0.04 and sx > 0.05:
                im = im.resize((max(1, round(im.width * sx)), max(1, round(im.height * abs(sy)))), Image.Resampling.LANCZOS)
                ox *= sx
                oy *= abs(sy)
            tr = trim_and_scale(im, ox - tx, oy - ty, max_h=max_h)
            if tr:
                frames_out.append(tr)
        return frames_out
    one = composite_unmasked_frame(base_dir, swf, vis, max_h=max_h, cache=cache)
    return [one] if one else []


def pack_atlas(entries, out_png, max_w=2048, pad=4):
    """entries: list of (key, PIL.RGBA, ox, oy). Returns dict key -> {x,y,w,h,ox,oy}."""
    entries = [e for e in entries if e[1] is not None]
    entries.sort(key=lambda e: e[1].height, reverse=True)
    x, y, row_h = pad, pad, 0
    placed = []
    used_w = 0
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
        meta[key] = {"x": px, "y": py, "w": im.width, "h": im.height, "ox": ox, "oy": oy}
    atlas.save(out_png, optimize=True)
    return meta


def main():
    skip_ffdec = "--skip-ffdec" in sys.argv
    swf = eb.parse_swf(SWF_PATH)
    tmp_dir = "/tmp/dad_export_all"
    cache = {}

    # 1. Gather all unmasked visual child cids for dude, kid, boss1, sunchips, props
    parent_defs = {
        "dude": (370, 140, 4),
        "kid": (815, 118, 4),
        "boss1": (689, 148, 4),
        "sunchips": (621, 126, 4),
    }
    needed_cids = set()
    parent_data = {}
    for pname, (pcid, max_h, max_f) in parent_defs.items():
        raw = swf["sprites"][pcid]
        labels = get_frame_labels(raw)
        frs = eg.parse_sprite_by_frame(raw)
        parent_data[pname] = (labels, frs, max_h, max_f)
        for fr in labels:
            for c, n, _, _ in frs.get(fr, []):
                if c and c not in SKIP_CIDS and n not in SKIP_NAMES:
                    needed_cids.add(c)

    # Interactive prop child sprites (avoid masked 1663 & 1717!)
    needed_cids.update([1655, 1712, 1645, 1731])
    # Dad's jeep inside 1596
    jeep_frs = eg.parse_sprite_by_frame(swf["sprites"][1596])
    jeep_child_cid = None
    for fr_items in jeep_frs.values():
        for c, n, _, _ in fr_items:
            if c and c not in SKIP_CIDS and n not in SKIP_NAMES and c in swf["sprites"]:
                jeep_child_cid = c
                needed_cids.add(c)
                break
        if jeep_child_cid:
            break

    # World 1745 visual children
    world_places = eb.parse_sprite_places(swf["sprites"][1745], first_frame_only=True)
    world_cids = {c for c, n, _, _ in world_places if c and c not in SKIP_CIDS and c != 1663 and c != 1717 and c in swf["sprites"]}
    needed_cids.update(world_cids)

    print(f"Total unique unmasked sprites to export: {len(needed_cids)} (jeep cid={jeep_child_cid})")
    if not skip_ffdec:
        ffdec_export_batched(needed_cids, tmp_dir, batch_size=20)

    # 2. Pack dude_atlas.png
    print("\n=== Building dude_atlas.png ===")
    dude_entries = []
    dude_anims = {}
    labels, frs, max_h, max_f = parent_data["dude"]
    for fr, lbl in sorted(labels.items()):
        mf = 6 if lbl in ("walk", "dash", "punch1_1", "punch1_2", "punch1_3", "punch1_4", "crazy") else 3
        frames = sample_child_anim(tmp_dir, swf, frs.get(fr, []), max_frames=mf, max_h=max_h, cache=cache)
        if not frames:
            continue
        keys = []
        for idx, (im, ox, oy) in enumerate(frames):
            k = f"dude_{lbl}_{idx}"
            dude_entries.append((k, im, ox, oy))
            keys.append(k)
        dude_anims[lbl] = keys
    dude_meta = pack_atlas(dude_entries, os.path.join(OUT_DIR, "assets/sprites/dude_atlas.png"), max_w=2048)
    print(f"  dude_atlas: {len(dude_meta)} frames, {len(dude_anims)} states")

    # 3. Pack enemies_atlas.png (kid + boss1 + sunchips)
    print("\n=== Building enemies_atlas.png ===")
    en_entries = []
    enemy_anims = {"kid": {}, "boss1": {}, "sunchips": {}}
    for ename in ("kid", "boss1", "sunchips"):
        labels, frs, max_h, max_f = parent_data[ename]
        for fr, lbl in sorted(labels.items()):
            if lbl in ("blank", "reset"):
                continue
            mf = 4 if lbl in ("walk", "soccerwalk", "ninjawalk", "helmetwalk", "atv", "crazy", "punch1", "punch2") else 2
            frames = sample_child_anim(tmp_dir, swf, frs.get(fr, []), max_frames=mf, max_h=max_h, cache=cache)
            if not frames:
                continue
            keys = []
            for idx, (im, ox, oy) in enumerate(frames):
                k = f"{ename}_{lbl}_{idx}"
                en_entries.append((k, im, ox, oy))
                keys.append(k)
            enemy_anims[ename][lbl] = keys
    en_meta = pack_atlas(en_entries, os.path.join(OUT_DIR, "assets/sprites/enemies_atlas.png"), max_w=2048)
    print(f"  enemies_atlas: {len(en_meta)} frames")

    # 4. Pack props_atlas.png (pickups + static Y-sorted obstacles + jeep)
    print("\n=== Building props_atlas.png ===")
    prop_entries = []
    prop_rects = {}

    # Interactive pickup items from unmasked 1655 / 1712 / 1645 / 1731
    for pkey, cid, fnum, max_h in [
        ("trash_green", 1655, 1, 96),
        ("trash_blue", 1655, 2, 96),
        ("propane", 1655, 5, 86),
        ("mower", 1655, 6, 86),
        ("bball", 1712, 1, 44),
        ("soccerball", 1712, 2, 44),
        ("pelican", 1645, 1, 130),
        ("medkit", 1731, 1, 46),
    ]:
        loaded = load_sprite_frame(tmp_dir, swf, cid, fnum, cache)
        if loaded:
            tr = trim_and_scale(loaded[0], loaded[1], loaded[2], max_h=max_h)
            if tr:
                prop_entries.append((pkey, tr[0], tr[1], tr[2]))
                prop_rects[pkey] = True

    if jeep_child_cid:
        loaded = load_sprite_frame(tmp_dir, swf, jeep_child_cid, 1, cache)
        if loaded:
            tr = trim_and_scale(loaded[0], loaded[1], loaded[2], max_h=175)
            if tr:
                prop_entries.append(("dad_jeep", tr[0], tr[1], tr[2]))
                prop_rects["dad_jeep"] = True

    STATIC_PROP_NAMES = {
        "sign", "sandcastle", "pgwall1", "pgwall2",
        "swing1", "swing2", "swing3", "swing4", "swing5", "swing6",
        "soccer1", "soccer2", "soccer3", "soccer4", "soccer5", "soccer6",
        "bballhoop", "fence1", "drugmart_left", "drugmart", "drugmart_right",
        "light1", "light2", "tree1", "ghetto1", "ghetto1_left", "ghetto2",
        "ghetto2_left", "ghetto3", "stump", "light3", "wrx_tire", "wrx",
        "wrx_left", "wrx_right", "ups1", "ups2", "house2_right1", "house2_right2",
        "house5_right",
    }
    static_cids_seen = {}
    static_objs = []
    for cid, name, mat, depth in sorted(world_places, key=lambda x: x[3]):
        if not name or name not in STATIC_PROP_NAMES or cid not in swf["sprites"]:
            continue
        k = f"st_{cid}"
        if k not in static_cids_seen:
            loaded = load_sprite_frame(tmp_dir, swf, cid, 1, cache)
            if loaded:
                tr = trim_and_scale(loaded[0], loaded[1], loaded[2], max_h=340)
                if tr:
                    prop_entries.append((k, tr[0], tr[1], tr[2]))
                    static_cids_seen[k] = True
        if k in static_cids_seen:
            static_objs.append({
                "name": name,
                "sprite": k,
                "x": round(mat[4], 1),
                "y": round(mat[5], 1),
                "sx": round(mat[0], 3),
                "depth": depth,
            })

    prop_meta = pack_atlas(prop_entries, os.path.join(OUT_DIR, "assets/sprites/props_atlas.png"), max_w=2048)
    print(f"  props_atlas: {len(prop_meta)} sprites, {len(static_objs)} static props placed")

    # 5. Build seamless parallax backdrop + 8 neighborhood ground/building strips (-2600 .. 12600, y -240 .. 480)
    print("\n=== Building parallax_bg.png & 8 stage strips ===")
    p_w, p_h = 1280, 480
    p_bg = Image.new("RGBA", (p_w, p_h), (126, 198, 240, 255))
    dr = ImageDraw.Draw(p_bg)
    for y in range(p_h):
        t = y / (p_h - 1)
        col = (int(92 + 98 * t), int(184 + 54 * t), int(244 + 8 * t), 255)
        dr.line([(0, y), (p_w - 1, y)], fill=col)
    # Soft cartoon clouds
    for cx, cy, cr in [(160, 72, 48), (205, 65, 36), (520, 92, 54), (575, 86, 40), (940, 68, 52), (1000, 76, 38)]:
        dr.ellipse([cx - cr, cy - cr * 0.55, cx + cr, cy + cr * 0.55], fill=(246, 250, 255, 220))
    for bcid, by_off, scale_p in [(1429, 255, 0.25), (1456, 305, 0.35)]:
        loaded = load_sprite_frame(tmp_dir, swf, bcid, 1, cache)
        if loaded:
            im, ox, oy = loaded
            nw = max(1, round(im.width * scale_p))
            nh = max(1, round(im.height * scale_p))
            sm = im.resize((nw, nh), Image.Resampling.LANCZOS)
            eg.composite_layer(p_bg, sm, -120, round(by_off - oy * scale_p))
    p_bg.convert("RGB").save(os.path.join(OUT_DIR, "assets/stage/parallax_bg.png"), optimize=True)

    WORLD_X0 = -2600
    WORLD_Y0 = -240
    STRIP_W = 1900
    STRIP_H = 720
    NUM_STRIPS = 8  # covers -2600 .. 12600

    # Background placements = everything in 1745 except SKIP_CIDS, parallax (1429,1456,1744), interactive (1663,1717,1645,1731), and STATIC_PROP_NAMES
    bg_items = []
    for cid, name, mat, depth in sorted(world_places, key=lambda x: x[3]):
        if not cid or cid in SKIP_CIDS or cid in (1429, 1456, 1744, 1663, 1717, 1645, 1731):
            continue
        if name and name in STATIC_PROP_NAMES:
            continue
        if cid not in swf["sprites"]:
            continue
        bg_items.append((cid, name, mat, depth))

    for s_idx in range(NUM_STRIPS):
        sx0 = WORLD_X0 + s_idx * STRIP_W
        sx1 = sx0 + STRIP_W
        strip = Image.new("RGBA", (STRIP_W, STRIP_H), (0, 0, 0, 0))
        # Base sky->grass->curb fallback so no gaps appear anywhere
        sdr = ImageDraw.Draw(strip)
        # Grass band (world y=55..380) and asphalt road (world y=220..480) cleanly painted behind vector art
        sdr.rectangle([0, 295, STRIP_W, STRIP_H], fill=(98, 156, 62, 255))
        sdr.rectangle([0, 390, STRIP_W, STRIP_H], fill=(104, 108, 112, 255))
        for cid, name, mat, depth in bg_items:
            loaded = load_sprite_frame(tmp_dir, swf, cid, 1, cache)
            if not loaded:
                continue
            im, ox, oy = loaded
            dx = round(mat[4] - ox)
            dy = round(mat[5] - oy)
            if dx + im.width < sx0 - 4 or dx > sx1 + 4:
                continue
            # Also handle slight negative xscale flip if any fence/house is mirrored
            if mat[0] < -0.05:
                im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
                dx = round(mat[4] - (im.width - ox))
            eg.composite_layer(strip, im, dx - sx0, dy - WORLD_Y0)
        out_s = os.path.join(OUT_DIR, f"assets/stage/strip_{s_idx}.png")
        strip.save(out_s, optimize=True)
    print(f"  Generated {NUM_STRIPS} seamless stage strips ({STRIP_W}x{STRIP_H} each)")

    # 6. Export world metadata JSON
    data = {
        "title": "Dad 'n Me",
        "zhTitle": "狂扁小豆豆",
        "width": 640,
        "height": 480,
        "fps": 30,
        "world": {
            "x0": WORLD_X0,
            "y0": WORLD_Y0,
            "stripW": STRIP_W,
            "stripH": STRIP_H,
            "numStrips": NUM_STRIPS,
            "laneMinY": 138,
            "laneMaxY": 442,
        },
        "atlases": {
            "dude": {"img": "assets/sprites/dude_atlas.png", "frames": dude_meta, "anims": dude_anims},
            "enemies": {"img": "assets/sprites/enemies_atlas.png", "frames": en_meta, "anims": enemy_anims},
            "props": {"img": "assets/sprites/props_atlas.png", "frames": prop_meta},
        },
        "staticProps": static_objs,
        "checkpoints": [
            {"id": 0, "name": "Almond Hands Park", "minX": -1365, "maxX": -400},
            {"id": 1, "name": "Playground & KNOX", "minX": -500, "maxX": 1000},
            {"id": 2, "name": "Swing Set", "minX": 900, "maxX": 1650},
            {"id": 3, "name": "Soccer Field", "minX": 1650, "maxX": 2900},
            {"id": 4, "name": "Bus Stop & UPS Truck", "minX": 2850, "maxX": 4200},
            {"id": 5, "name": "Lawnmower Lane", "minX": 3800, "maxX": 5100},
            {"id": 6, "name": "Basketball Court", "minX": 5000, "maxX": 6100},
            {"id": 7, "name": "Drug Mart & ATVs", "minX": 6050, "maxX": 7300},
            {"id": 8, "name": "Ghetto Ninja Street", "minX": 7250, "maxX": 9400},
            {"id": 9, "name": "ATV Ambush", "minX": 9350, "maxX": 11100},
            {"id": 10, "name": "WRX Finale: SUNCHIPS", "minX": 10950, "maxX": 12450},
        ],
    }
    with open(os.path.join(OUT_DIR, "data/dadnme_data.json"), "w") as fp:
        json.dump(data, fp, separators=(",", ":"))
    print(f"  Wrote data/dadnme_data.json ({os.path.getsize(os.path.join(OUT_DIR, 'data/dadnme_data.json')) // 1024} KB)")

    # 7. Generate crisp 384x160 Hub preview thumbnails (2.4:1 matching .card-thumb)
    for out_n, bg_tint, badge_txt, badge_col in [
        ("dadnme.png", (168, 34, 30, 120), "DAD 'N ME", (201, 56, 46, 240)),
        ("dadnme_god.png", (204, 118, 22, 130), "INVINCIBLE · FULL RAGE", (224, 138, 43, 245)),
    ]:
        prev = Image.new("RGBA", (384, 160), (96, 178, 228, 255))
        # Crop park entrance from strip_1 (-700 .. 1200)
        st1 = Image.open(os.path.join(OUT_DIR, "assets/stage/strip_1.png")).convert("RGBA")
        # Show around world x = -620..+120 (strip_1 local x = 80..820)
        crop = st1.crop((0, 200, 768, 520)).resize((384, 160), Image.Resampling.LANCZOS)
        p_bg_sm = p_bg.resize((384, 160), Image.Resampling.LANCZOS)
        prev.alpha_composite(p_bg_sm)
        prev.alpha_composite(crop)
        # Paste sign & Me & Marcus
        if "st_1711" in prop_meta:
            pm = prop_meta["st_1711"]
            si = Image.open(os.path.join(OUT_DIR, "assets/sprites/props_atlas.png")).crop((pm["x"], pm["y"], pm["x"] + pm["w"], pm["y"] + pm["h"])).resize((98, 76), Image.Resampling.LANCZOS)
            prev.alpha_composite(si, (242, 46))
        if dude_anims.get("stand"):
            dm = dude_meta[dude_anims["stand"][0]]
            di = Image.open(os.path.join(OUT_DIR, "assets/sprites/dude_atlas.png")).crop((dm["x"], dm["y"], dm["x"] + dm["w"], dm["y"] + dm["h"]))
            sc = 96.0 / di.height
            di = di.resize((round(di.width * sc), 96), Image.Resampling.LANCZOS)
            prev.alpha_composite(di, (58, 48))
        if enemy_anims["kid"].get("stand"):
            km = en_meta[enemy_anims["kid"]["stand"][0]]
            ki = Image.open(os.path.join(OUT_DIR, "assets/sprites/enemies_atlas.png")).crop((km["x"], km["y"], km["x"] + km["w"], km["y"] + km["h"]))
            sc = 76.0 / ki.height
            ki = ki.resize((round(ki.width * sc), 76), Image.Resampling.LANCZOS)
            prev.alpha_composite(ki, (176, 68))
        # Subtle warm/crimson bottom vignette + badge
        ov = Image.new("RGBA", (384, 160), (0, 0, 0, 0))
        odr = ImageDraw.Draw(ov)
        odr.rectangle([0, 126, 384, 160], fill=(18, 16, 16, 200))
        odr.rectangle([12, 12, 12 + len(badge_txt) * 8 + 14, 34], fill=badge_col)
        odr.text((19, 17), badge_txt, fill=(255, 255, 255, 255))
        odr.text((14, 136), "ALMOND HANDS PARK · 2.5D BEAT-'EM-UP", fill=(244, 224, 180, 255))
        prev.alpha_composite(ov)
        prev.convert("RGB").save(os.path.join(OUT_DIR, "assets/previews", out_n), optimize=True)
    print("  Generated assets/previews/dadnme.png & dadnme_god.png")


if __name__ == "__main__":
    main()
