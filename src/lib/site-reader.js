import {uiText} from './i18n.js';
// Project-owned transport. Credentials only travel to the selected website origin.
export function websiteTransport(origin, fetcher, headers = {}) {
  return async function request(route, payload) {
    const target = new URL(route, origin);
    if (target.origin !== origin) throw new Error(uiText('foreignRequest'));
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await fetcher(target.href, {
          method: payload === undefined ? 'GET' : 'POST',
          credentials: 'include', signal: AbortSignal.timeout(15000),
          headers: {...headers, ...(payload === undefined ? {} : {'content-type':'application/json'})},
          ...(payload === undefined ? {} : {body: JSON.stringify(payload)})
        });
        if ((response.status === 429 || response.status >= 500) && attempt < 2) {
          await new Promise(resolve => setTimeout(resolve, 500 * 2 ** attempt)); continue;
        }
        if (!response.ok) throw new Error(uiText('historyHttpError', response.status));
        return await response.json();
      } catch (error) {
        if (attempt < 2 && (['TimeoutError','AbortError'].includes(error.name) || error instanceof TypeError)) {
          await new Promise(resolve => setTimeout(resolve, 500 * 2 ** attempt)); continue;
        }
        throw error;
      }
    }
  };
}
export function messageRole(value) {
  const roles = new Map([['user','user'],['human','user'],['me','user'],['assistant','assistant'],['ai','assistant'],['bot','assistant']]);
  return roles.get(String(value ?? '').toLowerCase()) ?? null;
}
export function archive(session, messages, method, warnings = []) {
  return {...session, exportedAt:new Date().toISOString(), messages, warnings, method};
}
export function firstText(...values) {
  return values.find(value => typeof value === 'string' && value.trim())?.trim() ?? '';
}
