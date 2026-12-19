'use strict';

/**
 * ai-context-bundler-cli — bundle a folder or `git diff` changes into ONE clean
 * Markdown context for ChatGPT, Claude, Cursor, Copilot and any AI chat.
 *
 * Zero dependencies (Node 18+ built-ins only). API keys and other secrets are
 * masked (`[REDACTED]`) by default. The filtering, masking, compression and
 * Markdown-rendering core is shared with the "AI Context Bundler" VS Code
 * extension.
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const { buildBundle, buildFileTree, computeStats } = require('./core/bundler');
const {
  languageFor,
  looksBinary,
  isBinaryExtension,
  toPosix,
  shouldIncludeFile
} = require('./core/files');
const { parseGitignore } = require('./core/gitignore');
const { maskSensitive } = require('./core/masking');
const { compressText, supportsCommentRemoval } = require('./core/compress');
const { formatNumber } = require('./core/tokens');

const pkg = require('../package.json');

const USAGE = `ai-context-bundler — bundle a folder or git changes into one Markdown context for AI chat
Secrets (API keys, tokens, .env values) are masked as [REDACTED] by default.

Usage:
  ai-context-bundler [paths...] [options]

  paths                 files or folders to bundle (default: current folder)

Options:
  --diff                bundle git changes instead of whole files
  --staged              with --diff: only staged changes (git diff --cached)
  -o, --output FILE     write the bundle to FILE (default: stdout)
  -c, --clipboard       copy the bundle to the system clipboard
  --no-mask             do not redact API keys / secrets (not recommended)
  --compress            drop comment-only lines and collapse blank lines
  --tree-only           only include the file tree, not file contents
  --line-numbers        prefix each code line with its line number
  --max-size-kb N       skip files larger than N KB (default: 512)
  --include-lockfiles   include package-lock.json / yarn.lock / etc.
  --exclude GLOB        extra glob pattern to skip (repeatable)
  -V, --version         print the version
  -h, --help            show this help

Examples:
  npx ai-context-bundler-cli ./my-project -o bundle.md
  npx ai-context-bundler-cli ./my-project --clipboard
  npx ai-context-bundler-cli --diff --clipboard
  npx ai-context-bundler-cli --diff --staged -o review.md
  npx ai-context-bundler-cli src/api.ts src/auth.ts -o context.md
`;

function parseArgs(argv) {
  const out = {
    paths: [],
    diff: false,
    staged: false,
    output: null,
    clipboard: false,
    mask: true,
    compress: false,
    treeOnly: false,
    lineNumbers: false,
    maxSizeKb: 512,
    includeLockfiles: false,
    excludes: [],
    help: false,
    version: false,
    error: null
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const eq = arg.startsWith('--') ? arg.indexOf('=') : -1;
    const name = eq !== -1 ? arg.slice(0, eq) : arg;
    const inlineValue = eq !== -1 ? arg.slice(eq + 1) : null;

    const takeValue = () => {
      if (inlineValue !== null) return inlineValue;
      if (i + 1 >= argv.length) {
        out.error = `error: option ${name} requires a value`;
        return null;
      }
      return argv[++i];
    };

    switch (name) {
      case '-h':
      case '--help':
        out.help = true;
        break;
      case '-V':
      case '--version':
        out.version = true;
        break;
      case '--diff':
        out.diff = true;
        break;
      case '--staged':
        out.staged = true;
        break;
      case '-c':
      case '--clipboard':
        out.clipboard = true;
        break;
      case '--no-mask':
        out.mask = false;
        break;
      case '--compress':
        out.compress = true;
        break;
      case '--tree-only':
        out.treeOnly = true;
        break;
      case '--line-numbers':
        out.lineNumbers = true;
        break;
      case '--include-lockfiles':
        out.includeLockfiles = true;
        break;
      case '-o':
      case '--output': {
        const value = takeValue();
        if (value === null) return out;
        out.output = value;
        break;
      }
      case '--max-size-kb': {
        const value = takeValue();
        if (value === null) return out;
        const n = Number(value);
        if (!Number.isFinite(n) || n < 0) {
          out.error = `error: invalid --max-size-kb value: ${value}`;
          return out;
        }
        out.maxSizeKb = Math.floor(n);
        break;
      }
      case '--exclude': {
        const value = takeValue();
        if (value === null) return out;
        out.excludes.push(value);
        break;
      }
      default:
        if (arg.startsWith('-') && arg !== '-') {
          out.error = `error: unknown option: ${arg}`;
          return out;
        }
        out.paths.push(arg);
    }
  }

  if (out.paths.length === 0) {
    out.paths = ['.'];
  }
  return out;
}

/** Reads the root .gitignore and .git/info/exclude rules (if any). */
function readGitignoreRules(root) {
  const rules = [];
  for (const candidate of ['.gitignore', path.join('.git', 'info', 'exclude')]) {
    try {
      const text = fs.readFileSync(path.join(root, candidate), 'utf8');
      rules.push(...parseGitignore(text));
    } catch (_) {
      // no .gitignore here
    }
  }
  return rules;
}

