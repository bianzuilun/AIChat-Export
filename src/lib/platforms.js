import {uiText} from './i18n.js';
// Website compatibility selectors inherited from the earlier project.
// Some were learned while inspecting a reference extension; see PROVENANCE.md.
export const platforms = [
  {id:'chatgpt',name:'ChatGPT',hosts:['chatgpt.com','chat.openai.com'],url:'https://chatgpt.com/',
    groups:['[data-message-author-role]'],user:'[data-message-author-role="user"], [data-turn="user"], [data-user-message-bubble], [class~="group/user-message"]',assistant:'[data-message-author-role="assistant"], [data-turn="assistant"], [data-conversation-role="assistant"], .agent-turn',body:['.markdown','.whitespace-pre-wrap'],links:['/c/']},
  {id:'claude',name:'Claude',hosts:['claude.ai'],url:'https://claude.ai/',
    groups:['[data-testid="user-message"], .font-user-message, .font-claude-message','.user-message, .standard-markdown'],user:'.font-user-message, .user-message, [data-testid="user-message"]',assistant:'.font-claude-message, .standard-markdown',body:['.standard-markdown'],links:['/chat/']},
  {id:'gemini',name:'Gemini',hosts:['gemini.google.com'],url:'https://gemini.google.com/',
    groups:['user-query, model-response','.user-query, .model-response'],user:'user-query, .user-query',body:['.user-query-content','message-content','.model-response-text','.markdown'],links:['/app/']},
  {id:'deepseek',name:'DeepSeek',hosts:['chat.deepseek.com'],url:'https://chat.deepseek.com/',
    groups:['[data-msgid], [data-message-id]','[class*="ds-message"]','.ds-markdown, [class*="fbb737a4"]'],user:'[data-role="user"], [data-message-author-role="user"], [class*="fbb737a4"]',assistant:'.ds-markdown',body:['.ds-markdown'],links:['/a/chat/s/','/chat/']},
  {id:'doubao',get name(){return uiText('doubao');},hosts:['doubao.com'],url:'https://www.doubao.com/chat/',
    groups:['[data-testid="message_content"]','[data-message-id], [data-testid="chat-message"]','[class*="message-item"]'],user:'[data-role="user"], [data-testid="user-message"], [class*="user-message"], [class*="message-user"]',body:['[data-testid="message_text_content"]','[class*="flow-markdown"]','[class*="markdown"]'],links:['/chat/']},
  {id:'kimi',name:'Kimi',hosts:['kimi.com','kimi.moonshot.cn'],url:'https://www.kimi.com/',
    groups:['.chat-content-item','.chat-content-item-user, .chat-content-item-assistant','[data-message-id]'],user:'.chat-content-item-user, [class*="user"], [data-role="user"]',body:['.markdown','.segment-content','.chat-content'],links:['/chat/']},
  {id:'qianwen',get name(){return uiText('qianwen');},hosts:['qianwen.com','tongyi.aliyun.com'],url:'https://www.qianwen.com/',
    groups:['[data-chat-question-wrap], [data-chat-answers-wrap]','[class*="questionItem-"], [class*="answerItem-"]','.question-text-card, .qk-markdown','[data-message-id]'],user:'[data-chat-question-wrap], [class*="questionItem-"], .question-text-card',assistant:'[data-chat-answers-wrap], .qk-markdown',body:['.qk-markdown','[class*="markdown"]'],links:['/chat/']},
  {id:'qwen',name:'Qwen',hosts:['chat.qwen.ai'],url:'https://chat.qwen.ai/',
    groups:['[data-chat-question-wrap], [data-chat-answers-wrap]','[class*="questionItem-"], [class*="answerItem-"]','[data-message-id]'],user:'[data-chat-question-wrap], [class*="questionItem-"], [data-role="user"]',assistant:'[data-chat-answers-wrap], .qk-markdown',body:['.qk-markdown','.markdown-prose','[class*="markdown"]'],links:['/c/','/chat/']},
  {id:'yuanbao',get name(){return uiText('yuanbao');},hosts:['yuanbao.tencent.com'],url:'https://yuanbao.tencent.com/',
    groups:['.agent-chat__list__item','[data-message-id]'],user:'.agent-chat__list__item--user, .agent-chat__list__item--human, [data-role="user"]',assistant:'.agent-chat__list__item--ai, .agent-chat__list__item--assistant',body:['.agent-chat__list__item__content','.hyc-common-markdown','.agent-chat__conv'],links:['/chat/']},
  {id:'grok',name:'Grok',hosts:['grok.com'],url:'https://grok.com/',
    groups:['[data-testid="message"]','.message-bubble','[data-message-id]'],user:'[data-role="user"], [class*="items-end"], [class*="justify-end"]',body:['.response-content-markdown','[class*="markdown"]'],links:['/c/','/chat/']},
  {id:'studio',name:'Google AI Studio',hosts:['aistudio.google.com'],url:'https://aistudio.google.com/',
    groups:['ms-chat-turn','.chat-turn'],user:'[data-turn-role="user"], .user-prompt, [class*="user"]',body:['ms-prompt-chunk','.model-response','.user-prompt'],links:['/prompts/']},
  {id:'yiyan',get name(){return uiText('yiyan');},hosts:['yiyan.baidu.com','wenxin.baidu.com'],url:'https://wenxin.baidu.com/',
    groups:['[class*="dialogue-item"]','[class*="dialogCard"]','.c-question, .c-answer','[data-message-id]'],user:'.c-question, [class*="question"], [data-role="user"]',body:['.cosd-markdown-content','.cosd-markdown','.ai-markdown','.markdown-yiyan'],links:['/chat/']},
  {id:'chatglm',get name(){return uiText('chatglm');},hosts:['chatglm.cn'],url:'https://chatglm.cn/',
    groups:['.question, .answer','[class*="conversation-item"]','[class*="message-item"]','[data-message-id]'],user:'.question, [class*="user"], [class*="question"], [data-role="user"]',body:['.question-txt','.question-text-style','[class*="markdown"]','.answer-content'],links:['/main/alltoolsdetail','/chat/']},
  {id:'poe',name:'Poe',hosts:['poe.com'],url:'https://poe.com/',
    groups:['[class*="ChatMessage_messageRow"]','[class*="Message_row"]','[data-message-id]'],user:'[class*="human"], [class*="Human"], [data-role="user"]',body:['[class*="Message_messageText"]','[class*="Markdown"]','[class*="markdown"]'],links:['/chat/']},
  {id:'ima',get name(){return uiText('ima');},hosts:['ima.qq.com'],url:'https://ima.qq.com/',
    groups:['[class*="_userBubbleWrap_"], [class*="_chatMainBubble_"]','[data-session-id][data-section-id]'],user:'[class*="_userBubbleWrap_"], [data-role="user"]',body:['[class*="_markdown_"]'],links:['/chat/']},
  {id:'lazyman',get name(){return uiText('lazyman');},hosts:['lazymanchat.com'],url:'https://lazymanchat.com/',
    groups:['.chat-item','[data-role]','[class*="ChatItem"]'],user:'[data-role="user"], [class*="user"], [class*="human"]',body:['[class*="markdown"]','.message-content'],links:['/chat/']},
  {id:'workbuddy',name:'WorkBuddy',hosts:['workbuddy.cn'],url:'https://workbuddy.cn/',
    groups:['[data-message-id]','[data-role]','[class*="message-item"]'],user:'[data-role="user"], [class*="user"]',body:['.markdown-body','[class*="markdown"]'],links:['/chat/','/conversation/']},
  {id:'coze',get name(){return uiText('coze');},hosts:['coze.cn','coze.com'],url:'https://www.coze.cn/',
    groups:['[data-testid="chat-message"]','[data-message-id]','[class*="message-item"]'],user:'[data-role="user"], [class*="user"], [data-testid="user-message"]',body:['[class*="markdown"]','[class*="message-content"]'],links:['/chat/','/space/']},
  {id:'wenxiaobai',get name(){return uiText('wenxiaobai');},hosts:['wenxiaobai.com'],url:'https://www.wenxiaobai.com/',
    groups:['[data-message-id]','[class*="Message_item"]','[class*="message-item"]'],user:'[class*="user"], [class*="question"], [data-role="user"]',body:['[class*="markdown"]','[class*="content"]'],links:['/chat/']},
  {id:'qwenwork',name:'Qwen Work',hosts:['qwenwork.cn'],url:'https://qwenwork.cn/',
    groups:['[data-role]','[data-message-id]','[class*="message-item"]'],user:'[data-role="user"], [class*="user"], [class*="question"]',body:['.markdown-body'],links:['/chat/']},
  {id:'nami',get name(){return uiText('nami');},hosts:['n.cn'],url:'https://www.n.cn/',
    groups:['#message-list > [data-id]','#chat_detail_wrap [data-id]','.message-item'],user:'[class*="user"], [class*="question"], [data-role="user"]',body:['.message-item-content','.markdown-container'],links:['/chat/','/detail/']},
  {id:'xiaohongshu',get name(){return uiText('xiaohongshu');},hosts:['xiaohongshu.com'],url:'https://www.xiaohongshu.com/ai_chat',path:'/ai_chat',
    groups:['.round-item'],user:'[class*="question"], [class*="user"], [data-role="user"]',body:['[class*="markdown"]','[class*="answer-content"]'],links:['/ai_chat']}
];

export function getPlatform(url) {
  try {
    const parsed = new URL(url);
    if (!['https:', 'http:'].includes(parsed.protocol)) return null;
    return platforms.find(p => p.hosts.some(h => parsed.hostname === h || parsed.hostname.endsWith('.' + h)) && (!p.path || parsed.pathname.startsWith(p.path))) || null;
  } catch { return null; }
}

export const hostPatterns = [...new Set(platforms.flatMap(p => p.hosts.flatMap(h => [`https://${h}/*`, `https://*.${h}/*`])))];
