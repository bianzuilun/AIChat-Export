import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {unzipSync,strFromU8} from 'fflate';
import sharp from 'sharp';
import {uploadImage,generatedImage} from './image-fixtures.mjs';

const root=process.cwd(),profile=await fs.mkdtemp(path.join(process.env.TEMP,'ai-export-ds-photos-'));
const extension=path.join(profile,'extension');await fs.cp('chrome-extension',extension,{recursive:true});
const manifest=JSON.parse(await fs.readFile(path.join(extension,'manifest.json')));
manifest.host_permissions.push('https://files.deepseeksvc.com/*');
await fs.writeFile(path.join(extension,'manifest.json'),JSON.stringify(manifest));
await fs.mkdir('artifacts/downloads',{recursive:true});
const context=await chromium.launchPersistentContext(path.join(profile,'browser'),{headless:true,executablePath:process.env.TEST_CHROME||path.join(process.env.LOCALAPPDATA,'ms-playwright/chromium-1228/chrome-win64/chrome.exe'),ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`],acceptDownloads:true});
const session=index=>`00000000-0000-4000-8000-${String(index).padStart(12,'0')}`;
const signed=index=>`/file?file_id=photo-${index}&state=fixture%2Fsig%2Bvalue%3D%3D`;
const original=index=>'https://files.deepseeksvc.com/api'+signed(index)+'&ty=p';
// Both assets stand for user uploads; p is the website-provided image, t a thumbnail.
const pngBytes=index=>Buffer.from((index===1?uploadImage:generatedImage).split(',')[1],'base64');
const webpBytes=await sharp(pngBytes(1)).webp({lossless:true}).toBuffer();
const originalBytes=index=>index===1?webpBytes:pngBytes(index);
const webpDataUrl='data:image/webp;base64,'+webpBytes.toString('base64');
let metadataFails=false,originalFails=false,rawReads=0,metadataReads=0,invalidTypeReads=0;
const errors=[],unexpected=[];
context.on('page',page=>page.on('pageerror',error=>errors.push(error.message)));
const envelope=data=>JSON.stringify({code:0,data:{biz_code:0,biz_data:data}});
await context.route('https://**/*',async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.hostname==='files.deepseeksvc.com') {
    assert.equal(request.headers().authorization,undefined,'DeepSeek bearer token must not be sent to the file host');
    const index=url.searchParams.get('file_id')==='photo-1'?1:2;
    if(url.searchParams.get('ty')==='r') {
      invalidTypeReads++;
      return route.fulfill({status:400,body:'Invalid image type'});
    }
    if(url.searchParams.get('ty')==='p') {
      rawReads++;
      if(originalFails&&index===1)return route.fulfill({status:403,body:'Expired signature'});
      if(url.searchParams.get('state')==='stale')return route.fulfill({status:403,body:'Old history signature'});
      return route.fulfill({contentType:index===1?'image/webp':'image/png',body:originalBytes(index)});
    }
    return route.fulfill({contentType:'image/png',body:originalBytes(index===1?2:1)});
  }
  if(url.hostname==='chat.deepseek.com') {
    if(url.pathname==='/undefined'||url.pathname==='/null')throw new Error('Bogus attachment URL requested');
    if(url.pathname.startsWith('/api/')) {
      assert.equal(request.headers().authorization,'Bearer fixture-token');
      if(url.pathname.endsWith('fetch_page'))return route.fulfill({contentType:'application/json',body:envelope({chat_sessions:url.search.includes('pinned')?[]:[1,2].map(index=>({id:session(index),title:'上传历史 '+index})),has_more:false})});
      if(url.pathname.endsWith('fetch_files')) {
        metadataReads++;const id=url.searchParams.get('file_ids');assert(['photo-1','photo-2'].includes(id));
        if(metadataFails)return route.fulfill({status:403,body:'No access'});
        return route.fulfill({contentType:'application/json',body:envelope({files:[{id,is_image:true,signed_path:signed(id==='photo-1'?1:2)}]})});
      }
      if(url.pathname.endsWith('history_messages'))return route.fulfill({contentType:'application/json',body:envelope({chat_messages:[
        {message_id:1,role:'USER',fragments:[{type:'FILE',files:[{id:'photo-1',file_name:'first.png',is_image:true,signed_path:metadataFails?signed(1):signed(1).replace('state=fixture%2Fsig%2Bvalue%3D%3D','state=stale')}]},{type:'REQUEST',content:'分析第一张上传图片'}]},
        {message_id:2,role:'ASSISTANT',content:'第一段文字回答'},
        {message_id:3,role:'USER',fragments:[{type:'FILE',files:[{id:'photo-2',file_name:'second.png',is_image:true}]},{type:'REQUEST',content:'分析第二张上传图片'}]},
        {message_id:4,role:'ASSISTANT',content:'第二段文字回答'}]})});
      throw new Error('Unexpected DeepSeek API route '+url.pathname);
    }
    return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8"><title>DeepSeek 用户上传图片</title><script>localStorage.setItem('userToken',JSON.stringify({value:'fixture-token'}));</script><main><div data-msgid="1" data-role="user">分析第一张上传图片<img alt="first.png" src="${('https://files.deepseeksvc.com/api'+signed(1)+'&ty=p&fmt=webp').replaceAll('&','&amp;')}"></div><div data-msgid="2" data-role="assistant">第一段文字回答</div></main>`});
  }
  unexpected.push(url.href);return route.abort();
});
try {
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),id=new URL(worker.url()).host;
  const source=await context.newPage();await source.goto('https://chat.deepseek.com/a/chat/s/'+session(1));await source.locator('[data-ai-export-ui]').waitFor();
  const tabId=await worker.evaluate(async()=> (await chrome.tabs.query({url:'https://chat.deepseek.com/*'}))[0].id);
  const page=await context.newPage();await page.goto(`chrome-extension://${id}/workspace.html?tab=${tabId}`);
  await page.locator('#message-count').filter({hasText:'4 / 4'}).waitFor();
  await page.locator('#status').waitFor({state:'hidden'});
  assert.equal(metadataReads,2,'Both stale signed paths and ID-only images refresh their metadata');
  const wrongType=await page.evaluate(async address=>(await fetch(address)).status,original(1).replace('ty=p','ty=r'));assert.equal(wrongType,400,'Mock server reproduces the real r/p incompatibility');
  invalidTypeReads=0;
  const takeDownload=async(format,label)=>{await page.locator('#format').selectOption(format);const wait=page.waitForEvent('download',{timeout:60000});await page.locator('#save').click();const target=`artifacts/downloads/deepseek-${label}`;await (await wait).saveAs(target);return fs.readFile(target);};
  const beforeTxt=rawReads,txt=(await takeDownload('txt','uploads.txt')).toString();assert(txt.includes(original(1))&&txt.includes(original(2)));assert.equal(rawReads,beforeTxt);assert(!txt.includes('/undefined'));
  const zip=unzipSync(await takeDownload('md','uploads.zip'));
  assert(!zip['图片保存失败清单.json']);const md=strFromU8(zip[Object.keys(zip).find(name=>name.endsWith('.md'))]);
  assert(md.includes('## 1. 用户')&&md.includes('## 2. AI'));assert(!md.includes('undefined'));assert(!md.includes('files.deepseeksvc.com'));assert.equal(Object.keys(zip).filter(name=>name.startsWith('images/')).length,2,'previews are not duplicated');
  assert(Buffer.from(zip['images/image-001.webp']).equals(originalBytes(1)));assert(Buffer.from(zip['images/image-002.png']).equals(originalBytes(2)));
  const html=(await takeDownload('html','uploads.html')).toString();assert.equal((html.match(/<img /g)||[]).length,2);assert(html.includes(webpDataUrl)&&html.includes(generatedImage));
  const word=unzipSync(await takeDownload('docx','uploads.docx')),media=Object.entries(word).filter(([name])=>name.startsWith('word/media/')&&!name.endsWith('/')).map(([,bytes])=>Buffer.from(bytes));assert.equal(media.length,2);assert(media.some(bytes=>bytes.equals(originalBytes(2))));
  const converted=media.find(bytes=>!bytes.equals(originalBytes(2)));assert.equal((await sharp(converted).metadata()).format,'png');assert((await sharp(converted).removeAlpha().raw().toBuffer()).equals(await sharp(webpBytes).removeAlpha().raw().toBuffer()),'Word converts WebP to PNG without changing the photo pixels');
  assert.equal((await takeDownload('pdf','uploads.pdf')).subarray(0,5).toString(),'%PDF-');
  await page.locator('#batch-open').click();await page.locator('#batch-status').filter({hasText:'检测到 2 个会话入口'}).waitFor();await page.locator('#batch-history').uncheck();await page.locator('#batch-format').selectOption('md');
  const batchWait=page.waitForEvent('download',{timeout:60000});await page.locator('#batch-export').click();await (await batchWait).saveAs('artifacts/downloads/deepseek-upload-batch.zip');
  const batch=unzipSync(await fs.readFile('artifacts/downloads/deepseek-upload-batch.zip'));assert.equal(Object.keys(batch).filter(name=>name.endsWith('.md')).length,2);assert.equal(Object.keys(batch).filter(name=>name.includes('/images/')).length,4);assert(!batch['图片保存失败清单.json']);
  for(const [name,bytes] of Object.entries(batch).filter(([name])=>name.includes('/images/')))assert(Buffer.from(bytes).equals(originalBytes(name.endsWith('001.webp')?1:2)));
  await page.locator('#batch-close').click();metadataFails=true;
  const missingRead=page.locator('#status').filter({hasText:'正在'}).waitFor().then(()=>page.locator('#status').waitFor({state:'hidden'}));
  await page.locator('#refresh').click();await missingRead;
  const missing=unzipSync(await takeDownload('md','missing-signature.zip')),report=JSON.parse(strFromU8(missing['图片保存失败清单.json']));assert.equal(report.length,1);assert.equal(report[0].filename,'second.png');assert.equal(report[0].url,'');assert(!strFromU8(missing[Object.keys(missing).find(name=>name.endsWith('.md'))]).includes('undefined'));
  metadataFails=false;
  const expiredRead=page.locator('#status').filter({hasText:'正在'}).waitFor().then(()=>page.locator('#status').waitFor({state:'hidden'}));
  await page.locator('#refresh').click();await expiredRead;originalFails=true;
  const expired=unzipSync(await takeDownload('md','expired-signature.zip')),expiredReport=JSON.parse(strFromU8(expired['图片保存失败清单.json']));assert.equal(expiredReport.length,1);assert(expiredReport[0].error.includes('403'));assert.equal(expiredReport[0].url,original(1));
  const stored=await worker.evaluate(()=>chrome.storage.local.get(null));assert(!JSON.stringify(stored).includes('fixture-token'));assert.equal(unexpected.length,0);assert.equal(errors.length,0,errors.join('\n'));assert.equal(invalidTypeReads,0,'Image exports must never request the unsupported r type');
  await fs.writeFile('artifacts/deepseek-images-results.json',JSON.stringify({fixtureOnly:true,imageTypeP:true,typeRRejected400:true,signatureEncodingPreserved:true,signedPath:true,metadataRefresh:true,noUndefinedRequests:true,providedImageBytesPreserved:true,webpSavedLocally:true,wordWebpConversion:true,noDuplicateThumbnails:true,txtLinks:true,htmlAndWordPhotos:true,pdf:true,batchUnopenedHistoryPhotos:true,missingSignatureReported:true,expiredSignatureReported:true,noBearerToFileHost:true},null,2));
  console.log('PASS: DeepSeek image type p/r=400, refreshed signed paths, ID-only metadata, TXT/Markdown/HTML/Word/PDF, unopened batch histories, missing/expired signatures and credential isolation.');
}finally{await context.close();if(path.resolve(profile).startsWith(path.resolve(process.env.TEMP)+path.sep))await fs.rm(profile,{recursive:true,force:true});}
