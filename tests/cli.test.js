'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { main, parseArgs } = require('../lib/cli');

function makeTempDir(prefix = 'acb-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(root, rel, content) {
  const abs = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
  return abs;
}

function runCli(argv, cwd) {
  let stdout = '';
  let stderr = '';
  const code = main(argv, {
    stdout: { write: (s) => { stdout += s; return true; } },
    stderr: { write: (s) => { stderr += s; return true; } },
    cwd
  });
  return { code, stdout, stderr };
}

// Build fake secrets at runtime so no real-looking token literals live in the source.
const FAKE_OPENAI = 'sk-' + 'proj-' + 'A1b2C3d4E5f6G7h8I9j0K1l2';
const FAKE_GH = 'ghp_' + 'x1y2z3a4b5c6d7e8f9g0h1i2j3k4l5m6';

test('parseArgs: defaults to the current folder', () => {
  const args = parseArgs([]);
  assert.deepEqual(args.paths, ['.']);
  assert.equal(args.mask, true);
  assert.equal(args.maxSizeKb, 512);
  assert.equal(args.error, null);
});

test('parseArgs: flags and repeatable --exclude', () => {
  const args = parseArgs([
    'src',
    '--diff',
    '--staged',
    '-o',
    'out.md',
    '--no-mask',
    '--compress',
    '--tree-only',
    '--line-numbers',
    '--max-size-kb=100',
    '--include-lockfiles',
    '--exclude',
    '*.min.js',
    '--exclude=dist/**'
  ]);
  assert.deepEqual(args.paths, ['src']);
  assert.equal(args.diff, true);
  assert.equal(args.staged, true);
  assert.equal(args.output, 'out.md');
  assert.equal(args.mask, false);
  assert.equal(args.compress, true);
  assert.equal(args.treeOnly, true);
  assert.equal(args.lineNumbers, true);
  assert.equal(args.maxSizeKb, 100);
  assert.equal(args.includeLockfiles, true);
  assert.deepEqual(args.excludes, ['*.min.js', 'dist/**']);
});

test('parseArgs: unknown option is an error', () => {
  const args = parseArgs(['--bogus']);
  assert.match(args.error, /unknown option/);
});

