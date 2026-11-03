import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const reference = process.argv[2];
if (!reference) throw new Error('Pass the installed reference extension js directory for read-only comparison.');
async function sourceFiles(directory) {
  const files = [];
  for (const entry of await fs.readdir(directory,{withFileTypes:true})) {
    const absolute = path.join(directory,entry.name);
    if (entry.isDirectory()) files.push(...await sourceFiles(absolute));
    else if (/\.js$/.test(entry.name)) files.push(absolute);
  }
  return files;
}
// Exact lexical runs only. This is NOT an AST or substantial-similarity determination.
const tokens = text => text.match(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|[\p{L}\p{N}_$]+|[^\s]/gu) ?? [];
const selected = (await fs.readdir(reference)).filter(name => /Pack|Message|DeepseekBatchExport|DeepseekStateReader/.test(name) && name.endsWith('.js'));
const width = 36, known = new Map();
for (const filename of selected) {
  const items = tokens(await fs.readFile(path.join(reference,filename),'utf8'));
  for (let index = 0; index <= items.length-width; index++) known.set(items.slice(index,index+width).join('\0'),filename);
}
const hits = [];
const ours = await sourceFiles('src');
for (const filename of ours) {
  const items = tokens(await fs.readFile(filename,'utf8'));
  for (let index = 0; index <= items.length-width; index++) {
    const match = known.get(items.slice(index,index+width).join('\0'));
    if (match) { hits.push({file:filename,reference:match,tokenOffset:index}); index += width-1; }
  }
}
const original = path.join(path.dirname(process.cwd()),'AiExport');
const originalState = [];
for (const relative of [...await sourceFiles(path.join(original,'src')),path.join(original,'package.json'),path.join(original,'scripts','build.mjs'),path.join(original,'scripts','package.mjs')]) {
  originalState.push({file:path.relative(original,relative),sha256:crypto.createHash('sha256').update(await fs.readFile(relative)).digest('hex')});
}
await fs.mkdir('artifacts',{recursive:true});
await fs.writeFile('artifacts/source-review.json',JSON.stringify({at:new Date().toISOString(),referenceFiles:selected,projectFileCount:ours.length,exactTokenRunLength:width,hits,originalState,limitations:'Only exact token runs against selected reference files; misses renamed/restructured/semantically similar code. No legal clearance; excludes third-party bundles.'},null,2));
console.log(JSON.stringify({referenceFileCount:selected.length,projectFileCount:ours.length,exactTokenRunLength:width,hits},null,2));
