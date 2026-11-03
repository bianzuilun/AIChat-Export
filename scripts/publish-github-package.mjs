import fs from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';

const stage=path.resolve('artifacts/github-package'),registry='https://npm.pkg.github.com';
const metadata=JSON.parse(await fs.readFile(path.join(stage,'package.json'),'utf8'));
assert.equal(metadata.name,'@bianzuilun/ai-export');
assert.equal(metadata.publishConfig.registry,registry);
assert.equal(metadata.publishConfig.access,'restricted');
assert.equal(metadata.repository.url,'git+https://github.com/bianzuilun/AIChat-Export.git');
assert.equal(metadata.license,'AGPL-3.0-only');
const publishing=process.argv.includes('--publish');
// npm.cmd needs a shell on Windows; invoke npm's JavaScript CLI directly instead.
const npmCli=process.platform==='win32'?path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js'):null;
const npm=args=>execFileSync(npmCli?process.execPath:'npm',npmCli?[npmCli,...args]:args,{cwd:stage,encoding:'utf8',maxBuffer:4*1024*1024});
const [packed]=JSON.parse(npm(['pack','--ignore-scripts','--json',...(publishing?[]:['--dry-run'])]));
assert(packed.size<256*1024*1024);
for(const {path:name} of packed.files) {
  assert(['package.json','README.md','README_EN.md','LICENSE','FONT_LICENSES.md'].includes(name)||name.startsWith('chrome-extension/')||name.startsWith('licenses/'),'Unexpected package entry: '+name);
  assert(!/\.(?:pem|map|crx|zip)$/i.test(name)&&!/(?:^|\/)(?:src|tests|private-keys|node_modules|artifacts|\.github)\//.test(name),name);
  const text=await fs.readFile(path.join(stage,name),'utf8');
  assert(!/-----BEGIN (?:RSA )?PRIVATE KEY-----/.test(text),name);
}
for(const required of ['LICENSE','README_EN.md','chrome-extension/manifest.json','chrome-extension/katex/fonts/OFL.txt','chrome-extension/THIRD_PARTY_NOTICES.txt','licenses/KaTeX-fonts-OFL.txt'])assert(packed.files.some(file=>file.path===required),required);
console.log(`Verified package payload: ${packed.name}@${packed.version}, ${packed.files.length} files, ${packed.size} bytes; no source tree or signing keys.`);
if(!publishing)process.exit(0);
const token=process.env.NODE_AUTH_TOKEN;
assert(token,'Use a GitHub Actions token with packages:write');
async function api(route,allowMissing=false) {
  const response=await fetch('https://api.github.com/'+route,{headers:{authorization:'Bearer '+token,accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},signal:AbortSignal.timeout(30000)});
  if(allowMissing&&response.status===404)return null;
  if(!response.ok)throw new Error(`GitHub package API returned HTTP ${response.status}: ${route}`);
  return response.json();
}
const repository=await api('repos/bianzuilun/AIChat-Export');
assert.equal(repository.full_name.toLowerCase(),'bianzuilun/aichat-export','Publish only from the intended repository');
const packageRoute='users/bianzuilun/packages/npm/ai-export';
function verifyPrivate(info) {
  assert.equal(info.visibility,'private','Package must remain private');
  // REST may omit repository, and GitHub's granular npm registry has no GraphQL support.
  // The published npm metadata below verifies the repository field used for automatic linking.
  if(info.repository)assert.equal(info.repository.full_name.toLowerCase(),'bianzuilun/aichat-export','Package must be linked to this repository');
}
const existing=await api(packageRoute,true);
if(existing)verifyPrivate(existing);
let alreadyPublished=false;
if(existing) {
  const versions=await api(packageRoute+'/versions?per_page=100');
  alreadyPublished=versions.some(version=>version.name===metadata.version);
}
if(!alreadyPublished)npm(['publish',packed.filename,'--ignore-scripts','--access','restricted','--registry',registry]);
const version=JSON.parse(npm(['view',metadata.name+'@'+metadata.version,'--json','--registry',registry]));
assert.equal(version.version,metadata.version);
assert.equal(version.dist?.integrity,packed.integrity,'Published tarball must match the checked payload');
assert.equal(version.repository?.url,metadata.repository.url,'Published metadata must name this repository');
const published=await api(packageRoute);verifyPrivate(published);
console.log('Verified private GitHub package: '+JSON.stringify({name:metadata.name,version:metadata.version,visibility:published.visibility,repository:version.repository.url,url:published.html_url}));
if(process.env.GITHUB_STEP_SUMMARY)await fs.appendFile(process.env.GITHUB_STEP_SUMMARY,`Published **${metadata.name}@${metadata.version}** with private visibility, linked to **bianzuilun/AIChat-Export**.\n\n${published.html_url}\n`);
