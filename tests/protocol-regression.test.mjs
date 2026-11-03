import test from 'node:test';
import assert from 'node:assert/strict';
import {websiteTransport} from '../src/lib/site-reader.js';
import {createDeepseekReader} from '../src/lib/deepseek.js';
import {createYuanbaoReader} from '../src/lib/yuanbao.js';

const uuid = '00000000-0000-4000-8000-000000000001';
const response = json => ({ok:true,status:200,json:async()=>json});
const dom = {querySelector:()=>null,querySelectorAll:()=>[]};

test('transport rejects a cross-origin route before credentials leave the site',async()=>{
  let requests = 0;
  const send = websiteTransport('https://chat.deepseek.com',()=>{requests++;});
  await assert.rejects(send('https://example.org/collect'),/其他网站/);
  assert.equal(requests,0);
});

test('DeepSeek detects a repeating cursor and returns a warning with collected sessions',async()=>{
  let count = 0;
  const reader = createDeepseekReader({url:'https://chat.deepseek.com/',storage:{getItem:()=> 'token'},fetcher:async address=>{
    count++;
    return response({code:0,data:{biz_data:{chat_sessions:address.includes('pinned')?[]:[{id:uuid,title:'历史',seq_id:7}],has_more:!address.includes('pinned')}}});
  }});
  const result = await reader.list();
  assert.equal(result.sessions.length,1);
  assert(result.warnings.some(warning=>warning.includes('重复')));
  assert.equal(count,3);
});

test('Yuanbao detail failure on a later page cannot return a successful partial archive',async()=>{
  const offsets = [];
  const reader = createYuanbaoReader({url:'https://yuanbao.tencent.com/',documentObject:dom,fetcher:async(address,options)=>{
    const body = JSON.parse(options.body); offsets.push(body.offset);
    if (body.offset > 0) return {ok:false,status:403};
    return response({convs:[{id:1,index:1,speaker:'human',speech:'问题'}],hasMore:true});
  }});
  await assert.rejects(reader.read({id:uuid,agentId:'naQivTmsDa',title:'历史'}),/403/);
  assert.deepEqual(offsets,[0,1]);
});

test('Yuanbao duplicate detail pages are detected instead of reported as complete',async()=>{
  const reader = createYuanbaoReader({url:'https://yuanbao.tencent.com/',documentObject:dom,fetcher:async()=>response({convs:[{id:1,index:1,speaker:'ai',speech:'回答'}],hasMore:true})});
  await assert.rejects(reader.read({id:uuid,agentId:'naQivTmsDa',title:'历史'}),/重复页面/);
});