test('folder bundle: tree, files, masking and token estimate', () => {
  const dir = makeTempDir();
  writeFile(dir, 'src/a.js', `const key = "${FAKE_OPENAI}";\nconsole.log(key);\n`);
  writeFile(dir, 'README.md', '# Demo\n');

  const { code, stdout, stderr } = runCli([dir]);
  assert.equal(code, 0, stderr);
  assert.match(stdout, /^# AI Context Bundle — acb-test-/);
  assert.match(stdout, /## File Tree/);
  assert.match(stdout, /### src\/a\.js/);
  assert.match(stdout, /### README\.md/);
  assert.match(stdout, /tokens \(est\.\)/);
  assert.ok(!stdout.includes(FAKE_OPENAI), 'secret must be redacted');
  assert.match(stdout, /\[REDACTED\]/);
});

test('folder bundle: --no-mask leaves secrets untouched', () => {
  const dir = makeTempDir();
  writeFile(dir, 'a.js', `const key = "${FAKE_OPENAI}";\n`);

  const { code, stdout } = runCli([dir, '--no-mask']);
  assert.equal(code, 0);
  assert.ok(stdout.includes(FAKE_OPENAI));
});

test('folder bundle: skips node_modules, binaries and lock files by default', () => {
  const dir = makeTempDir();
  writeFile(dir, 'index.js', 'console.log(1);\n');
  writeFile(dir, 'node_modules/pkg/index.js', 'module.exports = 1;\n');
  writeFile(dir, 'package-lock.json', '{}\n');
  writeFile(dir, 'logo.png', 'binary-ish');

  const { code, stdout } = runCli([dir]);
  assert.equal(code, 0);
  assert.match(stdout, /### index\.js/);
  assert.ok(!stdout.includes('node_modules'));
  assert.ok(!stdout.includes('package-lock.json'));
  assert.ok(!stdout.includes('logo.png'));
});

test('folder bundle: --include-lockfiles includes lock files', () => {
  const dir = makeTempDir();
  writeFile(dir, 'index.js', 'console.log(1);\n');
  writeFile(dir, 'package-lock.json', '{"lockfileVersion":3}\n');

  const { code, stdout } = runCli([dir, '--include-lockfiles']);
  assert.equal(code, 0);
  assert.match(stdout, /### package-lock\.json/);
});

test('folder bundle: --exclude glob skips matching files', () => {
  const dir = makeTempDir();
  writeFile(dir, 'app.js', 'console.log(1);\n');
  writeFile(dir, 'app.min.js', 'console.log(1);\n');

  const { code, stdout } = runCli([dir, '--exclude', '*.min.js']);
  assert.equal(code, 0);
  assert.match(stdout, /### app\.js/);
  assert.ok(!stdout.includes('app.min.js'));
});

test('folder bundle: respects .gitignore', () => {
  const dir = makeTempDir();
  writeFile(dir, '.gitignore', 'secret-notes/\n*.log\n');
  writeFile(dir, 'app.js', 'console.log(1);\n');
  writeFile(dir, 'debug.log', 'log line\n');
  writeFile(dir, 'secret-notes/plan.md', 'private\n');

  const { code, stdout } = runCli([dir]);
  assert.equal(code, 0);
  assert.match(stdout, /### app\.js/);
  assert.ok(!stdout.includes('### debug.log'));
  assert.ok(!stdout.includes('log line'));
  assert.ok(!stdout.includes('plan.md'));
  assert.ok(!stdout.includes('private'));
});

test('folder bundle: --tree-only omits file contents', () => {
  const dir = makeTempDir();
  writeFile(dir, 'src/a.js', 'console.log(1);\n');

  const { code, stdout } = runCli([dir, '--tree-only']);
  assert.equal(code, 0);
  assert.match(stdout, /## File Tree/);
  assert.ok(!stdout.includes('## Files'));
  assert.ok(!stdout.includes('console.log(1)'));
});

test('folder bundle: --line-numbers prefixes code lines', () => {
  const dir = makeTempDir();
  writeFile(dir, 'a.js', 'const a = 1;\nconst b = 2;\n');

  const { code, stdout } = runCli([dir, '--line-numbers']);
  assert.equal(code, 0);
  assert.match(stdout, /1 \| const a = 1;/);
  assert.match(stdout, /2 \| const b = 2;/);
});

test('folder bundle: --max-size-kb skips large files', () => {
  const dir = makeTempDir();
  writeFile(dir, 'small.txt', 'hi\n');
  writeFile(dir, 'big.txt', 'x'.repeat(3000));

  const { code, stdout } = runCli([dir, '--max-size-kb', '1']);
  assert.equal(code, 0);
  assert.match(stdout, /### small\.txt/);
  assert.ok(!stdout.includes('big.txt'));
});

test('folder bundle: --compress drops comment-only lines', () => {
  const dir = makeTempDir();
  writeFile(dir, 'a.js', '// a comment\nconst a = 1;\n\n\n\nconst b = 2;\n');

  const { code, stdout } = runCli([dir, '--compress']);
  assert.equal(code, 0);
  assert.ok(!stdout.includes('// a comment'));
  assert.match(stdout, /const a = 1;/);
});

test('folder bundle: -o writes the bundle to a file', () => {
  const dir = makeTempDir();
  writeFile(dir, 'a.js', 'const a = 1;\n');
  const outPath = path.join(dir, 'bundle.md');

  const { code, stdout, stderr } = runCli([dir, '-o', outPath]);
  assert.equal(code, 0, stderr);
  assert.equal(stdout, '');
  assert.match(stderr, /Wrote/);
  const written = fs.readFileSync(outPath, 'utf8');
  assert.match(written, /# AI Context Bundle/);
});

test('single file: bundles just that file', () => {
  const dir = makeTempDir();
  const file = writeFile(dir, 'src/api.ts', `export const k = "${FAKE_GH}";\n`);

  const { code, stdout } = runCli([file]);
  assert.equal(code, 0);
  assert.match(stdout, /### api\.ts/);
  assert.ok(!stdout.includes(FAKE_GH));
  assert.match(stdout, /\[REDACTED\]/);
});

test('folder bundle: missing path exits with code 2', () => {
  const dir = makeTempDir();
  const { code, stderr } = runCli([path.join(dir, 'nope')]);
  assert.equal(code, 2);
  assert.match(stderr, /not a folder/);
});

test('--version prints the package version', () => {
  const { code, stdout } = runCli(['--version']);
  assert.equal(code, 0);
  assert.match(stdout.trim(), /^\d+\.\d+\.\d+$/);
});

test('--help prints usage', () => {
  const { code, stdout } = runCli(['--help']);
  assert.equal(code, 0);
  assert.match(stdout, /Usage:/);
  assert.match(stdout, /--diff/);
});

function initGitRepo(dir) {
  const git = (args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
  git(['init', '-q']);
  git(['config', 'user.email', 'test@example.com']);
  git(['config', 'user.name', 'Test']);
  return git;
}

test('--diff bundles changed and untracked files', () => {
  const dir = makeTempDir();
  const git = initGitRepo(dir);
  writeFile(dir, 'app.js', 'const a = 1;\n');
  git(['add', '.']);
  git(['commit', '-q', '-m', 'init']);

  writeFile(dir, 'app.js', `const a = 2;\nconst key = "${FAKE_OPENAI}";\n`);
  writeFile(dir, 'new-file.js', 'export const n = 1;\n');

  const { code, stdout, stderr } = runCli(['--diff'], dir);
  assert.equal(code, 0, stderr);
  assert.match(stdout, /^# AI Context Bundle — .* \(git changes\)/);
  assert.match(stdout, /## Changed files/);
  assert.match(stdout, /## Diffs \(unified\)/);
  assert.match(stdout, /## New \(untracked\) files/);
  assert.match(stdout, /### new-file\.js/);
  assert.match(stdout, /\?\? new-file\.js/);
  assert.ok(!stdout.includes(FAKE_OPENAI), 'secret in diff must be redacted');
});

test('--diff --staged only includes staged changes', () => {
  const dir = makeTempDir();
  const git = initGitRepo(dir);
  writeFile(dir, 'app.js', 'const a = 1;\n');
  writeFile(dir, 'other.js', 'const b = 1;\n');
  git(['add', '.']);
  git(['commit', '-q', '-m', 'init']);

  writeFile(dir, 'app.js', 'const a = 2;\n');
  writeFile(dir, 'other.js', 'const b = 2;\n');
  git(['add', 'app.js']);

  const { code, stdout, stderr } = runCli(['--diff', '--staged'], dir);
  assert.equal(code, 0, stderr);
  assert.match(stdout, /\(git staged changes\)/);
  assert.match(stdout, /app\.js/);
  assert.ok(!stdout.includes('other.js'));
});

test('--diff outside a git repository exits with code 2', () => {
  const dir = makeTempDir();
  const { code, stderr } = runCli(['--diff'], dir);
  assert.equal(code, 2);
  assert.match(stderr, /not inside a git repository/);
});
