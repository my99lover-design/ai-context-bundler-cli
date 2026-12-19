#!/usr/bin/env python3
"""Tests for ai_context_bundler (stdlib unittest, no dependencies)."""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import ai_context_bundler as bundler  # noqa: E402

# Build fake secrets at runtime so no real-looking token literals live in the source.
FAKE_OPENAI = "sk-" + "proj-" + "A1b2C3d4E5f6G7h8I9j0K1l2"
FAKE_GH = "ghp_" + "x1y2z3a4b5c6d7e8f9g0h1i2j3k4l5m6"


class MaskTest(unittest.TestCase):
    def test_masks_token_patterns(self):
        text = "key = %s\nother: %s" % (FAKE_OPENAI, FAKE_GH)
        out, n, kinds = bundler.mask_sensitive(text)
        self.assertNotIn(FAKE_OPENAI, out)
        self.assertNotIn(FAKE_GH, out)
        self.assertIn("[REDACTED]", out)
        self.assertGreaterEqual(n, 2)
        self.assertIn("openai-key", kinds)
        self.assertIn("github-token", kinds)

    def test_masks_key_assignment(self):
        out, n, kinds = bundler.mask_sensitive('API_KEY = "super-secret-value-1234"')
        self.assertNotIn("super-secret-value-1234", out)
        self.assertIn("key-assignment", kinds)

    def test_keeps_env_references(self):
        text = "const key = process.env.OPENAI_API_KEY;"
        out, n, _kinds = bundler.mask_sensitive(text, "src/config.js")
        self.assertEqual(out, text)
        self.assertEqual(n, 0)

    def test_dotenv_values(self):
        out, n, kinds = bundler.mask_sensitive("SOME_SETTING=abcd1234efgh5678", ".env")
        self.assertEqual(out, "SOME_SETTING=[REDACTED]")
        self.assertIn("dotenv-value", kinds)
        out2, _n2, kinds2 = bundler.mask_sensitive("OPENAI_API_KEY=abcd1234efgh5678", ".env")
        self.assertEqual(out2, "OPENAI_API_KEY=[REDACTED]")

    def test_masks_url_credentials(self):
        out, _n, _kinds = bundler.mask_sensitive("url = postgres://user:hunter2pass@db.example.com/app")
        self.assertNotIn("hunter2pass", out)
        self.assertIn("[REDACTED]", out)


class FolderBundleTest(unittest.TestCase):
    def _make_project(self, tmp: Path) -> Path:
        proj = tmp / "my-app"
        (proj / "src").mkdir(parents=True)
        (proj / "src" / "app.py").write_text(
            'OPENAI = "%s"\n\ndef main():\n    print("hello")\n' % FAKE_OPENAI, encoding="utf-8")
        (proj / "README.md").write_text("# My App\n\nhello\n", encoding="utf-8")
        (proj / "node_modules").mkdir()
        (proj / "node_modules" / "x.js").write_text("ignored", encoding="utf-8")
        (proj / "logo.png").write_bytes(b"\x89PNG\r\n\x1a\n\x00\x00")
        (proj / "package-lock.json").write_text("{}", encoding="utf-8")
        return proj

    def test_folder_bundle_masks_and_skips(self):
        with tempfile.TemporaryDirectory() as tmp:
            proj = self._make_project(Path(tmp))
            bundle = bundler.build_folder_bundle(
                proj, excludes=[], include_lockfiles=False, max_kb=512, mask=True)
        self.assertIn("# AI Context Bundle — my-app", bundle)
        self.assertIn("## File Tree", bundle)
        self.assertIn("src/", bundle)
        self.assertIn("app.py", bundle)
        self.assertIn('print("hello")', bundle)
        self.assertNotIn(FAKE_OPENAI, bundle)
        self.assertIn("[REDACTED]", bundle)
        self.assertNotIn("node_modules/x.js", bundle)
        self.assertNotIn("package-lock.json", bundle)

    def test_no_mask_option(self):
        with tempfile.TemporaryDirectory() as tmp:
            proj = self._make_project(Path(tmp))
            bundle = bundler.build_folder_bundle(
                proj, excludes=[], include_lockfiles=False, max_kb=512, mask=False)
        self.assertIn(FAKE_OPENAI, bundle)

    def test_tree_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            proj = self._make_project(Path(tmp))
            bundle = bundler.build_folder_bundle(
                proj, excludes=[], include_lockfiles=False, max_kb=512, mask=True, tree_only=True)
        self.assertIn("## File Tree", bundle)
        self.assertNotIn("## Files", bundle)

    def test_cli_output_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            proj = self._make_project(Path(tmp))
            out = Path(tmp) / "bundle.md"
            proc = subprocess.run(
                [sys.executable, str(ROOT / "ai_context_bundler.py"), str(proj), "-o", str(out)],
                capture_output=True, text=True, check=True)
            self.assertTrue(out.exists())
            content = out.read_text(encoding="utf-8")
        self.assertIn("AI Context Bundle", content)
        self.assertIn("Wrote", proc.stderr)


class GitDiffBundleTest(unittest.TestCase):
    def _git(self, repo: Path, *args):
        subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True, text=True)

    def test_diff_and_untracked(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "repo"
            repo.mkdir()
            self._git(repo, "init", "-q")
            self._git(repo, "config", "user.email", "test@example.com")
            self._git(repo, "config", "user.name", "Test")
            (repo / "app.py").write_text('TOKEN = "%s"\nprint("v1")\n' % FAKE_OPENAI, encoding="utf-8")
            self._git(repo, "add", ".")
            self._git(repo, "commit", "-q", "-m", "init")
            (repo / "app.py").write_text('TOKEN = "%s"\nprint("v2")\n' % FAKE_OPENAI, encoding="utf-8")
            (repo / "new.txt").write_text("brand new file\n", encoding="utf-8")
            self._git(repo, "add", "new.txt")

            bundle = bundler.build_diff_bundle(repo, staged=False, mask=True)
            self.assertIn("git changes", bundle)
            self.assertIn("## Changed files", bundle)
            self.assertIn("## Diffs (unified)", bundle)
            self.assertIn('+print("v2")', bundle)
            self.assertIn("new.txt", bundle)
            self.assertNotIn(FAKE_OPENAI, bundle)
            self.assertIn("[REDACTED]", bundle)

            staged = bundler.build_diff_bundle(repo, staged=True, mask=True)
            self.assertIn("git staged changes", staged)
            self.assertIn("new.txt", staged)


if __name__ == "__main__":
    unittest.main()
