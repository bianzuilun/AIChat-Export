import {uiText} from './i18n.js';
import {safeUrl} from './markdown.js';
import {websiteTransport, messageRole, archive, firstText} from './site-reader.js';
import {imageUrl} from './images.js';

// Protocol compatibility values are documented in PROVENANCE.md.
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
export function deepseekSession(address, title = uiText('deepseekTitle')) {
  try {
    const location = new URL(address), segments = location.pathname.split('/').filter(Boolean);
    const id = segments.at(-1), route = segments.slice(0,-1).join('/');
    if (!uuid.test(id ?? '') || !['a/chat/s','chat'].includes(route)) return null;
    return {id,title,url:new URL(`/a/chat/s/${id}`,location.origin).href,platform:'DeepSeek',platformId:'deepseek'};
  } catch { return null; }
}
export function readDeepseekToken(storage) {
  let raw;
  try { raw = storage.getItem('userToken'); } catch { return ''; }
  if (typeof raw !== 'string' || !raw.trim()) return '';
  let decoded;
  try { decoded = JSON.parse(raw); } catch { return raw.trim(); }
  return firstText(typeof decoded === 'string' ? decoded : decoded?.value);
}
function fragmentText(fragment) {
  const value = fragment.content ?? fragment.text ?? fragment.thinking ?? fragment.reasoning_content;
  return typeof value === 'string' ? value : firstText(value?.text,value?.content,value?.markdown);
}
export function deepseekFileUrl(file,baseUrl='https://chat.deepseek.com') {
  const resource=address=>{
    const url=new URL(address);
    if(url.hostname!=='files.deepseeksvc.com')return address;
    // The website requests image previews with p; r returns HTTP 400 for images.
    // Preserve the signature's encoded bytes and any supported image format.
    const type=imageFile(file)?'p':'r';
    const query=url.search.slice(1).split('&').filter(Boolean);
    const index=query.findIndex(part=>/^ty(?:=|$)/i.test(part));
    if(index<0)query.push('ty='+type);
    else if(imageFile(file))query[index]='ty=p';
    url.search=query.join('&');
    return url.href;
  };
  for(const value of [file.url,file.file_url,file.download_url,file.image_url,file.imageUrl]) {
    const url=imageUrl(value,baseUrl);
    if(url)return resource(url);
  }
  const signed=firstText(file.signed_path,file.signedPath);
  if(!signed||/^(?:undefined|null)$/i.test(signed))return '';
  // The website's file service prefixes relative signed paths with /api.
  const source=/^https?:\/\//i.test(signed)?signed:signed.startsWith('/')&&!signed.startsWith('//')?'https://files.deepseeksvc.com/api'+signed:'';
  const address=imageUrl(source);
  if(!address)return '';
  return resource(address);
}
function messageFiles(record) {
  return [...(Array.isArray(record.files)?record.files:[]),...(record.fragments??[]).flatMap(fragment=>String(fragment.type??fragment.fragment_type??fragment.kind??'').toUpperCase()==='FILE'&&Array.isArray(fragment.files)?fragment.files:[])];
}
function imageFile(file) {
  return file.is_image===true||file.isImage===true||/^image\//i.test(file.mime_type??file.mimeType??file.type??'')||/\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(firstText(file.file_name,file.fileName));
}
export function deepseekImageKey(address) {
  const url=new URL(address);
  if(url.hostname==='files.deepseeksvc.com'){
    const id=url.searchParams.get('file_id');
    if(id)return url.origin+'/api/file?'+new URLSearchParams({file_id:id});
    url.searchParams.delete('ty');url.searchParams.delete('fmt');
  }
  return url.href;
}
function fileIdentity(file) {
  const id=firstText(file.id,file.file_id);
  if(id)return id;
  const address=deepseekFileUrl(file);
  return address?new URL(address).searchParams.get('file_id')||'':'';
}
export function deepseekMessages(records, options = {}, baseUrl = 'https://chat.deepseek.com') {
  const ordered = records.map((record,position) => ({record,position}));
  ordered.sort((left,right) => Number(left.record.message_id ?? left.record.id ?? left.position)-Number(right.record.message_id ?? right.record.id ?? right.position));
  const result = [];
  for (const {record,position} of ordered) {
    const role = messageRole(record.role);
    if (!role) continue;
    const answer = [], reasoning = [], attachments = [];
    for (const fragment of record.fragments ?? []) {
      const kind = String(fragment.type ?? fragment.fragment_type ?? fragment.kind ?? '').toUpperCase();
      if (['REQUEST','RESPONSE','TEXT'].includes(kind)) answer.push(fragmentText(fragment));
      else if (/THINK|REASON|COT/.test(kind)) reasoning.push(fragmentText(fragment));
      else if (['IMAGE','IMAGES','PICTURE'].includes(kind)) {
        for(const item of fragment.images??[fragment]) {
          const source=imageUrl(item.url??item.image_url??item.imageUrl??item.content?.url,baseUrl);
          if(source)attachments.push(uiText('markdownImage', source));
        }
      }
    }
    for(const file of messageFiles(record)) {
      const label=(firstText(file.file_name,file.fileName)||uiText('attachment')).replace(/[\\\[\]]/g,character=>'\\'+character);
      const isImage=imageFile(file),source=deepseekFileUrl(file,baseUrl),url=isImage?source:safeUrl(source,baseUrl);
      // An empty image target produces an explicit export failure, never /undefined.
      attachments.push(isImage?`![${label}](<${url}>)`:url?`[${label}](<${url}>)`:uiText('attachmentWithoutUrl', label));
    }
    const sections = [...attachments];
    const thought = firstText(reasoning.join(''),record.reasoning_content,record.thinking_content,record.thinking);
    if (options.includeThinking && thought) sections.push(uiText('thinking')+thought);
    sections.push(firstText(answer.join(''),record.content));
    const markdown = sections.filter(Boolean).join('\n\n');
    if (!markdown) continue;
    const id = record.message_id ?? record.id;
    result.push({role,markdown,sourceKey:`${id ?? position}:${role}`,stableId:id != null});
  }
  return result;
}
export function createDeepseekReader({url,storage,fetcher = fetch}) {
  const origin = new URL(url).origin, token = readDeepseekToken(storage);
  const send = websiteTransport(origin,fetcher,{
    accept:'application/json',authorization:`Bearer ${token}`,
    'x-client-platform':'web','x-client-locale':'zh_CN',
    'x-app-version':'20241129.1','x-client-version':'1.0.0-always'
  });
  async function data(route) {
    if (!token) throw new Error(uiText('deepseekLogin'));
    const envelope = await send(route);
    for (const code of [envelope.code,envelope.data?.biz_code]) {
      if (code != null && Number(code) !== 0) throw new Error(uiText('deepseekDenied'));
    }
    return envelope.data?.biz_data ?? envelope.data ?? {};
  }
  async function list() {
    const found = new Map(), warnings = [];
    if (!token) return {sessions:[],warnings:[uiText('deepseekVisibleOnly')]};
    try {
      for (const pinned of [false,true]) {
        const visited = new Set(); let cursor;
        for (let page = 0; ; page++) {
          if (page === 200) { warnings.push(uiText('historyLimit')); break; }
          const query = new URLSearchParams({count:'100'});
          if (pinned) query.set('lte_cursor.pinned','true');
          if (cursor) query.set(pinned ? 'lte_cursor.value' : 'before_seq_id',cursor);
          const batch = await data('/api/v0/chat_session/fetch_page?'+query);
          const records = batch.chat_sessions ?? batch.sessions ?? batch.chat_session_list ?? [];
          for (const record of records) {
            const id = record.id ?? record.chat_session_id ?? record.session_id;
            const session = deepseekSession(new URL(`/a/chat/s/${id}`,origin).href,firstText(record.title,record.name) || uiText('untitled'));
            if (session) found.set(session.id,session);
          }
          if (!records.length || !batch.has_more) break;
          const last = records.at(-1), next = String(last.seq_id ?? last.id ?? '');
          if (!next || visited.has(next)) { warnings.push(uiText('repeatedCursor')); break; }
          visited.add(next); cursor = next;
        }
      }
    } catch (error) { warnings.push(error.message); }
    return {sessions:[...found.values()],warnings};
  }
  async function read(selection,options = {}) {
    const session = selection?.id ? deepseekSession(new URL(`/a/chat/s/${selection.id}`,origin).href,selection.title) : deepseekSession(url);
    if (!session) return null;
    const body = await data('/api/v0/chat/history_messages?'+new URLSearchParams({chat_session_id:session.id}));
    const records=body.chat_messages??body.messages??[],resolved=new Map();
    // History can contain old signed paths even when the conversation is unopened.
    const pending=new Set(records.flatMap(messageFiles).filter(file=>imageFile(file)||!deepseekFileUrl(file,origin)).map(fileIdentity).filter(id=>/^[\w.-]{1,160}$/.test(id)&&!['undefined','null'].includes(id)));
    for(const id of pending) {
      try {
        const info=await data('/api/v0/file/fetch_files?'+new URLSearchParams({file_ids:id}));
        const file=info.files?.find(file=>firstText(file.id,file.file_id)===id);
        if(file)resolved.set(id,file);
      }catch{/* Preserve the message and report unavailable photos at export time. */}
    }
    const enrich=file=>{
      const fresh=resolved.get(fileIdentity(file));
      if(!fresh)return file;
      const merged={...file,...fresh,is_image:imageFile(file)||imageFile(fresh)};
      const address=deepseekFileUrl({...fresh,is_image:merged.is_image},origin)||deepseekFileUrl(file,origin);
      return {...merged,...(address?{url:address}:{})};
    };
    const enriched=records.map(record=>({...record,...(Array.isArray(record.files)?{files:record.files.map(enrich)}:{}),...(record.fragments?{fragments:record.fragments.map(fragment=>Array.isArray(fragment.files)?{...fragment,files:fragment.files.map(enrich)}:fragment)}:{})}));
    const messages = deepseekMessages(enriched,options,origin);
    if (!messages.length) throw new Error(uiText('deepseekEmpty'));
    session.title = firstText(body.chat_session?.title,body.session?.title,session.title);
    return archive(session,messages,'deepseek-api');
  }
  return {available:!!token,list,read};
}
