import {getPlatform, platforms} from './lib/platforms.js';
import {currentLanguage, initLanguage, languagePreference, localizePage, onLanguageChange, setLanguagePreference, uiText} from './lib/i18n.js';

const button = document.querySelector('#open');
const status = document.querySelector('#popup-status');
const select = document.querySelector('#language');
await initLanguage({live: true});
let tab, tabError = false;
try {
  [tab] = await chrome.tabs.query({active: true, currentWindow: true});
} catch {
  tabError = true;
}
const platform = getPlatform(tab?.url);
function render() {
  localizePage();
  select.disabled = false;
  select.value = languagePreference();
  document.querySelector('#platform-list').textContent = new Intl.ListFormat(currentLanguage()).format(platforms.map(p => p.name));
  document.querySelector('#site').textContent = platform ? uiText('ready', platform.name) : uiText('openSupported');
  button.disabled = !platform;
  status.hidden = Boolean(platform);
  status.textContent = uiText(tabError ? 'tabUnavailable' : 'openPageFirst');
}
render();
onLanguageChange(render);
select.onchange = () => setLanguagePreference(select.value);
button.onclick = async () => {
  await chrome.tabs.create({url: chrome.runtime.getURL(`workspace.html?tab=${tab.id}`)});
  window.close();
};
