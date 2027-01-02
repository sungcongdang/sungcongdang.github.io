#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""
================================================================================
CÔNG CỤ ĐỒNG BỘ 2 CHIỀU ANTI 0.3 TRÊN ĐIỆN THOẠI / CLOUD VM (cloud_sync_anti03.py)
Thay thế cho sync_gdrive_anti03.ps1 (G:\ <-> E:\) khi biên tập trên điện thoại.
================================================================================

Chức năng:
1. `pull` (Chạy tự động đầu phiên qua env-setup.sh hoặc theo yêu cầu):
   - Kéo toàn bộ cấu trúc cốt lõi của ANTI 0.3 (`1i5VugO2VeidNe3IYgIQQC6z8vJ1LEuqO`)
     về `/home/antigravity/anti03`:
     * `AGENTS.md`, `GEMINI.md`
     * `tools/` (toàn bộ script Python kiểm định, dò mìn, DeepSeek pipeline, build WP)
     * `glossary/` (toàn bộ bảng nhân xưng để quét trùng kho & khóa ngôi xưng)
     * `Audit_Tag_VanAn/03_APPROVED_METADATA.json`
     * `.agents/skills/` & `4_Skills/`
   - Tự động tạo symlink `SungCongDang_Web -> /home/antigravity/sungcongdang/sungcongdang.github.io`
     để mọi công cụ trong `tools/` (`story_landmine_scanner.py`, `story_crosscheck_auditor.py`,
     `preair_delta_gate.py`, `build_wp_rockefeller_library.py`...) chạy y hệt trên PC 100%!
   - Đồng bộ bộ Skills sang `/home/antigravity/.agents/skills/` để phiên mới tự nạp.
   - Tích hợp cơ chế Retry + Exponential Backoff chống lỗi Drive API Rate Limit (403/429).

2. `push` (Chạy cuối phiên sau khi làm xong truyện mới hoặc cập nhật skill/glossary):
   - Đẩy ngược các file mới hoặc đã chỉnh sửa trong `glossary/`, `tools/`,
     `.agents/skills/`, `4_Skills/`, hoặc file chỉ định (`--file <path>`) lên đúng
     thư mục trên Google Drive `ANTI 0.3` (cập nhật tại chỗ giữ nguyên ID với file cũ,
     tạo mới với file chưa có).
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

ANTI03_FOLDER_ID = "1i5VugO2VeidNe3IYgIQQC6z8vJ1LEuqO"
DEFAULT_WORKSPACE = Path("/home/antigravity/anti03")
DEFAULT_WEB_REPO = Path("/home/antigravity/sungcongdang/sungcongdang.github.io")
HOME_SKILLS_DIR = Path("/home/antigravity/.agents/skills")
MANIFEST_FILE = ".gdrive_sync_manifest.json"


def run_gdrive(args: list[str], expect_json: bool = False, retries: int = 7) -> str | list | dict:
    cmd = ["gdrive"] + args
    if expect_json and "--json" not in cmd:
        cmd.append("--json")
    for attempt in range(retries):
        proc = subprocess.run(cmd, capture_output=True, text=True)
        if proc.returncode == 0:
            if expect_json:
                out = proc.stdout.strip()
                return json.loads(out) if out else []
            return proc.stdout
        err = proc.stderr or proc.stdout
        if any(k in err for k in ("rateLimitExceeded", "RATE_LIMIT_EXCEEDED", "Error 403", "Error 429", "Quota exceeded")):
            wait_s = min(25.0, 2.0 * (attempt + 1))
            print(f"  [Drive Backoff] Tạm nghỉ {wait_s:.1f}s tránh trần quota...", file=sys.stderr)
            time.sleep(wait_s)
            continue
        raise RuntimeError(f"Lệnh {' '.join(cmd)} thất bại:\n{err}")
    raise RuntimeError(f"Lệnh {' '.join(cmd)} quá số lần thử lại do Drive Rate Limit.")


def list_drive_folder(folder_id: str) -> list[dict]:
    data = run_gdrive(["readonly", "ls", folder_id, "--max", "500"], expect_json=True)
    if isinstance(data, dict):
        return data.get("files") or data.get("items") or []
    return data if isinstance(data, list) else []


def item_id(item: dict) -> str:
    return str(item.get("id") or item.get("Id") or item.get("ID") or "")


def item_name(item: dict) -> str:
    return str(item.get("name") or item.get("Name") or "")


def item_mime(item: dict) -> str:
    return str(item.get("mimeType") or item.get("MimeType") or item.get("type") or item.get("Type") or "")


def item_size(item: dict) -> int:
    try:
        return int(item.get("size") or item.get("Size") or 0)
    except Exception:
        return 0


