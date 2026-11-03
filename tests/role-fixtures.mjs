// Synthetic structures exercise sender metadata without relying on an alternating order.
const body=(text,attrs='')=>`<div data-testid="message_content" ${attrs}><div class="flow-markdown">${text}</div></div>`;
const wrapped=(attrs,text,inner='')=>`<section ${attrs}><div class="content-shell"><div>${body(text,inner)}</div></div></section>`;
export const roleFixtures=[
  {name:'nested explicit sender metadata',roles:['user','assistant','user','assistant'],html:wrapped('data-role="USER"','用户一')+wrapped('data-message-author-role="ASSISTANT"','AI 一')+wrapped('data-sender-role="human"','用户二')+wrapped('data-turn-role="MODEL"','AI 二')},
  {name:'send/receive wrapper test IDs',roles:['user','assistant','user','assistant','assistant'],html:wrapped('data-testid="send_message"','帮我找图片')+wrapped('data-testid="receive_message"','我会画一张')+wrapped('data-testid="send_message"','继续')+wrapped('data-testid="receive_message"','回答正文')+wrapped('data-testid="receive_message"','生成图片')},
  {name:'hashed camel-case sender classes',roles:['user','assistant'],html:wrapped('class="sendMessage_fixture"','用户')+wrapped('class="receiveMessage_fixture"','AI')},
  {name:'message list item modifiers',roles:['user','assistant'],html:wrapped('class="message-list-item message-item--user"','用户')+wrapped('class="message-list-item message-item--assistant"','AI')},
  {name:'explicit sender outranks body classes',roles:['user','assistant'],html:wrapped('data-role="user"','用户','class="assistant-markdown"')+wrapped('data-role="assistant"','AI','class="user-content"')},
  {name:'AI-only loaded history',roles:['assistant','assistant'],html:wrapped('data-testid="receive_message"','AI 第一段')+wrapped('data-testid="receive_message"','AI 第二段')},
  {name:'consecutive user messages',roles:['user','user','assistant'],html:wrapped('class="message-user"','问题')+wrapped('class="message-user"','补充')+wrapped('class="message-assistant"','回答')},
  {name:'shared container cannot provide sender',roles:['assistant','unknown'],html:`<div data-role="user">${wrapped('data-role="assistant"','AI')}${body('没有角色的消息')}</div>`},
  {name:'Markdown without sender remains unknown',roles:['unknown','unknown'],html:body('没有角色一')+body('没有角色二')},
  {name:'unrecognized metadata is ignored',roles:['user','assistant'],html:wrapped('data-role="constructor" class="message-user"','用户')+wrapped('data-role="__proto__" class="message-assistant"','AI')}
];
