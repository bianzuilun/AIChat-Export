import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const root=process.cwd(),stage=path.resolve('artifacts/github-package');
assert.equal(path.dirname(stage),path.join(root,'artifacts'));
const manifest=JSON.parse(await fs.readFile('chrome-extension/manifest.json','utf8'));
const project=JSON.parse(await fs.readFile('package.json','utf8'));
assert.equal(manifest.version,project.version,'Build and source versions must match');
if(process.env.RELEASE_TAG)assert.equal(process.env.RELEASE_TAG,'v'+manifest.version,'Release tag and extension version must match');
await fs.rm(stage,{recursive:true,force:true});
await fs.mkdir(stage,{recursive:true});
await fs.cp('chrome-extension',path.join(stage,'chrome-extension'),{recursive:true});
await fs.cp('licenses',path.join(stage,'licenses'),{recursive:true});
for(const name of ['README.md','README_EN.md','LICENSE','FONT_LICENSES.md'])await fs.copyFile(name,path.join(stage,name));
const metadata={
  name:'@bianzuilun/ai-export',version:manifest.version,
  description:'AI 对话存档：Chrome / Edge 浏览器插件，支持 Markdown、图片保存和批量导出。',
  repository:{type:'git',url:'git+https://github.com/bianzuilun/AIChat-Export.git'},
  homepage:'https://github.com/bianzuilun/AIChat-Export#readme',
  license:'AGPL-3.0-only',
  files:['chrome-extension/','licenses/','README.md','README_EN.md','LICENSE','FONT_LICENSES.md'],
  publishConfig:{registry:'https://npm.pkg.github.com',access:'restricted'}
};
await fs.writeFile(path.join(stage,'package.json'),JSON.stringify(metadata,null,2)+'\n');
console.log(`Prepared ${metadata.name}@${metadata.version}; compiled extension and third-party licenses only.`);
