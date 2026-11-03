import test from 'node:test';
import assert from 'node:assert/strict';
import {getPlatform,platforms,hostPatterns} from '../src/lib/platforms.js';
import {buildMarkdown,mergeHistory,sanitizeFilename,safeUrl} from '../src/lib/markdown.js';

test('every reference platform and additional legacy domains has a bounded host rule',()=>{
  assert.equal(platforms.length,22);
  for(const platform of platforms)assert.equal(getPlatform(platform.url)?.id,platform.id);
  assert.equal(getPlatform('https://kimi.moonshot.cn/chat/test')?.id,'kimi');
  assert.equal(getPlatform('https://chat.openai.com/c/test')?.id,'chatgpt');
  assert.equal(getPlatform('https://chatgpt.com.evil.example/c/test'),null);
  assert.equal(getPlatform('https://www.xiaohongshu.com/explore'),null);
  assert.equal(getPlatform('chrome://extensions'),null);
  assert(!hostPatterns.includes('<all_urls>'));
});
test('Markdown keeps source, roles, multilingual content and nested fences without reinterpretation',()=>{
  const conversation={title:'标题: "测试"\n下一行',platform:'ChatGPT',url:'https://chatgpt.com/c/test',exportedAt:'2026-10-09T00:00:00Z',messages:[{role:'assistant',markdown:'## 标题\n\n```python\nprint("中文")\n```\n\n$$\nx^2\n$$\n\n| 列 |\n| --- |\n| 值 |'}]};
  const result=buildMarkdown(conversation);
  assert(result.includes('title: "标题: \\"测试\\"\\n下一行"'));
  assert(result.includes('```python\nprint("中文")'));
  assert(result.includes('## 1. AI'));
  assert(result.includes('$$\nx^2\n$$'));
  const plain=buildMarkdown(conversation,{metadata:false,roles:false});
  assert(!plain.startsWith('---'));
  assert(!plain.includes('## 1. AI'));
});
test('history merges overlap but keeps repeated turns outside overlap',()=>{
  const msg=(markdown,role='assistant')=>({role,markdown});
  assert.deepEqual(mergeHistory([msg('old'),msg('same'),msg('middle')],[msg('middle'),msg('same'),msg('new')]).map(m=>m.markdown),['old','same','middle','same','new']);
  assert.equal(mergeHistory([msg('a'),msg('b')],[msg('a'),msg('b')]).length,2);
  assert.equal(mergeHistory([],[msg('a')]).length,1);
  assert.equal(mergeHistory([msg('a')],[]).length,1);
});
test('filenames work on Windows and unsafe link protocols never survive',()=>{
  assert.equal(sanitizeFilename('CON'),'_CON');
  assert.equal(sanitizeFilename('a/b:c?. '),'a_b_c_');
  assert.equal(safeUrl('javascript:alert(1)'), '');
  assert.equal(safeUrl('data:text/html,x'), '');
  assert.equal(safeUrl('/path','https://chatgpt.com/'),'https://chatgpt.com/path');
});
