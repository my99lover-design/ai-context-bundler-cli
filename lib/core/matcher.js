"use strict";
/**
 * Glob matcher used for the user-configured `aiContextBundler.exclude`
 * patterns. Patterns are matched against workspace-relative POSIX paths.
 *
 *   "**\/generated/**"  -> any file inside a generated folder
 *   "*.min.js"          -> any .min.js file at any depth
 *   "docs/private/**"   -> everything under docs/private
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.createGlobMatcher = createGlobMatcher;
function globToRegexSource(glob) {
    let out = '';
    for (let i = 0; i < glob.length; i++) {
        const c = glob[i];
        if (c === '*') {
            if (glob[i + 1] === '*') {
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
                out += '[' + cls + ']';
                i = end;
            }
        }
        else if ('.+^${}()|\\'.includes(c)) {
            out += '\\' + c;
        }
        else {
            out += c;
        }
    }
    return out;
}
function createGlobMatcher(pattern) {
    const trimmed = pattern.trim().replace(/^\.\//, '');
    if (!trimmed) {
        return () => false;
    }
    const anchored = trimmed.includes('/');
    let source = globToRegexSource(trimmed);
    if (trimmed.endsWith('/')) {
        source += '(?:.*)?';
    }
    const prefix = anchored ? '^' : '^(?:.*/)?';
    let regex;
    try {
        regex = new RegExp(prefix + source + '$');
    }
    catch {
        return () => false;
    }
    return (path) => regex.test(path.replace(/\\/g, '/').replace(/^\.\//, ''));
}
//# sourceMappingURL=matcher.js.map