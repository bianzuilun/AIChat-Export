import {build} from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {hostPatterns} from '../src/lib/platforms.js';

const out = path.resolve('chrome-extension');
if(path.dirname(out)!==path.resolve('.') || path.basename(out)!=='chrome-extension')throw new Error('Invalid generated output path');
await fs.rm(out,{recursive:true,force:true});
await fs.mkdir(out, {recursive:true});
const manifest = JSON.parse(await fs.readFile('src/manifest.json', 'utf8'));
manifest.host_permissions = hostPatterns;
manifest.content_scripts = [{matches:hostPatterns, js:['content.js'], run_at:'document_idle'}];
await fs.writeFile(path.join(out,'manifest.json'), JSON.stringify(manifest,null,2));
await build({entryPoints:['src/background.js','src/popup.js','src/workspace.js'],outdir:out,bundle:true,format:'esm',splitting:true,minify:true,chunkNames:'chunks/[name]-[hash]',target:'chrome120',legalComments:'linked',loader:{'.woff2':'file','.woff':'file','.ttf':'file'}});
await build({entryPoints:['src/content.js'],outfile:path.join(out,'content.js'),bundle:true,format:'iife',minify:true,target:'chrome120',legalComments:'linked'});
await fs.cp('src/_locales',path.join(out,'_locales'),{recursive:true});
for (const name of ['popup.html','workspace.html','styles.css']) await fs.copyFile(`src/${name}`,path.join(out,name));
await fs.mkdir(path.join(out,'katex'), {recursive:true});
await fs.cp('node_modules/katex/dist/fonts',path.join(out,'katex/fonts'),{recursive:true});
await fs.copyFile('node_modules/katex/dist/katex.min.css',path.join(out,'katex/katex.min.css'));
const fontLicense=await fs.readFile('licenses/KaTeX-fonts-OFL.txt','utf8');
await fs.writeFile(path.join(out,'katex/fonts/OFL.txt'),fontLicense);
await fs.mkdir(path.join(out,'icons'),{recursive:true});
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#154bd8"/><path d="M37 25h35l20 20v59H37z" fill="white"/><path d="M72 25v20h20" fill="#bcd0ff"/><path d="M64 53v29m-12-12 12 12 12-12M52 94h24" fill="none" stroke="#154bd8" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
for(const size of [16,48,128]) await sharp(Buffer.from(svg)).resize(size,size).png().toFile(path.join(out,`icons/${size}.png`));
const notices=[];
for(const entry of await fs.readdir('node_modules/.pnpm',{withFileTypes:true})) {
  if(!entry.isDirectory()||entry.name==='node_modules')continue;
  const dir=path.join('node_modules/.pnpm',entry.name,'node_modules');
  for(const packageEntry of await fs.readdir(dir,{withFileTypes:true}).catch(()=>[])) {
    if(!packageEntry.isDirectory())continue;
    const dirs=packageEntry.name.startsWith('@') ? (await fs.readdir(path.join(dir,packageEntry.name))).map(name=>path.join(dir,packageEntry.name,name)) : [path.join(dir,packageEntry.name)];
    for(const pkgDir of dirs) {
      try {
        const pkg=JSON.parse(await fs.readFile(path.join(pkgDir,'package.json'),'utf8'));
        const licenseFile=(await fs.readdir(pkgDir)).find(name=>/^(LICENSE|LICENCE|COPYING)(\.|$)/i.test(name));
        if(licenseFile)notices.push(`${pkg.name}@${pkg.version}\n${await fs.readFile(path.join(pkgDir,licenseFile),'utf8')}`);
      }catch{}
    }
  }
}
notices.push('KaTeX font files (SIL OFL 1.1; separate from the MIT-licensed JavaScript)\n'+fontLicense);
await fs.writeFile(path.join(out,'THIRD_PARTY_NOTICES.txt'),[...new Set(notices)].join('\n\n────────────────────────\n\n').replaceAll('\r\n','\n'));
console.log(`Built ${manifest.name}: ${out}`);
