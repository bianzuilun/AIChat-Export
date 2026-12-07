# AI 对话存档

[English](README_EN.md) | 简体中文

一个用于 Chrome 和 Edge 的开源浏览器扩展，可将 AI 网页中的对话保存到本地。它支持选择消息、保存对话图片、批量导出历史会话，并默认使用 Markdown 格式。

## 功能

- 导出全部消息、仅 AI 回答或手动选择的消息。
- 保留代码、表格、链接、LaTeX 公式和 Mermaid 源码。
- 保存用户上传的图片和 AI 生成的图片。
- 批量选择历史会话，并按会话生成文件后打包为 ZIP。
- 在浏览器本地完成文档转换。

| 格式 | 保存内容 |
| --- | --- |
| Markdown（`.md`） | 有图片时生成 ZIP，包含 Markdown 文件和 `images` 文件夹；无图片时直接生成 `.md` |
| Word（`.docx`） | 可编辑的正文、代码和表格，图片写入文档 |
| HTML（`.html`） | 可离线查看，图片和公式字体嵌入文件 |
| PDF（`.pdf`） | 支持单条和批量保存，保留图片与公式外观 |
| Excel（`.xlsx`） | 保存对话内容及回答中的表格 |
| JSON（`.json`） | 保存结构化对话数据 |
| TXT（`.txt`） | 保存纯文本，图片保留完整在线链接 |
| 长图（`.png`） | 将选中的对话保存为图片 |

## 安装

1. 前往 [Releases](https://github.com/bianzuilun/AIChat-Export/releases/latest)，下载最新版 `ai-export-v版本号.zip` 并解压。
2. Chrome 打开 `chrome://extensions`；Edge 打开 `edge://extensions`。
3. 启用“开发者模式”，点击“加载已解压的扩展程序”。
4. 选择解压后的 **AI-对话存档** 文件夹；该文件夹中应直接包含 `manifest.json`。
5. 刷新已经打开的 AI 网页。

更新时，用新版文件覆盖原扩展目录，在扩展管理页点击“重新加载”，然后刷新 AI 网页并重新打开导出窗口。

本次重新发布的 v0.0.1 CRX 使用新签名密钥。使用旧签名 CRX 的用户需重新安装，并停用旧扩展以免出现重复按钮。

## 使用

### 界面语言

默认跟随 Chrome 或 Edge 的界面语言。浏览器使用系统语言时，扩展也会跟随。支持简体中文、繁體中文、English、日本語、한국어、Français、Deutsch、Español 和 Português (Brasil)。未支持的浏览器语言使用英文。

点击浏览器工具栏中的扩展图标，在「界面语言」中选择语言，或选「跟随浏览器」恢复自动选择。设置保存在当前浏览器配置中。网页上的「导出对话」按钮会立即更新，已打开的导出工作区请关闭后重新打开。预览和导出文件中的角色标题使用所选语言，对话正文保留原文。

### 导出当前对话

1. 打开 AI 网站上的一条对话，等待消息加载完成。
2. 点击网页右下角的“导出对话”，或点击浏览器工具栏中的扩展图标。
3. 选择消息和导出格式，检查预览后点击保存。

需要更早的消息时，启用“滚动加载历史”并重新读取。网页中的折叠内容请先展开。保存图片时，如果浏览器请求图片域名访问权限，请允许后继续。

### 批量保存历史会话

打开导出界面的批量保存入口，选择历史会话和格式，再点击“保存 ZIP”。DeepSeek 和腾讯元宝可以直接读取历史会话；其他网站请先展开历史栏并加载需要导出的会话。

### 查看导出的图片

Markdown ZIP 解压后，请保持 `.md` 文件与 `images` 文件夹的相对位置。Word 和 HTML 的图片已经写入文件；TXT 保存图片的在线链接。

## 支持的平台

ChatGPT、Claude、Gemini、DeepSeek、豆包、Kimi、千问、Qwen、腾讯元宝、Grok、Google AI Studio、文心、智谱清言、Poe、腾讯 ima、懒人 Chat、WorkBuddy、扣子 / Coze、问小白、Qwen Work、纳米 AI、小红书 AI。

网站页面结构会不定期变化。如果某个平台无法读取完整消息，请提交 Issue，并附上平台名称、问题现象和扩展版本。

## 许可证

本项目采用 [GNU Affero General Public License v3.0 only](LICENSE)（`AGPL-3.0-only`）许可。项目包含的第三方依赖、字体和素材继续遵循各自的许可证，详见 [THIRD_PARTY_NOTICES.txt](chrome-extension/THIRD_PARTY_NOTICES.txt) 和 [FONT_LICENSES.md](FONT_LICENSES.md)。
