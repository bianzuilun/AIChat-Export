import {uiText, currentLanguage} from './i18n.js';
import {buildMarkdown,labels,sanitizeFilename,escapeHtml} from './markdown.js';
import {documentCss,renderConversation} from './render.js';
import {zipSync,strToU8} from 'fflate';
import {prepareImages,pngImage} from './images.js';
import {waitForImages} from './pdf.js';

export const formats=[
  {id:'md',label:'Markdown',extension:'md'}, {id:'docx',label:'Word',extension:'docx'},
  {id:'xlsx',label:'Excel',extension:'xlsx'}, {id:'pdf',label:'PDF',extension:'pdf'},
  {id:'html',label:'HTML',extension:'html'}, {id:'json',label:'JSON',extension:'json'},
  {id:'txt',label:'TXT',extension:'txt'}, {id:'png',get label(){return uiText('longImage');},extension:'png'}
];
export function publicConversation(conversation,options={}) {
  const data={...conversation,messages:conversation.messages.map(({role,markdown})=>({role,content:markdown}))};
  if(options.metadata===false)for(const key of ['platform','platformId','url','exportedAt','method'])delete data[key];
  return data;
}
export function downloadBlob(blob,filename) {
  const url=URL.createObjectURL(blob),anchor=document.createElement('a');
  anchor.href=url;anchor.download=filename;
  (document.querySelector('dialog[open]') || document.body).append(anchor);
  anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
let fontCss;
async function standaloneKatexCss() {
  if(fontCss)return fontCss;
  const base=chrome.runtime.getURL('katex/katex.min.css');
  let css=await fetch(base).then(r=>r.text());
  // Embed only WOFF2 font sources so HTML remains portable and works offline.
  css=css.replace(/src:[^;]+;/g,declaration=>{const match=/url\(([^)]+\.woff2)\)[^,;]*/.exec(declaration);return match ? `src:${match[0]};` : declaration;});
  const urls=[...new Set([...css.matchAll(/url\(([^)]+)\)/g)].map(m=>m[1]))];
  await Promise.all(urls.map(async url=>{
    const bytes=new Uint8Array(await fetch(new URL(url,base)).then(r=>r.arrayBuffer()));
    let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    css=css.split(`url(${url})`).join(`url(data:font/woff2;base64,${btoa(binary)})`);
  }));
  const licenseResponse=await fetch(chrome.runtime.getURL('katex/fonts/OFL.txt'));
  if(!licenseResponse.ok)throw new Error(uiText('fontLicenseMissing'));
  const license=await licenseResponse.text();
  fontCss='/* KaTeX embedded font copyright and license\n'+license.replace(/\*\//g,'* /')+'\n*/\n'+css;
  return fontCss;
}
export async function htmlDocument(conversation,options={}) {
  const holder=document.createElement('div');holder.className='document';
  document.body.append(holder);holder.style.position='absolute';holder.style.left='-10000px';holder.style.width='850px';
  try {
    await renderConversation(holder,conversation,options);
    await waitForImages(holder);
    const html=holder.innerHTML;
    const mathCss=html.includes('katex') ? await standaloneKatexCss() : '';
    return `<!doctype html><html lang="${currentLanguage()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(conversation.title)}</title><style>${documentCss}${mathCss}</style></head><body><main class="document">${html}</main></body></html>`;
  }finally{holder.remove();}
}

