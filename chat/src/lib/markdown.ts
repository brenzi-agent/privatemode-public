import DOMPurify from 'dompurify';
import hljs from 'highlight.js';
import type { Tokens } from 'marked';
import { marked } from 'marked';

const CODE_BLOCK_START = '<div class="code-block-wrapper">';
const COPY_BUTTON =
  '<button class="copy-button"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg><span class="copy-text">Copy</span><span class="copied-text">Copied!</span></button>';

const renderer = new marked.Renderer();

// XSS-prone on itself, but fine due to DOMPurify sanitization later.
renderer.code = function (token: Tokens.Code) {
  const lang = token.lang || '';
  let highlightedCode: string;

  try {
    if (lang && hljs.getLanguage(lang)) {
      highlightedCode = hljs.highlight(token.text, { language: lang }).value;
    } else {
      highlightedCode = hljs.highlightAuto(token.text).value;
    }
  } catch {
    highlightedCode = token.text;
  }

  return `${CODE_BLOCK_START}<pre><code class="hljs${lang ? ` language-${lang}` : ''}">${highlightedCode}</code></pre></div>`;
};

marked.setOptions({
  breaks: true,
  gfm: true,
  renderer,
});

const markdownCache = new Map<string, string>();
const MAX_CACHE_SIZE = 1000;

const ALLOWED_TAGS = [
  'a',
  'b',
  'blockquote',
  'br',
  'code',
  'del',
  'div',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'img',
  'kbd',
  'li',
  'ol',
  'p',
  'pre',
  's',
  'span',
  'strong',
  'sub',
  'sup',
  'table',
  'tbody',
  'td',
  'th',
  'thead',
  'tr',
  'ul',
];
const ALLOWED_ATTRIBUTES = [
  'align',
  'alt',
  'class',
  'href',
  'src',
  'start',
  'title',
];
const ALLOWED_CLASS =
  /^(hljs(-[\w-]+)?|language-[\w+#.-]+|code-block-wrapper)$/;

if (DOMPurify.isSupported) {
  DOMPurify.addHook('uponSanitizeAttribute', (_node, data) => {
    if (data.attrName !== 'class') return;
    const classes = data.attrValue
      .split(/\s+/)
      .filter((name) => ALLOWED_CLASS.test(name));
    data.attrValue = classes.join(' ');
    data.keepAttr = classes.length > 0;
  });
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName !== 'A') return;
    const href = node.getAttribute('href');
    if (href === null || !URL.canParse(href, location.href)) return;
    if (new URL(href, location.href).origin === location.origin) return;
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  });
}

export function renderMarkdown(content: string): string {
  if (!content) return '';

  if (markdownCache.has(content)) {
    return markdownCache.get(content)!;
  }

  const rawHtml = marked.parse(content, { async: false }) as string;
  const cleanHtml = DOMPurify.sanitize(rawHtml, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ALLOWED_ATTRIBUTES,
  }).replaceAll(CODE_BLOCK_START, CODE_BLOCK_START + COPY_BUTTON);

  if (DOMPurify.removed.length > 0) {
    console.warn(
      'Markdown content was sanitized to remove potentially unsafe HTML.',
    );
  }

  if (markdownCache.size >= MAX_CACHE_SIZE) {
    const firstKey = markdownCache.keys().next().value;
    if (firstKey !== undefined) {
      markdownCache.delete(firstKey);
    }
  }
  markdownCache.set(content, cleanHtml);

  return cleanHtml;
}
