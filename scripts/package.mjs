import {releaseDocuments} from './release-documents.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {zipSync} from 'fflate';
import crypto from 'node:crypto';
const files={};
async function addTree(dir,prefix) {
  for(const entry of await fs.readdir(dir,{withFileTypes:true})) {
    const absolute=path.join(dir,entry.name),name=prefix+'/'+entry.name;
    if(entry.isDirectory())await addTree(absolute,name);
    else files[name]=new Uint8Array(await fs.readFile(absolute));
  }
}
await addTree('chrome-extension','AI-对话存档');
Object.assign(files,await releaseDocuments());
const bytes=zipSync(files,{level:6});
const manifest=JSON.parse(await fs.readFile('chrome-extension/manifest.json','utf8'));
const filename=`AI-对话存档-Chrome-v${manifest.version}.zip`;
await fs.writeFile(filename,bytes);
await fs.mkdir('artifacts',{recursive:true});
const checksum=crypto.createHash('sha256').update(bytes).digest('hex');
await fs.writeFile('artifacts/package.sha256',`${checksum}  ${filename}\n`);
console.log(`${filename}: ${bytes.length} bytes, SHA256 ${checksum}`);
