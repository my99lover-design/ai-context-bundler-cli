"use strict";
/**
 * Token-saving compression (Pro).
 *
 * The hard part is removing comments without touching URLs, strings,
 * template literals or regex-ish content. A tiny scanner tracks quote state
 * and the previous significant character.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.supportsCommentRemoval = supportsCommentRemoval;
exports.removeComments = removeComments;
exports.trimTrailingWhitespace = trimTrailingWhitespace;
exports.collapseBlankLines = collapseBlankLines;
exports.stripBlankLines = stripBlankLines;
exports.compressText = compressText;
const HASH_COMMENT_LANGS = new Set([
    'python',
    'bash',
    'ruby',
    'yaml',
    'toml',
    'ini',
    'makefile',
    'dockerfile',
    'r',
    'perl',
    'powershell'
]);
const SLASH_COMMENT_LANGS = new Set([
    'ts',
    'tsx',
    'js',
    'jsx',
    'jsonc',
    'java',
    'c',
    'cpp',
    'csharp',
    'go',
    'rust',
    'kotlin',
    'swift',
    'dart',
    'php',
    'scss',
    'less',
    'css',
    'vue',
    'svelte'
]);
function supportsCommentRemoval(language) {
    if (!language) {
        return false;
    }
    return HASH_COMMENT_LANGS.has(language) || SLASH_COMMENT_LANGS.has(language);
}
function removeComments(text, language) {
    const lang = language || '';
    const hashMode = HASH_COMMENT_LANGS.has(lang);
    const slashMode = SLASH_COMMENT_LANGS.has(lang);
    if (!hashMode && !slashMode) {
        return text;
    }
    let out = '';
    let i = 0;
    const n = text.length;
    let quote = null;
    let lineStart = true;
    const hashIsComment = (index) => {
        // Python/shell `#` starts a comment at line start or after whitespace.
        if (index === 0) {
            return true;
        }
        const prev = text[index - 1];
        return prev === ' ' || prev === '\t' || prev === '\n' || prev === '(' || prev === ',';
    };
    while (i < n) {
        const c = text[i];
        const next = text[i + 1];
        if (quote) {
            out += c;
            if (c === '\\' && i + 1 < n) {
                out += text[i + 1];
                i += 2;
                continue;
            }
            if (c === quote) {
                quote = null;
            }
            if (c === '\n') {
                lineStart = true;
            }
            i++;
            continue;
        }
        if (c === '"' || c === "'" || c === '`') {
            quote = c;
            out += c;
            lineStart = false;
            i++;
            continue;
        }
        if (slashMode && c === '/' && next === '/') {
            // Keep the URL scheme intact: `https://...`
            const prev = out.length > 0 ? out[out.length - 1] : '\n';
            const isUrlColon = prev === ':';
            if (isUrlColon) {
                out += c;
                i++;
                continue;
            }
            while (i < n && text[i] !== '\n') {
                i++;
            }
            continue;
        }
        if (slashMode && c === '/' && next === '*') {
            const end = text.indexOf('*/', i + 2);
            if (end === -1) {
                break;
            }
            i = end + 2;
            continue;
        }
        if (hashMode && c === '#' && hashIsComment(i)) {
            while (i < n && text[i] !== '\n') {
                i++;
            }
            continue;
        }
        if (c === '\n') {
            lineStart = true;
            out += c;
            i++;
            continue;
        }
        if (lineStart && c !== ' ' && c !== '\t') {
            lineStart = false;
        }
        out += c;
        i++;
    }
    return out;
}
function trimTrailingWhitespace(text) {
    return text
        .split('\n')
        .map((line) => line.replace(/[ \t]+$/, ''))
        .join('\n');
}
function collapseBlankLines(text, maxBlank = 1) {
    const lines = text.split('\n');
    const result = [];
    let blanks = 0;
    for (const line of lines) {
        if (line.trim() === '') {
            blanks++;
            if (blanks <= maxBlank) {
                result.push('');
            }
        }
        else {
            blanks = 0;
            result.push(line);
        }
    }
    return result.join('\n');
}
function stripBlankLines(text) {
    return text
        .split('\n')
        .filter((line) => line.trim() !== '')
        .join('\n');
}
/**
 * Applies compression and reports how many characters were saved, so the
 * caller can show "saved 1,240 chars (~310 tokens)".
 */
function compressText(text, options = {}) {
    const original = text;
    let result = text;
    if (options.removeComments) {
        result = removeComments(result, options.language);
    }
    if (options.trimTrailingWhitespace !== false) {
        result = trimTrailingWhitespace(result);
    }
    if (options.stripBlankLines) {
        result = stripBlankLines(result);
    }
    else if (options.collapseBlankLines !== false) {
        result = collapseBlankLines(result, 1);
    }
    result = result.replace(/^\n+/, '').replace(/\n+$/, '') + '\n';
    return { text: result, savedChars: original.length - result.length };
}
//# sourceMappingURL=compress.js.map