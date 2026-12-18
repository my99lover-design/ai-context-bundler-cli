#!/usr/bin/env python3
"""ai-context-bundler-cli — bundle a folder or `git diff` changes into ONE
clean Markdown context for ChatGPT, Claude, Cursor, Copilot and any AI chat.

Zero dependencies: Python 3.8+ standard library only.
API keys and other secrets are masked (`[REDACTED]`) by default.

Examples:
    python3 ai_context_bundler.py ./my-project -o bundle.md
    python3 ai_context_bundler.py ./my-project --clipboard
    python3 ai_context_bundler.py --diff --clipboard
    python3 ai_context_bundler.py --diff --staged -o review.md
"""
from __future__ import annotations

import argparse
import datetime as _dt
import fnmatch
import os
import platform
import re
import shutil
import subprocess
import sys
from pathlib import Path

__version__ = "1.0.0"
REDACTED = "[REDACTED]"

SKIP_DIRS = {
    ".git", ".hg", ".svn", "node_modules", ".venv", "venv", "env",
    "__pycache__", ".mypy_cache", ".pytest_cache", ".ruff_cache",
    ".next", ".nuxt", ".svelte-kit", ".turbo", ".parcel-cache",
    "dist", "build", "out", "coverage", "target", "vendor",
    ".idea", ".cache", ".DS_Store", "bower_components",
}
LOCK_FILES = {
    "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "npm-shrinkwrap.json",
    "composer.lock", "Cargo.lock", "poetry.lock", "Gemfile.lock", "Pipfile.lock",
    "go.sum", "uv.lock",
}
BINARY_EXTS = {
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp", ".tiff", ".avif",
    ".mp3", ".mp4", ".mov", ".avi", ".wav", ".ogg", ".flac", ".webm",
    ".zip", ".gz", ".tar", ".rar", ".7z", ".bz2", ".xz",
    ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
    ".woff", ".woff2", ".ttf", ".otf", ".eot",
    ".exe", ".dll", ".so", ".dylib", ".bin", ".class", ".jar", ".pyc", ".o", ".a",
    ".psd", ".ai", ".sketch", ".fig", ".sqlite", ".db",
}
LANG_BY_EXT = {
    ".js": "js", ".mjs": "js", ".cjs": "js", ".jsx": "jsx",
    ".ts": "ts", ".tsx": "tsx", ".py": "python", ".rb": "ruby",
    ".go": "go", ".rs": "rust", ".java": "java", ".kt": "kotlin",
    ".swift": "swift", ".c": "c", ".h": "c", ".cpp": "cpp", ".cc": "cpp",
    ".hpp": "cpp", ".cs": "csharp", ".php": "php", ".sh": "bash",
    ".bash": "bash", ".zsh": "zsh", ".sql": "sql", ".json": "json",
    ".yml": "yaml", ".yaml": "yaml", ".toml": "toml", ".xml": "xml",
    ".html": "html", ".htm": "html", ".css": "css", ".scss": "scss",
    ".md": "markdown", ".mdx": "markdown", ".vue": "vue", ".svelte": "svelte",
    ".txt": "text", ".env": "dotenv", ".ini": "ini", ".properties": "properties",
}

# --------------------------------------------------------------------------
# Secret masking
# --------------------------------------------------------------------------

