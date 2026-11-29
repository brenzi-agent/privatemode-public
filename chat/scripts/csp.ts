import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';

const DEFAULT_API_URL = 'https://api.privatemode.ai';
const MANIFEST_CDN_URL = 'https://cdn.confidential.cloud';
const INLINE_SCRIPT = /<script(?: type="importmap")?>([\s\S]*?)<\/script>/g;
const HEAD = /(<head[^>]*>\n)/;

function scriptHash(content: string): string {
  const hash = createHash('sha256').update(content).digest('base64');
  return `'sha256-${hash}'`;
}

function connectOrigins(env: Record<string, string>): string[] {
  const urls = [
    env.VITE_PRIVATEMODE_URL || DEFAULT_API_URL,
    MANIFEST_CDN_URL,
    env.VITE_WASM_URL ?? '',
  ].filter((url) => URL.canParse(url));
  return [...new Set(urls.map((url) => new URL(url).origin))];
}

function contentSecurityPolicy(html: string, origins: string[]): string {
  const scripts = [...html.matchAll(INLINE_SCRIPT)].map((match) =>
    scriptHash(match[1]),
  );
  return [
    "default-src 'self'",
    ["script-src 'self' 'wasm-unsafe-eval'", ...scripts].join(' '),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    ["connect-src 'self'", ...origins].join(' '),
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ');
}

async function patchBuildFiles(
  buildDir: string,
  origins: string[],
): Promise<void> {
  const htmlFiles = (await readdir(buildDir))
    .filter((file) => file.endsWith('.html'))
    .map((file) => join(buildDir, file));

  for (const htmlFile of htmlFiles) {
    const html = await readFile(htmlFile, 'utf-8');
    if (!HEAD.test(html)) {
      throw new Error(`CSP: ${htmlFile} has no <head> line`);
    }
    const policy = contentSecurityPolicy(html, origins);
    const meta = `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
    await writeFile(htmlFile, html.replace(HEAD, `$1\t${meta}\n`));
  }

  console.log(`CSP: ${htmlFiles.length} HTML files patched`);
}

export function cspPlugin(): Plugin {
  let config: ResolvedConfig;

  return {
    name: 'sveltekit-csp',
    apply: 'build',
    enforce: 'post',

    configResolved(resolved: ResolvedConfig) {
      config = resolved;
    },

    buildApp: {
      order: 'post',
      async handler() {
        await patchBuildFiles(
          join(config.root, 'build'),
          connectOrigins(config.env),
        );
      },
    },
  };
}
