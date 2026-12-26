#!/usr/bin/env python3
"""
Extract 100% original maps, collision geometry, spawn points, FL3D spritesheets,
data tables, and original audio from all 6 Boxhead (僵尸危机) SWF files.
"""
import hashlib
import json
import math
import os
import re
import shutil
import struct
import subprocess
import xml.etree.ElementTree as ET
import zlib

ROOT = "/home/antigravity/classic-swf-arcade"
SWFS = "/home/antigravity/swfs/僵尸危机"
DEC = "/home/antigravity/decompiled"
FFDEC = ["java", "-Xmx2g", "-jar", "/home/antigravity/tools/ffdec/ffdec.jar"]

CLASSIC_OUT = os.path.join(ROOT, "games/boxhead/classic")
NIGHTMARE_OUT = os.path.join(ROOT, "games/boxhead/nightmare")

for d in [
    os.path.join(CLASSIC_OUT, "data"),
    os.path.join(CLASSIC_OUT, "assets/maps/v3"),
    os.path.join(CLASSIC_OUT, "assets/maps/v4"),
    os.path.join(CLASSIC_OUT, "assets/maps/v5"),
    os.path.join(CLASSIC_OUT, "assets/audio"),
    os.path.join(NIGHTMARE_OUT, "data"),
    os.path.join(NIGHTMARE_OUT, "assets/maps/v6"),
    os.path.join(NIGHTMARE_OUT, "assets/maps/v7"),
    os.path.join(NIGHTMARE_OUT, "assets/maps/vxmas"),
    os.path.join(NIGHTMARE_OUT, "assets/sprites/common"),
    os.path.join(NIGHTMARE_OUT, "assets/sprites/xmas"),
    os.path.join(NIGHTMARE_OUT, "assets/audio"),
]:
    os.makedirs(d, exist_ok=True)


# ============================================================
# Low-level SWF parser (matrix, bounds, DefineSprite, tags)
# ============================================================
class BitReader:
    def __init__(self, data, byte_pos=0):
        self.data = data
        self.bit_pos = byte_pos * 8

    def read_bits(self, n):
        val = 0
        for _ in range(n):
            b = (self.data[self.bit_pos >> 3] >> (7 - (self.bit_pos & 7))) & 1
            val = (val << 1) | b
            self.bit_pos += 1
        return val

    def read_sb(self, n):
        if n == 0:
            return 0
        v = self.read_bits(n)
        if v & (1 << (n - 1)):
            v -= (1 << n)
        return v

    def align(self):
        if self.bit_pos & 7:
            self.bit_pos += 8 - (self.bit_pos & 7)

    def byte_pos(self):
        return (self.bit_pos + 7) // 8


def read_rect(br):
    nb = br.read_bits(5)
    x1 = br.read_sb(nb) / 20.0
    x2 = br.read_sb(nb) / 20.0
    y1 = br.read_sb(nb) / 20.0
    y2 = br.read_sb(nb) / 20.0
    br.align()
    return (x1, y1, x2, y2)


def read_matrix(br):
    # Matrix [a, b, c, d, tx, ty] matching Flash Matrix:
    # x' = a*x + c*y + tx
    # y' = b*x + d*y + ty
    a = d = 1.0
    b = c = 0.0
    if br.read_bits(1):
        nb = br.read_bits(5)
        a = br.read_sb(nb) / 65536.0
        d = br.read_sb(nb) / 65536.0
    if br.read_bits(1):
        nb = br.read_bits(5)
        b = br.read_sb(nb) / 65536.0  # RotateSkew0
        c = br.read_sb(nb) / 65536.0  # RotateSkew1
    nb = br.read_bits(5)
    tx = br.read_sb(nb) / 20.0
    ty = br.read_sb(nb) / 20.0
    br.align()
    return (a, b, c, d, tx, ty)


def mul_mat(p, ch):
    # parent * child
    pa, pb, pc, pd, ptx, pty = p
    ca, cb, cc, cd, ctx, cty = ch
    return (
        pa * ca + pc * cb,
        pb * ca + pd * cb,
        pa * cc + pc * cd,
        pb * cc + pd * cd,
        pa * ctx + pc * cty + ptx,
        pb * ctx + pd * cty + pty,
    )


def apply_mat(m, x, y):
    a, b, c, d, tx, ty = m
    return (a * x + c * y + tx, b * x + d * y + ty)


def transform_rect(m, rect):
    x1, y1, x2, y2 = rect
    pts = [
        apply_mat(m, x1, y1),
        apply_mat(m, x2, y1),
        apply_mat(m, x1, y2),
        apply_mat(m, x2, y2),
    ]
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    return (min(xs), min(ys), max(xs), max(ys))


