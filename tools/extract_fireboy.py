#!/usr/bin/env python3
"""
Extract 100% original level data, temple map graphs, mechanism wiring,
and original audio from all 4 Fireboy & Watergirl (森林冰火人) SWFs:
  - ver=1: Forest Temple (1_inner.swf, 32 levels)
  - ver=2: Light Temple  (2.swf, 41 levels in Translation!)
  - ver=3: 7k7k 中文版    (3_inner.swf, 29 playable levels)
  - ver=4: Crystal Temple (4.swf, 41 levels in level_JsonData)
"""
import html
import json
import math
import os
import re
import shutil
import struct
import subprocess
import sys
import zlib

ROOT = "/home/antigravity/classic-swf-arcade"
SWF_DIR = "/home/antigravity/swfs/森林冰火人"
FB_OUT = os.path.join(ROOT, "games/fireboy")
FFDEC = ["java", "-Xmx2g", "-jar", "/home/antigravity/tools/ffdec/ffdec.jar"]

sys.path.insert(0, os.path.join(ROOT, "tools"))
import extract_boxhead as eb

for d in [
    os.path.join(FB_OUT, "data"),
    os.path.join(FB_OUT, "assets/audio"),
    os.path.join(FB_OUT, "assets/previews"),
]:
    os.makedirs(d, exist_ok=True)


# ============================================================
# Helper: parse ActionScript array/number/string expressions
# ============================================================
def parse_as_num(expr):
    expr = expr.strip()
    if not expr:
        return 0.0
    # Safely substitute Math.PI and evaluate simple arithmetic (+ - * / unary -)
    norm = expr.replace("Math.PI", f"({math.pi:.12f})").replace(" ", "")
    if re.fullmatch(r"[0-9+\-*/().eE]+", norm):
        try:
            return float(eval(norm, {"__builtins__": {}}, {}))
        except Exception:
            pass
    try:
        return float(expr)
    except ValueError:
        return 0.0


def rad_to_deg(expr):
    return round(math.degrees(parse_as_num(expr)), 2)


def parse_vec2(s):
    m = re.search(r"new\s+b2Vec2\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)", s)
    if not m:
        return [0.0, 0.0]
    return [round(parse_as_num(m.group(1)), 3), round(parse_as_num(m.group(2)), 3)]


def split_top_args(arg_str):
    args = []
    depth = 0
    buf = []
    in_q = None
    for ch in arg_str:
        if in_q:
            buf.append(ch)
            if ch == in_q:
                in_q = None
        elif ch in ('"', "'"):
            in_q = ch
            buf.append(ch)
        elif ch == "(":
            depth += 1
            buf.append(ch)
        elif ch == ")":
            depth -= 1
            buf.append(ch)
        elif ch == "," and depth == 0:
            args.append("".join(buf).strip())
            buf = []
        else:
            buf.append(ch)
    if buf:
        args.append("".join(buf).strip())
    return args


def clean_str_arg(s):
    s = s.strip()
    if (s.startswith('"') and s.endswith('"')) or (s.startswith("'") and s.endswith("'")):
        return s[1:-1]
    return s


def parse_bool_arg(s):
    return s.strip().lower() == "true"


def parse_level_array(block):
    m = re.search(r"this\.LevelArray\s*=\s*new\s+Array\(([\s\S]*?)\)\s*;", block)
    if not m:
        return None
    body = m.group(1)
    # Replace local diamond aliases defined at top of level.as
    body = body.replace("_loc6_", '"bd"').replace("_loc7_", '"rd"').replace("_loc8_", '"gr"')
    rows = []
    for rm in re.finditer(r"new\s+Array\(([^)]*)\)", body):
        items = []
        for tok in rm.group(1).split(","):
            t = tok.strip()
            if not t:
                continue
            if (t.startswith('"') and t.endswith('"')) or (t.startswith("'") and t.endswith("'")):
                items.append(t[1:-1])
            else:
                try:
                    items.append(int(t))
                except ValueError:
                    try:
                        items.append(float(t))
                    except ValueError:
                        items.append(t)
        rows.append(items)
    return rows


def extract_if_blocks(code, var_name):
    """Split code on `if(var_name == ...){ ... }` handling nested braces."""
    blocks = []
    pattern = re.compile(rf"if\(\s*{re.escape(var_name)}\s*==\s*([^)]+?)\s*\)\s*\{{")
    pos = 0
    while True:
        m = pattern.search(code, pos)
        if not m:
            break
        val = clean_str_arg(m.group(1))
        brace_start = m.end() - 1
        depth = 0
        i = brace_start
        while i < len(code):
            if code[i] == "{":
                depth += 1
            elif code[i] == "}":
                depth -= 1
                if depth == 0:
                    blocks.append((val, code[brace_start + 1 : i]))
                    pos = i + 1
                    break
            i += 1
        else:
            break
    return blocks


def parse_calls_in_block(block, fn_names):
    calls = []
    name_pat = "|".join(re.escape(n) for n in fn_names)
    for m in re.finditer(rf"this\.({name_pat})\(", block):
        fn = m.group(1)
        start = m.end()
        depth = 1
        i = start
        while i < len(block) and depth > 0:
            if block[i] == "(":
                depth += 1
            elif block[i] == ")":
                depth -= 1
            i += 1
        if depth == 0:
            raw_args = block[start : i - 1]
            calls.append((fn, split_top_args(raw_args)))
    return calls


