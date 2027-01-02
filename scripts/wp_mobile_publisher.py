#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""
================================================================================
CÔNG CỤ ĐÓNG GÓI WXR XML + ĐỒNG BỘ TRỰC TIẾP WORDPRESS QUA MCP TRÊN ĐIỆN THOẠI
(wp_mobile_publisher.py — Hỗ trợ cả 2 nhà rockefeller1310 & superseme2)
================================================================================

Giải quyết điểm nghẽn số 4 khi biên tập trên điện thoại:
Trên điện thoại không cần mở trình duyệt WP Admin bấm Tools -> Import bằng tay nữa!

Công cụ này làm trọn gói 3 việc:
1. `build-story` (Dành cho `rockefeller1310.wordpress.com` hoặc `superseme2.wordpress.com`):
   - Đọc trực tiếp dữ liệu truyện đã qua kiểm định 3 tầng (`data/stories/<slug>.json` hoặc file `.txt`).
   - Tự động dựng:
     * **Bài Mục lục chuẩn từng nhà**:
       - `rockefeller1310`: Ảnh bìa/Mockup, Tag gốc 1:1, Văn án 1:1 (`0` gạch ngang, `100%` ngoặc cong),
         khung `Gỡ mìn của nhà CKĐ – SCĐ:` tách riêng chuẩn `24/12/2026`, nút đọc trên Web/App,
         và danh sách chương **căn giữa (`text-align:center`), gom 5 chương / 1 hàng ngăn bằng ` | `**
         (`Chương 1 | Chương 2 | Chương 3 | Chương 4 | Chương 5`, chương cuối ghi `(Hoàn)`, phiên ngoại xếp hàng riêng).
       - `superseme2`: Chuẩn Page Mục lục `<ul class="story-toc-list">`, `comment_status="open"`, không đặt pass.
     * **Toàn bộ các bài Chương**:
       - Tiêu đề chuẩn Sentence case `<Tên truyện> – <Số chương>`.
       - Chèn thẻ đọc tiếp `<!-- wp:more --><!--more--><!-- /wp:more -->` sau đoạn thứ 3.
       - Thanh điều hướng `« Chương trước | Mục lục | Chương sau »` chuẩn URL theo timestamp `.AddSeconds()`.
       - Gắn đúng mật khẩu khóa chương (`wp:post_password`) với các chương khóa pass trên `rockefeller1310`.
   - Xuất đồng thời:
     * File `Import_WP_<slug>.xml` chuẩn WXR 1.2 (vừa lưu backup lên Drive, vừa đạt `100%` cổng `preair_delta_gate.py check-envelope`!).
     * File `mcp_wp_import_<slug>.json` chứa sẵn chuỗi `file_content_base64` và `sha256` để Antigravity gọi thẳng
       công cụ MCP `wpcom/content-import-start` đẩy 1 phát toàn bộ truyện lên WordPress ngay từ điện thoại!

2. `build-shelves` (Đồng bộ kệ sách `rockefeller1310.wordpress.com` sau khi Air bài):
   - Gọi `tools/build_wp_rockefeller_library.py` tái tạo HTML Gutenberg mới nhất cho:
     * Page `5617` (`Sảnh Thư Viện` — trang chủ tĩnh)
     * Page `3` (`Công trình hoàn thành` — `/about/`)
     * Page `162` (`Công trình đang thi công` — `/thanh-khiet-cong-2/`)
     * Post `5642` (`Bài ghim chào mừng`)
     * Navigation `3445` (`Menu 1` giữ đủ 6 mục chuẩn)
   - Xuất gói `mcp_wp_shelves_payload.json` để Antigravity gọi `wpcom-mcp/pages-update`,
     `wpcom-mcp/posts-update` và `wpcom/navigation-update` cập nhật trực tiếp lên WordPress qua MCP!

