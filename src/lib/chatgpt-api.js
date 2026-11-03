import {websiteTransport,archive} from './site-reader.js';
import {imageUrl} from './images.js';

function contentMarkdown(content,base,warnings) {
  if(content?.content_type==='code'&&typeof content.text==='string') {
    const fence='`'.repeat(Math.max(3,...(content.text.match(/`+/g)||[]).map(value=>value.length+1)));
    const language=String(content.language||'').replace(/[^\w+-]/g,'');
    return `${fence}${language}\n${content.text}\n${fence}`;
  }
  if(!['text','multimodal_text'].includes(content?.content_type))return '';
  return (Array.isArray(content.parts)?content.parts:[]).map(part=>{
    if(typeof part==='string')return part;
    if(part?.content_type==='text'&&typeof part.text==='string')return part.text;
    if(part?.content_type==='image_asset_pointer') {
      const url=imageUrl(part.url||part.asset_pointer,base);
      if(url)return `![图片](<${url}>)`;
      warnings.add('部分图片附件在会话数据中没有直接下载地址，已尝试从当前网页补充，请核对图片完整性。');
      return '[图片附件：会话数据未提供可直接下载的地址]';
    }
    warnings.add('部分非文本附件无法从会话数据转换，请核对附件完整性。');
    return '';
  }).join('\n\n').trim();
}

export function parseChatgptConversation(data,url) {
  if(!data?.mapping||typeof data.mapping!=='object'||typeof data.current_node!=='string')throw new Error('ChatGPT 会话数据没有提供当前回答分支。');
  const branch=[],seen=new Set();let cursor=data.current_node;
  while(cursor) {
    if(seen.has(cursor)||!Object.hasOwn(data.mapping,cursor))throw new Error('ChatGPT 当前回答分支不完整，已停止读取。');
    seen.add(cursor);const node=data.mapping[cursor];
    if(!node||typeof node!=='object')throw new Error('ChatGPT 会话节点格式无效。');
    branch.push({key:cursor,node});cursor=node.parent;
  }
  const messages=[],warnings=new Set();
  for(const {key,node} of branch.reverse()) {
    const message=node.message,role=message?.author?.role,metadata=message?.metadata||{};
    // Never turn internal reasoning, tool calls, or hidden prompts into exported answers.
    if(!['user','assistant'].includes(role)||metadata.is_visually_hidden_from_conversation||metadata.is_thinking_preamble_message)continue;
    if(role==='assistant'&&((message.recipient&&message.recipient!=='all')||(message.channel&&message.channel!=='final')))continue;
    const markdown=contentMarkdown(message.content,url,warnings);if(!markdown)continue;
    const id=typeof message.id==='string'&&message.id?message.id:key;
    messages.push({role,markdown,sourceKey:`${id}:${role}`,stableId:true});
  }
  return archive({platform:'ChatGPT',platformId:'chatgpt',title:typeof data.title==='string'&&data.title.trim()?data.title.trim().slice(0,180):'ChatGPT 对话',url},messages,'chatgpt-api',[...warnings]);
}

export function createChatgptReader({url,fetcher=globalThis.fetch.bind(globalThis)}={}) {
  const address=new URL(url),match=address.pathname.match(/\/c\/([^/?#]+)/);
  const available=['chatgpt.com','chat.openai.com'].includes(address.hostname)&&address.protocol==='https:'&&Boolean(match);
  return {available,async read() {
    if(!available)return null;
    const request=websiteTransport(address.origin,fetcher);
    const session=await request('/api/auth/session');
    if(typeof session?.accessToken!=='string'||!session.accessToken.trim())throw new Error('ChatGPT 登录状态不可用，请在网页重新登录后重试。');
    // The token lives only in this request closure and is sent solely to the source origin.
    const authenticated=websiteTransport(address.origin,fetcher,{authorization:'Bearer '+session.accessToken});
    const data=await authenticated('/backend-api/conversation/'+encodeURIComponent(match[1]));
    const result=parseChatgptConversation(data,url);
    return result.messages.length?result:null;
  }};
}
