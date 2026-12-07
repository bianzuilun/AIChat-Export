import {uiText, currentLanguage, onLanguageChange, initLanguage} from './lib/i18n.js';
import {getPlatform} from './lib/platforms.js';
import {createConverter,cleanElement,mergeHistory} from './lib/markdown.js';
import {createYuanbaoReader} from './lib/yuanbao.js';
import {createDeepseekReader,deepseekSession,deepseekImageKey} from './lib/deepseek.js';
import {blobDataUrl,boundedImageResponse,imageUrl,imageReferences,MAX_IMAGE_BYTES} from './lib/images.js';
import {messageRole} from './lib/roles.js';
import {chatgptMessageNodes,chatgptMessageRole,chatgptMessageId} from './lib/chatgpt-dom.js';
import {createChatgptReader} from './lib/chatgpt-api.js';

if (!globalThis.__aiExportLocal) {
  globalThis.__aiExportLocal = true;
  const ready = initLanguage({live: true});
  const converter = createConverter();
  let scanning = false;
  const query = (root,selector) => { try{return Array.from(root.querySelectorAll(selector));}catch{return [];} };
  const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));
  const fallbackGroups = ['[data-message-author-role]','[data-message-id]','[data-role="user"], [data-role="assistant"]','[class*="user-message"], [class*="assistant-message"]','[class*="question-content"], [class*="answer-content"]','.markdown, .markdown-body, [class*="markdown-content"]'];
  const ignore = 'aside, nav, header, footer, [data-ai-export-ui], [contenteditable="true"]';
  function visible(node) {return !node.closest(ignore) && node.getClientRects().length>0 && getComputedStyle(node).visibility!=='hidden';}
  function candidates(platform) {
    if(platform.id==='chatgpt')return chatgptMessageNodes(document,visible);
    for(const selector of [...platform.groups,...fallbackGroups]) {
      const list = query(document,selector).filter(visible);
      const leaves = list.filter(node=>!list.some(other=>other!==node && node.contains(other)));
      if(leaves.length) return {nodes:leaves, fallback:!platform.groups.includes(selector)};
    }
    return {nodes:[],fallback:false};
  }
  async function scan(options={}) {
    const platform = getPlatform(location.href);
    if(!platform) throw new Error(uiText('unsupportedPage'));
    const {nodes,fallback} = candidates(platform);
    const messages=[];
    for(const node of nodes) {
      // Small sites can wrap both sides of one exchange in a single round element.
      const question = platform.id==='xiaohongshu' ? node.querySelector('[class*="question"], [class*="user-content"]') : null;
      const response = platform.id==='xiaohongshu' ? node.querySelector('[class*="answer-content"], [class*="markdown"]') : null;
      const fragments = question&&response&&question!==response ? [{node:question,role:'user'},{node:response,role:'assistant'}] : [{node,role:platform.id==='chatgpt'?chatgptMessageRole(node,platform,nodes):messageRole(node,platform,nodes)}];
      for(const fragment of fragments) {
        let body=fragment.node;
        // ChatGPT turns may contain several Markdown blocks and sibling photo attachments.
        for(const selector of platform.id==='chatgpt'?[]:platform.body) {
          const found=query(fragment.node,selector).filter(n=>!n.closest('[data-thinking]'));
          if(found.length===1){body=found[0];break;}
          if(found.length>1){body=fragment.node;break;}
        }
        const clone=cleanElement(body,{...options,baseUrl:location.href});
        // Blob URLs belong to this document and must be captured before temporary tabs close.
        for(const image of clone.querySelectorAll('img[src^="blob:"]')) {
          try {image.src=await blobDataUrl(await boundedImageResponse(await fetch(image.src,{signal:AbortSignal.timeout(10000)})));}catch{}
        }
        const markdown=converter.turndown(clone.innerHTML).trim();
        if(!markdown)continue;
        const stableId=node.getAttribute('data-message-id')||node.getAttribute('data-msgid')||node.getAttribute('data-id')||node.getAttribute('data-section-id')||(platform.id==='chatgpt'&&chatgptMessageId(node))||node.id||'';
        messages.push({role:fragment.role,markdown,sourceKey:stableId ? `${stableId}:${fragment.role}` : `${fragment.role}\u0000${markdown}`,stableId:Boolean(stableId)});
      }
    }
    const activeLink=document.querySelector('aside [aria-current="page"], nav [aria-current="page"], [data-conversation-id].active');
    const title=(activeLink?.textContent || document.title || uiText('platformConversation', platform.name)).trim().replace(/\s*[-|·]\s*(ChatGPT|Claude|Gemini|DeepSeek|豆包|Kimi|千问).*$/i,'').slice(0,180);
    const warnings=[];
    if(fallback)warnings.push(uiText('genericReader'));
    if(messages.some(m=>m.role==='unknown'))warnings.push(uiText('unknownRoles'));
    if(platform.id==='chatgpt'&&document.querySelector('[data-dil-render-failed]'))warnings.push(uiText('partialChatgpt'));
    if(nodes.some(n=>n.querySelector('svg[id^="mermaid"], .mermaid svg') && !n.querySelector('[data-mermaid], code.language-mermaid')))warnings.push(uiText('missingMermaid'));
    return {platform:platform.name,platformId:platform.id,title:title||uiText('platformConversation', platform.name),url:location.href,exportedAt:new Date().toISOString(),messages,warnings,method:'dom'};
  }
  function scrollRoot(node) {
    for(let parent=node?.parentElement;parent;parent=parent.parentElement) {
      if(parent.scrollHeight>parent.clientHeight+30 && /(auto|scroll)/.test(getComputedStyle(parent).overflowY))return parent;
    }
    return document.scrollingElement;
  }
  async function withPageImages(data,options={}) {
    if(!data?.messages?.length||new URL(data.url).pathname!==location.pathname)return data;
    const page=await scan(options);
    const sameOrder=page.messages.length===data.messages.length&&page.messages.every((message,index)=>message.role===data.messages[index].role);
    return {...data,messages:data.messages.map((message,index)=>{
      const visible=page.messages.find(row=>row.stableId&&message.stableId&&row.sourceKey===message.sourceKey)||(sameOrder?page.messages[index]:null);
      if(!visible)return message;
      const apiImages=imageReferences(message.markdown,data.url),pageImages=imageReferences(visible.markdown,data.url);
      const key=address=>data.platformId==='deepseek'?deepseekImageKey(address):address;
      const existing=new Set(apiImages.filter(ref=>ref.url).map(ref=>key(ref.url)));
      const extra=pageImages.filter(ref=>ref.url&&!existing.has(key(ref.url)));
      return extra.length?{...message,markdown:message.markdown+'\n\n'+extra.map(ref=>`![${ref.alt.replace(/[\\\[\]]/g,c=>'\\'+c)}](<${ref.url}>)`).join('\n\n')}:message;
    })};
  }
  async function collect(options={}) {
    if(scanning)throw new Error(uiText('scanBusy'));
    scanning=true;
    let root,oldScroll;
    try {
      if(getPlatform(location.href)?.id==='yuanbao') {
        try {const api=await createYuanbaoReader({url:location.href,documentObject:document}).read();if(api)return withPageImages(api,options);}catch{/* DOM remains available if the website changes its endpoint. */}
      }
      if(getPlatform(location.href)?.id==='deepseek') {
        try {const reader=createDeepseekReader({url:location.href,storage:localStorage});if(reader.available){const api=await reader.read(null,options);if(api)return withPageImages(api,options);}}catch{/* DOM fallback for interactive pages. */}
      }
      let result=await scan(options);
      if(getPlatform(location.href)?.id==='chatgpt'&&(!result.messages.length||!result.messages.some(m=>m.role==='assistant')||document.querySelector('[data-dil-render-failed]')||options.loadHistory)) {
        try {
          const reader=createChatgptReader({url:location.href});
          if(reader.available) {
            const api=await reader.read();
            if(api) {
              if(document.querySelector('[data-dil-render-failed]'))api.warnings.push(uiText('usedConversationData'));
              return withPageImages(api,options);
            }
          }
        }catch{result.warnings.push(uiText('partialData'));}
      }
      if(!result.messages.length) {
        if(options.allowEmpty)return result;
        throw new Error(uiText('emptyConversation'));
      }
      if(!options.loadHistory)return {...result,warnings:[...result.warnings,uiText('loadedOnly')]};
      root=scrollRoot(candidates(getPlatform(location.href)).nodes[0]);
      oldScroll=root.scrollTop;
      root.scrollTop=root.scrollHeight;
      await sleep(450);
      result=await scan(options);
      let all=result.messages,stable=0,finished=false;
      for(let round=0;round<180;round++) {
        const before=root.scrollTop;
        root.scrollTop=Math.max(0,before-Math.max(200,root.clientHeight*.7));
        await sleep(300);
        const snapshot=await scan(options);
        const merged=mergeHistory(snapshot.messages,all);
        const unchanged=merged.length===all.length;
        all=merged;
        if(root.scrollTop<=2&&unchanged)stable++;else stable=0;
        if(stable>=4){finished=true;break;}
      }
      return {...result,messages:all,warnings:[...result.warnings,finished ? uiText('reachedTop') : uiText('scrollTimeout')]};
    } finally {if(root&&oldScroll!==undefined)root.scrollTop=oldScroll;scanning=false;}
  }
  async function discoverSessions() {
    if(getPlatform(location.href)?.id==='yuanbao')return createYuanbaoReader({url:location.href,documentObject:document}).list();
    if(getPlatform(location.href)?.id==='deepseek') {
      const result=await createDeepseekReader({url:location.href,storage:localStorage}).list(),found=new Map(result.sessions.map(s=>[s.url,s]));
      for(const session of listSessions())if(!found.has(session.url))found.set(session.url,session);
      return {...result,sessions:[...found.values()]};
    }
    return {sessions:listSessions(),warnings:[]};
  }
  function listSessions() {
    const platform=getPlatform(location.href);
    if(!platform)return [];
    const sidebar=query(document,'aside, nav, [data-testid="flow_chat_sidebar"], #flow_chat_sidebar, [class*="sidebar"], [class*="side-bar"], [class*="history-list"], [class*="conversation-list"]');
    const roots=sidebar.length ? sidebar : [document];
    const found=new Map();
    for(const root of roots)for(const anchor of query(root,'a[href]')) {
      try {
        const url=new URL(anchor.getAttribute('href'),location.href);
        if(url.origin!==location.origin || !platform.links.some(prefix=>url.pathname.includes(prefix)))continue;
        if(/\/(chat|app|c|prompts)\/?$/.test(url.pathname)&&!url.search)continue;
        url.hash='';
        const title=(anchor.textContent||anchor.getAttribute('aria-label')||'').trim().replace(/\s+/g,' ');
        if(!title)continue;
        const session=platform.id==='deepseek'?deepseekSession(url.href,title.slice(0,120)):null;
        found.set(session?.url||url.href,session||{url:url.href,title:title.slice(0,120),platform:platform.name});
      }catch{}
    }
    return [...found.values()];
  }
  chrome.runtime.onMessage.addListener((message,_sender,respond)=>{
    if(message?.type==='AI_EXPORT_IMAGE') {
      (async()=>{
        const target=imageUrl(message.url,location.href);
        const displayed=Array.from(document.querySelectorAll('img')).find(image=>[image.currentSrc,image.src,image.getAttribute('data-original'),image.getAttribute('data-fullsize'),image.getAttribute('data-src')].some(value=>value&&imageUrl(value,location.href)===target));
        if(!target||!displayed)throw new Error(uiText('imageNotShown'));
        // Fetch first to preserve original bytes; canvas is a fallback for cached readable images.
        try {return await blobDataUrl(await boundedImageResponse(await fetch(target,{credentials:'include',signal:AbortSignal.timeout(10000)})));}
        catch(error) {
          if(target!==imageUrl(displayed.currentSrc||displayed.src,location.href))throw error;
          if(!displayed.complete||!displayed.naturalWidth||displayed.naturalWidth*displayed.naturalHeight>60_000_000)throw error;
          const canvas=document.createElement('canvas');canvas.width=displayed.naturalWidth;canvas.height=displayed.naturalHeight;canvas.getContext('2d').drawImage(displayed,0,0);
          const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
          if(!blob||blob.size>MAX_IMAGE_BYTES)throw error;
          return blobDataUrl(blob);
        }
      })().then(dataUrl=>respond({ok:true,dataUrl})).catch(error=>respond({ok:false,error:error.message}));return true;
    }
    if(message?.type==='AI_EXPORT_SCAN') {collect(message.options).then(data=>respond({ok:true,data})).catch(error=>respond({ok:false,error:error.message}));return true;}
    if(message?.type==='AI_EXPORT_SESSIONS'){discoverSessions().then(result=>respond({ok:true,data:result.sessions,warnings:result.warnings})).catch(error=>respond({ok:false,error:error.message}));return true;}
    if(message?.type==='AI_EXPORT_SESSION'&&getPlatform(location.href)?.id==='yuanbao') {
      createYuanbaoReader({url:location.href,documentObject:document}).read(message.session).then(data=>withPageImages(data,message.options)).then(data=>respond(data?{ok:true,data}:{ok:false,error:uiText('yuanbaoEmpty')})).catch(error=>respond({ok:false,error:error.message}));return true;
    }
    if(message?.type==='AI_EXPORT_SESSION'&&getPlatform(location.href)?.id==='deepseek') {
      createDeepseekReader({url:location.href,storage:localStorage}).read(message.session,message.options).then(data=>withPageImages(data,message.options)).then(data=>respond(data?{ok:true,data}:{ok:false,error:uiText('invalidDeepseekId')})).catch(error=>respond({ok:false,error:error.message}));return true;
    }
    if(message?.type==='AI_EXPORT_PING'){ready.then(()=>respond({ok:true}));return true;}
  });
  if(getPlatform(location.href)) {
    const host=document.createElement('div');
    host.setAttribute('data-ai-export-ui','');
    host.style.cssText='position:fixed;bottom:24px;right:24px;z-index:2147483000;';
    const shadow=host.attachShadow({mode:'open'});
    shadow.innerHTML='<style>button{font:600 13px "Microsoft YaHei",sans-serif;color:#154bd8;background:white;border:1px solid #b9cbf3;border-radius:10px;padding:10px 15px;cursor:pointer;box-shadow:0 3px 12px #154bd81a}button:hover{background:#edf3ff}button:focus-visible{outline:3px solid #799ff7}</style><button type="button"></button>';
    const button=shadow.querySelector('button');
    const updateButton=()=>{
      button.lang=currentLanguage();
      button.title=uiText('openArchive');
      button.textContent=uiText('exportConversation');
    };
    ready.then(()=>{updateButton();document.documentElement.append(host);});
    onLanguageChange(updateButton);
    button.addEventListener('click',()=>chrome.runtime.sendMessage({type:'OPEN_EXPORTER'}).catch(()=>{shadow.querySelector('button').textContent=uiText('refreshPage');}));
  }
}
