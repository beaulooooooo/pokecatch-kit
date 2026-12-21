(() => {
  'use strict';
  if(window!==window.top||location.origin!=='https://pokecatch-online.app'||
     !['/','/index.html'].includes(location.pathname)||location.search)return;
  const prefix='pc-editor-120:';
  const actions=new Set(['status','open','pause','resume']);
  const states=new Set(['active','ready','paused','busy','panel']);
  // 只响应本扩展发来的固定操作，页面没有调用浏览器 API 的入口。
  chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
    if(sender.id!==chrome.runtime.id||msg?.scope!=='pc-editor' || !actions.has(msg.action))return;
    let state='waiting';
    const result=event=>{if(states.has(event.detail))state=event.detail;};
    window.addEventListener(prefix+'result',result);
    try{window.dispatchEvent(new Event(prefix+msg.action));}
    finally{window.removeEventListener(prefix+'result',result);}
    reply({state});
  });
})();
