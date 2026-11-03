import test from 'node:test';
import assert from 'node:assert/strict';
import {imageReferences,rewriteImages,imageUrl,boundedImageResponse,MAX_IMAGE_BYTES,prepareImages} from '../src/lib/images.js';
import {buildMarkdown,labels} from '../src/lib/markdown.js';
import {deepseekMessages} from '../src/lib/deepseek.js';
import {yuanbaoMessage} from '../src/lib/yuanbao.js';

test('image discovery includes references and nested links but excludes code examples',()=>{
  const markdown='![上传](https://img.test/upload.png)\n\n[![生成][photo]](https://example.com)\n\n[photo]: https://img.test/generated.png\n\n`![示例](https://img.test/code.png)`\n\n```md\n![示例](https://img.test/code.png)\n```';
  assert.deepEqual(imageReferences(markdown).map(ref=>ref.url),['https://img.test/upload.png','https://img.test/generated.png']);
  const changed=rewriteImages(markdown,new Map([['https://img.test/upload.png','images/1.png'],['https://img.test/generated.png','images/2.png']]));
  assert(changed.includes('![上传](<images/1.png>)'));assert(changed.includes('[![生成](<images/2.png>)]'));assert(changed.includes('`![示例](https://img.test/code.png)`'));
  const same='![示例](https://img.test/code.png)';
  const protectedResult=rewriteImages(`${same}\n\n\`\`\`md\n${same}\n\`\`\``,new Map([['https://img.test/code.png','images/code.png']]));
  assert(protectedResult.includes('```md\n'+same));
});
test('image URLs allow raster data and reject executable or SVG payloads',()=>{
  assert.equal(imageUrl('javascript:alert(1)'),'');assert.equal(imageUrl('data:image/svg+xml;base64,AAAA'),'');
  assert.equal(imageUrl('data:image/png;base64,AAAA'),'data:image/png;base64,AAAA');
  assert.equal(imageUrl('/photo.png','https://example.com/a'),'https://example.com/photo.png');
});
test('photo attachments named image.png are downloaded even when represented as ordinary links',()=>{
  const markdown='[image.png](https://cdn.test/download?id=1)\n\n[查看原图](https://cdn.test/generated.webp?signature=abc)';
  assert.equal(imageReferences(markdown).length,2);
  const result=rewriteImages(markdown,new Map([['https://cdn.test/download?id=1','images/upload.png']]));
  assert(result.includes('![image.png](<images/upload.png>)'));
});
test('image response is bounded even when content length is absent',async()=>{
  const response=new Response(new ReadableStream({start(controller){controller.enqueue(new Uint8Array(MAX_IMAGE_BYTES));controller.enqueue(new Uint8Array(1));controller.close();}}),{headers:{'content-type':'image/png'}});
  await assert.rejects(boundedImageResponse(response),/20 MB/);
  await assert.rejects(boundedImageResponse(new Response('Forbidden',{status:403})),/403/);
});
test('image cache deduplicates bytes, keeps local references and records failure without mutating source',async()=>{
  const original={title:'图片',url:'https://example.com/chat',messages:[{role:'user',markdown:'![上传](https://img.test/a.png)\n![重复](https://img.test/a.png)\n![过期](https://img.test/b.png)'}]};
  const before=JSON.stringify(original),calls=[];
  const prepared=await prepareImages(original,{loadImage:async url=>{calls.push(url);if(url.endsWith('b.png'))throw new Error('HTTP 403');return {extension:'png',dataUrl:'data:image/png;base64,AAAA',bytes:new Uint8Array([1]),mime:'image/png'};}});
  assert.equal(calls.length,2);assert.equal(prepared.assets.length,1);assert.equal(prepared.failures.length,1);assert(prepared.localConversation.messages[0].markdown.includes('images/image-001.png'));assert.equal(JSON.stringify(original),before);
});
test('all human role labels say 用户 and API readers preserve user/generated image references',()=>{
  assert.equal(labels.user,'用户');assert(buildMarkdown({title:'角色',messages:[{role:'user',markdown:'正文'}]},{metadata:false}).includes('## 1. 用户'));
  const ds=deepseekMessages([{id:1,role:'USER',fragments:[{type:'FILE',files:[{file_name:'image.png',url:'https://img.test/upload.png'}]}]},{id:2,role:'ASSISTANT',fragments:[{type:'IMAGE',url:'https://img.test/generated.png'}]}]);
  assert.equal(ds.length,2);assert.equal(imageReferences(ds[0].markdown).length,1);assert.equal(imageReferences(ds[1].markdown).length,1);
  for(const speaker of ['human','ai'])assert.equal(imageReferences(yuanbaoMessage({speaker,speechesV2:[{content:[{type:'image',url:'https://img.test/photo.png'}]}]},'https://yuanbao.tencent.com').markdown).length,1);
});
