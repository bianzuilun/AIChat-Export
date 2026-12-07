import {uiText} from './i18n.js';
import TurndownService from 'turndown';
import {gfm} from 'turndown-plugin-gfm';
import {imageUrl} from './images.js';

export const labels = {get user(){return uiText('user');},assistant:'AI',get system(){return uiText('system');},get unknown(){return uiText('message');}};
export function safeUrl(value, base) {
  if(typeof value!=='string'||!value.trim()||/^(?:undefined|null|\[object Object\])$/i.test(value.trim()))return '';
  try {
    const url = new URL(value,base);
    return ['https:','http:','mailto:','tel:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}
export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function createConverter() {
  const service = new TurndownService({headingStyle:'atx',codeBlockStyle:'fenced',bulletListMarker:'-',emDelimiter:'*'});
  service.use(gfm);
  service.addRule('conversationImage',{filter:'img',replacement:(_content,node)=>{
    const url=imageUrl(node.getAttribute('src'));
    const alt=(node.getAttribute('alt')||uiText('image')).replace(/[\\\[\]]/g,c=>'\\'+c);
    return url?`![${alt}](<${url}>)`:uiText('imageNoAddress', alt);
  }});
  service.addRule('imageAttachment',{filter:node=>node.nodeName==='A'&&!node.querySelector('img')&&/\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(node.textContent.trim()),replacement:(content,node)=>{
    const url=imageUrl(node.getAttribute('href'));
    return url?`![${content.replace(/[\\\[\]]/g,c=>'\\'+c)}](<${url}>)`:content;
  }});
  service.addRule('fencedSource', {
    filter:'pre',
    replacement:(_content,node) => {
      const code = node.querySelector('code') || node;
      const text = code.textContent.replace(/\n$/,'');
      const language = (code.className.match(/(?:language|lang)-([\w+-]+)/) || [,''])[1] || node.getAttribute('data-language') || '';
      const fence = '`'.repeat(Math.max(3,...(text.match(/`+/g)||[]).map(s=>s.length+1)));
      return `\n\n${fence}${language}\n${text}\n${fence}\n\n`;
    }
  });
  service.addRule('mathSource',{
    filter:node => node.nodeType===1 && (node.matches('.katex, math, [data-math], [data-latex]') || node.tagName==='SCRIPT' && /math\/tex/.test(node.type)),
    replacement:(_content,node) => {
      const latex = node.getAttribute('data-latex') || node.getAttribute('data-math') || node.querySelector('annotation[encoding="application/x-tex"]')?.textContent || (node.tagName==='SCRIPT' ? node.textContent : '');
      if (!latex) return node.textContent;
      const block = node.closest('.katex-display, .math-display') || /mode=display/.test(node.type||'') || node.getAttribute('display')==='block';
      return block ? `\n\n$$\n${latex.trim()}\n$$\n\n` : `$${latex.trim()}$`;
    }
  });
  service.addRule('mermaidSource',{
    filter:node => node.nodeType===1 && !node.matches('pre, code') && (node.hasAttribute('data-mermaid') || node.matches('.mermaid')),
    replacement:(_content,node) => {
      const source = node.getAttribute('data-mermaid') || node.getAttribute('data-source') || (node.querySelector('svg') ? '' : node.textContent);
      return source ? `\n\n\`\`\`mermaid\n${source.trim()}\n\`\`\`\n\n` : uiText('diagramNoSource');
    }
  });
  service.addRule('structuredTable',{
    filter:'table',
    replacement:(_content,node) => {
      if (node.querySelector('table, [rowspan]:not([rowspan="1"]), [colspan]:not([colspan="1"])')) return `\n\n${node.outerHTML}\n\n`;
      const rows = Array.from(node.rows).map(row=>Array.from(row.cells).map(cell=>service.turndown(cell.innerHTML).trim().replace(/\|/g,'\\|').replace(/\n+/g,'<br>')));
      if (!rows.length) return '';
      const cols = Math.max(...rows.map(r=>r.length));
      const line = row => '| ' + Array.from({length:cols},(_,i)=>row[i]||'').join(' | ') + ' |';
      return '\n\n' + [line(rows[0]),line(Array(cols).fill('---')),...rows.slice(1).map(line)].join('\n') + '\n\n';
    }
  });
  return service;
}

const unwanted = 'button, [role="button"], script:not([type^="math/tex"]), style, iframe, object, embed, form, textarea, input, select, nav, .sr-only, [aria-hidden="true"]:not(.katex-html), [data-ai-export-ui], [class*="aidcy-"], [class*="toolbar"], [class*="actions"], .segment-assistant-actions, .buttons-container-v2, .message-extra';
export function cleanElement(element, {includeThinking=false, baseUrl='https://example.com'}={}) {
  const clone = element.cloneNode(true);
  const originals=Array.from(element.querySelectorAll('img'));
  clone.querySelectorAll('img').forEach((image,index)=>{
    const source=originals[index],url=source?.getAttribute('data-original')||source?.getAttribute('data-fullsize')||source?.getAttribute('data-src')||source?.currentSrc||source?.getAttribute('src');
    if(url)image.setAttribute('src',url);
  });
  clone.querySelectorAll(unwanted).forEach(node=>{
    if(node.matches('button,[role="button"]')&&node.querySelector('img'))node.replaceWith(...node.childNodes);
    else node.remove();
  });
  clone.querySelectorAll('[data-dil-render-failed]').forEach(node=>node.remove());
  if (!includeThinking) clone.querySelectorAll('thoughts-container, .thoughts-container, .segment-thinking, [class*="reason-content"], [data-thinking], [class*="thinking-content"]').forEach(n=>n.remove());
  for (const node of [clone,...clone.querySelectorAll('*')]) {
    for (const attribute of Array.from(node.attributes||[])) {
      if (/^on/i.test(attribute.name) || ['style','srcdoc'].includes(attribute.name)) node.removeAttribute(attribute.name);
    }
    for (const attribute of ['href','src']) if(node.hasAttribute?.(attribute)) {
      const url = node.localName==='img'&&attribute==='src'?imageUrl(node.getAttribute(attribute),baseUrl):safeUrl(node.getAttribute(attribute),baseUrl);
      if (url) node.setAttribute(attribute,url); else node.removeAttribute(attribute);
    }
  }
  return clone;
}

export function buildMarkdown(conversation, options={}) {
  const parts = [];
  if(options.metadata!==false) parts.push([
    '---',`title: ${JSON.stringify(conversation.title)}`,`platform: ${JSON.stringify(conversation.platform)}`,
    `source: ${JSON.stringify(conversation.url)}`,`exported_at: ${JSON.stringify(conversation.exportedAt)}`,
    `messages: ${conversation.messages.length}`,'---',''
  ].join('\n'));
  parts.push(`# ${conversation.title.replace(/[\r\n]+/g,' ')}`);
  for (const [index,message] of conversation.messages.entries()) {
    if(options.roles!==false) parts.push(`## ${index+1}. ${labels[message.role]||labels.unknown}`);
    parts.push(message.markdown.trim());
  }
  return parts.join('\n\n').trim()+'\n';
}

export function sanitizeFilename(value) {
  let result = String(value||uiText('aiTitle')).normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').replace(/[. ]+$/g,'').trim();
  if (/^(CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])(?:\.|$)/i.test(result)) result = '_' + result;
  return (result || uiText('aiTitle')).slice(0,100);
}

export function mergeHistory(older, newer) {
  if (!older.length) return newer;
  if (!newer.length) return older;
  const key = message => message.sourceKey || `${message.role}\u0000${message.markdown}`;
  for(let count=Math.min(older.length,newer.length);count>0;count--) {
    if(older.slice(-count).every((m,i)=>key(m)===key(newer[i]))) return [...older.slice(0,-count),...newer];
  }
  const stable = new Set(newer.filter(m=>m.stableId).map(m=>m.sourceKey));
  return [...older.filter(m=>!m.stableId||!stable.has(m.sourceKey)),...newer];
}
