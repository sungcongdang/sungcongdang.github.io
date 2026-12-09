#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Script chạy bởi GitHub Actions lúc 09:00 sáng (giờ Việt Nam, 02:00 UTC) hàng ngày:
Đồng bộ chapterCount và status tĩnh trong catalog.json / catalog.js theo lịch scheduleParts đã đến giờ.
"""

import json
import pathlib
from datetime import datetime, timezone

WEB_ROOT = pathlib.Path(__file__).resolve().parent.parent
CAT_JSON = WEB_ROOT / "data" / "catalog.json"
CAT_JS = WEB_ROOT / "data" / "catalog.js"
META_JSON = WEB_ROOT / "data" / "stories_meta.json"

now_utc = datetime.now(timezone.utc)
cat = json.loads(CAT_JSON.read_text(encoding="utf-8"))
meta = json.loads(META_JSON.read_text(encoding="utf-8"))
changed = False

for s in cat.get("stories", []):
    parts = s.get("scheduleParts")
    if not parts:
        continue
    aired_max = 0
    for p in parts:
        dt = datetime.fromisoformat(p["airAt"])
        if now_utc >= dt.astimezone(timezone.utc):
            aired_max = max(aired_max, int(p["toChapter"]))
    if aired_max > 0 and s.get("chapterCount") != aired_max:
        s["chapterCount"] = aired_max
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

    # Sync status to stories_meta.json if completed
    status_by_slug = {x["slug"]: x["status"] for x in cat["stories"]}
    for m in meta:
        if m["slug"] in status_by_slug and m.get("status") != status_by_slug[m["slug"]]:
            m["status"] = status_by_slug[m["slug"]]
    META_JSON.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    print("[SCHEDULE SYNC] Updated aired chapters & status!")
else:
    print("[SCHEDULE SYNC] No catalog changes needed right now.")
