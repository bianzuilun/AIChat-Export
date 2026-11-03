import test from 'node:test';
import assert from 'node:assert/strict';
import {createChatgptReader,parseChatgptConversation} from '../src/lib/chatgpt-api.js';

const url='https://chatgpt.com/c/synthetic-conversation';
const item=(id,parent,role,text,extra={})=>({id,parent,children:[],message:{id,author:{role},recipient:'all',channel:role==='assistant'?'final':null,content:{content_type:'text',parts:[text]},metadata:{},...extra}});
const graph=(...nodes)=>({title:'合成对话',current_node:nodes.at(-1).id,mapping:Object.fromEntries(nodes.map(node=>[node.id,node]))});

test('ChatGPT follows only the active branch and excludes hidden prompts, tools and internal commentary',()=>{
  const data=graph(item('root',null,'system','隐藏系统指令'),item('u','root','user','用户问题'),item('p','u','assistant','隐藏预告',{channel:'commentary',metadata:{is_thinking_preamble_message:true}}),item('call','p','assistant','工具调用',{recipient:'web.run'}),item('tool','call','tool','工具结果'),item('a','tool','assistant','正式回答'));
  data.mapping.other=item('other','u','assistant','其他回答分支');
  const result=parseChatgptConversation(data,url);
  assert.deepEqual(result.messages.map(m=>[m.role,m.markdown]),[['user','用户问题'],['assistant','正式回答']]);
  assert.equal(result.messages[1].sourceKey,'a:assistant');assert.equal(result.method,'chatgpt-api');
});
test('ChatGPT preserves consecutive users and identical final answers as separate stable messages',()=>{
  const data=graph(item('u1',null,'user','问题'),item('u2','u1','user','补充'),item('a1','u2','assistant','相同回答'),item('a2','a1','assistant','相同回答'));
  const result=parseChatgptConversation(data,url);assert.deepEqual(result.messages.map(m=>m.role),['user','user','assistant','assistant']);
  assert.notEqual(result.messages[2].sourceKey,result.messages[3].sourceKey);
});
test('ChatGPT rejects missing or cyclic branches rather than exporting an apparently complete partial history',()=>{
  assert.throws(()=>parseChatgptConversation({},url),/分支/);
  const data=graph(item('u','missing','user','问题'));assert.throws(()=>parseChatgptConversation(data,url),/不完整/);
  data.mapping.u.parent='u';assert.throws(()=>parseChatgptConversation(data,url),/不完整/);
  data.current_node='absent';assert.throws(()=>parseChatgptConversation(data,url),/不完整/);
});
test('ChatGPT preserves Markdown sources, code fences and directly readable photos',()=>{
  const text='## 回答\n\n| 列 |\n| --- |\n| 值 |\n\n$x^2$';
  const data=graph(item('u',null,'user','上传',{content:{content_type:'multimodal_text',parts:['问题',{content_type:'image_asset_pointer',asset_pointer:'https://cdn.example.test/photo.png'}]}}),item('a','u','assistant',text),item('code','a','assistant','',{content:{content_type:'code',language:'js',text:'const fence="```";'}}));
  const result=parseChatgptConversation(data,url);assert(result.messages[0].markdown.includes('https://cdn.example.test/photo.png'));
  assert.equal(result.messages[1].markdown,text);assert(result.messages[2].markdown.startsWith('````js\n'));
});
test('unresolved ChatGPT photo pointers are reported instead of becoming invented URLs',()=>{
  const data=graph(item('u',null,'user','',{content:{content_type:'multimodal_text',parts:[{content_type:'image_asset_pointer',asset_pointer:'file-service://synthetic-file'}]}}));
  const result=parseChatgptConversation(data,url);assert.equal(result.warnings.length,1);assert(!result.messages[0].markdown.includes('/undefined'));
});
test('ChatGPT site authentication stays in same-origin request headers and never in exported messages',async()=>{
  const requests=[];
  const reader=createChatgptReader({url,fetcher:async(address,options)=>{
    requests.push({address,options});
    return new Response(JSON.stringify(address.endsWith('/api/auth/session')?{accessToken:'synthetic-private-token'}:graph(item('u',null,'user','问题'),item('a','u','assistant','回答'))),{headers:{'content-type':'application/json'}});
  }});
  const result=await reader.read();assert(reader.available);assert.equal(requests.length,2);
  assert(requests.every(r=>new URL(r.address).origin==='https://chatgpt.com'&&r.options.credentials==='include'));
  assert.equal(requests[0].options.headers.authorization,undefined);assert.equal(requests[1].options.headers.authorization,'Bearer synthetic-private-token');
  assert(!JSON.stringify(result).includes('synthetic-private-token'));
});
test('ChatGPT reader rejects unrelated origins and homepage reads before making requests',async()=>{
  for(const address of ['https://example.test/c/x','https://chatgpt.com.evil.example/c/x','http://chatgpt.com/c/x','https://chatgpt.com/']) {
    let requested=false;const reader=createChatgptReader({url:address,fetcher:async()=>{requested=true;throw new Error('Unexpected request');}});
    assert.equal(reader.available,false);assert.equal(await reader.read(),null);assert.equal(requested,false);
  }
});
test('ChatGPT reader requires the website session rather than manufacturing a logged-out response',async()=>{
  const reader=createChatgptReader({url,fetcher:async()=>new Response('{}',{headers:{'content-type':'application/json'}})});
  await assert.rejects(reader.read(),/登录状态/);
});
