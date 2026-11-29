import { get } from 'svelte/store';
import { apiKey, saveApiKey } from './authStore';
import { translate } from './i18n';
import { showToast } from './toastStore';
import { saveSearchToken, searchToken } from './webSearch';

const API_KEY_PARAMETER = 'api-key';
const SEARCH_TOKEN_PARAMETER = 'search-token';

export function inviteLink(apiKeyValue: string, tokenValue: string): string {
  const parameters = new URLSearchParams();
  if (apiKeyValue.trim() !== '') {
    parameters.set(API_KEY_PARAMETER, apiKeyValue.trim());
  }
  if (tokenValue.trim() !== '') {
    parameters.set(SEARCH_TOKEN_PARAMETER, tokenValue.trim());
  }
  return `${location.origin}/#${parameters}`;
}

function replacesSaved(saved: string | null, linked: string | null): boolean {
  return saved !== null && linked !== null && saved !== linked.trim();
}

export function acceptInviteLink(): void {
  const parameters = new URLSearchParams(location.hash.slice(1));
  const linkedApiKey = parameters.get(API_KEY_PARAMETER);
  const linkedToken = parameters.get(SEARCH_TOKEN_PARAMETER);
  if (linkedApiKey === null && linkedToken === null) return;
  history.replaceState(
    history.state,
    '',
    `${location.pathname}${location.search}`,
  );
  const replaces =
    replacesSaved(get(apiKey), linkedApiKey) ||
    replacesSaved(get(searchToken), linkedToken);
  if (replaces && !confirm(translate('invite.replace'))) return;
  if (linkedApiKey !== null) saveApiKey(linkedApiKey);
  if (linkedToken !== null) saveSearchToken(linkedToken);
  showToast(translate('invite.saved'));
}
