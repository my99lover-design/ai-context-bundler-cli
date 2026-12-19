"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LOCK_FILES = exports.BINARY_EXTENSIONS = exports.DEFAULT_EXCLUDED_DIRS = void 0;
exports.extensionOf = extensionOf;
exports.isBinaryExtension = isBinaryExtension;
exports.looksBinary = looksBinary;
exports.isExcludedDir = isExcludedDir;
exports.toPosix = toPosix;
exports.relativePath = relativePath;
exports.languageFor = languageFor;
exports.shouldIncludeFile = shouldIncludeFile;
const gitignore_1 = require("./gitignore");
const matcher_1 = require("./matcher");
/**
 * Small, dependency-free helpers for classifying files before they enter a
 * bundle.
 */
exports.DEFAULT_EXCLUDED_DIRS = [
    'node_modules',
    '.git',
    '.svn',
    '.hg',
    '.bzr',
    'bower_components',
    'dist',
    'out',
    'build',
    'coverage',
    '.next',
    '.nuxt',
    '.svelte-kit',
    '.cache',
    '.parcel-cache',
    '.turbo',
    '.venv',
    'venv',
    'env',
    '__pycache__',
    '.pytest_cache',
    '.mypy_cache',
    '.gradle',
    '.idea',
    'Pods',
    'DerivedData',
    'obj',
    '.terraform',
    '.serverless'
];
exports.BINARY_EXTENSIONS = new Set([
    '.png',
    '.jpg',
    '.jpeg',
    '.gif',
    '.bmp',
    '.ico',
    '.webp',
    '.avif',
    '.tif',
    '.tiff',
    '.psd',
    '.ai',
    '.sketch',
    '.fig',
    '.mp3',
    '.wav',
    '.flac',
    '.m4a',
    '.aac',
    '.ogg',
    '.mp4',
    '.mov',
    '.avi',
    '.mkv',
    '.webm',
    '.zip',
    '.gz',
    '.tgz',
    '.bz2',
    '.xz',
    '.7z',
    '.rar',
    '.tar',
    '.pdf',
    '.doc',
    '.docx',
    '.xls',
    '.xlsx',
    '.ppt',
    '.pptx',
    '.hwp',
    '.hwpx',
    '.ttf',
    '.otf',
    '.woff',
    '.woff2',
    '.eot',
    '.exe',
    '.dll',
    '.so',
    '.dylib',
    '.bin',
    '.dat',
    '.db',
    '.sqlite',
    '.sqlite3',
    '.class',
    '.jar',
    '.war',
    '.pyc',
    '.pyo',
    '.o',
    '.a',
    '.lib',
    '.vsix',
    '.crx'
]);
function extensionOf(filePath) {
    const base = filePath.replace(/\\/g, '/').split('/').pop() || '';
    const idx = base.lastIndexOf('.');
    if (idx <= 0) {
        return '';
    }
    return base.slice(idx).toLowerCase();
}
function isBinaryExtension(filePath) {
    return exports.BINARY_EXTENSIONS.has(extensionOf(filePath));
}
/**
 * Cheap binary sniff: a NUL byte in the first 8 KB is a strong signal.
 */
function looksBinary(buffer) {
    const limit = Math.min(buffer.length, 8192);
    for (let i = 0; i < limit; i++) {
        if (buffer[i] === 0) {
            return true;
        }
    }
    return false;
}
function isExcludedDir(name, extra = []) {
    return exports.DEFAULT_EXCLUDED_DIRS.includes(name) || extra.includes(name);
}
function toPosix(p) {
    return p.replace(/\\/g, '/');
}
function relativePath(root, target) {
    const r = toPosix(root).replace(/\/+$/, '');
    const t = toPosix(target);
    if (t === r) {
        return '';
    }
    if (t.startsWith(r + '/')) {
        return t.slice(r.length + 1);
    }
    return t;
}
const LANGUAGE_BY_EXTENSION = {
    '.ts': 'ts',
    '.tsx': 'tsx',
    '.js': 'js',
    '.jsx': 'jsx',
    '.mjs': 'js',
    '.cjs': 'js',
    '.json': 'json',
    '.jsonc': 'jsonc',
    '.md': 'md',
    '.markdown': 'md',
    '.py': 'python',
    '.sh': 'bash',
    '.bash': 'bash',
    '.zsh': 'bash',
    '.ps1': 'powershell',
    '.css': 'css',
    '.scss': 'scss',
    '.less': 'less',
    '.html': 'html',
    '.htm': 'html',
    '.vue': 'vue',
    '.svelte': 'svelte',
    '.yml': 'yaml',
    '.yaml': 'yaml',
    '.toml': 'toml',
    '.ini': 'ini',
    '.env': 'ini',
    '.sql': 'sql',
    '.go': 'go',
    '.rs': 'rust',
    '.java': 'java',
    '.kt': 'kotlin',
    '.kts': 'kotlin',
    '.cs': 'csharp',
    '.php': 'php',
    '.rb': 'ruby',
    '.swift': 'swift',
    '.c': 'c',
    '.h': 'c',
    '.cpp': 'cpp',
    '.hpp': 'cpp',
    '.cc': 'cpp',
    '.dart': 'dart',
    '.xml': 'xml',
    '.diff': 'diff',
    '.patch': 'diff',
    '.txt': 'text',
    '.csv': 'csv'
};
function languageFor(filePath) {
    const lower = filePath.toLowerCase();
    const base = lower.split('/').pop() || '';
    if (base === 'dockerfile') {
        return 'dockerfile';
    }
    if (base === 'makefile') {
        return 'makefile';
    }
    return LANGUAGE_BY_EXTENSION[extensionOf(filePath)] || 'text';
}
exports.LOCK_FILES = new Set([
    'package-lock.json',
    'yarn.lock',
    'pnpm-lock.yaml',
    'npm-shrinkwrap.json',
    'composer.lock',
    'cargo.lock',
    'poetry.lock',
    'pipfile.lock',
    'gemfile.lock',
    'go.sum',
    'bun.lockb'
]);
/**
 * Decides whether a relative path may enter the bundle (before reading it).
 * Binary sniffing of the content happens after the file is read.
 */
function shouldIncludeFile(candidate, options = {}) {
    const rel = toPosix(candidate.path);
    const parts = rel.split('/');
    for (let i = 0; i < parts.length - 1; i++) {
        if (isExcludedDir(parts[i])) {
            return { include: false, reason: `excluded directory: ${parts[i]}` };
        }
    }
    if (parts[parts.length - 1] === '.DS_Store') {
        return { include: false, reason: 'system file' };
    }
    if ((options.excludeLockFiles ?? true) &&
        exports.LOCK_FILES.has(parts[parts.length - 1].toLowerCase())) {
        return { include: false, reason: 'lock file' };
    }
    if (isBinaryExtension(rel)) {
        return { include: false, reason: 'binary file' };
    }
    const maxKB = options.maxFileSizeKB ?? 512;
    if (maxKB > 0 && candidate.size > maxKB * 1024) {
        return { include: false, reason: `larger than ${maxKB} KB` };
    }
    for (const pattern of options.extraExcludePatterns || []) {
        if ((0, matcher_1.createGlobMatcher)(pattern)(rel)) {
            return { include: false, reason: `matched exclude pattern: ${pattern}` };
        }
    }
    if (options.rules && options.rules.length > 0) {
        if ((0, gitignore_1.isIgnored)(rel, false, options.rules)) {
            return { include: false, reason: 'ignored by .gitignore' };
        }
    }
    return { include: true };
}
//# sourceMappingURL=files.js.map