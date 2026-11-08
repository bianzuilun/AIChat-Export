import {platforms,getPlatform} from './lib/platforms.js';
import {buildMarkdown,labels,sanitizeFilename} from './lib/markdown.js';
import {renderConversation} from './lib/render.js';
import {waitForImages} from './lib/pdf.js';
import {formats,createDownload,downloadBlob,zipConversations} from './lib/exporters.js';
import {requestImagePermissions,remoteImageOrigins,prepareImages} from './lib/images.js';

const $=selector=>document.querySelector(selector);
const sourceId=Number(new URLSearchParams(location.search).get('tab'));
let conversation=null,selected=new Set(),busy=false,sessions=[],batchRunning=false,batchAbort=false,previewVersion=0,lastFailures=[],pendingBatch=null;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const settings=()=>({metadata:$('#metadata').checked,roles:$('#roles').checked,loadHistory:$('#load-history').checked,includeThinking:$('#include-thinking').checked});
const chosen=()=>conversation ? {...conversation,title:$('#title').value.trim()||conversation.title,messages:conversation.messages.filter((_,i)=>selected.has(i))} : null;
const status=(text,error=false)=>{const el=$('#status');el.textContent=text;el.classList.toggle('error',error);el.hidden=!text;};
function fillFormats(element,batch=false) {for(const format of formats.filter(f=>!batch||f.id!=='png')){const option=document.createElement('option');option.value=format.id;option.textContent=`${format.label} (.${format.extension})`;element.append(option);}}
fillFormats($('#format'));fillFormats($('#batch-format'),true);
async function saveSettings() {try{await chrome.storage.local.set({options:settings(),format:$('#format').value});}catch{}}
async function ensureContent(tabId) {
  try {const ping=await chrome.tabs.sendMessage(tabId,{type:'AI_EXPORT_PING'});if(ping?.ok)return;}catch{}
  await chrome.scripting.executeScript({target:{tabId},files:['content.js']});
}
async function readTab(tabId,options) {
  await ensureContent(tabId);
  const response=await chrome.tabs.sendMessage(tabId,{type:'AI_EXPORT_SCAN',options});
  if(!response?.ok)throw new Error(response?.error||'读取失败，请刷新 AI 网页后重试。');
  return response.data;
}
function populateMessages() {
  const list=$('#message-list');list.replaceChildren();
  conversation.messages.forEach((message,index)=>{
    const row=document.createElement('label');row.className='message-row';
    const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=selected.has(index);checkbox.setAttribute('aria-label',`选择第 ${index+1} 条消息`);
    const info=document.createElement('div');info.className='message-info';
    const role=document.createElement('div');role.className='message-role';
    const roleName=document.createElement('span');roleName.textContent=labels[message.role]||'消息';const number=document.createElement('span');number.textContent=String(index+1);role.append(roleName,number);
    const snippet=document.createElement('div');snippet.className='message-snippet';snippet.textContent=message.markdown.replace(/[#*`]/g,'').slice(0,200);
    info.append(role,snippet);row.append(checkbox,info);list.append(row);
    checkbox.onchange=()=>{if(checkbox.checked)selected.add(index);else selected.delete(index);updatePreview();};
  });
}
async function updatePreview() {
  if(!conversation)return;
  const version=++previewVersion;
  const data=chosen();$('#message-count').textContent=`${selected.size} / ${conversation.messages.length}`;
  $('#markdown').textContent=buildMarkdown(data,settings());
  $('#save').disabled=busy||!selected.size;$('#copy').disabled=!selected.size;
  // Build off-screen to keep concurrent renders from appending stale messages.
  const holder=document.createElement('article');holder.className='document';holder.style.cssText='position:absolute;left:-10000px;width:850px;';document.body.append(holder);
  try {
    if(!selected.size){const p=document.createElement('p');p.textContent='选择左侧的消息，即可预览和导出。';holder.append(p);}
    else await renderConversation(holder,data,settings());
    if(version===previewVersion){$('#document').replaceChildren(...holder.childNodes);}
  }catch(error){if(version===previewVersion)status(`预览失败：${error.message}。Markdown 源码仍可导出。`,true);}
  finally{holder.remove();}
}
async function refresh() {
  if(busy||batchRunning)return;
  busy=true;$('#refresh').disabled=true;$('#save').disabled=true;
  status(settings().loadHistory ? '正在滚动加载历史消息，请让 AI 网页保持打开…' : '正在读取当前对话…');
  let discoverHistory=false;
  try {
    if(!Number.isInteger(sourceId)||sourceId<1)throw new Error('请从 AI 网页上的扩展图标打开存档界面。');
    const tab=await chrome.tabs.get(sourceId),platform=getPlatform(tab.url);
    if(!platform)throw new Error('来源标签页已离开 AI 网站，请回到对话页面重新打开扩展。');
    $('#source-platform').textContent=platform.name;$('#source-url').textContent=tab.url;$('#source-url').title=tab.url;
    conversation=await readTab(sourceId,{...settings(),allowEmpty:true});selected=new Set(conversation.messages.map((_,i)=>i));$('#title').value=conversation.title;
    populateMessages();$('#warnings').replaceChildren();
    for(const warning of conversation.warnings){const div=document.createElement('div');div.textContent=warning;$('#warnings').append(div);}
    $('#warnings').hidden=!conversation.warnings.length;
    discoverHistory=!conversation.messages.length;
    if(discoverHistory){$('#message-list').innerHTML='<p class="empty-message">当前没有打开对话。可以点击“批量会话”，直接从历史列表选择。</p>';status('当前页面没有打开对话，正在查找历史会话…');}
    await updatePreview();await saveSettings();
    if(!discoverHistory&&!$('#status').classList.contains('error'))status('');
  }catch(error){status(error.message,true);}
  finally{busy=false;$('#refresh').disabled=false;$('#save').disabled=!selected.size;}
  if(discoverHistory)await openBatch();
}
$('#refresh').onclick=refresh;
$('#select-all').onclick=()=>{if(!conversation)return;selected=selected.size===conversation.messages.length?new Set():new Set(conversation.messages.map((_,i)=>i));populateMessages();updatePreview();};
$('#select-ai').onclick=()=>{if(!conversation)return;selected=new Set(conversation.messages.flatMap((m,i)=>m.role==='assistant'?[i]:[]));populateMessages();updatePreview();};
for(const id of ['metadata','roles'])$(`#${id}`).onchange=()=>{saveSettings();updatePreview();};
for(const id of ['load-history','include-thinking'])$(`#${id}`).onchange=saveSettings;
$('#title').oninput=()=>{updatePreview();};
$('#format').onchange=()=>{const format=$('#format').value;$('#save').textContent=`保存 .${format}`;saveSettings();};
for(const view of ['document','markdown'])$(`#view-${view}`).onclick=()=>{
  for(const name of ['document','markdown']){const active=name===view;$(`#view-${name}`).classList.toggle('active',active);$(`#view-${name}`).setAttribute('aria-selected',String(active));$(`#${name}`).hidden=!active;}
};
$('#copy').onclick=async()=>{try{await navigator.clipboard.writeText(buildMarkdown(chosen(),settings()));status('Markdown 已复制。');}catch{status('复制失败，请切到 Markdown 源码，手动选择并复制。',true);}};
$('#print').onclick=async()=>{
  if(busy||!selected.size)return;
  busy=true;$('#print').disabled=true;
  const oldTitle=document.title;
  try {
    const data=chosen();await requestImagePermissions(data);
    status('正在准备带图片的打印内容…');
    const prepared=await prepareImages(data,{sourceTabId:sourceId});
    await renderConversation($('#document'),prepared.conversation,settings());await waitForImages($('#document'));
    $('#view-document').click();document.title=sanitizeFilename(data.title);window.print();
    status(`打印窗口已打开，可选择另存为 PDF${prepared.failures.length?`；${prepared.failures.length} 张图片未保存`:''}。`,Boolean(prepared.failures.length));
    if(prepared.failures.length)downloadBlob(new Blob([JSON.stringify(prepared.failures,null,2)],{type:'application/json'}),'图片保存失败清单.json');
  }catch(error){status(error.message,true);}
  finally{document.title=oldTitle;busy=false;$('#print').disabled=false;updatePreview();}
};
$('#save').onclick=async()=>{
  if(busy||!selected.size)return;
  busy=true;$('#save').disabled=true;$('#refresh').disabled=true;
  try {
    const data=chosen(),format=$('#format').value;
    status('正在保存图片并生成文件…');
    if(['md','docx','html','pdf','png'].includes(format))await requestImagePermissions(data);
    const result=await createDownload(format,data,{...settings(),sourceTabId:sourceId,onPdfProgress:(page,total)=>status(`生成 PDF：${page} / ${total} 页…`)});
    downloadBlob(result.blob,result.filename);
    if(result.imageFailures.length&&format!=='md')downloadBlob(new Blob([JSON.stringify(result.imageFailures,null,2)],{type:'application/json'}),'图片保存失败清单.json');
    status(`已下载 ${result.filename}${result.imageCount?`，包含 ${result.imageCount} 张本地图片`:''}${result.imageFailures.length?`；${result.imageFailures.length} 张图片未保存，详见失败清单`:''}。`,Boolean(result.imageFailures.length));
  }catch(error){status(error.message,true);}
  finally{busy=false;$('#save').disabled=!selected.size;$('#refresh').disabled=false;}
};

async function openBatch() {
  if(busy||batchRunning)return;
  if(!$('#batch-dialog').open)$('#batch-dialog').showModal();$('#session-list').replaceChildren();$('#batch-export').disabled=true;$('#batch-status').textContent='正在读取历史会话列表…';lastFailures=[];$('#batch-retry').hidden=true;
  try {
    await ensureContent(sourceId);const response=await chrome.tabs.sendMessage(sourceId,{type:'AI_EXPORT_SESSIONS'});
    if(!response?.ok)throw new Error(response?.error||'历史列表读取失败。');
    sessions=response.data||[];
    const currentUrl=conversation?.messages.length?conversation.url:null;
    if(currentUrl&&!sessions.some(s=>s.url===currentUrl))sessions.unshift({title:conversation.title,url:currentUrl});
    sessions.forEach((session,index)=>{const row=document.createElement('label');row.className='session-row';const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.value=String(index);checkbox.checked=true;const title=document.createElement('span');title.textContent=session.title;title.title=session.url;row.append(checkbox,title);$('#session-list').append(row);});
    $('#batch-status').textContent=(sessions.length ? `检测到 ${sessions.length} 个会话入口。请核对列表；这不代表账号的全部历史。` : '没有读到会话入口。请先在 AI 网页展开历史栏并加载会话列表。')+(response.warnings?.length?' '+response.warnings.join(' '):'');
    if(!conversation?.messages.length)status(sessions.length?`当前未打开对话，已识别 ${sessions.length} 个历史会话。请选择并导出。`:'当前未打开对话，也未读到历史列表。请在 AI 网页展开历史栏，再点击“批量会话”。');
    $('#batch-export').disabled=!sessions.length;
  }catch(error){$('#batch-status').textContent=error.message;}
}
$('#batch-open').onclick=()=>openBatch();
$('#batch-close').onclick=()=>{if(!batchRunning){pendingBatch=null;$('#batch-images').hidden=true;$('#batch-dialog').close();}};
$('#batch-dialog').addEventListener('cancel',event=>{if(batchRunning)event.preventDefault();});
$('#batch-select-all').onclick=()=>{const boxes=Array.from($('#session-list').querySelectorAll('input'));const all=boxes.every(b=>b.checked);boxes.forEach(b=>b.checked=!all);};
$('#batch-cancel').onclick=()=>{batchAbort=true;$('#batch-status').textContent='将在当前会话读取完成后停止，并打包已读取的内容。';};
$('#batch-retry').onclick=()=>{if(batchRunning)return;const failedUrls=new Set(lastFailures.map(f=>f.url));$('#session-list').querySelectorAll('input').forEach(input=>input.checked=failedUrls.has(sessions[Number(input.value)].url));$('#batch-export').click();};
async function waitForTab(tabId) {
  for(let attempt=0;attempt<60;attempt++) {const tab=await chrome.tabs.get(tabId);if(tab.status==='complete'){await sleep(1000);return;}await sleep(500);}
  throw new Error('页面加载超时，请确认 AI 网站仍处于登录状态。');
}
async function batchRead(tabId,options) {
  let lastError;
  for(let attempt=0;attempt<5;attempt++) {try{return await readTab(tabId,options);}catch(error){lastError=error;await sleep(1000);}}
  throw lastError;
}
async function saveBatchFiles(collected,failures,options,aborted=false) {
  const {blob,failures:exportFailures,imageFailures}=await zipConversations(collected,$('#batch-format').value,options,(done,total)=>{$('#batch-status').textContent=`生成文件 ${done} / ${total}…`;},failures);
  downloadBlob(blob,`${sanitizeFilename(conversation?.platform||'AI')}-对话存档-${new Date().toISOString().slice(0,10)}.zip`);
  const allFailures=[...failures,...exportFailures];lastFailures=allFailures;
  if(allFailures.length)downloadBlob(new Blob([JSON.stringify(allFailures,null,2)],{type:'application/json'}),'会话读取失败清单.json');
  $('#batch-status').textContent=`已打包 ${collected.length-exportFailures.length} 个会话${allFailures.length?`，${allFailures.length} 个失败，详见下载的失败清单`:''}${imageFailures.length?`；${imageFailures.length} 张图片未保存，详见 ZIP 中的图片失败清单`:''}${aborted?'；已按要求停止':''}。`;
}
$('#batch-images').onclick=async()=>{
  if(!pendingBatch||batchRunning)return;
  const pending=pendingBatch;batchRunning=true;$('#batch-images').disabled=true;$('#batch-close').disabled=true;
  try {
    await requestImagePermissions(pending.permissionData);
    await saveBatchFiles(pending.collected,pending.failures,pending.options,pending.aborted);pendingBatch=null;$('#batch-images').hidden=true;
  }catch(error){$('#batch-status').textContent=`生成文件失败：${error.message}`;}
  finally{batchRunning=false;$('#batch-images').disabled=false;$('#batch-close').disabled=false;$('#batch-export').disabled=Boolean(pendingBatch);$('#batch-retry').hidden=!lastFailures.length;}
};
$('#batch-export').onclick=async()=>{
  if(batchRunning)return;
  const chosenSessions=Array.from($('#session-list').querySelectorAll('input:checked')).map(input=>sessions[Number(input.value)]);
  if(!chosenSessions.length){$('#batch-status').textContent='请至少选择一个会话。';return;}
  batchRunning=true;batchAbort=false;$('#batch-export').disabled=true;$('#batch-close').disabled=true;$('#batch-open').disabled=true;$('#refresh').disabled=true;$('#batch-cancel').hidden=false;$('#batch-retry').hidden=true;
  const collected=[],failures=[];let tempTab;
  const options={...settings(),sourceTabId:sourceId,loadHistory:$('#batch-history').checked};
  try {
    for(const [index,session] of chosenSessions.entries()) {
      if(batchAbort)break;
      $('#batch-status').textContent=`读取 ${index+1} / ${chosenSessions.length}：${session.title}（成功 ${collected.length}，失败 ${failures.length}）`;
      try {
        const source=await chrome.tabs.get(sourceId);
        if(new URL(session.url).origin!==new URL(source.url).origin || !getPlatform(session.url))throw new Error('会话入口与来源网站不一致。');
        let data;
        if((session.platformId==='yuanbao'&&session.id&&session.agentId)||(session.platformId==='deepseek'&&session.id)) {
          await ensureContent(sourceId);
          const response=await chrome.tabs.sendMessage(sourceId,{type:'AI_EXPORT_SESSION',session,options});
          if(!response?.ok)throw new Error(response?.error||'会话历史接口读取失败。');
          data=response.data;
        }else {
          tempTab=await chrome.tabs.create({url:session.url,active:false});await waitForTab(tempTab.id);
          data=await batchRead(tempTab.id,options);
        }
        if(new URL(data.url).href!==new URL(session.url).href)throw new Error('会话入口发生跳转，请手动打开并核对后单独导出。');
        data.title=session.title;collected.push(data);
      }catch(error){failures.push({title:session.title,url:session.url,error:error.message});}
      finally{if(tempTab){await chrome.tabs.remove(tempTab.id).catch(()=>{});tempTab=null;}}
    }
    if(!collected.length){if(failures.length)downloadBlob(new Blob([JSON.stringify(failures,null,2)],{type:'application/json'}),'会话读取失败清单.json');throw new Error(failures[0]?.error||'未读取到会话。');}
    $('#batch-status').textContent=`正在打包 ${collected.length} 个会话…`;
    const permissionData={...collected[0],messages:collected.flatMap(data=>data.messages)};
    const origins=remoteImageOrigins(permissionData);
    if(['md','docx','html','pdf'].includes($('#batch-format').value)&&origins.length&&!await chrome.permissions.contains({origins})) {
      pendingBatch={collected,failures,options,permissionData,aborted:batchAbort};$('#batch-images').hidden=false;
      $('#batch-status').textContent='会话已读取。点击“授权图片并保存 ZIP”，允许访问本次图片所在网站后继续；拒绝授权的图片会列入失败清单。';return;
    }
    await saveBatchFiles(collected,failures,options,batchAbort);
  }catch(error){$('#batch-status').textContent=`批量导出失败：${error.message}`;}
  finally{if(!collected.length)lastFailures=failures;if(tempTab)await chrome.tabs.remove(tempTab.id).catch(()=>{});batchRunning=false;$('#batch-export').disabled=Boolean(pendingBatch);$('#batch-close').disabled=false;$('#batch-open').disabled=false;$('#refresh').disabled=false;$('#batch-cancel').hidden=true;$('#batch-retry').hidden=!lastFailures.length;$('#batch-retry').textContent=`重试失败的 ${lastFailures.length} 个会话`;}
};
try{const saved=await chrome.storage.local.get(['options','format']);if(saved.options)for(const key of ['metadata','roles','loadHistory','includeThinking']){const id=key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase());if(typeof saved.options[key]==='boolean')$(`#${id}`).checked=saved.options[key];}if(formats.some(f=>f.id===saved.format)){$('#format').value=saved.format;$('#format').onchange();}}catch{}
await refresh();
