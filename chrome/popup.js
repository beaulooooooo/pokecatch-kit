(() => {
  'use strict';
  const home='https://pokecatch-online.app/';
  const el=id=>document.getElementById(id);
  const primary=el('primary'),hold=el('hold');
  const tabs=chrome.tabs;
  let target=null,action='',lock=false;
  el('version').textContent='v'+chrome.runtime.getManifest().version;
  function isGame(tab){
    if(!tab||typeof tab.url!=='string'||!Number.isInteger(tab.id))return false;
    try{
      const u=new URL(tab.url);
      return u.origin===new URL(home).origin&&['/','/index.html'].includes(u.pathname)&&!u.search;
    }catch{return false;}
  }
  function view(tone,title,info,next,button,control=''){
    document.body.dataset.tone=tone;
    el('state').textContent=title;el('info').textContent=info;
    action=next;primary.textContent=button;primary.disabled=false;
    hold.hidden=!control;hold.dataset.action=control;
    hold.textContent=control==='resume'?'恢复辅助':'暂停辅助';
    hold.disabled=false;
  }
  const retry=()=>view('warn','游戏页面已变化','请切回游戏主页，确认扩展可访问本站。','check','重新检查');
  const send=(id,key)=>tabs.sendMessage(id,{scope:'pc-editor',action:key},{frameId:0});
  function stateView(state){
    switch(state){
      case 'active':
        return view('ok','辅助已启用','查看当前战斗设置，或在整理队伍前暂时停用辅助。','open','打开原档编辑器','pause');
      case 'paused':
        return view('warn','辅助已暂停','回到冒险画面后再恢复。当前暂停不会停止游戏本身。','open','打开原档编辑器','resume');
      case 'panel':
        return view('ok','面板已打开','可以直接在页面上继续操作。按 Esc 可返回或关闭面板。','close','返回游戏');
      case 'ready':
        return view('ok','已连接游戏','可调整速度、开关战斗辅助或编辑当前浏览器中的存档。','open','打开原档编辑器');
      case 'busy':
        return view('info','正在刷新游戏','请等待游戏重新载入。','check','重新检查');
      default:
        return view('warn','尚未连接面板','先确认进度已保存。若同时安装了旧脚本，请停用旧脚本再刷新。','refresh','刷新游戏页面');
    }
  }
  async function inspect(){
    target=null;
    const [current,all]=await Promise.all([
      tabs.query({active:true,currentWindow:true}),tabs.query({url:home+'*'})
    ]);
    const matches=all.filter(isGame);
    target=matches.find(t=>t.id===current[0]?.id)||matches.find(t=>t.windowId===current[0]?.windowId)||matches[0];
    if(!target){
      return view('info','尚未打开游戏','进入主站后，点击游戏右侧浮钮即可打开面板。','launch','打开 PokéCatch');
    }
    if(target.id!==current[0]?.id){
      return view('info','已找到游戏标签页','切回已打开的页面，避免多个窗口同时保存游戏进度。','focus','切回游戏');
    }
    if(target.status==='loading')return stateView('busy');
    const result=await send(target.id,'status').catch(()=>null);
    stateView(result?.state);
  }
  async function run(key){
    if(lock)return;
    lock=true;primary.disabled=true;hold.disabled=true;
    try{
      if(key==='close')return window.close();
      if(key==='check')return await inspect();
      if(key==='launch'){
        await inspect();
        if(!target)await tabs.create({url:home});
        else return;
        return window.close();
      }
      const tab=await tabs.get(target.id);
      if(!isGame(tab)||tab.pendingUrl)return retry();
      if(key==='focus'){
        await tabs.update(tab.id,{active:true});
        if(tab.windowId!==undefined)await chrome.windows.update(tab.windowId,{focused:true});
        return window.close();
      }
      if(!tab.active)return retry();
      if(key==='refresh'){
        const status=await send(tab.id,'status').catch(()=>null);
        if(status?.state&&status.state!=='waiting')return stateView(status.state);
        await tabs.reload(tab.id);
        return window.close();
      }
      if(!['open','pause','resume'].includes(key))return retry();
      const result=await send(tab.id,key);
      if(key==='open'&&result?.state==='panel')return window.close();
      stateView(result?.state);
    }catch{retry();}
    finally{lock=false;}
  }
  primary.addEventListener('click',()=>run(action));
  hold.addEventListener('click',()=>run(hold.dataset.action));
  inspect().catch(retry);
})();
