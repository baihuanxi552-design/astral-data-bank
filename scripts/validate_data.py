#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
星穹智库 // 生产数据完整性与 JSON 合法性校验脚本
用于 GitHub Actions 自动同步后及上线前阻断坏数据覆盖。
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"

# 各板块及核心词典安全底线条目数（防止上游 API 临时抽风覆盖为空或半截数据）
MIN_COUNTS = {
    "characters.json": ("角色", 80),
    "lightcones.json": ("光锥", 120),
    "relics.json": ("遗器", 50),
    "curios.json": ("奇物", 200),
    "books.json": ("书籍", 500),
    "items.json": ("道具", 500),
    "enemies.json": ("敌对物种", 180),
    "blessings.json": ("祝福方程", 500),
    "events.json": ("模拟事件", 80),
    "achievements.json": ("成就", 500),
}


def load_json_checked(path: Path) -> object:
    if not path.is_file():
        raise ValueError(f"缺少必要数据文件: {path.relative_to(ROOT_DIR)}")
    raw = path.read_text(encoding="utf-8")
    return json.loads(raw)


def main() -> int:
    parser = argparse.ArgumentParser(description="校验星穹智库全部 JSON 合法性与数量底线")
    parser.add_argument("--summary", action="store_true", help="仅输出单行紧凑统计摘要")
    args = parser.parse_args()

    errors: list[str] = []
    counts: list[tuple[str, int]] = []

    for filename, (label, min_count) in MIN_COUNTS.items():
        path = DATA_DIR / filename
        try:
            obj = load_json_checked(path)
            items = obj.get("items") if isinstance(obj, dict) else None
            if not isinstance(items, list):
                errors.append(f"{filename} 缺少 items 数组")
                continue
            n = len(items)
            counts.append((label, n))
            if n < min_count:
                errors.append(f"{filename} ({label}) 仅 {n} 条，低于安全底线 {min_count}")
        except Exception as exc:
            errors.append(f"{filename} 解析失败: {exc}")

    # 校验世界观词典
    try:
        g_obj = load_json_checked(DATA_DIR / "glossary.json")
        g_terms = g_obj.get("terms") if isinstance(g_obj, dict) else g_obj
        g_count = len(g_terms) if isinstance(g_terms, list) else 0
        if g_count < 40:
            errors.append(f"glossary.json 词条仅 {g_count} 条，低于底线 40")
    except Exception as exc:
        errors.append(f"glossary.json 解析失败: {exc}")

    # 校验 meta.json 与全部子分片 JSON（详情分片 + 全文检索分片）
    try:
        meta = load_json_checked(DATA_DIR / "meta.json")
        if not isinstance(meta, dict) or not isinstance(meta.get("counts"), dict) or len(meta["counts"]) < 10:
            errors.append("meta.json 缺少完整的 counts 板块统计元数据")
    except Exception as exc:
        errors.append(f"meta.json 解析失败: {exc}")

    sub_checked = 0
    for subdir in ("details", "search"):
        base = DATA_DIR / subdir
        if not base.is_dir():
            errors.append(f"缺少分片目录: data/{subdir}")
            continue
        for json_file in base.rglob("*.json"):
            try:
                load_json_checked(json_file)
                sub_checked += 1
            except Exception as exc:
                errors.append(f"{json_file.relative_to(ROOT_DIR)} 解析失败: {exc}")

    if errors:
        for err in errors:
            print(f"[ERROR] {err}", file=sys.stderr)
        return 1

    summary_text = "/".join(f"{label}{n}" for label, n in counts)
    if args.summary:
        print(summary_text)
    else:
        print(f"[OK] 数据校验通过：{summary_text}；分片校验 {sub_checked} 个")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
