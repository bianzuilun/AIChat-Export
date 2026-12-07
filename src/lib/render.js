import {uiText, currentLanguage} from './i18n.js';
import {Marked} from 'marked';
import katex from 'katex';
import {escapeHtml,safeUrl,labels} from './markdown.js';
import {imageUrl} from './images.js';

const math=(text,display)=>{try{return katex.renderToString(text,{displayMode:display,throwOnError:false,trust:false,strict:'ignore'});}catch{return escapeHtml(text);}};
const marked=new Marked({gfm:true,breaks:false,extensions:[
  {name:'blockMath',level:'block',start:src=>src.indexOf('$$'),tokenizer(src){const match=/^\$\$\s*\n?([\s\S]+?)\n?\$\$(?:\n|$)/.exec(src);if(match)return {type:'blockMath',raw:match[0],text:match[1].trim()};},renderer:token=>math(token.text,true)},
  {name:'inlineMath',level:'inline',start:src=>src.indexOf('$'),tokenizer(src){const match=/^\$(?!\$)([^\n$]+?)\$(?!\$)/.exec(src);if(match)return {type:'inlineMath',raw:match[0],text:match[1]};},renderer:token=>math(token.text,false)}
],renderer:{code({text,lang}){const language=(lang||'').split(/\s/)[0];return language==='mermaid' ? `<pre class="diagram">${escapeHtml(text)}</pre>` : `<pre><code class="language-${escapeHtml(language)}">${escapeHtml(text)}</code></pre>`;}}});

const allowed=new Set('p br hr div span h1 h2 h3 h4 h5 h6 strong em b i s del u a ul ol li blockquote pre code table thead tbody tfoot tr td th caption details summary sup sub kbd img math semantics annotation mrow mi mn mo ms mtext mspace mfrac msqrt mroot msub msup msubsup mover munder munderover mtable mtr mtd'.split(' '));
export function sanitizeHtml(html,documentObject=document) {
  const template=documentObject.createElement('template');
  template.innerHTML=html;
  for(const node of Array.from(template.content.querySelectorAll('*'))) {
    if(!allowed.has(node.localName)) {node.remove();continue;}
    for(const attr of Array.from(node.attributes)) {
      if(!['class','colspan','rowspan','start','align','display','encoding','aria-hidden','aria-label','style'].includes(attr.name) && !(node.localName==='a'&&attr.name==='href') && !(node.localName==='img'&&['src','alt'].includes(attr.name)))node.removeAttribute(attr.name);
    }
    // Only KaTeX's generated numeric layout declarations may carry inline style.
    if(node.hasAttribute('style')) {
      const style=node.getAttribute('style');
      if(!node.closest('.katex') || /url|expression|@import|javascript|position\s*:\s*fixed/i.test(style))node.removeAttribute('style');
    }
    if(node.localName==='a') {
      const url=safeUrl(node.getAttribute('href'));
      if(url){node.href=url;node.target='_blank';node.rel='noopener noreferrer';}else node.removeAttribute('href');
    }
    if(node.localName==='img') {
      const url=imageUrl(node.getAttribute('src'));
      if(/^data:image\//.test(url)){node.src=url;node.decoding='sync';}
      else {
        const replacement=documentObject.createElement('a');replacement.textContent=uiText('imageOnExport', node.getAttribute('alt')||uiText('viewOriginal'));
        replacement.dataset.imageAlt=node.getAttribute('alt')||uiText('image');
        if(/^https?:/.test(url)){replacement.href=url;replacement.target='_blank';replacement.rel='noopener noreferrer';replacement.dataset.imageUrl=url;}
        node.replaceWith(replacement);
      }
    }
  }
  return template.innerHTML;
}
export function renderMarkdown(markdown) {return sanitizeHtml(marked.parse(markdown));}
let mermaidPromise;
export async function renderDiagrams(container) {
  const nodes=Array.from(container.querySelectorAll('.diagram'));
  if(!nodes.length)return;
  mermaidPromise ||= import('mermaid').then(({default:mermaid})=>{mermaid.initialize({startOnLoad:false,securityLevel:'strict',theme:'neutral',fontFamily:'Microsoft YaHei, sans-serif',suppressErrorRendering:true,maxTextSize:100000});return mermaid;});
  const mermaid=await mermaidPromise;
  for(const [index,node] of nodes.entries()) {
    try {
      const {svg}=await mermaid.render(`ai-diagram-${Date.now()}-${index}`,node.textContent);
      const holder=document.createElement('div');holder.className='diagram-rendered';holder.innerHTML=svg;node.replaceWith(holder);
    } catch {node.classList.add('diagram-error');node.dataset.diagramLabel=uiText('diagramSource');node.setAttribute('title',uiText('diagramFailed'));}
  }
}
export async function renderConversation(container,conversation,options={}) {
  container.replaceChildren();
  const title=document.createElement('h1');title.textContent=conversation.title;container.append(title);
  if(options.metadata!==false) {
    const meta=document.createElement('p');meta.className='document-meta';meta.textContent=uiText('previewMetadata', conversation.platform, conversation.messages.length, new Date(conversation.exportedAt).toLocaleString(currentLanguage()));container.append(meta);
  }
  for(const [index,message] of conversation.messages.entries()) {
    const section=document.createElement('section');section.className='document-message';
    if(options.roles!==false){const heading=document.createElement('h2');heading.className='role-heading';heading.textContent=`${index+1}. ${labels[message.role]||labels.unknown}`;section.append(heading);}
    const body=document.createElement('div');body.className='message-body';body.innerHTML=renderMarkdown(message.markdown);section.append(body);container.append(section);
  }
  await renderDiagrams(container);
}
export const documentCss = `
body{font:16px/1.8 "Microsoft YaHei","Segoe UI",sans-serif;color:#19243d;margin:0;background:#fff}
.document{max-width:850px;padding:48px 56px;margin:auto;overflow-wrap:anywhere}
h1{font-size:30px;line-height:1.4;margin:0 0 16px}h2{font-size:23px}h3{font-size:19px}h4{font-size:17px}
.document-meta{color:#53617a;font-size:13px;border-bottom:1px solid #dce2ed;padding-bottom:18px}
.role-heading{font-size:14px;color:#154bd8;border-bottom:1px solid #e2e8f2;padding-bottom:7px;margin:30px 0 18px}
p{margin:12px 0}a{color:#154bd8}pre{white-space:pre-wrap;background:#f1f4f9;padding:16px;border-radius:6px;overflow:auto;font:13px/1.65 Consolas,monospace;break-inside:avoid}code{font-family:Consolas,monospace;background:#f1f4f9;padding:2px 4px}pre code{padding:0;background:none}blockquote{border-left:3px solid #a9bfed;margin:16px 0;padding:3px 18px;color:#53617a}table{width:100%;border-collapse:collapse;margin:18px 0;font-size:14px}td,th{border:1px solid #d7deeb;padding:8px 12px;text-align:left}th{background:#f1f4f9}img,svg{max-width:100%;height:auto}.diagram-rendered{padding:16px;text-align:center}.katex-display{overflow-x:auto;overflow-y:hidden;padding:10px 0}.diagram-error:before{content:attr(data-diagram-label);display:block;color:#8b4c14;margin-bottom:10px}@page{size:A4;margin:16mm}@media print{.document{max-width:none;padding:0}a{color:inherit}h1,h2,h3{break-after:avoid}tr{break-inside:avoid}thead{display:table-header-group}pre{break-inside:auto}}
`;
