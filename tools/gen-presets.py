#!/usr/bin/env python3
"""Генерирует vst3/plugin/source/presets.h из src/audio/presets.ts.

Так C++-плагин и веб-версия используют одни и те же пресеты артистов и жанров.
Запуск:  python3 tools/gen-presets.py
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TS = ROOT / "src" / "audio" / "presets.ts"
OUT = ROOT / "vst3" / "plugin" / "source" / "presets.h"

SCALE_INDEX = {
    "chromatic": 0, "major": 1, "minor": 2, "pentMinor": 3,
    "pentMajor": 4, "harmMinor": 5, "phrygian": 6, "dorian": 7, "custom": 0,
}

# порядок полей в TuneForge::Params (см. params.h)
FIELDS = [
    ("key", "int"), ("scale", "int"), ("retune", "float"), ("amount", "float"),
    ("flex", "float"), ("transpose", "int"), ("h1iv", "int"), ("h1lvl", "float"),
    ("h2iv", "int"), ("h2lvl", "float"), ("width", "float"), ("drive", "float"),
    ("comp", "float"), ("delayMix", "float"), ("revMix", "float"),
    ("revDecay", "float"), ("outDb", "float"),
]


def parse_pairs(block: str) -> dict:
    out = {}
    for m in re.finditer(r"([A-Za-z][A-Za-z0-9]*)\s*:\s*(-?[\d.]+|\"[^\"]*\")", block):
        k, v = m.group(1), m.group(2)
        out[k] = v[1:-1] if v.startswith('"') else float(v)
    return out


def fmt(v, typ: str) -> str:
    if typ == "int":
        return str(int(round(v)))
    if float(v).is_integer():
        return f"{int(v)}.f"
    return f"{float(v):.6g}f"


def main() -> int:
    text = TS.read_text(encoding="utf-8")

    base_m = re.search(r"export const BASE: PresetParams = \{(.*?)\n\};", text, re.S)
    if not base_m:
        print("BASE не найден", file=sys.stderr)
        return 1
    base = parse_pairs(base_m.group(1))

    body_m = re.search(r"export const PRESETS: Preset\[\] = \[(.*)\n\];", text, re.S)
    if not body_m:
        print("PRESETS не найден", file=sys.stderr)
        return 1
    body = body_m.group(1)

    entry_re = re.compile(
        r'\{\s*id:\s*"(?P<id>[^"]+)",\s*group:\s*"(?P<group>\w+)",\s*owner:\s*"(?P<owner>[^"]+)",'
        r'\s*name:\s*"(?P<name>[^"]+)",\s*desc:\s*"(?P<desc>[^"]*)",'
        r"\s*tags:\s*\[[^\]]*\],\s*params:\s*P\(\{(?P<params>.*?)\}\),\s*\}",
        re.S,
    )

    presets = []
    for m in entry_re.finditer(body):
        merged = dict(base)
        merged.update(parse_pairs(m.group("params")))
        presets.append((m.group("id"), m.group("name"), merged))

    if not presets:
        print("пресеты не найдены", file=sys.stderr)
        return 1

    lines = [
        "// СГЕНЕРИРОВАНО скриптом tools/gen-presets.py из src/audio/presets.ts",
        "// Правьте исходник в src/audio/presets.ts, затем перезапустите скрипт.",
        "#pragma once",
        "",
        "// включается внутрь namespace TuneForge (см. params.h)",
        "static const PresetDef kPresets[] = {",
    ]

    for pid, name, p in presets:
        scale = SCALE_INDEX.get(str(p.get("scale", "minor")), 2)
        vals = {
            "key": 9,                 # тональность пресет не меняет
            "scale": scale,
            "retune": p.get("retune", 20),
            "amount": p.get("amount", 100),
            "flex": p.get("flex", 0),
            "transpose": p.get("transpose", 0),
            "h1iv": p.get("h1Int", 12),
            "h1lvl": p.get("h1Lvl", 0),
            "h2iv": p.get("h2Int", 7),
            "h2lvl": p.get("h2Lvl", 0),
            "width": p.get("width", 65),
            "drive": p.get("drive", 0),
            "comp": p.get("comp", 45),
            "delayMix": p.get("delayMix", 0),
            "revMix": p.get("revMix", 10),
            "revDecay": p.get("revDecay", 1.8),
            "outDb": p.get("out", 0),
        }
        order = ", ".join(fmt(vals[f], t) for f, t in FIELDS)
        safe = name.replace("\\", "\\\\").replace('"', '\\"')
        lines.append('    { "%s", { %s } },   // %s' % (safe, order, pid))

    lines += [
        "};",
        "",
        "static const int kNumPresets = (int)(sizeof(kPresets) / sizeof(kPresets[0]));",
        "",
    ]

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("\n".join(lines), encoding="utf-8")
    print(f"OK: {len(presets)} пресетов → {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