/** Walks a folder and returns the files that pass the extension's filters. */
function walkFolder(root, options) {
  const candidates = [];

  const walk = (absDir, relPrefix) => {
    let entries;
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch (_) {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const abs = path.join(absDir, entry.name);
      const rel = toPosix(relPrefix ? `${relPrefix}/${entry.name}` : entry.name);

      if (entry.isDirectory()) {
        const verdict = shouldIncludeFile({ path: `${rel}/`, size: 0 }, options);
        if (verdict.include) {
          walk(abs, rel);
        }
      } else if (entry.isFile()) {
        let size = 0;
        try {
          size = fs.statSync(abs).size;
        } catch (_) {
          continue;
        }
        const verdict = shouldIncludeFile({ path: rel, size }, options);
        if (verdict.include) {
          candidates.push({ rel, abs, size });
        }
      }
    }
  };

  walk(root, '');
  candidates.sort((a, b) => a.rel.localeCompare(b.rel));
  return candidates;
}

function compressBody(content, rel) {
  const language = languageFor(rel);
  if (!supportsCommentRemoval(language) && language !== 'text') {
    return { content, changed: false };
  }
  const result = compressText(content, {
    removeComments: supportsCommentRemoval(language),
    language
  });
  return { content: result.text, changed: result.savedChars > 0 && result.text !== content };
}

/** Reads, masks and (optionally) compresses the candidate files. */
function readBundleFiles(candidates, options) {
  const files = [];
  for (const candidate of candidates) {
    let buffer;
    try {
      buffer = fs.readFileSync(candidate.abs);
    } catch (_) {
      continue;
    }
    if (looksBinary(buffer)) {
      continue;
    }

    let content = buffer.toString('utf8');
    let redactions = 0;
    let compressed = false;

    if (options.compress) {
      const result = compressBody(content, candidate.rel);
      content = result.content;
      compressed = result.changed;
    }
    if (options.mask) {
      const masked = maskSensitive(content, candidate.rel);
      content = masked.text;
      redactions = masked.redactions;
    }

    files.push({ path: candidate.rel, content, compressed, redactions });
  }
  return files;
}

function formatTimestamp(date, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(date);
    const get = (type) => parts.find((p) => p.type === type)?.value || '';
    return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
  } catch (_) {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

function localTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch (_) {
    return 'UTC';
  }
}

/** File-tree-only output (no file contents). */
function buildTreeOnlyBundle(files, options) {
  const stats = computeStats(files);
  const projectName = options.projectName || 'project';
  const timeZone = options.timeZone || 'UTC';
  const generatedAt = options.generatedAt || new Date();
  return (
    [
      `# AI Context Bundle — ${projectName}`,
      '',
      `Generated ${formatTimestamp(generatedAt, timeZone)} (${timeZone}) · ` +
        `${formatNumber(stats.fileCount)} files · ~${formatNumber(stats.totalTokens)} tokens (est.)`,
      '',
      '## File Tree',
      '',
      '```',
      buildFileTree(files.map((f) => f.path)),
      '```',
      ''
    ].join('\n')
  );
}

function buildFolderBundle(root, args) {
  const rules = readGitignoreRules(root);
  const filterOptions = {
    rules,
    extraExcludePatterns: args.excludes,
    maxFileSizeKB: args.maxSizeKb,
    excludeLockFiles: !args.includeLockfiles
  };
  const candidates = walkFolder(root, filterOptions);
  const files = readBundleFiles(candidates, { mask: args.mask, compress: args.compress });

  const projectName = path.basename(root) || 'project';
  const timeZone = localTimeZone();

  if (args.treeOnly) {
    return buildTreeOnlyBundle(files, { projectName, timeZone });
  }
  return buildBundle(files, {
    projectName,
    timeZone,
    includeLineNumbers: args.lineNumbers,
    includeTree: true,
    includeSummaryTable: false
  }).markdown;
}

