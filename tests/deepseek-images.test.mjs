import test from 'node:test';
import assert from 'node:assert/strict';
import {safeUrl} from '../src/lib/markdown.js';
import {imageUrl,imageReferences,prepareImages} from '../src/lib/images.js';
import {deepseekMessages,deepseekFileUrl,deepseekImageKey,createDeepseekReader} from '../src/lib/deepseek.js';

const origin='https://chat.deepseek.com',session='00000000-0000-4000-8000-000000000001';
const response=data=>({ok:true,status:200,json:async()=>({code:0,data:{biz_code:0,biz_data:data}})});
test('missing URLs cannot be coerced into /undefined, /null or the conversation URL',()=>{
  for(const value of [undefined,null,{},0,'','  ','undefined','null','[object Object]']) {
    assert.equal(safeUrl(value,origin),'');assert.equal(imageUrl(value,origin),'');
  }
  assert.equal(safeUrl('/photo.png',origin),origin+'/photo.png');
});
test('DeepSeek images use p, documents use r, and encoded signatures and image formats are preserved',()=>{
  const signed='/file?file_id=a&state=fixture%2Fsig%2Bvalue%3D%3D';
  const image={is_image:true,signed_path:signed};
  assert.equal(deepseekFileUrl(image),'https://files.deepseeksvc.com/api'+signed+'&ty=p');
  assert.equal(deepseekFileUrl({signed_path:signed,file_name:'document.pdf'}),'https://files.deepseeksvc.com/api'+signed+'&ty=r');
  assert.equal(deepseekFileUrl({isImage:true,signedPath:'https://files.deepseeksvc.com/api'+signed+'&ty=p&fmt=webp'}),'https://files.deepseeksvc.com/api'+signed+'&ty=p&fmt=webp');
  assert.equal(deepseekFileUrl({is_image:true,url:'https://files.deepseeksvc.com/api'+signed+'&ty=r'}),'https://files.deepseeksvc.com/api'+signed+'&ty=p');
  assert.equal(deepseekImageKey(deepseekFileUrl(image)),deepseekImageKey('https://files.deepseeksvc.com/api/file?file_id=a&state=fresh&ty=p&fmt=webp'));
  assert.notEqual(deepseekImageKey(deepseekFileUrl(image)),deepseekImageKey('https://files.deepseeksvc.com/api/file?file_id=b&state=fresh&ty=p'));
  assert.equal(deepseekFileUrl({signed_path:'javascript:alert(1)'}),'');
});
test('DeepSeek upload metadata supports is_image, signed_path and camel-case fields',()=>{
  const rows=deepseekMessages([{id:1,role:'USER',fragments:[{type:'FILE',files:[{id:'a',file_name:'截图.png',is_image:true,signed_path:'/user-file/a?signature=fixture'}]},{type:'REQUEST',content:'请分析图片'}]},{id:2,role:'ASSISTANT',content:'分析文字'},{id:3,role:'USER',files:[{id:'b',fileName:'第二张',isImage:true,signedPath:'/user-file/b?signature=other'}]}]);
  assert.equal(rows.length,3);assert.equal(imageReferences(rows[0].markdown).length,1);assert.equal(imageReferences(rows[1].markdown).length,0);assert.equal(imageReferences(rows[2].markdown).length,1);
  assert(rows[0].markdown.includes('files.deepseeksvc.com/api/user-file/a?signature=fixture&ty=p'));
  assert(rows[0].markdown.includes('请分析图片'));assert(!rows.some(row=>row.markdown.includes('/undefined')));
});
test('file-ID-only uploads obtain signed metadata once, using same-origin authentication',async()=>{
  const calls=[];
  const file={id:'photo-1',file_name:'image.png',is_image:true};
  const reader=createDeepseekReader({url:origin+'/',storage:{getItem:()=> 'fixture-token'},fetcher:async(address,options)=>{
    assert.equal(new URL(address).origin,origin);assert.equal(options.headers.authorization,'Bearer fixture-token');calls.push(address);
    if(address.includes('history_messages'))return response({chat_messages:[{id:1,role:'USER',fragments:[{type:'FILE',files:[file]}]},{id:2,role:'ASSISTANT',content:'分析文字'},{id:3,role:'USER',fragments:[{type:'FILE',files:[file]}]}]});
    assert.equal(new URL(address).pathname,'/api/v0/file/fetch_files');assert.equal(new URL(address).searchParams.get('file_ids'),'photo-1');
    return response({files:[{...file,signed_path:'/user-file/a?signature=fixture'}]});
  }});
  const data=await reader.read({id:session});assert.equal(calls.length,2);assert.equal(data.messages.length,3);
  assert(data.messages[0].markdown.includes('ty=p'));assert(data.messages[2].markdown.includes('ty=p'));
});
test('signed history images refresh metadata before export without opening the conversation',async()=>{
  const file={id:'photo-1',file_name:'image.png',is_image:true,url:'https://files.deepseeksvc.com/api/file?file_id=photo-1&state=old&ty=r'};
  let lookups=0;
  const reader=createDeepseekReader({url:origin+'/',storage:{getItem:()=> 'fixture-token'},fetcher:async address=>{
    if(address.includes('history_messages'))return response({chat_messages:[{id:1,role:'USER',files:[file]}]});
    lookups++;
    return response({files:[{id:'photo-1',signed_path:'/file?file_id=photo-1&state=fresh%2Fsig%2B%3D'}]});
  }});
  const data=await reader.read({id:session});assert.equal(lookups,1);
  assert(data.messages[0].markdown.includes('state=fresh%2Fsig%2B%3D&ty=p'));assert(!data.messages[0].markdown.includes('state=old'));
});
test('missing refresh signatures cannot discard an existing readable history URL',async()=>{
  for(const reply of [response({files:[{id:'photo-1',signed_path:null}]}),{ok:false,status:403}]) {
    const reader=createDeepseekReader({url:origin+'/',storage:{getItem:()=> 'fixture-token'},fetcher:async address=>address.includes('history_messages')?response({chat_messages:[{id:1,role:'USER',files:[{id:'photo-1',file_name:'image.png',is_image:true,signed_path:'/file?file_id=photo-1&state=existing'}]}]}):reply});
    const data=await reader.read({id:session});assert(data.messages[0].markdown.includes('state=existing&ty=p'));
  }
});
test('unavailable signed metadata keeps text and reports the named missing photo without a bogus request',async()=>{
  const reader=createDeepseekReader({url:origin+'/',storage:{getItem:()=> 'fixture-token'},fetcher:async address=>address.includes('history_messages')?response({chat_messages:[{id:1,role:'USER',fragments:[{type:'REQUEST',content:'正文保留'},{type:'FILE',files:[{id:'missing',file_name:'missing.png',is_image:true}]}]}]}):({ok:false,status:403})});
  const data=await reader.read({id:session});assert(data.messages[0].markdown.includes('正文保留'));
  const prepared=await prepareImages(data,{loadImage:()=>{throw new Error('must not request missing image URL');}});
  assert.equal(prepared.assets.length,0);assert.equal(prepared.failures.length,1);assert.equal(prepared.failures[0].filename,'missing.png');assert.equal(prepared.failures[0].url,'');assert(!data.messages[0].markdown.includes('undefined'));
});
