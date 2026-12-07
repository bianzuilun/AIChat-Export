import english from '../locales/en.json' with {type:'json'};
import chinese from '../locales/zh-CN.json' with {type:'json'};
import traditionalChinese from '../locales/zh-TW.json' with {type:'json'};
import japanese from '../locales/ja.json' with {type:'json'};
import korean from '../locales/ko.json' with {type:'json'};
import french from '../locales/fr.json' with {type:'json'};
import german from '../locales/de.json' with {type:'json'};
import spanish from '../locales/es.json' with {type:'json'};
import portuguese from '../locales/pt-BR.json' with {type:'json'};

const catalogs = {
  en: english, 'zh-CN': chinese, 'zh-TW': traditionalChinese,
  ja: japanese, ko: korean, fr: french, de: german, es: spanish, 'pt-BR': portuguese
};
const preferenceKey = 'interfaceLanguage';
let preference = 'auto';
let language = 'zh-CN';
const listeners = new Set();

function normalize(value) {
  return Object.hasOwn(catalogs, value) ? value : 'auto';
}

export function resolveLanguage(value, browserLanguage) {
  const choice = normalize(value);
  if (choice !== 'auto') return choice;
  try {
    const locale = new Intl.Locale(browserLanguage.replaceAll('_', '-'));
    if (locale.language === 'zh') return locale.maximize().script === 'Hant' ? 'zh-TW' : 'zh-CN';
    if (locale.language === 'pt') return 'pt-BR';
    return Object.hasOwn(catalogs, locale.language) ? locale.language : 'en';
  } catch {
    return 'en';
  }
}

export const currentLanguage = () => language;
export const languagePreference = () => preference;
export const onLanguageChange = listener => listeners.add(listener);

export function uiText(key, ...values) {
  return catalogs[language][key].replace(/\{(\d+)\}/g, (_, index) => String(values[index]));
}

function applyPreference(value) {
  const next = normalize(value);
  const resolved = resolveLanguage(next, chrome.i18n.getUILanguage());
  if (preference === next && language === resolved) return;
  preference = next;
  language = resolved;
  for (const listener of listeners) listener();
}

export async function initLanguage({live = false} = {}) {
  // Subscribe before the read so a simultaneous write in another tab wins.
  let changed = false;
  if (live) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && preferenceKey in changes) {
        changed = true;
        applyPreference(changes[preferenceKey].newValue);
      }
    });
    window.addEventListener('languagechange', () => applyPreference(preference));
  }
  const stored = await chrome.storage.local.get(preferenceKey);
  if (!changed) applyPreference(stored[preferenceKey]);
}

export async function setLanguagePreference(value) {
  const next = normalize(value);
  await chrome.storage.local.set({[preferenceKey]: next});
  applyPreference(next);
}

export function localizePage() {
  document.documentElement.lang = language;
  for (const element of document.querySelectorAll('[data-i18n]')) {
    element.textContent = uiText(element.dataset.i18n);
  }
  for (const attribute of ['placeholder', 'aria-label']) {
    const key = 'data-i18n-' + attribute;
    for (const element of document.querySelectorAll('[' + key + ']')) {
      element.setAttribute(attribute, uiText(element.getAttribute(key)));
    }
  }
}
