import fs from 'node:fs/promises';

export async function releaseDocuments() {
  const files = {};
  for (const name of ['README.md','README_EN.md','FONT_LICENSES.md','LICENSE','INSTALL.md']) {
    const text = await fs.readFile(name,'utf8');
    files[name === 'INSTALL.md' ? '安装说明.md' : name] = Buffer.from(
      text.replaceAll('(chrome-extension/', '(AI-对话存档/')
    );
  }
  files['licenses/KaTeX-fonts-OFL.txt'] = await fs.readFile('licenses/KaTeX-fonts-OFL.txt');
  return files;
}
