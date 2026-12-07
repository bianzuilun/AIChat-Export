import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {resolveLanguage} from '../src/lib/i18n.js';

const catalog = async language => JSON.parse(await fs.readFile(new URL(`../src/locales/${language}.json`, import.meta.url)));
const languages = ['en', 'zh-CN', 'zh-TW', 'ja', 'ko', 'fr', 'de', 'es', 'pt-BR'];

test('browser locale resolution respects script, region, fallback and saved overrides', () => {
  for (const [browser, expected] of Object.entries({
    'zh-HK':'zh-TW', 'zh_Hant':'zh-TW', 'zh-Hans-TW':'zh-CN', 'zh-SG':'zh-CN',
    'ko-KR':'ko', 'ja-JP':'ja', 'pt-PT':'pt-BR', 'de-AT':'de',
    'fr-CA':'fr', 'es-419':'es', 'it-IT':'en', '':'en'
  })) {
    assert.equal(resolveLanguage('auto', browser), expected);
    assert.equal(resolveLanguage('invalid', browser), expected);
    for (const choice of languages) assert.equal(resolveLanguage(choice, browser), choice);
  }
});

test('every selectable locale includes all messages, placeholders and extension metadata', async () => {
  const baseline = await catalog('en');
  const popup = await fs.readFile(new URL('../src/popup.html', import.meta.url), 'utf8');
  const slots = text => text.match(/\{\d+\}/g)?.sort() || [];
  for (const locale of languages) {
    const messages = await catalog(locale);
    assert.deepEqual(Object.keys(messages).sort(), Object.keys(baseline).sort());
    for (const [key, value] of Object.entries(messages)) {
      assert.ok(value.trim(), locale + ': ' + key);
      assert.deepEqual(slots(value), slots(baseline[key]), locale + ': ' + key);
    }
    assert.ok(popup.includes(`value="${locale}"`));
    const path = `../src/_locales/${locale.replace('-', '_')}/messages.json`;
    const manifestMessages = JSON.parse(await fs.readFile(new URL(path, import.meta.url)));
    assert.equal(manifestMessages.appName.message, messages.appName);
    assert.ok(manifestMessages.description.message);
  }
});
