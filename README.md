# ai-context-bundler-cli

> ⏳ **EDGE30 · D-1 — 30% off ends Dec 22, 2026 15:45 KST.** Pro $9 → **$6.30** · All-in-One Bundle $19 → **$13.30** with code `EDGE30` (auto-applied at checkout) · 30-day money-back guarantee.
> **→ Direct checkout: [Pro $6.30](https://lovelife465.gumroad.com/l/ai-context-bundler-pro?wanted=true) · [All-in-One Bundle $13.30](https://lovelife465.gumroad.com/l/ai-dev-bundle?wanted=true)**

**Bundle a folder or `git diff` changes into ONE clean Markdown context for ChatGPT, Claude, Cursor, Copilot, Windsurf, Cline, Gemini or any AI chat — API keys masked by default.**

> **Prefer one click in your editor?**
> **AI Context Bundler** is the VS Code extension version — right-click a folder or pick *Bundle Git Changes*, and paste straight into your AI chat.
> → VS Code Marketplace (Free): https://marketplace.visualstudio.com/items?itemName=sebitlab.ai-context-bundler
> → Open VSX (Cursor / VSCodium / Windsurf): https://open-vsx.org/extension/sebitlab-ai/ai-context-bundler
> → Pro license ($9 once → **$6.30** with EDGE30 — unlimited files, secret masking, compression, git change bundling): https://lovelife465.gumroad.com/l/ai-context-bundler-pro?wanted=true

## Free vs Pro vs All-in-One Bundle

| | **Free** — VS Code / Open VSX / npm CLI | **Pro** — $9 one-time | **All-in-One Bundle** — $19 (4 tools) |
| --- | --- | --- | --- |
| What you get | This CLI (`npx ai-context-bundler-cli`) · AI Context Bundler VS Code extension · Open VSX build | AI Context Bundler Pro: unlimited files per bundle, secret masking, compression, Git change bundling | AI Context Bundler Pro + Library Exporter for ChatGPT + SpecSnap (Figma) + SheetQuote Pro (Google Sheets) |
| Files per bundle | CLI: unlimited · VS Code extension: 10 | unlimited | unlimited (all 4 tools) |
| Price | $0 | $9 — code **EDGE30** → $6.30 (until Dec 22, 2026 15:45 KST) | $19 — code **EDGE30** → $13.30 (individually $39) |
| Links | `npx ai-context-bundler-cli` · [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=sebitlab.ai-context-bundler) · [Open VSX](https://open-vsx.org/extension/sebitlab-ai/ai-context-bundler) | https://lovelife465.gumroad.com/l/ai-context-bundler-pro?wanted=true | https://lovelife465.gumroad.com/l/ai-dev-bundle?wanted=true |

---

Pasting files into an AI chat one by one wastes time and breaks context. This CLI turns a project folder, a list of files, or your current Git changes into a single well-structured Markdown document — file tree, per-file token estimates, fenced code blocks — and copies it to your clipboard or writes it to a file.

- **Zero dependencies** — Node.js 18+ built-ins only
- **Secrets masked by default** — OpenAI / Anthropic / Google / GitHub / AWS / Slack / Stripe / Apify / npm / Hugging Face / Supabase keys, JWTs, private-key blocks, bearer tokens, `KEY=value` assignments and `.env` values become `[REDACTED]`
- **Folder mode** — recursive scan; skips `node_modules`, `.git`, virtualenvs, build output, lockfiles and binary files automatically, and respects `.gitignore`
- **Git mode** — `--diff` bundles your uncommitted changes (staged + unstaged + untracked files), `--staged` only what is staged
- **Output anywhere** — stdout, `-o bundle.md`, or `--clipboard`
- **100% local** — no network, no telemetry

## Install

```bash
npx ai-context-bundler-cli ./my-project -o bundle.md
# or install it globally
npm i -g ai-context-bundler-cli
ai-context-bundler ./my-project -o bundle.md
```

## Usage

```bash
# Whole project folder → bundle.md
npx ai-context-bundler-cli ./my-project -o bundle.md

# Whole project folder → clipboard, then paste into ChatGPT / Claude / Cursor
npx ai-context-bundler-cli ./my-project --clipboard

# Only your Git changes (staged + unstaged + untracked) → clipboard
npx ai-context-bundler-cli --diff --clipboard

# Only staged changes (great for "review this before I commit")
npx ai-context-bundler-cli --diff --staged -o review.md

# Just the file tree (to ask "where should I add feature X?")
npx ai-context-bundler-cli ./my-project --tree-only

# Specific files
npx ai-context-bundler-cli src/api.ts src/auth.ts -o context.md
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
| `--version` | Print the version |
| `--help` | Show help |

### Sample output (folder mode)

````markdown
# AI Context Bundle — my-app

Generated 2026-12-19 11:38 (Asia/Seoul) · 2 files · ~1,205 tokens (est.)

> Paste this whole document into your AI assistant as project context.

## File Tree

```
src/
  api.ts
README.md
```

## Files

### README.md

_~410 tokens · 22 lines_

```markdown
# My App
...
```

### src/api.ts

_~820 tokens · 64 lines · 2 secrets masked_

```ts
export async function fetchUser(id: string) { ... }
```
````

### Sample output (git diff mode)

````markdown
# AI Context Bundle — my-app (git changes)

Generated 2026-12-19 11:38 (Asia/Seoul) · 2 files · ~1,204 tokens (est.) · 88 lines

## Changed files
M	src/lib/api.ts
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

- `.gitignore` support covers the common syntax (globs, `**`, `!` negation, directory-only rules at the root).
- `--compress` is deliberately light: it drops comment-only lines and collapses blank lines — it does not minify code.
- Binary detection is a NUL-byte check plus an extension deny-list.
- Token counts are an estimate (`chars / 4`), not a real tokenizer.

## Related tools

- **AI Context Bundler — VS Code extension** (Free / Pro $9): https://marketplace.visualstudio.com/items?itemName=sebitlab.ai-context-bundler · https://open-vsx.org/extension/sebitlab-ai/ai-context-bundler
- **Python CLI** (same idea, Python 3.8+): https://github.com/my99lover-design/ai-context-bundler-cli
- **ChatGPT PNG Prompt Viewer** — free browser tool that reads the prompt hidden in a ChatGPT PNG: https://chatgpt-png-viewer.my99lover.workers.dev
- **2026 AI Basic Act self-check** — free 30-second web checklist for Korean businesses: https://ai-basic-act-check.my99lover.workers.dev

## License

MIT — see [LICENSE](LICENSE).