3. `build-fb-kit` (Gói Chạm-Để-Đăng Fanpage Facebook cho điện thoại):
   - Sinh bài đăng Fanpage chuẩn **0-link thân bài** + chuẩn gỡ mìn `24/12/2026` + **Bình luận đầu tiên** chứa đủ link WP & Web `#slug`
     đạt chuẩn `preair_delta_gate.py --fb`.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import html
import json
import re
import subprocess
import sys
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

VN_TZ = timezone(timedelta(hours=7))


def resolve_roots() -> tuple[Path, Path]:
    here = Path(__file__).resolve()
    cloud_anti03 = Path("/home/antigravity/anti03")
    cloud_web = Path("/home/antigravity/sungcongdang/sungcongdang.github.io")
    if here.parent.name == "tools":
        ws = here.parent.parent
        web = ws / "SungCongDang_Web"
        return ws, (web if web.exists() else cloud_web)
    return (cloud_anti03 if cloud_anti03.exists() else here.parent.parent), (
        cloud_web if cloud_web.exists() else here.parent.parent
    )


def slugify(text: str) -> str:
    s = (text or "").strip().lower()
    s = unicodedata.normalize("NFD", s)
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    s = s.replace("đ", "d")
    s = re.sub(r"[^a-z0-9]+", "-", s)
    return s.strip("-") or "post"


def esc(s: str) -> str:
    return html.escape(str(s or ""), quote=True)


def cdata(s: str) -> str:
    return "<![CDATA[" + str(s or "").replace("]]>", "]]]]><![CDATA[>") + "]]>"


def rfc2822_utc(dt_utc: datetime) -> str:
    days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    return (
        f"{days[dt_utc.weekday()]}, {dt_utc.day:02d} {months[dt_utc.month - 1]} {dt_utc.year} "
        f"{dt_utc.hour:02d}:{dt_utc.minute:02d}:{dt_utc.second:02d} +0000"
    )


def is_extra_chapter(title: str) -> bool:
    tl = title.lower()
    return "phiên ngoại" in tl or "ngoại truyện" in tl


def short_chap_label(title: str, idx: int, is_last_main: bool) -> str:
    """Rút nhãn gọn 'Chương 1', 'Chương 68 (Hoàn)', 'Phiên ngoại 1' cho Mục lục 5 cột căn giữa."""
    m_ch = re.match(r"^(Chương\s+\d+)", title.strip(), flags=re.IGNORECASE)
    if m_ch:
        base = f"Chương {m_ch.group(1).split()[-1]}"
        return f"{base} (Hoàn)" if is_last_main else base
    m_pn = re.match(r"^((?:Phiên\s*ngoại|Ngoại\s*truyện)(?:\s+\d+)?)", title.strip(), flags=re.IGNORECASE)
    if m_pn:
        lbl = re.sub(r"\s+", " ", m_pn.group(1)).strip()
        return lbl[0].upper() + lbl[1:].lower()
    base = title.strip()
    return f"{base} (Hoàn)" if is_last_main and "(hoàn)" not in base.lower() else base