def parse_swf(path):
    with open(path, "rb") as f:
        hdr = f.read(8)
        body = f.read()
    raw = zlib.decompress(body) if hdr[:3] == b"CWS" else body
    br = BitReader(raw)
    stage_rect = read_rect(br)
    pos = br.byte_pos() + 4  # fps(2) + frameCount(2)
    exports = {}
    sprites = {}
    shapes_bounds = {}
    texts_bounds = {}
    while pos + 2 <= len(raw):
        tcl = struct.unpack("<H", raw[pos : pos + 2])[0]
        pos += 2
        tt, tl = tcl >> 6, tcl & 0x3F
        if tl == 0x3F:
            tl = struct.unpack("<I", raw[pos : pos + 4])[0]
            pos += 4
        if tt == 0:
            break
        data = raw[pos : pos + tl]
        pos += tl
        if tt in (56, 76):
            cnt = struct.unpack("<H", data[:2])[0]
            p = 2
            for _ in range(cnt):
                cid = struct.unpack("<H", data[p : p + 2])[0]
                p += 2
                end = data.find(b"\x00", p)
                exports[cid] = data[p:end].decode("utf-8", errors="replace")
                p = end + 1
        elif tt in (2, 22, 32, 83):  # DefineShape*
            cid = struct.unpack("<H", data[:2])[0]
            b = BitReader(data, 2)
            shapes_bounds[cid] = read_rect(b)
        elif tt in (11, 33, 37):  # DefineText / DefineEditText
            cid = struct.unpack("<H", data[:2])[0]
            b = BitReader(data, 2)
            texts_bounds[cid] = read_rect(b)
        elif tt == 39:  # DefineSprite
            cid, fcnt = struct.unpack("<HH", data[:4])
            sprites[cid] = data[4:]
    return {
        "hdr": hdr,
        "raw": raw,
        "hdr_end": br.byte_pos() + 4,
        "stage_rect": stage_rect,
        "exports": exports,
        "sprites": sprites,
        "shapes_bounds": shapes_bounds,
        "texts_bounds": texts_bounds,
    }


def parse_sprite_places(sdata, first_frame_only=True):
    pos = 0
    places = []
    while pos + 2 <= len(sdata):
        tcl = struct.unpack("<H", sdata[pos : pos + 2])[0]
        pos += 2
        tt, tl = tcl >> 6, tcl & 0x3F
        if tl == 0x3F:
            tl = struct.unpack("<I", sdata[pos : pos + 4])[0]
            pos += 4
        if tt == 0:
            break
        if tt == 1 and first_frame_only:  # ShowFrame
            break
        d = sdata[pos : pos + tl]
        pos += tl
        if tt in (26, 70):  # PlaceObject2 / PlaceObject3
            flags = d[0]
            p = 1
            flags2 = 0
            if tt == 70:
                flags2 = d[1]
                p = 2
            depth = struct.unpack("<H", d[p : p + 2])[0]
            p += 2
            if tt == 70 and ((flags2 & 0x08) or ((flags2 & 0x10) and (flags & 0x02))):
                end = d.find(b"\x00", p)
                p = end + 1
            cid = None
            if flags & 0x02:
                cid = struct.unpack("<H", d[p : p + 2])[0]
                p += 2
            mat = (1.0, 0.0, 0.0, 1.0, 0.0, 0.0)
            if flags & 0x04:
                br = BitReader(d, p)
                mat = read_matrix(br)
                p = br.byte_pos()
            if flags & 0x08:  # cxform
                br = BitReader(d, p)
                has_add = br.read_bits(1)
                has_mul = br.read_bits(1)
                nb = br.read_bits(4)
                if has_mul:
                    for _ in range(4):
                        br.read_sb(nb)
                if has_add:
                    for _ in range(4):
                        br.read_sb(nb)
                br.align()
                p = br.byte_pos()
            if flags & 0x10:  # ratio
                p += 2
            name = None
            if flags & 0x20:
                end = d.find(b"\x00", p)
                if end != -1:
                    name = d[p:end].decode("utf-8", errors="replace")
                    p = end + 1
            places.append((cid, name, mat, depth))
    return places


def get_char_bounds(swf, cid, ignore_cids=None, depth=0):
    if depth > 12 or cid is None or (ignore_cids and cid in ignore_cids):
        return None
    if cid in swf["shapes_bounds"]:
        return swf["shapes_bounds"][cid]
    if cid in swf["texts_bounds"]:
        return swf["texts_bounds"][cid]
    if cid in swf["sprites"]:
        minx = miny = 1e9
        maxx = maxy = -1e9
        found = False
        for pcid, pname, mat, _ in parse_sprite_places(swf["sprites"][cid], first_frame_only=True):
            if ignore_cids and pcid in ignore_cids:
                continue
            if pname == "size":
                continue
            b = get_char_bounds(swf, pcid, ignore_cids, depth + 1)
            if b:
                r = transform_rect(mat, b)
                minx = min(minx, r[0])
                miny = min(miny, r[1])
                maxx = max(maxx, r[2])
                maxy = max(maxy, r[3])
                found = True
        return (minx, miny, maxx, maxy) if found else None
    return None


def make_stripped_swf(in_path, out_path, hide_cids):
    """Create a copy of SWF where all hide_cids sprites are emptied so FFDec renders clean map PNGs."""
    with open(in_path, "rb") as f:
        hdr = f.read(8)
        body = f.read()
    raw = zlib.decompress(body) if hdr[:3] == b"CWS" else body
    br = BitReader(raw)
    read_rect(br)
    hdr_end = br.byte_pos() + 4
    out = bytearray(raw[:hdr_end])
    pos = hdr_end
    while pos + 2 <= len(raw):
        start = pos
        tcl = struct.unpack("<H", raw[pos : pos + 2])[0]
        pos += 2
        tt, tl = tcl >> 6, tcl & 0x3F
        hdr_sz = 2
        if tl == 0x3F:
            tl = struct.unpack("<I", raw[pos : pos + 4])[0]
            pos += 4
            hdr_sz = 6
        tag_bytes = raw[start : pos + tl]
        pos += tl
        if tt == 0:
            out += tag_bytes
            break
        if tt == 39:  # DefineSprite
            cid = struct.unpack("<H", tag_bytes[hdr_sz : hdr_sz + 2])[0]
            if cid in hide_cids:
                # Replace with empty 1-frame sprite (ShowFrame + End)
                sbody = struct.pack("<HH", cid, 1) + struct.pack("<HH", (1 << 6) | 0, 0)
                out += struct.pack("<H", (39 << 6) | len(sbody)) + sbody
                continue
        out += tag_bytes
    comp = zlib.compress(bytes(out))
    with open(out_path, "wb") as f:
        f.write(b"CWS" + bytes([hdr[3]]) + struct.pack("<I", len(out) + 8) + comp)


