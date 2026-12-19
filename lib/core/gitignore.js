"use strict";
/**
 * Minimal but faithful .gitignore parser.
 *
 * Supported syntax:
 *   - blank lines and lines starting with `#` are ignored
 *   - `\#` and `\!` escapes
 *   - trailing `/` matches directories only
 *   - a leading `/` anchors the pattern to the .gitignore root
 *   - a pattern containing a `/` (anywhere but the end) is anchored, otherwise
 *     it matches at any depth
 *   - `*` matches anything except `/`, `**` matches across directories,
 *     `?` matches a single character, `[...]` character classes
 *   - `!pattern` negates a previous match
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.globToRegex = globToRegex;
exports.parseGitignoreRule = parseGitignoreRule;
exports.parseGitignore = parseGitignore;
exports.isIgnored = isIgnored;
function escapeRegex(text) {
    return text.replace(/[.+^${}()|[\]\\]/g, '\\$&');
}
function globToRegex(glob) {
    let out = '';
    for (let i = 0; i < glob.length; i++) {
        const c = glob[i];
        if (c === '*') {
            if (glob[i + 1] === '*') {
                // `**` — consume the run of stars
                while (glob[i + 1] === '*') {
                    i++;
                }
                if (glob[i + 1] === '/') {
                    i++;
                    out += '(?:.*/)?';
                }
                else {
                    out += '.*';
                }
            }
            else {
                out += '[^/]*';
            }
        }
        else if (c === '?') {
            out += '[^/]';
        }
        else if (c === '[') {
            const end = glob.indexOf(']', i + 1);
            if (end === -1) {
                out += '\\[';
            }
            else {
                let cls = glob.slice(i + 1, end);
                if (cls.startsWith('!')) {
                    cls = '^' + cls.slice(1);
                }
                out += '[' + cls.replace(/\\/g, '\\\\') + ']';
                i = end;
            }
        }
        else if (c === '/') {
            out += '/';
        }
        else {
            out += escapeRegex(c);
        }
    }
    return out;
}
function parseGitignoreRule(rawLine) {
    let line = rawLine.replace(/\r$/, '');
    if (!line.trim()) {
        return null;
    }
    if (line.startsWith('#')) {
        return null;
    }
    let negate = false;
    if (line.startsWith('!')) {
        negate = true;
        line = line.slice(1);
    }
    else if (line.startsWith('\\!')) {
        line = line.slice(1);
    }
    if (line.startsWith('\\#')) {
        line = line.slice(1);
    }
    let dirOnly = false;
    if (line.endsWith('/')) {
        dirOnly = true;
        line = line.replace(/\/+$/, '');
    }
    line = line.replace(/^\s+/, '');
    if (!line) {
        return null;
    }
    const anchored = line.includes('/');
    line = line.replace(/^\//, '');
    if (!line) {
        return null;
    }
    const body = globToRegex(line);
    const prefix = anchored ? '^' : '^(?:.*/)?';
    // The rule matches the path itself or anything below it.
    const regex = new RegExp(prefix + body + '(?:/.*)?$');
    return { pattern: rawLine.trim(), negate, dirOnly, regex };
}
function parseGitignore(content) {
    const rules = [];
    for (const line of content.split('\n')) {
        const rule = parseGitignoreRule(line);
        if (rule) {
            rules.push(rule);
        }
    }
    return rules;
}
/**
 * Returns true when `relativePath` (POSIX separators, relative to the
 * .gitignore location) is ignored by the given rules.
 */
function isIgnored(relativePath, isDirectory, rules) {
    const path = relativePath.replace(/\\/g, '/').replace(/^\.\//, '');
    let ignored = false;
    for (const rule of rules) {
        if (rule.dirOnly && !isDirectory) {
            // A directory-only rule still ignores files below a matching directory.
            // Those files are reached through their parent directory, so we test the
            // ancestor path instead of the file itself.
            const parts = path.split('/');
            let matchedAncestor = false;
            for (let i = 1; i < parts.length; i++) {
                if (rule.regex.test(parts.slice(0, i).join('/'))) {
                    matchedAncestor = true;
                    break;
                }
            }
            if (!matchedAncestor) {
                continue;
            }
            ignored = !rule.negate;
            continue;
        }
        if (rule.regex.test(path)) {
            ignored = !rule.negate;
        }
    }
    return ignored;
}
//# sourceMappingURL=gitignore.js.map