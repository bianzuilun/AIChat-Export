import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {unzipSync,strFromU8} from 'fflate';
import {uploadImage,generatedImage} from './image-fixtures.mjs';

const root=process.cwd(),profile=await fs.mkdtemp(path.join(process.env.TEMP,'ai-export-media-'));
const extension=path.join(profile,'extension');await fs.cp('chrome-extension',extension,{recursive:true});
const manifest=JSON.parse(await fs.readFile(path.join(extension,'manifest.json')));
// Isolate the test host grant to this temporary copy, leaving the shipping manifest optional.
manifest.host_permissions.push('https://cdn.example.test/*');
await fs.writeFile(path.join(extension,'manifest.json'),JSON.stringify(manifest));
const context=await chromium.launchPersistentContext(path.join(profile,'browser'),{headless:true,executablePath:process.env.TEST_CHROME||path.join(process.env.LOCALAPPDATA,'ms-playwright/chromium-1228/chrome-win64/chrome.exe'),ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`],acceptDownloads:true});
let failImage=false,fetches=0;const unexpected=[],errors=[];
const uploadedUrl='https://cdn.example.test/upload.png?token=fixture%2Ftoken&original=1',generatedUrl='https://cdn.example.test/generated.png?width=2048&format=png';
context.on('page',page=>page.on('pageerror',error=>errors.push(error.message)));
await context.route('https://**/*',async route=>{
  const address=new URL(route.request().url());
  if(address.hostname==='cdn.example.test') {
    fetches++;
    if(failImage&&address.pathname==='/generated.png')return route.fulfill({status:403,body:'Forbidden'});
    return route.fulfill({contentType:'image/png',body:Buffer.from((address.pathname==='/upload.png'?uploadImage:generatedImage).split(',')[1],'base64')});
  }
  if(address.hostname==='chat.deepseek.com') {
    if(address.pathname.startsWith('/api/'))return route.fulfill({contentType:'application/json',body:JSON.stringify({code:0,data:{biz_data:{chat_messages:[{message_id:1,role:'USER',content:'上传照片'},{message_id:2,role:'ASSISTANT',content:'生成照片'}]}}})});
    return route.fulfill({contentType:'text/html',body:`<!doctype html><title>API 图片补全</title><script>localStorage.setItem('userToken',JSON.stringify({value:'fixture-token'}));</script><main><div class="ds-message" data-role="user" data-msgid="1">上传照片<img src="${uploadImage}" alt="上传"></div><div class="ds-message" data-role="assistant" data-msgid="2">生成照片<img src="${generatedImage}" alt="生成"></div></main>`});
  }
  if(address.hostname==='chatgpt.com')return route.fulfill({contentType:'text/html',body:`<!doctype html><title>照片会话</title><aside><a href="/c/photos-one">照片一</a><a href="/c/photos-two">照片二</a></aside><main><div data-message-author-role="user" data-message-id="u"><p>上传照片</p><img src="${uploadedUrl.replaceAll('&','&amp;')}" alt="image.png"></div><div data-message-author-role="assistant" data-message-id="a"><p>生成照片</p><img src="${generatedUrl.replaceAll('&','&amp;')}" alt="image.png"><img id="temporary" alt="blob.png"></div></main><script>const bytes=Uint8Array.from(atob('${uploadImage.split(',')[1]}'),c=>c.charCodeAt(0));document.getElementById('temporary').src=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));</script>`});
  unexpected.push(address.href);return route.abort();
});
try {
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),id=new URL(worker.url()).host;
  await worker.evaluate(()=>chrome.storage.local.set({interfaceLanguage:'zh-CN'}));
  const source=await context.newPage();await source.goto('https://chatgpt.com/c/photos-one');await source.locator('[data-ai-export-ui]').waitFor();
  const tabId=await worker.evaluate(async()=> (await chrome.tabs.query({url:'https://chatgpt.com/c/photos-one'}))[0].id);
  const page=await context.newPage();
  await page.addInitScript(()=>{if(!globalThis.chrome?.tabs)return;const create=chrome.tabs.create.bind(chrome.tabs);chrome.tabs.create=async options=>{if(!options.url?.startsWith('https:'))return create(options);const tab=await create({...options,url:'about:blank'});await new Promise(r=>setTimeout(r,200));await chrome.tabs.update(tab.id,{url:options.url});return tab;};});
  await page.goto(`chrome-extension://${id}/workspace.html?tab=${tabId}`);
  await page.locator('#message-count').filter({hasText:'2 / 2'}).waitFor();
  await page.locator('#status').waitFor({state:'hidden'});
  const takeDownload=async(format,target)=>{await page.locator('#format').selectOption(format);const wait=page.waitForEvent('download',{timeout:60000});await page.locator('#save').click();await (await wait).saveAs(target);return fs.readFile(target);};
  const fetchesBeforeTxt=fetches,txt=(await takeDownload('txt','artifacts/downloads/network-images.txt')).toString();
  assert(txt.includes(`[图片：image.png] (${uploadedUrl})`),'TXT preserves complete uploaded image link, including signed query');
  assert(txt.includes(`[图片：image.png] (${generatedUrl})`),'TXT preserves generated image link');
  assert(!txt.includes('导出时保存'));assert(!txt.includes('base64,'));assert(txt.includes('\n用户\n')&&txt.includes('\nAI\n'));
  assert.equal(fetches,fetchesBeforeTxt,'TXT only writes links, without fetching images');
  const zip=unzipSync(await takeDownload('md','artifacts/downloads/network-images.zip'));
  const md=strFromU8(zip[Object.keys(zip).find(name=>name.endsWith('.md'))]);
  assert.equal(Object.keys(zip).filter(name=>name.startsWith('images/')).length,3);assert(!md.includes('blob:'));assert(!md.includes('cdn.example.test'));assert(md.includes('## 1. 用户'));
  assert(Buffer.from(zip['images/image-001.png']).equals(Buffer.from(uploadImage.split(',')[1],'base64')),'download preserves uploaded original bytes');
  assert(Buffer.from(zip['images/image-002.png']).equals(Buffer.from(generatedImage.split(',')[1],'base64')),'download preserves generated original bytes');
  const html=(await takeDownload('html','artifacts/downloads/network-images.html')).toString();assert.equal((html.match(/<img /g)||[]).length,3);assert(!html.includes('src="https:'));
  // Offline HTML must show photos without any network access.
  const offline=await context.newPage();await offline.route('**/*',route=>route.abort());await offline.setContent(html);assert(await offline.locator('img').evaluateAll(images=>images.every(image=>image.complete&&image.naturalWidth>0)));await offline.screenshot({path:'artifacts/offline-images.png',fullPage:true});await offline.close();
  const word=unzipSync(await takeDownload('docx','artifacts/downloads/network-images.docx'));assert.equal(Object.keys(word).filter(name=>name.startsWith('word/media/')&&!name.endsWith('/')).length,2,'Word deduplicates identical image bytes');
  await page.evaluate(()=>{window.print=()=>{window.__printImageCount=document.querySelectorAll('#document img').length;window.__printRole=document.querySelector('#document .role-heading').textContent;};});
  await page.locator('#print').click();await page.locator('#status').filter({hasText:'打印窗口已打开'}).waitFor();
  assert.equal(await page.evaluate(()=>window.__printImageCount),3);assert.equal(await page.evaluate(()=>window.__printRole),'1. 用户');
  failImage=true;const failureZip=unzipSync(await takeDownload('md','artifacts/downloads/image-failure.zip'));assert(failureZip['图片保存失败清单.json']);assert(strFromU8(failureZip['图片保存失败清单.json']).includes('403'));assert((await page.locator('#status').textContent()).includes('未保存'));
  failImage=false;
  // Simulate the optional-host request UI; actual CDN access is granted only in this test manifest.
  await page.evaluate(()=>{chrome.permissions.contains=async()=>false;chrome.permissions.request=async()=>{window.__requestedImages=true;return true;};});
  await page.locator('#batch-open').click();await page.locator('#batch-status').filter({hasText:'检测到 2 个会话入口'}).waitFor();await page.locator('#batch-history').uncheck();
  await page.locator('#batch-format').selectOption('md');await page.locator('#batch-export').click();await page.locator('#batch-images').waitFor({timeout:60000});
  const batchDownload=page.waitForEvent('download',{timeout:60000});await page.locator('#batch-images').click();await (await batchDownload).saveAs('artifacts/downloads/network-batch.zip');
  assert(await page.evaluate(()=>window.__requestedImages));const batch=unzipSync(await fs.readFile('artifacts/downloads/network-batch.zip'));assert.equal(Object.keys(batch).filter(name=>name.includes('/images/')).length,6,'batch temporary blob images survive closed tabs');
  await page.locator('#batch-format').selectOption('txt');const txtBatch=page.waitForEvent('download');await page.locator('#batch-export').click();await (await txtBatch).saveAs('artifacts/downloads/network-batch-txt.zip');
  const textFiles=Object.entries(unzipSync(await fs.readFile('artifacts/downloads/network-batch-txt.zip'))).filter(([name])=>name.endsWith('.txt'));assert.equal(textFiles.length,2);
  for(const [,bytes] of textFiles){const text=strFromU8(bytes);assert(text.includes(uploadedUrl)&&text.includes(generatedUrl));assert(!text.includes('导出时保存'));assert(text.includes('\n用户\n')&&text.includes('\nAI\n'));}
  await source.goto('https://chat.deepseek.com/a/chat/s/00000000-0000-4000-8000-000000000001');await source.locator('[data-ai-export-ui]').waitFor();
  const supplemented=await worker.evaluate(async id=>chrome.tabs.sendMessage(id,{type:'AI_EXPORT_SCAN',options:{}}),tabId);
  assert(supplemented.ok);assert.equal(supplemented.data.method,'deepseek-api');assert(supplemented.data.messages.every(message=>message.markdown.includes('data:image/png;base64,')),'API text is supplemented with displayed photos');
  assert.equal(unexpected.length,0);assert.equal(errors.length,0,errors.join('\n'));
  await fs.writeFile('artifacts/media-results.json',JSON.stringify({crossOriginRequests:fetches,uploadedOriginalBytes:true,generatedOriginalBytes:true,blobCaptured:true,offlineHtml:true,wordMedia:true,nativePrintPhotos:true,currentApiPhotoSupplement:true,failure403Reported:true,optionalPermissionUi:true,batchBlobImages:true,txtFullImageLinks:true,batchTxtFullImageLinks:true,fixtureOnly:true},null,2));
  console.log('PASS: original upload/generated bytes, cross-origin CDN, blob snapshot, offline HTML, Word media, HTTP 403 report, batch optional permission and blob images.');
}finally{await context.close();if(path.resolve(profile).startsWith(path.resolve(process.env.TEMP)+path.sep))await fs.rm(profile,{recursive:true,force:true});}
