#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""
================================================================================
CÔNG CỤ KIỂM CHÉO NGỮ CẢNH TẦNG 2 & PRE-AIR DELTA GATE TRÊN ĐIỆN THOẠI / CLOUD
(run_cloud_crosscheck.py — Thay thế cho run_codex_parallel.ps1 + codex.exe local)
================================================================================

Mục đích:
Khi biên tập trên điện thoại (Cloud Linux VM), không có `codex.exe` cài trên Windows.
Công cụ này thực hiện trọn vẹn Tầng 2 (`Bước 5`) và Vòng Soi Kính Lúp `Delta-Only` (`Bước 6B`)
với đúng chuẩn `jobs_<slug>.json` của `preair_delta_gate.py`:

1. `build-step5-jobs`:
   - Chuẩn bị gói Kiểm Chéo Ngữ Cảnh Độc Lập 100% số chương (Bước 5 — trước khi đóng gói lần đầu)
     từ file `.txt` bản dịch thuần Việt hoặc từ `data/stories/<slug>.json`.
   - Chia thành các batch gọn `10–15` chương/batch đánh tọa độ `[C<số>:Đ<số>]` kèm `glossary/<STT>-<slug>.md`,
     xuất `jobs_<slug>.json` chuẩn tương thích 100% với `preair_delta_gate.py`.

2. `run-openrouter` (Chạy song song đa luồng qua OpenRouter API — 0 tốn credit Antigravity!):
   - Đọc `jobs_<slug>.json` (sinh bởi `build-step5-jobs` hoặc `preair_delta_gate.py build-codex-jobs`).
   - Tự động ghép `promptFile` + nội dung lát cắt `slice_*.txt` và gọi song song model kiểm định độc lập
     (`OPENROUTER_AUDIT_MODEL`, mặc định `deepseek/deepseek-chat-v3-0324` hoặc `openai/gpt-4.1-mini` tùy chọn)
     ở chế độ **100% Read-Only** (không bao giờ tự sửa vào file truyện).
   - Ghi báo cáo Delta từng batch ra `report_*.md` và tổng hợp 1 biên bản duy nhất `SUMMARY_<slug>.md`
     để Antigravity thực hiện Tầng 3 (phẫu thuật chuốt văn & khóa chốt `[PASSED 100%]`).

3. `prepare-subagent-briefs` (Dự phòng khi chưa nạp OpenRouter key hoặc muốn dùng Subagent `research` Read-Only):
   - Xuất sẵn danh sách gói prompt tự thân để Antigravity gọi `invoke_subagent(TypeName="research")`
     (chạy trong sandbox Read-Only độc lập hoàn toàn với context dịch thuật chính) soi song song từng batch!
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions"

SLICE_PATH_RE = re.compile(r"`([^`]*slice_[^`]+\.txt)`")
CH_HEADER_RE = re.compile(
    r"^(?:Chương|CHƯƠNG)\s+\d+(?:\s*[:.\-–—].*)?$|"
    r"^(?:Phiên\s*ngoại|PHIÊN\s*NGOẠI|Ngoại\s*truyện|NGOẠI\s*TRUYỆN|Mở\s*đầu|Lời\s*mở\s*đầu|Vĩ\s*thanh|VĨ\s*THANH)(?:\s+\d+)?(?:\s*[:.\-–—].*)?$"
)


def resolve_anti03_root() -> Path:
    here = Path(__file__).resolve()
    # Nếu đặt trong anti03/tools/ -> parent.parent là anti03
    if here.parent.name == "tools":
        return here.parent.parent
    # Nếu chạy từ sungcongdang.github.io/scripts/ -> ưu tiên /home/antigravity/anti03
    cloud_ws = Path("/home/antigravity/anti03")
    if cloud_ws.exists():
        return cloud_ws
    return here.parent.parent


def load_api_key(ws_root: Path) -> tuple[str, str]:
    key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    model = os.environ.get("OPENROUTER_AUDIT_MODEL", "").strip()
    for env_candidate in (ws_root / ".env", Path("/home/antigravity/.env")):
        if env_candidate.exists():
            for raw_ln in env_candidate.read_text(encoding="utf-8").splitlines():
                ln = raw_ln.strip()
                if not ln or ln.startswith("#") or "=" not in ln:
                    continue
                k, v = ln.split("=", 1)
                k = k.strip()
                v = v.strip().strip('"').strip("'")
                if k == "OPENROUTER_API_KEY" and not key:
                    key = v
                elif k in ("OPENROUTER_AUDIT_MODEL", "OPENROUTER_MODEL") and not model:
                    model = v
    return key, (model or "deepseek/deepseek-chat-v3-0324")