def ffdec_export_sprites(swf_path, cids, out_dir, zoom=1.0):
    os.makedirs(out_dir, exist_ok=True)
    id_str = ",".join(str(c) for c in cids)
    sel_str = ",".join(f"{c}:1" for c in cids)
    cmd = FFDEC + ["-format", "sprite:png", "-selectid", id_str, "-select", sel_str]
    if zoom != 1.0:
        cmd += ["-zoom", str(zoom)]
    cmd += ["-export", "sprite", out_dir, swf_path]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(f"WARN ffdec_export_sprites rc={r.returncode}: {r.stderr[:300]}")


# ============================================================
# 1. EXTRACT CLASSIC ERA MAPS (v3: 18 maps, v4: 8 maps, v5: 5 maps)
# ============================================================
V3_NAMES = [
    "BOXY", "BUTTONS", "MAZEY", "GLADIATOR", "STRIP", "TIGHT",
    "COLUMNS", "CASTLE", "BIG BOXY", "RECTY", "PATCHY", "FOREST BOX",
    "TIGHT 2", "MASSIVE", "THIN LINE", "4 CASTLES", "THE STRIPS", "BIG ONE",
]
V4_NAMES = [
    "BOXY", "BUTTONS", "MAZEY", "GLADIATOR", "STRIP", "TIGHT",
    "COLUMNS 2", "CASTLE",
]
V5_SPECS = [
    ("City.0005.Contents", "COLUMNS"),
    ("City.0002.Contents", "BOX"),
    ("City.0003.Contents", "BRIDGE"),
    ("City.0004.Contents", "TUNNELS"),
    ("City.0001.Contents", "TOMB"),
]