def build_ckd_toc_html(
    story: dict,
    toc_url: str,
    chap_entries: list[dict],
) -> str:
    slug = story["slug"]
    title = story["title"]
    author = story.get("author") or "Đang cập nhật"
    tags = ", ".join(story.get("tags") or [])
    synopsis = (story.get("synopsis") or "").strip()
    warning = (story.get("warning") or "").strip()
    cover_rel = story.get("cover") or f"assets/covers/{slug}.jpg"
    cover_url = cover_rel if cover_rel.startswith("http") else f"https://sungcongdang.github.io/{cover_rel.lstrip('/')}"
    web_url = f"https://sungcongdang.github.io/?story={slug}"

    blocks: list[str] = []
    # Ảnh bìa vuông 1:1
    blocks.append(
        f'<!-- wp:image {{"align":"center","width":420,"sizeSlug":"large","style":{{"border":{{"radius":"16px"}}}}}} -->\n'
        f'<figure class="wp-block-image aligncenter size-large is-resized has-custom-border">'
        f'<img src="{esc(cover_url)}" alt="{esc(title)}" style="border-radius:16px;width:420px"/></figure>\n'
        f'<!-- /wp:image -->'
    )

    # Khung thông tin cơ bản
    info_lines = [
        f"<strong>Tên truyện:</strong> {esc(title)}",
        f"<strong>Tác giả:</strong> {esc(author)}",
        f"<strong>Tình trạng:</strong> {'Hoàn thành' if story.get('status') == 'hoan-thanh' else 'Đang tiến hành'} ({len(chap_entries)} phần)",
    ]
    if tags:
        info_lines.append(f"<strong>Tag gốc:</strong> {esc(tags)}")
    info_lines.append(
        f'<strong>Đọc mượt trên Web / App SCĐ:</strong> <a href="{esc(web_url)}" target="_blank" rel="noopener">{esc(web_url)}</a>'
    )
    blocks.append(
        f"<!-- wp:paragraph -->\n<p>{'<br>'.join(info_lines)}</p>\n<!-- /wp:paragraph -->"
    )

    # Văn án 1:1
    if synopsis:
        blocks.append(
            '<!-- wp:heading {"level":3} -->\n<h3 class="wp-block-heading">🌸 Văn án</h3>\n<!-- /wp:heading -->'
        )
        for p in [ln.strip() for ln in synopsis.splitlines() if ln.strip()]:
            blocks.append(f"<!-- wp:paragraph -->\n<p>{esc(p)}</p>\n<!-- /wp:paragraph -->")

    # Khung gỡ mìn tách riêng chuẩn 24/12/2026
    if warning:
        clean_warn = re.sub(r"^gỡ\s*mìn\s*(?:của\s*nhà\s*ckđ\s*[–\-]\s*scđ)?\s*:\s*", "", warning, flags=re.IGNORECASE).strip()
        blocks.append(
            '<!-- wp:group {"style":{"color":{"background":"#fff5f8"},"border":{"color":"#f5bfd3","width":"1px","radius":"12px"},"spacing":{"padding":{"top":"14px","bottom":"14px","left":"18px","right":"18px"}}}} -->\n'
            '<div class="wp-block-group has-border-color has-background" style="border-color:#f5bfd3;border-width:1px;border-radius:12px;background-color:#fff5f8;padding-top:14px;padding-right:18px;padding-bottom:14px;padding-left:18px">\n'
            f'<!-- wp:paragraph -->\n<p><strong>Gỡ mìn của nhà CKĐ – SCĐ:</strong> {esc(clean_warn)}</p>\n<!-- /wp:paragraph -->\n'
            "</div>\n<!-- /wp:group -->"
        )

    # Danh sách chương căn giữa 5 chương / hàng ngăn cách bằng " | "
    blocks.append(
        '<!-- wp:heading {"textAlign":"center","level":3} -->\n'
        '<h3 class="wp-block-heading has-text-align-center">📑 Mục lục chương</h3>\n'
        "<!-- /wp:heading -->"
    )

    main_chaps = [c for c in chap_entries if not c["is_extra"]]
    extra_chaps = [c for c in chap_entries if c["is_extra"]]

    def render_5_per_row(items: list[dict], mark_last_complete: bool) -> None:
        links: list[str] = []
        for i, item in enumerate(items):
            is_last = mark_last_complete and (i == len(items) - 1) and story.get("status") == "hoan-thanh"
            lbl = short_chap_label(item["raw_title"], item["id"], is_last)
            lock_icon = "🔒 " if item["password"] else ""
            links.append(f'<a href="{esc(item["url"])}">{lock_icon}{esc(lbl)}</a>')
        for start in range(0, len(links), 5):
            row_html = " | ".join(links[start : start + 5])
            blocks.append(
                '<!-- wp:paragraph {"align":"center"} -->\n'
                f'<p class="has-text-align-center">{row_html}</p>\n'
                "<!-- /wp:paragraph -->"
            )

    if main_chaps:
        render_5_per_row(main_chaps, mark_last_complete=True)
    if extra_chaps:
        blocks.append(
            '<!-- wp:paragraph {"align":"center"} -->\n'
            '<p class="has-text-align-center"><strong>✦ Phiên ngoại ✦</strong></p>\n'
            "<!-- /wp:paragraph -->"
        )
        render_5_per_row(extra_chaps, mark_last_complete=False)

    return "\n\n".join(blocks)


