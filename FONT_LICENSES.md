# 字体核对记录

核对日期：2026-11-03;适用版本:0.0.1。结论：按本项目当前的调用、分发和导出方式，未发现必须额外购买商业字体许可的用法。此结论不表示所有字体均为开源字体，也不授权从用户系统提取字体重新分发。

| 使用位置 | 字体 | 当前方式与商用条件 |
| --- | --- | --- |
| 界面、HTML、Word 正文 | Microsoft YaHei UI、Microsoft YaHei、Segoe UI，以及浏览器默认 sans-serif | 只指定名称，由用户已授权的操作系统/应用提供字体；项目没有复制微软字体。CSS 字体栈指定这些名称被微软明确允许。 |
| 代码、Markdown 预览、Word 代码段 | Consolas、monospace | 只指定名称，无 Consolas 文件随包分发。 |
| Mermaid 流程图 | 库默认的 Trebuchet MS、Verdana、Arial、sans-serif 等字体栈 | 只使用设备上可用的字体；SVG 保存字体名称，未嵌入这些字体文件。 |
| 数学公式 | KaTeX_AMS、Caligraphic、Fraktur、Main、Math、SansSerif、Script、Size1–4、Typewriter | 60 个字体文件，20 个样式各有 TTF/WOFF/WOFF2。逐个读取 TTF name 表的版权及许可记录，标注 SIL Open Font License 1.1；允许免费商用、随软件分发和文档嵌入，须保留版权与许可证。 |
| 直接生成 PDF 的页码 | PDF 标准字体 Helvetica | pdf-lib 使用 PDF 内置标准字体定义，没有复制 Windows 字体文件。正文为分页画面，不嵌入系统字体文件。 |

## 已落实的分发措施

- KaTeX 字体按依赖原样复制，不裁剪、改名或转换其字体文件。保留名称随原版字体一同分发。
- `licenses/KaTeX-fonts-OFL.txt` 包含版权、Reserved Font Names 及完整 SIL OFL 1.1，构建后放入 `katex/fonts/OFL.txt` 并加入 `THIRD_PARTY_NOTICES.txt`。
- HTML 包含公式时会嵌入 WOFF2；CSS 注释中一同保存完整字体版权及 OFL 文本，离线文件不依赖外部许可链接。
- Word 只保存字体名称和图片，没有嵌入微软字体文件。系统字体渲染得到的图片/PDF 画面不等于复制分发字体软件。
- `pnpm test:fonts` 核对随包字体范围、上游文件字节、20 个 TTF 的许可元数据、完整许可文件和第三方声明。

## 免费商用的边界

OFL 字体可以随收费或免费软件分发，但不能单独售卖字体软件；修改版字体需遵守 Reserved Font Names 条款。使用字体制作的文档不因此必须采用 OFL 许可。

微软雅黑、Segoe UI、Consolas 等不是可随意重新分发的免费字体文件。当前只调用系统字体，无需为 CSS 中写出名称额外购买许可；将来若要把这些字体打包进插件、转换为 WOFF、上传服务器或嵌入应用，需另行取得相应权利。使用仅限非商业用途的外部应用或自行安装的其他字体时，应按其各自许可判断。

## 官方依据与本地证据

- [Microsoft：Font redistribution FAQ](https://learn.microsoft.com/en-us/typography/fonts/font-faq)，其中 Web 章节明确允许 CSS 指定 Windows 字体名称；区分输出内容与字体文件再分发。
- [SIL Open Font License 1.1 官方条款](https://openfontlicense.org/open-font-license-official-text/)。
- 本地 `node_modules/katex/dist/fonts/*.ttf` 的 name ID 0/13/14 元数据：版权归 Design Science, Inc. 与 Khan Academy，许可为 SIL OFL 1.1。不能只依据 KaTeX JavaScript 包的 MIT 标签判断字体。

本记录仅核对字体及其当前分发方式，不是整个项目的知识产权或全部依赖许可证审计。