def find_glossary_text(ws_root: Path, slug: str, explicit_glossary: str | None = None) -> str:
    if explicit_glossary:
        gp = Path(explicit_glossary)
        if not gp.is_absolute():
            gp = ws_root / gp
        if gp.exists():
            return gp.read_text(encoding="utf-8")
    g_dir = ws_root / "glossary"
    if g_dir.exists():
        matches = sorted(g_dir.glob(f"*-{slug}*.md"))
        if not matches:
            matches = [p for p in sorted(g_dir.glob("*.md")) if slug in p.stem and p.name.lower() != "index.md"]
        if matches:
            lines = [ln for ln in matches[0].read_text(encoding="utf-8").splitlines() if ln.strip() and not ln.strip().startswith(">")]
            return "\n".join(lines[:110])
    return "(Chưa có file glossary riêng — hãy kiểm tra tính nhất quán ngôi xưng xuyên suốt các đoạn)"


def load_chapters_from_txt(txt_path: Path) -> list[tuple[int, str, list[str]]]:
    raw = txt_path.read_text(encoding="utf-8-sig")
    lines = [ln.strip() for ln in raw.splitlines() if ln.strip()]
    chaps: list[tuple[int, str, list[str]]] = []
    cur_title: str | None = None
    cur_paras: list[str] = []
    idx = 0
    for ln in lines:
        if len(ln) < 110 and CH_HEADER_RE.match(ln):
            if cur_title is not None and cur_paras:
                idx += 1
                chaps.append((idx, cur_title, cur_paras))
                cur_paras = []
            cur_title = ln
        else:
            if cur_title is None:
                cur_title = "Chương 1"
            cur_paras.append(ln)
    if cur_title is not None and cur_paras:
        idx += 1
        chaps.append((idx, cur_title, cur_paras))
    return chaps