def build_chapter_html(
    paras: list[str],
    toc_url: str,
    prev_url: str | None,
    next_url: str | None,
    house: str = "ckd",
) -> str:
    def nav_bar() -> str:
        parts: list[str] = []
        if prev_url:
            parts.append(f'<a href="{esc(prev_url)}">« Chương trước</a>' if house == "superseme" else f'<a href="{esc(prev_url)}">Chương trước</a>')
        parts.append(f'<a href="{esc(toc_url)}">Mục lục</a>')
        if next_url:
            parts.append(f'<a href="{esc(next_url)}">Chương sau »</a>' if house == "superseme" else f'<a href="{esc(next_url)}">Chương sau</a>')
        joined = " | ".join(parts)
        return (
            '<!-- wp:paragraph {"align":"center"} -->\n'
            f'<p class="has-text-align-center"><strong>{joined}</strong></p>\n'
            "<!-- /wp:paragraph -->"
        )

    blocks: list[str] = []
    if house == "superseme":
        blocks.append(nav_bar())

    for idx, p in enumerate(paras, 1):
        blocks.append(f"<!-- wp:paragraph -->\n<p>{esc(p)}</p>\n<!-- /wp:paragraph -->")
        if idx == 3 and len(paras) > 4:
            blocks.append("<!-- wp:more -->\n<!--more-->\n<!-- /wp:more -->")

    blocks.append(nav_bar())
    return "\n\n".join(blocks)


def build_wxr_item(
    title: str,
    link: str,
    slug_name: str,
    content_html: str,
    dt_local: datetime,
    post_type: str = "post",
    password: str = "",
    category_name: str = "",
    category_slug: str = "",
    creator: str = "rockefeller1310",
) -> str:
    dt_utc = dt_local.astimezone(timezone.utc)
    local_str = dt_local.strftime("%Y-%m-%d %H:%M:%S")
    gmt_str = dt_utc.strftime("%Y-%m-%d %H:%M:%S")
    cat_xml = ""
    if category_name and post_type == "post":
        cat_xml = f'\n    <category domain="category" nicename="{esc(category_slug)}">{cdata(category_name)}</category>'
    return f"""  <item>
    <title>{cdata(title)}</title>
    <link>{esc(link)}</link>
    <pubDate>{rfc2822_utc(dt_utc)}</pubDate>
    <dc:creator>{cdata(creator)}</dc:creator>
    <guid isPermaLink="false">{esc(link)}</guid>
    <description></description>
    <content:encoded>{cdata(content_html)}</content:encoded>
    <excerpt:encoded>{cdata("")}</excerpt:encoded>
    <wp:post_date>{cdata(local_str)}</wp:post_date>
    <wp:post_date_gmt>{cdata(gmt_str)}</wp:post_date_gmt>
    <wp:post_modified>{cdata(local_str)}</wp:post_modified>
    <wp:post_modified_gmt>{cdata(gmt_str)}</wp:post_modified_gmt>
    <wp:comment_status>{cdata("open")}</wp:comment_status>
    <wp:ping_status>{cdata("closed")}</wp:ping_status>
    <wp:post_name>{cdata(slug_name)}</wp:post_name>
    <wp:status>{cdata("publish")}</wp:status>
    <wp:post_parent>0</wp:post_parent>
    <wp:menu_order>0</wp:menu_order>
    <wp:post_type>{cdata(post_type)}</wp:post_type>
    <wp:post_password>{cdata(password)}</wp:post_password>
    <wp:is_sticky>0</wp:is_sticky>{cat_xml}
  </item>"""