/** Bundles a single file given on the command line. */
function buildSingleFileBundle(filePath, args) {
  const name = path.basename(filePath);
  let buffer;
  try {
    buffer = fs.readFileSync(filePath);
  } catch (err) {
    throw new Error(`cannot read file: ${filePath} (${err.message})`);
  }
  let content = buffer.toString('utf8');
  let redactions = 0;
  let compressed = false;
  if (args.compress) {
    const result = compressBody(content, name);
    content = result.content;
    compressed = result.changed;
  }
  if (args.mask) {
    const masked = maskSensitive(content, name);
    content = masked.text;
    redactions = masked.redactions;
  }
  return buildBundle([{ path: name, content, compressed, redactions }], {
    projectName: name,
    timeZone: localTimeZone(),
    includeLineNumbers: args.lineNumbers,
    includeTree: false,
    includeSummaryTable: false
  }).markdown;
}

function git(cwd, gitArgs) {
  const result = spawnSync('git', ['-C', cwd, ...gitArgs], {
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024
  });
  if (result.error) {
    throw new Error(result.error.message);
  }
  if (result.status !== 0) {
    throw new Error((result.stderr || '').trim() || `git failed: ${gitArgs.join(' ')}`);
  }
  return result.stdout;
}

function hasHead(repoRoot) {
  const result = spawnSync('git', ['-C', repoRoot, 'rev-parse', '--verify', 'HEAD'], {
    encoding: 'utf8'
  });
  return result.status === 0;
}

function splitDiffBlocks(patch) {
  if (!patch.trim()) {
    return [];
  }
  const blocks = [];
  let current = [];
  for (const line of patch.split(/\r?\n/)) {
    if (line.startsWith('diff --git ') && current.length > 0) {
      blocks.push(current.join('\n'));
      current = [];
    }
    current.push(line);
  }
  if (current.length > 0) {
    blocks.push(current.join('\n'));
  }
  return blocks.filter((block) => block.trim().length > 0);
}

function collectGitDiff(repoRoot, staged) {
  const diffArgs = ['--no-color', '-U3'];
  let patch;
  let namesOut;
  let untracked = [];

  if (staged) {
    patch = git(repoRoot, ['diff', '--cached', ...diffArgs]);
    namesOut = git(repoRoot, ['diff', '--cached', '--name-status']);
  } else if (hasHead(repoRoot)) {
    patch = git(repoRoot, ['diff', 'HEAD', ...diffArgs]);
    namesOut = git(repoRoot, ['diff', 'HEAD', '--name-status']);
    untracked = git(repoRoot, ['ls-files', '--others', '--exclude-standard'])
      .split('\n')
      .filter((n) => n.length > 0);
  } else {
    patch = git(repoRoot, ['diff', ...diffArgs]);
    namesOut = git(repoRoot, ['diff', '--name-status']);
    untracked = git(repoRoot, ['ls-files', '--others', '--exclude-standard'])
      .split('\n')
      .filter((n) => n.length > 0);
  }

  const names = namesOut
    .split('\n')
    .map((l) => l.replace(/\r$/, ''))
    .filter((l) => l.trim().length > 0);

  const blocks = splitDiffBlocks(patch);

  const untrackedBlocks = [];
  for (const rel of untracked) {
    const abs = path.join(repoRoot, ...rel.split('/'));
    let buffer;
    try {
      buffer = fs.readFileSync(abs);
    } catch (_) {
      continue;
    }
    if (isBinaryExtension(rel) || looksBinary(buffer)) {
      untrackedBlocks.push([rel, null]);
      continue;
    }
    untrackedBlocks.push([rel, buffer.toString('utf8')]);
  }

  return { names, untracked, blocks, untrackedBlocks };
}

function codeFence(text, lang) {
  let fence = '```';
  while (text.includes(fence)) {
    fence += '`';
  }
  return `${fence}${lang || ''}\n${text.replace(/\n+$/, '')}\n${fence}`;
}

function diffStatsLine(contents, redactions) {
  let chars = 0;
  let lines = 0;
  for (const text of contents) {
    chars += text.length;
    lines += (text.match(/\n/g) || []).length + 1;
  }
  const parts = [
    `${formatNumber(contents.length)} files`,
    `~${formatNumber(Math.floor(chars / 4))} tokens (est.)`,
    `${formatNumber(lines)} lines`
  ];
  if (redactions > 0) {
    parts.push(`${formatNumber(redactions)} secret(s) masked`);
  }
  return parts.join(' · ');
}

