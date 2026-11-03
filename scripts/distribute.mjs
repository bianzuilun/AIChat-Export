import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {zipSync,unzipSync} from 'fflate';

const root = process.cwd();
if (path.basename(root) !== 'AiExport') throw new Error('Run from the AiExport project folder.');
const dist = path.join(root,'dist'), keys = path.join(root,'private-keys'), stage = path.join(root,'artifacts','pack');
for (const directory of [dist,keys,stage]) await fs.mkdir(directory,{recursive:true});
const browser = process.env.TEST_CHROME || path.join(process.env.LOCALAPPDATA,'ms-playwright/chromium-1228/chrome-win64/chrome.exe');

async function tree(directory,prefix = '') {
  const entries = {};
  for (const item of await fs.readdir(directory,{withFileTypes:true})) {
    if (item.isSymbolicLink()) throw new Error('Do not package links.');
    const relative = prefix + item.name, absolute = path.join(directory,item.name);
    if (item.isDirectory()) Object.assign(entries,await tree(absolute,relative+'/'));
    else {
      if (/\.(pem|map)$/i.test(item.name)) throw new Error('Private key or source map in package.');
      entries[relative] = new Uint8Array(await fs.readFile(absolute));
    }
  }
  return entries;
}
async function pack(source,label,keyLabel=label) {
  // Native Chromium creates and signs CRX3; temporary writes stay inside artifacts.
  const staged = path.join(stage,label);
  if(path.dirname(staged)!==stage||!staged.startsWith(root+path.sep))throw new Error('Unsafe staging path');
  await fs.rm(staged,{recursive:true,force:true});
  await fs.mkdir(staged,{recursive:true});
  await fs.cp(source,staged,{recursive:true});
  const key = path.join(keys,keyLabel+'.pem');
  const keyExists = await fs.access(key).then(()=>true,()=>false);
  const result = spawnSync(browser,[`--user-data-dir=${path.join(stage,'profile-'+label)}`,`--pack-extension=${staged}`, ...(keyExists ? [`--pack-extension-key=${key}`] : []),'--no-message-box','--no-first-run'],{windowsHide:true,timeout:60000,encoding:'utf8'});
  if (result.error || result.status !== 0) throw new Error(result.error?.message || result.stderr || 'Chromium packing failed.');
  if (!keyExists) await fs.rename(staged+'.pem',key);
  await fs.copyFile(staged+'.crx',path.join(dist,label+'.crx'));
  console.log('Packed '+label+'.crx');
}
const current = path.join(root,'chrome-extension');
const version=JSON.parse(await fs.readFile(path.join(current,'manifest.json'),'utf8')).version;
await pack(current,`ai-export-v${version}`,'ai-export');

const installFiles = await tree(current,'AI-对话存档/');
installFiles['安装说明.md'] = new Uint8Array(await fs.readFile('INSTALL.md'));
await fs.writeFile(path.join(dist,`ai-export-v${version}.zip`),zipSync(installFiles,{level:6}));
const sources = {};
for (const name of ['src','scripts','tests','licenses','docs','.github']) Object.assign(sources,await tree(name,name+'/'));
for (const name of ['package.json','pnpm-lock.yaml','pnpm-workspace.yaml','.gitignore','README.md','INSTALL.md','PROVENANCE.md','SOURCE_REVIEW.md','CHANGELOG.md','FONT_LICENSES.md']) sources[name] = new Uint8Array(await fs.readFile(name));
await fs.writeFile(path.join(dist,`ai-export-source-v${version}.zip`),zipSync(sources,{level:6}));
const checksums = [];
for (const name of (await fs.readdir(dist)).filter(name => /\.(crx|zip)$/.test(name))) {
  const bytes = await fs.readFile(path.join(dist,name));
  if (name.endsWith('.crx')) {
    if (bytes.toString('ascii',0,4) !== 'Cr24' || bytes.readUInt32LE(4) !== 3) throw new Error('Invalid CRX3 envelope.');
    const archive = unzipSync(bytes.subarray(12+bytes.readUInt32LE(8)));
    if (!archive['manifest.json']) throw new Error('CRX manifest missing.');
    if (Object.keys(archive).some(entry => /\.(map|pem)$/.test(entry) || entry.startsWith('src/'))) throw new Error('Source or signing key leak.');
    console.log(`${name}: CRX3, ${Object.keys(archive).length} packaged files`);
  }
  checksums.push(crypto.createHash('sha256').update(bytes).digest('hex')+'  '+name);
}
await fs.writeFile(path.join(dist,'SHA256SUMS.txt'),checksums.join('\n')+'\n');