def extract_classic_version(ver, swf_file, map_symbols, map_names):
    print(f"\n=== Extracting Classic {ver} ({swf_file}) ===")
    swf_path = os.path.join(SWFS, swf_file)
    swf = parse_swf(swf_path)
    rev = {v: k for k, v in swf["exports"].items()}

    # Identify marker cids to hide when rendering clean background PNGs
    marker_prefixes = ("World_Init_", "Init_")
    hide_cids = {cid for cid, name in swf["exports"].items() if name.startswith(marker_prefixes)}
    # Also hide `_Size` red-X bounding box helper sprites inside every classic map!
    for sym in map_symbols:
        mcid = rev[sym]
        for pcid, pname, _, _ in parse_sprite_places(swf["sprites"][mcid], first_frame_only=True):
            if pname in ("_Size", "mSize", "Size", "size") and pcid is not None:
                hide_cids.add(pcid)

    maps_data = []
    export_cids = []

    for idx, sym in enumerate(map_symbols):
        cid = rev[sym]
        export_cids.append(cid)
        vis_bounds = get_char_bounds(swf, cid, ignore_cids=hide_cids)
        if not vis_bounds:
            vis_bounds = (0, 0, 640, 480)

        playable_rect = None
        for pcid, pname, mat, _ in parse_sprite_places(swf["sprites"][cid], first_frame_only=True):
            if pname in ("_Size", "mSize", "Size", "size") and pcid is not None:
                b = get_char_bounds(swf, pcid)
                if b:
                    r = transform_rect(mat, b)
                    playable_rect = [round(r[0], 1), round(r[1], 1), round(r[2] - r[0], 1), round(r[3] - r[1], 1)]

        collisions = []
        barrels = []
        pickups = []
        zombie_spawns = []
        devil_spawns = []
        p1_spawns = []
        p2_spawns = []
        pieces = []

        def walk(curr_cid, parent_mat, depth=0):
            if depth > 6 or curr_cid not in swf["sprites"]:
                return
            for pcid, pname, mat, _ in parse_sprite_places(swf["sprites"][curr_cid], first_frame_only=True):
                if pname in ("_Size", "mSize", "Size", "size"):
                    continue
                wmat = mul_mat(parent_mat, mat)
                ename = swf["exports"].get(pcid, "")
                tx, ty = wmat[4], wmat[5]

                if ename in ("World_Init_CollisionSolid", "Init_Collision", "World_Init_Wall"):
                    b = get_char_bounds(swf, pcid)
                    if b:
                        r = transform_rect(wmat, b)
                        collisions.append({
                            "x": round(r[0], 1),
                            "y": round(r[1], 1),
                            "w": round(r[2] - r[0], 1),
                            "h": round(r[3] - r[1], 1),
                        })
                    continue
                elif ename in ("World_Init_Barrel", "Init_Barrel"):
                    barrels.append({"x": round(tx, 1), "y": round(ty, 1)})
                    continue
                elif ename in ("World_Init_Pickup", "Init_PickupCrate"):
                    pickups.append({"x": round(tx, 1), "y": round(ty, 1)})
                    continue
                elif ename in ("World_Init_Zombie", "Init_Position"):
                    zombie_spawns.append({"x": round(tx, 1), "y": round(ty, 1)})
                    continue
                elif ename == "World_Init_Devil":
                    devil_spawns.append({"x": round(tx, 1), "y": round(ty, 1)})
                    continue
                elif ename in ("World_Init_Player1", "Init_StartPosition"):
                    p1_spawns.append({"x": round(tx, 1), "y": round(ty, 1)})
                    continue
                elif ename == "World_Init_Player2":
                    p2_spawns.append({"x": round(tx, 1), "y": round(ty, 1)})
                    continue
                elif ename.startswith("Piece."):
                    b = get_char_bounds(swf, pcid, ignore_cids=hide_cids)
                    r = transform_rect(wmat, b) if b else (tx, ty, tx + 32, ty + 32)
                    pieces.append({
                        "type": ename,
                        "x": round(r[0], 1),
                        "y": round(r[1], 1),
                        "w": round(r[2] - r[0], 1),
                        "h": round(r[3] - r[1], 1),
                    })
                    walk(pcid, wmat, depth + 1)
                    continue
                elif pcid in swf["sprites"]:
                    walk(pcid, wmat, depth + 1)

        walk(cid, (1.0, 0.0, 0.0, 1.0, 0.0, 0.0), 0)

        all_xs = [c["x"] for c in collisions] + [c["x"] + c["w"] for c in collisions] + [p["x"] for p in p1_spawns + zombie_spawns]
        all_ys = [c["y"] for c in collisions] + [c["y"] + c["h"] for c in collisions] + [p["y"] for p in p1_spawns + zombie_spawns]
        world_min_x = round(min(vis_bounds[0], min(all_xs) if all_xs else 0), 1)
        world_min_y = round(min(vis_bounds[1], min(all_ys) if all_ys else 0), 1)
        world_max_x = round(max(vis_bounds[2], max(all_xs) if all_xs else 640), 1)
        world_max_y = round(max(vis_bounds[3], max(all_ys) if all_ys else 480), 1)

        maps_data.append({
            "index": idx + 1,
            "symbol": sym,
            "cid": cid,
            "name": map_names[idx],
            "image": f"assets/maps/{ver}/map_{idx+1}.png",
            "bgOrigin": [round(vis_bounds[0], 2), round(vis_bounds[1], 2)],
            "bgSize": [round(vis_bounds[2] - vis_bounds[0], 2), round(vis_bounds[3] - vis_bounds[1], 2)],
            "playableRect": playable_rect,
            "worldBounds": [world_min_x, world_min_y, world_max_x, world_max_y],
            "collisions": collisions,
            "barrels": barrels,
            "pickups": pickups,
            "zombieSpawns": zombie_spawns,
            "devilSpawns": devil_spawns,
            "p1Spawns": p1_spawns,
            "p2Spawns": p2_spawns,
            "piecesCount": len(pieces),
        })
        print(f"  [{idx+1:2d}] {map_names[idx]:12s} | bg={round(vis_bounds[2]-vis_bounds[0])}x{round(vis_bounds[3]-vis_bounds[1])} | cols={len(collisions):3d} barrels={len(barrels):2d} zsp={len(zombie_spawns):2d} dsp={len(devil_spawns):2d} p1={len(p1_spawns)} p2={len(p2_spawns)}")

    stripped = f"/tmp/boxhead_{ver}_stripped.swf"
    make_stripped_swf(swf_path, stripped, hide_cids)
    tmp_spr = f"/tmp/boxhead_{ver}_spr"
    if os.path.exists(tmp_spr):
        shutil.rmtree(tmp_spr)
    ffdec_export_sprites(stripped, export_cids, tmp_spr)

    for m in maps_data:
        cid = m["cid"]
        found_png = None
        for root_d, _, fs in os.walk(tmp_spr):
            bn = os.path.basename(root_d)
            if bn == f"DefineSprite_{cid}" or bn.startswith(f"DefineSprite_{cid}_"):
                if "1.png" in fs:
                    found_png = os.path.join(root_d, "1.png")
                    break
        if found_png:
            dst = os.path.join(CLASSIC_OUT, m["image"])
            shutil.copy2(found_png, dst)
            with open(dst, "rb") as pf:
                pf.seek(16)
                pw, ph = struct.unpack(">II", pf.read(8))
            m["pngSize"] = [pw, ph]
        else:
            print(f"  WARN: missing PNG for {ver} map {m['index']} (cid={cid})")

    out_json = os.path.join(CLASSIC_OUT, f"data/{ver}_maps.json")
    with open(out_json, "w") as f:
        json.dump(maps_data, f, indent=2)
    print(f"  Wrote {out_json} ({len(maps_data)} maps)")


# ============================================================
# 2. EXTRACT CLASSIC AUDIO (from 3.swf & 5.swf)
# ============================================================
def extract_audio_swf(swf_path, out_dir, prefix_map_fn):
    tmp = f"/tmp/audio_export_{os.path.basename(swf_path)}"
    if os.path.exists(tmp):
        shutil.rmtree(tmp)
    subprocess.run(
        FFDEC + ["-format", "sound:mp3_wav", "-export", "sound", tmp, swf_path],
        capture_output=True, text=True, check=False,
    )
    sound_map = {}
    for root_d, _, fs in os.walk(tmp):
        for fn in sorted(fs):
            if not (fn.endswith(".mp3") or fn.endswith(".wav")):
                continue
            # FFDec names sounds like: "123_Weapon.Pistol.Fire.wav.mp3" or "123_pistol_shot.mp3"
            m = re.match(r"^\d+_(.+)$", fn)
            raw_name = m.group(1) if m else fn
            ext = os.path.splitext(fn)[1].lower()
            key = prefix_map_fn(raw_name)
            dst_name = f"{key}{ext}"
            shutil.copy2(os.path.join(root_d, fn), os.path.join(out_dir, dst_name))
            sound_map[key] = dst_name
    return sound_map


