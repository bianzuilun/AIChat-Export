import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const root=path.resolve('chrome-extension');
async function fonts(directory) {
  const found=[];
  for(const entry of await fs.readdir(directory,{withFileTypes:true})) {
    const absolute=path.join(directory,entry.name);
    if(entry.isDirectory())found.push(...await fonts(absolute));
    else if(/\.(?:ttf|otf|woff2?)$/i.test(entry.name))found.push(absolute);
  }
  return found;
}
function nameRecords(bytes) {
  let table;
  for(let i=0;i<bytes.readUInt16BE(4);i++) {
    const at=12+16*i;
    if(bytes.toString('ascii',at,at+4)==='name')table=bytes.readUInt32BE(at+8);
  }
  assert.notEqual(table,undefined,'Font must contain a readable name table');
  const strings=table+bytes.readUInt16BE(table+4),records=[];
  for(let i=0;i<bytes.readUInt16BE(table+2);i++) {
    const at=table+6+i*12,id=bytes.readUInt16BE(at+6);
    if(![0,13,14].includes(id))continue;
    const start=strings+bytes.readUInt16BE(at+10),text=Buffer.from(bytes.subarray(start,start+bytes.readUInt16BE(at+8)));
    const platform=bytes.readUInt16BE(at);
    records.push({id,text:platform===0||platform===3?text.swap16().toString('utf16le'):text.toString()});
  }
  return records;
}
const license=await fs.readFile('licenses/KaTeX-fonts-OFL.txt','utf8');
assert(license.includes('SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007'));
assert(license.includes('OTHER DEALINGS IN THE FONT SOFTWARE.'));
assert.equal(await fs.readFile(path.join(root,'katex/fonts/OFL.txt'),'utf8'),license);
assert((await fs.readFile(path.join(root,'THIRD_PARTY_NOTICES.txt'),'utf8')).includes(license));
const files=await fonts(root),families=new Set();
assert.equal(files.length,60,'Unexpected font added or removed: review its license');
for(const absolute of files) {
  const relative=path.relative(root,absolute).split(path.sep).join('/');
  assert(/^katex\/fonts\/KaTeX_[\w-]+\.(ttf|woff2?)$/.test(relative),'Unreviewed bundled font: '+relative);
  const bytes=await fs.readFile(absolute),upstream=await fs.readFile(path.join('node_modules/katex/dist/fonts',path.basename(absolute)));
  assert(bytes.equals(upstream),'Font bytes must remain unmodified: '+relative);
  if(!absolute.endsWith('.ttf'))continue;
  const records=nameRecords(bytes),declaration=records.find(record=>record.id===13)?.text;
  assert(declaration?.includes('SIL Open Font License, Version 1.1'),relative);
  for(const holder of ['Design Science','Khan Academy'])assert(declaration.includes(holder)&&license.includes(holder),relative);
  const family=declaration.match(/Reserved Font Name (KaTeX_\w+)/)?.[1];
  assert(family&&license.includes(family),relative);families.add(family);
}
assert.equal(files.filter(name=>name.endsWith('.ttf')).length,20);
console.log(`PASS: ${files.length} unmodified KaTeX font files, 20 SIL OFL 1.1 declarations, ${families.size} reserved family names, complete bundled license; no Microsoft font files.`);
