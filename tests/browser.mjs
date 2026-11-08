import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {unzipSync,strFromU8} from 'fflate';
import {platforms,getPlatform} from '../src/lib/platforms.js';
import {fixture} from './fixtures.mjs';
import {roleFixtures} from './role-fixtures.mjs';

const root=path.resolve('.'),extension=path.join(root,'chrome-extension');
const executablePath=process.env.TEST_CHROME || path.join(process.env.LOCALAPPDATA,'ms-playwright/chromium-1228/chrome-win64/chrome.exe');
const profile=await fs.mkdtemp(path.join(process.env.TEMP||root,'ai-export-test-'));
await fs.mkdir('artifacts/downloads',{recursive:true});
const context=await chromium.launchPersistentContext(profile,{headless:true,executablePath,acceptDownloads:true,viewport:{width:1400,height:960},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
const errors=[],requests=[];
const historyId=index=>`00000000-0000-4000-8000-${String(index).padStart(12,'0')}`;
let yuanbaoMode='ok',deepseekFail=false,doubaoRoleFixture=null;
context.on('page',page=>page.on('pageerror',error=>errors.push(error.message)));
await context.route('https://**/*',async route=>{
  const requested=new URL(route.request().url()),platform=getPlatform(requested.href);
  if(platform?.id==='doubao'&&doubaoRoleFixture!==null)return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8"><title>豆包角色回归</title><main>${doubaoRoleFixture}</main>`});
  if(platform?.id==='yuanbao'&&requested.pathname.startsWith('/api/')) {
    const body=route.request().postDataJSON();
    if(requested.pathname.endsWith('/list')) {
      if(yuanbaoMode==='dom')return route.fulfill({status:403,contentType:'application/json',body:'{}'});
      return route.fulfill({contentType:'application/json',body:JSON.stringify({code:0,data:{conversations:[1,2].map(i=>({conversationId:historyId(i),title:`元宝历史 ${i}`})),hasMore:false}})});
    }
    return route.fulfill({contentType:'application/json',body:JSON.stringify({convs:[{id:1,index:1,speaker:'human',speech:'问题'},{id:2,index:2,speaker:'ai',speechesV2:[{content:[{type:'text',msg:'完整回答 '+body.conversationId}]}]}],hasMore:false})});
  }
  if(platform?.id==='deepseek'&&requested.pathname.startsWith('/api/')) {
    if(requested.pathname.endsWith('fetch_page'))return route.fulfill({contentType:'application/json',body:JSON.stringify({code:0,data:{biz_data:{chat_sessions:requested.search.includes('pinned')?[]:Array.from({length:20},(_,i)=>({id:historyId(i+1),title:`DeepSeek 历史 ${i+1}`})),has_more:false}}})});
    const sessionId=requested.searchParams.get('chat_session_id');
    if(deepseekFail&&sessionId===historyId(3))return route.fulfill({status:403,contentType:'application/json',body:'{}'});
    return route.fulfill({contentType:'application/json',body:JSON.stringify({code:0,data:{biz_data:{chat_messages:[{message_id:1,role:'USER',fragments:[{type:'REQUEST',content:'问题'}]},{message_id:2,role:'ASSISTANT',fragments:[{type:'RESPONSE',content:'完整历史 '+sessionId}]}]}}})});
  }
  if(platform?.id==='yuanbao'&&requested.pathname==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><title>腾讯元宝首页</title><div data-agent-id="naQivTmsDa"><div class="yb-recent-conv-list"><div class="yb-recent-conv-list__item" data-conversation-id="${historyId(1)}"><span data-item-name="元宝历史 1">元宝历史 1</span></div><div class="yb-recent-conv-list__item"><span data-item-id="${historyId(2)}" data-item-name="元宝历史 2">元宝历史 2</span></div></div></div><main>开启新对话</main>`});
  if(platform?.id==='chatgpt'&&requested.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>ChatGPT 首页</title><aside><a href="/c/fixture-one">历史一</a><a href="/c/fixture-two">历史二</a></aside><main>开始新对话</main>'});
  if(platform?.id==='deepseek'&&requested.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>DeepSeek 首页</title><main>开始新对话</main>'});
  if(platform)return route.fulfill({contentType:'text/html',body:fixture(platform,route.request().url().includes('two')?2:1)});
  requests.push(route.request().url());return route.abort();
});
try {
  let worker=context.serviceWorkers()[0];if(!worker)worker=await context.waitForEvent('serviceworker');
  const extensionId=new URL(worker.url()).host;
  const source=await context.newPage();
  const summaries=[];
  for(const platform of platforms) {
    const url=new URL(platform.links[0]+'fixture-one',platform.url).href;
    await source.goto(url);await source.locator('[data-ai-export-ui]').waitFor();
    const result=await worker.evaluate(async url=>{
      const [tab]=await chrome.tabs.query({url});
      return chrome.tabs.sendMessage(tab.id,{type:'AI_EXPORT_SCAN',options:{}});
    },url);
    assert(result.ok,`${platform.name}: ${result.error}`);
    assert.equal(result.data.messages.length,2,`${platform.name} message count`);
    assert.equal(result.data.messages[0].role,'user',`${platform.name} user role`);
    assert.equal(result.data.messages[1].role,'assistant',`${platform.name} assistant role`);
    assert(result.data.messages[0].markdown.includes('data:image/png;base64,'),`${platform.name}: uploaded image retained`);
    assert(result.data.messages[1].markdown.includes('data:image/png;base64,'),`${platform.name}: generated image retained`);
    const md=result.data.messages[1].markdown;
    assert(md.includes('````python\nprint("中文")'),`${platform.name} code fence`);
    assert(md.includes('$x^2 + y^2$'),`${platform.name} math source`);
    assert(md.includes('$$\n\\frac{a}{b}\n$$'),`${platform.name} display math`);
    assert(md.includes('```mermaid'),`${platform.name} mermaid source`);
    assert(md.includes('Markdown \\| HTML'),`${platform.name} table escaping`);
    assert(!md.includes('重新生成')&&!md.includes('复制代码')&&!md.includes('已展开的思考内容'),`${platform.name} UI stripping`);
    summaries.push(`${platform.name}: 2 turns; code/table/math/mermaid preserved`);
  }
  const roleResults=[];
  for(const [index,scenario] of roleFixtures.entries()) {
    doubaoRoleFixture=scenario.html;
    const url=`https://www.doubao.com/chat/role-fixture-${index}`;
    await source.goto(url);await source.locator('[data-ai-export-ui]').waitFor();
    const result=await worker.evaluate(async url=>chrome.tabs.sendMessage((await chrome.tabs.query({url}))[0].id,{type:'AI_EXPORT_SCAN',options:{}}),url);
    assert(result.ok,result.error);
    assert.deepEqual(result.data.messages.map(m=>m.role),scenario.roles,scenario.name);
    assert.equal(result.data.warnings.some(w=>w.includes('未能识别角色')),scenario.roles.includes('unknown'),scenario.name+' warning');
    roleResults.push(scenario.name);
    if(index===1) {
      const tab=await worker.evaluate(async url=>(await chrome.tabs.query({url}))[0].id,url),preview=await context.newPage();
      await preview.goto(`chrome-extension://${extensionId}/workspace.html?tab=${tab}`);
      await preview.locator('#message-count').filter({hasText:'5 / 5'}).waitFor();
      await preview.locator('#status').waitFor({state:'hidden'});
      await preview.locator('#document .role-heading').first().waitFor();
      assert.deepEqual(await preview.locator('#document .role-heading').allTextContents(),['1. 用户','2. AI','3. 用户','4. AI','5. AI']);
      assert.deepEqual(await preview.locator('.message-role span:first-child').allTextContents(),['用户','AI','用户','AI','AI']);
      await preview.screenshot({path:'artifacts/doubao-roles.png',fullPage:true});
      for(const format of ['md','txt','html','docx']) {
        await preview.locator('#format').selectOption(format);const wait=preview.waitForEvent('download');await preview.locator('#save').click();const target=`artifacts/downloads/doubao-roles.${format}`;await (await wait).saveAs(target);
        const bytes=await fs.readFile(target),text=format==='docx'?strFromU8(unzipSync(bytes)['word/document.xml']):bytes.toString();
        assert(text.includes('用户')&&text.includes('AI'),`Doubao ${format} role labels`);
        assert(!text.includes('1. 消息')&&!text.includes('2. 消息'),`Doubao ${format} no unknown labels`);
      }
      await preview.close();
    }
  }
  doubaoRoleFixture=null;
  const p=platforms[0],url=new URL('/c/fixture-one',p.url).href;
  await source.goto(url);await source.locator('[data-ai-export-ui]').waitFor();
  const tabId=await worker.evaluate(async url=>(await chrome.tabs.query({url}))[0].id,url);
  const popup=await context.newPage();await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  const page=await context.newPage();
  // Chrome-created tabs can start their first request before Playwright attaches.
  // Allocate a real blank tab first so the fixture router can attach before navigation.
  await page.addInitScript(()=>{
    if(!globalThis.chrome?.tabs?.create)return;
    const create=chrome.tabs.create.bind(chrome.tabs);
    chrome.tabs.create=async options=>{
      if(!options.url?.startsWith('https://'))return create(options);
      const tab=await create({...options,url:'about:blank'});
      await new Promise(resolve=>setTimeout(resolve,200));
      await chrome.tabs.update(tab.id,{url:options.url});return tab;
    };
  });
  await page.goto(`chrome-extension://${extensionId}/workspace.html?tab=${tabId}`);
  await page.locator('#message-count').filter({hasText:'2 / 2'}).waitFor();
  await page.locator('#status').waitFor({state:'hidden'});
  await page.locator('.diagram-rendered').waitFor({timeout:30000});
  assert.equal(await page.locator('.katex').count(),2);
  await page.screenshot({path:'artifacts/workspace.png',fullPage:true});
  for(const format of ['md','json','html','txt','docx','xlsx','png']) {
    await page.locator('#format').selectOption(format);
    const downloadPromise=page.waitForEvent('download',{timeout:60000});
    await page.locator('#save').click();const download=await downloadPromise;
    const target=`artifacts/downloads/sample.${format}`;await download.saveAs(target);
    const buffer=await fs.readFile(target);assert(buffer.length>20,format);
    if(format==='md'){
      const files=unzipSync(buffer),name=Object.keys(files).find(name=>name.endsWith('.md')),md=strFromU8(files[name]);
      assert(md.includes('$x^2 + y^2$'));assert(md.includes('source:'));assert(md.includes('## 1. 用户'));assert(!md.includes('## 1. 你'));
      assert.equal(Object.keys(files).filter(name=>name.startsWith('images/')).length,2);assert(md.includes('images/image-001.png'));assert(!md.includes('data:image'));
    }
    if(format==='json')assert.equal(JSON.parse(buffer).messages.length,2);
    if(format==='html'){
      const html=buffer.toString();assert(html.includes('<svg'));assert(!html.includes('src="https:'));assert(html.includes('data:font/woff2'));assert.equal((html.match(/<img /g)||[]).length,2);assert(html.includes('data:image/png;base64,'));assert(html.includes('1. 用户'));
      assert(html.includes('SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007'));assert(html.includes('Design Science'));assert(html.includes('OTHER DEALINGS IN THE FONT SOFTWARE.'));
    }
    if(format==='txt'){const text=buffer.toString();assert(text.includes('导出测试'));assert(text.includes('https://example.com/reference'));assert(text.includes('\n用户\n'));assert(text.includes('\nAI\n'));assert(!text.includes('导出时保存'));assert(!text.includes('base64,'));}
    if(format==='docx'){const files=unzipSync(buffer);assert(strFromU8(files['word/document.xml']).includes('导出测试'));assert.equal(Object.keys(files).filter(name=>name.startsWith('word/media/')&&!name.endsWith('/')).length,2);assert(strFromU8(files['word/document.xml']).includes('1. 用户'));assert(!Object.keys(files).some(name=>/^word\/fonts\//.test(name)||/\.(?:ttf|otf|odttf|woff2?)$/i.test(name)),'Word references system fonts without embedding their files');}
    if(format==='xlsx'){const files=unzipSync(buffer);assert(strFromU8(files['xl/workbook.xml']).includes('表格 1'));assert(strFromU8(files['xl/worksheets/sheet1.xml']).includes('inlineStr'));}
    if(format==='png')assert.equal(buffer.subarray(1,4).toString(),'PNG');
    console.log(`Download ${format}: ${buffer.length} bytes`);
  }
  await page.locator('#select-ai').click();assert.equal(await page.locator('#message-count').textContent(),'1 / 2');
  await page.locator('#select-all').click();
  await page.locator('#include-thinking').check();
  const thinkingRead=page.locator('#status').filter({hasText:'正在'}).waitFor().then(()=>page.locator('#status').waitFor({state:'hidden'}));
  await page.locator('#refresh').click();await thinkingRead;
  await page.locator('#view-markdown').click();assert((await page.locator('#markdown').textContent()).includes('已展开的思考内容'));
  await page.locator('#load-history').check();
  const historyRead=page.locator('#status').filter({hasText:'正在'}).waitFor({timeout:70000}).then(()=>page.locator('#status').waitFor({state:'hidden'}));
  await page.locator('#refresh').click();await historyRead;
  await page.locator('#view-document').click();
  await page.locator('#format').selectOption('pdf');const pdfDownload=page.waitForEvent('download',{timeout:60000});await page.locator('#save').click();await (await pdfDownload).saveAs('artifacts/downloads/sample.pdf');
  assert.equal((await fs.readFile('artifacts/downloads/sample.pdf')).subarray(0,5).toString(),'%PDF-');
  await page.locator('#batch-open').click();await page.locator('#batch-status').filter({hasText:'检测到 2 个会话入口'}).waitFor();
  await page.locator('#batch-history').uncheck();
  const zipDownload=page.waitForEvent('download',{timeout:60000}).catch(async error=>{console.log('Batch status:',await page.locator('#batch-status').textContent());await page.screenshot({path:'artifacts/batch-error.png'});throw error;});await page.locator('#batch-export').click();const zipped=await zipDownload;await zipped.saveAs('artifacts/downloads/sample.zip');
  const archive=unzipSync(await fs.readFile('artifacts/downloads/sample.zip'));assert.equal(Object.keys(archive).filter(n=>n.endsWith('.md')).length,2);assert.equal(Object.keys(archive).filter(n=>n.includes('/images/')).length,4);
  await page.locator('#batch-format').selectOption('pdf');const batchPdfDownload=page.waitForEvent('download',{timeout:60000});await page.locator('#batch-export').click();await (await batchPdfDownload).saveAs('artifacts/downloads/batch-pdf.zip');
  const batchPdfs=unzipSync(await fs.readFile('artifacts/downloads/batch-pdf.zip'));assert.equal(Object.keys(batchPdfs).filter(n=>n.endsWith('.pdf')).length,2);for(const bytes of Object.values(batchPdfs))assert.equal(Buffer.from(bytes).subarray(0,5).toString(),'%PDF-');
  await page.locator('#batch-format').selectOption('md');await page.locator('#batch-close').click();
  // Regression: no currently open conversation must still discover history on the homepage.
  await source.goto('https://chatgpt.com/');await source.locator('[data-ai-export-ui]').waitFor();await page.reload();
  await page.locator('#batch-status').filter({hasText:'检测到 2 个会话入口'}).waitFor();
  assert((await page.locator('#status').textContent()).includes('当前未打开对话'));
  assert.equal(await page.locator('#message-count').textContent(),'0 / 0');
  await page.locator('#batch-close').click();
  // Yuanbao has div/data-id history entries rather than anchors, and no open conversation.
  await source.goto('https://yuanbao.tencent.com/');await source.locator('[data-ai-export-ui]').waitFor();await page.reload();
  await page.locator('#batch-status').filter({hasText:'检测到 2 个会话入口'}).waitFor();
  let saved=page.waitForEvent('download');await page.locator('#batch-export').click();let result=await saved;await result.saveAs('artifacts/downloads/yuanbao-api.zip');
  assert.equal(Object.keys(unzipSync(await fs.readFile('artifacts/downloads/yuanbao-api.zip'))).filter(n=>n.endsWith('.md')).length,2);
  await page.locator('#batch-close').click();
  yuanbaoMode='dom';await page.locator('#batch-open').click();await page.locator('#batch-status').filter({hasText:'检测到 2 个会话入口'}).waitFor();
  assert.equal(await page.locator('.session-row').count(),2,'Yuanbao data attributes work without list API');await page.locator('#batch-close').click();
  await source.addInitScript(()=>{if(location.hostname==='chat.deepseek.com')localStorage.setItem('userToken',JSON.stringify({value:'fixture-token'}));});
  await source.goto('https://chat.deepseek.com/');await source.locator('[data-ai-export-ui]').waitFor();await page.reload();
  await page.locator('#batch-status').filter({hasText:'检测到 20 个会话入口'}).waitFor();
  saved=page.waitForEvent('download');await page.locator('#batch-export').click();result=await saved;await result.saveAs('artifacts/downloads/deepseek-20.zip');
  const allTwenty=unzipSync(await fs.readFile('artifacts/downloads/deepseek-20.zip'));assert.equal(Object.keys(allTwenty).filter(n=>n.endsWith('.md')).length,20);
  assert((await page.locator('#batch-status').textContent()).includes('已打包 20 个会话'));
  deepseekFail=true;saved=page.waitForEvent('download');await page.locator('#batch-export').click();result=await saved;await result.saveAs('artifacts/downloads/deepseek-partial.zip');
  const partial=unzipSync(await fs.readFile('artifacts/downloads/deepseek-partial.zip'));assert.equal(Object.keys(partial).filter(n=>n.endsWith('.md')).length,19);assert(partial['会话读取失败清单.json']);
  await page.locator('#batch-retry').waitFor();deepseekFail=false;saved=page.waitForEvent('download');await page.locator('#batch-retry').click();result=await saved;await result.saveAs('artifacts/downloads/deepseek-retry.zip');
  assert.equal(Object.keys(unzipSync(await fs.readFile('artifacts/downloads/deepseek-retry.zip'))).filter(n=>n.endsWith('.md')).length,1);
  await page.locator('#batch-close').click();
  const stored=await worker.evaluate(()=>chrome.storage.local.get(null));assert(!JSON.stringify(stored).includes('fixture-token'),'website credentials must not be persisted in extension storage');
  assert.equal((await worker.evaluate(()=>chrome.tabs.query({}))).filter(t=>t.url?.startsWith('https://')).length,1,'temporary batch tabs closed');
  assert.equal(errors.length,0,errors.join('\n'));
  assert.equal(requests.length,0,'export must not fetch remote services');
  await fs.writeFile('artifacts/browser-results.json',JSON.stringify({date:new Date().toISOString(),platforms:summaries,roleFixtures:roleResults,downloads:['md','json','html','txt','docx','xlsx','png','pdf','zip'],regressions:['homepage history without current conversation','Yuanbao API history','Yuanbao div/data-id fallback','DeepSeek all 20 conversations','19 successes and 1 failure reported inside ZIP','retry only failed conversations','website token not persisted'],errors,remoteRequests:requests,fixtureOnly:true},null,2));
  console.log(`PASS: ${summaries.length} platform fixtures, 8 formats, homepage history, Yuanbao data-id/API, DeepSeek 20/20 batch and failed-session retry.`);
} finally {
  await context.close();
  if(path.resolve(profile).startsWith(path.resolve(process.env.TEMP||root)+path.sep))await fs.rm(profile,{recursive:true,force:true});
}
