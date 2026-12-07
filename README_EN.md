# AI Conversation Archive

English | [简体中文](README.md)

An open-source Chrome and Edge extension for saving conversations from AI websites to local files. It supports selective export, image archiving, batch export of conversation history, and uses Markdown as the default format.

## Features

- Export all messages, AI responses only, or a custom selection.
- Preserve code blocks, tables, links, LaTeX formulas, and Mermaid source.
- Save both user-uploaded images and AI-generated images.
- Select multiple conversations and download them together as a ZIP archive.
- Convert documents locally in the browser.

| Format | Output |
| --- | --- |
| Markdown (`.md`) | Creates a ZIP containing the Markdown file and an `images` folder when images are present; otherwise downloads the `.md` file directly |
| Word (`.docx`) | Editable text, code, and tables with images embedded in the document |
| HTML (`.html`) | A self-contained page for offline viewing, with images and formula fonts embedded |
| PDF (`.pdf`) | Single or batch export with images and formula appearance preserved |
| Excel (`.xlsx`) | Conversation content and tables found in responses |
| JSON (`.json`) | Structured conversation data |
| TXT (`.txt`) | Plain text with complete online image URLs |
| Long image (`.png`) | The selected conversation rendered as an image |

## Installation

1. Open the [latest Release](https://github.com/bianzuilun/AIChat-Export/releases/latest), download `ai-export-v<version>.zip`, and extract it.
2. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
3. Enable **Developer mode** and choose **Load unpacked**.
4. Select the extracted **AI-对话存档** folder. Its top level should contain `manifest.json`.
5. Refresh any AI website tabs that were already open.

To update, replace the files in the loaded extension folder, click **Reload** on the extensions page, refresh the AI website, and reopen the export window.

The reissued v0.0.1 CRX has a new signing key and extension ID. If you installed the earlier CRX, install the new copy and disable the old extension to avoid duplicate buttons.

## Usage

### Interface language

The extension follows the display language of Chrome or Edge by default. When the browser follows your operating system, the extension follows it too. Available languages are English, Simplified Chinese, Traditional Chinese, Japanese, Korean, French, German, Spanish, and Brazilian Portuguese. Other browser languages fall back to English.

Click the extension icon in the browser toolbar and choose an **Interface language**, or choose **Use browser language** to switch back to automatic selection. Your choice is saved in the current browser profile. The button on AI pages updates immediately. Reopen an existing export workspace to apply the change there. Role headings in previews and exports use the selected language. Conversation text stays in its original language.

### Export the current conversation

1. Open a conversation on a supported AI website and wait for its messages to finish loading.
2. Click **Export conversation** in the lower-right corner of the page, or click the extension icon in the browser toolbar.
3. Select the messages and output format, review the preview, and save the file.

Enable **Load older messages** and choose **Read again** when you need older messages. Expand collapsed content on the website first. If the browser asks for permission to access an image domain, allow it to continue saving the images.

### Export multiple conversations

Choose **Batch export**, select the conversations and format, then choose **Save ZIP**. DeepSeek and Tencent Yuanbao history can be read directly. On other websites, open the history sidebar and load the conversations you want to export first.

### View exported images

After extracting a Markdown ZIP, keep the `.md` file and the `images` folder in their original relative locations. Images are embedded in Word and HTML files. TXT exports keep the online image URLs.

## Supported platforms

ChatGPT, Claude, Gemini, DeepSeek, Doubao, Kimi, Qianwen, Qwen, Tencent Yuanbao, Grok, Google AI Studio, ERNIE Bot, Zhipu Qingyan, Poe, Tencent ima, Lanren Chat, WorkBuddy, Coze, Wenxiaobai, Qwen Work, Nano AI, and Xiaohongshu AI.

Website interfaces change over time. If a platform no longer exports complete messages, open an Issue with the platform name, the observed behavior, and the extension version.

## License

This project is licensed under the [GNU Affero General Public License v3.0 only](LICENSE) (`AGPL-3.0-only`). Bundled third-party dependencies, fonts, and assets remain under their respective licenses; see [THIRD_PARTY_NOTICES.txt](chrome-extension/THIRD_PARTY_NOTICES.txt) and [FONT_LICENSES.md](FONT_LICENSES.md).
