export const answer='<h2>导出测试</h2><p>中文、English 和 emoji 📝。<strong>保留粗体</strong>与<a href="https://example.com/reference">参考链接</a>。</p><ul><li>第一项<ul><li>嵌套项</li></ul></li><li>第二项</li></ul><pre><code class="language-python">print("中文")\n# ``` appears inside code\n</code><button>复制代码</button></pre><table><thead><tr><th>平台</th><th>格式</th></tr></thead><tbody><tr><td>ChatGPT</td><td>Markdown | HTML</td></tr></tbody></table><span class="katex"><span class="katex-mathml"><math><semantics><annotation encoding="application/x-tex">x^2 + y^2</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">视觉公式</span></span><div class="katex-display"><span class="katex"><math><annotation encoding="application/x-tex">\\frac{a}{b}</annotation></math></span></div><pre><code class="language-mermaid">graph LR\n A[问题] --&gt; B[答案]</code></pre><div data-thinking>已展开的思考内容</div><button>重新生成</button><script>window.injected=true</script>';
import {uploadImage,generatedImage} from './image-fixtures.mjs';
const question=`<p>请帮我保存这段对话。</p><button aria-label="查看上传图片"><img src="${uploadImage}" alt="用户上传 image.png"></button>`;
const wrapper=(tag,attrs,content)=>`<${tag} ${attrs}>${content}${content===answer?`<img src="${generatedImage}" alt="AI生成 image.png">`:''}</${tag}>`;
const pair=(tag,userAttrs,aiAttrs)=>wrapper(tag,userAttrs,question)+wrapper(tag,aiAttrs,answer);
export function fixture(platform,number=1) {
  const ids={chatgpt:()=>pair('div','data-message-author-role="user" data-message-id="u1"','data-message-author-role="assistant" data-message-id="a1"'),
    claude:()=>pair('div','class="font-user-message"','class="font-claude-message standard-markdown"'),
    gemini:()=>wrapper('user-query','',question)+wrapper('model-response','',answer),
    deepseek:()=>pair('div','class="ds-message" data-role="user"','class="ds-message" data-role="assistant"'),
    doubao:()=>`<div data-testid="message-list"><section data-testid="send_message"><div>${wrapper('div','data-testid="message_content"',question)}</div></section><section data-testid="receive_message"><div>${wrapper('div','data-testid="message_content"',answer)}</div></section></div>`,
    kimi:()=>pair('div','class="chat-content-item chat-content-item-user"','class="chat-content-item chat-content-item-assistant"'),
    qianwen:()=>pair('div','data-chat-question-wrap','data-chat-answers-wrap data-role="assistant"'),
    qwen:()=>pair('div','data-chat-question-wrap','data-chat-answers-wrap data-role="assistant"'),
    yuanbao:()=>pair('div','class="agent-chat__list__item agent-chat__list__item--user"','class="agent-chat__list__item agent-chat__list__item--ai"'),
    grok:()=>pair('div','data-testid="message" data-role="user"','data-testid="message" data-role="assistant"'),
    studio:()=>pair('ms-chat-turn','data-turn-role="user"','data-turn-role="model"'),
    yiyan:()=>pair('div','class="c-question"','class="c-answer"'),
    chatglm:()=>pair('div','class="conversation-item user-message"','class="conversation-item assistant-message"'),
    poe:()=>pair('div','class="ChatMessage_messageRow human"','class="ChatMessage_messageRow bot"'),
    ima:()=>wrapper('div','class="_userBubbleWrap_fixture"',question)+wrapper('div','class="_chatMainBubble_fixture" data-role="assistant"',answer),
    lazyman:()=>pair('div','class="chat-item" data-role="user"','class="chat-item" data-role="assistant"'),
    workbuddy:()=>pair('div','data-message-id="u1" data-role="user"','data-message-id="a1" data-role="assistant"'),
    coze:()=>pair('div','data-testid="chat-message" data-role="user"','data-testid="chat-message" data-role="assistant"'),
    wenxiaobai:()=>pair('div','data-message-id="u1" data-role="user"','data-message-id="a1" data-role="assistant"'),
    qwenwork:()=>pair('div','data-role="user"','data-role="assistant"'),
    nami:()=>`<div id="message-list">${pair('div','data-id="u1" data-role="user"','data-id="a1" data-role="assistant"')}</div>`,
    xiaohongshu:()=>`<div class="round-item"><div class="question">${question}</div><div class="answer-content">${answer}<img src="${generatedImage}" alt="AI生成 image.png"></div></div>`};
  const route=platform.links.find(l=>!['/space/'].includes(l))||'/chat/';
  return `<!doctype html><html><head><meta charset="utf-8"><title>${platform.name} 示例对话 ${number}</title><style>body{font:16px sans-serif;margin:20px}main{margin-left:160px;padding:20px;max-height:500px;overflow-y:auto}aside{position:fixed;width:150px}pre{white-space:pre-wrap}button{display:inline-block}</style></head><body><aside><a href="${route}fixture-one">示例对话一</a><br><a href="${route}fixture-two">示例对话二</a></aside><main>${ids[platform.id]()}</main></body></html>`;
}