def is_folder(item: dict) -> bool:
    m = item_mime(item).lower()
    return m == "folder" or "vnd.google-apps.folder" in m


def is_google_native_doc(item: dict) -> bool:
    m = item_mime(item).lower()
    return "vnd.google-apps." in m and not is_folder(item) and "shortcut" not in m


def download_file(fid: str, dest: Path, item: dict | None = None) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if item and is_google_native_doc(item):
        m = item_mime(item).lower()
        fmt = "md" if "document" in m else ("csv" if "spreadsheet" in m else "txt")
        run_gdrive(["readonly", "export", fid, str(dest), "--format", fmt])
    else:
        run_gdrive(["readonly", "download", fid, "--out", str(dest)])


def sync_folder_down(
    folder_id: str,
    local_dir: Path,
    manifest: dict,
    rel_prefix: str,
    max_depth: int = 4,
    skip_large_mb: float = 15.0,
) -> int:
    if max_depth < 0:
        return 0
    local_dir.mkdir(parents=True, exist_ok=True)
    manifest["folders"][rel_prefix or "."] = folder_id
    items = list_drive_folder(folder_id)
    downloaded = 0
    for it in items:
        fid = item_id(it)
        name = item_name(it)
        if not fid or not name:
            continue
        rel_path = f"{rel_prefix}/{name}".lstrip("/")
        target = local_dir / name
        if is_folder(it):
            time.sleep(0.15)
            downloaded += sync_folder_down(fid, target, manifest, rel_path, max_depth=max_depth - 1, skip_large_mb=skip_large_mb)
        else:
            sz = item_size(it)
            if sz > skip_large_mb * 1024 * 1024:
                continue
            prev = manifest["files"].get(rel_path)
            mod_time = str(it.get("modifiedTime") or it.get("ModifiedTime") or "")
            if (
                target.exists()
                and prev
                and prev.get("id") == fid
                and (not mod_time or prev.get("remoteModified") == mod_time)
            ):
                continue
            download_file(fid, target, it)
            stat = target.stat()
            manifest["files"][rel_path] = {
                "id": fid,
                "parentId": folder_id,
                "remoteModified": mod_time,
                "localMtimeNs": stat.st_mtime_ns,
                "localSize": stat.st_size,
            }
            downloaded += 1
            time.sleep(0.12)
    return downloaded


def ensure_web_symlink(ws_root: Path, web_repo: Path) -> None:
    link_path = ws_root / "SungCongDang_Web"
    if web_repo.exists():
        if link_path.is_symlink() or link_path.is_file():
            link_path.unlink()
        elif link_path.is_dir():
            return
        link_path.symlink_to(web_repo)


def mirror_skills_to_home(ws_root: Path) -> int:
    src_skills = ws_root / ".agents" / "skills"
    if not src_skills.exists():
        src_skills = ws_root / "4_Skills"
    if not src_skills.exists():
        return 0
    HOME_SKILLS_DIR.mkdir(parents=True, exist_ok=True)
    count = 0
    for item in sorted(src_skills.iterdir()):
        if item.is_dir() and (item / "SKILL.md").exists():
            dst = HOME_SKILLS_DIR / item.name
            if dst.exists():
                shutil.rmtree(dst)
            shutil.copytree(item, dst)
            count += 1
    return count


