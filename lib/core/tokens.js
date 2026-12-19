"use strict";
/**
 * Rough token accounting.
 *
 * Real tokenizers differ per model, but `characters / 4` is the widely used
 * rule of thumb for English/code, and word count gives a second signal for
 * prose. Both are shown in the bundle header and the status bar.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.countWords = countWords;
exports.estimateTokens = estimateTokens;
exports.formatNumber = formatNumber;
exports.formatTokenSummary = formatTokenSummary;
function countWords(text) {
    const matches = text.match(/[A-Za-z0-9_]+|[\u3131-\uD79D]+/g);
    return matches ? matches.length : 0;
}
function estimateTokens(text) {
    const chars = text.length;
    const lines = text.length === 0 ? 0 : text.split('\n').length;
    return {
        chars,
        words: countWords(text),
        lines,
        tokens: Math.ceil(chars / 4)
    };
}
function formatNumber(value) {
    return value.toLocaleString('en-US');
}
function formatTokenSummary(estimate) {
    return `~${formatNumber(estimate.tokens)} tokens · ${formatNumber(estimate.words)} words · ${formatNumber(estimate.lines)} lines · ${formatNumber(estimate.chars)} chars`;
}
//# sourceMappingURL=tokens.js.map