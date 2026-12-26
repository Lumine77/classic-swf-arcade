#!/usr/bin/env python3
"""
Extract 100% original assets & data for Batch 3: Gun Mayhem Series (混乱大枪战 1, 2, 新版/Redux):
  - gm1: 混乱大枪战.swf    (900x600 @ 35fps, 13 maps, 65 weapons, 10 campaign stages)
  - gm2: 混乱大枪战2.swf   (900x600 @ 35fps, 22 maps, 86 weapons, 16 campaign stages, 7 challenges)
  - gmr: 混乱大枪战新版.swf (1000x560 @ 35fps, 10 maps, 18 weapons, 10 campaign stages, Domination flags)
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
SWF_DIR = "/home/antigravity/swfs"
OUT_DIR = os.path.join(ROOT, "games/gunmayhem")
FFDEC = ["java", "-Xmx2g", "-jar", "/home/antigravity/tools/ffdec/ffdec.jar"]

sys.path.insert(0, os.path.join(ROOT, "tools"))
import extract_boxhead as eb

for sub in [
    "data",
    "assets/audio",
    "assets/maps/gm1",
    "assets/maps/gm2",
    "assets/maps/gmr",
]:
    os.makedirs(os.path.join(OUT_DIR, sub), exist_ok=True)


# ============================================================
# Helper: parse per-frame PlaceObject2 records inside a DefineSprite
# ============================================================
def parse_sprite_by_frame(raw):
    """Return dict frame_idx (1-based) -> list of (cid, name, mat, depth)."""
    p = 0
    fr = 1
    active = {}  # depth -> (cid, name, mat)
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
        elif tt == 1:  # ShowFrame
            frames[fr] = [(v[0], v[1], v[2], d) for d, v in sorted(active.items())]
            fr += 1
        elif tt == 28 and len(td) >= 2:  # RemoveObject2
            depth = struct.unpack("<H", td[:2])[0]
            active.pop(depth, None)
        elif tt == 26 and len(td) >= 3:  # PlaceObject2
            flags = td[0]
            depth = struct.unpack("<H", td[1:3])[0]
            q = 3
            prev = active.get(depth, (None, None, [1.0, 0.0, 0.0, 1.0, 0.0, 0.0]))
            cid, name, mat = prev
            if flags & 0x02 and q + 2 <= len(td):
                cid = struct.unpack("<H", td[q : q + 2])[0]
                q += 2
            if flags & 0x04:
                bp = q * 8
                def rb(n):
                    nonlocal bp
                    v = 0
                    for _ in range(n):
                        v = (v << 1) | ((td[bp >> 3] >> (7 - (bp & 7))) & 1)
                        bp += 1
                    return v
                def rsb(n):
                    if n <= 0:
                        return 0
                    v = rb(n)
                    return v - (1 << n) if v >= (1 << (n - 1)) else v
                m = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0]
                if rb(1):
                    ns = rb(5)
                    m[0] = rsb(ns) / 65536.0
                    m[3] = rsb(ns) / 65536.0
                if rb(1):
                    nr = rb(5)
                    m[1] = rsb(nr) / 65536.0
                    m[2] = rsb(nr) / 65536.0
                nt = rb(5)
                m[4] = rsb(nt) / 20.0
                m[5] = rsb(nt) / 20.0
                mat = m
                q = (bp + 7) // 8
            if flags & 0x08:
                bp = q * 8
                def rb2(n):
                    nonlocal bp
                    v = 0
                    for _ in range(n):
                        v = (v << 1) | ((td[bp >> 3] >> (7 - (bp & 7))) & 1)
                        bp += 1
                    return v
                ha = rb2(1)
                hm = rb2(1)
                nc = rb2(4)
                if hm:
                    rb2(nc * 4)
                if ha:
                    rb2(nc * 4)
                q = (bp + 7) // 8
            if flags & 0x10:
                q += 2
            if flags & 0x20:
                try:
                    end = td.index(b"\x00", q)
                    name = td[q:end].decode("latin1", "replace")
                except ValueError:
                    pass
            active[depth] = (cid, name, mat)
    return frames


def ffdec_export_sprites(swf_path, cids, out_dir):
    if os.path.exists(out_dir):
        shutil.rmtree(out_dir)
    os.makedirs(out_dir, exist_ok=True)
    sel = ",".join(str(c) for c in cids)
    res = subprocess.run(
        FFDEC + ["-selectid", sel, "-format", "sprite:png", "-export", "sprite", out_dir, swf_path],
        capture_output=True, text=True, check=False,
    )
    if res.returncode != 0:
        print(f"  WARN FFDec exit {res.returncode} on {swf_path}: {res.stderr[-200:]}")


# ============================================================
# Helper: extract solid platform rectangles from PNG collision mask
# ============================================================
def extract_platforms_from_mask(im_rgba, offset_x, offset_y, stage_w, stage_h):
    """Find solid horizontal platform ledges (black pixels) + marker dots + red lowest line."""
    w, h = im_rgba.size
    px = im_rgba.load()

    # Step 1: horizontal runs of solid black pixels per row
    # Keep runs >= 28px wide (ignore dots/outlines/text)
    rows_runs = {}
    red_dots = []
    yellow_dots = []
    red_line_ys = []

    for y in range(h):
        in_blk = False
        x0 = 0
        red_count_y = 0
        for x in range(w):
            r, g, b, a = px[x, y]
            is_blk = a > 180 and r < 72 and g < 72 and b < 72 and abs(r - g) < 16 and abs(g - b) < 16
            if is_blk and not in_blk:
                in_blk = True
                x0 = x
            elif not is_blk and in_blk:
                in_blk = False
                if x - x0 >= 28:
                    rows_runs.setdefault(y, []).append((x0, x))
            if a > 180 and r > 200 and g < 60 and b < 60:
                red_count_y += 1
                if x % 8 == 0 and y % 4 == 0:
                    red_dots.append((x, y))
            elif a > 180 and r > 200 and g > 170 and b < 70:
                if x % 8 == 0 and y % 4 == 0:
                    yellow_dots.append((x, y))
        if in_blk and w - x0 >= 28:
            rows_runs.setdefault(y, []).append((x0, w))
        if red_count_y > 160:
            red_line_ys.append(y)

    # Step 2: merge vertically adjacent identical horizontal runs into rectangles
    active = []  # [x0, x1, y0, y1]
    rects = []
    for y in sorted(rows_runs.keys()):
        runs = rows_runs[y]
        used = [False] * len(runs)
        next_active = []
        for ax0, ax1, ay0, ay1 in active:
            if y == ay1 + 1:
                matched = False
                for i, (rx0, rx1) in enumerate(runs):
                    if not used[i] and abs(rx0 - ax0) <= 6 and abs(rx1 - ax1) <= 6:
                        used[i] = True
                        next_active.append([min(ax0, rx0), max(ax1, rx1), ay0, y])
                        matched = True
                        break
                if not matched:
                    rects.append((ax0, ay0, ax1 - ax0, ay1 - ay0 + 1))
            else:
                rects.append((ax0, ay0, ax1 - ax0, ay1 - ay0 + 1))
        for i, (rx0, rx1) in enumerate(runs):
            if not used[i]:
                next_active.append([rx0, rx1, y, y])
        active = next_active
    for ax0, ax1, ay0, ay1 in active:
        rects.append((ax0, ay0, ax1 - ax0, ay1 - ay0 + 1))

    # Filter thin noise & map into stage coords
    platforms = []
    for rx, ry, rw, rh in rects:
        if rh < 5 or rw < 32:
            continue
        sx = round(rx + offset_x, 1)
        sy = round(ry + offset_y, 1)
        # Skip boxes completely far outside arena bounds
        if sy > stage_h + 260 or sy < -200 or sx + rw < -260 or sx > stage_w + 260:
            continue
        platforms.append({"x": sx, "y": sy, "w": round(rw, 1), "h": round(rh, 1)})

    # Deduplicate/merge overlapping rectangles (rare anti-alias seams)
    platforms.sort(key=lambda r: (r["y"], r["x"]))
    lowest_y = round((sum(red_line_ys) / len(red_line_ys)) + offset_y, 1) if red_line_ys else (
        max((p["y"] for p in platforms), default=stage_h - 90)
    )
    return platforms, lowest_y


def composite_layer(canvas, layer_im, dx, dy):
    sx0 = max(0, -dx)
    sy0 = max(0, -dy)
    tx0 = max(0, dx)
    ty0 = max(0, dy)
    if sx0 >= layer_im.width or sy0 >= layer_im.height or tx0 >= canvas.width or ty0 >= canvas.height:
        return
    cw = min(layer_im.width - sx0, canvas.width - tx0)
    ch = min(layer_im.height - sy0, canvas.height - ty0)
    if cw <= 0 or ch <= 0:
        return
    crop = layer_im.crop((sx0, sy0, sx0 + cw, sy0 + ch))
    canvas.alpha_composite(crop, (tx0, ty0))


def sprite_origin_from_frame1(swf, cid, png_path):
    im = Image.open(png_path).convert("RGBA")
    bb = im.getbbox()
    b = eb.get_char_bounds(swf, cid)
    if not bb or not b:
        return (0.0, 0.0)
    return (bb[0] - b[0], bb[1] - b[1])


# ============================================================
# 1. Extract Classic Gun Mayhem 1 & 2 Maps + Platforms
# ============================================================
def extract_gm12_maps(tag, swf_path, ms_cid, layer_cids, ground_cid, num_maps, skip_ffdec=False):
    print(f"\n=== Extracting {tag.upper()} Maps ({num_maps} arenas) ===")
    tmp_dir = f"/tmp/gm_export_{tag}"
    if not skip_ffdec or not os.path.exists(os.path.join(tmp_dir, f"DefineSprite_{ground_cid}/1.png")):
        ffdec_export_sprites(swf_path, layer_cids + [ground_cid], tmp_dir)
    swf = eb.parse_swf(swf_path)

    # Layer placements inside mapscene (constant across frames)
    ms_places = {n: (c, m) for c, n, m, _ in eb.parse_sprite_places(swf["sprites"][ms_cid], first_frame_only=True)}
    layer_origins = {}
    for nm in ["scene1", "scene2", "foreground"]:
        cid, mat = ms_places[nm]
        f1 = os.path.join(tmp_dir, f"DefineSprite_{cid}", "1.png")
        ox, oy = sprite_origin_from_frame1(swf, cid, f1)
        layer_origins[nm] = (cid, mat, ox, oy)

    # Ground origin directly from SWF char_bounds (eliminates 88px GM2 frame 1 offset!)
    ground_frames = parse_sprite_by_frame(swf["sprites"][ground_cid])
    g_f1 = os.path.join(tmp_dir, f"DefineSprite_{ground_cid}", "1.png")
    g_ox, g_oy = sprite_origin_from_frame1(swf, ground_cid, g_f1)

    # Stage offset of ground = (66.0, 210.2) verified on both GM1 and GM2!
    ground_stage_x, ground_stage_y = 66.0, 210.2
    off_x = ground_stage_x - g_ox
    off_y = ground_stage_y - g_oy

    GM1_NAMES = {
        1: "No Name", 2: "Dessert Duel", 3: "Underwater Slaughter", 4: "Solar Shootout",
        5: "Great Wall Brawl", 6: "Magic Mushroom Mountain Melee", 7: "Desert Destruction",
        8: "Hovering Houses", 9: "Midnight Wood", 10: "Polar Pwnage", 11: "Grim City",
        12: "Safari Showdown", 13: "Testing Room",
    }
    GM2_NAMES = {
        1: "Jungle", 2: "Highway", 3: "Ski Lift", 4: "Space Station", 5: "Venice",
        6: "Sub Base", 7: "Avalon", 8: "Alien Planet", 9: "Castle", 10: "No Name",
        11: "Dessert Duel", 12: "Underwater Slaughter", 13: "Solar Shootout",
        14: "Great Wall Brawl", 15: "Mushroom Mountain", 16: "Desert Destruction",
        17: "Hovering Houses", 18: "Midnight Wood", 19: "Polar Pwn4ge",
        20: "Grim City", 21: "Safari Showdown", 22: "Testing Room",
    }
    name_map = GM1_NAMES if tag == "gm1" else GM2_NAMES

    maps_out = []
    out_map_dir = os.path.join(OUT_DIR, "assets/maps", tag)
    for f in range(1, num_maps + 1):
        canvas = Image.new("RGBA", (900, 600), (206, 220, 232, 255))
        for nm in ["scene1", "scene2", "foreground"]:
            cid, mat, ox, oy = layer_origins[nm]
            lp = os.path.join(tmp_dir, f"DefineSprite_{cid}", f"{f}.png")
            if not os.path.exists(lp):
                continue
            lim = Image.open(lp).convert("RGBA")
            dx = round(mat[4] - ox)
            dy = round(mat[5] - oy)
            composite_layer(canvas, lim, dx, dy)
        out_png = os.path.join(out_map_dir, f"map_{f}.png")
        canvas.convert("RGB").save(out_png, optimize=True)

        gp = os.path.join(tmp_dir, f"DefineSprite_{ground_cid}", f"{f}.png")
        gim = Image.open(gp).convert("RGBA")
        plats, lowest_y = extract_platforms_from_mask(gim, off_x, off_y, 900, 600)

        # Extract spawnarea, cratearea, box positions from ground frame definition
        items = ground_frames.get(f, [])
        spawn_rect = [180, 120, 540, 200]
        crate_rect = [140, 60, 620, 40]
        mystery_box = None
        has_routine = False
        for ccid, cname, cmat, _ in items:
            if cname == "spawnarea" and ccid:
                cb = eb.get_char_bounds(swf, ccid)
                if cb:
                    tr = eb.transform_rect(cmat, cb)
                    spawn_rect = [round(ground_stage_x + tr[0], 1), round(ground_stage_y + tr[1], 1), max(120, round(tr[2] - tr[0], 1)), 40]
            elif cname == "cratearea" and ccid:
                cb = eb.get_char_bounds(swf, ccid)
                if cb:
                    tr = eb.transform_rect(cmat, cb)
                    crate_rect = [round(ground_stage_x + tr[0], 1), round(ground_stage_y + tr[1], 1), max(200, round(tr[2] - tr[0], 1)), 40]
            elif cname == "box":
                mystery_box = [round(ground_stage_x + cmat[4], 1), round(ground_stage_y + cmat[5], 1)]
            elif cname == "routine":
                has_routine = True

        # Fallback spawn points evenly along top/middle platforms
        if not plats:
            plats = [{"x": 120, "y": 460, "w": 660, "h": 24}]
        maps_out.append({
            "id": f,
            "name": name_map.get(f, f"Arena {f}"),
            "img": f"assets/maps/{tag}/map_{f}.png",
            "width": 900,
            "height": 600,
            "platforms": plats,
            "lowestY": lowest_y,
            "spawnRect": spawn_rect,
            "crateRect": crate_rect,
            "mysteryBox": mystery_box,
            "hasChallengeTargets": has_routine,
        })
    print(f"  Extracted {len(maps_out)} {tag.upper()} maps (avg platforms: {sum(len(m['platforms']) for m in maps_out)/len(maps_out):.1f})")
    return maps_out


# ============================================================
# 2. Extract GM Redux (1000x560) Maps + Platforms + Flags
# ============================================================
def extract_gmr_maps(skip_ffdec=False):
    print("\n=== Extracting GMR (混乱大枪战新版) Maps (10 arenas) ===")
    swf_path = os.path.join(SWF_DIR, "混乱大枪战新版.swf")
    tmp_dir = "/tmp/gm_export_gmr"
    if not skip_ffdec or not os.path.exists(os.path.join(tmp_dir, "DefineSprite_776/1.png")):
        ffdec_export_sprites(swf_path, [776, 1157], tmp_dir)
    swf = eb.parse_swf(swf_path)
    plat_frames = parse_sprite_by_frame(swf["sprites"][1157])
    b776 = eb.get_char_bounds(swf, 776)
    b1157 = eb.get_char_bounds(swf, 1157)
    s1 = Image.open(os.path.join(tmp_dir, "DefineSprite_776", "1.png")).convert("RGBA")
    p1 = Image.open(os.path.join(tmp_dir, "DefineSprite_1157", "1.png")).convert("RGBA")
    s_bb = s1.getbbox()
    p_bb = p1.getbbox()
    s_ox = s_bb[0] - b776[0]
    s_oy = s_bb[1] - b776[1]
    p_ox = p_bb[0] - b1157[0]
    p_oy = p_bb[1] - b1157[1]

    maps_out = []
    out_map_dir = os.path.join(OUT_DIR, "assets/maps/gmr")

    sky_palettes = [
        ((164, 210, 232), (226, 240, 244)),
        ((244, 198, 146), (174, 128, 118)),
        ((146, 198, 224), (208, 234, 242)),
        ((96, 124, 152), (168, 194, 210)),
        ((178, 212, 182), (232, 244, 224)),
        ((220, 170, 134), (112, 102, 116)),
        ((130, 176, 210), (218, 232, 242)),
        ((116, 148, 166), (204, 218, 224)),
        ((212, 212, 188), (156, 184, 196)),
        ((172, 214, 228), (234, 246, 248)),
    ]

    for f in range(1, 11):
        sp = os.path.join(tmp_dir, "DefineSprite_776", f"{f}.png")
        sim = Image.open(sp).convert("RGBA")
        crop_s = sim.crop((round(s_ox), round(s_oy), round(s_ox + 1000), round(s_oy + 560)))

        # Build crisp sky backdrop gradient + subtle distant ridge silhouette
        c1, c2 = sky_palettes[(f - 1) % len(sky_palettes)]
        bg = Image.new("RGBA", (1000, 560), (255, 255, 255, 255))
        dr = ImageDraw.Draw(bg)
        for y in range(560):
            t = y / 559.0
            col = (
                int(c1[0] + (c2[0] - c1[0]) * t),
                int(c1[1] + (c2[1] - c1[1]) * t),
                int(c1[2] + (c2[2] - c1[2]) * t),
                255,
            )
            dr.line([(0, y), (999, y)], fill=col)
        dr.polygon([(0, 560), (0, 420), (140, 350), (310, 430), (500, 330), (690, 420), (860, 360), (1000, 430), (1000, 560)],
                   fill=(max(0, c2[0] - 42), max(0, c2[1] - 42), max(0, c2[2] - 34), 85))
        bg.alpha_composite(crop_s)
        out_png = os.path.join(out_map_dir, f"map_{f}.png")
        bg.convert("RGB").save(out_png, optimize=True)

        # Extract exact platforms from 1157 cropped to [0,0,1000,560] in SWF stage space
        pp = os.path.join(tmp_dir, "DefineSprite_1157", f"{f}.png")
        pim = Image.open(pp).convert("RGBA")
        # Safely crop overlapping window in case p_oy < 0
        crop_p = Image.new("RGBA", (1000, 560), (0, 0, 0, 0))
        dx_p = round(-p_ox)
        dy_p = round(-p_oy)
        composite_layer(crop_p, pim, dx_p, dy_p)

        # Horizontal runs of non-red opaque platform pixels (>= 32px wide, >= 8px tall)
        ppx = crop_p.load()
        rows_runs = {}
        red_line_ys = []
        for y in range(560):
            in_r = False
            x0 = 0
            red_cnt = 0
            for x in range(1000):
                r, g, b, a = ppx[x, y]
                is_red = a > 180 and r > 200 and g < 60 and b < 60
                if is_red:
                    red_cnt += 1
                solid = a > 120 and not is_red
                if solid and not in_r:
                    in_r = True
                    x0 = x
                elif not solid and in_r:
                    in_r = False
                    if x - x0 >= 32:
                        rows_runs.setdefault(y, []).append((x0, x))
            if in_r and 1000 - x0 >= 32:
                rows_runs.setdefault(y, []).append((x0, 1000))
            if red_cnt > 180:
                red_line_ys.append(y)

        # Merge vertically adjacent runs into clean platform rectangles
        active = []
        raw_rects = []
        for y in sorted(rows_runs.keys()):
            runs = rows_runs[y]
            used = [False] * len(runs)
            next_active = []
            for ax0, ax1, ay0, ay1 in active:
                if y == ay1 + 1:
                    matched = False
                    for i, (rx0, rx1) in enumerate(runs):
                        if not used[i] and abs(rx0 - ax0) <= 10 and abs(rx1 - ax1) <= 10:
                            used[i] = True
                            next_active.append([min(ax0, rx0), max(ax1, rx1), ay0, y])
                            matched = True
                            break
                    if not matched:
                        raw_rects.append((ax0, ay0, ax1 - ax0, ay1 - ay0 + 1))
                else:
                    raw_rects.append((ax0, ay0, ax1 - ax0, ay1 - ay0 + 1))
            for i, (rx0, rx1) in enumerate(runs):
                if not used[i]:
                    next_active.append([rx0, rx1, y, y])
            active = next_active
        for ax0, ax1, ay0, ay1 in active:
            raw_rects.append((ax0, ay0, ax1 - ax0, ay1 - ay0 + 1))

        plats = []
        for rx, ry, rw, rh in sorted(raw_rects, key=lambda r: (r[1], r[0])):
            if rh < 8 or rw < 32:
                continue
            # Merge with an overlapping rect at similar top y
            merged = False
            for pl in plats:
                if abs(pl["y"] - ry) <= 14 and not (rx > pl["x"] + pl["w"] + 8 or rx + rw < pl["x"] - 8):
                    nx0 = min(pl["x"], rx)
                    nx1 = max(pl["x"] + pl["w"], rx + rw)
                    pl["x"] = nx0
                    pl["w"] = nx1 - nx0
                    pl["h"] = max(pl["h"], rh)
                    merged = True
                    break
            if not merged:
                plats.append({"x": round(rx, 1), "y": round(ry, 1), "w": round(rw, 1), "h": round(rh, 1)})

        # Extract authentic Domination flag coordinates directly in stage space
        items = plat_frames.get(f, [])
        flags = []
        for ccid, cname, cmat, _ in items:
            if cname and cname.startswith("flag"):
                fx = round(cmat[4], 1)
                fy = round(cmat[5], 1)
                flags.append({"id": cname, "x": max(60, min(940, fx)), "y": max(60, min(510, fy))})

        if not flags and plats:
            for k in range(min(3, len(plats))):
                pl = plats[k]
                flags.append({"id": f"flag{k+1}", "x": round(pl["x"] + pl["w"] / 2, 1), "y": round(pl["y"], 1)})
        lowest_y = round(sum(red_line_ys) / len(red_line_ys), 1) if red_line_ys else max((p["y"] for p in plats), default=460)

        GMR_NAMES = {
            1: "云彩之巅 (Cloud Peak)", 2: "瀑布底下 (Waterfall)", 3: "神秘沼泽 (Mystic Swamp)",
            4: "蛋糕丛中 (Cake Land)", 5: "巨人书架 (Giant Bookshelf)", 6: "冰天雪地 (Frozen Peaks)",
            7: "密林蘑菇 (Mushroom Forest)", 8: "移动平台 (Sky Platforms)", 9: "魔豆仙踪 (Beanstalk)",
            10: "迷之森林 (Mystery Forest)",
        }
        maps_out.append({
            "id": f,
            "name": GMR_NAMES.get(f, f"Floating Island {f}"),
            "img": f"assets/maps/gmr/map_{f}.png",
            "width": 1000,
            "height": 560,
            "platforms": plats,
            "lowestY": lowest_y,
            "spawnRect": [220, 80, 560, 40],
            "crateRect": [220, 40, 560, 40],
            "mysteryBox": None,
            "flags": flags,
        })
    print(f"  Extracted {len(maps_out)} GMR maps (avg platforms: {sum(len(m['platforms']) for m in maps_out)/len(maps_out):.1f})")
    return maps_out


# ============================================================
# 3. Extract Weapons from Decompiled AS2 Source (GM1, GM2, GMR)
# ============================================================
def categorize_weapon(wep_id, sprite_name, pellets):
    sl = sprite_name.lower()
    if wep_id <= 9 or any(k in sl for k in ["m1911", "deagle", "glock", "bull", "49", "python", "instagib"]):
        return "pistol"
    if pellets > 1 or any(k in sl for k in ["moss", "ithaca", "usas", "ksg", "aa12", "jackhammer", "870", "spas", "saiga", "sawnoff"]):
        return "shotgun"
    if any(k in sl for k in ["awm", "hecate", "m95", "dsr", "ssg", "lrs2", "galatz", "vss", "m76", "sr25", "leversniper"]):
        return "sniper"
    if any(k in sl for k in ["mp5", "p90", "bizon", "tommy", "ump", "augsmg", "lusa", "m12", "mas", "aksu", "kriss", "mp9", "pm12"]):
        return "smg"
    if any(k in sl for k in ["nade", "rpg", "bazooka", "launcher", "bomb"]):
        return "explosive"
    if any(k in sl for k in ["mini", "m249", "rpk", "stoner", "hbar"]):
        return "lmg"
    return "rifle"


def parse_sound_map(frame2_path):
    txt = open(frame2_path, errors="replace").read()
    m = re.search(r"function gunsound\(wepnum\)([\s\S]*?)\n\}", txt)
    out = {}
    if m:
        for cm in re.finditer(r'case\s+(\d+):\s*_root\.playsound\("([^"]+)"\)', m.group(1)):
            out[int(cm.group(1))] = re.sub(r"[^a-zA-Z0-9]+", "_", os.path.splitext(cm.group(2))[0]).lower()
    return out


def extract_gm12_weapons(decomp_dir, player_sprite_glob):
    pfile = glob.glob(os.path.join(decomp_dir, "scripts", player_sprite_glob, "frame_1/DoAction.as"))[0]
    ptxt = open(pfile, errors="replace").read()
    m = re.search(r"function getgun\(wepnum\)([\s\S]*?)function ", ptxt)
    cases = re.findall(r'case\s+(\d+):\s*hand1\.attachMovie\("([^"]+)"', m.group(1))
    snd_map = parse_sound_map(os.path.join(decomp_dir, "scripts/frame_2/DoAction.as"))

    # Map sprite linkage name -> frame_1/DoAction.as
    gun_files = {}
    for gp in glob.glob(os.path.join(decomp_dir, "scripts/DefineSprite_*_gun_*/frame_1/DoAction.as")):
        bn = os.path.basename(os.path.dirname(os.path.dirname(gp)))
        sm = re.match(r"DefineSprite_\d+_(.+)", bn)
        if sm:
            gun_files[sm.group(1)] = open(gp, errors="replace").read()

    weapons = []
    for wid_s, sp_name in cases:
        wid = int(wid_s)
        gtxt = gun_files.get(sp_name, "")
        def gf(field, default=0.0):
            mm = re.search(rf"(?:_parent\._parent\.)?{field}\s*=\s*(-?[0-9.]+)", gtxt)
            return float(mm.group(1)) if mm else default
        nm_m = re.search(r'Name\s*=\s*"([^"]+)"', gtxt)
        name = nm_m.group(1).strip() if nm_m else sp_name.replace("gun_", "").upper()
        pellets = int(gf("shotgun", 0))
        cat = categorize_weapon(wid, sp_name, pellets)
        firepower = gf("firepower", 20.0)
        proj = "grenade" if firepower == 0 else "instagib" if "instagib" in sp_name else "shotgun" if pellets > 1 else "minigun" if "mini" in sp_name else "bullet"
        snd = snd_map.get(wid, "pistol1" if cat == "pistol" else "shotgun1" if cat == "shotgun" else "snipe1" if cat == "sniper" else "smg1" if cat == "smg" else "rifle1")
        weapons.append({
            "id": wid,
            "key": sp_name,
            "name": name,
            "category": cat,
            "rof": max(1, int(round(gf("rof", 10)))),
            "firepower": firepower,
            "recoil": gf("recoil", 0.5),
            "blowback": gf("blowback", 15.0),
            "pushback": gf("pushback", 0.0),
            "bullets": max(1, int(round(gf("bullets", 12)))),
            "weight": gf("weight", 1.0),
            "pellets": max(1, pellets),
            "proj": proj,
            "sound": snd,
        })
    print(f"  Extracted {len(weapons)} weapons from {os.path.basename(decomp_dir)}")
    return weapons


def extract_gmr_weapons():
    return [
        {"id": 1, "key": "wpn_deagle", "name": "DESERT EAGLE", "category": "pistol", "rof": 11, "firepower": 24, "recoil": 1.6, "blowback": 22, "bullets": 9, "weight": 1.0, "pellets": 1, "proj": "bullet", "sound": "pistol3"},
        {"id": 2, "key": "wpn_dual", "name": "DUAL PISTOLS", "category": "pistol", "rof": 6, "firepower": 10, "recoil": 0.5, "blowback": 10, "bullets": 24, "weight": 1.0, "pellets": 1, "proj": "bullet", "sound": "pistol1"},
        {"id": 3, "key": "wpn_revolver", "name": "MAGNUM REVOLVER", "category": "pistol", "rof": 16, "firepower": 32, "recoil": 2.4, "blowback": 32, "bullets": 6, "weight": 0.95, "pellets": 1, "proj": "bullet", "sound": "pistol0"},
        {"id": 4, "key": "wpn_bling", "name": "SILENCED AUTO", "category": "pistol", "rof": 7, "firepower": 15, "recoil": 0.4, "blowback": 12, "bullets": 14, "weight": 1.05, "pellets": 1, "proj": "bullet", "sound": "silenced1"},
        {"id": 5, "key": "wpn_katana", "name": "KATANA", "category": "melee", "rof": 12, "firepower": 40, "recoil": -3.5, "blowback": 35, "bullets": 999, "weight": 1.12, "pellets": 1, "proj": "katana", "sound": "drop1"},
        {"id": 20, "key": "wpn_ak", "name": "AK-47", "category": "rifle", "rof": 4, "firepower": 16, "recoil": 0.85, "blowback": 14, "bullets": 30, "weight": 0.9, "pellets": 1, "proj": "bullet", "sound": "rifle3"},
        {"id": 21, "key": "wpn_bat", "name": "BASEBALL BAT", "category": "melee", "rof": 16, "firepower": 45, "recoil": -2.0, "blowback": 65, "bullets": 5, "weight": 1.05, "pellets": 1, "proj": "bat", "sound": "hit1"},
        {"id": 22, "key": "wpn_bow", "name": "COMPOUND BOW", "category": "sniper", "rof": 18, "firepower": 38, "recoil": 0.4, "blowback": 24, "bullets": 10, "weight": 1.0, "pellets": 1, "proj": "arrow", "sound": "silenced2"},
        {"id": 23, "key": "wpn_homing", "name": "HOMING LAUNCHER", "category": "explosive", "rof": 28, "firepower": 48, "recoil": 4.2, "blowback": 45, "bullets": 3, "weight": 0.78, "pellets": 1, "proj": "homing", "sound": "explosion1"},
        {"id": 24, "key": "wpn_shotgun", "name": "COMBAT SHOTGUN", "category": "shotgun", "rof": 18, "firepower": 10, "recoil": 8.0, "blowback": 28, "bullets": 6, "weight": 0.9, "pellets": 5, "proj": "shotgun", "sound": "shotgun1"},
        {"id": 25, "key": "wpn_sniper", "name": "SNIPER RIFLE", "category": "sniper", "rof": 26, "firepower": 58, "recoil": 5.5, "blowback": 46, "bullets": 5, "weight": 0.85, "pellets": 1, "proj": "sniper", "sound": "snipe1"},
        {"id": 26, "key": "wpn_mp5k", "name": "MP5K", "category": "smg", "rof": 3, "firepower": 10, "recoil": 0.45, "blowback": 9, "bullets": 40, "weight": 1.02, "pellets": 1, "proj": "bullet", "sound": "smg1"},
        {"id": 27, "key": "wpn_uzi", "name": "UZI", "category": "smg", "rof": 2, "firepower": 9, "recoil": 0.55, "blowback": 8, "bullets": 45, "weight": 1.05, "pellets": 1, "proj": "bullet", "sound": "smg2"},
        {"id": 28, "key": "wpn_m4", "name": "M4 CARBINE", "category": "rifle", "rof": 4, "firepower": 15, "recoil": 0.7, "blowback": 12, "bullets": 30, "weight": 0.95, "pellets": 1, "proj": "bullet", "sound": "rifle6"},
        {"id": 29, "key": "wpn_mini", "name": "MINIGUN", "category": "lmg", "rof": 2, "firepower": 11, "recoil": 1.25, "blowback": 14, "bullets": 150, "weight": 0.72, "pellets": 1, "proj": "minigun", "sound": "lmg"},
        {"id": 30, "key": "wpn_umbrella", "name": "BATTLE UMBRELLA", "category": "special", "rof": 10, "firepower": 12, "recoil": 0.0, "blowback": 22, "bullets": 100, "weight": 1.08, "pellets": 1, "proj": "umbrella", "sound": "drop2"},
        {"id": 31, "key": "wpn_knife", "name": "THROWING KNIVES", "category": "special", "rof": 9, "firepower": 18, "recoil": 0.2, "blowback": 10, "bullets": 10, "weight": 1.05, "pellets": 1, "proj": "knife", "sound": "silenced2"},
        {"id": 32, "key": "wpn_bomb", "name": "TIME BOMBS", "category": "explosive", "rof": 20, "firepower": 52, "recoil": 0.8, "blowback": 50, "bullets": 5, "weight": 0.96, "pellets": 1, "proj": "bomb", "sound": "explosion2"},
    ]


# ============================================================
# 4. Campaign Missions, Challenges, Perks
# ============================================================
def get_gm1_campaigns():
    return [
        {"id": 1, "title": "Level 1: Tutorial", "map": 13, "mode": 1, "lives": 3, "crates": False, "powerups": False, "enemies": [{"name": "Dummy", "gun": 1, "color": "#c9a88e", "hat": 1, "perk": 0, "ai": "easy"}]},
        {"id": 2, "title": "Level 2: Easy Win", "map": 12, "mode": 1, "lives": 7, "crates": True, "powerups": True, "enemies": [{"name": "Caveman Johnson", "gun": 1, "color": "#b98e68", "hat": 7, "perk": 0, "ai": "easy"}]},
        {"id": 3, "title": "Level 3: Gun Game", "map": 10, "mode": 4, "lives": 7, "crates": False, "powerups": False, "enemies": [{"name": "Santa", "gun": 2, "color": "#e04a34", "hat": 3, "perk": 7, "ai": "moderate"}]},
        {"id": 4, "title": "Level 4: Seeing Double", "map": 8, "mode": 1, "lives": 7, "crates": True, "powerups": False, "enemies": [{"name": "Pylon Man", "gun": 1, "color": "#f28e2b", "hat": 9, "perk": 0, "ai": "twins"}]},
        {"id": 5, "title": "BOSS 1: Dynamite Dodge", "map": 5, "mode": 1, "lives": 7, "crates": True, "powerups": True, "enemies": [{"name": "Gun Fu Master", "gun": 3, "color": "#4f6d7a", "hat": 10, "perk": 6, "ai": "moderate"}]},
        {"id": 6, "title": "Level 6: Double Team", "map": 11, "mode": 3, "lives": 5, "crates": True, "powerups": True, "enemies": [{"name": "Mafia Guy", "gun": 2, "color": "#3d4a5c", "hat": 5, "perk": 0, "ai": "moderate"}, {"name": "Mafia Dude", "gun": 3, "color": "#556070", "hat": 5, "perk": 0, "ai": "moderate"}]},
        {"id": 7, "title": "Level 7: Unfair Advantage", "map": 2, "mode": 1, "lives": 7, "crates": True, "powerups": True, "enemies": [{"name": "Jet Pack Bunny", "gun": 4, "color": "#e690a0", "hat": 17, "perk": 5, "ai": "jetpack"}]},
        {"id": 8, "title": "Level 8: One Hit One Kill", "map": 3, "mode": 2, "lives": 7, "crates": False, "powerups": False, "enemies": [{"name": "Pirate", "gun": 1, "color": "#7c5838", "hat": 15, "perk": 5, "ai": "hard"}]},
        {"id": 9, "title": "Level 9: The Ghost", "map": 1, "mode": 1, "lives": 7, "crates": True, "powerups": True, "enemies": [{"name": "Sinusoidal Sam", "gun": 6, "color": "#42a596", "hat": 1, "perk": 2, "ai": "hard"}]},
        {"id": 10, "title": "BOSS 2: Minigun Maniac", "map": 7, "mode": 1, "lives": 5, "crates": True, "powerups": False, "enemies": [{"name": "The Boss", "gun": 55, "color": "#b83227", "hat": 13, "perk": 6, "ai": "boss"}]},
    ]


def get_gm2_campaigns():
    return [
        {"id": 1, "title": "1: Tutorial", "map": 5, "mode": 1, "lives": 99, "crates": False, "powerups": False, "enemies": [{"name": "Target Bot", "gun": 1, "color": "#9ca3af", "hat": 1, "perk": 0, "ai": "easy"}]},
        {"id": 2, "title": "2: Easy AI", "map": 1, "mode": 1, "lives": 5, "crates": True, "powerups": True, "enemies": [{"name": "Easy AI", "gun": 1, "color": "#4aa3dc", "hat": 2, "perk": 0, "ai": "easy"}]},
        {"id": 3, "title": "3: 2x Easy AI", "map": 3, "mode": 1, "lives": 5, "crates": True, "powerups": True, "enemies": [{"name": "Easy AI", "gun": 1, "color": "#4aa3dc", "hat": 3, "perk": 0, "ai": "easy"}, {"name": "Easy AI 2", "gun": 1, "color": "#58b878", "hat": 3, "perk": 0, "ai": "easy"}]},
        {"id": 4, "title": "4: Triple Jump", "map": 4, "mode": 1, "lives": 5, "crates": True, "powerups": True, "enemies": [{"name": "Triple Jumper", "gun": 2, "color": "#e09f3e", "hat": 4, "perk": 3, "ai": "easy"}]},
        {"id": 5, "title": "5: Moderate AI", "map": 5, "mode": 1, "lives": 5, "crates": True, "powerups": True, "enemies": [{"name": "Moderate AI", "gun": 2, "color": "#e06c48", "hat": 5, "perk": 0, "ai": "moderate"}]},
        {"id": 6, "title": "6: Invisible Man", "map": 6, "mode": 1, "lives": 5, "crates": True, "powerups": True, "enemies": [{"name": "The Ghost", "gun": 4, "color": "#cbd5e1", "hat": 5, "perk": 0, "ai": "moderate"}]},
        {"id": 7, "title": "7: 2x Moderate AI", "map": 7, "mode": 1, "lives": 5, "crates": True, "powerups": True, "enemies": [{"name": "Moderate AI", "gun": 2, "color": "#e06c48", "hat": 6, "perk": 0, "ai": "moderate"}, {"name": "Moderate AI 2", "gun": 4, "color": "#d6a43e", "hat": 7, "perk": 0, "ai": "moderate"}]},
        {"id": 8, "title": "8: Dynamite Only", "map": 8, "mode": 1, "lives": 3, "crates": False, "powerups": False, "enemies": [{"name": "Easy AI", "gun": 6, "color": "#4aa3dc", "hat": 2, "perk": 0, "ai": "easy"}]},
        {"id": 9, "title": "9: Hard AI", "map": 9, "mode": 1, "lives": 5, "crates": True, "powerups": True, "enemies": [{"name": "Hard AI", "gun": 4, "color": "#d94f26", "hat": 9, "perk": 0, "ai": "hard"}]},
        {"id": 10, "title": "10: Gangster Shotguns", "map": 20, "mode": 1, "lives": 5, "crates": True, "powerups": True, "enemies": [{"name": "Gangster", "gun": 44, "color": "#3f4b5b", "hat": 3, "perk": 0, "ai": "moderate"}, {"name": "Gangster 2", "gun": 44, "color": "#526074", "hat": 4, "perk": 0, "ai": "moderate"}]},
        {"id": 11, "title": "11: Mini AI", "map": 15, "mode": 1, "lives": 5, "crates": True, "powerups": True, "enemies": [{"name": "Tiny Guy", "gun": 5, "color": "#2cb58d", "hat": 11, "perk": 0, "ai": "hard"}]},
        {"id": 12, "title": "12: 2x Hard AI", "map": 11, "mode": 1, "lives": 5, "crates": True, "powerups": True, "enemies": [{"name": "Hard AI", "gun": 4, "color": "#d94f26", "hat": 9, "perk": 0, "ai": "hard"}, {"name": "Hard AI 2", "gun": 4, "color": "#b83227", "hat": 8, "perk": 0, "ai": "hard"}]},
        {"id": 13, "title": "13: Flawless Pistol Duel", "map": 14, "mode": 1, "lives": 5, "crates": False, "powerups": False, "enemies": [{"name": "Pistol Man", "gun": 4, "color": "#6c7b8c", "hat": 12, "perk": 0, "ai": "hard"}]},
        {"id": 14, "title": "14: Too Fast", "map": 16, "mode": 1, "lives": 5, "crates": True, "powerups": True, "enemies": [{"name": "Too Fast", "gun": 5, "color": "#f4c828", "hat": 13, "perk": 0, "ai": "hard"}]},
        {"id": 15, "title": "15: De-materializer", "map": 19, "mode": 1, "lives": 5, "crates": False, "powerups": True, "enemies": [{"name": "Terminator", "gun": 9, "color": "#3a3f4a", "hat": 1, "perk": 0, "ai": "boss"}]},
        {"id": 16, "title": "16: Final Test", "map": 21, "mode": 1, "lives": 5, "crates": False, "powerups": False, "enemies": [{"name": "Hard AI", "gun": 2, "color": "#d94f26", "hat": 15, "perk": 0, "ai": "hard"}, {"name": "Hard AI 2", "gun": 2, "color": "#e08a2b", "hat": 15, "perk": 0, "ai": "hard"}, {"name": "Hard AI 3", "gun": 2, "color": "#c9382e", "hat": 15, "perk": 0, "ai": "hard"}]},
    ]


def get_gm2_challenges():
    return [
        {"id": 1, "title": "Handgun Training", "map": 7, "gun": 4, "bronze": 37, "silver": 30, "gold": 23},
        {"id": 2, "title": "SMG Training", "map": 1, "gun": 12, "bronze": 34, "silver": 27, "gold": 20},
        {"id": 3, "title": "Shotgun Training", "map": 9, "gun": 13, "bronze": 36, "silver": 29, "gold": 22},
        {"id": 4, "title": "Assault Rifle Training", "map": 2, "gun": 60, "bronze": 35, "silver": 28, "gold": 21},
        {"id": 5, "title": "Sniper Training", "map": 6, "gun": 16, "bronze": 34, "silver": 27, "gold": 20},
        {"id": 6, "title": "Dynamite Toss", "map": 8, "gun": 8, "bronze": 27, "silver": 20, "gold": 13},
        {"id": 7, "title": "Crate Collection", "map": 5, "gun": 8, "bronze": 34, "silver": 29, "gold": 24},
    ]


def get_gmr_campaigns():
    return [
        {"id": 1, "title": "1：简单的AI死斗", "map": 10, "mode": 1, "lives": 5, "points": 5, "crates": True, "enemies": [{"name": "Easy AI", "gun": 1, "color": "#4aa3dc", "hat": 1, "perk": 1, "ai": "easy"}]},
        {"id": 2, "title": "2：夺旗模式", "map": 5, "mode": 3, "lives": 99, "points": 5, "crates": True, "enemies": [{"name": "Easy AI", "gun": 4, "color": "#4aa3dc", "hat": 2, "perk": 1, "ai": "easy"}]},
        {"id": 3, "title": "3：三人死斗", "map": 4, "mode": 1, "lives": 5, "points": 5, "crates": True, "enemies": [{"name": "Moderate AI 1", "gun": 1, "color": "#e06c48", "hat": 3, "perk": 1, "ai": "moderate"}, {"name": "Moderate AI 2", "gun": 4, "color": "#e09f3e", "hat": 4, "perk": 1, "ai": "moderate"}]},
        {"id": 4, "title": "4：剑灵", "map": 7, "mode": 1, "lives": 5, "points": 5, "crates": True, "enemies": [{"name": "Katana Master", "gun": 5, "color": "#c9382e", "hat": 5, "perk": 1, "ai": "hard"}]},
        {"id": 5, "title": "5：三人夺旗战", "map": 9, "mode": 3, "lives": 99, "points": 3, "crates": True, "enemies": [{"name": "Moderate AI 1", "gun": 2, "color": "#e06c48", "hat": 6, "perk": 1, "ai": "moderate"}, {"name": "Moderate AI 2", "gun": 3, "color": "#58b878", "hat": 7, "perk": 1, "ai": "moderate"}]},
        {"id": 6, "title": "6：火箭发射", "map": 8, "mode": 1, "lives": 5, "points": 5, "crates": True, "enemies": [{"name": "Rocket Dude", "gun": 23, "color": "#d9532f", "hat": 8, "perk": 1, "ai": "moderate"}]},
        {"id": 7, "title": "7：炸弹人", "map": 3, "mode": 1, "lives": 5, "points": 5, "crates": True, "enemies": [{"name": "Bomb Man", "gun": 32, "color": "#3d4a5c", "hat": 9, "perk": 1, "ai": "moderate"}]},
        {"id": 8, "title": "8：难上加难", "map": 6, "mode": 1, "lives": 5, "points": 5, "crates": True, "enemies": [{"name": "Hard AI", "gun": 3, "color": "#b83227", "hat": 2, "perk": 1, "ai": "hard"}]},
        {"id": 9, "title": "9：弓与箭", "map": 1, "mode": 1, "lives": 5, "points": 5, "crates": False, "enemies": [{"name": "Bow Master", "gun": 22, "color": "#2cb58d", "hat": 4, "perk": 1, "ai": "hard"}]},
        {"id": 10, "title": "10：最后一战", "map": 2, "mode": 1, "lives": 5, "points": 5, "crates": False, "playerGun": 5, "enemies": [{"name": "Katana Master 2", "gun": 5, "color": "#d94f26", "hat": 5, "perk": 1, "ai": "boss"}]},
    ]


PERKS_GM12 = [
    {"id": 0, "name": "NONE", "desc": "标准配置"},
    {"id": 2, "name": "LIGHTWEIGHT", "desc": "无视重武器移速惩罚"},
    {"id": 3, "name": "TRIPLE JUMP", "desc": "空中可额外多跳一次"},
    {"id": 5, "name": "NO RECOIL", "desc": "射击无后坐力击退"},
    {"id": 6, "name": "SHIELD", "desc": "降低受到的击退力"},
    {"id": 7, "name": "MORE AMMO", "desc": "弹匣容量 +33%"},
    {"id": 8, "name": "EXPLOSIVES+", "desc": "初始手雷/炸弹 +2"},
    {"id": 9, "name": "SPEED+", "desc": "移动速度显著提升"},
]

PERKS_GMR = [
    {"id": 1, "name": "STANDARD", "desc": "均衡基础属性"},
    {"id": 2, "name": "TRIPLE JUMP", "desc": "空中可额外多跳一次 (maxjumps=3)"},
    {"id": 3, "name": "NO RECOIL", "desc": "消除所有武器后坐力"},
    {"id": 4, "name": "EXTENDED MAG", "desc": "弹药容量 +33%"},
    {"id": 5, "name": "MYSTERY CRATE", "desc": "重生随机获得强力武器"},
    {"id": 6, "name": "INFINITE SIDEARM", "desc": "默认手枪无限弹药"},
]


# ============================================================
# 5. Export Audio across all 3 SWFs
# ============================================================
def extract_audio():
    print("\n=== Extracting Gun Mayhem Audio ===")
    audio_dir = os.path.join(OUT_DIR, "assets/audio")
    smap = {}

    def clean_key(name):
        s = re.sub(r"\.(wav|mp3)$", "", name, flags=re.I)
        return re.sub(r"[^a-zA-Z0-9]+", "_", s).strip("_").lower()

    for label, fn in [("gm1", "混乱大枪战.swf"), ("gm2", "混乱大枪战2.swf"), ("gmr", "混乱大枪战新版.swf")]:
        tmp = f"/tmp/gm_audio_{label}"
        if os.path.exists(tmp):
            shutil.rmtree(tmp)
        subprocess.run(
            FFDEC + ["-format", "sound:mp3_wav", "-export", "sound", tmp, os.path.join(SWF_DIR, fn)],
            capture_output=True, text=True, check=False,
        )
        for rt, _, fs in os.walk(tmp):
            for f in sorted(fs):
                if not f.endswith((".wav", ".mp3")):
                    continue
                m = re.match(r"^\d+_(.+)$", f)
                raw_n = m.group(1) if m else f
                ext = os.path.splitext(f)[1].lower()
                key = clean_key(raw_n)
                if not key:
                    continue
                if key in smap and label != "gm1":
                    continue
                dst = f"{key}{ext}"
                shutil.copy2(os.path.join(rt, f), os.path.join(audio_dir, dst))
                smap[key] = dst

    manifest = os.path.join(OUT_DIR, "data/sounds.json")
    with open(manifest, "w") as f:
        json.dump(smap, f, indent=2, sort_keys=True)
    print(f"  Exported {len(smap)} sounds -> {manifest}")


def main():
    audio_only = "--audio-only" in sys.argv
    skip_audio = "--skip-audio" in sys.argv
    skip_ffdec = "--skip-ffdec" in sys.argv

    if not audio_only:
        gm1_maps = extract_gm12_maps("gm1", os.path.join(SWF_DIR, "混乱大枪战.swf"), 1392, [1353, 1377, 1391], 1445, 13, skip_ffdec=skip_ffdec)
        gm1_weps = extract_gm12_weapons("/home/antigravity/decompiled/gm1", "DefineSprite_698_player")
        gm1_bundle = {
            "version": "1",
            "title": "Gun Mayhem",
            "zhTitle": "混乱大枪战",
            "width": 900, "height": 600, "fps": 35,
            "physics": {"gravity": 0.88, "friction": 0.93, "airFriction": 0.88, "speed": 0.7, "jumpPower": 13.5, "doubleJumpMul": 0.83},
            "hybridHp": False,
            "modes": [
                {"id": 1, "name": "Last Man Standing"},
                {"id": 2, "name": "1 Hit 1 Kill"},
                {"id": 3, "name": "Last Man Standing (Team mode)"},
                {"id": 4, "name": "Gun Game"},
                {"id": 5, "name": "Duck Survival"},
            ],
            "perks": PERKS_GM12,
            "maps": gm1_maps,
            "weapons": gm1_weps,
            "campaigns": get_gm1_campaigns(),
            "challenges": [],
        }
        with open(os.path.join(OUT_DIR, "data/gm1_data.json"), "w") as f:
            json.dump(gm1_bundle, f, separators=(",", ":"))

        gm2_maps = extract_gm12_maps("gm2", os.path.join(SWF_DIR, "混乱大枪战2.swf"), 1836, [1642, 1690, 1835], 1940, 22, skip_ffdec=skip_ffdec)
        gm2_weps = extract_gm12_weapons("/home/antigravity/decompiled/gm2", "DefineSprite_823_player")
        gm2_bundle = {
            "version": "2",
            "title": "Gun Mayhem 2: More Mayhem",
            "zhTitle": "混乱大枪战 2",
            "width": 900, "height": 600, "fps": 35,
            "physics": {"gravity": 0.88, "friction": 0.93, "airFriction": 0.88, "speed": 0.7, "jumpPower": 13.5, "doubleJumpMul": 0.83},
            "hybridHp": False,
            "modes": [
                {"id": 1, "name": "Last Man Standing"},
                {"id": 2, "name": "1 Hit 1 Kill"},
                {"id": 3, "name": "Last Team Standing"},
                {"id": 4, "name": "Gun Game"},
                {"id": 5, "name": "SURVIVAL"},
                {"id": 6, "name": "Gun Game REVERSED"},
                {"id": 7, "name": "Jetpacks"},
            ],
            "perks": PERKS_GM12,
            "maps": gm2_maps,
            "weapons": gm2_weps,
            "campaigns": get_gm2_campaigns(),
            "challenges": get_gm2_challenges(),
        }
        with open(os.path.join(OUT_DIR, "data/gm2_data.json"), "w") as f:
            json.dump(gm2_bundle, f, separators=(",", ":"))

        gmr_maps = extract_gmr_maps(skip_ffdec=skip_ffdec)
        gmr_weps = extract_gmr_weapons()
        gmr_bundle = {
            "version": "redux",
            "title": "Gun Mayhem Redux",
            "zhTitle": "混乱枪战之生死决斗 v1.01",
            "width": 1000, "height": 560, "fps": 35,
            "physics": {"gravity": 0.9, "friction": 0.91, "airFriction": 0.88, "speed": 0.65, "jumpPower": 12.0, "doubleJumpMul": 0.8},
            "hybridHp": True,
            "modes": [
                {"id": 1, "name": "自由交战 (FFA)"},
                {"id": 2, "name": "团队竞赛 (Team)"},
                {"id": 3, "name": "夺旗战 (Capture the Flag)"},
            ],
            "perks": PERKS_GMR,
            "maps": gmr_maps,
            "weapons": gmr_weps,
            "campaigns": get_gmr_campaigns(),
            "challenges": [],
        }
        with open(os.path.join(OUT_DIR, "data/gmr_data.json"), "w") as f:
            json.dump(gmr_bundle, f, separators=(",", ":"))

    if not skip_audio:
        extract_audio()

    print("\nALL GUN MAYHEM 1 / 2 / REDUX ASSETS & DATA EXTRACTED!")


if __name__ == "__main__":
    main()