def load_manifest(ws_root: Path) -> dict:
    mp = ws_root / MANIFEST_FILE
    if mp.exists():
        try:
            return json.loads(mp.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {"rootFolderId": ANTI03_FOLDER_ID, "folders": {".": ANTI03_FOLDER_ID}, "files": {}}


def save_manifest(ws_root: Path, manifest: dict) -> None:
    mp = ws_root / MANIFEST_FILE
    mp.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def cmd_pull(ws_root: Path, web_repo: Path, include_inbox: bool = False) -> int:
    ws_root.mkdir(parents=True, exist_ok=True)
    manifest = load_manifest(ws_root)
    print(f"[CLOUD SYNC PULL] Đang đồng bộ ANTI 0.3 ({ANTI03_FOLDER_ID}) -> {ws_root} ...")

    root_items = list_drive_folder(ANTI03_FOLDER_ID)
    by_name = {item_name(it): it for it in root_items if item_name(it)}

    total_dl = 0

    # 1. File cấu hình gốc (bao gồm .env riêng tư chỉ chủ sở hữu Drive có quyền đọc, tuyệt đối không đẩy lên Git)
    for fname in ("AGENTS.md", "GEMINI.md", ".gitignore", ".env"):
        if fname in by_name:
            it = by_name[fname]
            fid = item_id(it)
            target = ws_root / fname
            download_file(fid, target, it)
            if fname == ".env":
                os.chmod(target, 0o600)
                home_env = Path("/home/antigravity/.env")
                shutil.copy2(target, home_env)
                os.chmod(home_env, 0o600)
            st = target.stat()
            manifest["files"][fname] = {
                "id": fid,
                "parentId": ANTI03_FOLDER_ID,
                "remoteModified": str(it.get("modifiedTime") or ""),
                "localMtimeNs": st.st_mtime_ns,
                "localSize": st.st_size,
            }
            total_dl += 1

    # 2. Các thư mục cốt lõi phục vụ Quy trình 7 Bước (+ .codex lưu phiên đăng nhập Codex CLI riêng tư)
    core_folders = ["tools", "glossary", ".agents", "4_Skills", ".clinerules", ".codex"]
    if include_inbox:
        core_folders.append("0_Inbox")

    for dname in core_folders:
        if dname in by_name and is_folder(by_name[dname]):
            fid = item_id(by_name[dname])
            print(f"  • Đồng bộ thư mục `{dname}/`...")
            cnt = sync_folder_down(fid, ws_root / dname, manifest, dname, max_depth=3)
            total_dl += cnt

    # Khôi phục phiên đăng nhập Codex CLI (~/.codex) nếu có trong ANTI 0.3/.codex
    ws_codex = ws_root / ".codex"
    home_codex = Path("/home/antigravity/.codex")
    if ws_codex.exists():
        home_codex.mkdir(parents=True, exist_ok=True)
        for item in ws_codex.iterdir():
            if item.is_file():
                dst_c = home_codex / item.name
                shutil.copy2(item, dst_c)
                os.chmod(dst_c, 0o600)

    # 3. File 03_APPROVED_METADATA.json trong Audit_Tag_VanAn
    if "Audit_Tag_VanAn" in by_name and is_folder(by_name["Audit_Tag_VanAn"]):
        audit_fid = item_id(by_name["Audit_Tag_VanAn"])
        manifest["folders"]["Audit_Tag_VanAn"] = audit_fid
        audit_items = list_drive_folder(audit_fid)
        for it in audit_items:
            if item_name(it) == "03_APPROVED_METADATA.json":
                target = ws_root / "Audit_Tag_VanAn" / "03_APPROVED_METADATA.json"
                download_file(item_id(it), target, it)
                st = target.stat()
                manifest["files"]["Audit_Tag_VanAn/03_APPROVED_METADATA.json"] = {
                    "id": item_id(it),
                    "parentId": audit_fid,
                    "remoteModified": str(it.get("modifiedTime") or ""),
                    "localMtimeNs": st.st_mtime_ns,
                    "localSize": st.st_size,
                }
                total_dl += 1
                break

    ensure_web_symlink(ws_root, web_repo)
    mirrored = mirror_skills_to_home(ws_root)

    # Đồng bộ cả AGENTS.md & GEMINI.md sang /home/antigravity để mọi phiên chat tự nạp luật nhà
    for rule_name in ("AGENTS.md", "GEMINI.md"):
        src_r = ws_root / rule_name
        if src_r.exists():
            shutil.copy2(src_r, Path("/home/antigravity") / rule_name)

    save_manifest(ws_root, manifest)
    print(
        f"[CLOUD SYNC OK] Đã tải/cập nhật {total_dl} file, gắn symlink SungCongDang_Web và nạp {mirrored} Skills vào ~/.agents/skills!"
    )
    return 0


def ensure_remote_folder(rel_dir: str, manifest: dict) -> str:
    rel_dir = rel_dir.strip("/") or "."
    if rel_dir in manifest["folders"]:
        return manifest["folders"][rel_dir]
    parts = rel_dir.split("/")
    parent_rel = "/".join(parts[:-1]) if len(parts) > 1 else "."
    parent_id = ensure_remote_folder(parent_rel, manifest)
    leaf = parts[-1]
    existing = list_drive_folder(parent_id)
    for it in existing:
        if item_name(it) == leaf and is_folder(it):
            fid = item_id(it)
            manifest["folders"][rel_dir] = fid
            return fid
    out = run_gdrive(["mutate", "mkdir", leaf, "--parent", parent_id], expect_json=True)
    fid = item_id(out) if isinstance(out, dict) else ""
    if not fid:
        existing = list_drive_folder(parent_id)
        for it in existing:
            if item_name(it) == leaf and is_folder(it):
                fid = item_id(it)
                break
    if not fid:
        raise RuntimeError(f"Không tạo/lấy được ID thư mục Drive cho {rel_dir}")
    manifest["folders"][rel_dir] = fid
    return fid


def push_single_file(local_file: Path, rel_path: str, manifest: dict, force: bool = False) -> bool:
    rel_path = rel_path.replace("\\", "/").lstrip("/")
    st = local_file.stat()
    rec = manifest["files"].get(rel_path)

    if (
        not force
        and rec
        and rec.get("localMtimeNs") == st.st_mtime_ns
        and rec.get("localSize") == st.st_size
    ):
        return False

    parent_rel = str(Path(rel_path).parent).replace("\\", "/")
    if parent_rel == "":
        parent_rel = "."
    parent_id = ensure_remote_folder(parent_rel, manifest)

    fid = rec.get("id") if rec else ""
    if not fid:
        # Kiểm tra trên Drive xem đã có file trùng tên trong parent_id chưa để update giữ nguyên ID
        existing = list_drive_folder(parent_id)
        for it in existing:
            if item_name(it) == local_file.name and not is_folder(it):
                fid = item_id(it)
                break

    if fid:
        print(f"  [UPDATE] {rel_path} (ID={fid})")
        run_gdrive(["mutate", "update", fid, str(local_file)])
    else:
        print(f"  [UPLOAD] {rel_path} -> parent={parent_id}")
        run_gdrive(["mutate", "upload", str(local_file), "--parent", parent_id])
        existing = list_drive_folder(parent_id)
        for it in existing:
            if item_name(it) == local_file.name and not is_folder(it):
                fid = item_id(it)
                break

    st_after = local_file.stat()
    manifest["files"][rel_path] = {
        "id": fid,
        "parentId": parent_id,
        "remoteModified": "",
        "localMtimeNs": st_after.st_mtime_ns,
        "localSize": st_after.st_size,
    }
    time.sleep(0.2)
    return True


def cmd_push(ws_root: Path, paths: list[str] | None, force: bool = False) -> int:
    if not ws_root.exists():
        print(f"[ERR] Chưa có thư mục {ws_root}. Hãy chạy `pull` trước.", file=sys.stderr)
        return 1
    manifest = load_manifest(ws_root)
    pushed = 0

    targets: list[Path] = []
    if paths:
        for p_str in paths:
            p = Path(p_str)
            if not p.is_absolute():
                p = (ws_root / p).resolve()
            if p.is_file():
                targets.append(p)
            elif p.is_dir():
                targets.extend([f for f in sorted(p.rglob("*")) if f.is_file() and "__pycache__" not in f.parts])
    else:
        # Mặc định đồng bộ 2 chiều các thư mục biên tập chuẩn của ANTI 0.3
        for rel in ("AGENTS.md", "GEMINI.md", "glossary", "tools", ".agents/skills", "4_Skills"):
            p = ws_root / rel
            if p.is_file():
                targets.append(p)
            elif p.is_dir():
                targets.extend([f for f in sorted(p.rglob("*")) if f.is_file() and "__pycache__" not in f.parts])

    ws_resolved = ws_root.resolve()
    for f in targets:
        f_res = f.resolve()
        try:
            rel_path = f_res.relative_to(ws_resolved).as_posix()
        except ValueError:
            # File ngoài ws_root -> copy vào gốc ws_root rồi đẩy lên gốc ANTI 0.3
            dst = ws_root / f_res.name
            shutil.copy2(f_res, dst)
            rel_path = f_res.name
            f_res = dst.resolve()
        if rel_path.startswith(".gdrive_sync") or rel_path.endswith(".pyc"):
            continue
        if push_single_file(f_res, rel_path, manifest, force=force):
            pushed += 1

    save_manifest(ws_root, manifest)
    print(f"[CLOUD SYNC PUSH OK] Đã đẩy/đồng bộ {pushed} file thay đổi lên Google Drive ANTI 0.3!")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="Đồng bộ 2 chiều ANTI 0.3 trên Cloud / Điện thoại")
    ap.add_argument("--workspace", default=str(DEFAULT_WORKSPACE))
    ap.add_argument("--web-repo", default=str(DEFAULT_WEB_REPO))
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_pull = sub.add_parser("pull", help="Kéo cấu hình, tools, glossary & skills từ Drive ANTI 0.3 về máy ảo")
    p_pull.add_argument("--include-inbox", action="store_true", help="Tải luôn các file Raw trong 0_Inbox")

    p_push = sub.add_parser("push", help="Đẩy các thay đổi từ máy ảo lên lại Google Drive ANTI 0.3")
    p_push.add_argument("--path", action="append", default=None, help="Chỉ định file/thư mục cụ thể cần đẩy lên Drive")
    p_push.add_argument("--force", action="store_true", help="Ép cập nhật lại dù mtime chưa đổi")

    args = ap.parse_args()
    ws = Path(args.workspace)
    web = Path(args.web_repo)
    if args.cmd == "pull":
        return cmd_pull(ws, web, include_inbox=args.include_inbox)
    if args.cmd == "push":
        return cmd_push(ws, args.path, force=args.force)
    return 0


if __name__ == "__main__":
    sys.exit(main())
