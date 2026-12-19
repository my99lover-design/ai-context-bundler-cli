"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildFileTree = buildFileTree;
exports.computeStats = computeStats;
exports.buildBundle = buildBundle;
exports.sortPathsForBundle = sortPathsForBundle;
const files_1 = require("./files");
const tokens_1 = require("./tokens");
function emptyNode() {
    return { children: new Map(), isFile: false };
}
function buildFileTree(paths) {
    const root = emptyNode();
    for (const raw of paths) {
        const path = (0, files_1.toPosix)(raw).replace(/^\.\//, '');
        if (!path) {
            continue;
        }
        const parts = path.split('/');
        let node = root;
        for (let i = 0; i < parts.length; i++) {
            const part = parts[i];
            let child = node.children.get(part);
            if (!child) {
                child = emptyNode();
                node.children.set(part, child);
            }
            if (i === parts.length - 1) {
                child.isFile = true;
            }
            node = child;
        }
    }
    const lines = [];
    const walk = (node, depth) => {
        const entries = Array.from(node.children.entries()).sort((a, b) => {
            const aDir = !a[1].isFile && a[1].children.size > 0;
            const bDir = !b[1].isFile && b[1].children.size > 0;
            if (aDir !== bDir) {
                return aDir ? -1 : 1;
            }
            return a[0].localeCompare(b[0]);
        });
        for (const [name, child] of entries) {
            const isDir = !child.isFile && child.children.size > 0;
            lines.push(`${'  '.repeat(depth)}${name}${isDir ? '/' : ''}`);
            if (isDir) {
                walk(child, depth + 1);
            }
        }
    };
    walk(root, 0);
    return lines.join('\n');
}
function fenceFor(content) {
    let longest = 0;
    const matches = content.match(/`{3,}/g);
    if (matches) {
        for (const m of matches) {
            longest = Math.max(longest, m.length);
        }
    }
    return '`'.repeat(Math.max(3, longest + 1));
}
function addLineNumbers(content) {
    const lines = content.split('\n');
    if (lines.length > 0 && lines[lines.length - 1] === '') {
        lines.pop();
    }
    const width = String(lines.length).length;
    return lines
        .map((line, i) => `${String(i + 1).padStart(width, ' ')} | ${line}`)
        .join('\n');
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
    }
    catch {
        return date.toISOString().slice(0, 16).replace('T', ' ');
    }
}
function computeStats(files) {
    const perFile = files.map((file) => {
        const est = (0, tokens_1.estimateTokens)(file.content);
        return {
            path: file.path,
            tokens: est.tokens,
            lines: est.lines,
            redactions: file.redactions || 0
        };
    });
    return {
        fileCount: files.length,
        totalTokens: perFile.reduce((sum, f) => sum + f.tokens, 0),
        totalChars: files.reduce((sum, f) => sum + f.content.length, 0),
        totalLines: perFile.reduce((sum, f) => sum + f.lines, 0),
        redactions: perFile.reduce((sum, f) => sum + f.redactions, 0),
        perFile
    };
}
function sortPaths(paths) {
    return [...paths].sort((a, b) => a.localeCompare(b));
}
function buildBundle(files, options = {}) {
    const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
    const stats = computeStats(sorted);
    const projectName = options.projectName || 'project';
    const timeZone = options.timeZone || 'UTC';
    const generatedAt = options.generatedAt || new Date();
    const header = [];
    header.push(`# AI Context Bundle — ${projectName}`);
    header.push('');
    header.push(`Generated ${formatTimestamp(generatedAt, timeZone)} (${timeZone}) · ` +
        `${(0, tokens_1.formatNumber)(stats.fileCount)} files · ` +
        `~${(0, tokens_1.formatNumber)(stats.totalTokens)} tokens (est.)`);
    if (options.headerNote) {
        header.push('');
        header.push(options.headerNote);
    }
    header.push('');
    header.push('> Paste this whole document into your AI assistant as project context.');
    header.push('');
    const sections = [...header];
    if (options.includeTree !== false) {
        sections.push('## File Tree');
        sections.push('');
        sections.push('```');
        sections.push(buildFileTree(sorted.map((f) => f.path)));
        sections.push('```');
        sections.push('');
    }
    if (options.includeSummaryTable) {
        sections.push('## Summary');
        sections.push('');
        sections.push('| File | Lines | Tokens (est.) |');
        sections.push('| --- | ---: | ---: |');
        for (const entry of stats.perFile) {
            sections.push(`| \`${entry.path}\` | ${(0, tokens_1.formatNumber)(entry.lines)} | ~${(0, tokens_1.formatNumber)(entry.tokens)} |`);
        }
        sections.push(`| **Total** | **${(0, tokens_1.formatNumber)(stats.totalLines)}** | **~${(0, tokens_1.formatNumber)(stats.totalTokens)}** |`);
        sections.push('');
    }
    sections.push('## Files');
    sections.push('');
    for (const file of sorted) {
        const fence = fenceFor(file.content);
        sections.push(`### ${file.path}`);
        sections.push('');
        const badges = [];
        const est = (0, tokens_1.estimateTokens)(file.content);
        badges.push(`~${(0, tokens_1.formatNumber)(est.tokens)} tokens`);
        badges.push(`${(0, tokens_1.formatNumber)(est.lines)} lines`);
        if (file.compressed) {
            badges.push('compressed');
        }
        if (file.redactions && file.redactions > 0) {
            badges.push(`${file.redactions} secret${file.redactions === 1 ? '' : 's'} masked`);
        }
        sections.push(`_${badges.join(' · ')}_`);
        sections.push('');
        sections.push(`${fence}${(0, files_1.languageFor)(file.path)}`);
        const body = options.includeLineNumbers ? addLineNumbers(file.content) : file.content.replace(/\n$/, '');
        sections.push(body);
        sections.push(fence);
        sections.push('');
    }
    const markdown = sections.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\n*$/, '\n');
    return { markdown, stats };
}
function sortPathsForBundle(paths) {
    return sortPaths(paths);
}
//# sourceMappingURL=bundler.js.map