_TOKEN_PATTERNS = [
    ("private-key", re.compile(
        r"-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----[\s\S]*?"
        r"-----END (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----")),
    ("openai-key", re.compile(r"\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}")),
    ("anthropic-key", re.compile(r"\bsk-ant-[A-Za-z0-9_-]{16,}")),
    ("google-api-key", re.compile(r"\bAIza[0-9A-Za-z_-]{30,}")),
    ("github-token", re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b")),
    ("github-pat", re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}\b")),
    ("gitlab-token", re.compile(r"\bglpat-[A-Za-z0-9_-]{16,}\b")),
    ("aws-access-key", re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b")),
    ("slack-token", re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}\b")),
    ("stripe-key", re.compile(r"\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b")),
    ("apify-token", re.compile(r"\bapify_api_[A-Za-z0-9]{10,}\b")),
    ("npm-token", re.compile(r"\bnpm_[A-Za-z0-9]{30,}\b")),
    ("sendgrid-key", re.compile(r"\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b")),
    ("huggingface-token", re.compile(r"\bhf_[A-Za-z0-9]{30,}\b")),
    ("supabase-key", re.compile(r"\b(?:sbp|sbs)_[A-Za-z0-9]{20,}\b")),
    ("jwt", re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b")),
    ("basic-auth-url", re.compile(r"(https?://)[^\s/:@]+:[^\s/@]+@"),
     lambda m: m.group(1) + REDACTED + ":" + REDACTED + "@"),
    ("bearer-token", re.compile(r"\b(Bearer\s+)[A-Za-z0-9\-._~+/]{12,}=*"),
     lambda m: m.group(1) + REDACTED),
    ("connection-string-password", re.compile(
        r"\b([a-z][a-z0-9+.-]*://[^\s:/@]+:)[^\s@/]+@", re.IGNORECASE),
     lambda m: m.group(1) + REDACTED + "@"),
]

_KEY_NAME = (
    r"[A-Za-z0-9_.-]*(?:api[_-]?key|apikey|secret|token|password|passwd|pwd|"
    r"access[_-]?key|private[_-]?key|client[_-]?secret|auth[_-]?key)[A-Za-z0-9_.-]*"
)
_ASSIGNMENT_RE = re.compile(
    r"^(\s*(?:[A-Za-z_$][\w$]*\s+)*[{\[,]?\s*[\"']?" + _KEY_NAME + r"[\"']?\s*[:=]\s*)"
    r"([\"']?)([^\s\"'#]+)\2(\s*(?:[,;]\s*)?(?:(?://|#).*)?)$",
    re.IGNORECASE,
)
_DOTENV_RE = re.compile(r"^(\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.]*)\s*=\s*)(.*)$")
_PLACEHOLDERS = {"", "true", "false", "null", "undefined", "0", "1", '""', "''",
                 "changeme", "change-me", "your-key-here", "xxx"}
_NON_SECRET_HEADS = (
    re.compile(r"^(?:process\.env|import\.meta\.env|os\.environ|ENV\[)"),
    re.compile(r"^\$\{?[A-Za-z0-9_]+\}?$"),
    re.compile(r"^[A-Za-z_$][\w$.[\]$]*\(.*\)$"),
    re.compile(r"^(?:this|self)\."),
    re.compile(r"^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$"),
    re.compile(r"^<[^>]*>$"),
)


def _looks_like_literal_secret(value: str) -> bool:
    trimmed = value.strip().rstrip(",;")
    if trimmed.lower() in _PLACEHOLDERS:
        return False
    if len(trimmed) < 8:
        return False
    if any(rx.match(trimmed) for rx in _NON_SECRET_HEADS):
        return False
    return True


def _is_env_like_file(file_path: str) -> bool:
    if not file_path:
        return False
    base = file_path.replace("\\", "/").split("/")[-1]
    return (base == ".env" or base.startswith(".env.") or base.endswith(".env")
            or base.endswith(".env.local") or base.endswith(".ini")
            or base.endswith(".properties"))


def mask_sensitive(text: str, file_path: str = ""):
    """Mask secrets line by line, then apply token patterns to the whole text."""
    redactions = 0
    kinds = set()
    masked_lines = []
    env_like = _is_env_like_file(file_path)

    for line in text.split("\n"):
        m = _ASSIGNMENT_RE.match(line)
        if m:
            prefix, quote, value, suffix = m.groups()
            if _looks_like_literal_secret(value):
                redactions += 1
                kinds.add("key-assignment")
                masked_lines.append(f"{prefix}{quote}{REDACTED}{quote}{suffix}")
                continue
        if env_like:
            d = _DOTENV_RE.match(line)
            if d:
                prefix, _name, raw_value = d.groups()
                value = raw_value.strip()
                unquoted = re.sub(r"^([\"'])(.*)\1$", r"\2", value)
                if not value.startswith("#") and unquoted and _looks_like_literal_secret(unquoted):
                    redactions += 1
                    kinds.add("dotenv-value")
                    masked_lines.append(f"{prefix}{REDACTED}")
                    continue
        masked_lines.append(line)

    out = "\n".join(masked_lines)
    for name, rx, *rest in _TOKEN_PATTERNS:
        repl = rest[0] if rest else (lambda _m: REDACTED)
        out, n = rx.subn(repl, out)
        if n:
            redactions += n
            kinds.add(name)
    return out, redactions, sorted(kinds)


# --------------------------------------------------------------------------
# File collection & rendering
# --------------------------------------------------------------------------

def _is_binary(data: bytes) -> bool:
    return b"\x00" in data[:8000]


def _lang_for(path: str) -> str:
    ext = Path(path).suffix.lower()
    return LANG_BY_EXT.get(ext, "")


def _approx_tokens(text: str) -> int:
    return max(1, len(text) // 4)


def _compress(text: str) -> str:
    """Light compression: drop comment-only lines and collapse blank lines."""
    kept = []
    for line in text.split("\n"):
        stripped = line.strip()
        if stripped.startswith(("//", "#")) and not stripped.startswith("#!"):
            continue
        if stripped.startswith("/*") and stripped.endswith("*/") and len(stripped) > 2:
            continue
        kept.append(line.rstrip())
    out = re.sub(r"\n{3,}", "\n\n", "\n".join(kept))
    return out.strip("\n")


def _matches_any(rel: str, patterns) -> bool:
    return any(fnmatch.fnmatch(rel, pat) or fnmatch.fnmatch(Path(rel).name, pat) for pat in patterns)


def collect_folder_files(root: Path, excludes, include_lockfiles: bool, max_kb: int):
    """Return sorted list of (relative_path, text, skipped_reason) for a folder."""
    files = []
    skipped = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames
                             if d not in SKIP_DIRS and not _matches_any(
                                 str(Path(dirpath, d).relative_to(root)) + "/", excludes))
        for name in sorted(filenames):
            full = Path(dirpath) / name
            rel = str(full.relative_to(root)).replace(os.sep, "/")
            if _matches_any(rel, excludes):
                skipped.append((rel, "excluded"))
                continue
            if not include_lockfiles and name in LOCK_FILES:
                skipped.append((rel, "lockfile"))
                continue
            if full.suffix.lower() in BINARY_EXTS:
                skipped.append((rel, "binary"))
                continue
            try:
                size = full.stat().st_size
                if size > max_kb * 1024:
                    skipped.append((rel, "larger than %d KB" % max_kb))
                    continue
                data = full.read_bytes()
            except OSError:
                skipped.append((rel, "unreadable"))
                continue
            if _is_binary(data):
                skipped.append((rel, "binary"))
                continue
            text = data.decode("utf-8", errors="replace")
            files.append((rel, text))
    files.sort(key=lambda item: item[0])
    return files, skipped


def render_tree(rel_paths):
    """Render a compact indented file tree like the VS Code extension."""
    tree = {}
    for rel in rel_paths:
        parts = rel.split("/")
        node = tree
        for part in parts[:-1]:
            node = node.setdefault(part + "/", {})
        node[parts[-1]] = None

    lines = []

    def walk(node, depth):
        for key in sorted(node, key=lambda k: (not k.endswith("/"), k.lower())):
            lines.append("  " * depth + key)
            if isinstance(node[key], dict):
                walk(node[key], depth + 1)

    walk(tree, 0)
    return "\n".join(lines)


def _code_fence(text: str, lang: str) -> str:
    fence = "```"
    while fence in text:
        fence += "`"
    return "%s%s\n%s\n%s" % (fence, lang, text.rstrip("\n"), fence)


def _now_string() -> str:
    local = _dt.datetime.now().astimezone()
    offset = local.strftime("%z")
    offset = offset[:3] + ":" + offset[3:] if offset else ""
    return "%s (%s UTC%s)" % (local.strftime("%Y-%m-%d %H:%M"), offset, offset)


def _stats_line(files, mask_stats) -> str:
    total_chars = sum(len(t) for _p, t in files)
    total_lines = sum(t.count("\n") + 1 for _p, t in files)
    parts = [
        "%d files" % len(files),
        "~%s tokens (est.)" % "{:,}".format(total_chars // 4),
        "{:,} lines".format(total_lines),
    ]
    if mask_stats and mask_stats[0]:
        parts.append("%d secret(s) masked" % mask_stats[0])
    return " · ".join(parts)


# --------------------------------------------------------------------------
# Git diff collection
# --------------------------------------------------------------------------

def collect_git_diff(repo_root: Path, staged: bool):
    """Return (changed_summary_lines, blocks) from `git diff` (+ untracked files)."""
    def git(*args):
        proc = subprocess.run(
            ["git", "-C", str(repo_root)] + list(args),
            capture_output=True, text=True,
        )
        if proc.returncode != 0:
            raise RuntimeError(proc.stderr.strip() or "git failed: %s" % " ".join(args))
        return proc.stdout

    diff_args = ["--no-color", "-U3"]
    if staged:
        patch = git("diff", "--cached", *diff_args)
        names = git("diff", "--cached", "--name-status").strip().splitlines()
        untracked = []
    else:
        patch = git("diff", "HEAD", *diff_args) if _has_head(repo_root) else git("diff", *diff_args)
        names = git("diff", "HEAD", "--name-status").strip().splitlines() if _has_head(repo_root) \
            else git("diff", "--name-status").strip().splitlines()
        untracked = [n for n in git("ls-files", "--others", "--exclude-standard").strip().splitlines() if n]

    blocks = []
    # Split the unified diff into per-file blocks.
    if patch.strip():
        current = []
        for line in patch.splitlines():
            if line.startswith("diff --git ") and current:
                blocks.append("\n".join(current))
                current = []
            current.append(line)
        if current:
            blocks.append("\n".join(current))

    untracked_blocks = []
    for rel in untracked:
        full = repo_root / rel
        try:
            data = full.read_bytes()
        except OSError:
            continue
        if full.suffix.lower() in BINARY_EXTS or _is_binary(data):
            untracked_blocks.append((rel, None))
            continue
        text = data.decode("utf-8", errors="replace")
        untracked_blocks.append((rel, text))

    return names, untracked, blocks, untracked_blocks


def _has_head(repo_root: Path) -> bool:
    proc = subprocess.run(["git", "-C", str(repo_root), "rev-parse", "--verify", "HEAD"],
                          capture_output=True, text=True)
    return proc.returncode == 0


# --------------------------------------------------------------------------
# Clipboard
# --------------------------------------------------------------------------

def copy_to_clipboard(text: str) -> bool:
    commands = []
    system = platform.system()
    if system == "Darwin":
        commands.append(["pbcopy"])
    elif system == "Windows":
        commands.append(["clip"])
    else:
        if shutil.which("wl-copy"):
            commands.append(["wl-copy"])
        if shutil.which("xclip"):
            commands.append(["xclip", "-selection", "clipboard"])
        if shutil.which("xsel"):
            commands.append(["xsel", "--clipboard", "--input"])
        if shutil.which("clip.exe"):
            commands.append(["clip.exe"])
    for cmd in commands:
        try:
            proc = subprocess.run(cmd, input=text.encode("utf-8"), capture_output=True)
            if proc.returncode == 0:
                return True
        except OSError:
            continue
    return False


# --------------------------------------------------------------------------
# Bundle builders
# --------------------------------------------------------------------------

def build_folder_bundle(root: Path, *, excludes, include_lockfiles, max_kb,
                        mask=True, compress=False, tree_only=False,
                        line_numbers=False):
    files, skipped = collect_folder_files(root, excludes, include_lockfiles, max_kb)

    total_redactions = 0
    total_kinds = set()
    prepared = []
    for rel, text in files:
        body = text
        if mask:
            body, redactions, kinds = mask_sensitive(body, rel)
            total_redactions += redactions
            total_kinds.update(kinds)
        if compress:
            body = _compress(body)
        prepared.append((rel, body))

    header = [
        "# AI Context Bundle — %s" % root.resolve().name,
        "Generated %s · %s" % (
            _now_string(),
            _stats_line(prepared, (total_redactions, total_kinds)),
        ),
        "",
        "## File Tree",
        render_tree([rel for rel, _ in prepared]),
    ]
    if skipped:
        header.append("")
        header.append("_Skipped: %d file(s) (binary, lockfile, excluded or too large)._"
                      % len(skipped))
    if tree_only:
        return "\n".join(header) + "\n"

    lines = header + ["", "## Files"]
    for rel, body in prepared:
        tok = _approx_tokens(body)
        nlines = body.count("\n") + 1
        lines.append("")
        lines.append("### %s" % rel)
        lines.append("~%s tokens · %d lines" % ("{:,}".format(tok), nlines))
        lines.append("")
        if line_numbers:
            numbered = "\n".join("%4d | %s" % (i + 1, l) for i, l in enumerate(body.split("\n")))
            lines.append(_code_fence(numbered, _lang_for(rel)))
        else:
            lines.append(_code_fence(body, _lang_for(rel)))
    return "\n".join(lines) + "\n"


def build_diff_bundle(repo_root: Path, *, staged, mask=True, compress=False):
    names, untracked, patch_blocks, untracked_blocks = collect_git_diff(repo_root, staged)

    total_redactions = 0
    total_kinds = set()
    processed_blocks = []
    for block in patch_blocks:
        body = block
        if mask:
            body, n, kinds = mask_sensitive(body)
            total_redactions += n
            total_kinds.update(kinds)
        processed_blocks.append(body)

    processed_untracked = []
    for rel, text in untracked_blocks:
        if text is None:
            processed_untracked.append((rel, None))
            continue
        body = text
        if mask:
            body, n, kinds = mask_sensitive(body, rel)
            total_redactions += n
            total_kinds.update(kinds)
        if compress:
            body = _compress(body)
        processed_untracked.append((rel, body))

    change_lines = list(names)
    change_lines += ["?? %s" % rel for rel in untracked]

    summary_files = [(b, b) for b in processed_blocks] + \
                    [(rel, body or "") for rel, body in processed_untracked]

    title = "# AI Context Bundle — %s (git %s)" % (
        repo_root.name, "staged changes" if staged else "changes")
    lines = [
        title,
        "Generated %s · %s" % (_now_string(), _stats_line(summary_files, (total_redactions, total_kinds))),
        "",
        "## Changed files",
    ]
    lines += change_lines if change_lines else ["(no changes)"]

    if processed_blocks:
        lines += ["", "## Diffs (unified)"]
        for block in processed_blocks:
            lines += ["", _code_fence(block, "diff")]

    if processed_untracked:
        lines += ["", "## New (untracked) files"]
        for rel, body in processed_untracked:
            lines.append("")
            lines.append("### %s" % rel)
            if body is None:
                lines.append("_(binary file — contents not included)_")
            else:
                lines.append("")
                lines.append(_code_fence(body, _lang_for(rel)))

    return "\n".join(lines) + "\n"


# --------------------------------------------------------------------------
# CLI
# --------------------------------------------------------------------------

def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description="Bundle a folder or git changes into one Markdown context file "
                    "for AI chat. Secrets are masked by default."
    )
    parser.add_argument("paths", nargs="*", default=["."],
                        help="files/folders to bundle (default: current folder)")
    parser.add_argument("--diff", action="store_true",
                        help="bundle git changes instead of whole files")
    parser.add_argument("--staged", action="store_true",
                        help="with --diff: only staged changes (git diff --cached)")
    parser.add_argument("-o", "--output", metavar="FILE",
                        help="write the bundle to FILE (default: stdout)")
    parser.add_argument("-c", "--clipboard", action="store_true",
                        help="copy the bundle to the system clipboard")
    parser.add_argument("--no-mask", action="store_true",
                        help="do not redact API keys / secrets (not recommended)")
    parser.add_argument("--compress", action="store_true",
                        help="drop comment-only lines and collapse blank lines")
    parser.add_argument("--tree-only", action="store_true",
                        help="only include the file tree, not file contents")
    parser.add_argument("--line-numbers", action="store_true",
                        help="prefix each code line with its line number")
    parser.add_argument("--max-size-kb", type=int, default=512,
                        help="skip files larger than this (default: 512)")
    parser.add_argument("--include-lockfiles", action="store_true",
                        help="include package-lock.json / yarn.lock / etc.")
    parser.add_argument("--exclude", action="append", default=[],
                        metavar="GLOB", help="extra glob pattern to skip (repeatable)")
    parser.add_argument("--version", action="version", version=__version__)
    args = parser.parse_args(argv)

    mask = not args.no_mask

    try:
        if args.diff:
            repo_arg = Path(args.paths[0] if args.paths else ".").resolve()
            proc = subprocess.run(["git", "-C", str(repo_arg), "rev-parse", "--show-toplevel"],
                                  capture_output=True, text=True)
            if proc.returncode != 0:
                print("error: not inside a git repository", file=sys.stderr)
                return 2
            repo_root = Path(proc.stdout.strip())
            bundle = build_diff_bundle(repo_root, staged=args.staged, mask=mask,
                                       compress=args.compress)
        else:
            roots = [Path(p) for p in args.paths]
            if len(roots) == 1 and roots[0].is_file():
                # Single file: bundle its parent folder view with just that file.
                target = roots[0]
                text = target.read_text(encoding="utf-8", errors="replace")
                body = text
                redactions, kinds = (0, set())
                if mask:
                    body, redactions, kinds = mask_sensitive(body, target.name)
                if args.compress:
                    body = _compress(body)
                bundle = "\n".join([
                    "# AI Context Bundle — %s" % target.name,
                    "Generated %s · %s" % (_now_string(),
                                           _stats_line([(target.name, body)], (redactions, kinds))),
                    "", "## Files", "", "### %s" % target.name,
                    "~%s tokens · %d lines" % ("{:,}".format(_approx_tokens(body)),
                                                body.count("\n") + 1),
                    "", _code_fence(body, _lang_for(target.name)),
                ]) + "\n"
            else:
                parts = []
                for root in roots:
                    if not root.is_dir():
                        print("error: not a folder: %s" % root, file=sys.stderr)
                        return 2
                    parts.append(build_folder_bundle(
                        root, excludes=args.exclude, include_lockfiles=args.include_lockfiles,
                        max_kb=args.max_size_kb, mask=mask, compress=args.compress,
                        tree_only=args.tree_only, line_numbers=args.line_numbers))
                bundle = "\n".join(parts)
    except RuntimeError as exc:
        print("error: %s" % exc, file=sys.stderr)
        return 2

    if args.output:
        Path(args.output).write_text(bundle, encoding="utf-8")
        print("Wrote %s (%s chars)" % (args.output, "{:,}".format(len(bundle))), file=sys.stderr)
    else:
        sys.stdout.write(bundle)

    if args.clipboard:
        if copy_to_clipboard(bundle):
            print("Copied to clipboard (%s chars)" % "{:,}".format(len(bundle)), file=sys.stderr)
        else:
            print("error: could not copy to clipboard (no pbcopy/clip/wl-copy/xclip/xsel found)",
                  file=sys.stderr)
            return 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
