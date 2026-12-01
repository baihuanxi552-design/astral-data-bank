#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
星穹智库 // 官方实时数据同步与清洗管道
数据源：
1. 米游社·星穹铁道观测枢官方实时 API（角色、光锥、遗器、模拟宇宙奇物、阅读物、消耗品、任务道具）
2. sr.yatta.moe 静态资产（9 大命途与 7 大属性官方原版透明图标）
"""

from __future__ import annotations

import argparse
import concurrent.futures
from datetime import datetime, timezone, timedelta
import html as html_lib
import json
import os
from pathlib import Path
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

MAX_WORKERS = 10
REQUEST_DELAY = 0.02

# 确保 Windows 控制台 UTF-8 输出不乱码
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
DETAILS_DIR = DATA_DIR / "details"
CACHE_DIR = ROOT_DIR / ".cache" / "raw_wiki"
ICON_DIR = ROOT_DIR / "assets" / "icons"

MHY_BASE = "https://api-static.mihoyo.com/common/blackboard/sr_wiki/v1"
MHY_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Referer": "https://bbs.mihoyo.com/",
}
YATTA_HEADERS = {
    "User-Agent": MHY_HEADERS["User-Agent"],
}

# 中文数字序号映射
CN_NUMS = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"]

# 命途中文/英文到标准 key 的映射
PATH_CN_TO_KEY = {
    "毁灭": "destruction",
    "巡猎": "hunt",
    "智识": "erudition",
    "同谐": "harmony",
    "虚无": "nihility",
    "存护": "preservation",
    "丰饶": "abundance",
    "记忆": "remembrance",
    "欢愉": "elation",
}
PATH_EN_TO_KEY = {
    "warrior": "destruction",
    "destruction": "destruction",
    "rogue": "hunt",
    "hunt": "hunt",
    "mage": "erudition",
    "erudition": "erudition",
    "shaman": "harmony",
    "harmony": "harmony",
    "warlock": "nihility",
    "nihility": "nihility",
    "knight": "preservation",
    "preservation": "preservation",
    "priest": "abundance",
    "abundance": "abundance",
    "memory": "remembrance",
    "remembrance": "remembrance",
    "elation": "elation",
}
PATH_KEY_TO_CN = {v: k for k, v in PATH_CN_TO_KEY.items()}

# 属性中文/英文到标准 key 的映射
ELEM_CN_TO_KEY = {
    "物理": "physical",
    "火": "fire",
    "冰": "ice",
    "雷": "lightning",
    "风": "wind",
    "量子": "quantum",
    "虚数": "imaginary",
}
ELEM_EN_TO_KEY = {
    "physical": "physical",
    "fire": "fire",
    "ice": "ice",
    "lightning": "lightning",
    "thunder": "lightning",
    "wind": "wind",
    "quantum": "quantum",
    "imaginary": "imaginary",
}
ELEM_KEY_TO_CN = {v: k for k, v in ELEM_CN_TO_KEY.items()}

STAR_CN_TO_INT = {"五星": 5, "四星": 4, "三星": 3, "二星": 2, "一星": 1, "5星": 5, "4星": 4, "3星": 3, "2星": 2, "1星": 1}

# 官方原版透明 PNG 图标清单（来自 sr.yatta.moe）
OFFICIAL_ICONS = {
    "path_destruction.png": "https://sr.yatta.moe/hsr/assets/UI/profession/IconProfessionWarriorSmall.png",
    "path_hunt.png": "https://sr.yatta.moe/hsr/assets/UI/profession/IconProfessionRogueSmall.png",
    "path_erudition.png": "https://sr.yatta.moe/hsr/assets/UI/profession/IconProfessionMageSmall.png",
    "path_harmony.png": "https://sr.yatta.moe/hsr/assets/UI/profession/IconProfessionShamanSmall.png",
    "path_nihility.png": "https://sr.yatta.moe/hsr/assets/UI/profession/IconProfessionWarlockSmall.png",
    "path_preservation.png": "https://sr.yatta.moe/hsr/assets/UI/profession/IconProfessionKnightSmall.png",
    "path_abundance.png": "https://sr.yatta.moe/hsr/assets/UI/profession/IconProfessionPriestSmall.png",
    "path_remembrance.png": "https://sr.yatta.moe/hsr/assets/UI/profession/IconProfessionMemorySmall.png",
    "path_elation.png": "https://sr.yatta.moe/hsr/assets/UI/profession/IconProfessionElationSmall.png",
    "el_physical.png": "https://sr.yatta.moe/hsr/assets/UI/attribute/IconAttributePhysical.png",
    "el_fire.png": "https://sr.yatta.moe/hsr/assets/UI/attribute/IconAttributeFire.png",
    "el_ice.png": "https://sr.yatta.moe/hsr/assets/UI/attribute/IconAttributeIce.png",
    "el_lightning.png": "https://sr.yatta.moe/hsr/assets/UI/attribute/IconAttributeThunder.png",
    "el_wind.png": "https://sr.yatta.moe/hsr/assets/UI/attribute/IconAttributeWind.png",
    "el_quantum.png": "https://sr.yatta.moe/hsr/assets/UI/attribute/IconAttributeQuantum.png",
    "el_imaginary.png": "https://sr.yatta.moe/hsr/assets/UI/attribute/IconAttributeImaginary.png",
}

_rate_lock = threading.Lock()
_last_net_ts = 0.0


def throttled_request(url: str, headers: dict[str, str], timeout: int = 20, retries: int = 3) -> bytes:
    """带线程级轻量节流与退避重试的 HTTP GET 请求。"""
    global _last_net_ts
    last_err: Exception | None = None
    for attempt in range(retries):
        with _rate_lock:
            now = time.monotonic()
            wait = REQUEST_DELAY - (now - _last_net_ts)
            if wait > 0:
                time.sleep(wait)
            _last_net_ts = time.monotonic()
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as exc:
            last_err = exc
            time.sleep(0.4 * (attempt + 1))
    raise RuntimeError(f"请求失败 ({url}): {last_err}")


def fetch_json_cached(url: str, cache_file: Path, refresh: bool = False) -> dict:
    """读取本地断点缓存或拉取远端 JSON。"""
    if not refresh and cache_file.exists() and cache_file.stat().st_size > 2:
        try:
            return json.loads(cache_file.read_text(encoding="utf-8"))
        except Exception:
            pass

    raw = throttled_request(url, MHY_HEADERS)
    data = json.loads(raw.decode("utf-8"))
    if data.get("retcode") != 0:
        raise RuntimeError(f"接口返回错误 retcode={data.get('retcode')} msg={data.get('message')}")
    cache_file.parent.mkdir(parents=True, exist_ok=True)
    cache_file.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return data


def download_official_icons(refresh: bool = False) -> int:
    """自动下载 9 大命途与 7 大属性官方透明 PNG 图标至 assets/icons/。"""
    ICON_DIR.mkdir(parents=True, exist_ok=True)
    downloaded = 0
    for filename, url in OFFICIAL_ICONS.items():
        target = ICON_DIR / filename
        if not refresh and target.exists() and target.stat().st_size > 500:
            continue
        content = throttled_request(url, YATTA_HEADERS, timeout=15)
        target.write_bytes(content)
        downloaded += 1
    return downloaded


def clean_html(raw_html: str) -> str:
    """将观测枢富文本 HTML 清洗为段落分明的纯文本。"""
    if not raw_html:
        return ""
    text = str(raw_html)
    text = re.sub(r"<(script|style)[^>]*>.*?</\1>", "", text, flags=re.I | re.S)
    text = re.sub(r"<br\s*/?>", "\n", text, flags=re.I)
    text = re.sub(r"</(?:p|div|li|tr|h[1-6]|blockquote)>", "\n\n", text, flags=re.I)
    text = re.sub(r"<td[^>]*>", " ", text, flags=re.I)
    text = re.sub(r"<[^>]+>", "", text)
    text = html_lib.unescape(text)
    text = text.replace("\\r\\n", "\n").replace("\\n", "\n")
    text = text.replace("\u00a0", " ").replace("\r\n", "\n").replace("\r", "\n")
    lines = [line.strip() for line in text.split("\n")]
    cleaned = "\n".join(lines)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned).strip()
    return cleaned


def clean_inline(raw_html: str) -> str:
    """单行清洗：去除 HTML 标签与多余空白。"""
    return re.sub(r"\s+", " ", clean_html(raw_html)).strip()


def parse_filter_tags(row: dict, channel_id: int) -> list[str]:
    """从列表行 ext.c_{channel_id}.filter.text 安全解析过滤标签列表。"""
    ext_str = row.get("ext") or ""
    if not ext_str:
        return []
    try:
        ext_obj = json.loads(ext_str) if isinstance(ext_str, str) else ext_str
        block = ext_obj.get(f"c_{channel_id}") or {}
        ft = (block.get("filter") or {}).get("text") or "[]"
        tags = json.loads(ft) if isinstance(ft, str) else ft
        return tags if isinstance(tags, list) else []
    except Exception:
        return []


def parse_ext_block(row: dict, channel_id: int) -> dict:
    """提取 ext.c_{channel_id} 结构化字典。"""
    ext_str = row.get("ext") or ""
    if not ext_str:
        return {}
    try:
        ext_obj = json.loads(ext_str) if isinstance(ext_str, str) else ext_str
        block = ext_obj.get(f"c_{channel_id}")
        return block if isinstance(block, dict) else {}
    except Exception:
        return {}


def parse_rarity(tags: list[str], default: int = 4) -> int:
    """从标签提取星级整数（1~5）。"""
    for tag in tags:
        if "/" in tag:
            k, v = tag.split("/", 1)
            if k in ("星级", "稀有度"):
                if v in STAR_CN_TO_INT:
                    return STAR_CN_TO_INT[v]
                m = re.search(r"(\d)", v)
                if m:
                    return int(m.group(1))
    return default


def parse_path_from_tags(tags: list[str]) -> tuple[str, str]:
    """从标签提取命途 (key, 中文名)。"""
    for tag in tags:
        if tag.startswith("命途/"):
            label = tag.split("/", 1)[1].strip()
            key = PATH_CN_TO_KEY.get(label, label.lower())
            return key, label
    return "", ""


def parse_element_from_tags(tags: list[str]) -> tuple[str, str]:
    """从标签提取属性 (key, 中文名)。"""
    for tag in tags:
        if tag.startswith("属性/"):
            label = tag.split("/", 1)[1].strip()
            key = ELEM_CN_TO_KEY.get(label, label.lower())
            return key, label
    return "", ""


def fetch_details_batch(content_ids: list[int], refresh: bool = False, label: str = "条目") -> dict[int, dict]:
    """多线程并发拉取详情接口并缓存。"""
    results: dict[int, dict] = {}
    total = len(content_ids)
    done = 0

    def _one(cid: int) -> tuple[int, dict]:
        url = f"{MHY_BASE}/content/info?app_sn=sr_wiki&content_id={cid}"
        cache_file = CACHE_DIR / f"info_{cid}.json"
        payload = fetch_json_cached(url, cache_file, refresh=refresh)
        return cid, (payload.get("data") or {}).get("content") or {}

    with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_WORKERS) as pool:
        futures = [pool.submit(_one, cid) for cid in content_ids]
        for fut in concurrent.futures.as_completed(futures):
            cid, content = fut.result()
            results[cid] = content
            done += 1
            if done % 80 == 0 or done == total:
                print(f"  [{label}] 已同步 {done}/{total}", flush=True)
    return results


ROMAN_NUMS = ["I", "II", "III", "IV", "V", "VI"]
SMALL_TRACE_TAGS = {"属性加成", "属性强化", "攻击强化", "生命强化", "防御强化", "角色晋阶"}


def parse_character(
    row: dict,
    detail: dict,
    lc_index: dict[int, dict] | None = None,
    relic_index: dict[int, dict] | None = None,
    item_name_index: dict[str, dict] | None = None,
) -> dict:
    """深度清洗单个角色档案（含四语 CV、80 级面板、材料关联、技能行迹实机动画、6 层星魂、多图/视频画廊及光锥/遗器关联）。"""
    cid = int(row["content_id"])
    tags = parse_filter_tags(row, 18)
    ext_block = parse_ext_block(row, 18)
    pic_list = ((ext_block.get("picture") or {}).get("list")) or []
    mhy_card_img = pic_list[0] if pic_list else (row.get("icon") or "")

    path_key, path_label = parse_path_from_tags(tags)
    elem_key, elem_label = parse_element_from_tags(tags)
    rarity = parse_rarity(tags, default=5)

    rpg = detail.get("rpg_new_tmp_content") or {}
    user_info = ((rpg.get("base") or {}).get("userInfo")) or {}
    avatar_id = str(user_info.get("avatarId") or "").strip()
    figure_img = user_info.get("figurePath") or ""
    avatar_icon = user_info.get("icon") or detail.get("icon") or row.get("icon") or ""
    top_icon = row.get("icon") or detail.get("icon") or ""

    if not path_key and user_info.get("baseType"):
        path_key = PATH_EN_TO_KEY.get(str(user_info["baseType"]).lower(), str(user_info["baseType"]).lower())
        path_label = PATH_KEY_TO_CN.get(path_key, path_key)
    if not elem_key and user_info.get("elementId"):
        elem_key = ELEM_EN_TO_KEY.get(str(user_info["elementId"]).lower(), str(user_info["elementId"]).lower())
        elem_label = ELEM_KEY_TO_CN.get(elem_key, elem_key)
    if user_info.get("rarity"):
        rarity = int(user_info["rarity"])

    # 优先使用游戏原生纯净无贴纸竖版半身立绘（Yatta medium/{avatarId}.png），卫星角色则用全身立绘
    if avatar_id and avatar_id != "0":
        card_img = f"https://sr.yatta.moe/hsr/assets/UI/avatar/medium/{avatar_id}.png"
        fallback_card_img = figure_img or mhy_card_img or top_icon
        is_pure_portrait = True
    else:
        card_img = figure_img or top_icon or mhy_card_img
        fallback_card_img = mhy_card_img or top_icon
        is_pure_portrait = bool(figure_img)

    if not figure_img:
        figure_img = mhy_card_img or top_icon

    faction = ""
    world = ""
    titan_authority = ""
    release_date = ""
    role_tag = ""
    info_list: list[dict[str, str]] = []
    seen_info_keys: set[str] = set()

    stats80: dict[str, str | int] = {}
    materials: list[dict[str, str]] = []
    skills: list[dict] = []
    traces: list[dict] = []
    eidolons: list[dict] = []
    is_enhanced = False

    summary = ""
    stories: list[dict[str, str]] = []
    cv_map: dict[str, str] = {}
    voices: list[dict[str, str]] = []
    gallery: list[dict[str, str]] = []
    videos: list[dict[str, str]] = []
    rel_lightcones: list[dict] = []
    rel_relics: list[dict] = []

    if figure_img:
        gallery.append({"name": "全身立绘", "url": figure_img})

    for mod in rpg.get("modules") or []:
        m_id = str(mod.get("id") or "")
        mname = mod.get("name") or ""
        is_hidden = bool(mod.get("switch"))
        comps = mod.get("components") or []
        if not comps:
            continue
        raw_data = comps[0].get("data")
        try:
            comp_data = json.loads(raw_data) if isinstance(raw_data, str) else (raw_data or {})
        except Exception:
            comp_data = {}

        # [11] 角色信息（始终解析，即使部分卫星标记了 switch=False）
        if m_id == "11" or mname == "角色信息":
            for entry in comp_data.get("list") or []:
                for k_col, v_col in (("leftKey", "leftValue"), ("rightKey", "rightValue")):
                    k_txt = clean_inline(entry.get(k_col) or "")
                    v_txt = clean_inline(entry.get(v_col) or "")
                    if not k_txt or not v_txt or v_txt in ("无", "-", "暂无"):
                        continue
                    norm_key = "实装日期" if k_txt in ("上线时间", "实装") else k_txt
                    if norm_key not in seen_info_keys:
                        seen_info_keys.add(norm_key)
                        info_list.append({"label": norm_key, "value": v_txt})
                    if norm_key == "阵营" and not faction:
                        faction = v_txt
                    elif norm_key == "城邦" and not world:
                        world = v_txt
                    elif norm_key == "神权" and not titan_authority:
                        titan_authority = v_txt
                    elif norm_key == "实装日期" and not release_date:
                        release_date = v_txt
                    elif norm_key == "定位" and not role_tag:
                        role_tag = v_txt

        # [12] 角色晋阶：80 级面板数值 + 养成材料
        elif (m_id == "12" or mname == "角色晋阶") and not is_hidden:
            seen_mats: set[str] = set()
            for row_lvl in comp_data.get("list") or []:
                tname = row_lvl.get("tabName") or ""
                if "80级" in tname:
                    for attr in row_lvl.get("attr") or []:
                        ak = (attr.get("key") or "").strip()
                        av = clean_inline(" / ".join(str(x) for x in (attr.get("value") or [])))
                        if not ak or not av:
                            continue
                        if ak == "生命值":
                            stats80["hp"] = int(re.sub(r"\D", "", av)) if re.search(r"\d", av) else av
                        elif ak == "攻击力":
                            stats80["atk"] = int(re.sub(r"\D", "", av)) if re.search(r"\d", av) else av
                        elif ak == "防御力":
                            stats80["def"] = int(re.sub(r"\D", "", av)) if re.search(r"\d", av) else av
                        elif ak == "速度":
                            stats80["spd"] = int(re.sub(r"\D", "", av)) if re.search(r"\d", av) else av
                        elif "行迹" in ak:
                            stats80["traceBonus"] = av
                        elif "终结技" in ak or "能量" in ak:
                            stats80["energy"] = av
                if "所需材料" in tname or "1级" in tname:
                    for mat in row_lvl.get("materials") or []:
                        m_title = clean_inline(mat.get("title") or "")
                        if not m_title or m_title in seen_mats:
                            continue
                        seen_mats.add(m_title)
                        mat_entry: dict[str, str] = {
                            "name": m_title,
                            "amount": str(mat.get("amount") or ""),
                            "icon": mat.get("icon") or "",
                        }
                        if item_name_index and m_title in item_name_index:
                            mat_entry["itemId"] = item_name_index[m_title]["id"]
                        materials.append(mat_entry)

        # [13] 角色行迹（技能 + 额外能力大行迹，加强角色优先取 pointsEnhanced）
        elif m_id == "13" and not is_hidden:
            is_enhanced = bool(comp_data.get("isEnhanced"))
            pts = (
                comp_data.get("pointsEnhanced")
                if (is_enhanced and comp_data.get("pointsEnhanced"))
                else (comp_data.get("points") or [])
            )
            for pt in pts:
                p_name = clean_inline(pt.get("name") or "")
                p_tag = clean_inline(pt.get("tag") or "")
                if not p_name or "相关技能数据未公开" in p_name:
                    continue
                if p_tag in SMALL_TRACE_TAGS:
                    continue

                p_icon = pt.get("icon") or ""
                sub_list = pt.get("subList") or []
                entries: list[dict] = []
                for sb in sub_list:
                    desc_txt = clean_html(sb.get("subDesc") or "")
                    if not desc_txt:
                        continue
                    sub_tags = [clean_inline(t) for t in (sb.get("subTag") or []) if clean_inline(t)]
                    demo_anim = (
                        sb.get("image")
                        or ((sb.get("imageMeta") or {}).get("image") or {}).get("url")
                        or ""
                    )
                    if not str(demo_anim).startswith("http"):
                        demo_anim = ""
                    entry_obj = {
                        "subTitle": clean_inline(sb.get("subTitle") or ""),
                        "subTags": sub_tags,
                        "desc": desc_txt,
                    }
                    if demo_anim:
                        entry_obj["demoAnim"] = demo_anim
                    entries.append(entry_obj)

                if not entries:
                    continue

                if p_tag == "额外能力":
                    unlock_txt = entries[0]["subTags"][0] if entries[0]["subTags"] else ""
                    traces.append({
                        "name": p_name,
                        "icon": p_icon,
                        "unlock": unlock_txt,
                        "desc": "\n\n".join(e["desc"] for e in entries),
                    })
                else:
                    td = pt.get("tableData") or {}
                    headers = td.get("headers") or []
                    rows_td = td.get("rows") or []
                    max_row = []
                    if headers and rows_td and len(rows_td[-1]) == len(headers) and len(headers) >= 2:
                        last_vals = rows_td[-1]
                        max_row = [
                            {"label": str(headers[i]), "value": str(last_vals[i])}
                            for i in range(len(headers))
                            if str(last_vals[i]).strip()
                        ]
                    skills.append({
                        "name": p_name,
                        "tag": p_tag or "技能",
                        "icon": p_icon,
                        "entries": entries,
                        "maxRow": max_row,
                    })

        # [14] 角色星魂（1~6 魂）
        elif (m_id == "14" or mname == "角色星魂") and not is_hidden:
            rt = comp_data.get("richText") or ""
            trs = re.findall(r"<tr[^>]*>(.*?)</tr>", rt, flags=re.I | re.S)
            current_eid: dict | None = None
            seen_ranks: set[int] = set()
            for tr in trs:
                m_h = re.search(r"<h[1-6][^>]*>(.*?)</h[1-6]>", tr, flags=re.I | re.S)
                if m_h:
                    h_txt = clean_inline(m_h.group(1))
                    m_rank = re.search(r"[【\[]\s*([1-6])\s*[】\]]", h_txt)
                    if m_rank:
                        rank = int(m_rank.group(1))
                        if rank in seen_ranks:
                            current_eid = None
                            continue
                        seen_ranks.add(rank)
                        e_name = re.sub(r"^[【\[]\s*[1-6]\s*[】\]]\s*", "", h_txt).strip()
                        m_img = re.search(r'(?:data-image-url|src)="([^"]+)"', tr, flags=re.I)
                        current_eid = {
                            "rank": rank,
                            "roman": ROMAN_NUMS[rank - 1],
                            "name": e_name or f"星魂 {ROMAN_NUMS[rank - 1]}",
                            "icon": m_img.group(1) if m_img else "",
                            "desc": "",
                            "_parts": [],
                        }
                        eidolons.append(current_eid)
                    else:
                        current_eid = None
                elif current_eid is not None:
                    row_txt = clean_html(tr)
                    if row_txt:
                        current_eid["_parts"].append(row_txt)

            for e in eidolons:
                e["desc"] = "\n\n".join(e.pop("_parts", []))
            eidolons = [e for e in eidolons if e["desc"] or e["name"]]
            eidolons.sort(key=lambda x: x["rank"])

        # [15] 推荐光锥跨库关联
        elif m_id == "15" and not is_hidden and lc_index:
            rt = comp_data.get("richText") or ""
            seen_lc: set[int] = set()
            for m_id_str in re.findall(r"/content/(\d+)/detail", rt):
                target_cid = int(m_id_str)
                if target_cid in seen_lc or target_cid not in lc_index:
                    continue
                seen_lc.add(target_cid)
                lc_obj = lc_index[target_cid]
                rel_lightcones.append({
                    "id": lc_obj["id"],
                    "name": lc_obj["name"],
                    "rarity": lc_obj.get("rarity", 5),
                    "image": lc_obj.get("cardImage") or "",
                })
                if len(rel_lightcones) >= 4:
                    break

        # [16] 推荐遗器跨库关联
        elif m_id == "16" and not is_hidden and relic_index:
            rt = comp_data.get("richText") or ""
            seen_rel: set[int] = set()
            for m_id_str in re.findall(r"/content/(\d+)/detail", rt):
                target_cid = int(m_id_str)
                if target_cid in seen_rel or target_cid not in relic_index:
                    continue
                seen_rel.add(target_cid)
                rel_obj = relic_index[target_cid]
                rel_relics.append({
                    "id": rel_obj["id"],
                    "name": rel_obj["name"],
                    "relicTypeLabel": rel_obj.get("relicTypeLabel", ""),
                    "image": rel_obj.get("cardImage") or "",
                })
                if len(rel_relics) >= 4:
                    break

        # [19] 角色故事
        elif (m_id == "19" or mname == "角色故事") and not is_hidden:
            summary = clean_html(comp_data.get("detail") or "")
            for idx, st in enumerate(comp_data.get("list") or []):
                st_text = clean_html(st.get("desc") or "")
                if not st_text:
                    continue
                unlock = clean_inline(st.get("append") or "").strip("（）()")
                cn_idx = CN_NUMS[idx] if idx < len(CN_NUMS) else str(idx + 1)
                st_title = clean_inline(st.get("title") or "") or f"角色故事·其{cn_idx}"
                stories.append({"title": st_title, "unlock": unlock, "content": st_text})

        # [20] 角色语音 + 四语 CV
        elif (m_id == "20" or mname == "角色语音") and not is_hidden:
            for group in comp_data.get("list") or []:
                lang = clean_inline(group.get("tabName") or "中")
                cv_name = clean_inline(group.get("cvName") or "")
                if cv_name:
                    cv_map[lang] = cv_name
                for vc in group.get("table") or []:
                    vc_text = clean_html(vc.get("content") or "")
                    if not vc_text:
                        continue
                    voices.append({
                        "lang": lang,
                        "type": clean_inline(vc.get("type") or "语音"),
                        "title": clean_inline(vc.get("name") or "未命名语音"),
                        "content": vc_text,
                        "audioUrl": vc.get("audioUrl") or "",
                    })

        # [24] 角色画廊（提取官方立绘海报与 PV/动画视频画廊，过滤商业联动杂图）
        elif (m_id == "24" or mname == "角色画廊") and not is_hidden:
            seen_urls = {g["url"] for g in gallery}
            seen_vids: set[str] = set()
            for group in comp_data.get("list") or []:
                tab_name = group.get("tabName") or ""
                if tab_name == "图片":
                    for pic in group.get("table") or []:
                        p_url = pic.get("image") or ""
                        p_name = clean_inline(pic.get("name") or "官方立绘")
                        if not p_url or p_url in seen_urls:
                            continue
                        if any(skip in p_name for skip in ("联动", "周边", "古茗", "指南", "壁纸日历")):
                            continue
                        seen_urls.add(p_url)
                        gallery.append({"name": p_name, "url": p_url})
                        if len(gallery) >= 6:
                            break
                elif tab_name == "视频":
                    for vid in group.get("table") or []:
                        v_name = clean_inline(vid.get("name") or "")
                        v_cover = vid.get("image") or ((vid.get("imageMeta") or {}).get("image") or {}).get("url") or ""
                        v_url = vid.get("url") or ""
                        v_ver = clean_inline(vid.get("append") or "")
                        if not v_name or not v_cover:
                            continue
                        dedup_key = f"{v_name}|{v_url}"
                        if dedup_key in seen_vids:
                            continue
                        seen_vids.add(dedup_key)
                        videos.append({
                            "name": v_name,
                            "cover": v_cover,
                            "url": v_url,
                            "version": v_ver,
                        })
                        if len(videos) >= 16:
                            break

    # 若少数角色没有 rpg_new_tmp_content，降级从 contents 提取纯文本说明
    if not summary and not stories:
        mods = detail.get("contents") or []
        raw_txt = mods[0].get("text", "") if mods else (detail.get("content") or "")
        fallback_txt = clean_html(raw_txt)
        if fallback_txt:
            summary = fallback_txt[:400]

    return {
        "id": f"chr-{cid}",
        "contentId": cid,
        "avatarId": avatar_id,
        "name": clean_inline(detail.get("title") or row.get("title") or ""),
        "rarity": rarity,
        "path": path_key,
        "pathLabel": path_label,
        "element": elem_key,
        "elementLabel": elem_label,
        "faction": faction or "银河行者",
        "world": world,
        "titanAuthority": titan_authority,
        "roleTag": role_tag,
        "releaseDate": release_date,
        "isEnhanced": is_enhanced,
        "isPurePortrait": is_pure_portrait,
        "cardImage": card_img,
        "fallbackCardImage": fallback_card_img,
        "figureImage": figure_img,
        "avatarIcon": avatar_icon or top_icon,
        "cv": cv_map,
        "stats80": stats80,
        "materials": materials[:8],
        "skills": skills,
        "traces": traces,
        "eidolons": eidolons,
        "relations": {
            "lightcones": rel_lightcones,
            "relics": rel_relics,
        },
        "gallery": gallery,
        "videos": videos,
        "infoList": info_list,
        "summary": summary,
        "stories": stories,
        "voices": voices,
    }


def parse_lightcone(row: dict, detail: dict) -> dict:
    """清洗单个光锥图鉴。"""
    cid = int(row["content_id"])
    tags = parse_filter_tags(row, 19)
    ext_block = parse_ext_block(row, 19)
    pic_list = ((ext_block.get("picture") or {}).get("list")) or []
    card_img = pic_list[0] if pic_list else (row.get("icon") or "")
    icon_img = row.get("icon") or detail.get("icon") or card_img

    path_key, path_label = parse_path_from_tags(tags)
    rarity = parse_rarity(tags, default=4)

    mods = detail.get("contents") or []
    raw_html = mods[0].get("text", "") if mods else (detail.get("content") or "")
    # 优先切分 PC 端表格，彻底消除 mobile 重复文本
    pc_pos = raw_html.find("obc-tml-light-table--pc")
    if pc_pos != -1:
        raw_html = raw_html[pc_pos:]

    skill_name = ""
    skill_desc = ""
    story = ""

    # 从 HTML 单元格依次提取 技能名/描述 与 光锥描述
    m_skill = re.search(
        r"技能\s*</t[dh]>\s*<td[^>]*>(.*?)</td>", raw_html, flags=re.I | re.S
    )
    if m_skill:
        skill_block = m_skill.group(1)
        m_h = re.search(r"<h[1-6][^>]*>(.*?)</h[1-6]>(.*)", skill_block, flags=re.I | re.S)
        if m_h:
            skill_name = clean_inline(m_h.group(1))
            skill_desc = clean_html(m_h.group(2))
        else:
            cleaned_skill = clean_html(skill_block)
            parts = [p.strip() for p in cleaned_skill.split("\n\n") if p.strip()]
            if len(parts) >= 2 and len(parts[0]) <= 24:
                skill_name = parts[0]
                skill_desc = "\n\n".join(parts[1:])
            else:
                skill_desc = cleaned_skill

    m_desc = re.search(
        r"光锥描述\s*</t[dh]>\s*<td[^>]*>(.*?)</td>", raw_html, flags=re.I | re.S
    )
    if m_desc:
        story = clean_html(m_desc.group(1))

    if not skill_desc:
        # 兜底匹配纯文本结构
        plain = clean_html(raw_html)
        m_alt = re.search(r"技能\s*\n+([^\n]+)\n+([\s\S]+?)\n+光锥描述\s*\n+([\s\S]+)", plain)
        if m_alt:
            skill_name = skill_name or m_alt.group(1).strip()
            skill_desc = m_alt.group(2).strip()
            story = story or m_alt.group(3).strip()
        elif not story:
            story = plain[:1200]

    return {
        "id": f"lc-{cid}",
        "contentId": cid,
        "name": clean_inline(detail.get("title") or row.get("title") or ""),
        "rarity": rarity,
        "path": path_key,
        "pathLabel": path_label,
        "cardImage": card_img or icon_img,
        "figureImage": card_img or icon_img,
        "skillName": skill_name,
        "skillDesc": skill_desc,
        "story": story,
    }


def parse_relic(row: dict, detail: dict) -> dict:
    """清洗单个遗器套装（支持 4 件套与 2 件套动态部位数组）。"""
    cid = int(row["content_id"])
    tags = parse_filter_tags(row, 30)
    ext_block = parse_ext_block(row, 30)
    pic_list = ((ext_block.get("picture") or {}).get("list")) or []
    card_img = row.get("icon") or detail.get("icon") or (pic_list[0] if pic_list else "")

    relic_type = "cavern"
    relic_type_label = "隧洞遗器"
    for tag in tags:
        if "位面饰品" in tag:
            relic_type = "planar"
            relic_type_label = "位面饰品"
            break

    set_bonuses: list[dict[str, str]] = []
    for bonus in ((ext_block.get("table") or {}).get("list")) or []:
        cnt = str(bonus.get("key") or "").strip()
        val = clean_html(bonus.get("value") or "")
        if cnt and val:
            set_bonuses.append({"count": cnt, "desc": val})

    mods = detail.get("contents") or []
    raw_html = mods[0].get("text", "") if mods else (detail.get("content") or "")
    heritage_blocks = raw_html.split('data-tmpl="heritage"')[1:]

    pieces: list[dict[str, str]] = []
    for blk in heritage_blocks:
        # 跳过套装效果首块，只解析真实部位
        if "data-tag=\"套装效果\"" in blk or (not re.search(r"<label>[^<]+：</label>", blk)):
            continue
        m_img = re.search(r'<img[^>]+src="([^"]+)"', blk, flags=re.I)
        piece_icon = m_img.group(1) if m_img else ""

        m_head = re.search(r"<label>\s*([^<:：]+)[：:]\s*</label>\s*<span[^>]*>(.*?)</span>", blk, flags=re.I | re.S)
        slot = clean_inline(m_head.group(1)) if m_head else "部位"
        piece_name = clean_inline(m_head.group(2)) if m_head else ""

        m_summary = re.search(r"<label>\s*描述[：:]\s*</label>(.*?)(?:</td>|</p>)", blk, flags=re.I | re.S)
        piece_summary = clean_html(m_summary.group(1)) if m_summary else ""

        m_story = re.search(r'class="obc-tmpl-relic__story"[^>]*>(.*?)</div>\s*<div[^>]*class="obc-tmpl-relic__wrap"', blk, flags=re.I | re.S)
        if not m_story:
            m_story = re.search(r'class="obc-tmpl-relic__story"[^>]*>(.*?)</div>', blk, flags=re.I | re.S)
        piece_story = clean_html(m_story.group(1)) if m_story else ""

        if piece_name or piece_story:
            pieces.append({
                "slot": slot,
                "name": piece_name or slot,
                "icon": piece_icon,
                "summary": piece_summary,
                "story": piece_story,
            })

    if not pieces and pic_list:
        default_slots = ["位面球", "连结绳"] if relic_type == "planar" else ["头部", "手部", "躯干", "脚部"]
        for idx, p_url in enumerate(pic_list):
            s_name = default_slots[idx] if idx < len(default_slots) else f"部位 {idx + 1}"
            pieces.append({"slot": s_name, "name": s_name, "icon": p_url, "summary": "", "story": ""})

    return {
        "id": f"rel-{cid}",
        "contentId": cid,
        "name": clean_inline(detail.get("title") or row.get("title") or ""),
        "rarity": 5,
        "relicType": relic_type,
        "relicTypeLabel": relic_type_label,
        "cardImage": card_img,
        "figureImage": card_img,
        "setBonuses": set_bonuses,
        "pieces": pieces,
    }


def parse_curios_from_816(detail_816: dict) -> list[dict]:
    """从模拟宇宙·奇物一览(content_id=816)解析全部奇物条目与官方图标。"""
    mods = detail_816.get("contents") or []
    raw_html = mods[0].get("text", "") if mods else (detail_816.get("content") or "")
    rows = re.findall(r'<tr[^>]*class="obc-tmpl__filter-row"[^>]*>(.*?)</tr>', raw_html, flags=re.I | re.S)
    # 若正则未匹配到带引号属性的 tr，改用更宽松捕获
    full_trs = re.findall(r'<tr\b([^>]*)>(.*?)</tr>', raw_html, flags=re.I | re.S)

    curios: list[dict] = []
    seen_names: set[str] = set()
    idx_counter = 0

    for attrs, inner in full_trs:
        if "obc-tmpl__filter-row" not in attrs:
            continue
        m_tag = re.search(r'data-filter-tag="([^"]*)"', attrs)
        tag_str = html_lib.unescape(m_tag.group(1)) if m_tag else ""
        tags = [t.strip() for t in tag_str.split() if t.strip()]

        m_img = re.search(r'<img[^>]+src="([^"]+)"', inner, flags=re.I)
        img_url = m_img.group(1) if m_img else ""

        tds = re.findall(r"<td[^>]*>(.*?)</td>", inner, flags=re.I | re.S)
        if len(tds) < 2:
            continue
        name = clean_inline(tds[0])
        effect = clean_html(tds[1])
        if not name or name in seen_names:
            continue
        seen_names.add(name)
        idx_counter += 1

        modes: list[str] = []
        curio_cat = "奇物"
        effect_tags: list[str] = []
        for t in tags:
            if t.startswith("关卡-"):
                modes.append(t[3:])
            elif t.startswith("类型-"):
                curio_cat = t[3:]
            elif t.startswith("效果-"):
                effect_tags.append(t[3:])

        is_negative = ("负面" in curio_cat) or any(("负面" in t or "DeBuff" in t) for t in tags)
        curio_type = "negative" if is_negative else "positive"
        curio_type_label = "负面奇物" if is_negative else (curio_cat if curio_cat != "其他奇物" else "奇物")

        curios.append({
            "id": f"cur-{idx_counter}",
            "name": name,
            "rarity": 3 if is_negative else 4,
            "curioType": curio_type,
            "curioTypeLabel": curio_type_label,
            "category": curio_cat,
            "modes": modes or ["模拟宇宙"],
            "effectTags": effect_tags,
            "cardImage": img_url,
            "figureImage": img_url,
            "effect": effect,
            "story": "",
        })

    return curios


def _tier_from_heading(heading: str, default_tier: str = "奇物") -> tuple[str, int, bool]:
    """根据奇物合集章节标题解析星级档位、稀有度与正负面极性。"""
    if "加权" in heading:
        return "加权奇物", 5, False
    if "负面" in heading:
        return "负面奇物", 3, True
    if "3星" in heading or "三星" in heading:
        return "3星奇物", 4, False
    if "2星" in heading or "二星" in heading:
        return "2星奇物", 3, False
    if "1星" in heading or "一星" in heading:
        return "1星奇物", 2, False
    return default_tier, 4, False


def _parse_heritage_curios(detail: dict, mode_label: str, default_tier: str = "奇物") -> list[dict]:
    """从差分宇宙(4993/7483)及不可知域(4255)详情的 heritage 组件解析全部奇物与背景故事。"""
    sub_html = ""
    for sub in detail.get("contents") or []:
        if "奇物" in (sub.get("name") or ""):
            sub_html += "\n" + (sub.get("text") or "")
    if not sub_html:
        return []

    tokens = re.findall(r'(<h[1-4][^>]*>.*?</h[1-4]>|data-data="([^"]+)")', sub_html, flags=re.I | re.S)
    cur_tier, cur_rarity, cur_neg = default_tier, 4, False
    out: list[dict] = []

    for full_tok, blob in tokens:
        if full_tok.startswith("<h"):
            hd = clean_inline(full_tok)
            if any(k in hd for k in ("加权", "星奇物", "负面", "奇物")):
                cur_tier, cur_rarity, cur_neg = _tier_from_heading(hd, default_tier)
            continue
        if not blob:
            continue
        try:
            dec = json.loads(urllib.parse.unquote(blob))
        except Exception:
            continue
        entries = dec if isinstance(dec, list) else [dec]
        for entry in entries:
            if entry.get("tmplKey") != "heritage":
                continue
            d = entry.get("data") or {}
            cnt = d.get("content") or []
            name = clean_inline(cnt[0].get("value") or "") if cnt and isinstance(cnt, list) else ""
            if not name:
                continue
            effect = clean_html(d.get("desc") or "")
            story = clean_html(d.get("story") or "")
            img_url = d.get("image") or ""
            is_neg = cur_neg or (cur_tier == "负面奇物")
            out.append({
                "name": name,
                "rarity": 3 if is_neg else cur_rarity,
                "curioType": "negative" if is_neg else "positive",
                "curioTypeLabel": cur_tier,
                "category": cur_tier,
                "modes": [mode_label],
                "effectTags": [],
                "cardImage": img_url,
                "figureImage": img_url,
                "effect": effect,
                "story": story,
            })
    return out


def _parse_3164_curios(detail: dict, mode_label: str = "差分宇宙·人间喜剧") -> list[dict]:
    """从差分宇宙·人间喜剧(3164)的 filter 组件 JSON 解析全部 121 条奇物。"""
    sub_html = ""
    for sub in detail.get("contents") or []:
        if "奇物" in (sub.get("name") or ""):
            sub_html += "\n" + (sub.get("text") or "")
    if not sub_html:
        return []

    out: list[dict] = []
    for blob in re.findall(r'data-data="([^"]+)"', sub_html):
        try:
            dec = json.loads(urllib.parse.unquote(blob))
        except Exception:
            continue
        for entry in (dec if isinstance(dec, list) else [dec]):
            if entry.get("tmplKey") != "filter":
                continue
            rows = (entry.get("data") or {}).get("data") or []
            for r in rows:
                name = clean_inline(r.get("name") or "")
                if not name:
                    continue
                tags = r.get("filter") or []
                tier = "奇物"
                rarity = 3
                is_neg = False
                eff_tags: list[str] = []
                cat_label = "奇物"
                for t in tags:
                    if t == "星级-加权奇物":
                        tier, rarity = "加权奇物", 5
                    elif t == "星级-三星":
                        tier, rarity = "3星奇物", 4
                    elif t == "星级-二星":
                        tier, rarity = "2星奇物", 3
                    elif t == "星级-一星":
                        tier, rarity = "1星奇物", 2
                    elif t == "星级-负面" or "DeBuff" in t:
                        is_neg = True
                    elif t.startswith("类型-"):
                        cat_label = t[3:]
                    elif t.startswith("效果-"):
                        eff_tags.append(t[3:])

                if is_neg:
                    tier, rarity = "负面奇物", 3
                out.append({
                    "name": name,
                    "rarity": rarity,
                    "curioType": "negative" if is_neg else "positive",
                    "curioTypeLabel": tier,
                    "category": cat_label,
                    "modes": [mode_label],
                    "effectTags": eff_tags,
                    "cardImage": r.get("image") or "",
                    "figureImage": r.get("image") or "",
                    "effect": clean_html(r.get("extend_0_") or ""),
                    "story": "",
                })
    return out


CURIO_SOURCES = [
    (816, "模拟宇宙"),
    (3164, "差分宇宙·人间喜剧"),
    (4255, "模拟宇宙·不可知域"),
    (4993, "差分宇宙·千面英雄"),
    (7483, "差分宇宙·乐园漫记"),
]


def parse_all_curios(curio_details: dict[int, dict]) -> list[dict]:
    """聚合五大官方奇物合集（模拟宇宙 + 不可知域 + 三期差分宇宙），去重合并多模式标签与背景故事。"""
    batches: list[list[dict]] = []
    if 816 in curio_details:
        batches.append(parse_curios_from_816(curio_details[816]))
    if 3164 in curio_details:
        batches.append(_parse_3164_curios(curio_details[3164], "差分宇宙·人间喜剧"))
    if 4255 in curio_details:
        batches.append(_parse_heritage_curios(curio_details[4255], "模拟宇宙·不可知域", "不可知域奇物"))
    if 4993 in curio_details:
        batches.append(_parse_heritage_curios(curio_details[4993], "差分宇宙·千面英雄", "奇物"))
    if 7483 in curio_details:
        batches.append(_parse_heritage_curios(curio_details[7483], "差分宇宙·乐园漫记", "奇物"))

    merged: dict[str, dict] = {}
    order_seq = 0
    for batch in batches:
        for raw in batch:
            name = raw["name"]
            if name not in merged:
                order_seq += 1
                merged[name] = {
                    **raw,
                    "modes": list(dict.fromkeys(raw.get("modes") or [])),
                    "_seq": order_seq,
                }
                continue

            cur = merged[name]
            # 合并出现过的所有玩法模式
            existing_modes = cur.get("modes") or []
            for md in raw.get("modes") or []:
                if md and md not in existing_modes:
                    existing_modes.append(md)
            cur["modes"] = existing_modes

            # 用更新版本覆盖效果、星级与图标，同时绝不丢弃已有的背景故事与效果标签
            if raw.get("effect"):
                cur["effect"] = raw["effect"]
            if raw.get("cardImage"):
                cur["cardImage"] = raw["cardImage"]
                cur["figureImage"] = raw["cardImage"]
            if raw.get("story"):
                cur["story"] = raw["story"]
            if raw.get("curioTypeLabel") and raw["curioTypeLabel"] != "奇物":
                cur["curioTypeLabel"] = raw["curioTypeLabel"]
            cur["rarity"] = raw.get("rarity", cur["rarity"])
            cur["curioType"] = raw.get("curioType", cur["curioType"])
            if raw.get("category") and raw["category"] != "奇物":
                cur["category"] = raw["category"]
            for et in raw.get("effectTags") or []:
                if et not in cur["effectTags"]:
                    cur["effectTags"].append(et)

    result = list(merged.values())
    # 最新模式及高星级优先排列（加权奇物/3星/2星/1星/负面）
    result.sort(key=lambda x: (-int(x.get("rarity") or 3), x.get("_seq", 0)))
    for idx, item in enumerate(result, start=1):
        item.pop("_seq", None)
        item["id"] = f"cur-{idx}"
        item["primaryMode"] = item["modes"][-1] if item["modes"] else "模拟宇宙"
    return result


def parse_book(row: dict, detail: dict) -> dict:
    """清洗单个阅读物（书籍），提取区域、描述与多卷折叠正文。"""
    cid = int(row["content_id"])
    tags = parse_filter_tags(row, 31)
    world = "寰宇收录"
    for t in tags:
        if t.startswith("区域/"):
            world = t.split("/", 1)[1].strip() or "寰宇收录"
            break

    icon_url = row.get("icon") or detail.get("icon") or ""
    name = clean_inline(detail.get("title") or row.get("title") or "")
    mods = detail.get("contents") or []
    raw_html = mods[0].get("text", "") if mods else (detail.get("content") or "")

    # 提取获得方式与简述
    m_obtain = re.search(r"获得方式[：:]\s*</[^>]+>\s*<[^>]+>(.*?)</", raw_html, flags=re.I | re.S)
    obtain = clean_inline(m_obtain.group(1)) if m_obtain else ""
    if not obtain:
        plain_head = clean_html(raw_html[:1500])
        mo = re.search(r"获得方式[：:]\s*([^\n]+)", plain_head)
        if mo:
            obtain = mo.group(1).strip()

    m_desc = re.search(r"描述[：:]\s*([^\n<]+)", clean_html(raw_html[:2200]))
    summary = m_desc.group(1).strip() if m_desc else ""

    # 提取折叠卷册（.obc-tmpl-fold）
    volumes: list[dict[str, str]] = []
    fold_blocks = raw_html.split("obc-tmpl__part obc-tmpl-fold")[1:]
    for idx, fb in enumerate(fold_blocks):
        m_vt = re.search(r'obc-tmpl-fold__title"[^>]*>(.*?)</div>', fb, flags=re.I | re.S)
        v_title = clean_inline(m_vt.group(1)) if m_vt else f"卷 {idx + 1}"
        # 去掉折叠/展开按钮标签后取正文框
        m_vc = re.search(r'obc-tmpl__paragraph-box[^>]*>(.*?)</div>\s*(?:<div[^>]*class="obc-tmpl__fold-tag"|$)', fb, flags=re.I | re.S)
        if not m_vc:
            m_vc = re.search(r'obc-tmpl__paragraph-box[^>]*>(.*?)</div>', fb, flags=re.I | re.S)
        v_content = clean_html(m_vc.group(1)) if m_vc else ""
        v_content = re.sub(r"(?:展开|收起)\s*$", "", v_content).strip()
        if v_content:
            volumes.append({"title": v_title or f"卷 {idx + 1}", "content": v_content})

    if not volumes:
        # 提取非折叠单卷阅读物正文
        body_part = raw_html.split("obc-tmpl__part--read")[-1] if "obc-tmpl__part--read" in raw_html else raw_html
        body_txt = clean_html(body_part)
        body_txt = re.sub(r"^名称[：:][^\n]*\n*", "", body_txt)
        body_txt = re.sub(r"^获得方式[：:][^\n]*\n*", "", body_txt)
        body_txt = re.sub(r"^描述[：:][^\n]*\n*", "", body_txt).strip()
        if body_txt:
            volumes.append({"title": name, "content": body_txt})

    return {
        "id": f"bk-{cid}",
        "contentId": cid,
        "name": name,
        "rarity": 4 if len(volumes) >= 2 else 3,
        "world": world,
        "obtain": obtain,
        "summary": summary,
        "cardImage": icon_url,
        "figureImage": icon_url,
        "volumes": volumes,
    }


def parse_item(row: dict, detail: dict, channel_id: int, group_label: str) -> dict:
    """清洗单个道具/材料（优先解码 data-data 结构化 material JSON，涵盖养成材料、合成素材、消耗品、贵重物、特殊道具与任务道具）。"""
    cid = int(row["content_id"])
    tags = parse_filter_tags(row, channel_id)
    rarity = parse_rarity(tags, default=3)

    sub_category = group_label
    for t in tags:
        if t.startswith("分类/") or t.startswith("用途/"):
            sub_category = t.split("/", 1)[1].strip()
            break

    icon_url = row.get("icon") or detail.get("icon") or ""
    mods = detail.get("contents") or []
    raw_html = mods[0].get("text", "") if mods else (detail.get("content") or "")

    summary = ""
    source = ""

    # 优先从米游社 data-data 解码 tmplKey=material 的高精度文案与来源
    m_dd = re.search(r'data-data="([^"]+)"', raw_html)
    if m_dd:
        try:
            dec = json.loads(urllib.parse.unquote(m_dd.group(1)))
            for block in (dec if isinstance(dec, list) else [dec]):
                if block.get("tmplKey") != "material":
                    continue
                md = block.get("data") or {}
                if md.get("image") and not icon_url:
                    icon_url = md["image"]
                if md.get("type"):
                    sub_category = clean_inline(md["type"])
                if md.get("rate"):
                    r_txt = clean_inline(md["rate"])
                    if r_txt in STAR_CN_TO_INT:
                        rarity = STAR_CN_TO_INT[r_txt]
                    else:
                        m_star = re.search(r"(\d)", r_txt)
                        if m_star:
                            rarity = int(m_star.group(1))
                summary = clean_html(md.get("desc") or "")
                mat_sources = [
                    clean_inline(s.get("name") or "")
                    for s in (md.get("material") or [])
                    if isinstance(s, dict) and clean_inline(s.get("name") or "")
                ]
                if mat_sources:
                    source = "\n".join(dict.fromkeys(mat_sources))
                break
        except Exception:
            pass

    if not summary:
        pc_html = raw_html
        pc_pos = raw_html.find("material-table--pc")
        if pc_pos != -1:
            pc_html = raw_html[pc_pos:]

        m_intro = re.search(r"介绍\s*</t[dh]>\s*<td[^>]*>(.*?)</td>", pc_html, flags=re.I | re.S)
        summary = clean_html(m_intro.group(1)) if m_intro else ""

        if not source:
            m_src = re.search(r"来源\s*</t[dh]>\s*<td[^>]*>(.*?)</td>", pc_html, flags=re.I | re.S)
            source = clean_html(m_src.group(1)) if m_src else ""

        if not summary:
            summary = clean_html(pc_html)[:500]

    return {
        "id": f"itm-{cid}",
        "contentId": cid,
        "name": clean_inline(detail.get("title") or row.get("title") or ""),
        "itemGroup": group_label,
        "subCategory": sub_category,
        "rarity": rarity,
        "cardImage": icon_url,
        "figureImage": icon_url,
        "summary": summary,
        "source": source,
    }


def write_json_atomic(path: Path, payload: dict, compact: bool = True) -> None:
    """原子写入 UTF-8 无 BOM JSON 文件（默认使用紧凑格式减小网络传输体积）。"""
    path.parent.mkdir(parents=True, exist_ok=True)
    if compact:
        text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    else:
        text = json.dumps(payload, ensure_ascii=False, indent=2)
    path.write_text(text, encoding="utf-8")


def split_character_record(char_rec: dict) -> tuple[dict, dict]:
    """将完整角色档案拆分为首屏轻量索引摘要与按需加载的详情分片。"""
    skills = char_rec.get("skills") or []
    traces = char_rec.get("traces") or []
    eidolons = char_rec.get("eidolons") or []
    stories = char_rec.get("stories") or []
    voices = char_rec.get("voices") or []
    videos = char_rec.get("videos") or []

    extra_tokens: list[str] = []
    seen_tokens: set[str] = set()

    def _add_token(val: str) -> None:
        tok = (val or "").strip()
        if tok and tok not in seen_tokens:
            seen_tokens.add(tok)
            extra_tokens.append(tok)

    for s in skills:
        _add_token(s.get("name", ""))
        for ent in s.get("entries") or []:
            _add_token(ent.get("subTitle", ""))
    for t in traces:
        _add_token(t.get("name", ""))
    for e in eidolons:
        _add_token(e.get("name", ""))
    for st in stories:
        _add_token(st.get("title", ""))
    for vd in videos:
        _add_token(vd.get("name", ""))

    has_anims = any(ent.get("demoAnim") for s in skills for ent in (s.get("entries") or []))
    cid_str = char_rec["id"]

    card_img = char_rec.get("cardImage", "")
    fallback_card_img = char_rec.get("fallbackCardImage", "")
    avatar_icon = char_rec.get("avatarIcon", "")
    full_summary = char_rec.get("summary", "")
    short_summary = (full_summary[:119] + "…") if len(full_summary) > 120 else full_summary

    summary_obj = {
        "id": cid_str,
        "contentId": char_rec.get("contentId"),
        "avatarId": char_rec.get("avatarId"),
        "name": char_rec.get("name", ""),
        "rarity": char_rec.get("rarity", 4),
        "path": char_rec.get("path", ""),
        "pathLabel": char_rec.get("pathLabel", ""),
        "element": char_rec.get("element", ""),
        "elementLabel": char_rec.get("elementLabel", ""),
        "faction": char_rec.get("faction", ""),
        "world": char_rec.get("world", ""),
        "titanAuthority": char_rec.get("titanAuthority", ""),
        "roleTag": char_rec.get("roleTag", ""),
        "releaseDate": char_rec.get("releaseDate", ""),
        "isEnhanced": bool(char_rec.get("isEnhanced")),
        "isPurePortrait": bool(char_rec.get("isPurePortrait")),
        "cardImage": card_img,
        "fallbackCardImage": "" if fallback_card_img == card_img else fallback_card_img,
        "figureImage": char_rec.get("figureImage", ""),
        "avatarIcon": "" if avatar_icon == card_img else avatar_icon,
        "cv": char_rec.get("cv") or {},
        "summary": short_summary,
        "detailUrl": f"./data/details/characters/{cid_str}.json",
        "hasSkills": bool(skills),
        "hasEidolons": bool(eidolons),
        "storyCount": len(stories),
        "voiceCount": len(voices),
        "hasMedia": bool(videos or has_anims),
        "searchExtra": " ".join(extra_tokens),
    }

    detail_obj = {
        "id": cid_str,
        "stats80": char_rec.get("stats80") or {},
        "materials": char_rec.get("materials") or [],
        "skills": skills,
        "traces": traces,
        "eidolons": eidolons,
        "relations": char_rec.get("relations") or {"lightcones": [], "relics": []},
        "gallery": char_rec.get("gallery") or [],
        "videos": videos,
        "infoList": char_rec.get("infoList") or [],
        "summary": char_rec.get("summary", ""),
        "stories": stories,
        "voices": voices,
    }
    return summary_obj, detail_obj


def split_book_record(book_rec: dict) -> tuple[dict, dict]:
    """将完整书籍拆分为列表检索摘要与正文分卷详情分片。"""
    volumes = book_rec.get("volumes") or []
    bid_str = book_rec["id"]
    summary_obj = {
        "id": bid_str,
        "contentId": book_rec.get("contentId"),
        "name": book_rec.get("name", ""),
        "rarity": book_rec.get("rarity", 3),
        "world": book_rec.get("world", ""),
        "obtain": book_rec.get("obtain", ""),
        "summary": book_rec.get("summary", ""),
        "cardImage": book_rec.get("cardImage", ""),
        "figureImage": book_rec.get("figureImage", ""),
        "volumeCount": len(volumes),
        "volumeTitles": [v.get("title", "") for v in volumes if v.get("title")],
        "detailUrl": f"./data/details/books/{bid_str}.json",
    }
    detail_obj = {
        "id": bid_str,
        "volumes": volumes,
    }
    return summary_obj, detail_obj


def write_detail_shards(category_key: str, detail_records: list[dict]) -> int:
    """将详情分片写入 data/details/<category>/ 并清理已下线的旧分片文件。"""
    shard_dir = DETAILS_DIR / category_key
    shard_dir.mkdir(parents=True, exist_ok=True)
    valid_names: set[str] = set()
    for rec in detail_records:
        fname = f"{rec['id']}.json"
        valid_names.add(fname)
        write_json_atomic(shard_dir / fname, rec, compact=True)

    for existing in shard_dir.glob("*.json"):
        if existing.name not in valid_names:
            existing.unlink()
    return len(detail_records)


def build_content_index(json_path: Path) -> dict[int, dict]:
    """从已生成的 JSON 文件建立 contentId -> 条目索引，用于角色跨板块关联推荐。"""
    if not json_path.exists():
        return {}
    try:
        items = json.loads(json_path.read_text(encoding="utf-8")).get("items") or []
        return {int(it["contentId"]): it for it in items if it.get("contentId")}
    except Exception:
        return {}


def build_item_name_index(json_path: Path) -> dict[str, dict]:
    """从 items.json 建立名称 -> 条目索引，用于角色晋阶材料跳转。"""
    if not json_path.exists():
        return {}
    try:
        items = json.loads(json_path.read_text(encoding="utf-8")).get("items") or []
        return {it["name"]: it for it in items if it.get("name")}
    except Exception:
        return {}


def main() -> int:
    parser = argparse.ArgumentParser(description="星穹智库官方观测枢实时数据同步脚本")
    parser.add_argument("--all", action="store_true", help="全量同步全部阅读物、全拓展奇物与全量材料/道具")
    parser.add_argument("--chars-only", action="store_true", help="仅基于本地缓存深度重洗 characters.json")
    parser.add_argument("--refresh", action="store_true", help="忽略本地缓存并重新拉取远端接口")
    parser.add_argument("--books-limit", type=int, default=80, help="默认模式拉取阅读物条数上限")
    parser.add_argument("--items-limit", type=int, default=50, help="默认模式消耗品/贵重物/特殊道具/任务道具各自条数上限")
    args = parser.parse_args()

    print("============================================================")
    print("  星穹智库 // 官方实时数据同步管道")
    print("============================================================")

    now_iso = datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%d %H:%M:%S")

    # 1. 下载官方原版命途与属性透明图标
    dl_icons = download_official_icons(refresh=args.refresh)
    print(f"[图标] 官方透明图标已就绪 ({len(OFFICIAL_ICONS)} 枚，本次新下载 {dl_icons} 枚)")

    # 2. 拉取或读取游戏图鉴频道目录树 (channel_id=17)
    ch17_url = f"{MHY_BASE}/home/content/list?app_sn=sr_wiki&channel_id=17"
    ch17 = fetch_json_cached(ch17_url, CACHE_DIR / "channel_17.json", refresh=args.refresh)
    children = ch17["data"]["list"][0]["children"]
    by_id = {int(node["id"]): node for node in children}

    char_rows = by_id[18]["list"]

    if args.chars_only:
        print(f"[模式] 仅重洗角色档案 (共 {len(char_rows)} 名，优先复用本地 .cache/raw_wiki)")
        char_details = fetch_details_batch([int(r["content_id"]) for r in char_rows], args.refresh, "角色")
        lc_index = build_content_index(DATA_DIR / "lightcones.json")
        relic_index = build_content_index(DATA_DIR / "relics.json")
        item_name_index = build_item_name_index(DATA_DIR / "items.json")
        characters = [
            parse_character(r, char_details[int(r["content_id"])], lc_index, relic_index, item_name_index)
            for r in char_rows
        ]
        char_pairs = [split_character_record(c) for c in characters]
        char_summaries = [p[0] for p in char_pairs]
        char_detail_shards = [p[1] for p in char_pairs]
        write_detail_shards("characters", char_detail_shards)
        write_json_atomic(
            DATA_DIR / "characters.json",
            {
                "meta": {
                    "category": "characters",
                    "title": "角色",
                    "source": "米游社·星穹铁道观测枢",
                    "updatedAt": now_iso,
                    "synced": len(char_summaries),
                    "totalAvailable": len(char_rows),
                    "sharded": True,
                },
                "items": char_summaries,
            },
            compact=True,
        )
        meta_path = DATA_DIR / "meta.json"
        if meta_path.exists():
            meta_payload = json.loads(meta_path.read_text(encoding="utf-8"))
            meta_payload["updatedAt"] = now_iso
            meta_payload.setdefault("counts", {})["characters"] = {
                "title": "角色",
                "synced": len(char_summaries),
                "totalAvailable": len(char_rows),
            }
            meta_payload["latestCharacters"] = [c["name"] for c in char_summaries[:10]]
            meta_payload["shardedCategories"] = ["characters", "books"]
            write_json_atomic(meta_path, meta_payload, compact=False)
        print(f"[完成] 已深度重洗 {len(char_summaries)} 名角色摘要与详情分片 -> data/characters.json & data/details/characters/")
        return 0

    lc_rows = by_id[19]["list"]
    relic_rows = by_id[30]["list"]
    book_rows_all = by_id[31]["list"]

    # 道具与材料频道：(channel_id, 分类名称, 是否在默认模式也全量拉取)
    item_channels = [
        (20, "养成材料", True),
        (55, "合成素材", True),
        (36, "消耗品", False),
        (54, "贵重物", False),
        (158, "特殊道具", False),
        (53, "任务道具", False),
    ]
    item_batches_plan: list[tuple[int, str, list[dict], int]] = []
    total_items_avail = 0
    for ch_id, ch_label, always_all in item_channels:
        rows_all = (by_id.get(ch_id) or {}).get("list") or []
        total_items_avail += len(rows_all)
        rows_sel = rows_all if (args.all or always_all) else rows_all[: max(1, args.items_limit)]
        item_batches_plan.append((ch_id, ch_label, rows_sel, len(rows_all)))

    book_rows = book_rows_all if args.all else book_rows_all[: max(1, args.books_limit)]
    total_items_sel = sum(len(x[2]) for x in item_batches_plan)

    print(
        f"[目录] 角色={len(char_rows)} | 光锥={len(lc_rows)} | 遗器={len(relic_rows)} | "
        f"奇物合集={len(CURIO_SOURCES)}个 | 书籍={len(book_rows)}/{len(book_rows_all)} | "
        f"材料与道具={total_items_sel}/{total_items_avail}"
    )

    # 3. 并发拉取详情（利用本地 .cache/raw_wiki 实现断点续传）
    char_details = fetch_details_batch([int(r["content_id"]) for r in char_rows], args.refresh, "角色")
    lc_details = fetch_details_batch([int(r["content_id"]) for r in lc_rows], args.refresh, "光锥")
    relic_details = fetch_details_batch([int(r["content_id"]) for r in relic_rows], args.refresh, "遗器")
    curio_details = fetch_details_batch([cid for cid, _ in CURIO_SOURCES], args.refresh, "奇物合集")
    book_details = fetch_details_batch([int(r["content_id"]) for r in book_rows], args.refresh, "阅读物")

    items: list[dict] = []
    for ch_id, ch_label, rows_sel, _ in item_batches_plan:
        if not rows_sel:
            continue
        det_map = fetch_details_batch([int(r["content_id"]) for r in rows_sel], args.refresh, ch_label)
        items.extend(parse_item(r, det_map[int(r["content_id"])], ch_id, ch_label) for r in rows_sel)

    # 4. 结构化清洗（先洗光锥、遗器与材料道具，建立索引供角色跨板块直达关联）
    lightcones = [parse_lightcone(r, lc_details[int(r["content_id"])]) for r in lc_rows]
    relics = [parse_relic(r, relic_details[int(r["content_id"])]) for r in relic_rows]
    lc_index = {int(x["contentId"]): x for x in lightcones if x.get("contentId")}
    relic_index = {int(x["contentId"]): x for x in relics if x.get("contentId")}
    item_name_index = {it["name"]: it for it in items if it.get("name")}

    characters = [
        parse_character(r, char_details[int(r["content_id"])], lc_index, relic_index, item_name_index)
        for r in char_rows
    ]
    curios = parse_all_curios(curio_details)
    books = [parse_book(r, book_details[int(r["content_id"])]) for r in book_rows]

    char_pairs = [split_character_record(c) for c in characters]
    char_summaries = [p[0] for p in char_pairs]
    write_detail_shards("characters", [p[1] for p in char_pairs])

    book_pairs = [split_book_record(b) for b in books]
    book_summaries = [p[0] for p in book_pairs]
    write_detail_shards("books", [p[1] for p in book_pairs])

    mode_str = "all" if args.all else "standard"

    datasets = {
        "characters": (char_summaries, len(char_rows), "角色", True),
        "lightcones": (lightcones, len(lc_rows), "光锥", False),
        "relics": (relics, len(relic_rows), "遗器", False),
        "curios": (curios, len(curios), "奇物", False),
        "books": (book_summaries, len(book_rows_all), "书籍", True),
        "items": (items, total_items_avail, "道具", False),
    }

    counts_meta = {}
    for key, (rows_out, total_avail, title, sharded) in datasets.items():
        counts_meta[key] = {"title": title, "synced": len(rows_out), "totalAvailable": total_avail}
        meta_obj = {
            "category": key,
            "title": title,
            "source": "米游社·星穹铁道观测枢",
            "updatedAt": now_iso,
            "synced": len(rows_out),
            "totalAvailable": total_avail,
        }
        if sharded:
            meta_obj["sharded"] = True
        write_json_atomic(
            DATA_DIR / f"{key}.json",
            {
                "meta": meta_obj,
                "items": rows_out,
            },
            compact=True,
        )

    meta_payload = {
        "source": "米游社·星穹铁道观测枢官方实时 API",
        "iconSource": "sr.yatta.moe 官方原版 UI 透明图标",
        "updatedAt": now_iso,
        "mode": mode_str,
        "shardedCategories": ["characters", "books"],
        "counts": counts_meta,
        "latestCharacters": [c["name"] for c in char_summaries[:10]],
    }
    write_json_atomic(DATA_DIR / "meta.json", meta_payload, compact=False)

    print("\n[完成] 真实数据已同步至 data/ 目录（紧凑分片格式）：")
    for k, v in counts_meta.items():
        print(f"  - {v['title']} ({k}.json): {v['synced']} / {v['totalAvailable']} 条")
    print("  - 最新角色:", "、".join(meta_payload["latestCharacters"][:6]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
