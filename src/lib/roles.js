const roleAttributes=['data-message-author-role','data-role','data-turn','data-turn-role','data-message-role','data-sender-role','data-sender-type','data-sender','data-author-role','data-conversation-role'];
const roleNames=new Map(Object.entries({user:'user',human:'user',person:'user',用户:'user',你:'user',assistant:'assistant',model:'assistant',bot:'assistant',ai:'assistant',助手:'assistant',豆包:'assistant',system:'system'}));
const matches=(node,selector)=>{try{return Boolean(selector)&&node.matches(selector);}catch{return false;}};
const listBoundary='main, body, html, [role="main"], [role="log"], [role="feed"], [data-testid="message-list"], [data-testid="chat-message-list"], .message-list, .conversation-list';
const tokens=value=>String(value||'').replace(/([a-z\d])([A-Z])/g,'$1 $2').toLowerCase().split(/[^a-z\d]+/).filter(Boolean);

export function messageRole(node,platform,peers=[node]) {
  // Stop before a shared conversation container: its role can belong to another turn.
  const scope=[];
  for(let current=node;current;current=current.parentElement) {
    if(matches(current,listBoundary)||peers.some(peer=>peer!==node&&current.contains(peer)))break;
    scope.push(current);
  }
  // Explicit sender metadata outranks presentation classes, even on a deeper wrapper.
  for(const current of scope)for(const attr of roleAttributes) {
    const role=roleNames.get(String(current.getAttribute(attr)||'').trim().toLowerCase());
    if(role)return role;
  }
  for(const current of scope) {
    if(matches(current,platform.user))return 'user';
    if(current.tagName==='USER-QUERY')return 'user';
    if(current.tagName==='MODEL-RESPONSE')return 'assistant';
    const flags=new Set(tokens(`${current.getAttribute('class')||''} ${current.getAttribute('data-testid')||''}`));
    if(['user','human','question'].some(flag=>flags.has(flag)))return 'user';
    if(['assistant','model','answer','bot','ai'].some(flag=>flags.has(flag)))return 'assistant';
    if(platform.id==='doubao') {
      if(['send','sent'].some(flag=>flags.has(flag)))return 'user';
      if(['receive','received'].some(flag=>flags.has(flag)))return 'assistant';
    }
  }
  for(const current of scope)if(matches(current,platform.assistant))return 'assistant';
  // Markdown is a body format used by both sides; it is not sender evidence.
  return 'unknown';
}
