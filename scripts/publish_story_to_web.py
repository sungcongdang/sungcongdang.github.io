#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
================================================================================
CÔNG CỤ XUẤT BẢN TRUYỆN LÊN WEB & APP PWA ĐA NỀN TẢNG (publish_story_to_web.py)
Phiên bản Python 3.12 chuẩn chạy mượt 100% trên cả Điện thoại (Cloud Linux) & PC Windows!
Thay thế trực tiếp cho scripts/publish_story_to_web.ps1 (.NET / System.Drawing).
================================================================================

Tính năng chuẩn 1:1 với publish_story_to_web.ps1 (+ nâng cấp thêm):
1. Nén ảnh bìa / Mockup 1:1 về chuẩn 800x800 JPG chất lượng cao (quality=85, subsampling=0)
   bằng Pillow (tự center-crop vuông 1:1 nếu ảnh đầu vào chưa vuông để không bao giờ bị méo hình!).
2. Đọc danh sách chương từ JSON (`[{title, paragraphs/body, wpUrl}]`) hoặc tách tự động từ file `.txt` / `.docx`.
3. Mã hóa chương khóa pass bằng thuật toán `ScdCipher.EncryptV2` (`v2:` FNV-1a + xorshift32 với salt `slug::idx`),
   tương thích tuyệt đối 100% với bộ giải mã trong `read.html` và `story_crosscheck_auditor.py`!
   Hỗ trợ cả `--lock-from-chapter N` lẫn `--lock-chapters "18, 25-27"`.
4. Xuất đồng thời `data/stories/<slug>.json` + `data/stories/<slug>.js`, cập nhật `data/stories_meta.json`
   (bảo toàn `airAt`, `completedAt`, `completedAirAt`, `scheduleParts`), và build lại `data/catalog.json` + `data/catalog.js`.
5. Tự động bump phiên bản PWA Service Worker (`sw.js`) và query string cache-busting trong
   `index.html`, `read.html`, `quiz-gu-truyen.html` theo múi giờ Việt Nam (UTC+7).
6. Tùy chọn `--push-github` tự động `git add -A`, `git commit` và `git push origin main`.

Ví dụ sử dụng:
  python3 scripts/publish_story_to_web.py \
    --slug "ten-truyen" \
    --title "Tên truyện" \
    --author "Tác giả" \
    --tags "Nguyên sang, Đam mỹ, Hiện đại, HE" \
    --warning "Thụ khiết, sủng công, tuyệt đối không phản công, không hỗ công." \
    --synopsis "Văn án..." \
    --wp-url "https://rockefeller1310.wordpress.com/..." \
    --cover-source "/tmp/mockup_1x1.png" \
    --chapters-json "/tmp/chapters.json" \
    --password "congkhongdangsungcongdang" \
    --lock-from-chapter 10 \
    --push-github
"""

from __future__ import annotations

import argparse
import base64
import json
import re
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

VN_TZ = timezone(timedelta(hours=7))

CH_HEADER_RE = re.compile(
    r"^(?:Chương|CHƯƠNG)\s+\d+(?:\s*[:.\-–—].*)?$|"
    r"^(?:Phiên\s*ngoại|PHIÊN\s*NGOẠI|Ngoại\s*truyện|NGOẠI\s*TRUYỆN|Mở\s*đầu|Lời\s*mở\s*đầu|Vĩ\s*thanh|VĨ\s*THANH)(?:\s+\d+)?(?:\s*[:.\-–—].*)?$"
)


def encrypt_v2(plain_text: str, key: str, salt: str) -> str:
    """Khớp 100% từng byte với C# ScdCipher.EncryptV2 và JS xorDecode trong read.html."""
    data = ("SCD_OK::" + plain_text).encode("utf-8")
    seed_bytes = (key + "::" + (salt or "")).encode("utf-8")
    h1 = 0x811C9DC5
    h2 = 0x9E3779B9
    for b in seed_bytes:
        h1 = ((h1 ^ b) * 0x01000193) & 0xFFFFFFFF
        h2 = ((h2 ^ b) * 0x85EBCA6B) & 0xFFFFFFFF
    x = (h1 ^ (h2 >> 1)) & 0xFFFFFFFF
    if x == 0:
        x = 0x6D2B79F5
    enc = bytearray(len(data))
    for i, byte_val in enumerate(data):
        x = (x ^ ((x << 13) & 0xFFFFFFFF)) & 0xFFFFFFFF
        x = (x ^ (x >> 17)) & 0xFFFFFFFF
        x = (x ^ ((x << 5) & 0xFFFFFFFF)) & 0xFFFFFFFF
        enc[i] = byte_val ^ (x & 0xFF)
    return "v2:" + base64.b64encode(bytes(enc)).decode("ascii")


