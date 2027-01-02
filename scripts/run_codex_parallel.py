#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""
================================================================================
CÔNG CỤ CHẠY CODEX CLI SONG SONG TRÊN LINUX / CLOUD / ĐIỆN THOẠI
(run_codex_parallel.py — Bản Python đa nền tảng tương đương 1:1 với run_codex_parallel.ps1)
================================================================================

Hỗ trợ gọi thẳng `@openai/codex` CLI (`codex exec --skip-git-repo-check --ephemeral -s read-only ...`)
đúng chuẩn 100% như trên máy Windows của chị (dùng gói ChatGPT Plus/Pro của chị khi đã `codex login --device-auth`,
0 tốn credit Antigravity, 0 tốn tiền OpenRouter!).
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")


def check_codex_ready() -> tuple[bool, str]:
    exe = shutil.which("codex")
    if not exe:
        return False, "Chưa cài `codex` CLI (`npm install -g @openai/codex`)."
    proc = subprocess.run([exe, "login", "status"], capture_output=True, text=True)
    out = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
    if proc.returncode == 0 and "not logged in" not in out.lower():
        return True, exe
    return False, f"Codex CLI chưa đăng nhập ({out or 'Not logged in'}). Hãy chạy `codex login --device-auth`."


def run_single_codex_job(
    job: dict,
    codex_exe: str,
    workspace: Path,
    sandbox: str,
    default_effort: str,
    temp_dir: Path,
) -> tuple[str, bool, str]:
    jid = str(job["id"])
    prompt_file = Path(job["promptFile"])
    prompt_bytes = prompt_file.read_bytes()
    effort = str(job.get("reasoningEffort") or default_effort)
    allow_dir = str(job.get("allowDir") or "")
    final_out_log = str(job.get("outLog") or "")

    safe_id = "".join(ch if ch.isalnum() or ch in "._-" else "_" for ch in jid)
    temp_out = temp_dir / f"{safe_id}.md"

    cmd = [
        codex_exe,
        "exec",
        "--skip-git-repo-check",
        "--ephemeral",
        "-c",
        f'model_reasoning_effort="{effort}"',
        "-s",
        sandbox,
        "-C",
        str(workspace),
    ]
    if allow_dir:
        cmd.extend(["--add-dir", allow_dir])
    if final_out_log:
        cmd.extend(["-o", str(temp_out)])
    cmd.append("-")

    proc = subprocess.run(cmd, input=prompt_bytes, capture_output=True)
    if temp_out.exists() and final_out_log:
        dest = Path(final_out_log)
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(temp_out, dest)

    if proc.returncode == 0:
        content = temp_out.read_text(encoding="utf-8", errors="replace") if temp_out.exists() else proc.stdout.decode("utf-8", errors="replace")
        return jid, True, content
    err_txt = proc.stderr.decode("utf-8", errors="replace")[-400:]
    return jid, False, f"exit={proc.returncode}: {err_txt}"


def run_codex_jobs(
    jobs_json_path: Path,
    max_parallel: int = 4,
    workspace: Path = Path("/home/antigravity/anti03"),
    sandbox: str = "read-only",
    reasoning_effort: str = "medium",
) -> int:
    ok, info = check_codex_ready()
    if not ok:
        print(f"[CODEX NOT READY] {info}", file=sys.stderr)
        return 2

    codex_exe = info
    jobs: list[dict] = json.loads(jobs_json_path.read_text(encoding="utf-8"))
    print(
        f"Starting {len(jobs)} Real Codex CLI jobs (MaxParallel={max_parallel}, Sandbox={sandbox}, "
        f"Effort={reasoning_effort}, 0 Antigravity credits)..."
    )

    completed = 0
    failed = 0
    results: dict[str, str] = {}

    with tempfile.TemporaryDirectory(prefix="codex_out_") as td:
        temp_dir = Path(td)
        with ThreadPoolExecutor(max_workers=max(1, max_parallel)) as ex:
            futs = {
                ex.submit(
                    run_single_codex_job,
                    j,
                    codex_exe,
                    workspace,
                    sandbox,
                    reasoning_effort,
                    temp_dir,
                ): j["id"]
                for j in jobs
            }
            for fut in as_completed(futs):
                jid, success, detail = fut.result()
                if success:
                    completed += 1
                    results[jid] = detail
                    print(f"[DONE]  {jid} (exit=0)")
                else:
                    failed += 1
                    print(f"[FAIL]  {jid} ({detail})", file=sys.stderr)

    summary_path = jobs_json_path.parent / "CODEX_CROSSCHECK_SUMMARY.md"
    lines = ["# Báo Cáo Kiểm Chéo Ngữ Cảnh Bằng Codex CLI (`read-only`)", ""]
    for j in jobs:
        jid = j["id"]
        lines.append(f"## Batch `{jid}`")
        lines.append(results.get(jid, "[FAILED]"))
        lines.append("")
    summary_path.write_text("\n".join(lines), encoding="utf-8")
    print(f"=== CODEX BATCH SUMMARY: {completed}/{len(jobs)} succeeded, {failed} failed -> {summary_path} ===")
    return 0 if failed == 0 else 1


def main() -> int:
    ap = argparse.ArgumentParser(description="Chạy Codex CLI song song trên Linux/Cloud tương đương run_codex_parallel.ps1")
    ap.add_argument("--jobs", required=True, help="Đường dẫn tới jobs_<slug>.json")
    ap.add_argument("--max-parallel", type=int, default=4)
    ap.add_argument("--workspace", default="/home/antigravity/anti03")
    ap.add_argument("--sandbox", default="read-only", choices=["read-only", "workspace-write", "danger-full-access"])
    ap.add_argument("--effort", default="medium", choices=["low", "medium", "high", "xhigh"])
    args = ap.parse_args()
    return run_codex_jobs(
        Path(args.jobs).resolve(),
        max_parallel=args.max_parallel,
        workspace=Path(args.workspace).resolve(),
        sandbox=args.sandbox,
        reasoning_effort=args.effort,
    )


if __name__ == "__main__":
    sys.exit(main())
