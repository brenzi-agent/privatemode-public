const PROMPT_CACHE_SALT_STORAGE_KEY = 'privatemode_prompt_cache_salt';
const VALID_SALT = /^[A-Za-z0-9_-]{43}$/;

let pageSalt: string | null = null;

function randomSalt(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

export function promptCacheSalt(): string {
  try {
    const stored = localStorage.getItem(PROMPT_CACHE_SALT_STORAGE_KEY);
    if (stored !== null && VALID_SALT.test(stored)) return stored;
    const salt = randomSalt();
    localStorage.setItem(PROMPT_CACHE_SALT_STORAGE_KEY, salt);
    return salt;
  } catch {
    pageSalt ??= randomSalt();
    return pageSalt;
  }
}

export function rotatePromptCacheSalt(): void {
  pageSalt = null;
  try {
    localStorage.removeItem(PROMPT_CACHE_SALT_STORAGE_KEY);
  } catch (error) {
    console.warn('The prompt cache salt could not be removed:', error);
  }
}
