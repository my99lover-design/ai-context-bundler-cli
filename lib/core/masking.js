"use strict";
/**
 * Secret masking (Pro).
 *
 * Everything here runs locally: the file text is redacted in memory before it
 * ever reaches the clipboard or a file on disk.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.REDACTED = void 0;
exports.maskSensitive = maskSensitive;
exports.REDACTED = '[REDACTED]';
const TOKEN_PATTERNS = [
    {
        name: 'private-key',
        regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----/g
    },
    { name: 'openai-key', regex: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}/g },
    { name: 'anthropic-key', regex: /\bsk-ant-[A-Za-z0-9_-]{16,}/g },
    { name: 'google-api-key', regex: /\bAIza[0-9A-Za-z_-]{30,}/g },
    { name: 'github-token', regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
    { name: 'github-pat', regex: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
    { name: 'gitlab-token', regex: /\bglpat-[A-Za-z0-9_-]{16,}\b/g },
    { name: 'aws-access-key', regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
    { name: 'slack-token', regex: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g },
    { name: 'stripe-key', regex: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g },
    { name: 'apify-token', regex: /\bapify_api_[A-Za-z0-9]{10,}\b/g },
    { name: 'npm-token', regex: /\bnpm_[A-Za-z0-9]{30,}\b/g },
    { name: 'sendgrid-key', regex: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/g },
    { name: 'huggingface-token', regex: /\bhf_[A-Za-z0-9]{30,}\b/g },
    { name: 'supabase-key', regex: /\b(?:sbp|sbs)_[A-Za-z0-9]{20,}\b/g },
    {
        name: 'jwt',
        regex: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g
    },
    {
        name: 'basic-auth-url',
        regex: /(https?:\/\/)[^\s/:@]+:[^\s/@]+@/g,
        replace: (_match, scheme) => `${scheme}${exports.REDACTED}:${exports.REDACTED}@`
    },
    {
        name: 'bearer-token',
        regex: /\b(Bearer\s+)[A-Za-z0-9\-._~+/]{12,}=*/g,
        replace: (_match, prefix) => `${prefix}${exports.REDACTED}`
    },
    {
        name: 'connection-string-password',
        regex: /\b([a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)[^\s@/]+(@)/gi,
        replace: (_match, prefix, suffix) => `${prefix}${exports.REDACTED}${suffix}`
    }
];
const KEY_NAME = String.raw `[A-Za-z0-9_.-]*(?:api[_-]?key|apikey|secret|token|password|passwd|pwd|access[_-]?key|private[_-]?key|client[_-]?secret|auth[_-]?key)[A-Za-z0-9_.-]*`;
const ASSIGNMENT_PATTERN = new RegExp(String.raw `^(\s*(?:[A-Za-z_$][\w$]*\s+)*[{\[,]?\s*["']?${KEY_NAME}["']?\s*[:=]\s*)(["']?)([^\s"'#]+)\2(\s*(?:[,;]\s*)?(?:(?:\/\/|#).*)?)$`, 'i');
const DOTENV_PATTERN = /^(\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.]*)\s*=\s*)(.*)$/;
const PLACEHOLDER_VALUES = new Set([
    '',
    'true',
    'false',
    'null',
    'undefined',
    '0',
    '1',
    '""',
    "''",
    'changeme',
    'change-me',
    'your-key-here',
    'xxx'
]);
function looksLikeLiteralSecret(value) {
    const trimmed = value.trim().replace(/[,;]+$/, '');
    if (PLACEHOLDER_VALUES.has(trimmed.toLowerCase())) {
        return false;
    }
    if (trimmed.length < 8) {
        return false;
    }
    // References and expressions are not secrets: process.env.X, ${X}, getKey()
    if (/^(?:process\.env|import\.meta\.env|os\.environ|ENV\[)/.test(trimmed) ||
        /^\$\{?[A-Za-z0-9_]+\}?$/.test(trimmed) ||
        /^[A-Za-z_$][\w$.[\]]*\(.*\)$/.test(trimmed) ||
        /^(?:this|self)\./.test(trimmed) ||
        /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$/.test(trimmed) ||
        /^<[^>]*>$/.test(trimmed)) {
        return false;
    }
    return true;
}
function isEnvLikeFile(filePath) {
    if (!filePath) {
        return false;
    }
    const base = filePath.replace(/\\/g, '/').split('/').pop() || '';
    return (base === '.env' ||
        base.startsWith('.env.') ||
        base.endsWith('.env') ||
        base.endsWith('.env.local') ||
        base.endsWith('.ini') ||
        base.endsWith('.properties'));
}
/**
 * Masks secrets line by line so that structure (line numbers, indentation)
 * stays intact, then applies token-pattern rules to the whole text.
 */
function maskSensitive(text, filePath) {
    let redactions = 0;
    const kinds = new Set();
    const lines = text.split('\n');
    const maskedLines = lines.map((line) => {
        const assignment = ASSIGNMENT_PATTERN.exec(line);
        if (assignment) {
            const [, prefix, quote, value, suffix] = assignment;
            if (looksLikeLiteralSecret(value)) {
                redactions++;
                kinds.add('key-assignment');
                return `${prefix}${quote}${exports.REDACTED}${quote}${suffix}`;
            }
        }
        if (isEnvLikeFile(filePath)) {
            const dotenv = DOTENV_PATTERN.exec(line);
            if (dotenv) {
                const [, prefix, , rawValue] = dotenv;
                const value = rawValue.trim();
                const unquoted = value.replace(/^(["'])(.*)\1$/, '$2');
                const isComment = value.startsWith('#');
                if (!isComment && unquoted.length > 0 && looksLikeLiteralSecret(unquoted)) {
                    redactions++;
                    kinds.add('dotenv-value');
                    return `${prefix}${exports.REDACTED}`;
                }
            }
        }
        return line;
    });
    let result = maskedLines.join('\n');
    for (const rule of TOKEN_PATTERNS) {
        result = result.replace(rule.regex, (...args) => {
            redactions++;
            kinds.add(rule.name);
            if (rule.replace) {
                const groups = args.slice(1, -2);
                return rule.replace(args[0], ...groups);
            }
            return exports.REDACTED;
        });
    }
    return { text: result, redactions, kinds: Array.from(kinds).sort() };
}
//# sourceMappingURL=masking.js.map