def clean_classic_sound_name(raw_name):
    # Strip trailing .mp3/.wav extensions cleanly
    s = re.sub(r"(\.wav|\.mp3)+$", "", raw_name, flags=re.I)
    s = re.sub(r"[^a-zA-Z0-9]+", "_", s).strip("_").lower()
    return s


# ============================================================
# 3. EXTRACT NIGHTMARE WAD DATA TABLES, FL3D SPRITES, MAPS & AUDIO
# ============================================================
def parse_tab_table(path):
    """Parse Sean Cooper's TSV format:
    Line 0: group headers
    Line 1: field names
    Line 2: sub-notes
    Line 3: field types (String, int, Number, Boolean, uint, Vector.<String>, ...)
    Line 4+: rows
    """
    if not os.path.exists(path):
        return []
    raw_bytes = open(path, "rb").read()
    try:
        raw = raw_bytes.decode("utf-8")
    except UnicodeDecodeError:
        raw = raw_bytes.decode("cp1252", errors="replace")
    raw = raw.replace("\u00a0", " ")
    lines = [l.rstrip("\r\n") for l in raw.splitlines()]
    if len(lines) < 5:
        return []
    fields = [c.strip() for c in lines[1].split("\t")]
    types = [c.strip() for c in lines[3].split("\t")]
    rows = []
    for line in lines[4:]:
        if not line.strip():
            continue
        cols = line.split("\t")
        if all(not c.strip() for c in cols):
            continue
        row = {}
        has_val = False
        for i, fname in enumerate(fields):
            if not fname:
                continue
            val = cols[i].strip() if i < len(cols) else ""
            if val.startswith('"') and val.endswith('"'):
                val = val[1:-1]
            if val == "" or val == "#REF!":
                continue
            has_val = True
            t = types[i] if i < len(types) else "String"
            if t == "int":
                try:
                    row[fname] = int(val.replace(",", ""))
                except Exception:
                    row[fname] = val
            elif t == "Number":
                try:
                    row[fname] = float(val.replace(",", ""))
                except Exception:
                    row[fname] = val
            elif t == "Boolean":
                row[fname] = val.upper() == "TRUE"
            elif t == "uint":
                try:
                    row[fname] = int(val, 16) if val.startswith("0x") else int(val)
                except Exception:
                    row[fname] = val
            elif t.startswith("Vector."):
                row[fname] = [x.strip() for x in val.split(",") if x.strip()]
            else:
                row[fname] = val
        if has_val:
            rows.append(row)
    return rows


def parse_fl3d_png_meta(png_path):
    data = open(png_path, "rb").read()
    idx = data.find(b"IEND")
    if idx == -1 or idx + 8 >= len(data):
        return None
    try:
        xml_bytes = zlib.decompress(data[idx + 8 :])
        root = ET.fromstring(xml_bytes)
    except Exception:
        return None
    # Group frames by rotation angle -> list of compact frame arrays
    # [playhead, gx, gy, gw, gh, gox, goy, sx, sy, sw, sh, sox, soy, rx, ry, lx, ly]
    dirs = {}
    for fr in root.findall("frame"):
        rot = int(float(fr.findtext("rotation", "0"))) % 360
        ph = round(float(fr.findtext("playhead", "0")), 4)
        g = fr.find("graphic")
        gx, gy = [int(float(v)) for v in g.findtext("location", "0,0").split(",")]
        gw, gh = [int(float(v)) for v in g.findtext("size", "0,0").split(",")]
        gox, goy = [int(float(v)) for v in g.findtext("origin", "0,0").split(",")]
        s = fr.find("shadow")
        if s is not None:
            sx, sy = [int(float(v)) for v in s.findtext("location", "0,0").split(",")]
            sw, sh = [int(float(v)) for v in s.findtext("size", "0,0").split(",")]
            sox, soy = [int(float(v)) for v in s.findtext("origin", "0,0").split(",")]
        else:
            sx = sy = sw = sh = sox = soy = 0
        # Extract muzzle flash / shot origins if present
        rshot = None
        lshot = None
        mnode = fr.find("math")
        if mnode is not None:
            for mod in mnode.findall("model"):
                mid = mod.findtext("modelid", "")
                px = mod.findtext("pixel", "")
                if px and ("right_shot" in mid or mid == "weapon_shot"):
                    parts = [round(float(v), 1) for v in px.split(",")]
                    rshot = [parts[0], parts[2] if len(parts) > 2 else parts[1]]
                elif px and "left_shot" in mid:
                    parts = [round(float(v), 1) for v in px.split(",")]
                    lshot = [parts[0], parts[2] if len(parts) > 2 else parts[1]]
        entry = [ph, gx, gy, gw, gh, gox, goy, sx, sy, sw, sh, sox, soy]
        if rshot or lshot:
            entry.append(rshot)
            entry.append(lshot)
        dirs.setdefault(str(rot), []).append(entry)
    return dirs


