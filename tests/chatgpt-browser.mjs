import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {unzipSync,strFromU8} from 'fflate';
import {uploadImage,generatedImage} from './image-fixtures.mjs';

// Synthetic DOM variations reproduce partial selector matches without saving real chats.
const user=(text='用户问题',id='u1')=>`<div data-message-author-role="user" data-message-id="${id}"><div class="whitespace-pre-wrap">${text}</div></div>`;
const ai=(text='AI 回答',id='a1')=>`<div data-message-author-role="assistant" data-message-id="${id}"><div class="markdown prose">${text}</div></div>`;
const turn=(index,attrs,body)=>`<article data-testid="conversation-turn-${index}" ${attrs}><h6 class="sr-only">角色标题</h6>${body}<button>复制回答</button></article>`;
const message=(role,...includes)=>({role,includes});
const currentUser=(id,text)=>`<div data-chatgpt-search-unit-key="user-${id}" data-chatgpt-search-message-ids="${id}" class="group/user-message"><div data-content-search-unit-key="${id}"><div data-user-message-bubble><div class="whitespace-pre-wrap">${text}</div></div></div></div>`;
const currentAI=(id,text)=>`<div data-chatgpt-search-unit-key="assistant-${id}" data-chatgpt-search-message-ids="${id}"><h4 class="sr-only" data-conversation-role="assistant">ChatGPT 说：</h4><div data-chatgpt-selection-message-id="${id}"><div class="MarkdownRoot-fixture">${text}</div></div></div>`;
const richAnswer=`<div class="markdown prose"><p>回答第一部分</p></div><div class="markdown prose"><p>回答第二部分</p><pre><code class="language-js">console.log("保留代码")</code></pre><table><tr><th>列</th></tr><tr><td>表格内容</td></tr></table><span class="katex"><math><annotation encoding="application/x-tex">x^2</annotation></math></span></div><div><img src="${generatedImage}" alt="生成图片"></div><div data-thinking>不应默认导出的思考</div><div class="toolbar"><span>工具栏文字</span></div>`;
const scenarios=[
  {name:'legacy author metadata',html:user()+ai(),messages:[message('user','用户问题'),message('assistant','AI 回答')]},
  {name:'user author metadata with assistant turn metadata',html:turn(1,'data-turn="user"',user())+turn(2,'data-turn="assistant"',richAnswer),messages:[message('user','用户问题'),message('assistant','回答第一部分','回答第二部分','```js','表格内容','$x^2$','生成图片')]},
  {name:'unwrapped agent turn complements existing user match',html:user()+`<div class="agent-turn"><div class="markdown prose">未标旧角色的回答</div></div>`,messages:[message('user','用户问题'),message('assistant','未标旧角色的回答')]},
  {name:'turn metadata without legacy attributes',html:turn(1,'data-turn="user"','<div class="whitespace-pre-wrap">新结构问题</div>')+turn(2,'data-turn="assistant"','<div class="markdown prose">新结构回答</div>'),messages:[message('user','新结构问题'),message('assistant','新结构回答')]},
  {name:'nested sender metadata and multiple answer bodies',html:turn(1,'',user())+turn(2,'',`<section data-message-author-role="assistant">${richAnswer}</section>`),messages:[message('user','用户问题'),message('assistant','回答第一部分','回答第二部分','生成图片')]},
  {name:'nested turn markers do not duplicate or split a reply',html:turn(1,'data-turn-id="turn-user"',user())+turn(2,'data-turn-id="turn-ai"',`<div class="agent-turn"><div data-turn-id="nested-ai">${ai('片段一','part1')}${ai('片段二','part2')}</div></div>`),messages:[message('user','用户问题'),message('assistant','片段一','片段二')]},
  {name:'legacy and modern messages coexist in document order',html:user('旧问题','u1')+ai('旧回答','a1')+turn(3,'data-turn="user"','<p>新问题</p>')+turn(4,'data-turn="assistant"','<div class="agent-turn"><p>新回答</p></div>'),messages:[message('user','旧问题'),message('assistant','旧回答'),message('user','新问题'),message('assistant','新回答')]},
  {name:'consecutive AI turns retain identical content',html:turn(1,'data-turn="assistant"','<div class="markdown">同样回答</div>')+turn(2,'data-turn="assistant"','<div class="markdown">同样回答</div>'),messages:[message('assistant','同样回答'),message('assistant','同样回答')]},
  {name:'explicit sender outranks body presentation',html:turn(1,'data-turn="user"','<div class="agent-turn markdown">用户粘贴的 Markdown</div>')+turn(2,'data-turn="assistant"','<div class="user-content markdown">助手正文</div>'),messages:[message('user','用户粘贴的 Markdown'),message('assistant','助手正文')]},
  {name:'sidebar composer hidden turns and quoted articles excluded',html:`<aside>${ai('侧栏预览')}</aside><div contenteditable="true">${ai('编辑器草稿')}</div><article><p>用户消息中的普通 article 标签</p></article><div hidden>${turn(0,'data-turn="assistant"',ai('隐藏分支'))}</div>`+turn(1,'data-turn="user"',user())+turn(2,'data-turn="assistant"',ai()),messages:[message('user','用户问题'),message('assistant','AI 回答')]},
  {name:'unmarked Markdown is retained without guessing its sender',html:user()+`<div class="markdown prose">无法确认角色的正文</div>`,messages:[message('user','用户问题'),message('unknown','无法确认角色的正文')],unknown:true},
  {name:'current search units split both sides within one search turn',html:`<div data-content-search-turn-key="exchange-1"><div data-talvt-turn-state="complete">${currentUser('u1','真实结构问题')}${currentAI('a1','<p>真实结构回答</p>')}</div></div>`,messages:[message('user','真实结构问题'),message('assistant','真实结构回答')]},
  {name:'current user bubbles and capitalized Markdown without search units',html:`<div class="group/user-message"><div data-user-message-bubble><div class="whitespace-pre-wrap">用户气泡问题</div></div></div><div><h4 class="sr-only" data-conversation-role="assistant">ChatGPT 说：</h4><div class="MarkdownRoot-fixture">无单元标记的回答</div></div>`,messages:[message('user','用户气泡问题'),message('assistant','无单元标记的回答')]},
  {name:'uploads and generated images outside Markdown survive',html:turn(1,'data-turn="user"',user()+`<button><img src="${uploadImage}" alt="上传图片"></button>`)+turn(2,'data-turn="assistant"',`<div class="agent-turn">${richAnswer}</div>`),messages:[message('user','用户问题','上传图片'),message('assistant','回答第一部分','回答第二部分','生成图片')]}
];

