import {uiText} from './i18n.js';
import {safeUrl} from './markdown.js';
import {websiteTransport, messageRole, archive, firstText} from './site-reader.js';
import {imageUrl} from './images.js';

// Website identifier retained for homepage compatibility; see PROVENANCE.md.
export const defaultYuanbaoAgent = 'naQivTmsDa';
const identifier = value => typeof value === 'string' && /^[\w.:-]{8,160}$/.test(value) && !['undefined','null','conversation','settings'].includes(value);
export function yuanbaoIds(address) {
  try {
    const parts = new URL(address).pathname.split('/').filter(Boolean).map(decodeURIComponent);
    if (parts.length !== 3 || parts[0] !== 'chat') return null;
    return identifier(parts[1]) && identifier(parts[2]) ? {agentId:parts[1],id:parts[2]} : null;
  } catch { return null; }
}
export function yuanbaoAgent(dom,address) {
  const route = yuanbaoIds(address);
  if (route) return route.agentId;
  for (const name of ['dt-agent-id','data-agent-id']) {
    const value = dom.querySelector(`[${name}]`)?.getAttribute(name);
    if (identifier(value)) return value;
  }
  return defaultYuanbaoAgent;
}
export function yuanbaoSession(record,agentId,origin) {
  if (!record || record.deleted || record.isDeleted || record.status === 'deleted') return null;
  if (['project','folder','group'].includes(record.type)) return null;
  const id = firstText(record.conversationId,record.conversation_id,record.cid,record.id,record.sessionId);
  const agent = firstText(record.agentId,record.agent_id,record.assistantId,agentId);
  const title = firstText(record.title,record.sessionTitle,record.name,record.conversationTitle,record.firstPrompt);
  if (!identifier(id) || !identifier(agent) || !title) return null;
  return {id,agentId:agent,title:title.slice(0,180),url:new URL(`/chat/${encodeURIComponent(agent)}/${encodeURIComponent(id)}`,origin).href,platform:uiText('yuanbao'),platformId:'yuanbao'};
}
export function yuanbaoDomSessions(dom,address) {
  const origin = new URL(address).origin, agent = yuanbaoAgent(dom,address), sessions = new Map();
  for (const node of dom.querySelectorAll('[data-conversation-id], [data-item-id]')) {
    const container = node.closest('.yb-recent-conv-list__item') ?? node;
    const label = container.querySelector('[data-item-name], [class*="title"], [class*="item-name"]');
    const session = yuanbaoSession({
      id:node.getAttribute('data-conversation-id') ?? node.getAttribute('data-item-id'),
      title:firstText(container.getAttribute('data-item-name'),label?.getAttribute('data-item-name'),label?.textContent,container.textContent),
      agentId:firstText(container.getAttribute('dt-agent-id'),container.getAttribute('data-agent-id'),agent)
    },agent,origin);
    if (session) sessions.set(session.id,session);
  }
  return [...sessions.values()];
}
export function yuanbaoRows(value) {
  const queue = [value], visited = new Set();
  while (queue.length) {
    const current = queue.shift();
    if (Array.isArray(current)) return current;
    if (!current || typeof current !== 'object' || visited.has(current)) continue;
    visited.add(current);
    for (const key of ['conversations','conversationList','list','items','sessions','convs']) if (Array.isArray(current[key])) return current[key];
    for (const key of ['data','result','payload']) if (current[key]) queue.push(current[key]);
  }
  return [];
}
export function yuanbaoMessage(record,baseUrl) {
  const role = messageRole(record.speaker ?? record.role);
  if (!role) return null;
  const output = [];
  for (const speech of record.speechesV2 ?? []) {
    for (const part of speech.content ?? []) {
      if (part.type === 'text' && typeof part.msg === 'string') {
        output.push(part.msg.split(/(\[\]\(@[^)]*\))/g).filter(text => !/^\[\]\(@(?:mark_underline|replace)=/.test(text)).join(''));
        continue;
      }
      const image = ['image','img','picture'].includes(part.type), file = ['file','attachment','doc'].includes(part.type);
      if (!image && !file) continue;
      const raw=part.url??part.imageUrl??part.image?.url??part.fileUrl??part.src??(typeof part.msg==='string'?part.msg:part.msg?.url);
      const target = image?imageUrl(raw,baseUrl):safeUrl(raw,baseUrl);
      if (!target) continue;
      const name = image ? uiText('image') : firstText(part.name,part.fileName) || uiText('attachment');
      const label = name.replace(/[\\\[\]]/g,character => '\\'+character);
      output.push(`${image ? '!' : ''}[${label}](${target})`);
    }
  }
  const markdown = firstText(output.join('\n\n'),record.speech,record.displayPrompt,record.content);
  return markdown ? {role,markdown,sourceKey:`${record.id ?? record.index}:${role}`,stableId:record.id != null} : null;
}
export function createYuanbaoReader({url,documentObject,fetcher = fetch}) {
  const origin = new URL(url).origin, agentId = yuanbaoAgent(documentObject,url);
  async function call(operation,payload,agent = agentId) {
    const send = websiteTransport(origin,fetcher,{'x-requested-with':'XMLHttpRequest','x-source':'web','x-agentid':agent});
    const result = await send('/api/user/agent/conversation/'+operation,payload);
    if (result.error || result.code != null && ![0,200].includes(Number(result.code))) throw new Error(uiText('yuanbaoDenied'));
    return result;
  }
  async function paginate(load,extract,consume) {
    let offset = 0;
    const fingerprints = new Set();
    for (let page = 0; page < 200; page++) {
      const envelope = await load(offset), body = envelope.data ?? envelope, batch = extract(body);
      if (!batch.length) return;
      const signature = JSON.stringify(batch.map(row => row.id ?? row.conversationId ?? row.index ?? row));
      if (fingerprints.has(signature)) throw new Error(uiText('yuanbaoRepeated'));
      fingerprints.add(signature); consume(batch,body); offset += batch.length;
      const more = body.hasMore ?? body.more ?? envelope.hasMore;
      const total = Number(body.total_count ?? body.total ?? body.pagination?.totalResults);
      if (more === false || Number.isFinite(total) && offset >= total) return;
      if (more !== true && batch.length < load.pageSize) return;
    }
    throw new Error(uiText('yuanbaoLimit'));
  }
  async function list() {
    const found = new Map(yuanbaoDomSessions(documentObject,url).map(item => [item.id,item])), warnings = [];
    const load = offset => call('list',{agentId,offset,limit:40,filterGoodQuestion:true});
    load.pageSize = 40;
    try {
      await paginate(load,yuanbaoRows,batch => {
        for (const row of batch) { const entry = yuanbaoSession(row,agentId,origin); if (entry) found.set(entry.id,entry); }
      });
    } catch (error) { warnings.push(error.message); }
    return {sessions:[...found.values()],warnings};
  }
  async function read(selection) {
    const chosen = selection?.id ? selection : yuanbaoIds(url);
    if (!chosen || !identifier(chosen.id) || !identifier(chosen.agentId)) return null;
    const records = new Map(); let title = chosen.title ?? '';
    const load = offset => call('v1/detail',{conversationId:chosen.id,agentId:chosen.agentId,offset,limit:100},`${chosen.agentId}/${chosen.id}`);
    load.pageSize = 100;
    await paginate(load,body => Array.isArray(body.convs) ? body.convs : [],(batch,body) => {
      title = firstText(title,body.title,body.name,body.conversation?.title);
      for (const row of batch) records.set(row.id ?? `${row.index}:${row.speaker}`,row);
    });
    const ordered = [...records.values()].sort((left,right) => Number(left.index ?? 0)-Number(right.index ?? 0));
    const messages = ordered.map(row => yuanbaoMessage(row,origin)).filter(Boolean);
    if (!messages.length) throw new Error(uiText('yuanbaoNoBody'));
    const session = yuanbaoSession({id:chosen.id,agentId:chosen.agentId,title:title || uiText('yuanbaoTitle')},chosen.agentId,origin);
    return archive(session,messages,'yuanbao-api');
  }
  return {list,read};
}
