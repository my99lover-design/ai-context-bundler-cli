"use strict";
/**
 * Parsing of `git status --porcelain` output, kept pure so it can be tested
 * without a repository.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseGitStatusPorcelain = parseGitStatusPorcelain;
exports.isBundleableChange = isBundleableChange;
exports.describeChanges = describeChanges;
function kindFor(code) {
    switch (code) {
        case 'A':
            return 'added';
        case 'M':
        case 'T':
            return 'modified';
        case 'D':
            return 'deleted';
        case 'R':
            return 'renamed';
        case 'C':
            return 'copied';
        case '?':
            return 'untracked';
        case 'U':
            return 'conflicted';
        default:
            return 'modified';
    }
}
/**
 * Parses porcelain (v1) output. Both staged and unstaged changes are returned;
 * when a path appears twice, the staged entry is kept and the unstaged flag is
 * merged in, so each file is bundled once.
 */
function parseGitStatusPorcelain(output) {
    const byPath = new Map();
    for (const rawLine of output.split('\n')) {
        const line = rawLine.replace(/\r$/, '');
        if (!line.trim()) {
            continue;
        }
        if (line.startsWith('##')) {
            continue;
        }
        const indexStatus = line[0];
        const workTreeStatus = line[1];
        let rest = line.slice(3);
        let oldPath;
        if (indexStatus === 'R' || indexStatus === 'C' || workTreeStatus === 'R' || workTreeStatus === 'C') {
            const arrow = rest.indexOf(' -> ');
            if (arrow !== -1) {
                oldPath = rest.slice(0, arrow);
                rest = rest.slice(arrow + 4);
            }
        }
        const path = rest.replace(/^"|"$/g, '');
        const staged = indexStatus !== ' ' && indexStatus !== '?';
        const code = indexStatus === '?' ? '?' : indexStatus !== ' ' ? indexStatus : workTreeStatus;
        const existing = byPath.get(path);
        if (existing) {
            existing.staged = existing.staged || staged;
            continue;
        }
        byPath.set(path, {
            path,
            oldPath,
            status: code,
            kind: kindFor(code),
            staged
        });
    }
    return Array.from(byPath.values()).sort((a, b) => a.path.localeCompare(b.path));
}
function isBundleableChange(change) {
    return change.kind !== 'deleted';
}
function describeChanges(changes) {
    const counts = new Map();
    for (const change of changes) {
        counts.set(change.kind, (counts.get(change.kind) || 0) + 1);
    }
    const order = ['added', 'modified', 'renamed', 'copied', 'untracked', 'deleted', 'conflicted'];
    return order
        .filter((kind) => counts.has(kind))
        .map((kind) => `${counts.get(kind)} ${kind}`)
        .join(', ');
}
//# sourceMappingURL=git.js.map