const xml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
function columnName(index) {let result='';for(index++;index;index=Math.floor((index-1)/26))result=String.fromCharCode(65+(index-1)%26)+result;return result;}
export function makeWorkbook(sheets) {
  const files={};
  files['[Content_Types].xml']=strToU8(`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
  files['_rels/.rels']=strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  files['xl/workbook.xml']=strToU8(`<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s,i)=>`<sheet name="${xml(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`);
  files['xl/_rels/workbook.xml.rels']=strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}</Relationships>`);
  sheets.forEach((sheet,index)=>{
    const rows=sheet.rows.map((row,i)=>`<row r="${i+1}">${row.map((value,j)=>`<c r="${columnName(j)}${i+1}" t="inlineStr"><is><t xml:space="preserve">${xml(String(value??'').slice(0,32767))}</t></is></c>`).join('')}</row>`).join('');
    files[`xl/worksheets/sheet${index+1}.xml`]=strToU8(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="10" customWidth="1"/><col min="2" max="2" width="16" customWidth="1"/><col min="3" max="20" width="45" customWidth="1"/></cols><sheetData>${rows}</sheetData></worksheet>`);
  });
  return new Blob([zipSync(files)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
async function excel(conversation,options={}) {
  const {renderMarkdown}=await import('./render.js');
  const rows=[[uiText('numberColumn'),uiText('roleColumn'),uiText('markdownColumn'),...(options.metadata!==false?[uiText('sourceColumn'),uiText('platformColumn')]:[])]];
  const sheets=[{name:uiText('conversation'),rows}];
  conversation.messages.forEach((m,index)=>{
    // Excel cells have a 32767 character limit. Split content instead of silently truncating it.
    for(let offset=0;offset<m.markdown.length;) {
      let end=Math.min(offset+30000,m.markdown.length);
      if(end<m.markdown.length&&/[\uD800-\uDBFF]/.test(m.markdown[end-1]))end--;
      rows.push([`${index+1}${offset?uiText('continued'):''}`,labels[m.role]||uiText('message'),m.markdown.slice(offset,end),...(options.metadata!==false?[conversation.url,conversation.platform]:[])]);
      offset=end;
    }
    const holder=document.createElement('div');holder.innerHTML=renderMarkdown(m.markdown);
    holder.querySelectorAll('table').forEach(table=>{
      sheets.push({name:uiText('tableNumber', sheets.length),rows:Array.from(table.rows).map(row=>Array.from(row.cells).map(cell=>cell.textContent))});
    });
  });
  return makeWorkbook(sheets);
}
async function word(conversation,options={}) {
  const {Document,Packer,Paragraph,TextRun,HeadingLevel,Table,TableRow,TableCell,WidthType,ExternalHyperlink,ImageRun}=await import('docx');
  const {Lexer}=await import('marked');
  const images=new Map();
  for(const asset of options.assets||[])images.set(asset.dataUrl,await pngImage(asset));
  function inline(tokens=[],style={}) {
    return tokens.flatMap(t=>{
      if(t.type==='image') {
        const asset=images.get(t.href);
        if(!asset)return [new TextRun({text:uiText('imageNotSaved', t.text||uiText('image'))})];
        const scale=Math.min(1,600/asset.width,700/asset.height);
        return [new ImageRun({type:asset.mime==='image/jpeg'?'jpg':'png',data:asset.bytes,transformation:{width:Math.round(asset.width*scale),height:Math.round(asset.height*scale)},altText:{title:t.text||uiText('image'),description:t.text||uiText('image'),name:t.text||uiText('image')}})];
      }
      if(t.type==='strong')return inline(t.tokens,{...style,bold:true});
      if(t.type==='em')return inline(t.tokens,{...style,italics:true});
      if(t.type==='del')return inline(t.tokens,{...style,strike:true});
      if(t.type==='codespan')return [new TextRun({...style,text:t.text,font:'Consolas',shading:{fill:'EEF2F8'}})];
      if(t.type==='link' && /^https?:\/\//.test(t.href))return [new ExternalHyperlink({link:t.href,children:[new TextRun({...style,text:t.text,style:'Hyperlink'})]})];
      if(t.type==='br')return [new TextRun({...style,break:1})];
      return [new TextRun({...style,text:t.text||t.raw||''})];
    });
  }
  function blocks(tokens) {
    const result=[];
    for(const t of tokens) {
      if(t.type==='heading')result.push(new Paragraph({heading:HeadingLevel[`HEADING_${Math.min(6,t.depth)}`],children:inline(t.tokens)}));
      else if(t.type==='paragraph'||t.type==='text')result.push(new Paragraph({children:inline(t.tokens||[{type:'text',text:t.text}]),spacing:{after:180}}));
      else if(t.type==='code')for(const line of t.text.split('\n'))result.push(new Paragraph({children:[new TextRun({text:line||' ',font:'Consolas',size:20})],shading:{fill:'F1F4F9'}}));
      else if(t.type==='list')t.items.forEach((item,index)=>{result.push(new Paragraph({children:[new TextRun({text:`${t.ordered ? `${Number(t.start||1)+index}.` : '•'} `}),...inline(Lexer.lexInline(item.text))],spacing:{after:100}}));});
      else if(t.type==='blockquote')result.push(...blocks(t.tokens));
      else if(t.type==='table')result.push(new Table({width:{size:100,type:WidthType.PERCENTAGE},rows:[t.header,...t.rows].map((row,index)=>new TableRow({children:row.map(cell=>new TableCell({children:[new Paragraph({children:inline(cell.tokens)})],shading:index===0?{fill:'EEF2F8'}:undefined}))}))}));
      else if(t.type==='html') {result.push(new Paragraph({text:t.text.replace(/<[^>]+>/g,'')}));}
      else if(t.type==='hr')result.push(new Paragraph({text:'────────────────────────'}));
    }
    return result;
  }
  const children=[new Paragraph({text:conversation.title,heading:HeadingLevel.TITLE})];
  if(options.metadata!==false)children.push(new Paragraph({text:`${conversation.platform} / ${conversation.url} / ${conversation.exportedAt}`}));
  for(const [index,m] of conversation.messages.entries()) {
    if(options.roles!==false)children.push(new Paragraph({text:`${index+1}. ${labels[m.role]||uiText('message')}`,heading:HeadingLevel.HEADING_2}));
    children.push(...blocks(Lexer.lex(m.markdown)));
  }
  return Packer.toBlob(new Document({creator:uiText('appName'),title:conversation.title,styles:{default:{document:{run:{font:'Microsoft YaHei',size:22},paragraph:{spacing:{line:320}}}}},sections:[{children}]}));
}
async function image(conversation,options) {
  const {default:html2canvas}=await import('html2canvas');
  const holder=document.createElement('div');holder.className='document image-export';holder.style.cssText='position:absolute;left:-10000px;top:0;width:850px;max-width:none;background:white;padding:48px;';document.body.append(holder);
  try {
    await renderConversation(holder,conversation,options);await waitForImages(holder);
    const height=holder.scrollHeight;
    if(height>16000)throw new Error(uiText('imageTooTall'));
    const canvas=await html2canvas(holder,{scale:1.5,backgroundColor:'#ffffff',logging:false,useCORS:false,allowTaint:false});
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob)throw new Error(uiText('imageCreationFailed'));return blob;
  }finally{holder.remove();}
}
export async function exportFile(format,conversation,options={}) {
  if(!conversation.messages.length)throw new Error(uiText('selectAtLeastOne'));
  const markdown=buildMarkdown(conversation,options);
  if(format==='md')return new Blob([markdown],{type:'text/markdown;charset=utf-8'});
  if(format==='json')return new Blob([JSON.stringify(publicConversation(conversation,options),null,2)],{type:'application/json;charset=utf-8'});
  if(format==='txt') {
    const {renderMarkdown}=await import('./render.js');
    const parts=[conversation.title];
    if(options.metadata!==false)parts.push(`${conversation.platform}\n${conversation.url}\n${conversation.exportedAt}`);
    for(const m of conversation.messages){
      const holder=document.createElement('div');holder.innerHTML=renderMarkdown(m.markdown);
      holder.querySelectorAll('a').forEach(node=>{
        const url=node.getAttribute('href'),alt=node.dataset.imageAlt;
        const text=alt!==undefined?uiText('imageLabel', alt):node.textContent;
        const line=url?`${text}${text===url?'':` (${url})`}`:alt!==undefined?uiText('imageNoLink', alt):text;
        node.replaceWith(document.createTextNode(alt!==undefined?`\n${line}\n`:line));
      });
      // Inline image data has no online address; do not fill TXT with base64 bytes.
      holder.querySelectorAll('img').forEach(node=>node.replaceWith(document.createTextNode(uiText('embeddedImage', node.getAttribute('alt')||uiText('image')))));
      holder.querySelectorAll('.katex').forEach(node=>node.replaceWith(document.createTextNode(node.querySelector('annotation')?.textContent||node.textContent)));
      holder.querySelectorAll('br').forEach(node=>node.replaceWith(document.createTextNode('\n')));
      holder.querySelectorAll('li').forEach(node=>node.prepend(document.createTextNode('- ')));
      holder.querySelectorAll('td,th').forEach(node=>node.append(document.createTextNode(' | ')));
      holder.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,tr,pre,blockquote').forEach(node=>node.append(document.createTextNode('\n')));
      parts.push((options.roles!==false ? `${labels[m.role]||uiText('message')}\n`:'')+holder.textContent.trim());
    }
    return new Blob([parts.join('\n\n')+'\n'],{type:'text/plain;charset=utf-8'});
  }
  if(format==='html')return new Blob([await htmlDocument(conversation,options)],{type:'text/html;charset=utf-8'});
  if(format==='docx')return word(conversation,options);
  if(format==='xlsx')return excel(conversation,options);
  if(format==='png')return image(conversation,options);
  if(format==='pdf'){const {pdfDocument}=await import('./pdf.js');return pdfDocument(conversation,options);}
  throw new Error(uiText('unsupportedFormat'));
}
export async function createDownload(format,conversation,options={}) {
  const prepared=['md','docx','html','pdf','png'].includes(format)?await prepareImages(conversation,options):{conversation,assets:[],failures:[]};
  const title=sanitizeFilename(conversation.title);
  if(format==='md'&&(prepared.assets.length||prepared.failures.length)) {
    const files={[`${title}.md`]:strToU8(buildMarkdown(prepared.localConversation,options))};
    for(const asset of prepared.assets)files[asset.filename]=asset.bytes;
    if(prepared.failures.length)files[uiText('imageFailureFile')]=strToU8(JSON.stringify(prepared.failures,null,2));
    return {blob:new Blob([zipSync(files)],{type:'application/zip'}),filename:`${title}.zip`,imageFailures:prepared.failures,imageCount:prepared.assets.length};
  }
  return {blob:await exportFile(format,prepared.conversation,{...options,assets:prepared.assets}),filename:`${title}.${format}`,imageFailures:prepared.failures,imageCount:prepared.assets.length};
}
export async function zipConversations(conversations,format,options,onProgress,readFailures=[]) {
  const files={},failures=[],imageFailures=[],names=new Set(),imageCache=new Map();
  for(const [index,conversation] of conversations.entries()) {
    try {
      let name=sanitizeFilename(conversation.title),suffix=2;
      while(names.has(`${name}.${format}`))name=`${sanitizeFilename(conversation.title)} (${suffix++})`;
      const filename=`${name}.${format}`;names.add(filename);
      const prepared=['md','docx','html','pdf','png'].includes(format)?await prepareImages(conversation,{...options,imageCache}):{conversation,assets:[],failures:[]};
      imageFailures.push(...prepared.failures.map(failure=>({title:conversation.title,...failure})));
      if(format==='md'&&prepared.assets.length) {
        files[`${name}/${filename}`]=strToU8(buildMarkdown(prepared.localConversation,options));
        for(const asset of prepared.assets)files[`${name}/${asset.filename}`]=asset.bytes;
      }else {
        const blob=await exportFile(format,prepared.conversation,{...options,assets:prepared.assets});files[filename]=new Uint8Array(await blob.arrayBuffer());
      }
    }catch(error){failures.push({title:conversation.title,url:conversation.url,error:error.message});}
    onProgress?.(index+1,conversations.length);
  }
  if(failures.length)files[uiText('exportFailureFile')]=strToU8(JSON.stringify(failures,null,2));
  if(readFailures.length)files[uiText('readFailureFile')]=strToU8(JSON.stringify(readFailures,null,2));
  if(imageFailures.length)files[uiText('imageFailureFile')]=strToU8(JSON.stringify(imageFailures,null,2));
  return {blob:new Blob([zipSync(files)],{type:'application/zip'}),failures,imageFailures};
}