function buildDiffBundle(repoRoot, options) {
  const { names, untracked, blocks, untrackedBlocks } = collectGitDiff(
    repoRoot,
    Boolean(options.staged)
  );

  let totalRedactions = 0;

  const processedBlocks = blocks.map((block) => {
    if (!options.mask) return block;
    const masked = maskSensitive(block);
    totalRedactions += masked.redactions;
    return masked.text;
  });

  const processedUntracked = untrackedBlocks.map(([rel, text]) => {
    if (text === null) return [rel, null];
    let body = text;
    if (options.mask) {
      const masked = maskSensitive(body, rel);
      totalRedactions += masked.redactions;
      body = masked.text;
    }
    if (options.compress) {
      body = compressBody(body, rel).content;
    }
    return [rel, body];
  });

  const changeLines = [...names, ...untracked.map((rel) => `?? ${rel}`)];
  const summaryContents = [
    ...processedBlocks,
    ...processedUntracked.map(([, body]) => body || '')
  ];

  const title = `# AI Context Bundle — ${path.basename(repoRoot)} (git ${
    options.staged ? 'staged changes' : 'changes'
  })`;
  const timeZone = localTimeZone();

  const lines = [
    title,
    `Generated ${formatTimestamp(new Date(), timeZone)} (${timeZone}) · ${diffStatsLine(
      summaryContents,
      totalRedactions
    )}`,
    '',
    '## Changed files'
  ];
  lines.push(...(changeLines.length > 0 ? changeLines : ['(no changes)']));

  if (processedBlocks.length > 0) {
    lines.push('', '## Diffs (unified)');
    for (const block of processedBlocks) {
      lines.push('', codeFence(block, 'diff'));
    }
  }

  if (processedUntracked.length > 0) {
    lines.push('', '## New (untracked) files');
    for (const [rel, body] of processedUntracked) {
      lines.push('', `### ${rel}`);
      if (body === null) {
        lines.push('_(binary file — contents not included)_');
      } else {
        lines.push('', codeFence(body, languageFor(rel)));
      }
    }
  }

  return lines.join('\n') + '\n';
}

function copyToClipboard(text) {
  const platform = process.platform;
  const candidates = [];
  if (platform === 'darwin') {
    candidates.push(['pbcopy', []]);
  } else if (platform === 'win32') {
    candidates.push(['clip', []]);
  } else {
    candidates.push(['wl-copy', []], ['xclip', ['-selection', 'clipboard']], ['xsel', ['--clipboard', '--input']], ['clip.exe', []]);
  }
  for (const [command, args] of candidates) {
    try {
      const result = spawnSync(command, args, { input: text });
      if (result.status === 0) {
        return true;
      }
    } catch (_) {
      // try the next clipboard tool
    }
  }
  return false;
}

function main(argv, io) {
  const out = io && io.stdout ? io.stdout : process.stdout;
  const err = io && io.stderr ? io.stderr : process.stderr;
  const cwd = (io && io.cwd) || process.cwd();

  const args = parseArgs(argv);
  if (args.error) {
    err.write(args.error + '\n');
    return 2;
  }
  if (args.help) {
    out.write(USAGE);
    return 0;
  }
  if (args.version) {
    out.write(pkg.version + '\n');
    return 0;
  }

  let bundle;
  try {
    if (args.diff) {
      const repoArg = path.resolve(cwd, args.paths[0] || '.');
      let top;
      try {
        top = git(repoArg, ['rev-parse', '--show-toplevel']).trim();
      } catch (_) {
        err.write('error: not inside a git repository\n');
        return 2;
      }
      bundle = buildDiffBundle(path.resolve(top), {
        staged: args.staged,
        mask: args.mask,
        compress: args.compress
      });
    } else {
      const roots = args.paths.map((p) => path.resolve(cwd, p));
      if (roots.length === 1 && fs.existsSync(roots[0]) && fs.statSync(roots[0]).isFile()) {
        bundle = buildSingleFileBundle(roots[0], args);
      } else {
        const parts = [];
        for (const root of roots) {
          if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
            err.write(`error: not a folder: ${root}\n`);
            return 2;
          }
          parts.push(buildFolderBundle(root, args));
        }
        bundle = parts.join('\n');
      }
    }
  } catch (error) {
    err.write(`error: ${error.message}\n`);
    return 2;
  }

  if (args.output) {
    const outputPath = path.resolve(cwd, args.output);
    fs.writeFileSync(outputPath, bundle, 'utf8');
    err.write(`Wrote ${args.output} (${formatNumber(bundle.length)} chars)\n`);
  } else {
    out.write(bundle);
  }

  if (args.clipboard) {
    if (copyToClipboard(bundle)) {
      err.write(`Copied to clipboard (${formatNumber(bundle.length)} chars)\n`);
    } else {
      err.write('error: could not copy to clipboard (no pbcopy/clip/wl-copy/xclip/xsel found)\n');
      return 1;
    }
  }

  return 0;
}

module.exports = {
  main,
  parseArgs,
  buildFolderBundle,
  buildSingleFileBundle,
  buildDiffBundle,
  collectGitDiff,
  walkFolder,
  USAGE
};
