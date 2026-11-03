import {messageRole} from './roles.js';

const turns='[data-testid^="conversation-turn-"], [data-turn-id], [data-turn="user"], [data-turn="assistant"]';
const senders='[data-message-author-role], [data-turn-role], [data-message-role], [data-sender-role], [data-author-role], [data-conversation-role]';
const query=(root,selector)=>Array.from(root.querySelectorAll(selector));
const outermost=nodes=>nodes.filter(node=>!nodes.some(other=>other!==node&&other.contains(node)));

export function chatgptMessageNodes(root,visible) {
  // A turn owns all response blocks and photos. Nested sender wrappers are not extra messages.
  // Search-turn wrappers contain both sides of an exchange; search units are individual messages.
  const units=outermost(query(root,'[data-chatgpt-search-unit-key]').filter(visible));
  const overlapsUnits=node=>units.some(unit=>unit.contains(node)||node.contains(unit));
  const markedTurns=outermost(query(root,turns).filter(node=>visible(node)&&!overlapsUnits(node)));
  const covered=[...units,...markedTurns];
  const legacyRoots=query(root,`${senders}, .agent-turn, [data-user-message-bubble]`).map(node=>{
    if(!node.matches('[data-conversation-role]'))return node;
    // Screen-reader role headings describe their sibling body; the heading is not a reply.
    const parent=node.parentElement;
    return parent&&!parent.matches('main, [role="main"], body, html')&&parent.querySelector('.markdown, .markdown-body, [class*="MarkdownRoot"]')?parent:null;
  }).filter(Boolean);
  const legacy=outermost([...new Set(legacyRoots)].filter(node=>visible(node)&&!covered.some(turn=>turn.contains(node)||node.contains(turn))));
  const identified=[...covered,...legacy];
  // Do not stop at a partial user-only selector match. Unmarked bodies remain unknown.
  const unmarked=outermost(query(root,'.markdown, .markdown-body, [class*="MarkdownRoot"], .whitespace-pre-wrap').filter(node=>visible(node)&&node.closest('main, [role="main"]')&&!identified.some(message=>message.contains(node)||node.contains(message))));
  const nodes=[...identified,...unmarked].sort((a,b)=>a===b?0:a.compareDocumentPosition(b)&2?1:-1);
  return {nodes,fallback:unmarked.length>0};
}

export function chatgptMessageId(node) {
  const selection=node.matches('[data-chatgpt-selection-message-id]')?node:node.querySelector('[data-chatgpt-selection-message-id]');
  if(selection)return selection.getAttribute('data-chatgpt-selection-message-id');
  const ids=node.getAttribute('data-chatgpt-search-message-ids');
  if(ids) {
    try {const parsed=JSON.parse(ids);if(Array.isArray(parsed)&&typeof parsed[0]==='string')return parsed[0];}catch{}
    return ids.trim().split(/[\s,]+/)[0];
  }
  return node.getAttribute('data-turn-id')||node.getAttribute('data-chatgpt-search-unit-key')||node.getAttribute('data-testid')||'';
}

export function chatgptMessageRole(node,platform,peers) {
  const role=messageRole(node,platform,peers);
  if(role!=='unknown')return role;
  // Some articles carry the turn ID while only a descendant carries the author.
  const roles=new Set(query(node,senders).map(child=>messageRole(child,platform,peers)).filter(value=>value!=='unknown'));
  return roles.size===1?[...roles][0]:'unknown';
}