def file_md5(path):
    return hashlib.md5(open(path, "rb").read()).hexdigest()


def write_clean_png(src, dst):
    data = open(src, "rb").read()
    iend = data.find(b"IEND")
    clean = data[: iend + 8] if iend != -1 else data
    with open(dst, "wb") as wf:
        wf.write(clean)


def extract_nightmare_sprites():
    print("\n=== Extracting Nightmare FL3D Spritesheets ===")
    common_dir = os.path.join(NIGHTMARE_OUT, "assets/sprites/common")
    xmas_dir = os.path.join(NIGHTMARE_OUT, "assets/sprites/xmas")
    common_meta = {}
    xmas_meta = {}
    common_hashes = {}

    # Priority: boxhead7 (most complete: 99 PNGs including lucifer/werewolf/vampire/bieber/gaga) + boxhead6 (bambo/osama)
    for slug in ["boxhead7", "boxhead6"]:
        sroot = os.path.join(DEC, slug, "wad_unpacked/data/sprites")
        for rt, _, fs in os.walk(sroot):
            for fn in sorted(fs):
                if not fn.endswith(".png"):
                    continue
                src = os.path.join(rt, fn)
                rel = os.path.relpath(src, sroot)
                if rel in common_meta:
                    continue
                dst = os.path.join(common_dir, rel)
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                common_hashes[rel] = file_md5(src)
                meta = parse_fl3d_png_meta(src)
                write_clean_png(src, dst)
                if meta:
                    common_meta[rel] = meta

    # Xmas overrides (santa, elf, rudolf, yeti, santa-hat zombies, snow turrets!)
    sroot_x = os.path.join(DEC, "boxhead_xmas/wad_unpacked/data/sprites")
    for rt, _, fs in os.walk(sroot_x):
        for fn in sorted(fs):
            if not fn.endswith(".png"):
                continue
            src = os.path.join(rt, fn)
            rel = os.path.relpath(src, sroot_x)
            h = file_md5(src)
            if rel in common_hashes and common_hashes[rel] == h:
                continue  # Identical to common!
            dst = os.path.join(xmas_dir, rel)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            meta = parse_fl3d_png_meta(src)
            write_clean_png(src, dst)
            if meta:
                xmas_meta[rel] = meta

    with open(os.path.join(NIGHTMARE_OUT, "data/sprites_common_meta.json"), "w") as f:
        json.dump(common_meta, f, separators=(",", ":"))
    with open(os.path.join(NIGHTMARE_OUT, "data/sprites_xmas_meta.json"), "w") as f:
        json.dump(xmas_meta, f, separators=(",", ":"))
    print(f"  Common FL3D sheets: {len(common_meta)}, Xmas override sheets: {len(xmas_meta)}")


