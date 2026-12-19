# ai-context-bundler-cli

> **Legacy — Python CLI.** The current CLI is the Node.js version at the repository root (`npx ai-context-bundler-cli`). This folder keeps the original single-file Python 3.8+ implementation (`ai_context_bundler.py`, `tests/test_bundler.py`).

**Bundle a folder or `git diff` changes into ONE clean Markdown context for ChatGPT, Claude, Cursor, Copilot, Windsurf, Cline, Gemini or any AI chat — API keys masked by default.**

> **Prefer one click in your editor?**
> **AI Context Bundler** is the VS Code extension version — right-click a folder or pick *Bundle Git Changes*, and paste straight into your AI chat.
> → VS Code Marketplace (Free): https://marketplace.visualstudio.com/items?itemName=sebitlab.ai-context-bundler
> → Pro license ($9 once — unlimited files, secret masking, compression, git change bundling): https://lovelife465.gumroad.com/l/ai-context-bundler-pro

---

Pasting files into an AI chat one by one wastes time and breaks context. This CLI turns a project folder, a list of files, or your current Git changes into a single well-structured Markdown document — file tree, per-file token estimates, fenced code blocks — and copies it to your clipboard or writes it to a file.

- **Zero dependencies** — Python 3.8+ standard library only
- **Secrets masked by default** — OpenAI / Anthropic / Google / GitHub / AWS / Slack / Stripe / Apify / npm / Hugging Face / Supabase keys, JWTs, private-key blocks, bearer tokens, `KEY=value` assignments and `.env` values become `[REDACTED]`
- **Folder mode** — recursive scan; skips `node_modules`, `.git`, virtualenvs, build output, lockfiles and binary files automatically
- **Git mode** — `--diff` bundles your uncommitted changes (staged + unstaged + untracked files), `--staged` only what is staged
- **Output anywhere** — stdout, `-o bundle.md`, or `--clipboard`
- **100% local** — no network, no telemetry

## Usage

```bash
# Whole project folder → bundle.md
python3 ai_context_bundler.py ./my-project -o bundle.md

# Whole project folder → clipboard, then paste into ChatGPT / Claude / Cursor
python3 ai_context_bundler.py ./my-project --clipboard

# Only your Git changes (staged + unstaged + untracked) → clipboard
python3 ai_context_bundler.py --diff --clipboard

# Only staged changes (great for "review this before I commit")
python3 ai_context_bundler.py --diff --staged -o review.md

# Just the file tree (to ask "where should I add feature X?")
python3 ai_context_bundler.py ./my-project --tree-only

# Specific files
python3 ai_context_bundler.py src/api.py src/auth.ts -o context.md
```

### Options

| Option | Description |
| --- | --- |
| `-o FILE`, `--output FILE` | Write the bundle to a file (default: stdout) |
| `-c`, `--clipboard` | Copy the bundle to the system clipboard (`pbcopy` / `clip` / `wl-copy` / `xclip` / `xsel`) |
| `--diff` | Bundle Git changes instead of whole files |
| `--staged` | With `--diff`: only staged changes (`git diff --cached`) |
| `--no-mask` | Disable secret masking (not recommended) |
| `--compress` | Drop comment-only lines and collapse blank lines |
| `--tree-only` | File tree only, no file contents |
| `--line-numbers` | Prefix each code line with its line number |
| `--max-size-kb N` | Skip files larger than N KB (default 512) |
| `--include-lockfiles` | Include `package-lock.json`, `yarn.lock`, etc. |
| `--exclude GLOB` | Extra glob pattern to skip (repeatable) |

### Sample output (folder mode)

````markdown
# AI Context Bundle — my-app
Generated 2026-12-18 22:02 (+09:00 UTC+09:00) · 12 files · ~8,420 tokens (est.) · 612 lines

## File Tree
src/
  components/
    Button.tsx
  lib/
    api.ts
package.json

## Files

### src/lib/api.ts
~820 tokens · 64 lines

```ts
export async function fetchUser(id: string) { ... }
```
````

### Sample output (git diff mode)

````markdown
# AI Context Bundle — my-app (git changes)
Generated 2026-12-18 22:02 (+09:00 UTC+09:00) · 3 files · ~1,204 tokens (est.) · 88 lines

## Changed files
M	src/lib/api.ts
A	src/lib/new-feature.ts
?? notes.txt

## Diffs (unified)

```diff
diff --git a/src/lib/api.ts b/src/lib/api.ts
...
```

## New (untracked) files

### notes.txt

```text
...
```
````

## What gets masked

| Kind | Example |
| --- | --- |
| `openai-key` | `sk-…`, `sk-proj-…` |
| `anthropic-key`, `google-api-key` | `sk-ant-…`, `AIza…` |
| `github-token`, `github-pat`, `gitlab-token` | `ghp_…`, `github_pat_…`, `glpat-…` |
| `aws-access-key`, `slack-token`, `stripe-key` | `AKIA…`, `xoxb-…`, `sk_live_…` |
| `apify-token`, `npm-token`, `sendgrid-key`, `huggingface-token`, `supabase-key` | `apify_api_…`, `npm_…`, `SG.…`, `hf_…`, `sbp_…` |
| `jwt`, `bearer-token`, `basic-auth-url`, `connection-string-password` | `eyJ…`, `Bearer …`, `https://user:pass@host`, `postgres://user:pass@host/db` |
| `private-key` | `-----BEGIN PRIVATE KEY----- …` blocks |
| `key-assignment`, `dotenv-value` | `API_KEY = "…"`, `SOME_SECRET=…` literal values |

References like `process.env.OPENAI_API_KEY`, `${VAR}` or `config.apiKey` are left untouched.

## Limitations (honest list)

- The skip rules are a built-in list, not a full `.gitignore` engine (it runs `git ls-files` only in `--diff` mode).
- `--compress` is deliberately light: it drops `//` and `#` comment-only lines and collapses blank lines — it does not minify code.
- Binary detection is a NUL-byte check plus an extension deny-list.
- Token counts are an estimate (`chars / 4`), not a real tokenizer.

## Tests

```bash
python3 -m unittest discover -s tests -v
```

## Related tools

- **AI Context Bundler — VS Code extension** (Free / Pro $9): https://marketplace.visualstudio.com/items?itemName=sebitlab.ai-context-bundler
- **ChatGPT PNG Prompt Viewer** — free browser tool that reads the prompt hidden in a ChatGPT PNG (no install, no upload): https://chatgpt-png-viewer.my99lover.workers.dev
- **2026 AI Basic Act self-check** — free 30-second web checklist for Korean businesses (Korean language): https://ai-basic-act-check.my99lover.workers.dev

## License

MIT — see [LICENSE](LICENSE).