def build_step5_jobs(
    ws_root: Path,
    slug: str,
    txt_path: Path | None,
    out_dir: Path,
    batch_chapters: int = 12,
    era: str = "auto",
    glossary_arg: str | None = None,
) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    g_text = find_glossary_text(ws_root, slug, glossary_arg)

    title = slug
    tags: list[str] = []
    decoded_chaps: list[tuple[int, str, list[str]]] = []

    if txt_path and txt_path.exists():
        decoded_chaps = load_chapters_from_txt(txt_path)
        title = txt_path.stem
    else:
        sys.path.insert(0, str(ws_root / "tools"))
        import story_crosscheck_auditor as auditor  # type: ignore

        story_json = ws_root / "SungCongDang_Web" / "data" / "stories" / f"{slug}.json"
        if not story_json.exists():
            raise FileNotFoundError(f"Không tìm thấy file truyện: {story_json}")
        st = json.loads(story_json.read_text(encoding="utf-8"))
        title = str(st.get("title") or slug)
        tags = list(st.get("tags") or [])
        for i, ch in enumerate(st.get("chapters") or [], 1):
            paras, pw = auditor.unlock_chapter(slug, ch)
            if pw == "UNKNOWN_PASSWORD":
                raise RuntimeError(f"Không giải mã được chương {i} của {slug}")
            decoded_chaps.append((i, str(ch.get("title") or f"Chương {i}"), paras))

    ancient_kw = {"cổ trang", "cổ đại", "cổ phong", "giang hồ", "tu chân", "tiên hiệp", "cung đình", "kiếm hiệp"}
    modern_kw = {"hiện đại", "xuyên nhanh", "khoái xuyên", "mạt thế", "tinh tế", "trùng tộc", "abo", "đô thị"}
    is_ancient = era == "ancient" or (
        era == "auto"
        and any(any(k in t.lower() for k in ancient_kw) for t in tags)
        and not any(any(k in t.lower() for k in modern_kw) for t in tags)
    )
    era_label = (
        "CỔ TRANG / CỔ PHONG (cấm từ hiện đại, giây/phút/tuần, tiếng lóng mạng, anh ta/cậu ta/cô ấy)"
        if is_ancient
        else "HIỆN ĐẠI / TINH TẾ / XUYÊN NHANH"
    )

    jobs: list[dict] = []
    for start in range(0, len(decoded_chaps), batch_chapters):
        chunk = decoded_chaps[start : start + batch_chapters]
        c_start, c_end = chunk[0][0], chunk[-1][0]
        batch_id = f"{slug}_step5_ch{c_start:02d}_{c_end:02d}"
        slice_file = out_dir / f"slice_{batch_id}.txt"
        prompt_file = out_dir / f"prompt_{batch_id}.txt"
        out_log = out_dir / f"report_{batch_id}.md"

        buf: list[str] = []
        for c_idx, c_title, paras in chunk:
            buf.append(f"=== [CHƯƠNG {c_idx}: {c_title}] ===")
            for p_idx, p in enumerate(paras, 1):
                buf.append(f"[C{c_idx}:Đ{p_idx}] {p}")
            buf.append("")
        slice_file.write_text("\n".join(buf), encoding="utf-8")

        prompt = f"""Bạn là Giám định viên Kiểm chéo Ngữ cảnh Độc lập Tầng 2 (Read-Only Semantic Cross-Check) của nhà Công Khống Đảng – Sủng Công Đảng.
Chỉ đọc dữ liệu từ file `{slice_file.as_posix()}` (Chương {c_start}–{c_end} của bộ "{title}"). TUYỆT ĐỐI KHÔNG tự ý viết lại chương truyện.

BỐI CẢNH: {era_label}
BẢNG NHÂN XƯNG CHUẨN (BẮT BUỘC KHỚP 100%):
{g_text}

NHIỆM VỤ KIỂM CHÉO TOÀN VĂN 100% SỐ CHƯƠNG (4 HẠNG MỤC BẮT BUỘC):
1. [A-NgôiXưng]: Đại từ ngôi thứ 3 (`anh/hắn/y/cậu/gã`) bị trỏ nhầm người trong câu ẩn chủ ngữ hoặc cảnh >=2 nhân vật nam đứng chung (`tu la tràng`); lệch bảng nhân xưng hoặc trôi đại từ của nhân vật phụ xuất hiện muộn.
2. [B-Thoại]: Lệch vai vế, tuổi tác, mốc quan hệ (trước/sau kết hôn, đang đeo mã giáp giấu thân phận vs đã lộ thân phận, lậm QT "Anh [Tên] + mày/tao/tôi").
3. [C-BốiCảnh]: Từ vựng lệch niên đại ({era_label}), từ convert Hán Việt sượng, lỗi chính tả/dính chữ/lặp chữ vụn.
4. [D-CâuVăn]: Câu lủng củng, tối nghĩa, tự ý thuyết minh phình chữ, hoặc dày đặc hư từ `sự / việc / một cách / những cái / rằng, thì, là, mà`.

ĐỊNH DẠNG BÁO CÁO DELTA SIÊU GỌN:
- Chương sạch 100% KHÔNG viết nhận xét, gộp vào dòng `CLEAN_CHAPTERS` cuối bài.
- Chỉ liệt kê đúng tọa độ có lỗi thực sự (1 dòng/lỗi):
  `[C<số>:Đ<số>] | <A/B/C/D> | "<trích cụm lỗi <=20 chữ>" -> "<gợi ý sửa chuẩn thuần Việt>"`
- Cuối báo cáo ghi đúng 1 dòng: `SUMMARY: read_ch={c_start}-{c_end}, issues=<số lỗi>, CLEAN_CHAPTERS=[...]`.
"""
        prompt_file.write_text(prompt, encoding="utf-8")
        jobs.append(
            {
                "id": batch_id,
                "promptFile": str(prompt_file),
                "sliceFile": str(slice_file),
                "allowDir": str(out_dir),
                "outLog": str(out_log),
            }
        )

    jobs_json = out_dir / f"jobs_{slug}.json"
    jobs_json.write_text(json.dumps(jobs, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[STEP 5 JOBS READY] Đã tạo {len(jobs)} gói Kiểm chéo Tầng 2 tại: {jobs_json}")
    return jobs_json


def resolve_slice_file(job: dict, prompt_text: str) -> Path | None:
    if job.get("sliceFile") and Path(job["sliceFile"]).exists():
        return Path(job["sliceFile"])
    m = SLICE_PATH_RE.search(prompt_text)
    if m and Path(m.group(1)).exists():
        return Path(m.group(1))
    p_file = Path(job["promptFile"])
    guess = p_file.parent / p_file.name.replace("prompt_", "slice_")
    return guess if guess.exists() else None


def call_openrouter_audit_one(job: dict, api_key: str, model: str) -> tuple[str, bool, str]:
    job_id = str(job["id"])
    prompt_path = Path(job["promptFile"])
    out_log = Path(job["outLog"])
    prompt_text = prompt_path.read_text(encoding="utf-8")
    slice_path = resolve_slice_file(job, prompt_text)
    slice_content = slice_path.read_text(encoding="utf-8") if slice_path else ""

    payload = {
        "model": model,
        "temperature": 0.15,
        "max_tokens": 3200,
        "messages": [
            {
                "role": "system",
                "content": (
                    "Bạn là Giám định viên Kiểm chéo Ngữ cảnh Độc lập (Read-Only QA Auditor) cho tiểu thuyết tiếng Việt. "
                    "Chỉ báo cáo chính xác các dòng có lỗi thực sự theo đúng biểu mẫu tọa độ [C<số>:Đ<số>], tuyệt đối không bịa lỗi giả."
                ),
            },
            {
                "role": "user",
                "content": f"{prompt_text}\n\n================ NỘI DUNG VĂN BẢN CẦN SOI KÍNH LÚP ================\n{slice_content}",
            },
        ],
    }
    data_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json; charset=utf-8",
        "HTTP-Referer": "https://sungcongdang.github.io",
        "X-Title": "ANTI_0.3_Cloud_CrossCheck_QA",
    }

    last_err = ""
    for attempt in range(1, 5):
        try:
            req = urllib.request.Request(OPENROUTER_ENDPOINT, data=data_bytes, headers=headers, method="POST")
            with urllib.request.urlopen(req, timeout=180) as resp:
                resp_json = json.loads(resp.read().decode("utf-8"))
                choices = resp_json.get("choices") or []
                if not choices:
                    raise RuntimeError(f"Phản hồi rỗng: {resp_json}")
                content = (choices[0].get("message") or {}).get("content") or ""
                content = re.sub(r"<think>.*?</think>", "", content, flags=re.DOTALL).strip()
                out_log.parent.mkdir(parents=True, exist_ok=True)
                out_log.write_text(content + "\n", encoding="utf-8")
                return job_id, True, content
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", errors="replace")
            last_err = f"HTTP {e.code}: {detail[:280]}"
            time.sleep(3 * attempt)
        except Exception as e:
            last_err = str(e)
            time.sleep(2 * attempt)
    return job_id, False, last_err


def run_jobs_openrouter(jobs_json_path: Path, api_key: str, model: str, max_parallel: int = 4) -> int:
    jobs: list[dict] = json.loads(jobs_json_path.read_text(encoding="utf-8"))
    print(f"[CLOUD CROSS-CHECK] Chạy {len(jobs)} batch song song qua OpenRouter (model={model}, parallel={max_parallel}, 0 credit AGY)...")

    results: dict[str, str] = {}
    failed: list[tuple[str, str]] = []

    with ThreadPoolExecutor(max_workers=max(1, max_parallel)) as ex:
        futs = {ex.submit(call_openrouter_audit_one, j, api_key, model): j["id"] for j in jobs}
        for fut in as_completed(futs):
            jid, ok, msg = fut.result()
            if ok:
                print(f"  [DONE] {jid}")
                results[jid] = msg
            else:
                print(f"  [FAIL] {jid}: {msg}", file=sys.stderr)
                failed.append((jid, msg))

    summary_path = jobs_json_path.parent / "CLOUD_CROSSCHECK_SUMMARY.md"
    merged_lines = [f"# Báo Cáo Kiểm Chéo Ngữ Cảnh Cloud (`{model}`)", ""]
    for j in jobs:
        jid = j["id"]
        merged_lines.append(f"## Batch `{jid}`")
        merged_lines.append(results.get(jid, f"[FAILED] Không chạy được batch này."))
        merged_lines.append("")
    summary_path.write_text("\n".join(merged_lines), encoding="utf-8")
    print(f"[SUMMARY] Đã xuất biên bản tổng hợp tại: {summary_path}")

    if failed:
        return 1
    return 0


def prepare_subagent_briefs(jobs_json_path: Path) -> int:
    """Xuất file hướng dẫn gọn để Antigravity ủy quyền cho subagent `research` (Read-Only) nếu không dùng OpenRouter."""
    jobs: list[dict] = json.loads(jobs_json_path.read_text(encoding="utf-8"))
    manifest_out = []
    for j in jobs:
        p_path = Path(j["promptFile"])
        p_txt = p_path.read_text(encoding="utf-8")
        s_path = resolve_slice_file(j, p_txt)
        manifest_out.append(
            {
                "id": j["id"],
                "subagentType": "research",
                "role": f"Semantic QA {j['id']}",
                "promptFile": str(p_path),
                "sliceFile": str(s_path) if s_path else "",
                "outLog": j["outLog"],
                "instruction": (
                    f"Đọc file hướng dẫn `{p_path}` và file văn bản `{s_path}`. "
                    f"Thực hiện đúng 100% vai Giám định viên Kiểm chéo Ngữ cảnh Read-Only và trả về nguyên văn báo cáo Delta tọa độ [C<số>:Đ<số>]."
                ),
            }
        )
    out_file = jobs_json_path.parent / "subagent_briefs.json"
    out_file.write_text(json.dumps(manifest_out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        f"[SUBAGENT FALLBACK READY] Chưa có OPENROUTER_API_KEY hoặc đang chọn chế độ Subagent.\n"
        f"Đã đóng gói {len(manifest_out)} gói Read-Only Subagent tại: {out_file}\n"
        f"-> Antigravity có thể gọi `invoke_subagent(TypeName='research')` song song trên các gói này!"
    )
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="Kiểm chéo Ngữ cảnh Tầng 2 & Pre-Air Delta Gate trên Cloud/Điện thoại")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_b5 = sub.add_parser("build-step5", help="Sinh gói Kiểm chéo Tầng 2 toàn văn 100% chương (Bước 5)")
    p_b5.add_argument("--slug", required=True)
    p_b5.add_argument("--txt", default="", help="File .txt bản dịch (để trống nếu đọc từ stories/<slug>.json)")
    p_b5.add_argument("--out-dir", required=True)
    p_b5.add_argument("--batch-chapters", type=int, default=12)
    p_b5.add_argument("--era", default="auto", choices=["auto", "ancient", "modern"])
    p_b5.add_argument("--glossary", default="")

    p_run = sub.add_parser("run", help="Thực thi gói jobs_<slug>.json (ưu tiên Codex CLI thật -> OpenRouter -> Subagent Read-Only)")
    p_run.add_argument("--jobs", required=True, help="Đường dẫn tới jobs_<slug>.json")
    p_run.add_argument("--max-parallel", type=int, default=4)
    p_run.add_argument("--model", default="", help="Ghi đè model OpenRouter (mặc định deepseek/deepseek-chat-v3-0324)")
    p_run.add_argument("--engine", default="auto", choices=["auto", "codex", "openrouter", "subagent"])
    p_run.add_argument("--effort", default="medium", choices=["low", "medium", "high", "xhigh"])

    args = ap.parse_args()
    ws_root = resolve_anti03_root()

    if args.cmd == "build-step5":
        txt_p = Path(args.txt).resolve() if args.txt else None
        build_step5_jobs(
            ws_root,
            slug=args.slug,
            txt_path=txt_p,
            out_dir=Path(args.out_dir).resolve(),
            batch_chapters=args.batch_chapters,
            era=args.era,
            glossary_arg=args.glossary or None,
        )
        return 0

    if args.cmd == "run":
        jobs_p = Path(args.jobs).resolve()
        if not jobs_p.exists():
            print(f"[ERR] Không tìm thấy {jobs_p}", file=sys.stderr)
            return 1

        # 1. Ưu tiên số 1: Chạy bằng Codex CLI thật (@openai/codex) nếu đã đăng nhập
        if args.engine in ("auto", "codex"):
            sys.path.insert(0, str(Path(__file__).resolve().parent))
            try:
                import run_codex_parallel as rcp  # type: ignore

                codex_ok, _ = rcp.check_codex_ready()
                if codex_ok:
                    return rcp.run_codex_jobs(
                        jobs_p,
                        max_parallel=args.max_parallel,
                        workspace=ws_root,
                        sandbox="read-only",
                        reasoning_effort=args.effort,
                    )
                elif args.engine == "codex":
                    return rcp.run_codex_jobs(jobs_p, max_parallel=args.max_parallel, workspace=ws_root)
            except Exception as e:
                if args.engine == "codex":
                    print(f"[ERR] Lỗi khởi chạy Codex CLI: {e}", file=sys.stderr)
                    return 1

        # 2. Dự phòng số 2: Chạy qua OpenRouter API
        api_key, default_model = load_api_key(ws_root)
        chosen_model = args.model.strip() or default_model
        if args.engine == "subagent" or (args.engine == "auto" and not api_key):
            return prepare_subagent_briefs(jobs_p)
        if not api_key:
            print("[ERR] Thiếu OPENROUTER_API_KEY để chạy chế độ openrouter!", file=sys.stderr)
            return 1
        return run_jobs_openrouter(jobs_p, api_key=api_key, model=chosen_model, max_parallel=args.max_parallel)

    return 0


if __name__ == "__main__":
    sys.exit(main())