const root=process.cwd(),profile=await fs.mkdtemp(path.join(process.env.TEMP,'ai-export-chatgpt-'));
const extension=path.join(root,'chrome-extension');
const context=await chromium.launchPersistentContext(profile,{headless:true,executablePath:process.env.TEST_CHROME||path.join(process.env.LOCALAPPDATA,'ms-playwright/chromium-1228/chrome-win64/chrome.exe'),ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`],acceptDownloads:true});
const unexpected=[],errors=[],results=[];let scenario=scenarios[0],apiMode=null;
context.on('page',page=>page.on('pageerror',error=>errors.push(error.message)));
await context.route('https://**/*',route=>{
  const url=new URL(route.request().url());
  if(apiMode&&url.hostname==='chatgpt.com'&&url.pathname==='/api/auth/session')return route.fulfill({contentType:'application/json',body:JSON.stringify({accessToken:'synthetic-private-token'})});
  if(apiMode&&url.hostname==='chatgpt.com'&&url.pathname.startsWith('/backend-api/conversation/')) {
    assert.equal(route.request().headers().authorization,'Bearer synthetic-private-token');
    if(apiMode==='denied')return route.fulfill({status:403,contentType:'application/json',body:'{}'});
    const node=(id,parent,role,text,extra={})=>({id,parent,message:{id,author:{role},recipient:'all',channel:role==='assistant'?'final':null,content:{content_type:'text',parts:[text]},metadata:{},...extra}});
    return route.fulfill({contentType:'application/json',body:JSON.stringify({title:'接口恢复合成对话',current_node:'a1',mapping:{root:node('root',null,'system','隐藏系统提示'),u1:node('u1','root','user','用户问题'),analysis:node('analysis','u1','assistant','内部分析',{channel:'commentary',metadata:{is_thinking_preamble_message:true}}),a1:node('a1','analysis','assistant','恢复的完整 AI 回答\n\n```js\nconsole.log("完整代码")\n```'),other:node('other','u1','assistant','其他分支不应导出')}})});
  }
  if(['chatgpt.com','chat.openai.com'].includes(url.hostname))return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8"><title>ChatGPT 结构回归</title><style>main{max-height:360px;overflow:auto}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden}</style><main>${scenario.html}</main>`});
  unexpected.push(url.href);return route.abort();
});
try {
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
  const extensionId=new URL(worker.url()).host,source=await context.newPage();
  const scan=async(options={})=>worker.evaluate(async({url,options})=>chrome.tabs.sendMessage((await chrome.tabs.query({url}))[0].id,{type:'AI_EXPORT_SCAN',options}),{url:source.url(),options});
  for(const [index,entry] of scenarios.entries()) {
    scenario=entry;await source.goto(`https://chatgpt.com/c/structure-${index}`);await source.locator('[data-ai-export-ui]').waitFor();
    const result=await scan();assert(result.ok,`${entry.name}: ${result.error}`);
    assert.deepEqual(result.data.messages.map(m=>m.role),entry.messages.map(m=>m.role),entry.name);
    for(const [i,expected] of entry.messages.entries())for(const text of expected.includes)assert(result.data.messages[i].markdown.includes(text),`${entry.name}: missing ${text}`);
    assert(!result.data.messages.some(m=>/角色标题|复制回答|工具栏文字|不应默认导出的思考|侧栏预览|编辑器草稿|隐藏分支/.test(m.markdown)),entry.name+' excludes UI and hidden content');
    assert.equal(result.data.warnings.some(w=>w.includes('未能识别角色')),Boolean(entry.unknown),entry.name+' role warning');
    if(entry.name==='consecutive AI turns retain identical content')assert.notEqual(result.data.messages[0].sourceKey,result.data.messages[1].sourceKey,'turn IDs preserve repeated replies');
    results.push(entry.name);
  }
  scenario=scenarios[1];await source.goto('https://chat.openai.com/c/legacy-host');await source.locator('[data-ai-export-ui]').waitFor();assert.deepEqual((await scan()).data.messages.map(m=>m.role),['user','assistant']);
  scenario=scenarios.at(-1);await source.goto('https://chatgpt.com/c/export-complete');await source.locator('[data-ai-export-ui]').waitFor();
  const tab=await worker.evaluate(async url=>(await chrome.tabs.query({url}))[0].id,source.url()),page=await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/workspace.html?tab=${tab}`);
  await page.locator('#message-count').filter({hasText:'2 / 2'}).waitFor();
  await page.locator('#status').waitFor({state:'hidden'});
  assert.deepEqual(await page.locator('#document .role-heading').allTextContents(),['1. 用户','2. AI']);
  await page.locator('#select-ai').click();assert.equal(await page.locator('#message-count').textContent(),'1 / 2');await page.locator('#select-all').click();
  await page.locator('#view-markdown').click();const preview=await page.locator('#markdown').textContent();assert(preview.includes('回答第一部分')&&preview.includes('回答第二部分'));
  await fs.mkdir('artifacts/downloads',{recursive:true});
  for(const format of ['md','txt','html','docx']) {
    await page.locator('#format').selectOption(format);const wait=page.waitForEvent('download',{timeout:60000});await page.locator('#save').click();const download=await wait;
    const target=`artifacts/downloads/chatgpt-structure.${format==='md'?'zip':format}`;await download.saveAs(target);const bytes=await fs.readFile(target);
    let text;
    if(format==='md') {const files=unzipSync(bytes);text=strFromU8(files[Object.keys(files).find(name=>name.endsWith('.md'))]);assert.equal(Object.keys(files).filter(name=>name.startsWith('images/')).length,2);}
    else if(format==='docx')text=strFromU8(unzipSync(bytes)['word/document.xml']);else text=bytes.toString();
    assert(text.includes('用户')&&text.includes('AI')&&text.includes('用户问题')&&text.includes('回答第一部分')&&text.includes('回答第二部分'),format+' contains both roles and full answer');
  }
  await page.locator('#load-history').check();
  const historyRead=page.locator('#status').filter({hasText:'正在'}).waitFor({timeout:70000}).then(()=>page.locator('#status').waitFor({state:'hidden'}));
  await page.locator('#refresh').click();await historyRead;
  assert.equal(await page.locator('#message-count').textContent(),'2 / 2');
  const included=await scan({includeThinking:true});assert(included.data.messages[1].markdown.includes('不应默认导出的思考'));
  apiMode='ok';scenario={html:`<div data-content-search-turn-key="exchange">${currentUser('u1',`用户问题<img src="${uploadImage}" alt="上传照片">`)}${currentAI('a1','<div data-dil-render-failed role="alert">无法加载此回复</div>')}</div>`};
  await source.goto('https://chatgpt.com/c/api-recovery');await source.locator('[data-ai-export-ui]').waitFor();
  const recovered=await scan();assert(recovered.ok,recovered.error);assert.equal(recovered.data.method,'chatgpt-api');assert.deepEqual(recovered.data.messages.map(m=>m.role),['user','assistant']);
  assert(recovered.data.messages[1].markdown.includes('恢复的完整 AI 回答'));assert(recovered.data.messages[1].markdown.includes('```js'));assert(recovered.data.messages[0].markdown.includes(uploadImage),'DOM photos supplement recovered user text by message ID');
  assert(!JSON.stringify(recovered.data).includes('内部分析'));assert(!JSON.stringify(recovered.data).includes('其他分支'));assert(!JSON.stringify(recovered.data).includes('synthetic-private-token'));
  await page.reload();
  await page.locator('#message-count').filter({hasText:'2 / 2'}).waitFor();
  await page.locator('#status').waitFor({state:'hidden'});
  assert.deepEqual(await page.locator('#document .role-heading').allTextContents(),['1. 用户','2. AI']);
  await page.locator('#view-markdown').click();assert((await page.locator('#markdown').textContent()).includes('恢复的完整 AI 回答'));
  apiMode='denied';const partial=await scan();assert(partial.ok);assert.deepEqual(partial.data.messages.map(m=>m.role),['user']);assert(partial.data.warnings.some(w=>w.includes('可能不完整')));assert(!partial.data.messages.some(m=>m.markdown.includes('无法加载此回复')));
  const stored=await worker.evaluate(()=>chrome.storage.local.get(null));assert(!JSON.stringify(stored).includes('synthetic-private-token'));
  assert.equal(unexpected.length,0);assert.equal(errors.length,0,errors.join('\n'));
  await fs.writeFile('artifacts/chatgpt-results.json',JSON.stringify({date:new Date().toISOString(),scenarios:results,oldHost:true,fullAnswerExports:['md','txt','html','docx'],aiSelection:true,history:true,images:true,apiRecovery:true,currentBranchOnly:true,apiFailurePartialWarning:true,websiteTokenNotPersisted:true,fixtureOnly:true},null,2));
  console.log(`PASS: ${results.length} ChatGPT DOM regressions, legacy host, full-answer exports, roles, images and history.`);
} finally {
  await context.close();
  if(path.dirname(path.resolve(profile))===path.resolve(process.env.TEMP))await fs.rm(profile,{recursive:true,force:true});
}
