import { createHash } from 'node:crypto';

const DEFAULT_API_URL = 'https://api.privatemode.ai';
const MANIFEST_CDN_URL = 'https://cdn.confidential.cloud';
const INLINE_SCRIPT = /<script(?: type="importmap")?>([\s\S]*?)<\/script>/g;

function scriptHash(content: string): string {
  const hash = createHash('sha256').update(content).digest('base64');
  return `'sha256-${hash}'`;
}

export function connectOrigins(env: Record<string, string>): string[] {
  const urls = [
    env.VITE_PRIVATEMODE_URL || DEFAULT_API_URL,
    MANIFEST_CDN_URL,
    env.VITE_WASM_URL ?? '',
    env.VITE_SEARCH_MCP_URL ?? '',
  ].filter((url) => URL.canParse(url));
  return [...new Set(urls.map((url) => new URL(url).origin))];
}

export function contentSecurityPolicyTag(
  html: string,
  origins: string[],
): string {
  const scripts = [...html.matchAll(INLINE_SCRIPT)].map((match) =>
    scriptHash(match[1]),
  );
  const policy = [
    "default-src 'self'",
    ["script-src 'self' 'wasm-unsafe-eval'", ...scripts].join(' '),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    ["connect-src 'self'", ...origins].join(' '),
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ');
  return `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
}