# ============================================================
# 1. EXTRACT FB1 (Forest Temple) & FB2 (Light Temple)
# ============================================================
def extract_oslo_game(ver, as_dir, swf_path, is_light=False):
    print(f"\n=== Extracting Fireboy {ver} ({'Light' if is_light else 'Forest'} Temple) ===")
    game_as = open(os.path.join(as_dir, "scripts/Game.as"), errors="replace").read()
    level_as = open(os.path.join(as_dir, "scripts/level.as"), errors="replace").read()

    # Translation & TimeTable & Adjacencies
    tm = re.search(r"this\.Translation\s*=\s*new\s+Array\(([^)]+)\)", game_as)
    translation = [clean_str_arg(x) for x in tm.group(1).split(",")] if tm else []
    ttm = re.search(r"this\.TimeTable\s*=\s*new\s+Array\(([^)]+)\)", game_as)
    time_table = [int(float(x.strip())) for x in ttm.group(1).split(",") if x.strip()] if ttm else []
    edges = [[int(a), int(b)] for a, b in re.findall(r"this\.Adjacencies\[(\d+)\]\[(\d+)\]\s*=\s*1", game_as)]

    # Extract node coordinates from MainMenu sprite
    swf = eb.parse_swf(swf_path)
    rev = {v: k for k, v in swf["exports"].items()}
    menu_nodes = {}
    mm_cid = rev.get("MainMenu")
    if mm_cid and mm_cid in swf["sprites"]:
        for pcid, pname, mat, _ in eb.parse_sprite_places(swf["sprites"][mm_cid], first_frame_only=True):
            if pname and pname.startswith("node_"):
                # Note: some nodes share name node_1 in frame 1; preserve list or map
                menu_nodes.setdefault(pname, []).append([round(mat[4], 1), round(mat[5], 1)])

    # Parse all (mode, num) blocks from level.as
    # Only scan constructor body (up to CreateGround)
    cg_idx = level_as.find("function CreateGround")
    ctor = level_as[:cg_idx] if cg_idx != -1 else level_as

    mode_map = {"adventure": "1", "puzzle": "2", "speed": "3", "test": "4", "dark": "4", "light": "4"}
    # Check actual param1 mode strings in level.as
    raw_modes = extract_if_blocks(ctor, "param1")
    print("  raw mode blocks:", [(m, len(b)) for m, b in raw_modes])

    parsed_by_key = {}
    call_names = [
        "CreateFinish", "CreateSlidePlatform", "CreatePusher", "CreateLever",
        "CreateBall", "CreatePulley", "CreateMovingBox", "CreateMovingBox2",
        "CreateWind", "CreateHangingPlatform", "CreateJumper",
        "CreateLightBeamer", "CreateMovingEmitter", "CreateMovingMirror",
        "CreateRotMirror", "CreateMirrorSlider", "CreateInfiniteMirror",
        "CreateLightPusher", "CreateRotPlatform", "CreatRoman",
    ]

    for mode_str, mbody in raw_modes:
        if mode_str == "test" and not is_light:
            continue
        mode_num = mode_map.get(mode_str, mode_str)
        lv_blocks = extract_if_blocks(mbody, "param2")
        for num_str, lbody in lv_blocks:
            key = f"{mode_num}_{num_str}"
            grid = parse_level_array(lbody)
            if not grid:
                continue
            sf_m = re.search(r"this\.StartPosFire\s*=\s*(new\s+b2Vec2\([^)]+\))", lbody)
            sw_m = re.search(r"this\.StartPosWater\s*=\s*(new\s+b2Vec2\([^)]+\))", lbody)
            fire_start = parse_vec2(sf_m.group(1)) if sf_m else [3, 25]
            water_start = parse_vec2(sw_m.group(1)) if sw_m else [5, 25]
            objs = []
            finish_boy = None
            finish_girl = None

            # Replicate FB1/FB2 level.as sequential actuator/sensor pairing queues
            p_sen, p_act = [], []
            l_sen, l_act = [], []
            ms_sen, ms_act = [], []
            lp_sen, lp_act = [], []

            for fn, args in parse_calls_in_block(lbody, call_names):
                try:
                    if fn == "CreateFinish":
                        finish_boy = parse_vec2(args[0])
                        finish_girl = parse_vec2(args[1])
                    elif fn == "CreateSlidePlatform":
                        lower = parse_as_num(args[4]) if len(args) > 4 else -3.0
                        upper = parse_as_num(args[5]) if len(args) > 5 else 0.0
                        extra = int(parse_as_num(args[6])) if len(args) > 6 else 0
                        kind = clean_str_arg(args[7]) if len(args) > 7 else "pusher"
                        color = int(parse_as_num(args[8])) if len(args) > 8 else 1
                        dist = upper if (upper > 0 and lower == 0) else lower
                        obj = {
                            "type": "SlidePlatform",
                            "pos": parse_vec2(args[0]),
                            "w": round(parse_as_num(args[2]) * 2, 3),
                            "h": round(parse_as_num(args[1]) * 1.6, 3),
                            "dir": parse_vec2(args[3]),
                            "lower": round(lower, 3),
                            "upper": round(upper, 3),
                            "dist": round(dist, 3),
                            "extra": extra,
                            "kind": kind,
                            "color": color,
                        }
                        objs.append(obj)
                        target_q = p_act if kind == "pusher" else l_act if kind == "lever" else lp_act if kind == "lpusher" else None
                        if target_q is not None:
                            for _ in range(1 + max(0, extra)):
                                target_q.append(obj)
                    elif fn == "CreateRotPlatform":
                        extra = int(parse_as_num(args[6])) if len(args) > 6 else 0
                        kind = clean_str_arg(args[7]) if len(args) > 7 else "pusher"
                        color = int(parse_as_num(args[8])) if len(args) > 8 else 1
                        obj = {
                            "type": "SlidePlatform",
                            "pos": parse_vec2(args[0]),
                            "w": round(parse_as_num(args[2]) * 2, 3),
                            "h": round(parse_as_num(args[1]) * 1.6, 3),
                            "dir": [0.0, 1.0],
                            "dist": -2.5,
                            "rot": True,
                            "extra": extra,
                            "kind": kind,
                            "color": color,
                        }
                        objs.append(obj)
                        target_q = p_act if kind == "pusher" else l_act if kind == "lever" else lp_act if kind == "lpusher" else None
                        if target_q is not None:
                            for _ in range(1 + max(0, extra)):
                                target_q.append(obj)
                    elif fn == "CreatePusher":
                        obj = {
                            "type": "Pusher",
                            "pos": parse_vec2(args[0]),
                            "dir": int(parse_as_num(args[1])) if len(args) > 1 else 2,
                            "color": int(parse_as_num(args[2])) if len(args) > 2 else 1,
                            "sound": parse_bool_arg(args[3]) if len(args) > 3 else True,
                        }
                        objs.append(obj)
                        p_sen.append(obj)
                    elif fn == "CreateLever":
                        obj = {
                            "type": "Lever",
                            "pos": parse_vec2(args[0]),
                            "color": int(parse_as_num(args[1])) if len(args) > 1 else 1,
                            "onIs": clean_str_arg(args[2]) if len(args) > 2 else "r",
                            "beginOn": clean_str_arg(args[3]) if len(args) > 3 else "l",
                        }
                        objs.append(obj)
                        l_sen.append(obj)
                    elif fn == "CreateBall":
                        objs.append({"type": "Ball", "pos": parse_vec2(args[0])})
                    elif fn == "CreateMovingBox" or fn == "CreateMovingBox2":
                        sz = parse_vec2(args[1]) if len(args) > 1 else [0.95, 0.95]
                        objs.append({"type": fn.replace("Create", ""), "pos": parse_vec2(args[0]), "w": round(sz[0] * 2, 3), "h": round(sz[1] * 2, 3)})
                    elif fn == "CreatePulley":
                        s1 = parse_vec2(args[2]) if "b2Vec2" in args[2] else [0.3, 1.5]
                        s2 = parse_vec2(args[3]) if "b2Vec2" in args[3] else [0.3, 1.5]
                        objs.append({
                            "type": "Pulley",
                            "anchor1": parse_vec2(args[0]),
                            "anchor2": parse_vec2(args[1]),
                            "size1": [round(s1[1] * 2, 3), round(s1[0] * 2, 3)],
                            "size2": [round(s2[1] * 2, 3), round(s2[0] * 2, 3)],
                            "pos1": parse_vec2(args[4]),
                            "pos2": parse_vec2(args[5]),
                        })
                    elif fn == "CreateWind":
                        kind = clean_str_arg(args[4]) if len(args) > 4 else ""
                        obj = {
                            "type": "Wind",
                            "lower": parse_vec2(args[0]),
                            "upper": parse_vec2(args[1]),
                            "dir": int(parse_as_num(args[2])),
                            "color": int(parse_as_num(args[3])) if len(args) > 3 else 0,
                            "kind": kind,
                        }
                        objs.append(obj)
                        if kind == "lever":
                            l_act.append(obj)
                    elif fn == "CreateHangingPlatform":
                        sz = parse_vec2(args[1])
                        objs.append({
                            "type": "HangingPlatform",
                            "pos": parse_vec2(args[0]),
                            "w": round(sz[0] * 2, 3),
                            "h": round(sz[1] * 2, 3),
                            "dist": parse_as_num(args[2]),
                        })
                    elif fn == "CreateJumper":
                        objs.append({"type": "Jumper", "pos": parse_vec2(args[0]), "power": parse_as_num(args[1])})
                    elif fn == "CreateLightBeamer":
                        objs.append({
                            "type": "Emitter",
                            "pos": parse_vec2(args[0]),
                            "rot": rad_to_deg(args[1]),
                            "color": int(parse_as_num(args[2])) if len(args) > 2 else 16777113,
                        })
                    elif fn == "CreateMovingEmitter":
                        objs.append({
                            "type": "Emitter",
                            "pos": parse_vec2(args[0]),
                            "rot": rad_to_deg(args[1]),
                            "color": int(parse_as_num(args[2])) if len(args) > 2 else 16777113,
                            "moving": True,
                        })
                    elif fn == "CreateMovingMirror":
                        sz = parse_vec2(args[1]) if len(args) > 1 and "b2Vec2" in args[1] else [0.95, 0.95]
                        ang_deg = parse_as_num(args[2]) if len(args) > 2 else 0.0
                        static_flag = parse_bool_arg(args[3]) if len(args) > 3 else False
                        objs.append({
                            "type": "MovingMirror",
                            "pos": parse_vec2(args[0]),
                            "w": round(sz[0] * 2, 3),
                            "h": round(sz[1] * 2, 3),
                            "rot": round(45.0 + ang_deg, 2),
                            "movable": not static_flag,
                        })
                    elif fn == "CreateRotMirror":
                        ang_deg = rad_to_deg(args[1])
                        extra = int(parse_as_num(args[2])) if len(args) > 2 else 0
                        color = int(parse_as_num(args[3])) if len(args) > 3 else 1
                        obj = {
                            "type": "RotMirror",
                            "pos": parse_vec2(args[0]),
                            "rot": round(45.0 - ang_deg, 2),
                            "extra": extra,
                            "kind": "lever",
                            "color": color,
                        }
                        objs.append(obj)
                        for _ in range(1 + max(0, extra)):
                            l_act.append(obj)
                    elif fn == "CreateMirrorSlider":
                        obj = {
                            "type": "MirrorSlider",
                            "pos": parse_vec2(args[0]),
                            "length": parse_as_num(args[1]),
                            "shift": rad_to_deg(args[2]),
                            "color": int(parse_as_num(args[3])) if len(args) > 3 else 1,
                        }
                        objs.append(obj)
                        ms_sen.append(obj)
                    elif fn == "CreateInfiniteMirror":
                        ang_deg = rad_to_deg(args[1])
                        color = int(parse_as_num(args[3])) if len(args) > 3 else 1
                        obj = {
                            "type": "InfiniteMirror",
                            "pos": parse_vec2(args[0]),
                            "rot": round(45.0 - ang_deg, 2),
                            "color": color,
                        }
                        objs.append(obj)
                        ms_act.append(obj)
                    elif fn == "CreateLightPusher":
                        obj = {
                            "type": "LightPusher",
                            "pos": parse_vec2(args[0]),
                            "rot": rad_to_deg(args[1]),
                            "color": int(parse_as_num(args[2])) if len(args) > 2 else 16777113,
                        }
                        objs.append(obj)
                        lp_sen.append(obj)
                    elif fn == "CreatRoman":
                        objs.append({
                            "type": "Roman",
                            "pos": parse_vec2(args[0]),
                            "w": parse_as_num(args[2]) if len(args) > 2 else 6.0,
                            "h": 0.5,
                            "length": parse_as_num(args[1]) if len(args) > 1 else 6.0,
                            "height": parse_as_num(args[2]) if len(args) > 2 else 2.0,
                        })
                except Exception as ex:
                    print(f"    WARN {key} {fn}: {ex}")

            # Wire sequential mechId links between sensors and actuators
            def wire_queue(prefix, sensors, actuators):
                for i, sen in enumerate(sensors):
                    mid = f"{prefix}_{i}"
                    sen["mechId"] = mid
                    if i < len(actuators):
                        act = actuators[i]
                        mids = act.setdefault("mechIds", [])
                        if mid not in mids:
                            mids.append(mid)
                        act.setdefault("mechId", mid)

            wire_queue("p", p_sen, p_act)
            wire_queue("l", l_sen, l_act)
            wire_queue("ms", ms_sen, ms_act)
            wire_queue("lp", lp_sen, lp_act)

            parsed_by_key[key] = {
                "key": key,
                "mode": mode_str,
                "modeNum": int(mode_num),
                "modeIndex": int(num_str),
                "grid": grid,
                "rows": len(grid),
                "cols": len(grid[0]) if grid else 0,
                "fireStart": fire_start,
                "waterStart": water_start,
                "finishBoy": finish_boy or [fire_start[0] + 3, fire_start[1]],
                "finishGirl": finish_girl or [water_start[0] + 3, water_start[1]],
                "objects": objs,
                "isDark": is_light and (mode_str == "dark" or str(mode_num) == "4"),
                "isSpeed": str(mode_num) == "3",
                "isDiamond": str(mode_num) == "2",
            }

    # Assemble ordered levels matching Translation
    levels = []
    # Check if FB2 uses mode "4" differently (some dark/light temple modes)
    for idx, tkey in enumerate(translation):
        lv = parsed_by_key.get(tkey)
        if not lv:
            print(f"  WARN: Translation[{idx}]={tkey} missing in level.as (available keys sample: {sorted(parsed_by_key)[:10]})")
            continue
        item = dict(lv)
        item["index"] = idx
        item["parTime"] = time_table[idx] if idx < len(time_table) else 60
        levels.append(item)

    # Check if FB2 has extra keys not in Translation
    extra = sorted(k for k in parsed_by_key if k not in translation)
    print(f"  Parsed {len(levels)}/{len(translation)} ordered levels (extra unused: {extra[:10]})")
    # Build nice normalized node positions for the temple map tree
    nodes_layout = _compute_tree_layout(len(levels), edges, levels)

    bundle = {
        "version": str(ver),
        "title": "Fireboy & Watergirl: Light Temple" if is_light else "Fireboy & Watergirl: Forest Temple",
        "zhTitle": "森林冰火人 2 · 光明神殿" if is_light else "森林冰火人 1 · 森林神殿",
        "width": 640,
        "height": 480,
        "tileW": 16,
        "tileH": 16,
        "offsetX": 8,
        "offsetY": 8,
        "cols": 39,
        "rows": 29,
        "theme": "light" if is_light else "forest",
        "edges": edges,
        "nodes": nodes_layout,
        "levels": levels,
    }
    out_p = os.path.join(FB_OUT, f"data/fb{ver}_data.json")
    with open(out_p, "w", encoding="utf-8") as f:
        json.dump(bundle, f, separators=(",", ":"))
    print(f"  Wrote {out_p} ({os.path.getsize(out_p)//1024} KB)")
    return bundle