def extract_nightmare_data_and_maps(ver, slug, map_symbols):
    print(f"\n=== Extracting Nightmare {ver} ({slug}) ===")
    wdata = os.path.join(DEC, slug, "wad_unpacked/data")

    # Parse all core TSV tables
    bundle = {}
    for tbl in ["Battlefield", "Peep", "Weapon", "Shot", "Affect", "Item", "Effect", "Anim", "Upgrade", "Sample", "Strings", "XPLevel"]:
        p = os.path.join(wdata, f"{tbl}.txt")
        if os.path.exists(p):
            bundle[tbl] = parse_tab_table(p)

    # Parse all L_*.txt wave scripts
    levels = {}
    for fn in sorted(os.listdir(wdata)):
        if fn.startswith("L_") and fn.endswith(".txt"):
            levels[f"data/{fn}"] = parse_tab_table(os.path.join(wdata, fn))
    bundle["Levels"] = levels

    # Parse map_gfx_1.swf for selected battlefields
    map_swf_path = os.path.join(wdata, "maps/map_gfx_1.swf")
    swf = parse_swf(map_swf_path)
    rev = {v: k for k, v in swf["exports"].items()}

    # Marker prefixes to hide in rendered PNG
    hide_prefixes = ("ECollision", "ESpawn_", "ESortNode")
    hide_cids = {cid for cid, name in swf["exports"].items() if name.startswith(hide_prefixes)}
    # Also hide `size` rectangle character ID by inspecting first map
    for sym in map_symbols:
        cid = rev.get(sym)
        if cid and cid in swf["sprites"]:
            for pcid, pname, _, _ in parse_sprite_places(swf["sprites"][cid], first_frame_only=True):
                if pname == "size" and pcid is not None:
                    hide_cids.add(pcid)

    TILE_W, TILE_H = 20.0, 14.0
    maps_out = {}
    export_cids = []

    for sym in map_symbols:
        cid = rev.get(sym)
        if not cid or cid not in swf["sprites"]:
            print(f"  WARN: {sym} not found in {slug}/map_gfx_1.swf")
            continue
        export_cids.append(cid)

        # Find `size` child for exact mapWidth / mapHeight (matches EngineData.as!)
        map_px_w, map_px_h = 1600.0, 1120.0
        for pcid, pname, mat, _ in parse_sprite_places(swf["sprites"][cid], first_frame_only=True):
            if pname == "size":
                b = get_char_bounds(swf, pcid)
                if b:
                    r = transform_rect(mat, b)
                    map_px_w = round(r[2] - r[0])
                    map_px_h = round(r[3] - r[1])
                break

        map_w = round(map_px_w / TILE_W)
        map_h = round(map_px_h / TILE_H)
        vis_bounds = get_char_bounds(swf, cid, ignore_cids=hide_cids)
        if not vis_bounds:
            vis_bounds = (0, 0, map_px_w, map_px_h)

        col_boxes = []
        col_circles = []
        peep_spawns = {}
        item_spawns = {}

        def walk(curr_cid, parent_mat, depth=0):
            if depth > 8 or curr_cid not in swf["sprites"]:
                return
            for pcid, pname, mat, _ in parse_sprite_places(swf["sprites"][curr_cid], first_frame_only=True):
                if pname == "size":
                    continue
                wmat = mul_mat(parent_mat, mat)
                ename = swf["exports"].get(pcid, "")
                parts = ename.split("$")
                head = parts[0]

                if head == "ECollisionBox":
                    b = get_char_bounds(swf, pcid)
                    if b:
                        r = transform_rect(wmat, b)
                        col_boxes.append([
                            round(r[0] / TILE_W, 2),
                            round(r[1] / TILE_H, 2),
                            round((r[2] - r[0]) / TILE_W, 2),
                            round((r[3] - r[1]) / TILE_H, 2),
                        ])
                    continue
                elif head == "ECollisionCircle":
                    b = get_char_bounds(swf, pcid)
                    if b:
                        r = transform_rect(wmat, b)
                        cx = ((r[0] + r[2]) / 2.0) / TILE_W
                        cy = ((r[1] + r[3]) / 2.0) / TILE_H
                        rad = ((r[2] - r[0]) / 2.0) / TILE_W
                        col_circles.append([round(cx, 2), round(cy, 2), round(rad, 2)])
                    continue
                elif head == "ESpawn_player":
                    pid = "player" + ("_" + parts[1] if len(parts) > 1 else "")
                    peep_spawns.setdefault(pid, []).append([round(wmat[4] / TILE_W, 2), round(wmat[5] / TILE_H, 2)])
                    continue
                elif head in ("ESpawn_enemy", "ESpawn_enemyquad"):
                    eid = parts[1] if len(parts) > 1 else "zombie"
                    peep_spawns.setdefault(eid, []).append([round(wmat[4] / TILE_W, 2), round(wmat[5] / TILE_H, 2)])
                    continue
                elif head == "ESpawn_item":
                    iid = parts[1] if len(parts) > 1 else "barrel"
                    item_spawns.setdefault(iid, []).append([round(wmat[4] / TILE_W, 2), round(wmat[5] / TILE_H, 2)])
                    continue
                elif head == "ESortNode":
                    continue
                elif pcid in swf["sprites"]:
                    walk(pcid, wmat, depth + 1)

        walk(cid, (1.0, 0.0, 0.0, 1.0, 0.0, 0.0), 0)

        maps_out[sym] = {
            "cid": cid,
            "mapWidth": map_w,
            "mapHeight": map_h,
            "pixelWidth": int(map_w * TILE_W),
            "pixelHeight": int(map_h * TILE_H),
            "image": f"assets/maps/{ver}/{sym}.png",
            "bgOrigin": [round(vis_bounds[0], 2), round(vis_bounds[1], 2)],
            "bgSize": [round(vis_bounds[2] - vis_bounds[0], 2), round(vis_bounds[3] - vis_bounds[1], 2)],
            "colBoxes": col_boxes,
            "colCircles": col_circles,
            "peepSpawns": peep_spawns,
            "itemSpawns": item_spawns,
        }
        print(f"  {sym:10s} | {map_w:3d}x{map_h:3d} tiles | boxes={len(col_boxes):3d} circ={len(col_circles):2d} spawns={list(peep_spawns.keys())} items={list(item_spawns.keys())}")

    # Export clean PNG map backgrounds from marker-stripped map_gfx_1.swf
    stripped = f"/tmp/nightmare_{ver}_map_stripped.swf"
    make_stripped_swf(map_swf_path, stripped, hide_cids)
    tmp_spr = f"/tmp/nightmare_{ver}_maps"
    if os.path.exists(tmp_spr):
        shutil.rmtree(tmp_spr)
    ffdec_export_sprites(stripped, export_cids, tmp_spr, zoom=0.5)

    for sym, m in maps_out.items():
        cid = m["cid"]
        found_png = None
        for root_d, _, fs in os.walk(tmp_spr):
            bn = os.path.basename(root_d)
            if bn == f"DefineSprite_{cid}" or bn.startswith(f"DefineSprite_{cid}_"):
                if "1.png" in fs:
                    found_png = os.path.join(root_d, "1.png")
                    break
        if found_png:
            dst = os.path.join(NIGHTMARE_OUT, m["image"])
            shutil.copy2(found_png, dst)
            with open(dst, "rb") as pf:
                pf.seek(16)
                pw, ph = struct.unpack(">II", pf.read(8))
            m["pngSize"] = [pw, ph]
            m["pngZoom"] = 0.5
        else:
            print(f"  WARN: missing PNG for {ver} {sym}")

    bundle["Maps"] = maps_out
    out_json = os.path.join(NIGHTMARE_OUT, f"data/{ver}_data.json")
    with open(out_json, "w") as f:
        json.dump(bundle, f, separators=(",", ":"))
    print(f"  Wrote {out_json} ({os.path.getsize(out_json)//1024} KB)")


