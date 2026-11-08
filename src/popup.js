import {getPlatform,platforms} from './lib/platforms.js';
const button=document.querySelector('#open'),status=document.querySelector('#popup-status');
document.querySelector('#platform-list').textContent=platforms.map(p=>p.name).join('、');
try {
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  const platform=getPlatform(tab?.url);
  document.querySelector('#site').textContent=platform ? `${platform.name} 已就绪` : '请先打开支持的 AI 网站';
  if(platform){button.disabled=false;button.onclick=async()=>{await chrome.tabs.create({url:chrome.runtime.getURL(`workspace.html?tab=${tab.id}`)});window.close();};}
  else {status.hidden=false;status.textContent='打开对话页面，再点击扩展图标。';}
}catch{status.hidden=false;status.textContent='无法读取当前标签页，请重新打开扩展。';}
