#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Script chạy bởi GitHub Actions lúc 08:00, 09:00, 11:00, 14:00 & 17:00 (giờ Việt Nam) hàng ngày:
1. Đồng bộ chapterCount và status tĩnh trong catalog.json / catalog.js theo lịch scheduleParts đã đến giờ.
2. Tự động xoay màu bìa Mockup 1:1 theo Vị diện / Arc mới nhất vừa mở khóa (từ assets/covers/variants/<slug>-part<k>.jpg)
   và bump cache-buster để cả Web/App lẫn thẻ kệ sách WordPress đồng bộ ngay màu áo mới!
"""

import filecmp
import json
import pathlib
import re
import shutil
from datetime import datetime, timezone

WEB_ROOT = pathlib.Path(__file__).resolve().parent.parent
CAT_JSON = WEB_ROOT / "data" / "catalog.json"
CAT_JS = WEB_ROOT / "data" / "catalog.js"
META_JSON = WEB_ROOT / "data" / "stories_meta.json"
COVERS_DIR = WEB_ROOT / "assets" / "covers"
VARIANTS_DIR = COVERS_DIR / "variants"

now_utc = datetime.now(timezone.utc)
ver_stamp = "v" + now_utc.strftime("%Y%m%d%H%M")
cat = json.loads(CAT_JSON.read_text(encoding="utf-8"))
meta = json.loads(META_JSON.read_text(encoding="utf-8"))
changed = False
cover_updated_slugs = set()

for s in cat.get("stories", []):
    parts = s.get("scheduleParts")
    if not parts:
        continue
    aired_max = 0
    aired_part_num = 0
    for p in parts:
        dt = datetime.fromisoformat(p["airAt"])
        if now_utc >= dt.astimezone(timezone.utc):
            if int(p["toChapter"]) >= aired_max:
                aired_max = int(p["toChapter"])
                aired_part_num = int(p.get("part") or 0)
    if aired_max > 0 and s.get("chapterCount") != aired_max:
        s["chapterCount"] = aired_max
        changed = True

    if aired_part_num > 0:
        slug = s["slug"]
        variant_file = VARIANTS_DIR / f"{slug}-part{aired_part_num}.jpg"
        main_cover = COVERS_DIR / f"{slug}.jpg"
        if variant_file.exists():
            if (not main_cover.exists()) or (not filecmp.cmp(variant_file, main_cover, shallow=False)):
                shutil.copy2(variant_file, main_cover)
                s["cover"] = f"assets/covers/{slug}.jpg?v={ver_stamp}"
                cover_updated_slugs.add(slug)
                changed = True

    comp_at = s.get("completedAirAt")
    if comp_at and now_utc >= datetime.fromisoformat(comp_at).astimezone(timezone.utc):
        if s.get("status") != "hoan-thanh":
            s["status"] = "hoan-thanh"
            changed = True

if changed:
    cat["totalChapters"] = sum(int(x.get("chapterCount") or 0) for x in cat["stories"] if x.get("hasLocal"))
    cat["generatedAt"] = now_utc.strftime("%Y-%m-%d %H:%M UTC")
    c_str = json.dumps(cat, ensure_ascii=False, separators=(",", ":"))
    CAT_JSON.write_text(c_str, encoding="utf-8")
    CAT_JS.write_text("window.SCD_CATALOG=" + c_str.replace("</script", "<\\/script") + ";\n", encoding="utf-8")

    by_slug = {x["slug"]: x for x in cat["stories"]}
    for m in meta:
        slug = m["slug"]
        if slug in by_slug:
            if m.get("status") != by_slug[slug]["status"]:
                m["status"] = by_slug[slug]["status"]
            if slug in cover_updated_slugs:
                m["cover"] = by_slug[slug]["cover"]
    META_JSON.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Bump PWA cache version so mobile App refreshes cover & chapters automatically
    sw_p = WEB_ROOT / "sw.js"
    if sw_p.exists():
        sw_txt = sw_p.read_text(encoding="utf-8")
        sw_txt = re.sub(r"const CACHE_VERSION = '[^']+';", f"const CACHE_VERSION = 'scd-pwa-tet2027-{ver_stamp}';", sw_txt)
        sw_p.write_text(sw_txt, encoding="utf-8")
    for hf in ("index.html", "read.html", "quiz-gu-truyen.html"):
        hp = WEB_ROOT / hf
        if hp.exists():
            ht = hp.read_text(encoding="utf-8")
            ht = re.sub(r"v202\d{8,10}", ver_stamp, ht)
            hp.write_text(ht, encoding="utf-8")

    print(f"[SCHEDULE SYNC] Updated aired chapters, covers ({sorted(cover_updated_slugs)}) & PWA={ver_stamp}!")
else:
    print("[SCHEDULE SYNC] No catalog changes needed right now.")