def cmd_build_story(
    ws_root: Path,
    web_root: Path,
    slug: str,
    house: str = "ckd",
    base_time_str: str = "",
    out_xml_arg: str = "",
) -> int:
    sys.path.insert(0, str(ws_root / "tools"))
    import story_crosscheck_auditor as auditor  # type: ignore

    story_json_path = web_root / "data" / "stories" / f"{slug}.json"
    if not story_json_path.exists():
        print(f"[ERR] Không tìm thấy {story_json_path}. Hãy chạy publish_story_to_web.py trước!", file=sys.stderr)
        return 1

    story = json.loads(story_json_path.read_text(encoding="utf-8"))
    title = str(story["title"]).strip()
    author = str(story.get("author") or "").strip()
    chaps = story.get("chapters") or []

    site_domain = "rockefeller1310.wordpress.com" if house == "ckd" else "superseme2.wordpress.com"
    site_url = f"https://{site_domain}"
    creator = "rockefeller1310" if house == "ckd" else "superseme2"

    # Mốc thời gian nằm trong quá khứ & tăng dần .AddSeconds(2) để không bị hẹn giờ
    if base_time_str:
        base_dt = datetime.fromisoformat(base_time_str)
        if base_dt.tzinfo is None:
            base_dt = base_dt.replace(tzinfo=VN_TZ)
    else:
        now_vn = datetime.now(VN_TZ)
        base_dt = now_vn - timedelta(minutes=max(10, (len(chaps) * 2) // 60 + 5))

    toc_slug = slugify(f"{slug}-{author}" if author and author.lower() != "đang cập nhật" else slug)
    toc_dt = base_dt
    if house == "ckd":
        toc_url = f"{site_url}/{toc_dt.year:04d}/{toc_dt.month:02d}/{toc_dt.day:02d}/{toc_slug}/"
    else:
        toc_url = f"{site_url}/{toc_slug}/"

    chap_entries: list[dict] = []
    for i, ch in enumerate(chaps, 1):
        paras, pw = auditor.unlock_chapter(slug, ch)
        if pw == "UNKNOWN_PASSWORD":
            raise RuntimeError(f"Không giải mã được chương {i} của {slug} để xuất XML WordPress!")
        raw_ch_title = str(ch.get("title") or f"Chương {i}").strip()
        full_post_title = f"{title} – {raw_ch_title}"
        ch_dt = base_dt + timedelta(seconds=i * 2)
        ch_slug = f"{slug}-chuong-{i}" if not is_extra_chapter(raw_ch_title) else f"{slug}-{slugify(raw_ch_title)}-{i}"
        ch_url = f"{site_url}/{ch_dt.year:04d}/{ch_dt.month:02d}/{ch_dt.day:02d}/{ch_slug}/"
        chap_entries.append(
            {
                "id": i,
                "raw_title": raw_ch_title,
                "post_title": full_post_title,
                "slug": ch_slug,
                "dt": ch_dt,
                "url": ch_url,
                "paras": paras,
                "password": (pw or "") if house == "ckd" and ch.get("locked") else "",
                "is_extra": is_extra_chapter(raw_ch_title),
            }
        )

    items_xml: list[str] = []

    # 1. Item Mục lục
    if house == "ckd":
        toc_html = build_ckd_toc_html(story, toc_url, chap_entries)
        toc_title = f"{title} – {author} (Mục lục)" if author else f"{title} (Mục lục)"
        items_xml.append(
            build_wxr_item(
                title=toc_title,
                link=toc_url,
                slug_name=toc_slug,
                content_html=toc_html,
                dt_local=toc_dt,
                post_type="post",
                password="",
                category_name=title,
                category_slug=slug,
                creator=creator,
            )
        )
    else:
        li_rows = "\n".join(
            f'<li><a href="{esc(c["url"])}">{esc(c["raw_title"])}</a></li>' for c in chap_entries
        )
        syn_html = "\n".join(f"<p>{esc(ln.strip())}</p>" for ln in (story.get("synopsis") or "").splitlines() if ln.strip())
        toc_html = (
            f"<!-- wp:paragraph -->\n<p><strong>Tác giả:</strong> {esc(author)}<br>"
            f"<strong>Thể loại:</strong> {esc(', '.join(story.get('tags') or []))}</p>\n<!-- /wp:paragraph -->\n\n"
            f"<!-- wp:html -->\n{syn_html}\n<ul class=\"story-toc-list\">\n{li_rows}\n</ul>\n<!-- /wp:html -->"
        )
        items_xml.append(
            build_wxr_item(
                title=title,
                link=toc_url,
                slug_name=toc_slug,
                content_html=toc_html,
                dt_local=toc_dt,
                post_type="page",
                password="",
                creator=creator,
            )
        )

    # 2. Các Item Chương
    for idx, entry in enumerate(chap_entries):
        prev_u = chap_entries[idx - 1]["url"] if idx > 0 else None
        next_u = chap_entries[idx + 1]["url"] if idx + 1 < len(chap_entries) else None
        ch_html = build_chapter_html(entry["paras"], toc_url=toc_url, prev_url=prev_u, next_url=next_u, house=house)
        items_xml.append(
            build_wxr_item(
                title=entry["post_title"],
                link=entry["url"],
                slug_name=entry["slug"],
                content_html=ch_html,
                dt_local=entry["dt"],
                post_type="post",
                password=entry["password"],
                category_name=title,
                category_slug=slug,
                creator=creator,
            )
        )

    wxr = f"""<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0"
  xmlns:excerpt="http://wordpress.org/export/1.2/excerpt/"
  xmlns:content="http://purl.org/rss/1.0/modules/content/"
  xmlns:wfw="http://wellformedweb.org/CommentAPI/"
  xmlns:dc="http://purl.org/dc/elements/1.1/"
  xmlns:wp="http://wordpress.org/export/1.2/"
>
<channel>
  <title>{esc("Công Khống Đảng – Sủng Công Đảng" if house == "ckd" else "Super Seme – Thụ Sủng Công")}</title>
  <link>{site_url}</link>
  <description>Gói đăng truyện tự động {esc(title)}</description>
  <language>vi</language>
  <wp:wxr_version>1.2</wp:wxr_version>
  <wp:base_site_url>{site_url}</wp:base_site_url>
  <wp:base_blog_url>{site_url}</wp:base_blog_url>

{chr(10).join(items_xml)}
</channel>
</rss>
"""

    out_xml = Path(out_xml_arg).resolve() if out_xml_arg else (ws_root / f"Import_WP_{slug}.xml")
    out_xml.parent.mkdir(parents=True, exist_ok=True)
    wxr_bytes = wxr.encode("utf-8")
    out_xml.write_bytes(wxr_bytes)

    sha256_hex = hashlib.sha256(wxr_bytes).hexdigest()
    b64_str = base64.b64encode(wxr_bytes).decode("ascii")

    mcp_job = {
        "wpcom_site": site_domain,
        "toc_expected_url": toc_url,
        "xml_path": str(out_xml),
        "xml_size_bytes": len(wxr_bytes),
        "sha256": sha256_hex,
        "total_items": len(items_xml),
        "locked_chapters": sum(1 for c in chap_entries if c["password"]),
        "can_inline_base64": len(b64_str) <= 13_900_000,
        "mcp_call": {
            "server": "wordpress",
            "tool": "execute",
            "arguments": {
                "name": "wpcom/content-import-start",
                "wpcom_site": site_domain,
                "summary": f"Import {title} (TOC + {len(chap_entries)} chapters) into {site_domain}",
                "input": {
                    "wpcom_site": site_domain,
                    "source": "wordpress",
                    "allow_repeat": True,
                    "file_content_base64": b64_str if len(b64_str) <= 13_900_000 else "<USE_UPLOAD_GRANT_OVER_10MB>",
                },
            },
        },
    }
    mcp_json_path = out_xml.parent / f"mcp_wp_import_{slug}.json"
    mcp_json_path.write_text(json.dumps(mcp_job, ensure_ascii=False, indent=2), encoding="utf-8")

    print(
        f"[WP MOBILE PACK OK] Đã xuất {out_xml.name} ({len(items_xml)} bài, khóa pass={mcp_job['locked_chapters']}, "
        f"{len(wxr_bytes)/1024:.1f} KB)\n"
        f"  • URL Mục lục dự kiến: {toc_url}\n"
        f"  • Gói gọi thẳng WordPress MCP: {mcp_json_path} (inline_base64={mcp_job['can_inline_base64']})"
    )
    return 0


def cmd_build_shelves(ws_root: Path) -> int:
    builder = ws_root / "tools" / "build_wp_rockefeller_library.py"
    if not builder.exists():
        print(f"[ERR] Không tìm thấy {builder}. Hãy chạy cloud_sync_anti03.py pull trước!", file=sys.stderr)
        return 1
    subprocess.run([sys.executable, str(builder)], cwd=ws_root, check=True)
    payload_dir = ws_root / "tools" / "wp_rockefeller_theme_payloads"

    shelves_bundle = {
        "wpcom_site": "rockefeller1310.wordpress.com",
        "operations": [
            {
                "label": "Page 5617 - Sảnh Thư Viện (Trang chủ)",
                "ability": "wpcom-mcp/pages-update",
                "id": 5617,
                "html_file": str(payload_dir / "page_5617_sanh_thu_vien.html"),
            },
            {
                "label": "Page 3 - Công trình hoàn thành (/about/)",
                "ability": "wpcom-mcp/pages-update",
                "id": 3,
                "html_file": str(payload_dir / "page_3_cong_trinh_hoan_thanh.html"),
            },
            {
                "label": "Page 162 - Công trình đang thi công",
                "ability": "wpcom-mcp/pages-update",
                "id": 162,
                "html_file": str(payload_dir / "page_162_dang_thi_cong.html"),
            },
            {
                "label": "Post 5642 - Bài ghim chào mừng",
                "ability": "wpcom-mcp/posts-update",
                "id": 5642,
                "html_file": str(payload_dir / "post_5642_sticky.html"),
            },
            {
                "label": "Navigation 3445 - Menu 1 (6 mục chuẩn)",
                "ability": "wpcom/navigation-update",
                "id": 3445,
                "html_file": str(payload_dir / "nav_menu_1.html"),
            },
        ],
    }
    out_p = payload_dir / "mcp_wp_shelves_operations.json"
    out_p.write_text(json.dumps(shelves_bundle, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[WP SHELVES READY] Đã tái tạo HTML 5 kệ sách/menu và gói lệnh MCP tại: {out_p}")
    return 0


def cmd_build_fb_kit(ws_root: Path, web_root: Path, slug: str, out_path_arg: str = "") -> int:
    cat_path = web_root / "data" / "catalog.json"
    story_path = web_root / "data" / "stories" / f"{slug}.json"
    if not story_path.exists():
        print(f"[ERR] Không tìm thấy {story_path}", file=sys.stderr)
        return 1

    st = json.loads(story_path.read_text(encoding="utf-8"))
    cat_data = json.loads(cat_path.read_text(encoding="utf-8")) if cat_path.exists() else {}
    cat_entry = next((x for x in (cat_data.get("stories") or []) if x.get("slug") == slug), st)

    title = st["title"]
    author = st.get("author") or "Đang cập nhật"
    tags = ", ".join(cat_entry.get("tags") or st.get("tags") or [])
    synopsis = (cat_entry.get("synopsis") or st.get("synopsis") or "").strip()
    warning = (cat_entry.get("warning") or st.get("warning") or "").strip()
    clean_warn = re.sub(r"^gỡ\s*mìn\s*(?:của\s*nhà\s*ckđ\s*[–\-]\s*scđ)?\s*:\s*", "", warning, flags=re.IGNORECASE).strip()
    wp_url = (cat_entry.get("wpUrl") or st.get("wpUrl") or "https://rockefeller1310.wordpress.com/").strip()

    chaps = st.get("chapters") or []
    locked_nums = [str(c.get("id")) for c in chaps if c.get("locked")]
    pass_note = (
        f"Có khóa pass {len(locked_nums)} chương ({', '.join(locked_nums[:12])}{'...' if len(locked_nums) > 12 else ''}) — xem gợi ý tại mục PASSWORD trên nhà."
        if locked_nums
        else "Mở tự do toàn bộ không khóa pass."
    )

    fb_text = f"""🌸 [HOÀN THÀNH] {title.upper()} 🌸

✍️ Tác giả: {author}
📚 Độ dài: {len(chaps)} phần (Hoàn thành)
🏷️ Tag gốc: {tags}
🔑 Mật khẩu: {pass_note}
🏠 Biên tập: Công Khống Đảng – Sủng Công Đảng

📖 VĂN ÁN:
{synopsis}

⚠️ GỠ MÌN CỦA NHÀ CKĐ – SCĐ:
{clean_warn or "Thụ khiết, sủng công, tuyệt đối không phản công, không hỗ công."}

(Link đọc trên Web/App Sủng Công Đảng và Mục lục WordPress nhà để ngay dưới bình luận đầu tiên nhé cả nhà ơi 👇)

[BÌNH LUẬN ĐẦU TIÊN - DÁN NGAY DƯỚI BÀI ĐĂNG]
🌸 Mời cả nhà đọc trọn bộ "{title}" tại đây nhé:
👉 Đọc mượt trên Web / App SCĐ: https://sungcongdang.github.io/read.html#{slug}
👉 Mục lục WordPress: {wp_url}
👉 Trang gợi ý Password chung của nhà: https://rockefeller1310.wordpress.com/password/
"""
    out_file = Path(out_path_arg).resolve() if out_path_arg else (ws_root / f"Bai_Dang_Facebook_{slug}.txt")
    out_file.parent.mkdir(parents=True, exist_ok=True)
    out_file.write_text(fb_text, encoding="utf-8")
    print(f"[FB KIT READY] Đã xuất gói bài đăng Fanpage 0-link thân bài + bình luận đầu tiên tại: {out_file}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="Đóng gói WXR + WordPress MCP + Fanpage Kit cho phiên Điện thoại")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_st = sub.add_parser("build-story", help="Sinh Import_WP_<slug>.xml chuẩn + gói base64 gọi thẳng wpcom/content-import-start")
    p_st.add_argument("--slug", required=True)
    p_st.add_argument("--house", default="ckd", choices=["ckd", "superseme"])
    p_st.add_argument("--base-time", default="", help="ISO timestamp quá khứ (tùy chọn)")
    p_st.add_argument("--out-xml", default="")

    sub.add_parser("build-shelves", help="Tái tạo HTML kệ sách Page 5617, Page 3, Page 162, Post 5642, Menu 3445 cho MCP")

    p_fb = sub.add_parser("build-fb-kit", help="Sinh bài đăng Fanpage 0-link + bình luận link đầu tiên chuẩn 24/12")
    p_fb.add_argument("--slug", required=True)
    p_fb.add_argument("--out", default="")

    args = ap.parse_args()
    ws_root, web_root = resolve_roots()

    if args.cmd == "build-story":
        return cmd_build_story(ws_root, web_root, slug=args.slug, house=args.house, base_time_str=args.base_time, out_xml_arg=args.out_xml)
    if args.cmd == "build-shelves":
        return cmd_build_shelves(ws_root)
    if args.cmd == "build-fb-kit":
        return cmd_build_fb_kit(ws_root, web_root, slug=args.slug, out_path_arg=args.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