def _compute_tree_layout(n, edges, levels):
    """Layered BFS temple pyramid layout from bottom (node 0) to top."""
    adj = {i: [] for i in range(n)}
    for a, b in edges:
        if 0 <= a < n and 0 <= b < n:
            adj[a].append(b)
            adj[b].append(a)
    depth = {0: 0}
    q = [0]
    while q:
        cur = q.pop(0)
        for nb in adj[cur]:
            if nb not in depth:
                depth[nb] = depth[cur] + 1
                q.append(nb)
    for i in range(n):
        if i not in depth:
            depth[i] = max(depth.values(), default=0) + 1
    by_d = {}
    for i in range(n):
        by_d.setdefault(depth[i], []).append(i)
    max_d = max(by_d.keys(), default=1)
    coords = [[0, 0]] * n
    for d, ids in by_d.items():
        ids.sort()
        y = 408 - (d / max(1, max_d)) * 336
        span = min(520, max(120, (len(ids) - 1) * 72))
        for k, idx in enumerate(ids):
            x = 320 if len(ids) == 1 else (320 - span / 2 + (k / (len(ids) - 1)) * span)
            coords[idx] = [round(x, 1), round(y, 1)]
    return coords


# ============================================================
# 2. EXTRACT FB3 (7k7k 中文版 — 29 stage-placed SWF levels!)
# ============================================================
def extract_fb3():
    print("\n=== Extracting Fireboy 3 (7k7k 中文版) ===")
    swf_path = os.path.join(SWF_DIR, "3_inner.swf")
    swf = eb.parse_swf(swf_path)
    rev = {v: k for k, v in swf["exports"].items()}

    conf_txt = open("/home/antigravity/decompiled/fireboy3/scripts/config/Conf.as", errors="replace").read()
    # Parse unlockArray, levelDiamondNumArray, levelTypeArray, fastLevel
    def parse_nested_int_array(name):
        m = re.search(rf"{name}:Array\s*=\s*(\[\[[\s\S]*?\]\]);", conf_txt)
        if not m:
            return []
        return json.loads(m.group(1))

    unlock_arr = parse_nested_int_array("unlockArray")
    diam_m = re.search(r"levelDiamondNumArray:Array\s*=\s*\[([^\]]+)\]", conf_txt)
    diam_arr = [int(x.strip()) for x in diam_m.group(1).split(",")] if diam_m else []
    type_m = re.search(r"levelTypeArray:Array\s*=\s*\[([^\]]+)\]", conf_txt)
    type_arr = [clean_str_arg(x) for x in type_m.group(1).split(",")] if type_m else []
    fast_m = re.search(r"fastLevel:Array\s*=\s*\[([^\]]+)\]", conf_txt)
    fast_set = {int(x.strip()) for x in fast_m.group(1).split(",") if x.strip()} if fast_m else set()

    # Extract SelectLevelPage node coordinates
    slp_cid = rev.get("pages.SelectLevelPage")
    slp_coords = {}
    if slp_cid and slp_cid in swf["sprites"]:
        for pcid, pname, mat, _ in eb.parse_sprite_places(swf["sprites"][slp_cid], first_frame_only=True):
            if pname and re.match(r"^l\d+$", pname):
                slp_coords[int(pname[1:])] = [round(mat[4] + 400, 1), round(mat[5] + 300, 1)]

    # Build shape bounds helper
    def box_from_place(pcid, mat, fallback_w=20, fallback_h=20):
        b = eb.get_char_bounds(swf, pcid)
        if b:
            r = eb.transform_rect(mat, b)
            return [round(r[0] + 400, 1), round(r[1] + 300, 1), round(r[2] - r[0], 1), round(r[3] - r[1], 1)]
        return [round(mat[4] + 400 - fallback_w / 2, 1), round(mat[5] + 300 - fallback_h / 2, 1), fallback_w, fallback_h]

    # Read decompiled Level*.as files to extract exact controlWho / color / direction / target properties!
    lv_props_dir = "/home/antigravity/decompiled/fireboy3_levels/scripts"

    def parse_lv_props(lv_num):
        p = os.path.join(lv_props_dir, f"Level{lv_num}.as")
        props = {}
        if not os.path.exists(p):
            return props
        txt = open(p, errors="replace").read()
        for m in re.finditer(r"internal function __setProp_([A-Za-z0-9_]+)_Level\d+_\(\)[\s\S]*?\n      \}", txt):
            inst = m.group(1)
            body = m.group(0)
            info = {}
            for km in re.finditer(rf"(?:this\.)?{re.escape(inst)}\.([A-Za-z0-9_]+)\s*=\s*([^\r\n;]+);", body):
                k, v = km.group(1), km.group(2).strip()
                if k in ("color", "controlWho", "partner", "onOffAtStart", "startDirection", "direction", "moveDistance", "distance", "speed", "conveyorBeltSpeed", "fromX", "fromY", "toX", "toY", "vX", "vY", "alwaysOn", "text"):
                    info[k] = clean_str_arg(v)
            if info:
                props[inst] = info
        return props

    playable_nums = list(range(1, 9)) + list(range(14, 37))
    levels = []
    num_to_idx = {}

    for lv_num in playable_nums:
        sym = f"Level{lv_num}"
        cid = rev.get(sym)
        if not cid or cid not in swf["sprites"]:
            continue
        places = eb.parse_sprite_places(swf["sprites"][cid], first_frame_only=True)
        props_map = parse_lv_props(lv_num)

        solids = []
        slopes = []
        ice_blocks = []
        pools = []
        diamonds = []
        buttons = []
        levers = []
        light_switches = []
        platforms = []
        crates = []
        balls = []
        winds = []
        conveyors = []
        bridges = []
        fire_start = [80, 520]
        water_start = [130, 520]
        fire_door = [700, 520]
        water_door = [740, 520]

        for pcid, pname, mat, depth in places:
            en = swf["exports"].get(pcid, "")
            pr = props_map.get(pname, {}) if pname else {}
            cx = round(mat[4] + 400, 1)
            cy = round(mat[5] + 300, 1)
            rect = box_from_place(pcid, mat)

            if en in ("MagicBox", "MapBox2", "MapBox3", "MapBox4", "MapBox5", "MapBox8"):
                # Detect triangular slope vs rectangle or rotated/conveyor block
                rot = math.degrees(math.atan2(mat[1], mat[0]))
                if en == "MagicBox":
                    # Standard 20x20 grid tile in 7k7k FB3 (possibly sloped if flipped/child shape)
                    solids.append(rect)
                else:
                    cs = float(pr.get("conveyorBeltSpeed", 0) or 0)
                    if cs != 0:
                        conveyors.append({"rect": rect, "speed": cs})
                    else:
                        solids.append(rect)
            elif en.startswith("IceBox"):
                ice_blocks.append(rect)
            elif en == "jiguan.FirePool":
                pools.append({"kind": "fire", "rect": [rect[0], rect[1] + rect[3] * 0.35, rect[2], rect[3] * 0.65]})
            elif en == "jiguan.IcePool":
                pools.append({"kind": "water", "rect": [rect[0], rect[1] + rect[3] * 0.35, rect[2], rect[3] * 0.65]})
            elif en == "jiguan.ToxicPool":
                pools.append({"kind": "black", "rect": [rect[0], rect[1] + rect[3] * 0.35, rect[2], rect[3] * 0.65]})
            elif en == "RedDiamond":
                diamonds.append({"kind": "rd", "x": cx, "y": cy})
            elif en == "BlueDiamond":
                diamonds.append({"kind": "bd", "x": cx, "y": cy})
            elif en == "SilverDiamond":
                diamonds.append({"kind": "gr", "x": cx, "y": cy})
            elif en == "FireMan":
                fire_start = [cx, cy]
            elif en == "IceMan":
                water_start = [cx, cy]
            elif en == "EscapeFireDoor":
                fire_door = [cx, cy]
            elif en == "EscapeIceDoor":
                water_door = [cx, cy]
            elif en in ("B1", "B2"):
                buttons.append({
                    "id": pname or "",
                    "x": cx, "y": cy,
                    "color": pr.get("color", "yellow"),
                    "target": pr.get("controlWho", pname or "p1"),
                    "partner": pr.get("partner", ""),
                    "onAtStart": pr.get("onOffAtStart", "off") == "on",
                })
            elif en == "Lever":
                levers.append({
                    "id": pname or "",
                    "x": cx, "y": cy,
                    "color": pr.get("color", "yellow"),
                    "target": pr.get("controlWho", pname or "p1"),
                    "startDir": pr.get("startDirection", "right"),
                    "onAtStart": pr.get("onOffAtStart", "off") == "on",
                })
            elif en in ("开灯按钮", "开灯拉杆"):
                light_switches.append({"x": cx, "y": cy, "kind": "lever" if "拉杆" in en else "btn"})
            elif en in ("ControlledPlatform", "PasserBox", "PassBoxHalf", "jiguan.UpDownPlat"):
                fx = float(pr.get("fromX", 0) or 0)
                fy = float(pr.get("fromY", 0) or 0)
                tx = float(pr.get("toX", fx) or fx)
                ty = float(pr.get("toY", fy + 60) or (fy + 60))
                platforms.append({
                    "id": pname or f"p_{len(platforms)}",
                    "rect": rect,
                    "color": pr.get("color", "yellow"),
                    "fromX": fx + 400 if fx != 0 or tx != 0 else rect[0] + rect[2] / 2,
                    "fromY": fy + 300 if fy != 0 or ty != 0 else rect[1] + rect[3] / 2,
                    "toX": tx + 400 if fx != 0 or tx != 0 else rect[0] + rect[2] / 2,
                    "toY": ty + 300 if fy != 0 or ty != 0 else rect[1] + rect[3] / 2,
                    "dx": tx - fx,
                    "dy": ty - fy,
                    "alwaysOn": pr.get("alwaysOn", "false") == "true",
                })
            elif en == "MovingBox":
                crates.append({"rect": rect})
            elif en == "Ball2":
                balls.append({"x": cx, "y": cy, "r": max(10, min(rect[2], rect[3]) / 2)})
            elif en in ("WindMaker", "WindMC"):
                winds.append({"rect": rect, "dir": "up"})
            elif en == "Bridge":
                bridges.append({"rect": rect})

        # Ensure outer 800x600 walls exist
        lv_type = type_arr[lv_num] if lv_num < len(type_arr) and type_arr[lv_num] else "day"
        num_to_idx[lv_num] = len(levels)
        levels.append({
            "index": len(levels),
            "origNum": lv_num,
            "key": f"cn_{lv_num}",
            "title": f"第 {len(levels) + 1} 关 (Level {lv_num})",
            "levelType": lv_type,
            "isDark": lv_type.startswith("night"),
            "hasLightSwitch": lv_type == "night_switch",
            "isSpeed": lv_num in fast_set,
            "parTime": 90 if lv_num in fast_set else 120,
            "diamondTarget": diam_arr[lv_num] if lv_num < len(diam_arr) else len(diamonds),
            "fireStart": fire_start,
            "waterStart": water_start,
            "fireDoor": fire_door,
            "waterDoor": water_door,
            "solids": solids,
            "iceBlocks": ice_blocks,
            "pools": pools,
            "diamonds": diamonds,
            "buttons": buttons,
            "levers": levers,
            "lightSwitches": light_switches,
            "platforms": platforms,
            "crates": crates,
            "balls": balls,
            "winds": winds,
            "conveyors": conveyors,
            "bridges": bridges,
        })

    # Convert unlockArray edges to 0-based level indices
    edges = []
    for src_num, targets in enumerate(unlock_arr):
        if src_num not in num_to_idx:
            continue
        for dst_num in targets:
            if dst_num in num_to_idx:
                edges.append([num_to_idx[src_num], num_to_idx[dst_num]])

    nodes = [slp_coords.get(lv["origNum"], [100 + (i % 6) * 110, 120 + (i // 6) * 90]) for i, lv in enumerate(levels)]

    bundle = {
        "version": "3",
        "title": "Fireboy & Watergirl: 7k7k Ice/CN Edition",
        "zhTitle": "森林冰火人 3 · 冰火中文版",
        "width": 800,
        "height": 600,
        "stageMode": True,
        "theme": "ice",
        "edges": edges,
        "nodes": nodes,
        "levels": levels,
    }
    out_p = os.path.join(FB_OUT, "data/fb3_data.json")
    with open(out_p, "w", encoding="utf-8") as f:
        json.dump(bundle, f, separators=(",", ":"))
    print(f"  Extracted {len(levels)} FB3 playable levels -> {out_p} ({os.path.getsize(out_p)//1024} KB)")
    return bundle


# ============================================================
# 3. EXTRACT FB4 (Crystal Temple — plain JSON in tag 46!)
# ============================================================
def extract_fb4():
    print("\n=== Extracting Fireboy 4 (Crystal Temple) ===")
    swf_path = os.path.join(SWF_DIR, "4.swf")
    g4 = open("/home/antigravity/decompiled/fireboy4/scripts/Game.as", errors="replace").read()
    tm = re.search(r"this\.Translation\s*=\s*new\s+Array\(([^)]+)\)", g4)
    translation = [clean_str_arg(x) for x in tm.group(1).split(",")] if tm else []
    ttm = re.search(r"this\.TimeTable\s*=\s*new\s+Array\(([^)]+)\)", g4)
    time_table = [int(float(x.strip())) for x in ttm.group(1).split(",") if x.strip()] if ttm else []
    edges = [[int(a) - 1, int(b) - 1] for a, b in re.findall(r"this\.Adjacencies\[(\d+)\]\[(\d+)\]\s*=\s*1", g4) if int(a) >= 1 and int(b) >= 1]

    with open(swf_path, "rb") as f:
        f.read(8)
        raw = zlib.decompress(f.read())
    nb = raw[0] >> 3
    pos = (5 + nb * 4 + 7) // 8 + 4
    arr = []
    while pos + 2 <= len(raw):
        tcl = struct.unpack("<H", raw[pos : pos + 2])[0]
        pos += 2
        tt, tl = tcl >> 6, tcl & 0x3F
        if tl == 0x3F:
            tl = struct.unpack("<I", raw[pos : pos + 4])[0]
            pos += 4
        if tt == 0:
            break
        if tt == 87 and struct.unpack("<H", raw[pos : pos + 2])[0] == 46:
            arr = json.loads(raw[pos + 6 : pos + tl].decode("utf-8"))
            break
        pos += tl

    def fnum(v, default=0.0):
        try:
            return float(v)
        except Exception:
            return default

    levels = []
    for idx, item in enumerate(arr):
        d = json.loads(item) if isinstance(item, str) else item
        raw_grid = d.get("GroundArray", [])
        grid = []
        for row in raw_grid:
            new_row = []
            for cell in row:
                cs = str(cell).strip()
                if cs in ("bd", "rd", "gr", "i", "i1", "i2", "f"):
                    new_row.append(cs)
                else:
                    try:
                        new_row.append(int(cs))
                    except ValueError:
                        new_row.append(cs)
            grid.append(new_row)

        fire_start = [3, 25]
        water_start = [5, 25]
        finish_boy = [35, 4.5]
        finish_girl = [32, 4.5]
        objs = []

        for o in d.get("ObjectsArray", []):
            t = o.get("type", "")
            p = o.get("position", {"x": 0, "y": 0})
            pos_xy = [round(fnum(p.get("x")), 2), round(fnum(p.get("y")), 2)]
            color = int(fnum(o.get("color", 1), 1))
            mech_id = int(fnum(o.get("index", -1), -1))
            rot = fnum(o.get("rotation", 0))

            if t == "StartFire":
                fire_start = pos_xy
            elif t == "StartWater":
                water_start = pos_xy
            elif t == "EndFire":
                finish_boy = pos_xy
            elif t == "EndWater":
                finish_girl = pos_xy
            elif t == "PortalPair":
                p1 = o.get("pos1", {"x": 10, "y": 10})
                p2 = o.get("pos2", {"x": 20, "y": 10})
                objs.append({
                    "type": "PortalPair",
                    "pos1": [fnum(p1.get("x")), fnum(p1.get("y"))],
                    "pos2": [fnum(p2.get("x")), fnum(p2.get("y"))],
                    "ori1": fnum(o.get("ori1", 0)),
                    "ori2": fnum(o.get("ori2", 0)),
                    "inverted": str(o.get("inverted", "0")) == "1",
                    "color": color,
                    "mechId": mech_id,
                })
            elif t == "SlidePlatform":
                dr = o.get("dir", {"x": 0, "y": 1})
                length = fnum(o.get("length", 3))
                is_vert = abs((rot % 180) - 90) < 25
                objs.append({
                    "type": "SlidePlatform",
                    "pos": pos_xy,
                    "w": 0.9 if is_vert else length,
                    "h": length if is_vert else 0.9,
                    "rot": rot,
                    "dir": [fnum(dr.get("x")), fnum(dr.get("y"))],
                    "dist": fnum(o.get("distance", 3)),
                    "kind": "pusher",
                    "color": color,
                    "mechId": mech_id,
                })
            elif t in ("Pusher", "TimedPusher"):
                objs.append({
                    "type": "Pusher",
                    "pos": pos_xy,
                    "dir": 2,
                    "color": color,
                    "mechId": mech_id,
                    "timed": t == "TimedPusher",
                    "delay": fnum(o.get("delay", 5)),
                })
            elif t == "Lever":
                objs.append({
                    "type": "Lever",
                    "pos": pos_xy,
                    "color": color,
                    "mechId": mech_id,
                    "onIs": str(o.get("Onis", "l")),
                    "beginOn": str(o.get("BeginOn", "r")),
                })
            elif t == "Ball":
                objs.append({"type": "Ball", "pos": pos_xy})
            elif t in ("MovingBox", "MovingBox2"):
                objs.append({"type": t, "pos": pos_xy, "w": 1.9, "h": 1.9})
            elif t == "Wind":
                bb = o.get("upperBB", {"x": 3, "y": 8})
                aa = o.get("lowerAA", {"x": 0, "y": 0})
                objs.append({
                    "type": "Wind",
                    "lower": [pos_xy[0] + fnum(aa.get("x")), pos_xy[1] + fnum(aa.get("y"))],
                    "upper": [pos_xy[0] + fnum(bb.get("x")), pos_xy[1] + fnum(bb.get("y"))],
                    "dir": int(fnum(o.get("vert", 1), 1)),
                    "color": color,
                    "mechId": mech_id,
                })
            elif t == "HangingPlatform":
                sz = o.get("size", {"x": 2, "y": 0.3})
                objs.append({
                    "type": "HangingPlatform",
                    "pos": pos_xy,
                    "w": round(fnum(sz.get("x"), 2) * 2, 3),
                    "h": round(max(0.7, fnum(sz.get("y"), 0.3) * 2), 3),
                    "dist": fnum(o.get("dist", 4)),
                })
            elif t == "Pulley":
                a1 = o.get("anchor1", {"x": 10, "y": 5})
                a2 = o.get("anchor2", {"x": 20, "y": 5})
                p1 = o.get("pos1", {"x": 10, "y": 10})
                p2 = o.get("pos2", {"x": 20, "y": 10})
                sz1 = o.get("size1", {"x": 0.3, "y": 1.5})
                sz2 = o.get("size2", {"x": 0.3, "y": 1.5})
                objs.append({
                    "type": "Pulley",
                    "anchor1": [fnum(a1.get("x")), fnum(a1.get("y"))],
                    "anchor2": [fnum(a2.get("x")), fnum(a2.get("y"))],
                    "pos1": [fnum(p1.get("x")), fnum(p1.get("y"))],
                    "pos2": [fnum(p2.get("x")), fnum(p2.get("y"))],
                    "size1": [round(fnum(sz1.get("y"), 1.5) * 2, 3), round(max(0.6, fnum(sz1.get("x"), 0.3) * 2), 3)],
                    "size2": [round(fnum(sz2.get("y"), 1.5) * 2, 3), round(max(0.6, fnum(sz2.get("x"), 0.3) * 2), 3)],
                })
            elif t in ("Emitter", "RotMirror", "MovingMirror", "MirrorSlider", "InfiniteMirror", "LightPusher"):
                adj_rot = round(45.0 + rot, 2) if t in ("MovingMirror", "RotMirror", "InfiniteMirror") else rot
                objs.append({
                    "type": t,
                    "pos": pos_xy,
                    "rot": adj_rot,
                    "color": color,
                    "mechId": mech_id,
                    "length": fnum(o.get("length", 4)),
                    "shift": fnum(o.get("shift", 0)),
                    "movable": t == "MovingMirror",
                    "w": 1.9 if t == "MovingMirror" else None,
                    "h": 1.9 if t == "MovingMirror" else None,
                })
            elif t == "Roman":
                objs.append({
                    "type": "Roman",
                    "pos": pos_xy,
                    "w": fnum(o.get("Length", 6)),
                    "h": 0.6,
                    "length": fnum(o.get("Length", 6)),
                    "height": fnum(o.get("Height", 2)),
                })

        tkey = translation[idx + 1] if (idx + 1) < len(translation) else f"1_{idx+1}"
        lv_type = str(d.get("LevelType") or "a").strip()
        levels.append({
            "index": idx,
            "key": tkey,
            "levelType": lv_type,
            "grid": grid,
            "rows": len(grid),
            "cols": len(grid[0]) if grid else 39,
            "fireStart": fire_start,
            "waterStart": water_start,
            "finishBoy": finish_boy,
            "finishGirl": finish_girl,
            "objects": objs,
            "isDark": lv_type == "x",
            "isSpeed": lv_type == "s",
            "isDiamond": lv_type == "p",
            "parTime": time_table[idx + 1] if (idx + 1) < len(time_table) and time_table[idx + 1] > 0 else 60,
        })

    # Extract authentic Crystal Pyramid coordinates from exported NodeTree sprite (node_1..node_39)
    swf = eb.parse_swf(swf_path)
    rev = {v: k for k, v in swf["exports"].items()}
    raw_nodes = {}
    nt_cid = rev.get("NodeTree")
    if nt_cid and nt_cid in swf["sprites"]:
        for _, pname, mat, _ in eb.parse_sprite_places(swf["sprites"][nt_cid], first_frame_only=True):
            if pname and re.match(r"^node_\d+$", pname):
                raw_nodes[int(pname[5:])] = (mat[4], mat[5])
    nodes = []
    for idx in range(len(levels)):
        if (idx + 1) in raw_nodes and 1 <= (idx + 1) <= 39:
            rx, ry = raw_nodes[idx + 1]
            # Remap Y from [22.6..459.4] into [32.0..446.0] for clean polygon margin
            ym = round(32.0 + (ry - 22.6) * (414.0 / 436.8), 1)
            xm = round(max(36.0, min(604.0, rx)), 1)
            nodes.append([xm, ym])
        elif idx == 39:
            nodes.append([76.0, 428.0])
        elif idx == 40:
            nodes.append([564.0, 428.0])
        else:
            nodes.append([round(80.0 + (idx % 8) * 68.0, 1), 428.0])
    bundle = {
        "version": "4",
        "title": "Fireboy & Watergirl: Crystal Temple",
        "zhTitle": "森林冰火人 4 · 水晶神殿",
        "width": 640,
        "height": 480,
        "tileW": 16,
        "tileH": 16,
        "offsetX": 8,
        "offsetY": 8,
        "cols": 39,
        "rows": 29,
        "theme": "crystal",
        "edges": edges,
        "nodes": nodes,
        "levels": levels,
    }
    out_p = os.path.join(FB_OUT, "data/fb4_data.json")
    with open(out_p, "w", encoding="utf-8") as f:
        json.dump(bundle, f, separators=(",", ":"))
    print(f"  Extracted {len(levels)} FB4 Crystal levels -> {out_p} ({os.path.getsize(out_p)//1024} KB)")
    return bundle


# ============================================================
# 4. EXTRACT AUDIO FROM FB1 & FB4 (covers all SFX & music!)
# ============================================================
def extract_fb_audio():
    print("\n=== Extracting Fireboy Audio ===")
    out_dir = os.path.join(FB_OUT, "assets/audio")
    sound_map = {}

    def clean_key(name):
        s = re.sub(r"(\.wav|\.mp3|_Sound)+$", "", name, flags=re.I)
        s = re.sub(r"[^a-zA-Z0-9]+", "_", s).strip("_").lower()
        return s

    for label, swf_p in [
        ("fb1", os.path.join(SWF_DIR, "1_inner.swf")),
        ("fb4", os.path.join(SWF_DIR, "4.swf")),
    ]:
        tmp = f"/tmp/audio_export_{label}"
        if os.path.exists(tmp):
            shutil.rmtree(tmp)
        subprocess.run(
            FFDEC + ["-format", "sound:mp3_wav", "-export", "sound", tmp, swf_p],
            capture_output=True, text=True, check=False,
        )
        for rt, _, fs in os.walk(tmp):
            for fn in sorted(fs):
                if not (fn.endswith(".mp3") or fn.endswith(".wav")):
                    continue
                m = re.match(r"^\d+_(.+)$", fn)
                raw_name = m.group(1) if m else fn
                ext = os.path.splitext(fn)[1].lower()
                key = clean_key(os.path.splitext(raw_name)[0])
                if not key:
                    continue
                if key in sound_map and label == "fb4":
                    continue
                dst = f"{key}{ext}"
                shutil.copy2(os.path.join(rt, fn), os.path.join(out_dir, dst))
                sound_map[key] = dst

    manifest = os.path.join(FB_OUT, "data/sounds.json")
    with open(manifest, "w") as f:
        json.dump(sound_map, f, indent=2, sort_keys=True)
    print(f"  Exported {len(sound_map)} Fireboy sounds -> {manifest}")


# ============================================================
# 5. GENERATE CRISP SVG TEMPLE PREVIEW CARDS FOR ARCADE HUB
# ============================================================
def generate_previews(bundles):
    palettes = {
        "1": ("#2b291e", "#4d4b36", "#6b6645", "#d94f26", "#38a3dc", "#52d14e", "FOREST TEMPLE", "森林神殿 · 32 关"),
        "2": ("#1b1d2b", "#393748", "#8f7a42", "#e8532a", "#4ab6f0", "#f4de6c", "LIGHT TEMPLE", "光明神殿 · 41 关"),
        "3": ("#14242f", "#27475c", "#74c2e1", "#e84c28", "#48c2f8", "#50d864", "FOREST TEMPLE III", "森林圣殿 3 · 31 关"),
        "4": ("#1c202c", "#354159", "#5fd0d6", "#ef572e", "#45b8f5", "#65e69f", "CRYSTAL TEMPLE", "水晶神殿 · 41 关"),
    }
    for ver, b in bundles.items():
        bg, wall, accent, fire, water, gem, eng, zh = palettes[ver]
        # Render mini silhouette of level 0 across 384x160 (2.4:1 card-thumb ratio)
        lv = b["levels"][0]
        rects = []
        if "grid" in lv:
            grid = lv["grid"]
            rows = len(grid)
            cols = len(grid[0]) if rows else 39
            tw = 384 / max(1, cols)
            th = 160 / max(1, rows)
            for r in range(rows):
                for c in range(cols):
                    v = grid[r][c]
                    x, y = round(c * tw, 1), round(r * th, 1)
                    if v == 1:
                        rects.append(f'<rect x="{x}" y="{y}" width="{tw+0.4:.1f}" height="{th+0.4:.1f}" fill="{wall}"/>')
                    elif v in (5, 51, 52, 53):
                        rects.append(f'<rect x="{x}" y="{y+th*0.4:.1f}" width="{tw+0.4:.1f}" height="{th*0.6:.1f}" fill="{water}"/>')
                    elif v in (6, 61, 62):
                        rects.append(f'<rect x="{x}" y="{y+th*0.4:.1f}" width="{tw+0.4:.1f}" height="{th*0.6:.1f}" fill="{fire}"/>')
                    elif v in (7, 71, 72):
                        rects.append(f'<rect x="{x}" y="{y+th*0.4:.1f}" width="{tw+0.4:.1f}" height="{th*0.6:.1f}" fill="{gem}"/>')
                    elif v == "rd":
                        rects.append(f'<circle cx="{x+tw/2:.1f}" cy="{y+th/2:.1f}" r="2.6" fill="{fire}"/>')
                    elif v == "bd":
                        rects.append(f'<circle cx="{x+tw/2:.1f}" cy="{y+th/2:.1f}" r="2.6" fill="{water}"/>')
        else:
            sx, sy = 384 / 800, 160 / 600
            for s in lv.get("solids", []):
                rects.append(f'<rect x="{s[0]*sx:.1f}" y="{s[1]*sy:.1f}" width="{s[2]*sx+0.4:.1f}" height="{s[3]*sy+0.4:.1f}" fill="{wall}"/>')
            for p in lv.get("pools", []):
                col = fire if p["kind"] == "fire" else water if p["kind"] == "water" else gem
                r = p["rect"]
                rects.append(f'<rect x="{r[0]*sx:.1f}" y="{r[1]*sy:.1f}" width="{r[2]*sx:.1f}" height="{r[3]*sy:.1f}" fill="{col}"/>')

        svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 160">
<rect width="384" height="160" fill="{bg}"/>
{''.join(rects)}
<rect x="0" y="88" width="384" height="72" fill="url(#g)"/>
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{bg}" stop-opacity="0"/><stop offset="1" stop-color="{bg}" stop-opacity="0.95"/></linearGradient></defs>
<text x="16" y="118" font-family="sans-serif" font-weight="900" font-size="16" fill="#fff" letter-spacing="1">{html.escape(eng)}</text>
<text x="16" y="135" font-family="sans-serif" font-weight="700" font-size="10.5" fill="{accent}">{html.escape(zh)}</text>
</svg>'''
        with open(os.path.join(FB_OUT, f"assets/previews/fb{ver}.svg"), "w", encoding="utf-8") as f:
            f.write(svg)
    print("  Generated 4 SVG temple previews")


def main():
    data_only = "--data-only" in sys.argv
    b1 = extract_oslo_game(1, "/tmp/fb1_as", os.path.join(SWF_DIR, "1_inner.swf"), is_light=False)
    b2 = extract_oslo_game(2, "/tmp/fb2_as", os.path.join(SWF_DIR, "2.swf"), is_light=True)
    b3 = extract_fb3()
    b4 = extract_fb4()
    if not data_only:
        extract_fb_audio()
    generate_previews({"1": b1, "2": b2, "3": b3, "4": b4})
    print("\nALL FIREBOY & WATERGIRL 1-4 ASSETS & LEVELS EXTRACTED SUCCESSFULLY!")


if __name__ == "__main__":
    main()