def decrypt_v2(b64: str, key: str, salt: str) -> str | None:
    """Hàm kiểm chứng giải mã ngược ngay lúc đóng gói để đảm bảo 0% lỗi mã hóa."""
    if not b64.startswith("v2:"):
        return None
    raw = base64.b64decode(b64[3:])
    seed_bytes = (key + "::" + (salt or "")).encode("utf-8")
    h1 = 0x811C9DC5
    h2 = 0x9E3779B9
    for b in seed_bytes:
        h1 = ((h1 ^ b) * 0x01000193) & 0xFFFFFFFF
        h2 = ((h2 ^ b) * 0x85EBCA6B) & 0xFFFFFFFF
    x = (h1 ^ (h2 >> 1)) & 0xFFFFFFFF
    if x == 0:
        x = 0x6D2B79F5
    out = bytearray(len(raw))
    for i, byte_val in enumerate(raw):
        x = (x ^ ((x << 13) & 0xFFFFFFFF)) & 0xFFFFFFFF
        x = (x ^ (x >> 17)) & 0xFFFFFFFF
        x = (x ^ ((x << 5) & 0xFFFFFFFF)) & 0xFFFFFFFF
        out[i] = byte_val ^ (x & 0xFF)
    txt = out.decode("utf-8", errors="strict")
    return txt[8:] if txt.startswith("SCD_OK::") else None


def parse_lock_spec(spec: str) -> set[int]:
    """Phân tích chuỗi '18, 25-27' thành tập hợp số thứ tự chương cần khóa."""
    res: set[int] = set()
    for part in (spec or "").split(","):
        p = part.strip()
        if not p:
            continue
        if "-" in p:
            a_str, b_str = p.split("-", 1)
            if a_str.strip().isdigit() and b_str.strip().isdigit():
                a, b = int(a_str.strip()), int(b_str.strip())
                if 1 <= a <= b:
                    res.update(range(a, b + 1))
        elif p.isdigit():
            n = int(p)
            if n >= 1:
                res.add(n)
    return res


def compress_cover_800(src_path: Path, dst_path: Path) -> None:
    """Nén ảnh bìa về 800x800 JPG chuẩn nhẹ (~120-260 KB), center-crop vuông 1:1 nếu lệch tỷ lệ."""
    from PIL import Image, ImageOps

    dst_path.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src_path) as im:
        im = ImageOps.exif_transpose(im)
        if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
            bg = Image.new("RGB", im.size, (255, 246, 250))
            rgba = im.convert("RGBA")
            bg.paste(rgba, mask=rgba.split()[3])
            im = bg
        else:
            im = im.convert("RGB")

        w, h = im.size
        if w != h:
            side = min(w, h)
            left = (w - side) // 2
            top = (h - side) // 2
            im = im.crop((left, top, left + side, top + side))

        if im.size != (800, 800):
            im = im.resize((800, 800), Image.Resampling.LANCZOS)

        im.save(dst_path, format="JPEG", quality=85, optimize=True, progressive=True)


