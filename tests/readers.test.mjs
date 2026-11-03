import test from 'node:test';
import assert from 'node:assert/strict';
import {createYuanbaoReader,yuanbaoMessage,yuanbaoSession} from '../src/lib/yuanbao.js';
import {createDeepseekReader,deepseekMessages,readDeepseekToken} from '../src/lib/deepseek.js';
const emptyDocument={querySelector:()=>null,querySelectorAll:()=>[]};
const response=data=>({ok:true,status:200,json:async()=>data});
const id=index=>`00000000-0000-4000-8000-${String(index).padStart(12,'0')}`;
test('Yuanbao homepage lists all pages with no conversation DOM and reads a chosen ID',async()=>{
  const rows=Array.from({length:45},(_,index)=>({conversationId:id(index+1),title:'会话 '+(index+1)})),offsets=[];
  const reader=createYuanbaoReader({url:'https://yuanbao.tencent.com/',documentObject:emptyDocument,fetcher:async(url,options)=>{
    assert(url.startsWith('https://yuanbao.tencent.com/api/'));assert.equal(options.credentials,'include');
    const body=JSON.parse(options.body);
    if(url.endsWith('/list')){offsets.push(body.offset);return response({code:0,data:{conversations:rows.slice(body.offset,body.offset+40),total:45,hasMore:body.offset===0}});}
    assert.equal(body.conversationId,id(45));
    return response({convs:[{id:2,index:2,speaker:'ai',speechesV2:[{content:[{type:'text',msg:'# 完整回答\n\n```python\nprint(1)\n```'}]}]},{id:1,index:1,speaker:'human',speech:'问题'}],hasMore:false});
  }});
  const list=await reader.list();assert.equal(list.sessions.length,45);assert.deepEqual(offsets,[0,40]);
  const data=await reader.read(list.sessions[44]);assert.equal(data.messages.length,2);assert.equal(data.messages[0].role,'user');assert(data.messages[1].markdown.includes('```python'));assert.equal(data.method,'yuanbao-api');
});
test('Yuanbao deleted rows and unsafe attachment URLs cannot become exports',()=>{
  assert.equal(yuanbaoSession({id:id(1),title:'deleted',deleted:true},'naQivTmsDa','https://yuanbao.tencent.com'),null);
  const message=yuanbaoMessage({speaker:'ai',speechesV2:[{content:[{type:'text',msg:'正文'},{type:'image',url:'javascript:alert(1)'}]}]},'https://yuanbao.tencent.com');
  assert.equal(message.markdown,'正文');
});
test('DeepSeek batch reads twenty histories directly, without navigating background DOM',async()=>{
  const storage={getItem:key=>key==='userToken'?JSON.stringify({value:'fixture-token'}):null};
  let reads=0;
  const reader=createDeepseekReader({url:'https://chat.deepseek.com/',storage,fetcher:async(url,options)=>{
    assert(url.startsWith('https://chat.deepseek.com/api/'));assert.equal(options.headers.authorization,'Bearer fixture-token');
    if(url.includes('fetch_page'))return response({code:0,data:{biz_data:{chat_sessions:url.includes('pinned')?[]:Array.from({length:20},(_,i)=>({id:id(i+1),title:'历史 '+(i+1)})),has_more:false}}});
    reads++;return response({code:0,data:{biz_data:{chat_messages:[{message_id:2,role:'ASSISTANT',fragments:[{type:'THINK',content:'推理'},{type:'RESPONSE',content:'回答 '+reads}]},{message_id:1,role:'USER',fragments:[{type:'REQUEST',content:'问题'}]}]}}});
  }});
  const list=await reader.list();assert.equal(list.sessions.length,20);
  for(const session of list.sessions){const data=await reader.read(session);assert.equal(data.messages.length,2);assert.equal(data.messages[0].role,'user');assert(!data.messages[1].markdown.includes('推理'));}
  assert.equal(reads,20);
});
test('DeepSeek reasoning is opt-in and absent website login produces an actionable failure',async()=>{
  const messages=deepseekMessages([{id:1,role:'assistant',content:'回答',reasoning_content:'思考'}],{includeThinking:true});assert(messages[0].markdown.includes('思考'));
  assert.equal(readDeepseekToken({getItem:()=>JSON.stringify({value:'fixture-token'})}),'fixture-token');
  const reader=createDeepseekReader({url:'https://chat.deepseek.com/',storage:{getItem:()=>null},fetcher:()=>{throw new Error('must not request');}});
  await assert.rejects(reader.read({id:id(1)}),/登录状态/);
});
