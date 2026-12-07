import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {resolveLanguage} from '../src/lib/i18n.js';
import {fixture} from './fixtures.mjs';
import {getPlatform} from '../src/lib/platforms.js';

const extension = path.resolve('chrome-extension');
const context = await chromium.launchPersistentContext('', {
  headless: true, executablePath: process.env.TEST_CHROME || chromium.executablePath(),
  ignoreDefaultArgs: ['--disable-extensions'],
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
});
try {
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', {timeout: 15000});
  const origin = 'chrome-extension://' + new URL(worker.url()).host;
  const site = 'https://www.doubao.com/chat/fixture-one';
  await context.route('https://**/*', route => {
    if (route.request().isNavigationRequest() && new URL(route.request().url()).host === new URL(site).host) {
      return route.fulfill({contentType: 'text/html', body: fixture(getPlatform(site), 1)});
    }
    return route.abort();
  });
  const source = await context.newPage();
  await source.goto(site);
  const launcher = source.locator('[data-ai-export-ui] button');
  await launcher.waitFor();
  const popup = await context.newPage();
  await popup.goto(origin + '/popup.html');
  const select = popup.locator('#language');
  await popup.waitForSelector('#language:enabled');
  const auto = resolveLanguage('auto', await worker.evaluate(() => chrome.i18n.getUILanguage()));
  assert.equal(await popup.locator('html').getAttribute('lang'), auto);
  assert.equal(await select.inputValue(), 'auto');

  for (const locale of ['ja','ko','zh-TW','fr','de','es','pt-BR','zh-CN','en']) {
    const strings = JSON.parse(await fs.readFile(`src/locales/${locale}.json`));
    await select.selectOption(locale);
    await popup.waitForFunction(lang => document.documentElement.lang === lang, locale);
    await launcher.filter({hasText:strings.exportConversation}).waitFor();
    assert.equal(await launcher.getAttribute('title'), strings.openArchive);
    if (locale === 'ja' || locale === 'ko') {
      await popup.reload();
      await popup.waitForSelector('#language:enabled');
      assert.equal(await select.inputValue(), locale);
    }
    const pending = context.waitForEvent('page');
    await launcher.click();
    const workspace = await pending;
    await workspace.locator('#message-count').filter({hasText:'2 / 2'}).waitFor();
    await workspace.locator('#document .role-heading').first().waitFor();
    assert.equal(await workspace.locator('html').getAttribute('lang'), locale);
    assert.equal(await workspace.locator('#batch-open').innerText(), strings.batchOpen);
    assert.equal(await workspace.locator('#title').getAttribute('placeholder'), strings.waitingForChat);
    assert.equal(await workspace.locator('.role-heading').first().innerText(), '1. ' + strings.user);
    assert.ok((await workspace.locator('#warnings').innerText()).includes(strings.loadedOnly));
    assert.ok((await workspace.locator('#markdown').textContent()).includes('print("中文")'));
    await workspace.locator('#batch-open').click();
    assert.equal(await workspace.locator('#batch-format').getAttribute('aria-label'), strings.batchFormat);
    assert.equal(await workspace.locator('#batch-export').innerText(), strings.saveZip);
    await workspace.locator('#batch-close').click();
    await workspace.close();
  }
  await select.selectOption('auto');
  await popup.waitForFunction(lang => document.documentElement.lang === lang && document.querySelector('#language').value === 'auto', auto);
  await popup.reload();
  await popup.waitForSelector('#language:enabled');
  assert.equal(await select.inputValue(), 'auto');
  assert.equal(await popup.locator('html').getAttribute('lang'), auto);
  console.log('PASS: browser default, all nine languages, persistent selection, page button, workspace, roles, warnings, batch dialog, original message text, return to automatic.');
} finally {
  await context.close();
}