def load_chapters_from_text_or_docx(path: Path) -> list[dict]:
    """Đọc file .txt hoặc .docx tiếng Việt và tự động tách chương sạch sẽ."""
    if path.suffix.lower() == ".docx":
        import docx

        doc = docx.Document(str(path))
        lines = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]
    else:
        raw = path.read_text(encoding="utf-8-sig")
        lines = [ln.strip() for ln in raw.splitlines() if ln.strip()]

    chapters: list[dict] = []
    cur_title: str | None = None
    cur_paras: list[str] = []
    for ln in lines:
        if len(ln) < 110 and CH_HEADER_RE.match(ln):
            if cur_title is not None and cur_paras:
                chapters.append({"title": cur_title, "paragraphs": cur_paras})
                cur_paras = []
            cur_title = ln
        else:
            if cur_title is None:
                cur_title = "Chương 1"
            cur_paras.append(ln)
    if cur_title is not None and cur_paras:
        chapters.append({"title": cur_title, "paragraphs": cur_paras})
    return chapters


def write_json_and_js(json_path: Path, js_path: Path, js_prefix: str, obj: dict) -> None:
    json_str = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    safe_json = json_str.replace("</script", "<\\/script").replace("</SCRIPT", "<\\/SCRIPT")
    json_path.parent.mkdir(parents=True, exist_ok=True)
    json_path.write_text(json_str, encoding="utf-8")
    js_path.write_text(f"{js_prefix}{safe_json};\n", encoding="utf-8")


def parse_tags(raw_tags: list[str]) -> list[str]:
    out: list[str] = []
    for item in raw_tags:
        for part in item.split(","):
            t = part.strip()
            if t and t not in out:
                out.append(t)
    return out or ["Chủ công", "Sủng công"]


