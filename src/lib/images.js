import {uiText} from './i18n.js';
import {Lexer,walkTokens} from 'marked';

export const MAX_IMAGE_BYTES=20*1024*1024;
export function imageUrl(value,base) {
  if(typeof value!=='string'||!value.trim()||/^(?:undefined|null|\[object Object\])$/i.test(value.trim()))return '';
  if(/^data:image\/(?:png|jpeg|gif|webp|avif|bmp);base64,[a-z\d+/=\s]+$/i.test(value))return value;
  try {const url=new URL(value,base);return ['https:','http:','blob:'].includes(url.protocol)?url.href:'';}catch{return '';}
}
export function imageReferences(markdown,base) {
  const result=[];
  walkTokens(Lexer.lex(markdown),token=>{
    const attachment=token.type==='link'&&!token.tokens?.some(child=>child.type==='image')&&(/\.(?:png|jpe?g|gif|webp|avif|bmp)(?:[?#]|$)/i.test(token.href||'')||/\.(?:png|jpe?g|gif|webp|avif|bmp)$/i.test(token.text?.trim()||''));
    if(token.type==='image'||attachment)result.push({raw:token.raw,sourceUrl:token.href,url:imageUrl(token.href,base),alt:token.text||uiText('image')});
    if(token.type==='html'&&typeof document!=='undefined') {
      const template=document.createElement('template');template.innerHTML=token.raw;
      for(const img of template.content.querySelectorAll('img'))result.push({html:true,sourceUrl:img.getAttribute('src'),url:imageUrl(img.getAttribute('src'),base),alt:img.alt||uiText('image')});
    }
  });
  return result;
}
export function rewriteImages(markdown,replacements,base) {
  let searchable=markdown;
  walkTokens(Lexer.lex(markdown),token=>{if(['code','codespan'].includes(token.type))searchable=searchable.split(token.raw).join(' '.repeat(token.raw.length));});
  const edits=[];
  for(const ref of imageReferences(markdown,base)) {
    const target=replacements.get(ref.url);
    if(!target||ref.html)continue;
    let from=0,start;
    while((start=searchable.indexOf(ref.raw,from))!==-1) {
      edits.push({start,end:start+ref.raw.length,value:`![${ref.alt.replace(/[\\\[\]]/g,c=>'\\'+c)}](<${target}>)`});
      searchable=searchable.slice(0,start)+' '.repeat(ref.raw.length)+searchable.slice(start+ref.raw.length);from=start+ref.raw.length;
    }
  }
  if(typeof document!=='undefined')for(const match of searchable.matchAll(/<img\b[^>]*>/gi)) {
    const template=document.createElement('template');template.innerHTML=match[0];
    const img=template.content.querySelector('img'),target=replacements.get(imageUrl(img?.getAttribute('src'),base));
    if(target)edits.push({start:match.index,end:match.index+match[0].length,value:`![${(img.alt||uiText('image')).replace(/[\\\[\]]/g,c=>'\\'+c)}](<${target}>)`});
  }
  for(const edit of edits.sort((a,b)=>b.start-a.start))markdown=markdown.slice(0,edit.start)+edit.value+markdown.slice(edit.end);
  return markdown;
}
export async function blobDataUrl(blob) {
  return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error(uiText('imageReadFailed')));reader.readAsDataURL(blob);});
}
export async function boundedImageResponse(response) {
  if(!response.ok)throw new Error(uiText('imageHttpError', response.status));
  if(Number(response.headers.get('content-length'))>MAX_IMAGE_BYTES)throw new Error(uiText('imageTooLarge'));
  const reader=response.body?.getReader();
  if(!reader){const blob=await response.blob();if(blob.size>MAX_IMAGE_BYTES)throw new Error(uiText('imageTooLarge'));return blob;}
  let size=0;const chunks=[];
  try {while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_IMAGE_BYTES){await reader.cancel();throw new Error(uiText('imageTooLarge'));}chunks.push(value);}}finally{reader.releaseLock();}
  return new Blob(chunks,{type:response.headers.get('content-type')?.split(';')[0]||''});
}
export async function decodeImage(blob) {
  if(!blob?.size||blob.size>MAX_IMAGE_BYTES)throw new Error(uiText('emptyOrLargeImage'));
  const bytes=new Uint8Array(await blob.arrayBuffer()),signature=String.fromCharCode(...bytes.subarray(0,12));
  const mime=bytes[0]===137&&signature.slice(1,4)==='PNG'?'image/png':bytes[0]===255&&bytes[1]===216?'image/jpeg':signature.startsWith('GIF8')?'image/gif':signature.startsWith('RIFF')&&signature.slice(8)==='WEBP'?'image/webp':signature.startsWith('BM')?'image/bmp':signature.slice(4,8)==='ftyp'?'image/avif':'';
  if(!mime)throw new Error(uiText('invalidImage'));
  const normalized=new Blob([bytes],{type:mime}),bitmap=await createImageBitmap(normalized);
  try {
    if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>60_000_000)throw new Error(uiText('tooManyPixels'));
    return {bytes,mime,width:bitmap.width,height:bitmap.height,dataUrl:await blobDataUrl(normalized),extension:({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/avif':'avif','image/bmp':'bmp'})[mime]};
  }finally{bitmap.close();}
}
export async function pngImage(asset) {
  if(['image/png','image/jpeg'].includes(asset.mime))return asset;
  const bitmap=await createImageBitmap(new Blob([asset.bytes],{type:asset.mime}));
  try {
    const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;canvas.getContext('2d').drawImage(bitmap,0,0);
    return await decodeImage(await new Promise(resolve=>canvas.toBlob(resolve,'image/png')));
  }finally{bitmap.close();}
}
export function remoteImageOrigins(conversation) {
  return [...new Set(conversation.messages.flatMap(m=>imageReferences(m.markdown,conversation.url)).flatMap(ref=>/^https?:/.test(ref.url)?[new URL(ref.url).origin+'/*']:[]))];
}
export async function requestImagePermissions(conversation) {
  const origins=remoteImageOrigins(conversation);
  if(!origins.length||await chrome.permissions.contains({origins}))return true;
  return chrome.permissions.request({origins});
}
export async function fetchImage(url,{sourceTabId,fetcher=fetch}={}) {
  if(sourceTabId) {
    try {const result=await chrome.tabs.sendMessage(sourceTabId,{type:'AI_EXPORT_IMAGE',url});if(result?.ok)return decodeImage(await fetch(result.dataUrl).then(r=>r.blob()));}catch{}
  }
  if(/^blob:/.test(url))throw new Error(uiText('expiredBlob'));
  return decodeImage(await boundedImageResponse(await fetcher(url,{credentials:/^https?:/.test(url)?'include':'omit',signal:AbortSignal.timeout(20000)})));
}
export async function prepareImages(conversation,options={}) {
  const cache=options.imageCache??new Map(),assets=[],failures=[],embedded=new Map(),local=new Map();
  const refs=conversation.messages.flatMap(m=>imageReferences(m.markdown,conversation.url));
  for(const ref of refs.filter(ref=>!ref.url))failures.push({url:ref.sourceUrl||'',filename:ref.alt,error:uiText('invalidImageUrl')});
  const urls=[...new Set(refs.map(ref=>ref.url).filter(Boolean))];
  for(const url of urls) {
    try {
      if(!cache.has(url))cache.set(url,(options.loadImage??fetchImage)(url,options));
      const asset=await cache.get(url),filename=`images/image-${String(assets.length+1).padStart(3,'0')}.${asset.extension}`;
      assets.push({...asset,url,filename});embedded.set(url,asset.dataUrl);local.set(url,filename);
    }catch(error){cache.delete(url);failures.push({url,error:error.message});}
  }
  const replace=map=>({...conversation,messages:conversation.messages.map(message=>({...message,markdown:rewriteImages(message.markdown,map,conversation.url)}))});
  return {conversation:replace(embedded),localConversation:replace(local),assets,failures};
}