def refresh_nightmare_meta_only():
    extract_nightmare_sprites()
    for ver, slug in [("v6", "boxhead6"), ("vxmas", "boxhead_xmas"), ("v7", "boxhead7")]:
        wdata = os.path.join(DEC, slug, "wad_unpacked/data")
        out_json = os.path.join(NIGHTMARE_OUT, f"data/{ver}_data.json")
        existing = json.load(open(out_json)) if os.path.exists(out_json) else {}
        bundle = {}
        for tbl in ["Battlefield", "Peep", "Weapon", "Shot", "Affect", "Item", "Effect", "Anim", "Upgrade", "Sample", "Strings", "XPLevel"]:
            p = os.path.join(wdata, f"{tbl}.txt")
            if os.path.exists(p):
                bundle[tbl] = parse_tab_table(p)
        levels = {}
        for fn in sorted(os.listdir(wdata)):
            if fn.startswith("L_") and fn.endswith(".txt"):
                levels[f"data/{fn}"] = parse_tab_table(os.path.join(wdata, fn))
        bundle["Levels"] = levels
        maps = existing.get("Maps", {})
        for sym, m in maps.items():
            img_path = os.path.join(NIGHTMARE_OUT, m["image"])
            if os.path.exists(img_path):
                with open(img_path, "rb") as pf:
                    pf.seek(16)
                    pw, ph = struct.unpack(">II", pf.read(8))
                m["pngSize"] = [pw, ph]
                m["pngZoom"] = 0.5
        bundle["Maps"] = maps
        with open(out_json, "w", encoding="utf-8") as f:
            json.dump(bundle, f, ensure_ascii=False, separators=(",", ":"))
        print(f"  Refreshed {out_json} ({os.path.getsize(out_json)//1024} KB)")


def main():
    import sys
    if "--nightmare-meta-only" in sys.argv:
        refresh_nightmare_meta_only()
        print("\nNIGHTMARE META & CLEAN SPRITES REFRESHED!")
        return
    classic_only = "--classic-only" in sys.argv
    # 1. Classic maps (31 maps!)
    extract_classic_version("v5", "僵尸危机5.swf", [s for s, _ in V5_SPECS], [n for _, n in V5_SPECS])
    extract_classic_version("v4", "僵尸危机4.swf", [f"Room.{i:04d}" for i in range(1, 9)], V4_NAMES)
    extract_classic_version("v3", "僵尸危机3.swf", [f"ROOM_Single_{i:04d}" for i in range(1, 19)], V3_NAMES)
    if classic_only:
        print("\nCLASSIC MAPS REFRESHED SUCCESSFULLY!")
        return

    # 2. Classic audio
    print("\n=== Extracting Classic Audio ===")
    audio_c = {}
    audio_c.update(extract_audio_swf(os.path.join(SWFS, "僵尸危机5.swf"), os.path.join(CLASSIC_OUT, "assets/audio"), clean_classic_sound_name))
    audio_c.update(extract_audio_swf(os.path.join(SWFS, "僵尸危机3.swf"), os.path.join(CLASSIC_OUT, "assets/audio"), clean_classic_sound_name))
    with open(os.path.join(CLASSIC_OUT, "data/sounds.json"), "w") as f:
        json.dump(audio_c, f, indent=2, sort_keys=True)
    print(f"  Exported {len(audio_c)} classic sounds")

    # 3. Nightmare spritesheets & FL3D metadata
    extract_nightmare_sprites()

    # 4. Nightmare audio (samples + music track_1)
    print("\n=== Extracting Nightmare Audio ===")
    audio_n = {}
    audio_n.update(extract_audio_swf(os.path.join(DEC, "boxhead6/wad_unpacked/data/audio/samples.swf"), os.path.join(NIGHTMARE_OUT, "assets/audio"), clean_classic_sound_name))
    audio_n.update(extract_audio_swf(os.path.join(DEC, "boxhead_xmas/wad_unpacked/data/audio/samples.swf"), os.path.join(NIGHTMARE_OUT, "assets/audio"), clean_classic_sound_name))
    audio_n.update(extract_audio_swf(os.path.join(DEC, "boxhead7/wad_unpacked/data/audio/samples.swf"), os.path.join(NIGHTMARE_OUT, "assets/audio"), clean_classic_sound_name))
    audio_n.update(extract_audio_swf(os.path.join(DEC, "boxhead7/wad_unpacked/data/audio/track_1.swf"), os.path.join(NIGHTMARE_OUT, "assets/audio"), lambda s: "track_1"))
    with open(os.path.join(NIGHTMARE_OUT, "data/sounds.json"), "w") as f:
        json.dump(audio_n, f, indent=2, sort_keys=True)
    print(f"  Exported {len(audio_n)} nightmare sounds")

    # 5. Nightmare data tables & maps for v6, vxmas, v7
    extract_nightmare_data_and_maps(
        "v6", "boxhead6",
        ["map_0005", "map_0007", "map_0012", "map_0013", "map_0014", "map_0015",
         "map_0003", "map_0004", "map_0009", "map_0010", "map_0006", "map_0008"],
    )
    extract_nightmare_data_and_maps(
        "vxmas", "boxhead_xmas",
        ["map_0022", "map_0023", "map_0024", "map_0025", "map_0026"],
    )
    extract_nightmare_data_and_maps(
        "v7", "boxhead7",
        ["map_0031", "map_0027", "map_0028", "map_0029", "map_0030", "map_0016"],
    )
    print("\nALL BOXHEAD ASSETS & MAPS EXTRACTED SUCCESSFULLY!")


if __name__ == "__main__":
    main()