def main() -> int:
    ap = argparse.ArgumentParser(description="Xuất bản truyện lên Web & App Sủng Công Đảng (Đa nền tảng Python)")
    ap.add_argument("--slug", required=True)
    ap.add_argument("--title", required=True)
    ap.add_argument("--author", required=True)
    ap.add_argument("--status", default="hoan-thanh", choices=["hoan-thanh", "dang-tien-hanh"])
    ap.add_argument("--length", default="trung-thien", choices=["doan-van", "trung-thien", "truong-thien"])
    ap.add_argument("--is-original", action="store_true", default=False)
    ap.add_argument("--tags", nargs="+", default=["Chủ công, Sủng công"], help="Danh sách tag (cách bằng dấu phẩy)")
    ap.add_argument("--warning", default="")
    ap.add_argument("--synopsis", default="")
    ap.add_argument("--wp-url", default="https://rockefeller1310.wordpress.com/")
    ap.add_argument("--cover-source", default="", help="Đường dẫn ảnh bìa / Mockup 1:1 nguồn (.png/.jpg)")
    src_grp = ap.add_mutually_exclusive_group(required=True)
    src_grp.add_argument("--chapters-json", help="Đường dẫn file JSON danh sách chương [{title, paragraphs/body, wpUrl}]")
    src_grp.add_argument("--chapters-txt", help="Đường dẫn file .txt hoặc .docx tự động tách chương")
    ap.add_argument("--password", default="congkhongdangsungcongdang", help="Để chuỗi rỗng '' nếu mở tự do 100%")
    ap.add_argument("--lock-from-chapter", type=int, default=0, help="Khóa từ chương N trở đi (0 = không khóa theo ngưỡng này)")
    ap.add_argument("--lock-chapters", default="", help="Khóa chính xác danh sách chương, vd: '18, 25-27'")
    ap.add_argument("--air-at", default="")
    ap.add_argument("--completed-at", default="")
    ap.add_argument("--completed-air-at", default="")
    ap.add_argument("--schedule-parts-json", default="", help="Chuỗi JSON hoặc đường dẫn file JSON cho scheduleParts")
    ap.add_argument("--push-github", action="store_true", help="Tự động git commit & push lên origin/main")
    ap.add_argument("--dry-run", action="store_true", help="Chạy kiểm thử mã hóa & dữ liệu mà không ghi đè catalog")

    args = ap.parse_args()

    web_root = Path(__file__).resolve().parent.parent
    data_dir = web_root / "data"
    stories_dir = data_dir / "stories"
    covers_dir = web_root / "assets" / "covers"
    meta_path = data_dir / "stories_meta.json"
    cat_json_path = data_dir / "catalog.json"
    cat_js_path = data_dir / "catalog.js"

    slug = args.slug.strip()
    tags = parse_tags(args.tags)
    now_vn = datetime.now(VN_TZ)

    # 1. Xử lý ảnh bìa 800x800 JPG
    cover_rel = f"assets/covers/{slug}.jpg"
    if args.cover_source:
        cov_src = Path(args.cover_source).expanduser().resolve()
        if not cov_src.exists():
            print(f"[ERR] Không tìm thấy file ảnh bìa nguồn: {cov_src}", file=sys.stderr)
            return 1
        if not args.dry_run:
            compress_cover_800(cov_src, covers_dir / f"{slug}.jpg")

    # 2. Đọc danh sách chương & mã hóa v2
    if args.chapters_json:
        ch_path = Path(args.chapters_json).expanduser().resolve()
        raw_chaps = json.loads(ch_path.read_text(encoding="utf-8-sig"))
    else:
        ch_path = Path(args.chapters_txt).expanduser().resolve()
        raw_chaps = load_chapters_from_text_or_docx(ch_path)

    if not raw_chaps:
        print("[ERR] Danh sách chương rỗng!", file=sys.stderr)
        return 1

    explicit_lock_set = parse_lock_spec(args.lock_chapters)
    out_chaps: list[dict] = []
    locked_count = 0

    for idx, ch in enumerate(raw_chaps, 1):
        ch_title = str(ch.get("title") or f"Chương {idx}").strip()
        ch_url = str(ch.get("wpUrl") or args.wp_url).strip()
        paras: list[str] = []
        if ch.get("paragraphs"):
            paras = [str(p).strip() for p in ch["paragraphs"] if str(p).strip()]
        elif ch.get("body"):
            body_norm = str(ch["body"]).replace("\r\n", "\n")
            paras = [ln.strip() for ln in re.split(r"\n+", body_norm) if ln.strip()]

        should_lock = False
        if args.password:
            if explicit_lock_set and idx in explicit_lock_set:
                should_lock = True
            elif args.lock_from_chapter and args.lock_from_chapter > 0 and idx >= args.lock_from_chapter:
                should_lock = True

        if should_lock:
            locked_count += 1
            plain_joined = "\n".join(paras)
            salt = f"{slug}::{idx}"
            cipher = encrypt_v2(plain_joined, args.password, salt)
            # Tự kiểm chứng giải mã ngược 100%
            if decrypt_v2(cipher, args.password, salt) != plain_joined:
                raise RuntimeError(f"Lỗi kiểm chứng giải mã v2 tại chương {idx}!")
            out_chaps.append(
                {
                    "id": idx,
                    "title": ch_title,
                    "paragraphs": [],
                    "cipher": cipher,
                    "wpUrl": ch_url,
                    "locked": True,
                }
            )
        else:
            out_chaps.append(
                {
                    "id": idx,
                    "title": ch_title,
                    "paragraphs": paras,
                    "wpUrl": ch_url,
                    "locked": False,
                }
            )

    story_obj = {
        "slug": slug,
        "title": args.title,
        "author": args.author,
        "status": args.status,
        "length": args.length,
        "isOriginal": bool(args.is_original),
        "tags": tags,
        "warning": args.warning,
        "cover": cover_rel,
        "synopsis": args.synopsis,
        "wpUrl": args.wp_url,
        "lockedCount": locked_count,
        "updatedAt": now_vn.strftime("%Y-%m-%d"),
        "chapters": out_chaps,
    }

    if args.dry_run:
        print(
            f"[DRY-RUN OK] {slug}: {len(out_chaps)} chương, khóa v2={locked_count} chương, giải mã đối chứng khớp 100%!"
        )
        return 0

    write_json_and_js(
        stories_dir / f"{slug}.json",
        stories_dir / f"{slug}.js",
        f'window.SCD_STORIES=window.SCD_STORIES||{{}};window.SCD_STORIES["{slug}"]=',
        story_obj,
    )

    # 3. Upsert vào stories_meta.json & build lại catalog.json / catalog.js
    existing_meta: list[dict] = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else []
    prev_meta_item = next((m for m in existing_meta if m.get("slug") == slug), None)

    if prev_meta_item and prev_meta_item.get("cover") and not args.cover_source:
        cover_rel = str(prev_meta_item["cover"])

    eff_air_at = args.air_at or (str(prev_meta_item.get("airAt") or "") if prev_meta_item else "")
    eff_comp_at = (
        args.completed_at
        or (str(prev_meta_item.get("completedAt") or "") if prev_meta_item else "")
        or now_vn.strftime("%Y-%m-%d")
    )
    eff_comp_air_at = args.completed_air_at or (
        str(prev_meta_item.get("completedAirAt") or "") if prev_meta_item else ""
    )

    sched_parts = None
    if args.schedule_parts_json:
        sp_arg = args.schedule_parts_json.strip()
        sp_path = Path(sp_arg)
        sched_parts = json.loads(sp_path.read_text(encoding="utf-8")) if sp_path.exists() else json.loads(sp_arg)
    elif prev_meta_item and prev_meta_item.get("scheduleParts"):
        sched_parts = prev_meta_item["scheduleParts"]

    new_meta_entry: dict = {
        "slug": slug,
        "title": args.title,
        "author": args.author,
        "status": args.status,
        "length": args.length,
        "isOriginal": bool(args.is_original),
        "tags": tags,
        "warning": args.warning,
        "cover": cover_rel,
        "synopsis": args.synopsis,
        "wpUrl": args.wp_url,
        "sourceType": "",
        "sourcePath": "",
        "completedAt": eff_comp_at,
    }
    if eff_air_at:
        new_meta_entry["airAt"] = eff_air_at
    if eff_comp_air_at:
        new_meta_entry["completedAirAt"] = eff_comp_air_at
    if sched_parts:
        new_meta_entry["scheduleParts"] = sched_parts

    final_meta = [new_meta_entry] + [m for m in existing_meta if m.get("slug") != slug]
    meta_path.write_text(json.dumps(final_meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    cat_items: list[dict] = []
    tot_stories = 0
    tot_chaps = 0
    tot_locked = 0

    for m in final_meta:
        s = str(m["slug"])
        sf = stories_dir / f"{s}.json"
        ch_cnt = 0
        lk_cnt = 0
        has_loc = False
        if sf.exists():
            so = json.loads(sf.read_text(encoding="utf-8"))
            ch_list = so.get("chapters") or []
            ch_cnt = len(ch_list)
            lk_cnt = (
                int(so["lockedCount"])
                if "lockedCount" in so and so["lockedCount"] is not None
                else sum(1 for c in ch_list if c.get("locked"))
            )
            has_loc = ch_cnt > 0

        # Nếu bộ truyện có scheduleParts, tính đúng số chương đã đến giờ lên sóng cho catalog
        parts = m.get("scheduleParts")
        visible_ch_cnt = ch_cnt
        if parts and has_loc:
            aired_max = 0
            for p in parts:
                dt = datetime.fromisoformat(p["airAt"])
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=VN_TZ)
                if now_vn >= dt.astimezone(VN_TZ):
                    aired_max = max(aired_max, int(p["toChapter"]))
            if aired_max > 0:
                visible_ch_cnt = min(ch_cnt, aired_max)

        if has_loc:
            tot_stories += 1
            tot_chaps += visible_ch_cnt
            tot_locked += lk_cnt

        entry_obj: dict = {
            "slug": s,
            "title": str(m.get("title") or ""),
            "author": str(m.get("author") or ""),
            "status": str(m.get("status") or "hoan-thanh"),
            "length": str(m.get("length") or "trung-thien"),
            "isOriginal": bool(m.get("isOriginal", False)),
            "tags": list(m.get("tags") or []),
            "warning": str(m.get("warning") or ""),
            "cover": str(m.get("cover") or f"assets/covers/{s}.jpg"),
            "synopsis": str(m.get("synopsis") or ""),
            "wpUrl": str(m.get("wpUrl") or ""),
            "chapterCount": visible_ch_cnt,
            "lockedCount": lk_cnt,
            "hasLocal": has_loc,
        }
        for opt_key in ("airAt", "completedAirAt", "completedAt", "scheduleParts"):
            if m.get(opt_key):
                entry_obj[opt_key] = m[opt_key]
        cat_items.append(entry_obj)

    prev_cat = json.loads(cat_json_path.read_text(encoding="utf-8")) if cat_json_path.exists() else {}
    gh_home = str(prev_cat.get("githubHome") or "https://sungcongdang.github.io/")

    cat_payload = {
        "siteName": "Công Khống Đảng – Sủng Công Đảng",
        "owner": "Nguyễn Anh",
        "wpHome": "https://rockefeller1310.wordpress.com/",
        "githubHome": gh_home,
        "wpPassword": "https://rockefeller1310.wordpress.com/password/",
        "youtubeAudio": "https://www.youtube.com/@SungCongAudio",
        "fanpageFb": "https://www.facebook.com/C%C3%B4ng-Kh%E1%BB%91ng-%C4%90%E1%BA%A3ng-S%E1%BB%A7ng-C%C3%B4ng-%C4%90%E1%BA%A3ng-411596689207359/",
        "generatedAt": now_vn.strftime("%Y-%m-%d %H:%M"),
        "totalStories": len(cat_items),
        "readableStories": tot_stories,
        "totalChapters": tot_chaps,
        "totalLocked": tot_locked,
        "stories": cat_items,
    }
    write_json_and_js(cat_json_path, cat_js_path, "window.SCD_CATALOG=", cat_payload)

    # 4. Bump PWA Service Worker & HTML cache-busting query strings
    ver_stamp = "v" + now_vn.strftime("%Y%m%d%H%M")
    sw_path = web_root / "sw.js"
    if sw_path.exists():
        sw_txt = sw_path.read_text(encoding="utf-8")
        sw_txt = re.sub(
            r"const CACHE_VERSION = '[^']+';",
            f"const CACHE_VERSION = 'scd-pwa-tet2027-{ver_stamp}';",
            sw_txt,
        )
        sw_path.write_text(sw_txt, encoding="utf-8")

    for hf in ("index.html", "read.html", "quiz-gu-truyen.html"):
        hp = web_root / hf
        if hp.exists():
            ht = hp.read_text(encoding="utf-8")
            ht = re.sub(r'data/catalog\.js(?=\?v=|["\'])(\?v=[^"\']+)?', f"data/catalog.js?v={ver_stamp}", ht)
            ht = re.sub(r"var APP_BUILD = '[^']+';", f"var APP_BUILD = '{ver_stamp}';", ht)
            ht = re.sub(r"\.js\?v=v?202\d[0-9a-zA-Z]+", f".js?v={ver_stamp}", ht)
            ht = re.sub(r"\.css\?v=v?202\d[0-9a-zA-Z]+", f".css?v={ver_stamp}", ht)
            ht = re.sub(r"(?<!catalog)\.json\?v=v?202\d[0-9a-zA-Z]+", f".json?v={ver_stamp}", ht)
            hp.write_text(ht, encoding="utf-8")

    print(
        f"[WEB & APP OK] {slug} ({len(out_chaps)} chapters, {locked_count} encrypted v2, PWA={ver_stamp}) "
        f"-> Total {tot_stories} stories / {tot_chaps} chapters."
    )

    # 5. Auto git commit & push nếu có --push-github
    if args.push_github and (web_root / ".git").exists():
        subprocess.run(["git", "add", "-A"], cwd=web_root, check=True)
        diff = subprocess.run(["git", "status", "--porcelain"], cwd=web_root, capture_output=True, text=True).stdout.strip()
        if diff:
            subprocess.run(
                ["git", "commit", "-m", f"Update library: {args.title} ({len(out_chaps)} parts)"],
                cwd=web_root,
                check=True,
            )
            subprocess.run(["git", "push", "origin", "main"], cwd=web_root, check=True)
            print("[GITHUB PAGES OK] Pushed to origin/main!")
        else:
            print("[GITHUB PAGES] No changes to push.")

    return 0


if __name__ == "__main__":
    sys.exit(main())
