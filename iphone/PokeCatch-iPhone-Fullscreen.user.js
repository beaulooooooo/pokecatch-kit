// ==UserScript==
// @name         PokéCatch Kit · 原档编辑器 (×5/×8/×10 稳定版 / 手机全屏优化)
// @namespace    https://pokecatch-online.app/
// @version      1.1.9
// @description  全功能免刷新实时修改：×5/×8/×10 稳定倍速、异色团体战 100% 必捕、徘徊必闪必捕、收集解锁整合包、添加精灵、手机横屏适配与输入防放大。
// @match        https://pokecatch-online.app/
// @match        https://pokecatch-online.app/index.html
// @run-at       document-start
// @inject-into  page
// @grant        none
// @noframes
// ==/UserScript==
// PokéCatch Kit · v1.1.9 (世界首领全面支持必闪 + 100% 一球必捕：启动期挂载 CONFIG.WORLDBOSS.CATCH 实时开关，原生走游戏捕获与 WorldBoss.markCaught 流程)
(() => {
'use strict';
if (window.top !== window || location.origin !== 'https://pokecatch-online.app' ||
    !['/','/index.html'].includes(location.pathname) ||
    /[?&](?:code|error|access_token|token_hash|type)=/i.test(location.search)) return;
const UNIQUE = Symbol.for('pc.editor.run.12');
if (window[UNIQUE]) return;
window[UNIQUE] = true;

const CUSTOM_SPEEDS = [5, 8, 10];
const DEFAULT_SPEED = 8;
const BUCKET_HEADROOM = 13;
// 在游戏初始化 Adventure 限流令牌桶 Tr 时预留 ×10 吞吐余量，命中一次或冻结前立即还原原生 Math.max。
let bucketBoosted = false;
const origMathMax = Math.max;
let restoreMathMax = () => {};
if (document.readyState === 'loading' && Object.getOwnPropertyDescriptor(Math, 'max')?.writable) {
  const bootMax = function max(...args) {
    if (args.length === 2 && args[0] === 1 && args[1] === 2.5) {
      bucketBoosted = true;
      restoreMathMax();
      return BUCKET_HEADROOM;
    }
    return Reflect.apply(origMathMax, this, args);
  };
  restoreMathMax = () => {
    if (Math.max === bootMax) {
      try { Math.max = origMathMax; } catch {}
    }
  };
  try {
    Math.max = bootMax;
    setTimeout(restoreMathMax, 15000);
  } catch { restoreMathMax(); }
}

// 原档以一次本地写入提交，提交前重新读取并逐项核对。
const SAVE = 'gachamon-save-v1';
const STAGE = 'pc.direct.pending.12';
const HISTORY = 'pc.direct.undo.12';
const OPTIONS = 'pc.direct.opts.12';
const ADVANCE_KEY = 'pc.direct.advance.12';
const PERF_KEY = 'pc.direct.perf.12';
const BG_RUN_KEY = 'pc.direct.bgrun.12';
const RAID_CATCH_KEY = 'pc.direct.raidcatch.12';
const MULTI_MEGA_KEY = 'pc.direct.multimega.12';
const LANDSCAPE_KEY = 'pc.editor.land.20';
const MEMORY_KEY = 'pc.editor.mem.20';
const PREFS_KEY = 'pc.editor.prefs.21';
let bgRun = false, bgDetachedActive = false;
let raidCatchOn = false, savedRaidCatch = null, savedRaidPity = null;
let wbCatchPaused = false;
let multiMegaOn = false, suppressMegaLimit = 0;
const multiMegaWrapped = new WeakSet();
let landscapeFixOn = true;
let gameReadyHooks = [];
let pendingEnvPrefs = null, pendingAllPrefs = null, restoredFromPrefs = false;
function loadSavedPrefs() {
  try {
    const raw = window.localStorage?.getItem(PREFS_KEY);
    if (!raw) return null;
    const d = parseRaw(raw);
    if (!obj(d) || d.v !== 1) return null;
    return {
      v: 1,
      owner: Array.isArray(d.owner) ? d.owner : null,
      guest: d.guest === true,
      ko: d.ko === true,
      advance: d.advance === true,
      bgRun: d.bgRun === true,
      shiny: d.shiny === true,
      catchAll: d.catchAll === true,
      roamShiny: d.roamShiny === true,
      roamCatch: d.roamCatch === true,
      legendShiny: d.legendShiny === true,
      legend: d.legend === true,
      raidCatch: d.raidCatch === true,
      multiMega: d.multiMega === true,
      speed: CUSTOM_SPEEDS.includes(Number(d.speed)) ? Number(d.speed) : 0,
      boostRare: d.boostRare === true,
      day: typeof d.day === 'string' ? d.day : '',
      weather: typeof d.weather === 'string' ? d.weather : '',
      season: typeof d.season === 'string' ? d.season : '',
      keys: fruitList(d.keys)
    };
  } catch { return null; }
}
function hasAnySavedPref(p) {
  if (!p) return false;
  return !!(p.ko || p.advance || p.bgRun || p.shiny || p.catchAll || p.roamShiny || p.roamCatch ||
    p.legendShiny || p.legend || p.raidCatch || p.multiMega || p.speed || p.boostRare || p.day || p.weather || p.season || (p.keys && p.keys.length));
}
let bgAudioCtx = null, bgAudioOsc = null, bgLockRelease = null;
const nativeHiddenDesc =
  (typeof Document !== 'undefined' && Object.getOwnPropertyDescriptor(Document.prototype, 'hidden')) ||
  Object.getOwnPropertyDescriptor(document, 'hidden');
const nativeVisDesc =
  (typeof Document !== 'undefined' && Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState')) ||
  Object.getOwnPropertyDescriptor(document, 'visibilityState');
let fallbackHidden = !!(nativeHiddenDesc && 'value' in nativeHiddenDesc ? nativeHiddenDesc.value : false);
let fallbackVis = nativeVisDesc && 'value' in nativeVisDesc ? nativeVisDesc.value : 'visible';
const getRealHidden = () => {
  try {
    if (nativeHiddenDesc?.get) return !!nativeHiddenDesc.get.call(document);
    return fallbackHidden;
  } catch { return false; }
};
const getRealVis = () => {
  try {
    if (nativeVisDesc?.get) return nativeVisDesc.get.call(document);
    return fallbackVis || (fallbackHidden ? 'hidden' : 'visible');
  } catch { return 'visible'; }
};
try {
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get() { return bgRun ? false : getRealHidden(); },
    set(v) { fallbackHidden = !!v; }
  });
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get() { return bgRun ? 'visible' : getRealVis(); },
    set(v) { fallbackVis = String(v); }
  });
} catch {}
function startBgKeepalive() {
  // 1 Hz 超低频极微弱正弦波（人耳与扬声器不可闻）+ Web Lock，豁免 Chrome 后台定时器 1s/60s 节流与休眠。
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx && !bgAudioCtx) {
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 1;
      gain.gain.value = 0.0005;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      if (ctx.state === 'suspended') ctx.resume?.().catch?.(() => {});
      bgAudioCtx = ctx;
      bgAudioOsc = osc;
    } else if (bgAudioCtx && bgAudioCtx.state === 'suspended') {
      bgAudioCtx.resume?.().catch?.(() => {});
    }
  } catch {}
  try {
    if (!bgLockRelease && typeof navigator !== 'undefined' && navigator.locks?.request) {
      navigator.locks.request('pc-bg-run-keepalive', () => new Promise(res => {
        bgLockRelease = res;
      })).catch(() => {});
    }
  } catch {}
}
function stopBgKeepalive() {
  try { bgAudioOsc?.stop?.(); } catch {}
  try { bgAudioCtx?.close?.(); } catch {}
  bgAudioOsc = null;
  bgAudioCtx = null;
  try { bgLockRelease?.(); } catch {}
  bgLockRelease = null;
}
function syncBgScreen(realHidden) {
  try {
    const adv = document.getElementById('screen-adventure');
    if (bgRun && realHidden) {
      // 切后台前结束进行中的 WAAPI 动画，并临时切换至游戏内置无动画后台步进分支，防止 rAF 停摆卡死循环。
      const arena = document.getElementById('arena');
      if (arena?.getAnimations) {
        for (const anim of arena.getAnimations({ subtree: true })) {
          try { anim.finish(); } catch {}
        }
      }
      if (adv?.classList?.contains('active')) {
        bgDetachedActive = true;
        adv.classList.remove('active');
      }
    } else if (bgDetachedActive) {
      bgDetachedActive = false;
      if (adv && !adv.classList.contains('active') && !document.documentElement?.classList?.contains('sleeping')) {
        const otherActive = document.querySelector?.('.screen.active');
        if (!otherActive) {
          adv.classList.add('active');
          try { gameTable?.Screens?.adventure?.render?.(); } catch {}
          try { gameTable?.App?.refreshHeader?.(); } catch {}
        }
      }
    }
  } catch {}
}
function setBgRun(on, persist = true) {
  const next = !!on;
  bgRun = next;
  if (persist) {
    try {
      if (next) window.sessionStorage?.setItem(BG_RUN_KEY, '1');
      else window.sessionStorage?.removeItem(BG_RUN_KEY);
    } catch {}
  }
  if (next) {
    startBgKeepalive();
    if (getRealHidden()) syncBgScreen(true);
  } else {
    syncBgScreen(false);
    stopBgKeepalive();
  }
}
document.addEventListener('visibilitychange', e => {
  if (!bgRun) return;
  syncBgScreen(getRealHidden());
  try { e.stopImmediatePropagation?.(); } catch {}
}, true);
window.addEventListener('visibilitychange', e => {
  if (!bgRun) return;
  try { e.stopImmediatePropagation?.(); } catch {}
}, true);
window.addEventListener('pointerdown', () => {
  if (bgRun && (!bgAudioCtx || bgAudioCtx.state === 'suspended')) startBgKeepalive();
}, { capture: true, passive: true });
const FLOOR = 9999;
const FRUIT = Object.freeze({
  'pinap-berry': '凰梨果', 'starf-berry': '星桃果',
  'golden-razz-berry': '金色蔓莓果', 'lansat-berry': '兰萨果',
  'nanab-berry': '蕉香果', 'enigma-berry': '谜芝果',
  'bluk-berry': '墨莓果', 'cheri-berry': '樱子果',
  'rowap-berry': '雾莲果', 'pomeg-berry': '榴石果',
  'belue-berry': '靛莓果', 'razz-berry': '蔓莓果'
});
const FKEYS = Object.keys(FRUIT);
const UNLOCK_ITEMS = Object.freeze([
  ['adamant-orb', 1], ['lustrous-orb', 1], ['griseous-orb', 1],
  ['soul', 108], ['auroraticket', 1], ['gracidea', 1],
  ['light-stone', 1], ['dark-stone', 1], ['reveal-glass', 1],
  ['axew-fang', 10], ['douse-drive', 1], ['shock-drive', 1],
  ['burn-drive', 1], ['chill-drive', 1], ['zygarde-cell', 100],
  ['prison-bottle', 1],
  ['dome-fossil', 1], ['helix-fossil', 1], ['old-amber', 1],
  ['root-fossil', 1], ['claw-fossil', 1],
  ['skull-fossil', 1], ['armor-fossil', 1],
  ['cover-fossil', 1], ['plume-fossil', 1]
]);
const ELITE_QUESTS = Object.freeze([
  [487, 1], [643, 1], [644, 1], [649, 4], [720, 1]
]);
const STONE_DOORS = Object.freeze(['regirock', 'regice', 'registeel', 'regigigas', 'keldeo', 'landorus']);
const EVO_ITEMS = Object.freeze([
  'fire-stone', 'water-stone', 'thunder-stone', 'leaf-stone', 'moon-stone',
  'sun-stone', 'shiny-stone', 'dusk-stone', 'dawn-stone', 'ice-stone',
  'oval-stone', 'link-cable', 'soothe-bell', 'kings-rock', 'metal-coat',
  'dragon-scale', 'up-grade', 'prism-scale', 'deep-sea-tooth', 'deep-sea-scale',
  'protector', 'electirizer', 'magmarizer', 'reaper-cloth', 'razor-claw',
  'razor-fang', 'sachet', 'whipped-dream', 'shed-shell'
]);
const EGG_QUESTS = Object.freeze([
  ['egg:490', 20, 'Maître Sinnoh'],
  ['legend:716', 50, 'Maître Kalos']
]);
const parseRaw = JSON.parse;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const obj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const idOK = x => (typeof x === 'string' && x.length > 0 && x.length < 160) ||
  (Number.isSafeInteger(x) && x >= 0);
function check(ok, message) { if (!ok) throw new Error(message); }
const asIds = x => Array.isArray(x) ? x.filter(idOK).map(String) : [];

const cashOK=n=>Number.isSafeInteger(n)&&n>=0;
const hasCash=v=>own(v.save,'money')&&cashOK(v.save.money);
// 背包里的兑换碎片。只认这个道具，战斗统计和未领取的奖励不属于库存。
const SHARD='event-shard';
function shardCount(v) {
  if(!obj(v.bag))return NaN;
  if(!own(v.bag,SHARD))return 0;
  return cashOK(v.bag[SHARD])?v.bag[SHARD]:NaN;
}
function checkShards(v,plan) {
  if(!own(plan,'shards')&&!own(plan,'shardBefore'))return;
  check(cashOK(plan.shards)&&cashOK(plan.shardBefore),'碎片数量格式无效，已取消覆盖。');
  check(shardCount(v)===plan.shardBefore,'背包碎片数量已变化，请重新读取后再确认。');
}
const fmtCash=n=>n.toLocaleString('zh-CN');
function readCash(text) {
  const value=String(text).trim().normalize('NFKC');
  if (!value) return null;
  if(!/^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)$/.test(value))return NaN;
  const n=Number(value.replace(/,/g,''));
  return cashOK(n)?n:NaN;
}
function* readRoster(raw) {
  check(typeof raw === 'string' && raw, '没有读到本机进度。请先进入冒险，等待同步或保存后重新读取。');
  let save;
  try { save = parseRaw(raw); } catch { throw new Error('存档不是可识别的 JSON，已停止。'); }
  check(obj(save), '目前不支持这种存档。');
  const normal = Array.isArray(save.mons);
  const packed = obj(save.mz) && Array.isArray(save.mz.m);
  check(normal || packed, '未找到成员列表，暂不支持此版存档。');
  check(!(normal && save.mons.length && packed && save.mz.m.length), '存档有两套成员记录，暂不修改。');
  const compact = packed && (!normal || !save.mons.length);
  const list = compact ? save.mz.m : save.mons;
  const roster = new Map();
  // 普通/压缩存档走同一套校验。面板允许在批次之间让出主线程。
  for(let i=0;i<list.length;i++){
    if(i%96===0)yield i;
    const rec=list[i];
    if(rec==null)continue;
    check(compact ? Array.isArray(rec) : obj(rec), '成员格式不兼容。');
    const extra = compact ? (obj(rec[7]) ? rec[7] : {}) : rec;
    const uid = compact ? rec[0] : rec.uid;
    const dex = compact ? rec[1] : rec.id;
    const level = compact ? rec[2] : rec.level;
    const xp = compact ? rec[3] : rec.xp;
    check(idOK(uid) && idOK(dex) && Number.isInteger(level) && level >= 1 &&
          level <= 999 && (xp == null || (Number.isFinite(xp) && xp >= 0)),
          '有成员的编号、等级或经验格式不兼容，已停止。');
    if (compact) {
      check((!own(extra,'uid') || extra.uid === uid) && (!own(extra,'id') || extra.id === dex) &&
          (!own(extra,'level') || extra.level === level), '压缩记录不一致，已停止。');
    }
    const key = String(uid);
    check(!roster.has(key), '发现重复成员编号，已停止。');
    const name = [extra.nickname,extra.nick,extra.name].find(n => typeof n === 'string' && n.trim());
    roster.set(key, {key, dex:String(dex), level, rec, extra, name:name?.slice(0,25) || '', shiny:!!extra.shiny});
  }
  const road = asIds(save.road), team = asIds(save.team);
  const active = [...new Set(road.length ? road : team)];
  const bag = own(save,'items') ? save.items : {};
  const bagOK = obj(bag) && FKEYS.every(k => !own(bag,k) ||
    (Number.isSafeInteger(bag[k]) && bag[k] >= 0));
  return {save, compact, roster, active, bag, bagOK};
}

function unpack(raw) {
  const reader=readRoster(raw);
  let part;
  do{part=reader.next();}while(!part.done);
  return part.value;
}
function readLiveRoster(s) {
  check(obj(s)&&Array.isArray(s.mons),'未读取到当前游戏的实时存档。');
  const roster=new Map();
  for(const rec of s.mons){
    if(!obj(rec))continue;
    const uid=rec.uid,dex=rec.id,level=rec.level;
    if(!idOK(uid)||!idOK(dex)||!Number.isInteger(level)||level<1||level>999)continue;
    const key=String(uid);
    const name=[rec.nickname,rec.nick,rec.name].find(n=>typeof n==='string'&&n.trim());
    roster.set(key,{key,dex:String(dex),level,rec,extra:rec,name:name?.slice(0,25)||'',shiny:!!rec.shiny});
  }
  const road=asIds(s.road),team=asIds(s.team);
  const active=[...new Set(road.length?road:team)];
  const bag=own(s,'items')&&obj(s.items)?s.items:{};
  const bagOK=obj(bag)&&FKEYS.every(k=>!own(bag,k)||(Number.isSafeInteger(bag[k])&&bag[k]>=0));
  return {save:s,compact:false,roster,active,bag,bagOK};
}
function bindLiveFruit(bag,keys) {
  const status={bound:false,disabled:false,paused:false,stop,pause,resume};
  const attached=[];
  function pause(){
    if(status.disabled||status.paused)return;
    status.paused=true;
    for(const [b,k,d] of attached){
      try{
        if(Object.getOwnPropertyDescriptor(b,k)?.get===d.get)
          Object.defineProperty(b,k,{value:b[k],writable:true,enumerable:true,configurable:true});
      }catch{}
    }
  }
  function resume(){
    if(status.disabled||!status.paused)return;
    status.paused=false;
    for(const row of attached){
      const [b,k]=row,desc=Object.getOwnPropertyDescriptor(b,k);
      if(!desc?.writable||!desc.configurable||!Number.isSafeInteger(desc.value)||desc.value<0)continue;
      try{supply(b,[k],status);row[2]=Object.getOwnPropertyDescriptor(b,k);}catch{}
    }
  }
  function stop(){
    status.disabled=true;
    for(const [b,k,d] of attached){
      if(Object.getOwnPropertyDescriptor(b,k)?.get!==d.get)continue;
      const n=b[k];
      if(Number.isSafeInteger(n))try{Object.defineProperty(b,k,{writable:true,enumerable:true,configurable:true,value:n});}catch{}
    }
    attached.length=0;
  }
  if(!keys.length||!obj(bag))return status;
  try{
    supply(bag,keys,status);
    for(const k of keys)attached.push([bag,k,Object.getOwnPropertyDescriptor(bag,k)]);
    status.bound=true;
  }catch{}
  return status;
}

function fruitList(keys) {
  check(Array.isArray(keys) && keys.every(k => typeof k === 'string' && own(FRUIT,k)),
    '树果选择无效。');
  return [...new Set(keys)];
}

function supply(bag, keys, live) {
  for (const k of keys) {
    let count = Math.max(FLOOR, bag[k] || 0);
    if (!live) { bag[k] = count; continue; }
    // 允许同一动作内真实扣减，避免同步批量操作反复读到未减少的数量。
    let pending=false;
    Object.defineProperty(bag,k,{
      enumerable:true, configurable:true,
      get() { return count; },
      set(v) {
        if(!Number.isSafeInteger(v))return;
        count=v;
        if(v>=FLOOR||pending||live.paused)return;
        pending=true;
        Promise.resolve().then(()=>{pending=false;if(!live.disabled&&!live.paused)count=Math.max(FLOOR,count);});
      }
    });
  }
}

function targets(view, mode, uid) {
  if (mode === 'off') return [];
  const keys = mode === 'team' ? view.active : mode === 'all' ? [...view.roster.keys()] :
    mode === 'one' ? [uid] : [];
  check(keys.length && keys.every(k => view.roster.has(k)), '未识别到完整队伍，请改选单只或重新打开面板。');
  return keys.map(k => view.roster.get(k));
}

function modify(initial, raw, plan) {
  const now = unpack(raw);
  const keys = fruitList(plan.fruits);
  const picked = targets(now,plan.mode,plan.uid);
  const old = targets(initial,plan.mode,plan.uid);
  check(picked.length === old.length && picked.every((r,i) =>
    old[i].key === r.key && old[i].dex === r.dex),
    '队伍或成员已变动。请重新打开面板后再选。');
  if (picked.length) {
    check(Number.isInteger(plan.level) && plan.level >= 1 && plan.level <= 100,
      '请输入 1 到 100 的整数。');
    for (const m of picked) {
      if (m.level === plan.level) continue;
      if (now.compact) {
        m.rec[2] = plan.level;
        m.rec[3] = 0;
        if (own(m.extra,'level')) m.extra.level = plan.level;
        if (own(m.extra,'xp')) m.extra.xp = 0;
      } else {
        m.rec.level = plan.level;
        m.rec.xp = 0;
      }
    }
  }
  if (plan.money!=null) {
    check(cashOK(plan.money)&&hasCash(now),'金币余额或目标金额无效，原档未写入。');
    now.save.money=plan.money;
  }
  checkShards(now,plan);
  if(plan.shards!=null&&plan.shards!==plan.shardBefore){
    now.save.items=now.bag;
    now.bag[SHARD]=plan.shards;
  }
  if (keys.length) {
    check(now.bagOK, '背包格式不兼容，已停止补充树果。');
    now.save.items = now.bag;
    supply(now.bag,keys,false);
  }
  return {raw:JSON.stringify(now.save), keys, picked:picked.length, advance:plan.advance === true};
}


function guest(doc) {
  return doc.getElementById('save-btn')?.getAttribute('data-state') === 'off';
}
function speedButtons(doc){
  const bar=doc.getElementById?.('speed-btns');
  return [...(bar?bar.querySelectorAll('button'):doc.querySelectorAll('#speed-btns button'))];
}
function findSpeed(doc, n,buttons=speedButtons(doc)) {
  return buttons.find(b =>
    !b.hasAttribute('data-pc-speed') && b.getAttribute('data-pc-five')!=='true' &&
    !b.disabled && b.getAttribute('aria-disabled') !== 'true' &&
    ([b.textContent,b.getAttribute('aria-label')].some(v=>String(v??'').toLowerCase().replace(/[×x✕\s倍速]/g,'')===String(n)) ||
     (n===3 && b.dataset?.speed==='4')));
}

// 识别游戏内安全的推关仪式、过场跳过与结算弹窗（不触碰御三家/礼物、石碑谜题、进化、商店、交换与用户主动打开的图鉴详情）。
function advanceAction(doc, view) {
  if (doc.hidden || !doc.querySelector('#screen-adventure.active') ||
      doc.activeElement?.matches?.('input,select,textarea,[contenteditable=true]')) return null;
  const visible = el => {
    if (!el || el.disabled || el.closest('[aria-disabled="true"],[inert],[hidden],.locked,[aria-hidden="true"],form')) return false;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const css = view.getComputedStyle(el);
    return css.display !== 'none' && css.visibility === 'visible' && Number(css.opacity) >= 0.5 && css.pointerEvents !== 'none';
  };
  const clickable = b => {
    if (!visible(b) || b.hasAttribute('data-price') || b.hasAttribute('data-cost')) return false;
    if (typeof doc.elementFromPoint === 'function') {
      const r = b.getBoundingClientRect();
      const top = doc.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (top && !b.contains(top) && !top.contains(b)) return false;
    }
    return true;
  };
  // 1. 全屏徽章颁发动画 (.hatch-fx.badge-fx)：优先点「跳过 ⏭」，播完后触发点击继续（绝不触碰 .gift / .lab-fx）。
  const badgeFx = doc.querySelector('.hatch-fx.badge-fx');
  if (badgeFx && visible(badgeFx)) {
    const skip = badgeFx.querySelector('button.fx-skip:not([data-gone])');
    if (clickable(skip)) return { el: skip, kind: 'click' };
    const tap = badgeFx.querySelector('.hx-tap');
    if (tap && visible(tap)) return { el: badgeFx, kind: 'tap' };
  }
  // 2. 推关途中的治疗 / 跨区连线 / 过场动画跳过按钮（排除实验室初始剧情 .lab-fx 与礼物选择 .gift）。
  for (const fx of doc.querySelectorAll('.heal-fx, .lk-fx, .tv-fx, .rc-fx')) {
    if (!visible(fx) || fx.classList.contains('rd-fx')) continue;
    const skip = fx.querySelector('button.fx-skip:not([data-gone])');
    if (clickable(skip)) return { el: skip, kind: 'click' };
  }
  // 3. #modal-root.open 内的安全推进弹窗。
  const modalRoot = doc.getElementById('modal-root');
  if (modalRoot?.classList?.contains('open')) {
    const modal = modalRoot.querySelector('.modal');
    const footer = modal?.querySelector('.modal-actions');
    const btns = footer ? [...footer.querySelectorAll('button')] : [];
    if (modal && btns.length) {
      // 3a. 联盟名人堂 (.hof-modal)：双按钮解锁新地区时点「以后再说」并自动开启当前地区全图循环；单按钮点「继续」并在通关后开启本区全图循环。
      if (modal.classList.contains('hof-modal')) {
        if (btns.length === 1 && clickable(btns[0])) return { el: btns[0], kind: 'click', loopRegion: 'ifEmpty' };
        if (btns.length === 2) {
          const later = btns.find(b => b.classList.contains('ghost')) || btns[0];
          if (clickable(later)) return { el: later, kind: 'click', loopRegion: 'all' };
        }
        return null;
      }
      // 3b. 新地区出发弹窗 (.dp-modal，排除市场 .mkc-modal)：点「以后再说」并自动开启当前地区全图循环刷图。
      if (modal.classList.contains('dp-modal') && !modal.classList.contains('mkc-modal')) {
        const later = btns.find(b => b.classList.contains('ghost')) || btns[0];
        if (clickable(later)) return { el: later, kind: 'click', loopRegion: 'all' };
        return null;
      }
      // 3c. 老版徽章/冠军结算弹窗 (.badge-get，排除全服活动 .legend-get)：单按钮「太好了！」。
      if (modal.querySelector('.badge-get:not(.legend-get)') && btns.length === 1 && clickable(btns[0])) {
        return { el: btns[0], kind: 'click' };
      }
      // 3d. 必闪/新图鉴捕获自动弹出的图鉴卡 (dexcard-modal)：只匹配无右上角关闭键、无前后翻页键且仅有单颗金色「继续」按钮的捕获卡，彻底防止队列堆死。
      if (modal.classList.contains('dexcard-modal') &&
          !modal.classList.contains('oc-modal') && !modal.classList.contains('ia-modal') &&
          !modal.classList.contains('gt-modal') && !modal.classList.contains('ot-dlg') &&
          !modal.classList.contains('bag-modal') && !modal.classList.contains('fc-modal') &&
          !modal.classList.contains('raid-dlg') && !modal.classList.contains('cl-wiped') &&
          !modal.classList.contains('cl-modal') && !modal.classList.contains('up-modal') &&
          !modal.classList.contains('tab-modal') && !modal.classList.contains('na-modal') &&
          !modal.classList.contains('sup-modal') && !modal.classList.contains('mr-tips-modal') &&
          !modal.querySelector('.dc-x, .dc-nav') &&
          footer.classList.contains('solo') && btns.length === 1 && btns[0].classList.contains('gold')) {
        const t = btns[0].textContent.trim().toLowerCase();
        if (/^(?:继续|繼續|continuer|continue)$/.test(t) && clickable(btns[0])) {
          return { el: btns[0], kind: 'click' };
        }
      }
    }
    return null;
  }
  // 4. 兼容兜底：未来版本若出现明确的「下一关/下一章」按钮仍可识别。
  const candidates = [];
  for (const b of doc.querySelectorAll('#screen-adventure.active button')) {
    if (!clickable(b)) continue;
    const text = b.textContent.trim().replace(/[\s›»→➜▶➤⏩]+/g, '').toLowerCase();
    if (/^(?:(?:前往|进入|進入)?下一(?:個|个)?(?:关|關|关卡|關卡|章节|章節|章)|next(?:chapter|stage|route))$/.test(text)) {
      candidates.push(b);
    }
  }
  return candidates.length === 1 ? { el: candidates[0], kind: 'click' } : null;
}

// 仅保存一次性修改指令、最近一次字段变更和本标签设置。不保存整份原档。
function jsonKey(value) {return JSON.stringify(value);}
function ownerMarks(v) {
  const s=v.save;
  const values=[s.playerId,s.trainerId,s.player?.id,s.trainer?.id,s.startedAt,s.createdAt];
  return values.map(x=>idOK(x)?String(x):null);
}
// 高频核对只比较原来的六项，不创建数组或序列化字符串。
function matchesOwner(s,marks,partial=false) {
  function same(i,v){
    const id=idOK(v)?String(v):null;
    return marks[i]===id||partial&&(marks[i]==null||id==null);
  }
  return same(0,s.playerId)&&same(1,s.trainerId)&&same(2,s.player?.id)&&
    same(3,s.trainer?.id)&&same(4,s.startedAt)&&same(5,s.createdAt);
}
function anchor(v) {
  const ids=[...v.roster.keys()].sort();
  check(ids.length>0,'请先让游戏完成一次队伍保存。');
  return {owner:ownerMarks(v),ids:ids.slice(0,6).map(k=>[k,v.roster.get(k).dex])};
}
function fits(v,a) {
  return obj(a) && jsonKey(a.owner)===jsonKey(ownerMarks(v)) &&
    Array.isArray(a.ids) && a.ids.length>0 && a.ids.every(pair=>Array.isArray(pair) && pair.length===2 && v.roster.has(pair[0]) && v.roster.get(pair[0]).dex===pair[1]);
}
function describe(v,p) {
  return targets(v,p.mode,p.uid).map(m=>[m.key,m.dex,m.level]);
}
function makeJob(v,p,at) {
  const plan={mode:p.mode,uid:p.mode==='one'?p.uid:null,level:p.mode==='off'?0:p.level,
    fruits:fruitList(p.fruits),advance:p.advance===true,shiny:p.shiny===true,catchAll:p.catchAll===true,roamShiny:p.roamShiny===true,roamCatch:p.roamCatch===true,legend:p.legend===true,legendShiny:p.legendShiny===true,ko:p.ko===true};
  if(p.money!=null) {
    check(cashOK(p.money)&&hasCash(v),'请输入有效的金币余额。');
    if(p.money!==v.save.money)plan.money=p.money;
  }
  if(p.shards!=null){
    const before=shardCount(v);
    check(cashOK(p.shards)&&cashOK(before),'请输入有效的碎片数量。');
    if(before!==p.shards){
      plan.shardBefore=before;
      plan.shards=p.shards;
    }
  }
  const members=describe(v,plan);
  check(!members.length || (Number.isInteger(plan.level) && plan.level>=1 && plan.level<=100),'等级须为 1 到 100 的整数。');
  check(!plan.fruits.length || v.bagOK,'树果库存的记录格式不兼容。');
  const editSave=plan.money!=null||plan.shards!=null||members.some(r=>r[2]!==plan.level)||plan.fruits.some(k=>!(v.bag[k]>=FLOOR));
  return {v:12,op:'write',at,a:anchor(v),active:v.active,members,plan,editSave};
}
function verifyJob(v,j) {
  check(fits(v,j.a),'本机存档身份或成员已改变，取消覆盖。');
  if (j.op==='undo') return;
  check(j.plan?.money==null || (cashOK(j.plan.money)&&hasCash(v)),'金币余额格式发生变化，取消覆盖。');
  check(j.op==='write' && obj(j.plan) && jsonKey(j.active)===jsonKey(v.active) &&
    jsonKey(j.members)===jsonKey(describe(v,j.plan)),'出战队、对象或等级已变动，取消覆盖。请重新读取。');
  checkShards(v,j.plan);
}
function queue(session,job) {
  const text=jsonKey(job);
  try {
    session.setItem(STAGE,text);
    check(session.getItem(STAGE)===text,'未能记录操作。');
  } catch {
    try {session.removeItem(STAGE);} catch {}
    throw new Error('临时存储空间不足或被禁用，尚未写入原档。');
  }
}
function takeJob(session,time,navigation) {
  const text=session.getItem(STAGE);
  if (!text) return null;
  session.removeItem(STAGE);
  check(session.getItem(STAGE)===null,'无法清除一次性指令，取消覆盖。');
  const j=parseRaw(text);
  // iOS 独立 PWA（Web.app）在 location.reload() 后 navigation.type 可能上报为 navigate，20 秒内的新鲜同标签指令放行。
  const navOK=!navigation||navigation==='reload'||(navigation==='navigate'&&time-j.at<20000);
  check(obj(j)&&j.v===12&&Number.isFinite(j.at)&&time>=j.at&&time-j.at<90000&&navOK,
    '操作已过期或页面并非刷新打开，取消覆盖。');
  return j;
}
function monFields(v,m) {
  const rec=m.rec, xp=v.compact?3:'xp';
  const row={key:m.key,dex:m.dex,level:m.level};
  if(own(rec,xp)) row.xp=rec[xp];
  if(v.compact && own(m.extra,'level')) row.extraLevel=m.extra.level;
  if(v.compact && own(m.extra,'xp')) row.extraXp=m.extra.xp;
  return row;
}
function changeLog(v,j) {
  const p=j.plan;
  const rows=targets(v,p.mode,p.uid).filter(m=>m.level!==p.level).map(m=>monFields(v,m));
  const fruits=fruitList(p.fruits).filter(k=>(v.bag[k]||0)<FLOOR)
    .map(k=>[k,own(v.bag,k)?v.bag[k]:null]);
  const cash=p.money!=null && p.money!==v.save.money ? {from:v.save.money,to:p.money} : null;
  const shards=p.shards!=null&&p.shards!==shardCount(v)?
    {from:own(v.bag,SHARD)?v.bag[SHARD]:null,to:p.shards}:null;
  if (!rows.length && !fruits.length && !cash && !shards) return null;
  return {v:12,at:j.at,a:j.a,compact:v.compact,rows,fruits,cash,shards,level:p.level,hadBag:own(v.save,'items')};
}
function validAfter(v,h,strict) {
  if (!obj(h)||h.v!==12||!fits(v,h.a)||!Array.isArray(h.rows)||!Array.isArray(h.fruits)) return false;
  if (h.cash && (!cashOK(h.cash.from)||!cashOK(h.cash.to)||!hasCash(v)||(strict&&v.save.money!==h.cash.to)))return false;
  if(h.shards!=null){
    const n=shardCount(v),s=h.shards;
    if(!obj(s)||(s.from!==null&&!cashOK(s.from))||!cashOK(s.to)||!cashOK(n)||(strict&&n!==s.to))return false;
  }
  if (strict && v.compact!==h.compact && h.rows.length) return false;
  for (const r of h.rows) {
    const m=v.roster.get(r.key);
    if(!m||m.dex!==r.dex||m.level!==h.level) return false;
    const fields=monFields(v,m);
    if(strict && ((fields.xp??0)!==0 || (fields.extraXp??0)!==0)) return false;
  }
  return h.fruits.every(([k])=>own(FRUIT,k)&&v.bagOK&&(strict?v.bag[k]===FLOOR:v.bag[k]>=FLOOR));
}
function restoreFields(v,h) {
  check(validAfter(v,h,true),'等级、经验、金币、碎片或树果已变化。为保留新进度，未执行撤销。');
  if(h.cash)v.save.money=h.cash.from;
  if(h.shards){
    if(h.shards.from===null)delete v.bag[SHARD];
    else {v.save.items=v.bag;v.bag[SHARD]=h.shards.from;}
  }
  for (const r of h.rows) {
    check(Number.isInteger(r.level) && r.level>=1 && r.level<=999 &&
      (r.xp==null || (Number.isFinite(r.xp)&&r.xp>=0)) &&
      (r.extraXp==null || (Number.isFinite(r.extraXp)&&r.extraXp>=0)),'撤销信息无效。');
    const m=v.roster.get(r.key);
    if (v.compact) {
      m.rec[2]=r.level;
      if(own(r,'xp'))m.rec[3]=r.xp;else if(m.rec.length===4)m.rec.pop();else m.rec[3]=null;
      if(own(m.extra,'level'))m.extra.level=r.level;
      if(own(m.extra,'xp'))m.extra.xp=own(r,'extraXp')?r.extraXp:(r.xp??0);
    } else {
      m.rec.level=r.level;
      if(own(r,'xp'))m.rec.xp=r.xp;else delete m.rec.xp;
    }
  }
  for(const [k,n] of h.fruits) {
    check(n===null||(Number.isInteger(n)&&n>=0&&n<FLOOR),'树果的撤销记录无效。');
    if(n===null) delete v.bag[k]; else v.bag[k]=n;
  }
  if (!h.hadBag && (h.fruits.length||h.shards) && !Object.keys(v.bag).length) delete v.save.items;
  return jsonKey(v.save);
}
function lastChange(session) {
  try { const h=parseRaw(session.getItem(HISTORY));return h?.v===12?h:null; } catch {return null;}
}
function emptyOptions(){return {keys:[],advance:false,shiny:false,catchAll:false,roamShiny:false,roamCatch:false,legend:false,legendShiny:false,ko:false,a:null};}
function currentOptions(session,v) {
  try {
    const st=parseRaw(session.getItem(OPTIONS));
    if(st?.v===12&&fits(v,st.a)){
      const o={v:12,a:st.a,keys:fruitList(st.keys),advance:st.advance===true,guest:st.guest,
        shiny:st.shiny===true,catchAll:st.catchAll===true,roamShiny:st.roamShiny===true,roamCatch:st.roamCatch===true,legend:st.legend===true,legendShiny:st.legendShiny===true,ko:st.ko===true};
      // 仅迁移当前支持的标签页选项。不会为旧开关保留后台任务或修改存档。
      if(!o.keys.length&&!o.advance&&!o.shiny&&!o.catchAll&&!o.roamShiny&&!o.roamCatch&&!o.legend&&!o.legendShiny&&!o.ko){
        session.removeItem(OPTIONS);return emptyOptions();
      }
      if(Object.keys(st).some(k=>!own(o,k)))try{session.setItem(OPTIONS,jsonKey(o));}catch{}
      return o;
    }
  } catch {}
  return emptyOptions();
}
// 在旧页面的退出保存完成后，从主键读取最新值。只发布经过复核的字段变更。
function commit(local,session,j) {
  const before=local.getItem(SAVE);
  const v=unpack(before);
  verifyJob(v,j);
  let after=before,history=null,opt=null;
  const prevHistory=session.getItem(HISTORY),prevOpt=session.getItem(OPTIONS);
  if (j.op==='undo') {
    const h=lastChange(session);
    check(h && h.at===j.historyTime,'撤销记录已失效。');
    after=restoreFields(v,h);
  } else {
    check(j.op==='write','未识别的操作。');
    const next=modify(v,before,j.plan);
    history=changeLog(v,j);
    check(!history||j.editSave===true,'预览时只确认了设置，当前库存已变化。本次未写入，请重新核对。');
    if(history)after=next.raw;
    const shiny=j.plan.shiny===true,catchAll=j.plan.catchAll===true,roamShiny=j.plan.roamShiny===true,roamCatch=j.plan.roamCatch===true,legend=j.plan.legend===true,legendShiny=j.plan.legendShiny===true,ko=j.plan.ko===true;
    if(next.keys.length||next.advance||shiny||catchAll||roamShiny||roamCatch||legend||legendShiny||ko)opt={v:12,a:j.a,keys:next.keys,advance:next.advance,guest:j.guest,shiny,catchAll,roamShiny,roamCatch,legend,legendShiny,ko};
  }
  const changed=after!==before;
  if(changed) {
    const verify=unpack(after);
    check(!history || validAfter(verify,history,true),'数据复核失败，已取消覆盖。');
    check(jsonKey(unpack(before).save)===before.trim() || !/(?:^|[\[,:\s])-?\d{16,}(?=[,\]\s}])/.test(before),
      '有超长数值可能丢失精度，已取消覆盖。');
  }
  function setSession(k,val) {
    if (val==null)session.removeItem(k);else session.setItem(k,val);
    check(session.getItem(k)===val,'无法核对本次操作记录。');
  }
  let written=false;
  try {
    if(history) setSession(HISTORY,jsonKey(history));
    else if(j.op==='undo') setSession(HISTORY,null);
    setSession(OPTIONS,opt?jsonKey(opt):null);
    check(local.getItem(SAVE)===before,'检测到同时存档，取消覆盖。');
    if (changed) {
      local.setItem(SAVE,after);
      written=true;
      check(local.getItem(SAVE)===after,'写入后原档又有变动，已停止。请核对游戏进度。');
    }
  } catch(e) {
    if(!written) {
      try {setSession(HISTORY,prevHistory);setSession(OPTIONS,prevOpt);} catch {}
    } else {
      try {session.removeItem(OPTIONS);} catch {}
    }
    if(e.name==='QuotaExceededError')throw new Error('空间不足，原档未写入。');
    throw e;
  }
  return {changed,history,undo:j.op==='undo',keys:opt?.keys||[],advance:!!opt?.advance};
}
// 仅对本标签启动时读到的同一份本机存档设置库存下限，不持续写存档、不重试云端回滚。
function armFruit(json,raw,keys) {
  const status={bound:false,disabled:false,paused:false,stop,pause,resume};
  const parse=json.parse;
  let hook;
  const attached=[];
  function unhook(){ if(json.parse===hook)json.parse=parse;raw=null; }
  // 手动暂停时恢复普通库存字段，游戏在此期间可以自行保存和消耗。
  function pause(){
    if(status.disabled||status.paused)return;
    status.paused=true;
    for(const [bag,k,d] of attached){
      try{
        if(Object.getOwnPropertyDescriptor(bag,k)?.get===d.get)
          Object.defineProperty(bag,k,{value:bag[k],writable:true,enumerable:true,configurable:true});
      }catch{}
    }
  }
  function resume(){
    if(status.disabled||!status.paused)return;
    status.paused=false;
    for(const row of attached){
      const [bag,k]=row,desc=Object.getOwnPropertyDescriptor(bag,k);
      if(!desc?.writable||!desc.configurable||!Number.isSafeInteger(desc.value)||desc.value<0)continue;
      try{supply(bag,[k],status);row[2]=Object.getOwnPropertyDescriptor(bag,k);}catch{}
    }
  }
  function stop() {
    status.disabled=true;
    unhook();
    for(const [bag,k,d] of attached) {
      if(Object.getOwnPropertyDescriptor(bag,k)?.get!==d.get)continue;
      const n=bag[k];
      if(Number.isSafeInteger(n))try{Object.defineProperty(bag,k,{writable:true,enumerable:true,configurable:true,value:n});}catch{}
    }
    attached.length=0;
  }
  if (!keys.length || !raw) return status;
  hook=new Proxy(parse,{apply(fn,self,args){
    const data=Reflect.apply(fn,self,args);
    if(status.disabled || raw===null || args[0]!==raw || args[1]!=null || !obj(data?.items))return data;
    if(keys.some(k=>!Number.isSafeInteger(data.items[k])||data.items[k]<FLOOR))return data;
    try {
      supply(data.items,keys,status);
      for(const k of keys)attached.push([data.items,k,Object.getOwnPropertyDescriptor(data.items,k)]);
      if(status.paused){status.paused=false;pause();}
      status.bound=true;
    } catch {}
    unhook();
    return data;
  }});
  try {json.parse=hook;}catch{status.disabled=true;}
  status.detach=unhook;
  return status;
}

// 八倍速只在当前冒险生效。直接锁定引擎倍率，移除高频轮询、动态抖动校准与假性过载降速。
function adventurePace(doc){
  let table=null,run=null,waiting=null,quiet=false,holding=false,reading=false,panelOpen=false,notify=()=>{};
  let perfStyle=null,perfApplied=false,mobileFxReduced=false;
  const MOBILE_PERF_KEYS=['glint','weather','capture','glass','bg'];
  const early=doc.readyState==='loading';
  function diagnostic(){
    try{
      if(table?.Game?.S?.adv&&positive(table.CONFIG?.ACTION_MS))return '已接入冒险配置'+(bucketBoosted?' · 限流桶已扩容':'');
    }catch{}
    return early?'未检测到冒险配置。进入冒险后重新打开面板，仍无变化请检查页面主环境与启动时机。':'脚本启动过晚。请选择页面主环境和文档开始时运行，再重新载入游戏。';
  }
  const prepared=new WeakMap();
  const positive=n=>Number.isFinite(n)&&n>0;
  const now=()=>window.performance?.now?.()??Date.now();
  const speeds=c=>Array.isArray(c?.SPEEDS)?c.SPEEDS.map(Number).filter(positive):[];
  function isMobileDevice(){
    try{
      return !!(window.navigator?.standalone===true||
        /iP(?:hone|ad|od)|Android|Mobile/i.test(navigator.userAgent||'')||
        window.matchMedia?.('(pointer: coarse), (max-width: 900px)')?.matches);
    }catch{return false;}
  }
  function isMobileOrFullscreen(){
    try{
      return !!(isMobileDevice()||doc.fullscreenElement||doc.webkitFullscreenElement||
        window.matchMedia?.('(display-mode: standalone), (display-mode: fullscreen)')?.matches);
    }catch{return false;}
  }
  // 样式只挂载一次，通过根属性切换，杜绝弹窗开合反复增删 <style> 触发全页 810KB CSS 重排。
  function ensurePerfStyle(){
    if(perfStyle&&perfStyle.isConnected)return;
    try{
      perfStyle=doc.getElementById('pc-perf-style')||doc.createElement('style');
      perfStyle.id='pc-perf-style';
      perfStyle.textContent='html[data-pc-perf="1"] .arena .adv-controls{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;background:rgba(12,14,22,.88)!important}';
      (doc.head||doc.documentElement)?.appendChild(perfStyle);
    }catch{}
  }
  function syncPerfStyle(on){
    const want=!!(on&&isMobileOrFullscreen());
    if(want===perfApplied)return;
    perfApplied=want;
    try{
      if(want){
        ensurePerfStyle();
        doc.documentElement?.setAttribute('data-pc-perf','1');
      }else{
        doc.documentElement?.removeAttribute('data-pc-perf');
      }
    }catch{}
  }
  // 手机端启用自定义倍速时，通过游戏官方 Perf API 关闭闪光星芒/天气/捕获画布/毛玻璃，停用或离页自动还原。
  function restoreMobileFx(){
    mobileFxReduced=false;
    try{
      const rawSnap=window.sessionStorage?.getItem(PERF_KEY);
      if(!rawSnap)return;
      const perf=table?.Perf;
      if(typeof perf?.set!=='function')return;
      const snap=parseRaw(rawSnap);
      window.sessionStorage.removeItem(PERF_KEY);
      if(!obj(snap))return;
      for(const k of MOBILE_PERF_KEYS){
        if(typeof snap[k]==='boolean')try{perf.set(k,snap[k]);}catch{}
      }
    }catch{}
  }
  function syncMobileFx(on){
    if(!on){
      if(mobileFxReduced)restoreMobileFx();
      return;
    }
    if(mobileFxReduced||!isMobileDevice())return;
    const perf=table?.Perf;
    if(typeof perf?.get!=='function'||typeof perf?.set!=='function')return;
    try{
      if(!window.sessionStorage?.getItem(PERF_KEY)){
        const snap={};
        for(const k of MOBILE_PERF_KEYS)snap[k]=!!perf.get(k);
        window.sessionStorage?.setItem(PERF_KEY,jsonKey(snap));
      }
      for(const k of MOBILE_PERF_KEYS){
        if(perf.get(k))perf.set(k,false);
      }
      mobileFxReduced=true;
    }catch{}
  }
  function clearTimers(r){
    if(!r)return;
    if(r.timer!=null){window.clearInterval(r.timer);r.timer=null;}
    if(r.probeTimer!=null){window.clearInterval(r.probeTimer);r.probeTimer=null;}
  }
  function stop(){
    waiting=null;
    const r=run;run=null;
    syncPerfStyle(false);
    syncMobileFx(false);
    if(!r)return;
    r.live=false;
    clearTimers(r);
    try{r.restore?.();}catch{}
  }
  function hiddenNode(el){
    return !el||el.hidden||el.inert||el.isConnected===false||el.getAttribute?.('aria-hidden')==='true';
  }
  function visibleNode(el){
    if(hiddenNode(el))return false;
    try{
      const css=window.getComputedStyle?.(el);
      if(css&&(css.display==='none'||css.visibility==='hidden'||css.visibility==='collapse'||css.opacity==='0'))return false;
    }catch{return false;}
    return true;
  }
  function onRoute(){
    try{
      if(typeof bgDetachedActive!=='undefined'&&bgDetachedActive)return true;
      if(table?.App?.current==='adventure')return true;
      const screen=doc.getElementById('screen-adventure');
      if(screen)return !hiddenNode(screen)&&screen.classList.contains('active');
      const bar=doc.getElementById('speed-btns');
      return !hiddenNode(bar);
    }catch{return false;}
  }
  // 热路径仅做 O(1) 内存态校验，禁止触碰 DOM 或布局属性。
  function fastLive(r,hook){
    if(!r||r!==run||!r.live||quiet||holding||doc.hidden)return false;
    if(hook&&r.hook!==hook)return false;
    const s=table?.Game?.S;
    return s===r.s&&s.adv===r.adv&&Number(s.adv.speed??1)===r.selected;
  }
  function markRead(r){
    if(r.read)return;
    r.read=true;
    Promise.resolve().then(()=>{if(run===r)notify();});
  }
  function usable(r){
    if(quiet||holding||!r||r!==run||doc.hidden||reading)return false;
    reading=true;
    try{
      const s=table.Game.S;
      return s===r.s&&table.CONFIG===r.cfg&&s.adv===r.adv&&Number(s.adv.speed??1)===r.selected&&
        guest(doc)===r.guest&&matchesOwner(s,r.owner)&&onRoute();
    }catch{return false;}finally{reading=false;}
  }
  function active(){
    if(run&&!quiet&&!holding&&!doc.hidden&&!usable(run))stop();
    return !!run;
  }
  function prepare(c){
    try{
      if(!c||typeof c!=='object'||!own(c,'ACTION_MS')||!own(c,'SPEEDS')||
          !('CAPTURE_MAX' in c||'SPEED_PACE' in c)||prepared.has(c))return;
      restoreMathMax();
      const d=Object.getOwnPropertyDescriptor(c,'ACTION_MS');
      if(!d?.configurable||!d.writable||!positive(d.value)||!speeds(c).includes(1))return;
      const hooks={};
      for(const k of ['ACTION_MS','SPEED_PACE']){
        const p=Object.getOwnPropertyDescriptor(c,k);
        if(!p?.configurable||!p.writable||(k==='SPEED_PACE'&&(!p.value||typeof p.value!=='object')))continue;
        let stable=null;
        if(k==='SPEED_PACE'&&Object.isFrozen(p.value)&&!Array.isArray(p.value)&&
           speeds(c).every(id=>!(id in p.value)||positive(Object.getOwnPropertyDescriptor(p.value,id)?.value))){
          const view={...p.value};
          for(const id of speeds(c)){
            Object.defineProperty(view,id,{enumerable:own(p.value,id),get(){
              const r=run;
              if(r&&r.key===id&&fastLive(r,get)){markRead(r);return r.factor;}
              return p.value[id];
            }});
          }
          stable=Object.freeze(view);
        }
        const get=()=>{
          if(stable)return stable;
          const r=run;
          if(fastLive(r,get)){markRead(r);return k==='ACTION_MS'?r.ms:r.view;}
          return p.value;
        };
        Object.defineProperty(c,k,{enumerable:p.enumerable,configurable:true,get});
        hooks[k]=get;
      }
      prepared.set(c,hooks);
    }catch{}
  }
  function attach(t,prepareCatch){
    table=t;
    if(!('CONFIG' in t))return;
    try{if(t.CONFIG)return;}catch{}
    const original=Object.freeze;
    function done(){if(Object.freeze===later)Object.freeze=original;}
    function later(c){
      if(c===Math)restoreMathMax();
      prepare(c);prepareCatch?.(c);
      const result=Reflect.apply(original,this,arguments);
      try{if(prepared.has(c))done();}catch{}
      return result;
    }
    try{Object.freeze=later;setTimeout(done,5000);}catch{done();}
  }
  function replace(r,obj,key,value){
    if(!obj||typeof obj!=='object')return false;
    const d=Object.getOwnPropertyDescriptor(obj,key);
    if(d?(!d.configurable||!d.writable||!positive(d.value)):(key in obj||!Object.isExtensible(obj)||Array.isArray(obj)))return false;
    const read=()=>{
      if(fastLive(r,null)){markRead(r);return value();}
      return d?.value;
    };
    const write=n=>{
      Object.defineProperty(obj,key,{...(d||{configurable:true,writable:true,enumerable:true}),value:n});
      if(run===r)stop();
    };
    Object.defineProperty(obj,key,{get:read,set:write,configurable:true,enumerable:d?.enumerable??true});
    r.restore=()=>{
      if(Object.getOwnPropertyDescriptor(obj,key)?.get!==read)return;
      if(d)Object.defineProperty(obj,key,d);else delete obj[key];
    };
    return true;
  }
  function choose(r){
    const c=r.cfg;
    r.restore?.();r.restore=null;r.hook=null;r.mode=null;r.read=false;
    while(r.modes.length){
      const k=r.modes.shift(),h=prepared.get(c)?.[k];
      const linked=k==='SPEED_PACE'&&replace(r,r.map,String(r.key),()=>r.factor);
      if(!linked){
        if(h&&Object.getOwnPropertyDescriptor(c,k)?.get===h)r.hook=h;
        else if(k!=='ACTION_MS'||!replace(r,c,k,()=>r.ms))continue;
      }
      const actual=c.ACTION_MS/(c.SPEED_PACE?.[r.key]??r.key);
      if(r.read&&Math.abs(actual-r.target)<1e-7){
        r.mode=k;r.read=false;r.from=now();r.samples=[];r.last=r.prev=r.measured=null;
        return true;
      }
      r.restore?.();r.restore=null;r.hook=null;
    }
    return false;
  }
  function pause(){
    const r=run;if(!r)return;
    r.live=false;
    r.samples=[];r.last=r.prev=r.measured=null;
    if(doc.hidden)clearTimers(r);
  }
  function hold(on){
    if(holding===on)return;
    holding=on;
    const r=run;
    if(!r)return;
    if(on){
      r.live=false;
      clearTimers(r);
      return;
    }
    if(!usable(r)){stop();return;}
    r.live=true;
    resume();
  }
  function samplePanel(r){
    if(!panelOpen||quiet||holding||run!==r||doc.hidden)return;
    const time=now(),b=r.adv.battle,prev=r.prev;
    if(!b||!Array.isArray(b.queue)||!Number.isInteger(b.turn)){r.prev=r.last=null;}
    else{
      const size=b.queue.length,turn=b.turn;
      if(!prev||prev.b!==b||prev.size!==size||prev.turn!==turn)r.prev={b,size,turn};
      if(!prev||prev.b!==b)r.last=null;
      else if(turn!==prev.turn||size!==prev.size){
        const one=(turn===prev.turn&&size===prev.size-1)||(turn===prev.turn+1&&prev.size===0);
        if(one&&r.last!=null){
          const diff=time-r.last;
          if(diff>=30&&diff<=2500){
            r.samples.push(diff);
            if(r.samples.length>8)r.samples.shift();
            const sorted=r.samples.slice().sort((a,b)=>a-b);
            r.measured=sorted[Math.floor(sorted.length/2)];
          }
        }
        r.last=one?time:null;
      }
    }
    if(time-r.lastUI>600){r.lastUI=time;notify();}
  }
  function syncProbeTimer(r){
    if(!r||run!==r)return;
    if(panelOpen&&!quiet&&!holding&&!doc.hidden){
      if(r.probeTimer==null&&typeof window.setInterval==='function'){
        r.samples=[];r.last=r.prev=null;
        r.probeTimer=window.setInterval(()=>samplePanel(r),180);
      }
    }else if(r.probeTimer!=null){
      window.clearInterval(r.probeTimer);r.probeTimer=null;
    }
  }
  function healthCheck(r){
    if(quiet||holding||run!==r)return;
    if(doc.hidden){pause();return;}
    if(!usable(r)){stop();notify();return;}
    if(!r.live){r.live=true;syncPerfStyle(true);}
  }
  function resume(){
    const r=run;
    if(quiet||holding||!r||doc.hidden||typeof window.setInterval!=='function')return;
    r.live=true;
    syncPerfStyle(true);
    syncMobileFx(true);
    if(r.timer==null)r.timer=window.setInterval(()=>healthCheck(r),1500);
    syncProbeTimer(r);
  }
  function setPanelOpen(on){
    panelOpen=!!on;
    if(run)syncProbeTimer(run);
  }
  function readyFor(ticket){
    try{
      const s=table?.Game?.S,a=ticket.a;
      const okGuest=ticket.fromPrefs?true:guest(doc)===ticket.guest;
      const hasId=list=>Array.isArray(list)&&a?.ids?.some(([id,dex])=>list.some(m=>m&&String(m.uid)===id&&String(m.id)===dex));
      return !!s?.adv&&!doc.hidden&&okGuest&&onRoute()&&positive(table.CONFIG?.ACTION_MS)&&
        speeds(table.CONFIG).includes(Number(s.adv.speed??1))&&(!a?.owner||matchesOwner(s,a.owner,!!ticket.fromPrefs))&&
        (ticket.fromPrefs&&(!a?.ids||!a.ids.length)?true:(hasId(s.mons)||hasId(s.link?.stash?.mons)));
    }catch{return false;}
  }
  function pickSpeed(n){
    const v=Number(n);
    return CUSTOM_SPEEDS.includes(v)?v:DEFAULT_SPEED;
  }
  function reserve(mult=DEFAULT_SPEED){
    const targetMult=pickSpeed(mult);
    if(run&&run.mult===targetMult)return '';
    if(run)stop();
    try{
      const s=table?.Game?.S;
      if(!s?.adv||!table?.CONFIG)return '还未读到游戏的速度设置，请在冒险载入后再试。';
      waiting={s,adv:s.adv,guest:guest(doc),owner:ownerMarks({save:s}),selected:Number(s.adv.speed??1),mult:targetMult};
      return '';
    }catch{return '暂时无法核对当前冒险，请稍后再试。';}
  }
  function startWaiting(){
    if(!waiting||holding||quiet||doc.hidden)return '';
    const expected=waiting;waiting=null;
    try{
      const s=table?.Game?.S;
      if(!s||s!==expected.s||s.adv!==expected.adv||guest(doc)!==expected.guest||
         !matchesOwner(s,expected.owner)||Number(s.adv.speed??1)!==expected.selected)
        return '当前账号、冒险或原生速度已变化，已取消等待中的 ×'+expected.mult+'。';
      return start(expected.mult);
    }catch{return '无法复核当前冒险，已取消等待中的 ×'+expected.mult+'。';}
  }
  function start(mult=DEFAULT_SPEED){
    const targetMult=pickSpeed(mult);
    if(holding||quiet)return reserve(targetMult);
    stop();
    try{
      const c=table?.CONFIG,s=table?.Game?.S;
      if(!s?.adv||doc.hidden||!onRoute())return table?'请先进入冒险页面。':'未读到速度配置，请刷新游戏后再试。';
      const list=speeds(c),ms=Number(c?.ACTION_MS);
      if(!positive(ms)||!list.includes(1))return '未识别游戏的动作间隔，已保留原速。';
      const selected=Number(s.adv.speed??1);
      if(!list.includes(selected))return '请先点一次游戏原生 ×1 或 ×3，再选 ×'+targetMult+'。';
      const key=selected,map=c.SPEED_PACE,base=Number(map?.[1]??1),pace=Number(map?.[key]??key);
      if(!positive(base)||!positive(pace))return '未识别当前倍率，已保留原速。';
      const factor=targetMult*base,target=ms/factor;
      const r={s,adv:s.adv,key,selected,mult:targetMult,cfg:c,owner:ownerMarks({save:s}),guest:guest(doc),
        unit:ms/base,target,factor,ms:target*pace,live:true,read:false,
        map,base,view:map?Object.freeze({...map,[key]:factor}):null,
        modes:map?['SPEED_PACE','ACTION_MS']:['ACTION_MS'],lastUI:0,from:now(),samples:[],measured:null,timer:null,probeTimer:null};
      run=r;
      if(!choose(r)){stop();return '本版速度配置只读，无法启用 ×'+targetMult+'。';}
      resume();
      return '';
    }catch{stop();return '当前版本不支持 ×'+targetMult+'，已保留原速。';}
  }
  function meter(){
    const r=run;
    if(!r)return '';
    if(holding)return '弹窗或离开冒险期间暂停 ×'+r.mult+'，回到冒险后自动恢复';
    const method=r.mode==='SPEED_PACE'?'引擎倍率锁定':'动作间隔锁定';
    const status=r.read?'已生效 · 稳定 ×'+r.mult:'等待下一回合读取';
    const stepText=r.measured!=null?' · 实测动作间隔 '+Math.round(r.measured)+' ms':'';
    const bucketText=bucketBoosted?' · 限流桶已扩容':'';
    return '稳定 ×'+r.mult+' · '+status+'（'+method+bucketText+'）'+stepText;
  }
  function badge(){
    if(!run)return '';
    if(holding)return '暂停中';
    return run.read?'×'+run.mult:'×'+run.mult+'…';
  }
  // 开启当前地区所有已解锁章节（含道馆、联盟及后日谈）循环，并从本区第 1 章起头循环刷图。
  function loopCurrentRegion(mode='all'){
    try{
      const game=table?.Game,story=table?.STORY,advMod=table?.Adventure;
      const adv=game?.S?.adv;
      if(!game||!story||!advMod||!adv)return false;
      const reg=game.currentRegion?.()||story.regionOf?.(adv.chapter);
      if(!reg?.key)return false;
      const all=story.chaptersOf?.(reg.key)||[];
      if(!all.length)return false;
      const league=all.filter(i=>story.CHAPTERS?.[i]?.league);
      const normal=league.length?all.filter(i=>i<league[0]):all;
      const post=league.length&&game.regionDone?.(reg.key)?all.filter(i=>i>league[league.length-1]):[];
      const unlocked=Number(adv.unlocked??0);
      const keys=[];
      for(const i of [...normal,...post])if(i<=unlocked)keys.push(i);
      if(league.length&&league[0]<=unlocked&&typeof advMod.loopKey==='function'){
        keys.push(advMod.loopKey(league[0]));
      }
      if(!keys.length)return false;
      const want=new Set(keys);
      if(mode==='ifEmpty'){
        const hasHere=(adv.loops||[]).some(k=>want.has(k));
        if(hasHere)return false;
      }
      for(const old of [...(adv.loops||[])]){
        if(!want.has(old)&&typeof advMod.toggleLoop==='function')advMod.toggleLoop(old);
      }
      for(const k of keys){
        if(!advMod.isLooping?.(k)&&typeof advMod.toggleLoop==='function')advMod.toggleLoop(k);
      }
      game.save?.();
      const firstCh=normal.find(i=>i<=unlocked)??all[0];
      if(firstCh!=null&&adv.chapter!==firstCh){
        if(typeof table.Screens?.adventure?.goChapter==='function')table.Screens.adventure.goChapter(firstCh);
        else if(typeof advMod.setChapter==='function')advMod.setChapter(firstCh);
      }
      return true;
    }catch{return false;}
  }
  function inBattle(){
    try{return !!table?.Game?.S?.adv?.battle?.enemies?.some(m=>m?.hp>0);}catch{return false;}
  }
  return {stop,pause,resume,hold,idle:on=>{quiet=on;if(on&&run){run.live=false;}},held:()=>quiet||holding,selected:()=>!!(run||waiting),waiting:()=>!!waiting,currentSpeed:()=>run?run.mult:0,waitingSpeed:()=>waiting?waiting.mult:0,targetSpeed:()=>run?.mult||waiting?.mult||0,nativeSpeed:()=>Number(table?.Game?.S?.adv?.speed??1),restoreMobileFx,loopCurrentRegion,reserve,startWaiting,onRoute,visibleNode,inBattle,prepare,attach,active,start,readyFor,diagnostic,observed:()=>!!run?.read,meter,badge,setPanelOpen,listen:f=>{notify=f;}};
}

// 只接受有区域及目标双重证据的单只传说战。不会改写副本进度、战绩和奖励。
function zoneKey(z){
  const id=z&&typeof z==='object'?z.id:z;
  return idOK(id)?String(id):null;
}
function isWorldBossBattle(a,b,zones){
  const z=a?.zone;
  return !!(z?.wb||b?.wb||(z&&zones?.get?.(z.id??z)?.wb));
}
function legendTarget(a,b,game,zones,allowWb=false) {
  const z=a?.zone,key=zoneKey(z);
  if(!z||key==null||!b?.zone||(b.zone!==true&&zoneKey(b.zone)!==key)||
    !['wild','static'].includes(b.kind)||!Array.isArray(b.enemies)||b.enemies.length!==1||
    b.horde||b.event||b.raid||b.megaRaid||b.roam||b.roamer||b.nocatch||b.trainer||
    b.rate===0||z.mcap||(!allowWb&&(z.wb||b.wb))||b.spirit||b.veiled)return null;
  const w=b.enemies[0];
  if(!w||!idOK(w.id)||w.spirit||w.veiled||w.nocatch||w.raid||w.roam)return null;
  const d=game.DEX?.[w.id];
  if(z.foe!=null&&String(z.foe)!==String(w.id))return null;
  if(!d?.legendary&&!d?.mythical&&(!idOK(z.foe)||d?.legendary===false))return null;
  if(b.zone===true&&(!idOK(z.foe)||(!d?.legendary&&!d?.mythical)))return null;
  if(!allowWb&&zones?.get?.(z.id??z)?.wb)return null;
  return w;
}
function legendMember(r,m){
  return m&&String(m.id)===String(r.id)&&!!m.shiny===r.shiny;
}
function snapshotBeforeMons(mons){
  if(!Array.isArray(mons))return null;
  if(mons.length<=200)return {set:new Set(mons.map(m=>String(m?.uid))),len:mons.length};
  const tail=new Set();
  for(let i=Math.max(0,mons.length-8);i<mons.length;i++)tail.add(String(mons[i]?.uid));
  return {set:null,len:mons.length,tail};
}
function isNewMonSince(snap,m,idx){
  if(!snap||!m||!idOK(m.uid))return false;
  const uid=String(m.uid);
  if(snap.set)return !snap.set.has(uid);
  return idx>=Math.max(0,snap.len-2)&&!snap.tail.has(uid);
}
function isOwnedMonRef(s,w){
  if(!s||!w||!Array.isArray(s.mons))return false;
  if(s.mons.length<=64)return s.mons.includes(w);
  if(w.uid!=null){
    const u=String(w.uid);
    if(Array.isArray(s.team)&&s.team.some(k=>k!=null&&String(k)===u))return true;
    if(Array.isArray(s.road)&&s.road.some(k=>k!=null&&String(k)===u))return true;
  }
  return false;
}
function newLegend(r){
  if(!r.before||!Array.isArray(r.s.mons))return false;
  const mons=r.s.mons,start=r.before.set?0:Math.max(0,r.before.len-2);
  for(let i=start;i<mons.length;i++){
    const m=mons[i];
    if(legendMember(r,m)&&isNewMonSince(r.before,m,i))return true;
  }
  return false;
}
// 仅核实失败后尝试一次。目标和区域仍需一致，已入库、重复、无空位时跳过。
function collectLegend(r,game,zones,seen){
  const {a,b,w,s,stats,id,uid,level,shiny}=r;
  if(!Array.isArray(s.mons)||!r.before||!idOK(uid)||!Number.isInteger(level)||level<1||level>999)
    return '无法核对成员或等级，未补收';
  // 返回地图之前游戏已登记本次首领尝试时，以本场记录核对刚结束的副本。
  const returned=a.zone==null&&Number.isSafeInteger(r.tries)&&s.legTries?.[id]===r.tries+1;
  const view=returned?{zone:r.zoneSnapshot}:a;
  if(a.battle!=null||zoneKey(view.zone)!==r.zoneKey||legendTarget(view,b,game,zones)!==w||
     w.id!==id||w.uid!==uid||w.level!==level||!!w.shiny!==shiny)
    return '副本或目标已变化，未补收';
  if(!Number.isSafeInteger(r.wins)||stats.wins!==r.wins+1||stats.throws!==r.thrown+1||
      stats.caught!==r.caught||!Number.isFinite(w.hp)||w.hp>0)
    return '未确认胜利和一次投球失败，未补收';
  if(newLegend(r)||s.mons.some(m=>m&&String(m.uid)===String(uid)))return '仓库已有目标，未重复收纳';
  if(typeof game.receive!=='function'||typeof game.hasRoom!=='function')return '游戏未提供收纳或空位检查';
  if(!game.hasRoom())return '仓库已满，未补收';
  const home=r.home,mon={uid,id,level,xp:0,shiny};
  if(s.mons.some(m=>legendMember(r,m))||game.isDup?.(mon,home)||game.overRoom?.(mon,home))
    return '已有同色成员或达到收纳上限，未补收';
  const key='legend/'+r.zoneKey+'/'+id+'/'+uid;
  if(seen.has(key))return '本场已处理，未重试';
  seen.add(key);if(seen.size>512)seen.delete(seen.values().next().value);
  let got;
  try{got=game.receive(mon,{home,room:true,rise:false});}catch{}
  let addedOK=false;
  for(let i=r.before.set?0:Math.max(0,r.before.len-2);i<s.mons.length;i++){
    const m=s.mons[i];
    if(legendMember(r,m)&&isNewMonSince(r.before,m,i)&&
      (String(m.uid)===String(uid)||m===got?.mon||String(m.uid)===String(got?.mon?.uid))){
      addedOK=true;break;
    }
  }
  if(!addedOK)
    return '未核实新增成员，未重试';
  return '补收已入库 · 不计副本通关';
}

// 徘徊目标的战斗标记与副本区域、普通野外序号相互独立。只读取游走资料。
function roamMarked(b){
  return !!(b&&(b.roam||b.roamer||b.enemies?.[0]?.roam||b.kind==='roam'||b.kind==='roamer'));
}
function roamingTarget(game,cfg,a,b){
  if(!roamMarked(b)||!['wild','static','roam','roamer'].includes(b.kind)||!Array.isArray(b.enemies)||
     b.enemies.length!==1||a.zone||a.tower||a.league||a.event||b.zone||b.event||b.horde||
     b.trainer||b.raid||b.megaRaid||b.tower||b.league||b.nocatch||b.wb||b.chapterBoss||
     b.chroma||b.elite||b.reward||b.veiled||b.spirit)return null;
  const w=b.enemies[0],s=game.S;
  if(!w||!idOK(w.id)||w.nocatch||w.veiled||w.spirit||w.raid||isOwnedMonRef(s,w))return null;
  const id=String(w.id),match=x=>String(x)===id;
  const data=game.DEX?.[w.id],roam=s.roam;
  const markers=[b.roam,b.roamer,w.roam].filter(Boolean);
  let exact=false;
  for(const mark of markers){
    if(mark===true)continue;
    const token=obj(mark)?mark.id??mark.foe:mark;
    if(!idOK(token)||!match(token))return null;
    exact=true;
  }
  const groups=cfg.ROAMING?.GROUPS;
  const listed=Array.isArray(groups)&&groups.some(g=>Array.isArray(g?.ids)&&g.ids.some(match));
  const here=roam?.at?.[w.id]?.ch;
  const local=here!=null&&String(here)===String(a.chapter);
  if(!listed&&!data?.legendary&&!data?.mythical&&!(exact&&local))return null;
  if(!exact&&!listed&&!local)return null;
  if(Array.isArray(roam?.caught)&&roam.caught.some(match))return null;
  return w;
}
function roamReport(r,game){
  const st=r.stats, n=st.throws-r.thrown, got=st.caught-r.caught;
  const head='徘徊 #'+r.id+(r.shiny?' (闪光)':'')+' · ';
  if(![r.thrown,r.caught,st.throws,st.caught].every(x=>Number.isSafeInteger(x)&&x>=0))
    return head+'无法核对投球计数';
  if(n===0){
    if(got===1&&newLegend(r))return head+'免投球 · 已核对入库';
    if(typeof game.hasRoom==='function'&&!game.hasRoom())return head+'未投球 · 仓库已满';
    if([false,0].includes(r.a.capture?.on))return head+'未投球 · 游戏捕捉已关闭';
    return head+(r.w.hp>0?'未投球 · 未击倒目标':'未投球 · 请检查捕捉筛选');
  }
  if(n!==1||![0,1].includes(got))return head+'投球计数不明确，请核对仓库';
  const action=!r.roamCatch?'默认捕捉率':r.roamRead?'已读取 100% 徘徊捕捉率':r.applied==='rate'?'概率已调至 100%':r.applied==='shake'?'已调整摇球判定':
    r.inputSeen?'已调整本球参数':r.alreadyCertain?'原概率已达 100%':r.rateNote||'未识别概率计算';
  const outcome=got===1&&newLegend(r)?'捕获成功 · 已核对入库':
    got===1?'捕获计数增加 · 未核对到新增成员':newLegend(r)?'发现新增成员 · 计数未确认':'未捕获';
  return head+action+' · '+outcome;
}
// 游走首领可能在登记投球前，先从 ROAMING.CATCH 组装这一球的参数。
// 模块尚未冻结时保留只读访问入口。可写的表只在这场战斗中临时监听。
const roamRates=new WeakMap();
function watchRoamChance(table,freezing){
  if(!table||typeof table!=='object')return null;
  if(roamRates.has(table))return roamRates.get(table);
  const prop=Object.getOwnPropertyDescriptor(table,'CATCH');
  if(!prop?.configurable||!prop.writable||!Number.isFinite(prop.value)||prop.value<=0||prop.value>=1)return null;
  const state={read:null,busy:false,raw:prop.value};
  function get(){
    if(!state.read||state.busy)return state.raw;
    state.busy=true;
    try{return state.read()?1:state.raw;}catch{return state.raw;}finally{state.busy=false;}
  }
  function restore(){
    if(freezing||Object.getOwnPropertyDescriptor(table,'CATCH')?.get!==get)return;
    Object.defineProperty(table,'CATCH',{...prop,value:state.raw});
    roamRates.delete(table);
  }
  function set(n){
    state.raw=n;state.read=null;restore();
  }
  try{
    Object.defineProperty(table,'CATCH',{enumerable:prop.enumerable,configurable:true,get,set:freezing?undefined:set});
    state.restore=restore;roamRates.set(table,state);return state;
  }catch{return null;}
}
function prepareRoamChance(c){
  if(!obj(c))return;
  if(own(c,'CATCH')&&own(c,'GROUPS')&&(own(c,'STAY_MIN')||own(c,'MIN_LEVEL'))){
    watchRoamChance(c,true);return;
  }
  if(!own(c,'ROAMING')||!own(c,'CAPTURE_MAX'))return;
  const d=Object.getOwnPropertyDescriptor(c,'ROAMING'),v=d?.value;
  // 表可能先于配置创建并被冻结。只为可验证的普通配置对象保留等值只读视图。
  if(!d?.configurable||!d.writable||!obj(v)||!Object.isFrozen(v)||roamRates.has(v)||
     !Array.isArray(v.GROUPS)||!Number.isFinite(v.CATCH))return;
  const clone=Object.create(Object.getPrototypeOf(v));
  const fields=Object.getOwnPropertyDescriptors(v);
  if(!fields.CATCH||!('value' in fields.CATCH))return;
  fields.CATCH={...fields.CATCH,configurable:true,writable:true};
  Object.defineProperties(clone,fields);
  if(watchRoamChance(clone,true))Object.defineProperty(c,'ROAMING',{...d,value:Object.freeze(clone)});
}
function rawRoamChance(cfg){
  const table=cfg?.ROAMING;
  return roamRates.get(table)?.raw??table?.CATCH;
}
function noRoamChance(cfg,rate){
  const p=rawRoamChance(cfg);
  return rate===0||(p!=null?(!Number.isFinite(p)||p<=0):rate==null&&cfg?.LEGENDARY_CAPTURE_RATE===0);
}

// 普通野外只处理一场中游戏实际登记的一次投球。保留登记的原值和原有属性，
// 命中后或离开同步结算时撤下临时函数。游戏自行产生摇球数值、计数与入库。
// 提前缓存的算术函数或幂运算符不会经过临时算术监听。对在页面初始化时识别出的
// 配置只暴露当前这一球的输入，配置本身仍由游戏冻结。结束后读取值恢复。
// 异色团体战 100% 必捕：通过触发原生 Master Ball 保底（RAID.PITY = 1, RAID.CATCH = 1）绕过 70% 上限，关闭即还原。
const raidRates=new WeakMap();
function watchRaidChance(table){
  if(!table||typeof table!=='object')return null;
  if(raidRates.has(table))return raidRates.get(table);
  const dCatch=Object.getOwnPropertyDescriptor(table,'CATCH');
  const dPity=Object.getOwnPropertyDescriptor(table,'PITY');
  if(!dCatch?.configurable||!dCatch.writable||!Number.isFinite(dCatch.value))return null;
  if(!dPity?.configurable||!dPity.writable||!Number.isFinite(dPity.value))return null;
  const state={rawCatch:dCatch.value,rawPity:dPity.value};
  try{
    Object.defineProperty(table,'CATCH',{
      enumerable:dCatch.enumerable,configurable:true,
      get(){return raidCatchOn?1:state.rawCatch;},
      set(n){state.rawCatch=n;}
    });
    Object.defineProperty(table,'PITY',{
      enumerable:dPity.enumerable,configurable:true,
      get(){return raidCatchOn?1:state.rawPity;},
      set(n){state.rawPity=n;}
    });
    raidRates.set(table,state);
    return state;
  }catch{return null;}
}
function prepareRaidChance(c){
  if(!obj(c))return;
  if(own(c,'CATCH')&&own(c,'PITY')&&own(c,'EPOCH')){watchRaidChance(c);return;}
  if(!own(c,'RAID')||!own(c,'CAPTURE_MAX'))return;
  const d=Object.getOwnPropertyDescriptor(c,'RAID'),v=d?.value;
  if(!obj(v)||!Number.isFinite(v.CATCH)||!Number.isFinite(v.PITY))return;
  if(!Object.isFrozen(v)){watchRaidChance(v);return;}
  if(!d?.configurable||!d.writable||raidRates.has(v))return;
  const clone=Object.create(Object.getPrototypeOf(v));
  const fields=Object.getOwnPropertyDescriptors(v);
  if(!fields.CATCH||!fields.PITY)return;
  fields.CATCH={...fields.CATCH,configurable:true,writable:true};
  fields.PITY={...fields.PITY,configurable:true,writable:true};
  Object.defineProperties(clone,fields);
  if(watchRaidChance(clone))Object.defineProperty(c,'RAID',{...d,value:Object.freeze(clone)});
}
function applyRaidCatch(on,persist=true){
  raidCatchOn=!!on;
  if(persist){
    try{
      if(raidCatchOn)session?.setItem(RAID_CATCH_KEY,'1');
      else session?.removeItem(RAID_CATCH_KEY);
    }catch{}
  }
  const raid=gameTable?.CONFIG?.RAID;
  if(raid&&!raidRates.has(raid)){
    if(raidCatchOn){
      try{
        if(savedRaidCatch===null&&Number.isFinite(raid.CATCH))savedRaidCatch=raid.CATCH;
        if(savedRaidPity===null&&Number.isFinite(raid.PITY))savedRaidPity=raid.PITY;
        raid.CATCH=1;raid.PITY=1;
      }catch{}
    }else{
      try{
        if(savedRaidCatch!==null)raid.CATCH=savedRaidCatch;
        if(savedRaidPity!==null)raid.PITY=savedRaidPity;
      }catch{}
      savedRaidCatch=null;savedRaidPity=null;
    }
  }
  return true;
}
// 世界首领 100% 必捕：通过启动期预挂 CONFIG.WORLDBOSS.CATCH 动态 getter（冻结后仍可实时切换），
// 让游戏原生 ye() 投球直接以 100% 概率一球捕获并正常触发 LegendZones.record / WorldBoss.markCaught。
const wbRates=new WeakMap();
function watchWbChance(table){
  if(!table||typeof table!=='object')return null;
  if(wbRates.has(table))return wbRates.get(table);
  const dCatch=Object.getOwnPropertyDescriptor(table,'CATCH');
  if(!dCatch?.configurable||!dCatch.writable||!Number.isFinite(dCatch.value)||dCatch.value<=0||dCatch.value>=1)return null;
  const state={rawCatch:dCatch.value};
  try{
    Object.defineProperty(table,'CATCH',{
      enumerable:dCatch.enumerable,configurable:true,
      get(){return (opts?.legend&&!wbCatchPaused)?1:state.rawCatch;},
      set(n){state.rawCatch=n;}
    });
    wbRates.set(table,state);
    return state;
  }catch{return null;}
}
function prepareWbChance(c){
  if(!obj(c))return;
  if(own(c,'CATCH')&&own(c,'SHIELD_DAYS')&&own(c,'CAPTURE_H')){watchWbChance(c);return;}
  if(!own(c,'WORLDBOSS')||!own(c,'CAPTURE_MAX'))return;
  const d=Object.getOwnPropertyDescriptor(c,'WORLDBOSS'),v=d?.value;
  if(!obj(v)||!Number.isFinite(v.CATCH))return;
  if(!Object.isFrozen(v)){watchWbChance(v);return;}
  if(!d?.configurable||!d.writable||wbRates.has(v))return;
  const clone=Object.create(Object.getPrototypeOf(v));
  const fields=Object.getOwnPropertyDescriptors(v);
  if(!fields.CATCH||!('value' in fields.CATCH))return;
  fields.CATCH={...fields.CATCH,configurable:true,writable:true};
  Object.defineProperties(clone,fields);
  if(watchWbChance(clone))Object.defineProperty(c,'WORLDBOSS',{...d,value:Object.freeze(clone)});
}
// 解除「每队仅限 1 只超级进化」限制 + 大仓库性能优化引擎：
// 1) 多只 Mega：仅在队伍判重/载入检查的同步窗口内临时屏蔽 isMega 合并，不影响战斗图标/动画/图鉴。
// 2) 大仓库防卡顿：Game.getMon/teamMons O(1) 索引、大存档 Game.save 帧外合并（切后台/退出/手动操作立即同步落盘）、
//    UI.keepSprites 解码限流（<=80 张）、Screens.team/pokedex 顶栏角标缓存。
// 正式服 a.__seal() 会在 Object.freeze(table) 之前用 _u() 将模块方法锁死为 configurable:false getter，
// 因此在 Object.freeze(Math) → Object.freeze(table) 的同步启动窗内精准拦截 _u() 的 defineProperty，接入即立刻还原原生 Object.defineProperty。
const MULTI_MEGA_METHODS=new Set([
  'beingOf','speciesOf','keepOne','keepAll','holdsOne',
  'oneSpecies','eliteTeam','plannedTeam','activeTeam',
  'receive','putInMon','evolveMon','trimNow','load'
]);
let multiMegaFormsHooked=false,multiMegaGameHooked=false;
let pcPerfGetMonHooked=false,pcPerfTeamMonsHooked=false,pcPerfSaveHooked=false,pcPerfSpritesHooked=false,pcPerfBadgesHooked=false,pcPerfEvoHooked=false,pcPerfDupHooked=false;
let pcStateRev=0;
let flushPendingGameSave=()=>{};
let disarmMultiMegaSeal=()=>{};
let femaleEvoBasesCache=null;
function getFemaleEvoBases(){
  if(femaleEvoBasesCache)return femaleEvoBasesCache;
  const set=new Set([666,521,593,668]);
  try{
    const list=gameTable?.FORMS?.LIST;
    if(Array.isArray(list)){
      for(const f of list)if(f&&f.female&&f.base!=null)set.add(f.base);
      femaleEvoBasesCache=set;
    }
  }catch{}
  return set;
}
function pcEvoEpoch(game,includeEnv=false){
  const s=game?.S;
  if(!s)return '';
  const mons=s.mons,len=Array.isArray(mons)?mons.length:0;
  const lastUid=len?(mons[len-1]?.uid||''):'';
  const penLen=s.pension?.mons?.length||0;
  const keepDupN=s.keepDup?Object.keys(s.keepDup).length:0;
  const base=pcStateRev+'|'+len+'|'+lastUid+'|'+(s.stats?.evolutions||0)+'|'+(s.under?.gemsSpent||0)+'|'+penLen+'|'+
    (s.link?.side||'')+'|'+(s.adv?.unlocked||0)+'|'+keepDupN+'|'+
    (s.tradeOut?1:0)+(s.tradeIn?1:0)+(s.worldOuts?.length||0);
  if(!includeEnv)return base;
  const teamKey=Array.isArray(s.team)?s.team.join(','):'';
  const dt=gameTable?.DAYTIME?.current?.()||'';
  const wt=gameTable?.WEATHER?.current?.(s.adv?.nodes?.[s.adv?.node])||'';
  return base+'|'+teamKey+'|'+dt+'|'+wt;
}
function isUidSensitiveEvo(id,evos){
  if(!Array.isArray(evos)||evos.length>1||id===665)return true;
  const fb=getFemaleEvoBases();
  for(let i=0;i<evos.length;i++)if(fb.has(evos[i]?.to))return true;
  return false;
}
function wrapCachedLevelEvo(orig,game,isList){
  let lastEpoch='',cache=new Map();
  return function(h){
    if(!h||h.id==null)return isList?[]:null;
    const evos=gameTable?.EVOLUTIONS?.[h.id];
    if(Array.isArray(evos)){
      let anyLv=false;
      for(let i=0;i<evos.length;i++){
        if(evos[i]?.level&&h.level>=evos[i].level){anyLv=true;break;}
      }
      if(!anyLv)return isList?[]:null;
    }else if(gameTable?.EVOLUTIONS){
      return isList?[]:null;
    }
    const monsLen=game?.S?.mons?.length||0;
    if(monsLen<120)return Reflect.apply(orig,this,arguments);
    const epoch=pcEvoEpoch(game,true);
    if(epoch!==lastEpoch){lastEpoch=epoch;cache.clear();}
    const uidPart=isUidSensitiveEvo(h.id,evos)?(':'+h.uid):'';
    const key=h.id+':'+h.level+':'+(h.shiny?1:0)+':'+(h.reg||'')+':'+(h.rank>0?1:0)+uidPart;
    if(cache.has(key))return cache.get(key);
    const res=Reflect.apply(orig,this,arguments);
    if(cache.size>4000)cache.clear();
    cache.set(key,res);
    return res;
  };
}
function wrapCachedFlipEvo(orig,game){
  let lastEpoch='',cache=new Map();
  return function(h){
    if(!h||h.id==null)return null;
    const evos=gameTable?.EVOLUTIONS?.[h.id];
    const flips=gameTable?.CONFIG?.FLIP_EVOLUTIONS;
    if(gameTable?.EVOLUTIONS&&flips){
      if(!Array.isArray(evos))return null;
      let anyFlip=false;
      for(let i=0;i<evos.length;i++){
        if(evos[i]?.level&&flips[evos[i].to]&&h.level>=evos[i].level){anyFlip=true;break;}
      }
      if(!anyFlip)return null;
    }
    const monsLen=game?.S?.mons?.length||0;
    if(monsLen<120)return Reflect.apply(orig,this,arguments);
    const epoch=pcEvoEpoch(game,false);
    if(epoch!==lastEpoch){lastEpoch=epoch;cache.clear();}
    const key=h.id+':'+h.level+':'+(h.shiny?1:0)+':'+(h.reg||'')+':'+(h.rank>0?1:0);
    if(cache.has(key))return cache.get(key);
    const res=Reflect.apply(orig,this,arguments);
    if(cache.size>2000)cache.clear();
    cache.set(key,res);
    return res;
  };
}
function wrapCachedItemEvo(orig,game){
  let lastEpoch='',cache=new Map();
  return function(h){
    if(!h||h.id==null)return [];
    const evos=gameTable?.EVOLUTIONS?.[h.id];
    if(gameTable?.EVOLUTIONS){
      if(!Array.isArray(evos))return [];
      let anyItem=false;
      for(let i=0;i<evos.length;i++){if(evos[i]?.item){anyItem=true;break;}}
      if(!anyItem)return [];
    }
    const monsLen=game?.S?.mons?.length||0;
    if(monsLen<120)return Reflect.apply(orig,this,arguments);
    const dt=gameTable?.DAYTIME?.current?.()||'';
    const epoch=pcEvoEpoch(game,false)+'|'+dt;
    if(epoch!==lastEpoch){lastEpoch=epoch;cache.clear();}
    const key=h.id+':'+(h.shiny?1:0)+':'+(h.reg||'')+':'+(h.rank>0?1:0);
    if(cache.has(key))return cache.get(key);
    const res=Reflect.apply(orig,this,arguments);
    if(cache.size>2000)cache.clear();
    cache.set(key,res);
    return res;
  };
}
function wrapCachedEvoBlocked(orig,game){
  let lastEpoch='',cache=new Map();
  return function(h,to){
    if(!h||to==null)return Reflect.apply(orig,this,arguments);
    const monsLen=game?.S?.mons?.length||0;
    if(monsLen<120)return Reflect.apply(orig,this,arguments);
    const epoch=pcEvoEpoch(game,false);
    if(epoch!==lastEpoch){lastEpoch=epoch;cache.clear();}
    const key=h.id+':'+to+':'+(h.shiny?1:0)+':'+(h.reg||'')+':'+(h.rank>0?1:0);
    if(cache.has(key))return cache.get(key);
    const res=Reflect.apply(orig,this,arguments);
    if(cache.size>4000)cache.clear();
    cache.set(key,res);
    return res;
  };
}
function wrapCachedDupCheck(orig,game){
  let lastEpoch='',cache=new Map();
  return function(h,home){
    if(!h||h.id==null)return Reflect.apply(orig,this,arguments);
    const monsLen=game?.S?.mons?.length||0;
    if(monsLen<120)return Reflect.apply(orig,this,arguments);
    const epoch=pcEvoEpoch(game,false);
    if(epoch!==lastEpoch){lastEpoch=epoch;cache.clear();}
    const key=h.id+':'+(h.shiny?1:0)+':'+(home||h.reg||'');
    if(cache.has(key))return cache.get(key);
    const res=Reflect.apply(orig,this,arguments);
    if(cache.size>4000)cache.clear();
    cache.set(key,res);
    return res;
  };
}
let monIdxArr=null,monIdxLen=-1,monIdxMap=new Map();
function rebuildMonIndex(mons){
  monIdxMap.clear();
  for(let i=0;i<mons.length;i++){
    const u=mons[i]?.uid;
    if(u!=null)monIdxMap.set(u,i);
  }
  monIdxArr=mons;
  monIdxLen=mons.length;
}
function fastGetMonFromS(s,uid){
  const mons=s?.mons;
  if(!Array.isArray(mons)||mons.length<64)return undefined;
  if(mons!==monIdxArr||mons.length!==monIdxLen)rebuildMonIndex(mons);
  let idx=monIdxMap.get(uid);
  if(idx!==undefined){
    const hit=mons[idx];
    if(hit&&hit.uid===uid)return hit;
    rebuildMonIndex(mons);
    idx=monIdxMap.get(uid);
    if(idx!==undefined&&mons[idx]?.uid===uid)return mons[idx];
  }
  return null;
}
function wrapFastGetMon(orig,game){
  return function getMon(uid){
    if(typeof uid==='string'&&(uid.startsWith('t:')||uid.startsWith('c:')))return Reflect.apply(orig,this,arguments);
    const s=game?.S;
    const hit=fastGetMonFromS(s,uid);
    if(hit)return hit;
    const fb=Reflect.apply(orig,this,arguments);
    if(hit===null&&fb&&Array.isArray(s?.mons)&&s.mons.length>=64&&fb.uid===uid){
      // 罕见同长度原地替换场景：自动重建索引避免再次 miss
      rebuildMonIndex(s.mons);
    }
    return fb;
  };
}
function wrapFastTeamMons(orig,game){
  return function teamMons(list){
    const s=game?.S,mons=s?.mons;
    if(!Array.isArray(mons)||mons.length<64)return Reflect.apply(orig,this,arguments);
    let uids=list;
    if(uids===undefined){
      if(s.adv?.tower||s.adv?.event||s.adv?.league||s.adv?.zone||s.link||!Array.isArray(s.road)||!s.road.length){
        return Reflect.apply(orig,this,arguments);
      }
      uids=s.road;
    }
    if(!Array.isArray(uids))return Reflect.apply(orig,this,arguments);
    const out=[];
    for(let i=0;i<uids.length;i++){
      const u=uids[i];
      if(typeof u==='string'&&(u.startsWith('t:')||u.startsWith('c:')))return Reflect.apply(orig,this,arguments);
      const m=fastGetMonFromS(s,u);
      if(m)out.push(m);
      else return Reflect.apply(orig,this,arguments);
    }
    return out;
  };
}
function wrapOptimizedSave(orig,game){
  let lastSaveAt=0,timer=0,idleId=0,pendingArg=undefined,dirty=false;
  const runNow=()=>{
    if(!dirty)return;
    dirty=false;
    if(timer){try{clearTimeout(timer);}catch{} timer=0;}
    if(idleId&&typeof cancelIdleCallback==='function'){try{cancelIdleCallback(idleId);}catch{} idleId=0;}
    const arg=pendingArg;
    pendingArg=undefined;
    lastSaveAt=Date.now();
    return Reflect.apply(orig,game,arg!==undefined?[arg]:[]);
  };
  flushPendingGameSave=runNow;
  return function save(arg){
    const monsLen=game?.S?.mons?.length||0;
    const immediate=monsLen<300||arg?.force===true||getRealHidden();
    if(immediate){
      if(dirty){
        dirty=false;
        if(timer){try{clearTimeout(timer);}catch{} timer=0;}
        if(idleId&&typeof cancelIdleCallback==='function'){try{cancelIdleCallback(idleId);}catch{} idleId=0;}
        pendingArg=undefined;
      }
      lastSaveAt=Date.now();
      return Reflect.apply(orig,this,arguments);
    }
    // 合并高频保存：非 idle 标记优先保留（确保云同步即时感知）；首帧后 40ms 写入，突发连写 1.8s 合并一次，杜绝大存档同步卡顿。
    if(!dirty||arg?.idle!==true)pendingArg=arg;
    dirty=true;
    if(timer||idleId)return;
    const elapsed=Date.now()-lastSaveAt;
    const delay=elapsed>=1800?40:Math.max(40,1800-elapsed);
    timer=setTimeout(()=>{
      timer=0;
      if(!dirty)return;
      if(typeof requestIdleCallback==='function'&&!getRealHidden()){
        idleId=requestIdleCallback(()=>{idleId=0;runNow();},{timeout:600});
      }else{
        runNow();
      }
    },delay);
  };
}
function wrapCappedKeepSprites(orig){
  return function keepSprites(list){
    if(Array.isArray(list)&&list.length>80){
      return Reflect.apply(orig,this,[list.slice(0,80)]);
    }
    return Reflect.apply(orig,this,arguments);
  };
}
function installPcBadgeHooks(t){
  if(pcPerfBadgesHooked||!t||typeof t!=='object')return;
  const game=t.Game,screens=t.Screens;
  if(!game||!screens)return;
  try{
    if(screens.team&&typeof screens.team.newCount==='function'){
      const d=Object.getOwnPropertyDescriptor(screens.team,'newCount');
      if(!d||d.writable||d.configurable){
        const origNew=screens.team.newCount;
        let lastKey='',lastAt=0,lastVal=0;
        screens.team.newCount=function newCount(){
          const s=game.S,mons=s?.mons;
          if(Array.isArray(mons)&&mons.length>=150){
            const penLen=s.pension?.mons?.length||0;
            const lastUid=mons.length?mons[mons.length-1]?.uid:'';
            const key=mons.length+':'+lastUid+':'+(s.pcVisit||0)+':'+penLen;
            const now=Date.now();
            if(key===lastKey&&now-lastAt<1200)return lastVal;
            lastKey=key;lastAt=now;
            return lastVal=Reflect.apply(origNew,this,arguments);
          }
          return Reflect.apply(origNew,this,arguments);
        };
      }
    }
    if(screens.pokedex&&typeof screens.pokedex.newCount==='function'){
      const d=Object.getOwnPropertyDescriptor(screens.pokedex,'newCount');
      if(!d||d.writable||d.configurable){
        const origDexNew=screens.pokedex.newCount;
        let lastKey='',lastAt=0,lastVal=0;
        screens.pokedex.newCount=function newCount(){
          const s=game.S;
          if(s?.dex&&Array.isArray(s.mons)&&s.mons.length>=150){
            const key=(s.mons.length)+':'+(s.dexVisit||0)+':'+(s.dexLast?.length||0);
            const now=Date.now();
            if(key===lastKey&&now-lastAt<1000)return lastVal;
            lastKey=key;lastAt=now;
            return lastVal=Reflect.apply(origDexNew,this,arguments);
          }
          return Reflect.apply(origDexNew,this,arguments);
        };
      }
    }
    if(screens.trade&&typeof screens.trade.npcBadge==='function'){
      const d=Object.getOwnPropertyDescriptor(screens.trade,'npcBadge');
      if(!d||d.writable||d.configurable){
        const origTradeBadge=screens.trade.npcBadge;
        let lastKey='',lastAt=0,lastVal=0;
        screens.trade.npcBadge=function npcBadge(){
          const s=game.S,mons=s?.mons;
          if(Array.isArray(mons)&&mons.length>=150){
            const lastUid=mons.length?mons[mons.length-1]?.uid:'';
            const doneN=s.adv?.npcTrades?Object.keys(s.adv.npcTrades).length:0;
            const key=pcStateRev+':'+mons.length+':'+lastUid+':'+(s.adv?.chapter||0)+':'+doneN;
            const now=Date.now();
            if(key===lastKey&&now-lastAt<1500)return lastVal;
            lastKey=key;lastAt=now;
            return lastVal=Reflect.apply(origTradeBadge,this,arguments);
          }
          return Reflect.apply(origTradeBadge,this,arguments);
        };
      }
    }
    pcPerfBadgesHooked=true;
  }catch{}
}
function wrapIsMegaFn(orig){
  return function isMega(){
    if(multiMegaOn&&suppressMegaLimit>0)return false;
    return Reflect.apply(orig,this,arguments);
  };
}
function wrapMultiMegaMethod(orig,bumpRev=false){
  return function(){
    if(bumpRev)pcStateRev++;
    if(!multiMegaOn)return Reflect.apply(orig,this,arguments);
    suppressMegaLimit++;
    try{return Reflect.apply(orig,this,arguments);}
    finally{suppressMegaLimit--;if(bumpRev)pcStateRev++;}
  };
}
const PC_MUTATE_METHODS=new Set(['receive','putInMon','evolveMon','trimNow','load']);
function armMultiMegaSeal(){
  if(multiMegaFormsHooked&&multiMegaGameHooked&&pcPerfGetMonHooked&&pcPerfSaveHooked&&pcPerfSpritesHooked&&pcPerfEvoHooked&&pcPerfDupHooked)return;
  const savedDefineProp=Object.defineProperty;
  if(typeof savedDefineProp!=='function')return;
  let activeSeal=true,timer=0;
  const sealDefineProp=function defineProperty(target,prop,desc){
    let nextDesc=desc;
    if(activeSeal&&target&&typeof target==='object'&&desc&&typeof desc==='object'&&
       desc.configurable===false&&typeof desc.get==='function'){
      try{
        if(prop==='isMega'&&typeof target.isForm==='function'&&typeof target.baseOf==='function'){
          const orig=desc.get();
          if(typeof orig==='function'){
            const wrapped=wrapIsMegaFn(orig);
            nextDesc=Object.assign({},desc,{get:()=>wrapped});
            multiMegaFormsHooked=true;
            multiMegaWrapped.add(target);
          }
        }else if(prop==='keepSprites'&&typeof target.monSrc==='function'&&typeof target.toast==='function'){
          const orig=desc.get();
          if(typeof orig==='function'){
            const wrapped=wrapCappedKeepSprites(orig);
            nextDesc=Object.assign({},desc,{get:()=>wrapped});
            pcPerfSpritesHooked=true;
          }
        }else if(typeof target.keepOne==='function'&&typeof target.holdsOne==='function'){
          if(MULTI_MEGA_METHODS.has(prop)){
            const orig=desc.get();
            if(typeof orig==='function'){
              const wrapped=wrapMultiMegaMethod(orig,PC_MUTATE_METHODS.has(prop));
              nextDesc=Object.assign({},desc,{get:()=>wrapped});
              multiMegaGameHooked=true;
              multiMegaWrapped.add(target);
            }
          }else if(prop==='getMon'){
            const orig=desc.get();
            if(typeof orig==='function'){
              const wrapped=wrapFastGetMon(orig,target);
              nextDesc=Object.assign({},desc,{get:()=>wrapped});
              pcPerfGetMonHooked=true;
            }
          }else if(prop==='teamMons'){
            const orig=desc.get();
            if(typeof orig==='function'){
              const wrapped=wrapFastTeamMons(orig,target);
              nextDesc=Object.assign({},desc,{get:()=>wrapped});
              pcPerfTeamMonsHooked=true;
            }
          }else if(prop==='save'){
            const orig=desc.get();
            if(typeof orig==='function'){
              const wrapped=wrapOptimizedSave(orig,target);
              nextDesc=Object.assign({},desc,{get:()=>wrapped});
              pcPerfSaveHooked=true;
            }
          }else if(prop==='levelEvolution'||prop==='levelEvolutions'||prop==='flipEvolution'||prop==='itemEvolutions'||prop==='evoBlocked'){
            const orig=desc.get();
            if(typeof orig==='function'){
              const wrapped=prop==='levelEvolution'?wrapCachedLevelEvo(orig,target,false)
                :prop==='levelEvolutions'?wrapCachedLevelEvo(orig,target,true)
                :prop==='flipEvolution'?wrapCachedFlipEvo(orig,target)
                :prop==='itemEvolutions'?wrapCachedItemEvo(orig,target)
                :wrapCachedEvoBlocked(orig,target);
              nextDesc=Object.assign({},desc,{get:()=>wrapped});
              pcPerfEvoHooked=true;
            }
          }else if(prop==='isDup'||prop==='overRoom'){
            const orig=desc.get();
            if(typeof orig==='function'){
              const wrapped=wrapCachedDupCheck(orig,target);
              nextDesc=Object.assign({},desc,{get:()=>wrapped});
              pcPerfDupHooked=true;
            }
          }else if(prop==='releaseMon'||prop==='setKeep'||prop==='toPension'||prop==='fromPension'||prop==='swapPension'){
            const orig=desc.get();
            if(typeof orig==='function'){
              const wrapped=function(){pcStateRev++;try{return Reflect.apply(orig,this,arguments);}finally{pcStateRev++;}};
              nextDesc=Object.assign({},desc,{get:()=>wrapped});
            }
          }
        }
      }catch{}
    }
    return Reflect.apply(savedDefineProp,this,[target,prop,nextDesc]);
  };
  const disarm=()=>{
    if(!activeSeal)return;
    activeSeal=false;
    if(timer){try{clearTimeout(timer);}catch{} timer=0;}
    if(Object.defineProperty===sealDefineProp){
      try{Object.defineProperty=savedDefineProp;}catch{}
    }
    if(disarmMultiMegaSeal===disarm)disarmMultiMegaSeal=()=>{};
  };
  disarmMultiMegaSeal();
  disarmMultiMegaSeal=disarm;
  try{
    Object.defineProperty=sealDefineProp;
    timer=setTimeout(disarm,2500);
  }catch{disarm();}
}
function installMultiMegaHooks(t){
  if(!t||typeof t!=='object')return false;
  installPcBadgeHooks(t);
  const forms=t.FORMS,game=t.Game,ui=t.UI;
  // 非封锁环境（开发/本地/测试）兜底挂载大仓库性能钩子
  if(game){
    try{
      const canWrap=k=>{if(typeof game[k]!=='function')return false;const d=Object.getOwnPropertyDescriptor(game,k);return !d||d.writable||d.configurable;};
      if(!pcPerfGetMonHooked&&canWrap('getMon')){game.getMon=wrapFastGetMon(game.getMon,game);pcPerfGetMonHooked=true;}
      if(!pcPerfTeamMonsHooked&&canWrap('teamMons')){game.teamMons=wrapFastTeamMons(game.teamMons,game);pcPerfTeamMonsHooked=true;}
      if(!pcPerfSaveHooked&&canWrap('save')){game.save=wrapOptimizedSave(game.save,game);pcPerfSaveHooked=true;}
      if(!pcPerfEvoHooked){
        if(canWrap('levelEvolution')){game.levelEvolution=wrapCachedLevelEvo(game.levelEvolution,game,false);pcPerfEvoHooked=true;}
        if(canWrap('levelEvolutions')){game.levelEvolutions=wrapCachedLevelEvo(game.levelEvolutions,game,true);pcPerfEvoHooked=true;}
        if(canWrap('flipEvolution')){game.flipEvolution=wrapCachedFlipEvo(game.flipEvolution,game);pcPerfEvoHooked=true;}
        if(canWrap('itemEvolutions')){game.itemEvolutions=wrapCachedItemEvo(game.itemEvolutions,game);pcPerfEvoHooked=true;}
        if(canWrap('evoBlocked')){game.evoBlocked=wrapCachedEvoBlocked(game.evoBlocked,game);pcPerfEvoHooked=true;}
      }
      if(!pcPerfDupHooked){
        if(canWrap('isDup')){game.isDup=wrapCachedDupCheck(game.isDup,game);pcPerfDupHooked=true;}
        if(canWrap('overRoom')){game.overRoom=wrapCachedDupCheck(game.overRoom,game);pcPerfDupHooked=true;}
      }
    }catch{}
  }
  if(ui&&!pcPerfSpritesHooked&&typeof ui.keepSprites==='function'){
    try{
      const d=Object.getOwnPropertyDescriptor(ui,'keepSprites');
      if(!d||d.writable||d.configurable){ui.keepSprites=wrapCappedKeepSprites(ui.keepSprites);pcPerfSpritesHooked=true;}
    }catch{}
  }
  if(!forms||typeof forms.isMega!=='function'||!game)return false;
  if(multiMegaWrapped.has(t)||(multiMegaFormsHooked&&multiMegaGameHooked)){
    multiMegaWrapped.add(t);
    return true;
  }
  try{
    if(!multiMegaFormsHooked&&!multiMegaWrapped.has(forms)){
      const origIsMega=forms.isMega;
      const isMegaDesc=Object.getOwnPropertyDescriptor(forms,'isMega');
      if(isMegaDesc&&!isMegaDesc.writable&&!isMegaDesc.configurable)return false;
      forms.isMega=wrapIsMegaFn(origIsMega);
      multiMegaFormsHooked=true;
      multiMegaWrapped.add(forms);
    }
    if(!multiMegaGameHooked&&!multiMegaWrapped.has(game)){
      for(const k of MULTI_MEGA_METHODS){
        if(typeof game[k]!=='function')continue;
        const d=Object.getOwnPropertyDescriptor(game,k);
        if(d&&!d.writable&&!d.configurable)continue;
        game[k]=wrapMultiMegaMethod(game[k]);
        multiMegaGameHooked=true;
      }
      if(multiMegaGameHooked)multiMegaWrapped.add(game);
    }
    if(multiMegaFormsHooked&&multiMegaGameHooked){
      multiMegaWrapped.add(t);
      return true;
    }
    return false;
  }catch{return false;}
}
function applyMultiMega(on,persist=true){
  multiMegaOn=!!on;
  if(persist){
    try{
      if(multiMegaOn)session?.setItem(MULTI_MEGA_KEY,'1');
      else session?.removeItem(MULTI_MEGA_KEY);
    }catch{}
  }
  if(gameTable)installMultiMegaHooks(gameTable);
  return true;
}

const catchInputs=new WeakMap();
function prepareCatchInputs(c){
  try{
    prepareRoamChance(c);
    prepareRaidChance(c);
    prepareWbChance(c);
    if(!c||typeof c!=='object'||!own(c,'CAPTURE_MAX')||!own(c,'CAPTURE_BONUS')||
      !own(c,'ACTION_MS')||!own(c,'SPEEDS')||catchInputs.has(c))return;
    const fields=['CAPTURE_MAX','CAPTURE_BONUS'],ds=fields.map(k=>Object.getOwnPropertyDescriptor(c,k));
    if(!ds.every(d=>d?.writable&&d.configurable&&Number.isFinite(d.value)&&d.value>0))return;
    const leg=Object.getOwnPropertyDescriptor(c,'LEGENDARY_CAPTURE_RATE');
    if(leg?.writable&&leg.configurable&&Number.isFinite(leg.value)&&leg.value>0){
      fields.push('LEGENDARY_CAPTURE_RATE');ds.push(leg);
    }
    const state={request:null,shinyRequest:null,hasShiny:false};
    for(const [i,k] of fields.entries()){
      const d=ds[i];
      Object.defineProperty(c,k,{enumerable:d.enumerable,configurable:true,get(){
        try{return state.request?.(k)??d.value;}catch{return d.value;}
      }});
    }
    // 在 CONFIG 冻结前同步预挂 SHINY_RATE，使原生 Game.shinyRate() 与野外遭遇直接以 100% 概率生成真闪光（含 wk 与 seenShiny）。
    const sh=Object.getOwnPropertyDescriptor(c,'SHINY_RATE');
    if(sh?.writable&&sh.configurable&&Number.isFinite(sh.value)&&sh.value>0){
      Object.defineProperty(c,'SHINY_RATE',{enumerable:sh.enumerable,configurable:true,get(){
        try{return state.shinyRequest?.()??sh.value;}catch{return sh.value;}
      }});
      state.hasShiny=true;
    }
    catchInputs.set(c,state);
  }catch{}
}
function captureOn(a) {
  const on=a?.capture?.on;
  return on===true||on===1;
}
function bindThrow(rec,game,cfg,valid) {
  const {a,b,w,stats}=rec;
  const special=rec.legend||rec.roaming;
  if(b.horde||b.enemies?.length!==1||!Number.isSafeInteger(rec.thrown)||
      !Number.isSafeInteger(rec.caught))return null;
  const positive=n=>Number.isFinite(n)&&n>0;
  const near=(x,y)=>positive(x)&&positive(y)&&Math.abs(x-y)<=8*Number.EPSILON*Math.max(x,y);
  const down=()=>Number.isFinite(w.hp)&&w.hp<=0;
  let closed=false,busy=false,observed=false,finished=false,pending=null,late=false;
  const remove=[];
  const old=Object.getOwnPropertyDescriptor(b,'rate');
  let raw=old?.value,changed=false;
  function rate(){
    return Object.getOwnPropertyDescriptor(b,'rate')?.get===read?raw:b.rate;
  }
  if(rec.roaming){
    const table=cfg.ROAMING,slot=watchRoamChance(table,false);
    if(slot){
      const readChance=()=>{
        if(closed||!down()||a.battle!==b||b.wk!==rec.seq||cfg.ROAMING!==table||
           w.id!==rec.id||w.uid!==rec.uid||stats.caught!==rec.caught||
           ![rec.thrown,rec.thrown+1].includes(stats.throws)||!valid(rec)||
           typeof game.hasRoom==='function'&&!game.hasRoom()||noRoamChance(cfg,rate()))return false;
        rec.roamRead=true;return true;
      };
      slot.read=readChance;
      remove.push(()=>{if(slot.read===readChance){slot.read=null;slot.restore();}});
    }
  }
  function inside(){
    if(closed||a.battle!==b||b.wk!==rec.seq||(!special&&!captureOn(a))||
       stats.throws!==rec.thrown+1||stats.caught!==rec.caught||
       b.enemies?.length!==1||b.enemies[0]!==w||w.id!==rec.id||w.uid!==rec.uid||
       (!special&&w.wk!=null&&w.wk!==rec.seq)||w.nocatch||w.spirit||(w.roam&&!rec.roaming)||w.veiled||w.raid||!valid(rec))return false;
    const r=rate();
    if(rec.roaming&&noRoamChance(cfg,r))return false;
    return r==null||positive(r);
  }
  // 只有能确认两项输入时才修改显示给游戏的概率。内部倍率或图鉴缺失不会阻止核对摇球。
  function formula(){
    if(typeof game.buffMult!=='function'||!positive(cfg?.CAPTURE_MAX))return null;
    const data=game.DEX?.[rec.id],r=rate();
    if(!data&&r==null&&!special)return null;
    const mult=game.buffMult('capture');
    // 部分版本没有暴露传说基础值。只在本次投球读过 rate 后核对实际传入的整数捕获值。
    if(special&&r==null&&positive(mult)&&cfg.LEGENDARY_CAPTURE_RATE==null)
      return {cap:cfg.CAPTURE_MAX*mult,mult,partial:true};
    const base=r??(special||data?.legendary||data?.mythical?cfg.LEGENDARY_CAPTURE_RATE:data.captureRate*cfg.CAPTURE_BONUS);
    if(!positive(base)||!positive(mult))return null;
    const cap=cfg.CAPTURE_MAX*mult, roll=base/255*mult;
    if(!positive(cap)||!positive(roll))return null;
    return {cap,roll,mult,chance:cap<roll?cap:roll};
  }
  if(!special)rec.allowRoll=()=>{
    if(!down()||!inside()||typeof game.hasRoom==='function'&&!game.hasRoom())return false;
    const pair=formula();
    if(!positive(pair?.chance))return false;
    rec.rollSeen=true;
    return true;
  };
  const channel=catchInputs.get(cfg);
  let checking=false,origin=null;
  function input(k){
    if(checking||busy||closed||!down()||!channel||(!rec.registered&&
       stats.throws!==rec.thrown+1))return;
    checking=true;
    try{
      if(!inside()||typeof game.hasRoom==='function'&&!game.hasRoom())return;
      if(!origin)origin=formula();
      if(origin&&origin.chance!=null&&!(origin.chance<1))return;
      const mult=game.buffMult('capture');
      if(!Number.isFinite(mult)||mult<1)return;
      if(k==='LEGENDARY_CAPTURE_RATE'&&raw!=null)return;
      if(k==='CAPTURE_BONUS'&&rec.roaming)return;
      if(k==='rate'&&!positive(raw))return;
      if(k==='CAPTURE_BONUS'&&raw!=null)return;
      rec.inputSeen=true;
      return k==='CAPTURE_MAX'?1/mult:255;
    }catch{return;}finally{checking=false;}
  }
  if(channel){
    channel.request=input;
    remove.push(()=>{if(channel.request===input)channel.request=null;});
  }
  function arm(){
    if(closed||busy||finished||pending)return;
    busy=true;
    try {
      if(!inside())return;
      if(typeof game.hasRoom==='function'&&!game.hasRoom()){rec.rateNote='没有收纳空位';return;}
      let pair=null;
      try{pair=formula();}catch{}
      const min=Math.min,pow=Math.pow;
      let active=true;
      function restoreMin(){
        try{if(Math.min===limit)Math.min=min;}catch{}
      }
      function release(){
        if(!active)return;
        active=false;finished=true;
        restoreMin();
        try{if(Math.pow===shake)Math.pow=pow;}catch{}
        if(pending===release)pending=null;
      }
      function allowed(){
        try{return active&&!closed&&inside();}catch{return false;}
      }
      function limit(x,y){
        let match=false,original,result=1;
        if(active&&!rec.applied&&arguments.length===2&&pair){
          if(pair.partial){
            if(observed&&down()&&near(x,pair.cap)&&positive(y)&&y<1&&pair.cap<1){
              const rate=y*255/pair.mult;
              match=rate<=255&&near(rate,Math.round(rate));
              original=x<y?x:y;
            }
          }else{
            match=(near(x,pair.cap)&&near(y,pair.roll))||(near(x,pair.roll)&&near(y,pair.cap));
            // 有的规则先取基础值与上限的较小值，再乘树果倍率。
            if(!match&&!special&&down()&&pair.mult>1&&pair.chance<1&&
               ((near(x,pair.cap/pair.mult)&&near(y,pair.roll/pair.mult))||
                (near(y,pair.cap/pair.mult)&&near(x,pair.roll/pair.mult)))){
              match=true;result=1/pair.mult;
            }
            original=pair.chance;
          }
        }
        if(match){
          const ok=Math.min===limit&&allowed();
          restoreMin();
          if(ok){rec.applied='rate';rec.original=original;rec.rateNote='';return result;}
          release();
        }
        return Reflect.apply(min,this,arguments);
      }
      // 有的目标会提前求出概率、把倍率乘在取小值之后，或直接使用另一形态的概率。
      // 对已倒下的当前目标，在游戏本次投球以内，核对四次摇球使用的四次方根。
      function shake(p,n){
        if(active&&arguments.length===2&&n===0.25&&positive(p)&&p<=1&&
           (down()||(observed&&pair&&near(p,pair.chance)))){
          const ok=Math.pow===shake&&allowed();
          release();
          if(ok&&p<1){
            rec.applied='shake';rec.original=p;rec.rateNote='';
            return 1;
          }
          if(ok&&p===1&&!rec.applied)rec.alreadyCertain=true;
        }
        return Reflect.apply(pow,this,arguments);
      }
      pending=release;
      try{
        if(pair&&(pair.partial||pair.chance<1)&&typeof min==='function'&&Object.getOwnPropertyDescriptor(Math,'min')?.writable)Math.min=limit;
        if((!late||special)&&typeof pow==='function'&&Object.getOwnPropertyDescriptor(Math,'pow')?.writable)Math.pow=shake;
        if(Math.min!==limit&&Math.pow!==shake){
          release();if(!channel)rec.rateNote='本页投球计算只读';return;
        }
        rec.rateNote=pair?'本次投球计算方式不匹配':'未读到基础概率或摇球判定';
        Promise.resolve().then(release);
      }catch{release();rec.rateNote='本页无法接入投球判定';}
    }catch{rec.rateNote='本次捕获参数不可读';}
    finally{busy=false;}
  }
  function read(){
    if(!closed&&!busy&&stats.throws===rec.thrown+1){
      if(finished&&!late&&!rec.applied&&!rec.alreadyCertain&&rec.registered&&down()&&(!rec.legend||!observed)){
        late=true;finished=false;
      }
      if(!finished){observed=true;arm();}
    }
    return channel?(input('rate')??raw):raw;
  }
  function write(n){
    pending?.();raw=n;origin=null;
    if(!old&&!changed)try{Object.defineProperty(b,'rate',{enumerable:true});}catch{}
    changed=true;
  }
  // 兼容投球计数不可配置的版本。战斗未自带 rate 时不在序列化中新增字段。
  if((old?old.configurable&&old.writable:!('rate' in b)&&Object.isExtensible(b))){
    try{
      Object.defineProperty(b,'rate',{get:read,set:write,configurable:true,enumerable:old?.enumerable??false});
      remove.push(()=>{
        const d=Object.getOwnPropertyDescriptor(b,'rate');
        if(d?.get!==read||d.set!==write)return;
        if(!old&&!changed)delete b.rate;
        else Object.defineProperty(b,'rate',{...(old||{writable:true,enumerable:true,configurable:true}),value:raw});
      });
    }catch{}
  }
  // 观察游戏写入的投球数，一旦变化立即还原为原数据属性。脚本不增减计数。
  // 即使概率在读取战斗参数之前已被缓存，也能从这次投球开始判断。
  const d=Object.getOwnPropertyDescriptor(stats,'throws');
  if(d?.configurable&&d.writable&&d.value===rec.thrown){
    let value=d.value;
    function get(){return value;}
    function unwatch(){
      const now=Object.getOwnPropertyDescriptor(stats,'throws');
      if(now?.get===get&&now.set===set)Object.defineProperty(stats,'throws',{...d,value});
    }
    function set(n){
      value=n;
      if(closed||n===rec.thrown)return;
      try{
        unwatch();
        rec.registered=n===rec.thrown+1;
        if(rec.registered&&down()){
          if(!special&&captureOn(a))rec.cap=true;
          arm();
        }
      }catch{rec.rateNote='未能跟踪这次投球';}
    }
    try{
      Object.defineProperty(stats,'throws',{get,set,configurable:true,enumerable:d.enumerable});
      remove.push(unwatch);
    }catch{}
  }
  if(!remove.length)rec.rateNote='本场投球和战斗参数均不可监听';
  return function close(){
    if(closed)return;
    closed=true;pending?.();
    for(const undo of remove.reverse())try{undo();}catch{}
  };
}

// 仅观察当前本机冒险的敌方 HP。第一次实际扣血时结算为零，出手、切换和战果仍由游戏决定。
function firstHit(game,doc,adventure,request,result){
  const types=new Set(['wild','static','roam','roamer','trainer','npc','gym','rival','leader','boss','elite','champion']);
  const watched=new Map();
  let battle=null,scope=null,seen=null,chapter=null,zone=null,owner=null;
  const report=result.ko={kind:'pending',hits:0,last:'',text:'等待敌方出场'};
  function local(a,b){
    return !!a&&!!b&&types.has(b.kind)&&Array.isArray(b.enemies)&&b.enemies.length>0&&
      !a.event&&!a.tower&&!a.league&&!a.pvp&&!a.raid&&!a.wb&&!a.zone?.wb&&
      !b.pvp&&!b.multiplayer&&!b.online&&!b.raid&&!b.megaRaid&&!b.wb&&!b.worldBoss&&
      !b.event&&!b.tower&&!b.league&&!b.coop&&!b.linkBattle;
  }
  function enemy(s,b,m){
    if(!m||!idOK(m.id)||m.raid||m.player||m.ally||m.isPlayer||m.side==='player'||
       !Array.isArray(s.mons)||(s.mons.length<=64&&s.mons.includes(m)))return false;
    if(b.allies?.includes?.(m)||b.team?.includes?.(m)||b.party?.includes?.(m))return false;
    if(m.uid!=null&&[s.team,s.road].some(team=>Array.isArray(team)&&team.some(k=>k!=null&&String(k)===String(m.uid))))return false;
    return true;
  }
  function release(){
    for(const row of watched.values())row?.detach();
    watched.clear();battle=scope=seen=null;report.kind='pending';report.text='等待敌方出场';
  }
  function observe(s,a,b,m){
    const d=Object.getOwnPropertyDescriptor(m,'hp');
    if(!d?.configurable||!d.writable||!Number.isFinite(d.value)||d.value<=0||!enemy(s,b,m))return null;
    let hp=d.value,armed=true;
    const {id,uid}=m,wk=b.wk;
    const row={active:()=>armed&&Object.getOwnPropertyDescriptor(m,'hp')?.get===get,detach(){
      armed=false;
      try{
        const now=Object.getOwnPropertyDescriptor(m,'hp');
        if(now?.get===get&&now.set===set)Object.defineProperty(m,'hp',{...d,value:hp});
      }catch{}
    }};
    function get(){return hp;}
    function set(value){
      const old=hp;hp=value;
      if(!armed||!Number.isFinite(value)||!Number.isFinite(old)||old<=0||value>=old)return;
      try{
        if(value<=0)return;
        if(doc.hidden||watched.get(m)!==row||game.S!==s||s.adv!==a||adventure()!==a||
           a.chapter!==chapter||zoneKey(a.zone)!==zone||a.battle!==b||battle!==b||
           !local(a,b)||b.wk!==wk||m.uid!==uid||m.id!==id||!b.enemies.includes(m)||
           !matchesOwner(s,owner)||!matchesOwner(s,request.a.owner,true)||!enemy(s,b,m))return;
        hp=0;
        report.hits++;report.last='#'+id;report.text='已击倒 '+report.last;report.kind='ready';
      }catch{}finally{
        // 只改本次扣血。自然击倒、恢复、换场及后续收纳时都保持普通数值属性。
        row.detach();
      }
    }
    try{
      Object.defineProperty(m,'hp',{configurable:true,enumerable:d.enumerable,get,set});
      return row;
    }catch{return null;}
  }
  function sync(a,b){
    if(!local(a,b)){
      if(battle)release();
      if(b)report.text='当前战斗不在支持范围';
      return;
    }
    const s=game.S;
    if(battle!==b||scope!==a||s!==seen||chapter!==a.chapter||zone!==zoneKey(a.zone)){
      release();battle=b;scope=a;seen=s;chapter=a.chapter;zone=zoneKey(a.zone);owner=ownerMarks({save:s});
    }
    for(const [m,row] of watched){
      if(!b.enemies.includes(m)){row?.detach();watched.delete(m);}
    }
    let ready=false,alive=false;
    for(const m of b.enemies){
      if(!m||typeof m!=='object'||!(m.hp>0))continue;
      alive=true;
      if(!watched.has(m))watched.set(m,observe(s,a,b,m));
      if(watched.get(m)?.active())ready=true;
    }
    if(alive){
      report.kind=ready?'ready':'pending';
      report.text=ready?'已接入，等待敌方扣血':'未识别可写的敌方血量';
    }
  }
  return {sync,release};
}

// 1.7 跟踪有战斗编号的普通野生遭遇。统计数值由游戏写入。
// 兼容概率参数全部只读的版本。在本次战斗内调整目标，并以结算、成员表分别核对结果。
function fieldEncounters(game,request,doc,adventure,res,cfg,zones) {
  let first=true,disposed=false, current=null, lastState=null, lastAdv=null, detach=null;
  let floor=null, epoch=0, ignore=null, running=false, excluded=null, sleeping=null;
  const attempted=new Set();
  const strike=request.ko?firstHit(game,doc,adventure,request,res):null;
  const wantRoamCatch=!!(request.roamCatch||request.catchAll||request.legend);
  const wantRoamShiny=!!request.roamShiny;
  const wantRoam=wantRoamCatch||wantRoamShiny;
  let recentRoam=null;
  function roamNote(text){
    if(text!==res.roamNote)res.roamNote=text;
  }
  const player=s=>ownerMarks({save:s});
  const samePlayer=(s,marks)=>matchesOwner(s,marks);
  const okInt=x=>Number.isSafeInteger(x)&&x>=0;
  const deferred=fn=>Promise.resolve().then(fn).catch(()=>{res.detail='本次无法核对收纳结果，未重试。';});
  Object.assign(res,{auto:0,native:0,stored:0,failed:0,pending:0,unknown:0,forced:0,detail:'',
    liveShiny:null,watching:false,inputs:0,adjusted:0,rateWon:0,shakes:0,shakeWon:0,wonAtBall:0,escaped:0,ballNote:'',lastMiss:''});
  function ordinary(b){
    return ((b?.kind==='wild'&&okInt(b.wk))||(b?.kind==='static'&&!b.zone&&!b.chapterBoss))&&
      !b.zone&&!b.raid&&!b.event&&!b.roamer&&!b.roam&&
      !b.tower&&!b.league&&!b.megaRaid&&!b.chroma&&!b.elite&&!b.chapterBoss&&!b.boss&&
      !b.pay&&!b.trainer&&!b.reward&&!b.nocatch&&b.rate!==0;
  }
  function target(b) {
    if(!ordinary(b)||!Array.isArray(b.enemies))return null;
    // 群体战只有携带本场编号的个体可明确归属。无从区分时跳过。
    const one=b.enemies.length===1;
    const valid=b.enemies.filter(m=>m&&m.wk===b.wk);
    const w=one?b.enemies[0]:valid.length===1?valid[0]:null;
    if(!w||!idOK(w.id)||w.nocatch||w.spirit||w.roam||w.veiled||w.raid||(w.wk!=null&&w.wk!==b.wk))return null;
    if(b.rate==null&&game.DEX?.[w.id]?.captureRate===0&&!game.DEX[w.id].legendary&&!game.DEX[w.id].mythical)return null;
    return w;
  }
  function live(adv,s) {
    return !disposed&&!doc.hidden&&adventure()===adv&&s===game.S&&lastAdv===adv&&lastState===s;
  }
  function validThrow(r) {
    const b=r.b;
    if(r.roaming)return current===r&&r.token===epoch&&live(r.a,r.s)&&r.s.stats===r.stats&&
      samePlayer(r.s,r.owner)&&r.a.chapter===r.chapter&&r.shiny===!!r.w.shiny&&
      roamingTarget(game,cfg,r.a,b)===r.w;
    if(r.legend)return current===r&&r.token===epoch&&live(r.a,r.s)&&r.s.stats===r.stats&&
      samePlayer(r.s,r.owner)&&r.a.chapter===r.chapter&&zoneKey(r.a.zone)===r.zoneKey&&
      r.shiny===!!r.w.shiny&&legendTarget(r.a,b,game,zones)===r.w;
    return !r.a.zone&&current===r&&r.token===epoch&&live(r.a,r.s)&&r.s.stats===r.stats&&samePlayer(r.s,r.owner)&&
      r.a.chapter===r.chapter&&r.shiny===!!r.w.shiny&&(b.kind==='wild'||b.kind==='static')&&
      !b.horde&&!b.zone&&!b.raid&&!b.event&&!b.roam&&!b.roamer&&!b.tower&&!b.league&&
      !b.megaRaid&&!b.chroma&&!b.elite&&!b.chapterBoss&&!b.boss&&!b.pay&&!b.trainer&&!b.reward&&!b.nocatch;
  }
  function bindHordeThrow(a,b,s){
    const ch=catchInputs.get(cfg);
    if(!ch)return null;
    let closed=false,checking=false;
    const req=k=>{
      if(closed||checking||a.battle!==b||s!==game.S||!captureOn(a)||!live(a,s))return;
      if(typeof game.hasRoom==='function'&&!game.hasRoom())return;
      if(!Array.isArray(b.enemies)||!b.enemies.some(m=>m&&Number.isFinite(m.hp)&&m.hp<=0))return;
      checking=true;
      try{
        const mult=game.buffMult?.('capture');
        if(!Number.isFinite(mult)||mult<1)return;
        if(k==='CAPTURE_MAX')return 1/mult;
        if(k==='CAPTURE_BONUS'||k==='LEGENDARY_CAPTURE_RATE')return 255;
      }catch{return;}finally{checking=false;}
    };
    ch.request=req;
    return ()=>{closed=true;if(ch.request===req)ch.request=null;};
  }
  function sampleShiny(rec) {
    if(rec.legend||rec.roaming)return;
    const lit=rec.b.enemies?.some(m=>!!m?.shiny)??rec.lit;
    if(lit!==rec.lit) {res.bright+=lit?1:-1;rec.lit=lit;}
  }
  function begin(a,b,mode,continuing=false) {
    if(!b||b===excluded||!live(a,lastState))return;
    if(roamMarked(b)){
      if(!wantRoam||b===ignore)return;
      const s=game.S,w=roamingTarget(game,cfg,a,b),stats=s.stats;
      if(!w||(wantRoamCatch&&!wantRoamShiny&&noRoamChance(cfg,b.rate))){
        roamNote('未确认可捕捉的徘徊目标 · 已跳过');return;
      }
      if(wantRoamShiny&&!w.shiny&&(w.hp==null||w.hp>0)){
        try{
          if(w.shiny==null||w.shiny===0||w.shiny===false)w.shiny=w.shiny===0?1:true;
          if(w.shiny&&s.seenShiny)s.seenShiny[w.id]=true;
        }catch{}
      }
      if(!stats||w.hp!=null&&w.hp<=0){
        roamNote('徘徊 #'+w.id+(w.shiny?' · 闪光已确认':'')+' · 尚未接入投球，等待下一场');return;
      }
      const r={s,a,b,w,stats,roaming:true,roamCatch:wantRoamCatch,owner:player(s),chapter:a.chapter,token:epoch,seq:b.wk,
        uid:w.uid,id:w.id,level:w.level,shiny:!!w.shiny,cap:true,thrown:stats.throws,caught:stats.caught,
        wins:stats.wins,before:snapshotBeforeMons(s.mons)};
      current=r;
      const shinyTag=w.shiny?' · 闪光已确认':wantRoamShiny?' · 闪光未生效':'';
      if(wantRoamCatch&&!noRoamChance(cfg,b.rate)){
        r.closeThrow=bindThrow(r,game,cfg,validThrow);
        roamNote('徘徊 #'+w.id+shinyTag+' · '+(!r.closeThrow?'无法读取投球计数':
          typeof game.hasRoom==='function'&&!game.hasRoom()?'仓库已满':'已识别，等待投球'));
      }else{
        roamNote('徘徊 #'+w.id+shinyTag+(wantRoamCatch?' · 不可捕捉':' · 默认捕捉率'));
      }
      return;
    }
    if(a.zone){
      if(!request.legend&&!request.legendShiny)return;
      const isWb=isWorldBossBattle(a,b,zones);
      const w=legendTarget(a,b,game,zones,true),s=game.S;
      if(!w&&b.zone)res.legendNote='未识别可捕捉首领 · '+String(b.kind||'未知')+' · 目标 #'+(b.enemies?.[0]?.id??'?')+' · '+(b.enemies?.length??0)+' 只';
      if(!w||isOwnedMonRef(s,w)||w.hp!=null&&w.hp<=0)return;
      const stats=s.stats||{};
      if(request.legendShiny&&!w.shiny){
        try{
          if(w.shiny==null||w.shiny===0||w.shiny===false)w.shiny=w.shiny===0?1:true;
          if(w.shiny&&s.seenShiny)s.seenShiny[w.id]=true;
        }catch{}
      }
      if(isWb){
        const shTag=w.shiny?' · 闪光已确认':request.legendShiny?' · 闪光未生效':'';
        const capTag=request.legend?(wbRates.has(cfg?.WORLDBOSS)||cfg?.WORLDBOSS?.CATCH===1?' · 必捕 100% 已生效':' · 需刷新生效必捕'):'';
        res.legendNote='世界首领 #'+w.id+shTag+capTag;
        return;
      }
      const r={s,a,b,w,stats,legend:true,zoneKey:zoneKey(a.zone),zoneSnapshot:{...a.zone,id:a.zone.id??a.zone},tries:s.legTries?.[w.id]??0,owner:player(s),chapter:a.chapter,
        uid:w.uid,id:w.id,level:w.level,wins:stats.wins,seq:b.wk,token:epoch,cap:true,
        home:zones?.get?.(a.zone.id??a.zone)?.region??a.zone.region??null,
        before:snapshotBeforeMons(s.mons),thrown:stats.throws,caught:stats.caught,shiny:!!w.shiny};
      current=r;
      res.legendNote='首领 #'+w.id+(w.shiny?' · 闪光已确认':request.legendShiny?' · 闪光未生效':' · 普通颜色');
      if(request.legend){
        r.closeThrow=bindThrow(r,game,cfg,validThrow);
        res.legendNote+=typeof game.hasRoom==='function'&&!game.hasRoom()?' · 仓库已满':!r.closeThrow?' · 无法读取投球计数':' · 等待投球';
      }
      return;
    }
    if(!request.shiny&&!request.catchAll||!ordinary(b)||b===ignore)return;
    if(!continuing&&okInt(floor)&&okInt(b.wk)&&b.wk<floor)return;
    const s=game.S, stats=s.stats||{};
    // 群体野外战：为所有目标补充闪光并在击倒投球时直接拉满捕获率。
    if(b.horde&&Array.isArray(b.enemies)&&b.enemies.length){
      const rec={s,a,b,w:b.enemies[0],horde:true,owner:player(s),seq:b.wk,uid:b.enemies[0]?.uid,id:b.enemies[0]?.id,
        level:b.enemies[0]?.level,chapter:a.chapter,token:epoch,lit:false,thrown:stats.throws,caught:stats.caught,
        wins:stats.wins,stats,cap:captureOn(a)};
      current=rec;
      res.seen++;
      if(request.shiny){
        for(const m of b.enemies){
          if(!m||m.shiny||!(m.hp==null||m.hp>0))continue;
          try{
            const desc=Object.getOwnPropertyDescriptor(m,'shiny');
            if(desc?desc.writable:Object.isExtensible(m))m.shiny=m.shiny===0?1:true;
            if(m.shiny&&s.seenShiny)s.seenShiny[m.id]=true;
          }catch{}
        }
      }
      sampleShiny(rec);
      if(request.catchAll)rec.closeThrow=bindHordeThrow(a,b,s);
      return;
    }
    const w=target(b);
    if(!w)return;
    // 绝不将已收录的成员当成战斗中刚生成的对象处理（大仓库仅 O(1) 校验队伍与少量仓库，避免每场遇敌遍历全表）。
    if(Array.isArray(s.mons)&&((s.mons.length<=64&&s.mons.includes(w))||
       (w.uid!=null&&[s.team,s.road].some(t=>Array.isArray(t)&&t.some(k=>k!=null&&String(k)===String(w.uid))))))return;
    const rec={s,a,b,w,owner:player(s),seq:b.wk,uid:w.uid,id:w.id,level:w.level,chapter:a.chapter,token:epoch,
      lit:false,thrown:stats.throws,caught:stats.caught,wins:stats.wins,stats,cap:captureOn(a),
      monCount:Array.isArray(s.mons)?s.mons.length:-1};
    current=rec;
    res.seen++;
    if(!continuing&&request.shiny&&!b.enemies.some(m=>m?.shiny)) {
      if(w.hp==null||w.hp>0) {
        const old=w.shiny;
        try {
          if(old===false||old===0||old==null) {
            const desc=Object.getOwnPropertyDescriptor(w,'shiny');
            if(desc?desc.writable:Object.isExtensible(w))w.shiny=old===0?1:true;
          }
          if(w.shiny&&s.seenShiny)s.seenShiny[w.id]=true;
        }catch{}
        if(w.shiny)res.forced++;
      }
    }
    sampleShiny(rec);
    if(request.shiny&&mode.shiny) {
      res.liveShiny=!rec.lit&&w.hp!=null&&w.hp<=0?{kind:'pending',text:'闪光 · 目标已倒下，等待下一场'}:rec.lit?{kind:'ready',text:'闪光 · 已核对野生目标'}:
        {kind:'error',text:'闪光 · 目标状态不可写，已保留游戏结果'};
    }
    rec.shiny=!!w.shiny;
    if(request.catchAll)rec.closeThrow=bindThrow(rec,game,cfg,validThrow);
  }
  function rejected(reason) {
    res.failed++;res.detail=reason;
  }
  function collect(rec) {
    const {s,a,b,w,uid,id,seq,level,shiny,token}=rec;
    if(disposed||token!==epoch)return;
    res.pending=Math.max(0,res.pending-1);
    if(!live(a,s)||!samePlayer(s,rec.owner)||a.chapter!==rec.chapter||s.stats!==rec.stats||!captureOn(a)||!rec.cap)
      return rejected('场景、账号或捕捉设置变化，已取消补收。');
    const team=s.mons;
    if(!Array.isArray(team)||!idOK(uid)||!idOK(id)||!Number.isInteger(level)||level<1||level>999)
      return rejected('无法核对目标编号、等级或成员表。');
    if(b.wk!==seq||!ordinary(b)||b.horde||b.enemies?.length!==1||w.spirit||w.nocatch||
        w.id!==id||w.uid!==uid||!!w.shiny!==shiny||w.level!==level)
      return rejected('目标在结算时已变化或属于群体战，未补收。');
    const stats=s.stats;
    if(stats.throws!==rec.thrown+1||stats.caught!==rec.caught||
       !(okInt(rec.wins)?stats.wins===rec.wins+1:(Number.isFinite(w.hp)&&w.hp<=0)))
      return rejected('未确认这次投球失败并获胜，已保留原结果。');
    const same=m=>m && String(m.id)===String(id)&&!!m.shiny===shiny;
    const known=m=>m&&(String(m.uid)===String(uid)||m.wk===seq);
    if(team.some(known)||(rec.monCount>=0&&team.length>rec.monCount&&team.slice(rec.monCount).some(same)))return rejected('该战斗编号或目标已在仓库中，不重复收纳。');
    if(typeof game.receive!=='function'||typeof game.hasRoom!=='function')
      return rejected('当前版本未提供收纳或空位检查，无法补收。');
    const mon={uid,id,level,xp:0,shiny,wk:seq};
    if(!game.hasRoom())return rejected('仓库空间不足，未补收。');
    if((typeof game.isDup==='function'?game.isDup(mon,null):team.some(same))||
       (typeof game.overRoom==='function'&&game.overRoom(mon,null)))
      return rejected('重复目标或收纳已达上限，未补收。');
    if(attempted.has(seq))return rejected('该场遭遇已处理过，未重试。');
    attempted.add(seq);
    if(attempted.size>512)attempted.delete(attempted.values().next().value);
    const snap=snapshotBeforeMons(team);
    // 一次投球已由游戏判失败。只调用本机游戏的收纳操作，不改统计或自行拼接成员表。
    let receiver,threw=false;
    try{receiver=game.receive(mon,{home:null,room:true,rise:true});}catch{threw=true;}
    let verified=false;
    if(Array.isArray(s.mons)&&snap){
      for(let i=snap.set?0:Math.max(0,snap.len-2);i<s.mons.length;i++){
        const m=s.mons[i];
        if(same(m)&&isNewMonSince(snap,m,i)&&(known(m)||m===receiver?.mon||String(m.uid)===String(receiver?.mon?.uid))){
          verified=true;break;
        }
      }
    }
    if(!verified)return rejected(threw?'本机收纳调用失败，未重试。':'收纳后没有找到新增成员，未计入成功。');
    res.stored++;res.detail='已在仓库核对补收的 '+(shiny?'闪光 ':'')+'#'+id+'。';
  }
  function finish(rec,mode) {
    if(!rec||!live(rec.a,rec.s)||rec.s.stats!==rec.stats||rec.a.chapter!==rec.chapter)return;
    const st=rec.stats;
    if(rec.roaming){
      if(!samePlayer(rec.s,rec.owner))return;
      recentRoam=rec;
      res.lastRoam=roamReport(rec,game);
      roamNote(res.lastRoam);
      // 部分版本先清空战斗，再由同一轮结算写入成员。只读复核，不重复收纳。
      deferred(()=>{
        if(disposed||recentRoam!==rec||rec.token!==epoch||!live(rec.a,rec.s)||
           !samePlayer(rec.s,rec.owner)||rec.s.stats!==st||rec.a.chapter!==rec.chapter||
           st.throws!==rec.thrown+1||st.caught!==rec.caught+1)return;
        const note=roamReport(rec,game);
        if(res.roamNote===res.lastRoam&&!current?.roaming)roamNote(note);
        res.lastRoam=note;
      });
      return;
    }
    if(rec.legend){
      if(!samePlayer(rec.s,rec.owner))return;
      const rolls=st.throws-rec.thrown,got=st.caught-rec.caught;
      const action=rec.inputSeen||rec.applied==='rate'?'概率已调至 100%':rec.applied==='shake'?'已调整摇球判定':rec.rateNote||'未调整判定';
      const prefix='首领 #'+rec.id+(rec.shiny?' · 闪光':' · 普通颜色')+' · ';
      const full=rolls===0&&typeof game.hasRoom==='function'&&!game.hasRoom();
      const outcome=got?(newLegend(rec)?'直接捕获 · 已核对入库':'捕获计数增加 · 未核对到新增成员'):'未捕获';
      const note=prefix+(rolls===1&&[0,1].includes(got)?(request.legend?action+' · ':'')+outcome:
        rolls===0?(full?'未投球 · 仓库已满':'未投球 · 未触发捕捉'):'无法核对投球记录');
      res.legendNote=res.lastLegend=note;
      if(request.legend&&rolls===1&&got===0&&[st.throws,st.caught,rec.thrown,rec.caught].every(okInt)){
        deferred(()=>{
          if(disposed||rec.token!==epoch||!live(rec.a,rec.s)||rec.s.stats!==st||
            rec.a.chapter!==rec.chapter||!samePlayer(rec.s,rec.owner))return;
          let result;
          try{result=collectLegend(rec,game,zones,attempted);}catch{result='收纳检查失败，未重试';}
          if(res.lastLegend===note)res.lastLegend=note+' · '+result;
          if(res.legendNote===note)res.legendNote=res.lastLegend;
        });
      }
      return;
    }
    if(Array.isArray(rec.b.enemies)&&rec.b.enemies.length)sampleShiny(rec);
    if(![st.throws,st.caught,rec.thrown,rec.caught].every(okInt))return;
    const rolls=st.throws-rec.thrown, got=st.caught-rec.caught;
    if(rolls<0||got<0)return;
    res.throws+=rolls;res.caught+=got;
    if(rolls===0){
      res.auto+=got;
      if(!got&&request.catchAll){
        const reason=!rec.cap||!captureOn(rec.a)?'捕捉关闭':
          typeof game.hasRoom==='function'&&!game.hasRoom()?'仓库已满':
          ['new','missing'].includes(rec.a.capture?.target)?'请检查游戏的捕捉筛选':'未触发投球，请核对战斗结果';
        res.detail='最近未投球 #'+rec.id+' · '+reason;
      }
      return;
    }
    if(rolls!==1||got>1||rec.b.horde||rec.b.enemies?.length!==1){res.unknown+=rolls;return;}
    if(request.catchAll){
      if((rec.inputSeen||rec.rollSeen)&&!rec.applied){
        res.inputs++;
        if(got===1)res.wonAtBall++;
        res.ballNote='最近投球 #'+rec.id+(rec.rollSeen?' · 已调整本球抽取值 · ':' · 已读取本球参数 · ')+(got===1?'直接捕获':'未直接捕获');
      }else if(rec.applied){
        if(rec.applied==='shake'){res.shakes++;if(got===1)res.shakeWon++;}
        else{res.adjusted++;if(got===1)res.rateWon++;}
        if(got===1)res.wonAtBall++;
        const pct=Number((rec.original*100).toFixed(1));
        res.ballNote='最近投球 #'+rec.id+' · '+pct+(rec.applied==='shake'?'% · 已调整摇球判定 · ':'% → 100% · ')+(got===1?'直接捕获':'未直接捕获');
      }else{
        res.ballNote='最近投球 #'+rec.id+' · '+(rec.alreadyCertain?'原概率已达 100%':rec.rateNote||(rec.registered?'已登记投球，未识别计算':'没有识别到捕获计算'))+' · '+(got===1?'直接捕获':'未直接捕获');
      }
      if(!got){res.escaped++;res.lastMiss=res.ballNote.replace('最近投球','上次未直接捕获').replace(/ · 未直接捕获$/,'');}
      res.detail='';
    }
    if(got===1){res.native++;return;}
    if(!request.catchAll)return;

    if(!rec.cap||!captureOn(rec.a)||!okInt(rec.thrown)||!okInt(rec.caught))
      return rejected('捕捉未开启，未补收。');
    res.pending++;
    deferred(()=>{
      try {collect(rec);}catch{rejected('无法确认入库条件，未再次写入。');}
    });
  }
  function update(a,next,mode) {
    if(running||disposed)return;
    running=true;
    try {
      if(!live(a,lastState)) {strike?.release();current?.closeThrow?.();current=null;return;}
      if(strike)try{strike.sync(a,next);}catch{strike.release();}
      if(current&&(current.b!==next||current.seq!==next?.wk)) {
        const ended=current;current=null;ended.closeThrow?.();excluded=ended.b;
        finish(ended,mode);
      }
      if(!current)begin(a,next,mode);
      else if(Array.isArray(current.b.enemies)&&current.b.enemies.length)sampleShiny(current);
    }catch {res.detail='无法核对本场战斗，已跳过。';}
    finally {running=false;}
  }
  // 仅监听本次冒险中可写的 battle 数据。只读、已有访问器或不允许配置时改用前台采样。
  function listen(a,mode) {
    const desc=Object.getOwnPropertyDescriptor(a,'battle');
    if(desc?(!desc.writable||!desc.configurable):('battle' in a||!Object.isExtensible(a)))return;
    const definition=desc||{writable:true,enumerable:true,configurable:true};
    let value=desc?.value,assigned=false;
    function get(){return value;}
    function set(next) {
      value=next;assigned=true;
      try {if(!disposed&&lastAdv===a)update(a,next,mode);}catch{}
    }
    try {
      Object.defineProperty(a,'battle',{get,set,configurable:true,enumerable:definition.enumerable});
      res.watching=true;
      detach=()=>{
        const d=Object.getOwnPropertyDescriptor(a,'battle');
        if(d?.get!==get||d.set!==set)return;
        if(!desc&&!assigned) delete a.battle;
        else Object.defineProperty(a,'battle',{...definition,value});
      };
    }catch{}
  }
  function reset() {
    strike?.release();
    epoch++;recentRoam=null;current?.closeThrow?.();
    try{detach?.();}catch{}
    detach=null;res.watching=false;current=null;lastState=null;lastAdv=null;
    floor=null;ignore=null;excluded=null;res.pending=0;
  }
  let beforeMenu=null;
  function sleep(manual){
    beforeMenu=manual&&lastAdv&&lastState?{s:lastState,a:lastAdv,b:lastAdv.battle,owner:player(lastState),floor:lastState.wildN,st:lastState.stats,throws:lastState.stats?.throws,chapter:lastAdv.chapter}:null;
    if(current) {
      const r=current;
      // 已经在前台亲眼观察到倒下、但还未投球的同一目标，可以在关窗后继续。
      r.awaitBall=!!(manual&&!r.legend&&!r.roaming&&!r.horde&&r.w.hp===0&&okInt(r.seq)&&
        r.b.wk===r.seq&&(r.w.wk==null||r.w.wk===r.seq)&&r.b.enemies?.length===1&&!r.b.horde&&r.a.battle===r.b);
      sleeping=(r.legend?request.legend:r.roaming?r.roamCatch:request.catchAll)&&!r.horde&&r.cap&&(r.w.hp>0||r.awaitBall)&&r.stats.throws===r.thrown&&r.stats.caught===r.caught?r:null;
    }
    reset();
  }
  function resume(r,a,s,mode){
    if(!r||a!==r.a||s!==r.s||a.battle!==r.b||(!r.roaming&&!r.legend&&!captureOn(a))||r.b.wk!==r.seq||
        r.stats!==s.stats||s.stats.throws!==r.thrown||s.stats.caught!==r.caught||s.stats.wins!==r.wins||
        a.chapter!==r.chapter||!samePlayer(s,r.owner)||r.w.id!==r.id||r.w.uid!==r.uid||r.w.level!==r.level||
        r.shiny!==!!r.w.shiny||!(r.w.hp>0||r.awaitBall&&r.w.hp===0&&(r.w.wk==null||r.w.wk===r.seq))||r.b.horde||r.b.enemies?.length!==1||
        (r.legend?zoneKey(a.zone)!==r.zoneKey||legendTarget(a,r.b,game,zones)!==r.w:
        a.zone||(r.roaming?roamingTarget(game,cfg,a,r.b):target(r.b))!==r.w)||
        isOwnedMonRef(s,r.w))return;
    // 仅恢复刚才观察过且尚未结算的同一场战斗。首次访问时已有的遭遇仍不处理。
    current=r;ignore=null;r.token=epoch;
    r.closeThrow=bindThrow(r,game,cfg,validThrow);
  }
  function step(mode) {
    const a=adventure(),s=game.S;
    if(disposed)return;
    if(doc.hidden){if(lastAdv)sleep();return;}
    if(!a){if(lastAdv)reset();sleeping=beforeMenu=null;return;}
    if(a!==lastAdv||s!==lastState) {
      reset();lastAdv=a;lastState=s;
      floor=s.wildN;ignore=a.battle;
      listen(a,mode);
      const paused=sleeping;sleeping=null;
      resume(paused,a,s,mode);
      const earlier=beforeMenu;beforeMenu=null;
      if(request.catchAll&&earlier&&earlier.a===a&&earlier.s===s&&earlier.st===s.stats&&
         earlier.chapter===a.chapter&&samePlayer(s,earlier.owner)&&okInt(earlier.throws)&&
         okInt(s.stats?.throws)&&s.stats.throws>earlier.throws){
        res.pauseThrows=(res.pauseThrows||0)+(s.stats.throws-earlier.throws);
      }
      // 若用户关弹窗前已经进入下一场，只核对编号明确、还活着且尚未投球的新目标。
      if(!current&&earlier&&earlier.a===a&&earlier.s===s&&samePlayer(s,earlier.owner)&&ignore&&
         ignore!==earlier.b&&ignore.enemies?.length===1&&ignore.enemies[0]?.hp>0&&
         okInt(s.stats?.throws)&&okInt(s.stats?.caught)&&
         (roamMarked(ignore)||ordinary(ignore)&&okInt(earlier.floor)&&(!okInt(ignore.wk)||(ignore.wk>=earlier.floor&&
          ignore.wk+1===s.wildN&&(ignore.enemies[0].wk==null||ignore.enemies[0].wk===ignore.wk))))){
        floor=earlier.floor;ignore=null;begin(a,a.battle,mode);
      }
      // 设置刷新时游戏可能恢复一场进行中的单只战斗，仅接手尚未投球的活目标。
      if(first&&!current&&!paused&&wantRoam&&roamMarked(ignore)&&ignore.enemies?.[0]?.hp>0){
        ignore=null;begin(a,a.battle,mode,true);
      }
      if(first&&!current&&!paused&&request.legendShiny&&a.zone&&ignore&&ignore.enemies?.length===1&&ignore.enemies[0]?.hp>0&&
          legendTarget(a,ignore,game,zones,true)){
        ignore=null;begin(a,a.battle,mode,true);
      }
      if(first&&!current&&!paused&&(request.catchAll||request.shiny)&&(!request.catchAll||captureOn(a))&&!a.zone&&ordinary(ignore)&&
          !ignore.horde&&ignore.enemies?.length===1&&(!okInt(ignore.wk)||ignore.wk+1===s.wildN)&&
          (ignore.enemies[0]?.wk==null||ignore.enemies[0].wk===ignore.wk)&&ignore.enemies[0]?.hp>0&&okInt(s.stats?.throws)&&okInt(s.stats?.caught)){
        ignore=null;begin(a,a.battle,mode,true);
      }
    }
    first=false;
    if(ignore&&a.battle!==ignore)ignore=null;
    update(a,a.battle,mode);
    res.missingCatch=res.failed>0||res.escaped>0;
  }
  function status(field) {
    const a=adventure();
    if(field==='shiny')return res.liveShiny||{kind:'pending',text:'闪光 · 正在等待新野生目标'};
    if(!captureOn(a))return {kind:'pending',text:'捕捉 · 请在游戏中开启捕捉'};
    const canCalculate=typeof game.buffMult==='function'&&game.DEX&&Number.isFinite(cfg.CAPTURE_MAX);
    if((!canCalculate||res.escaped>0)&&(typeof game.receive!=='function'||typeof game.hasRoom!=='function'))
      return {kind:'error',text:'捕捉 · 缺少收纳或捕获参数'};
    if(typeof game.hasRoom==='function'&&!game.hasRoom())return {kind:'pending',text:'捕捉 · 需要空余仓位'};
    if(res.pending)return {kind:'pending',text:'捕捉 · 正在核对仓库'};
    if(res.throws===0)return {kind:'pending',text:res.auto?'捕捉 · 目前只有免投结算，请换未收集的目标':'捕捉 · 等待实际投球'};
    if(res.failed)return {kind:'error',text:'捕捉 · 有未确认入库的投球'};
    if(res.escaped)return {kind:'pending',text:'捕捉 · 存在未直接捕获的投球，请看补收记录'};
    if(res.wonAtBall)return {kind:'ready',text:'捕捉 · 已调整投球并确认成功'};
    return {kind:'pending',text:res.native?'捕捉 · 已捕获，尚未确认概率调整':'捕捉 · 等待可核对的单只目标'};
  }
  function roll(seq){
    return current?.seq===seq&&current.allowRoll?.()===true;
  }
  return {step,status,sleep,roll,stop(){disposed=true;sleeping=null;reset();}};
}

// 部分版本的 Game 为只读模块。只在本页可写的游戏数值上工作，保留原有函数及其全部判定。
function localRates(table,request,doc,idle=()=>false,onRoute=()=>true) {
  const game=table.Game,cfg=table.CONFIG||{};
  let enabled=true, checkedState=null, paused=false,createdBuffs=null;
  const effects=[], checks=[];
  const results={shiny:null,catchAll:null,seen:0,bright:0,throws:0,caught:0,missingCatch:false};
  const sess={results,step,stop};
  const extra=request.legend||request.legendShiny||request.roamShiny||request.roamCatch;
  // 先复核上次匹配的成员位置。仓库重新排序时再查找，不能只按数组地址认定账号。
  let anchorIndex=-1,anchorId=null,anchorDex=null;
  function matches(s){
    if(!s?.adv||!matchesOwner(s,request.a.owner,true))return false;
    if(!Array.isArray(s.mons))return true;
    const prev=s.mons[anchorIndex];
    if(prev&&String(prev.uid)===anchorId&&String(prev.id)===anchorDex)return true;
    for(const [uid,id] of request.a.ids){
      const i=s.mons.findIndex(m=>m&&String(m.uid)===uid&&String(m.id)===id);
      if(i>=0){anchorIndex=i;anchorId=uid;anchorDex=id;return true;}
    }
    const stash=s.link?.stash?.mons;
    if(Array.isArray(stash)){
      for(const [uid,id] of request.a.ids){
        if(stash.some(m=>m&&String(m.uid)===uid&&String(m.id)===id))return true;
      }
    }
    return false;
  }
  const field=fieldEncounters(game,request,doc,()=>adventure(true),results,cfg,table.LegendZones);
  // 摇球时再次核对账号。已经匹配的成员使用缓存位置，避免每次抽取遍历仓库。
  sess.roll=seq=>!idle()&&enabled&&!paused&&checkedState===game.S&&matches(checkedState)&&field.roll(seq);
  const fallback={shiny:false,catchAll:false};

  function adventure(withZone=false){
    if(idle()||!enabled||paused) return null;
    const s=game.S;
    if(!s || s!==checkedState) return null;
    const a=s.adv;
    if(!a || (a.zone&&!(withZone&&(request.legend||request.legendShiny||request.ko))) || a.event || a.tower || a.league) return null;
    const flag=doc.getElementById('save-btn')?.getAttribute('data-state');
    if(flag && (flag==='off')!==request.guest)return null;
    return a;
  }
  function battle(){
    const a=adventure(), b=a?.battle;
    return b && b.kind==='wild' && Number.isSafeInteger(b.wk) && b.wk>=0 &&
      !b.raid && !b.event && !roamMarked(b) ? b : null;
  }
  function eligible() {
    const b=battle();
    return !!b && b.rate!==0 && adventure()?.capture?.on!==false&&adventure()?.capture?.on!==0;
  }
  function shinyBase(){
    try {
      const ch=game.S.adv.chapter;
      const key=table.STORY?.regionOf?.(ch)?.key;
      const n=game.shinyRate(key);
      return Number.isFinite(n)&&n>0?n:0;
    } catch {return 0;}
  }
  function captureBase(){
    const b=battle();
    if(!b)return 0;
    const foe=b.enemies?.find(e=>e?.wk===b.wk)||b.enemies?.[0];
    const sp=game.DEX?.[foe?.id];
    const rate=b.rate??(sp?.legendary||sp?.mythical?cfg.LEGENDARY_CAPTURE_RATE:sp?.captureRate*cfg.CAPTURE_BONUS);
    const value=Math.min(cfg.CAPTURE_MAX,rate/255);
    return Number.isFinite(value)&&value>0?value:0;
  }
  // 仅将可配置、可写且为正数的参数临时调整。游戏替换参数或用户关闭时不覆盖后续写入。
  function localNumber(obj,key,choose) {
    if(!obj)return null;
    const d=Object.getOwnPropertyDescriptor(obj,key);
    if (!d?.configurable||!d.writable||!Number.isFinite(d.value)||d.value<=0)return null;
    let value=d.value, reading=false;
    const get=function(){
      if(reading||!enabled||!(value>0))return value;
      reading=true;
      try {const n=choose(value);return Number.isFinite(n)&&n>0?n:value;}
      catch {return value;} finally {reading=false;}
    };
    const set=function(n){value=n;};
    const valid=()=>Object.getOwnPropertyDescriptor(obj,key)?.get===get;
    const undo=()=>{try{if(valid()) Object.defineProperty(obj,key,{...d,value});}catch{}};
    try {Object.defineProperty(obj,key,{get,set,enumerable:d.enumerable,configurable:true});}
    catch {return null;}
    const handle={undo,valid};
    effects.push(handle);return handle;
  }
  function shinyConfig() {
    if(typeof game.shinyRate!=='function'||!shinyBase())return null;
    const ch=catchInputs.get(cfg);
    if(ch?.hasShiny){
      let probing=true;
      const req=()=>(probing||(enabled&&!paused&&!idle()&&!!adventure()&&onRoute()))?1:null;
      ch.shinyRequest=req;
      effects.push({undo(){if(ch.shinyRequest===req)ch.shinyRequest=null;}});
      const ok=shinyBase()>=1;
      probing=false;
      if(ok){
        return {path:'本机概率',valid:()=>ch.shinyRequest===req,rate:shinyBase};
      }
      if(ch.shinyRequest===req)ch.shinyRequest=null;
    }
    const candidates=[[cfg,['WILD_SHINY_RATE','SHINY_WILD_RATE','SHINY_RATE','SHINY_CHANCE','SHINY_ODDS','SHINY_BASE_RATE','SHINY_DENOM','SHINY_DENOMINATOR','SHINY_BASE','SHINY']],
      [cfg.SHINY,['WILD_RATE','WILD','BASE_RATE','RATE','BASE','CHANCE','ODDS','ONE_IN','DENOM']]];
    for (const [target,keys] of candidates){
      if(!obj(target))continue;
      for(const key of keys){
        const handle=localNumber(target,key,v=>adventure()?1:v);
        if(!handle) continue;
        if(shinyBase()>=1) {
          return {path:'本机概率',valid:handle.valid,rate:shinyBase};
        }
        handle.undo();
      }
    }
    return null;
  }
  function captureConfig() {
    const k=()=>{const mult=game.buffMult?.('capture');return Number.isFinite(mult)&&mult>=1?mult:1;};
    const cap=localNumber(cfg,'CAPTURE_MAX',v=>eligible()?1/k():v);
    if(!cap)return null;
    const bonus=localNumber(cfg,'CAPTURE_BONUS',v=>eligible()?255:v);
    if(!bonus){cap.undo();return null;}
    const special=localNumber(cfg,'LEGENDARY_CAPTURE_RATE',v=>eligible()?255:v);
    return {path:'本机概率',valid:()=>cap.valid()&&bonus.valid()&&(!special||special.valid()),rate:()=>captureBase()*k()};
  }

  // 某些版本将基础概率写在函数内。此时使用已提供的同类树果倍率。
  // 新增的短效状态只在没有同类生效状态时启用，不扣道具、不改原有计时。
  function buffMap(){
    const s=game.S;
    if(!s)return null;
    if(s.buffs!=null)return s.buffs;
    const prev=Object.getOwnPropertyDescriptor(s,'buffs');
    if(prev?!prev.writable:!Object.isExtensible(s))return null;
    try {
      const bag={};
      s.buffs=bag;
      if(s.buffs!==bag)return null;
      const undo=()=>{
        try{
          if(s.buffs===bag&&!Reflect.ownKeys(bag).length){
            if(prev)Object.defineProperty(s,'buffs',prev);else delete s.buffs;
          }
        }catch{}
      };
      createdBuffs=undo;
      return bag;
    }catch{return null;}
  }
  function berryRate(family){
    const rows=cfg.BUFF_BERRIES;
    if(!obj(rows)||typeof game.buffMult!=='function'||typeof game.time!=='function')return null;
    const isShiny=family==='shiny';
    const base=isShiny?shinyBase:captureBase;
    const allowed=isShiny?()=>!!adventure():eligible;
    const keys=new Set();
    const handles=[];
    for (const [key,row] of Object.entries(rows)) {
      if(row?.family!==family)continue;
      const h=localNumber(row,'mult',normal=>{
        if(!allowed())return normal;
        const p=base();
        return p>0?Math.max(normal,1/p):normal;
      });
      if(h){keys.add(key);handles.push(h);}
    }
    if(!handles.length)return null;
    let slot=null, ownEffect=null, until=null, prior=null;
    function clear() {
      try {
        if(slot && slot[family]===ownEffect && ownEffect.until===until) {
          if(prior)Object.defineProperty(slot,family,prior);else delete slot[family];
        }
      }catch{}
      slot=null;ownEffect=null;prior=null;
    }
    const touch=()=>{
      const bag=adventure()?buffMap():null;
      if(slot && (slot!==bag || slot[family]!==ownEffect || ownEffect.until!==until))clear();
      if(!enabled||!adventure()||(!isShiny && [false,0].includes(adventure().capture?.on))) {clear();return false;}
      if(!obj(bag))return false;
      const now=game.time();
      if(!Number.isFinite(now))return false;
      if(slot && ownEffect.until-now<3000) {ownEffect.until=now+8000;until=ownEffect.until;}
      const live=bag[family];
      if(live?.until>now)return keys.has(live.key);
      const d=Object.getOwnPropertyDescriptor(bag,family);
      if(d?!d.writable:!Object.isExtensible(bag))return false;
      const key=keys.values().next().value;
      const temp={key,until:now+8000};
      try {
        bag[family]=temp;
        if(bag[family]!==temp)return false;
        slot=bag;ownEffect=temp;until=temp.until;prior=d;
        return true;
      }catch{return false;}
    };
    effects.push({undo:clear});
    return {path:'树果倍率',valid:()=>handles.every(h=>h.valid()),touch,clear,
      rate:()=>base()*game.buffMult(family)};
  }

  function rest(){
    for(const entry of checks)entry[2]?.clear?.();
    createdBuffs?.();createdBuffs=null;
  }
  function sleep(manual){if(paused)return;paused=true;field.sleep(manual);rest();}
  function wake(){paused=false;}
  sess.sleep=sleep;sess.wake=wake;
  function stop(){
    enabled=false;
    field.stop();rest();
    for(const h of effects.reverse())h.undo();
    effects.length=0;
    checkedState=null;
  }
  function tickOne(key,user,mode) {
    let text,kind='pending',p=0;
    if(!adventure())text='等待当前账号的普通章节';
    else if(!onRoute())text='返回冒险页后生效';
    else if(!mode) {results[key]=field.status(key);return;}
    else if(!mode.valid()){kind='error';text='参数已被游戏更新，请刷新';}
    else if(key==='catchAll'&&[false,0].includes(adventure().capture?.on))text='请先在游戏中开启捕捉';
    else if(mode.touch&&!mode.touch()){kind='error';text='请先在背包使用'+(key==='shiny'?'星桃果':'蔓莓果');}
    else if(key==='catchAll'&&typeof game.hasRoom==='function'&&!game.hasRoom())text='请先腾出收纳空间';
    else if(key==='catchAll'&&!eligible())text='等待可捕捉的普通野生目标';
    else {
      p=mode.rate();
      if(p>=1-1e-12) {text=mode.path+' · 计算值 100%'; kind='ready';}
      else if(p>0){kind='error';text='当前计算值 '+(100*p).toFixed(2)+'%，未达到 100%';}
      else text='尚未读到符合条件的概率';
    }
    if((!adventure()||kind==='error'||(key==='catchAll'&&adventure()?.capture?.on===false))&&mode?.clear)mode.clear();
    results[key]={kind,text:user+' · '+text};
  }
  function step(){
    if(idle()||!enabled||paused)return;
    let s;
    checkedState=null;
    try {s=game.S;}catch{return;}
    if(matches(s))checkedState=s;
    if(adventure() && !checks.length) {
      for(const [key,word,handler,family] of [['shiny','闪光',shinyConfig,'shiny'],['catchAll','捕捉',captureConfig,'capture']]) {
        if(!request[key])continue;
        let mode=null;
        try{mode=handler()||(key==='catchAll'&&catchInputs.has(cfg)?null:berryRate(family));}catch{}
        fallback[key]=!mode;
        checks.push([key,word,mode]);
      }
      results.fallback=fallback;
    }
    if(extra){
      results.extra={kind:checkedState?'pending':'error'};
    }
    if(!checks.length&&!extra&&!request.ko)return;
    if(!adventure())rest();
    field.step(fallback);
    for(const entry of checks) {
      try { tickOne(...entry); }catch{
        entry[2]?.clear?.(); results[entry[0]]={kind:'error',text:entry[1]+' · 无法读取当前版本数值'};
      }
    }

  }
  return sess;
}

// 共享启动期捕获的模块表与预挂摇球通道，支持运行中实时开关所有战斗与改档功能（无需刷新页面）。
const preparedRolls=new WeakMap();
let gameTable=null;
function prepareRoll(g){
  if(!g||typeof g!=='object'||!own(g,'fixedRoll')||
     !own(g,'S')||!own(g,'DEX')||!own(g,'hasRoom')||!own(g,'buffMult')||preparedRolls.has(g))return;
  const prop=Object.getOwnPropertyDescriptor(g,'fixedRoll');
  if(!prop?.writable||!prop.configurable||typeof prop.value!=='function')return;
  const originalRoll=prop.value;
  const slot={accept:null};
  const localRoll=function(...args){
    const draw=Reflect.apply(originalRoll,this,args);
    return slot.accept&&args[0]==='wildcatch'?slot.accept(draw,args):draw;
  };
  Object.defineProperty(g,'fixedRoll',{...prop,value:localRoll});
  slot.method=localRoll;preparedRolls.set(g,slot);
}

// 仅在本页接入已启用的战斗选项。保留游戏的出战逻辑、可捕获条件及其余随机结果。
// Game 接口和标签的兼容性参考见使用说明。没有提前抽取或改写战斗序号。
function armWild(request,doc,pace=null,existingSheet=null) {
  const tally={wild:0,wildcatch:0}, last={wild:-1,wildcatch:-1};
  const phase={state:'waiting',note:'等待游戏载入',tally,stop,checkLink};
  const savedFreeze=Object.freeze;
  let connected=null;
  // 始终在启动阶段预挂 SHINY_RATE / CAPTURE_* / ROAMING.CATCH，未开开关时原样返回原值。
  const prep=prepareCatchInputs;
  let active=true, silent=false, suspended=false, rates=null, sheet=existingSheet, engine=null, original=null, listener=null;
  function release() {
    disarmMultiMegaSeal();
    if (Object.freeze===listener) try { Object.freeze=savedFreeze; } catch {}
  }
  function leavePage(manual=false){
    if(!active||suspended)return;
    suspended=true;
    rates?.sleep(manual===true);
    if(engine&&engine.fixedRoll===numberedRoll)try{engine.fixedRoll=original;}catch{}
  }
  function backToPage(){
    if(!active||doc.hidden||pace?.held?.())return;
    if(suspended&&engine){
      if(engine.fixedRoll!==original&&engine.fixedRoll!==numberedRoll)return fail('游戏已更新判定函数，本页修改已停止。');
      try{if(engine.fixedRoll===original)engine.fixedRoll=numberedRoll;}catch{}
    }
    suspended=false;rates?.wake();checkLink();
  }
  phase.idle=on=>{silent=on;};phase.suspend=leavePage;phase.resume=backToPage;
  // 普通轻触仍保留这场野外战的投球资格，详情弹窗、切后台及手动暂停完全撤下。
  phase.keepFight=()=>!!(active&&rates&&(request?.catchAll||request?.ko));
  function stop() {
    active=false;
    if(connected)connected.accept=null;
    connected=null;
    release();
    rates?.stop();rates=null;phase.local=null;
    window.removeEventListener('pagehide',leavePage);
    window.removeEventListener('pageshow',backToPage);
    try { if (engine && engine.fixedRoll===numberedRoll) engine.fixedRoll=original; } catch {}
    sheet=null;
    phase.state='off';phase.note='';
  }
  function fail(s) {
    stop();
    phase.state='error';phase.note=s;
  }
  function forThisRun(g,key,seq,part) {
    if ((key!=='wild'||!request.shiny)&&(key!=='wildcatch'||!request.catchAll)) return false;
    if (!Number.isSafeInteger(seq)||seq<0) return false;
    if (key==='wildcatch' ? !(Number.isInteger(part)&&part>=0&&part<4) : !(part==null||part===0)) return false;
    const s=g.S, adv=s?.adv;
    if (!adv||adv.zone||adv.event||adv.tower||adv.league) return false;
    const b=adv.battle;
    if (key==='wildcatch') {
      if(roamMarked(b))return false;
      if ([false,0].includes(adv.capture?.on) || (b?.kind && b.kind!=='wild') || b?.rate===0) return false;
      if (Number.isSafeInteger(b?.wk) && b.wk!==seq) return false;
    }
    if (Number.isSafeInteger(s.wildN) && seq!==s.wildN-1 && seq!==s.wildN && b?.wk!==seq) return false;
    const state=doc.getElementById('save-btn')?.getAttribute('data-state');
    if (state && (state==='off')!==request.guest) return false;
    const owner=ownerMarks({save:s});
    if(request.a.owner.some((mark,i)=>mark!=null && owner[i]!=null && owner[i]!==mark)) return false;
    if (Array.isArray(s.mons)) {
      let matched=false;
      for(const [u,d] of request.a.ids){
        const fast=fastGetMonFromS(s,u);
        if(fast&&String(fast.id)===d){matched=true;break;}
        if(fast===undefined&&s.mons.some(m=>m!=null&&String(m.uid)===u&&String(m.id)===d)){matched=true;break;}
      }
      if(!matched)return false;
    }
    return true;
  }
  function numberedRoll(...args) {
    return adjustRoll(Reflect.apply(original,this,args),args);
  }
  function adjustRoll(draw,args) {
    if (silent||!active||suspended||!Number.isFinite(draw)||draw<0||draw>=1) return draw;
    try {
      const [key,seq,part]=args;
      if(rates){
        if(key!=='wildcatch'||!request.catchAll||!Number.isSafeInteger(seq)||seq<0||
           !Number.isInteger(part)||part<0||part>=4||!rates.roll(seq))return draw;
      }else if(!forThisRun(engine,key,seq,part))return draw;
      if (last[key]!==seq) { last[key]=seq; tally[key]++; }
      // 正概率门槛下，零满足闪光判定和每一次投球判定。概率为零时按游戏规则处理。
      return 0;
    } catch {return draw;}
  }
  function checkLink() {
    if (silent||!active||suspended) return;
    if(rates) {
      try {
        rates.step();
        const out=rates.results, fields=[out.shiny,out.catchAll,out.extra,out.ko].filter(Boolean);
        const n=fields.filter(x=>x.kind==='error').length;
        phase.state=!fields.length?'waiting':n===fields.length?'error':n?'partial':'ready';
        phase.note=fields.length?'已读取本机概率':'等待普通章节与队伍载入';
      }catch {fail('无法读取本机概率，已恢复原有设置。');}
      return;
    }
    if (engine) {
      try { if(engine.fixedRoll!==numberedRoll)fail('游戏已更新判定函数，本页修改已停止。'); }
      catch {fail('无法复核判定函数，本页修改已停止。');}
      return;
    }
    if (!sheet) return;
    let g;
    try {g=sheet.Game;} catch {return;}
    if(!g)return;
    if('CONFIG' in sheet&&(request.catchAll||request.legend||request.roamCatch)){
      try{if(!sheet.CONFIG)return;}catch{return;}
    }
    // 登录进度可能晚于模块表。徘徊配置可用时先建立观察，等账号和成员匹配后才启用。
    const trackCatch=request.catchAll&&(sheet.CONFIG?.ROAMING||(g.S?.stats&&g.S?.adv));
    const prop=Object.getOwnPropertyDescriptor(g,'fixedRoll');
    if(request.ko||request.legend||request.legendShiny||request.roamShiny||request.roamCatch||trackCatch||!prop?.writable || typeof prop.value!=='function') {
      if(!request.ko&&!('CONFIG' in sheet) && !g.S?.adv?.capture && typeof g.receive!=='function'){
        if(typeof g.fixedRoll==='function')fail('只读模块未提供冒险数据，请进入普通章节后刷新。');
        return;
      }
      try {
        rates=localRates(sheet,request,doc,()=>silent,()=>pace?pace.onRoute():true);phase.local=rates.results;
        const cached=preparedRolls.get(g);
        if(request.catchAll&&cached&&cached.method===prop?.value){
          connected=cached;connected.accept=adjustRoll;
        }else if(request.catchAll&&prop?.writable&&typeof prop.value==='function'){
          engine=g;original=prop.value;
          try{g.fixedRoll=numberedRoll;}catch{}
        }
        window.addEventListener('pagehide',leavePage);
        window.addEventListener('pageshow',backToPage);
        release();checkLink();
      } catch {fail('无法载入本机概率设置。');}
      return;
    }
    engine=g;original=prop.value;
    try {
      g.fixedRoll=numberedRoll;
      if (g.fixedRoll!==numberedRoll) return fail('当前游戏未接受野外设置。');
      phase.state='ready';phase.note='已连接，等待下一场野外战斗';
      release();
    } catch { fail('当前游戏版本不支持修改野外判定。'); }
  }
  // 开启开关后只在启动阶段观察模块表，保持 freeze 本身的行为，接入即恢复。
  listener=function observeGameTable(value) {
    if(value===Math||(value&&typeof value==='object'&&own(value,'ACTION_MS')))restoreMathMax();
    if(value===Math)armMultiMegaSeal();
    if(active){
      try{prepareRoll(value);}catch{}
      pace?.prepare(value);prep?.(value);
    }
    const result=Reflect.apply(savedFreeze,this,arguments);
    if (active && !sheet && typeof result==='object' && result!==null) {
      try {
        const classic=['Game','Adventure','STORY','WEATHER','DAYTIME'].every(k=>own(result,k));
        const compact=!classic&&['Game','Adventure','CONFIG'].every(k=>own(result,k))&&
          result.Game?.S?.adv&&typeof result.Game.fixedRoll==='function'&&
          Array.isArray(result.CONFIG?.SPEEDS)&&Number.isFinite(result.CONFIG?.ACTION_MS);
        if (classic||compact) {
          disarmMultiMegaSeal();
          sheet=result;gameTable=result;release();pace?.attach(result,prep);
          if(raidCatchOn)applyRaidCatch(true,false);
          if(pendingAllPrefs?.multiMega&&!multiMegaOn)applyMultiMega(true,false);
          installMultiMegaHooks(result);
          for(const fn of gameReadyHooks.splice(0))try{fn(result);}catch{}
          if(request)checkLink();else active=false;
        }
      } catch {}
    }
    return result;
  };
  if (sheet) {
    if (request) checkLink();
    return phase;
  }
  try {
    Object.freeze=listener;
    if(Object.freeze!==listener)fail('当前页面不支持接入游戏。');
  } catch {fail('无法读取游戏模块，请在 Chrome 扩展管理页允许访问游戏主站。');}
  if(!request){
    const done=()=>{active=false;release();};
    if(active)setTimeout(done,35000);
    return;
  }
  if (active) setTimeout(()=>{
    if(!active||engine||rates)return;
    try {checkLink();}catch{}
    if(active&&!engine&&!rates)fail('未接入野外判定。请刷新主站，若仍未接入则当前版本不兼容。');
  },35000);
  return phase;
}

let local=null,session=null,receipt=null,bootError='',stock=null,wild=null;
let opts=emptyOptions(),resumeFive=null,liveAdvance=false,resetEnvHook=null;
const pace=adventurePace(document);
function stopRunning() {
  wbCatchPaused=false;
  opts=emptyOptions();liveAdvance=false;setBgRun(false);applyRaidCatch(false);applyMultiMega(false);
  resumeFive=null;pace.stop();stock?.stop();wild?.stop();
  try{resetEnvHook?.();}catch{}
  try{gameTable?.DAYTIME?.force?.(null);gameTable?.DAYTIME?.forceSeason?.(null);gameTable?.WEATHER?.force?.(null);}catch{}
  try {session.removeItem(OPTIONS);session.removeItem(ADVANCE_KEY);session.removeItem(BG_RUN_KEY);session.removeItem(RAID_CATCH_KEY);session.removeItem(MULTI_MEGA_KEY);}catch{}
}
try {
  local=window.localStorage;
  session=window.sessionStorage;
  const nav=window.performance?.getEntriesByType?.('navigation')?.[0]?.type;
  const j=takeJob(session,Date.now(),nav);
  if (j) {
    check(!window[Symbol.for('pc.guest.practice.1')],'同时检测到旧版脚本，已取消覆盖。请仅保留 1.23 版。');
    check(document.readyState==='loading','脚本启动过晚，本次取消覆盖。请确认 Chrome 扩展可访问本站，并重新载入游戏。');
    receipt=commit(local,session,j);
    const savedSpeed=j.five===true?DEFAULT_SPEED:(CUSTOM_SPEEDS.includes(Number(j.five))?Number(j.five):0);
    if(j.op==='write'&&savedSpeed)resumeFive={a:j.a,guest:j.guest,mult:savedSpeed,until:Date.now()+30000};
  }
  if(session.getItem(OPTIONS)) {
    const raw=local.getItem(SAVE);
    const v=unpack(raw);
    opts=currentOptions(session,v);
    if((!opts.a && session.getItem(OPTIONS)) || opts.keys.some(k=>!v.bagOK || !(v.bag[k]>=FLOOR))) {
      stopRunning();
      bootError='存档或树果库存已改变，已停止自动功能。请核对本机进度。';
    } else if(opts.keys.length) {
      stock=armFruit(window.JSON,raw,opts.keys);
      if(stock.detach)setTimeout(stock.detach,8000);
    }
    if(opts.shiny||opts.catchAll||opts.roamShiny||opts.roamCatch||opts.legend||opts.legendShiny||opts.ko) wild=armWild(opts,document,pace);
  }
  liveAdvance=!!(opts.advance||session.getItem(ADVANCE_KEY)==='1');
  if(session.getItem(BG_RUN_KEY)==='1')setBgRun(true,false);
  if(session.getItem(RAID_CATCH_KEY)==='1')applyRaidCatch(true,false);
  if(session.getItem(MULTI_MEGA_KEY)==='1')applyMultiMega(true,false);
  // 退出重进或版本更新后 sessionStorage 清空时，自动从 localStorage 恢复上次开启的功能与倍速。
  const savedPrefs=loadSavedPrefs();
  if(savedPrefs&&hasAnySavedPref(savedPrefs)&&!session.getItem(OPTIONS)&&!j){
    let restoredAtBoot=false;
    try{
      const raw=local.getItem(SAVE);
      if(raw){
        const v=unpack(raw);
        if(!savedPrefs.owner||matchesOwner(v.save,savedPrefs.owner,true)){
          const a=anchor(v);
          const validKeys=fruitList(savedPrefs.keys).filter(k=>v.bagOK&&v.bag[k]>=FLOOR);
          const hasOpt=validKeys.length||savedPrefs.advance||savedPrefs.shiny||savedPrefs.catchAll||savedPrefs.roamShiny||savedPrefs.roamCatch||savedPrefs.legend||savedPrefs.legendShiny||savedPrefs.ko;
          if(hasOpt){
            opts={v:12,a,keys:validKeys,advance:savedPrefs.advance,guest:savedPrefs.guest,
              shiny:savedPrefs.shiny,catchAll:savedPrefs.catchAll,roamShiny:savedPrefs.roamShiny,roamCatch:savedPrefs.roamCatch,
              legend:savedPrefs.legend,legendShiny:savedPrefs.legendShiny,ko:savedPrefs.ko};
            if(validKeys.length){
              stock=armFruit(window.JSON,raw,validKeys);
              if(stock.detach)setTimeout(stock.detach,8000);
            }
            if(opts.shiny||opts.catchAll||opts.roamShiny||opts.roamCatch||opts.legend||opts.legendShiny||opts.ko){
              wild=armWild(opts,document,pace);
            }
          }
          if(savedPrefs.advance)liveAdvance=true;
          if(savedPrefs.bgRun)setBgRun(true,false);
          if(savedPrefs.raidCatch)applyRaidCatch(true,false);
          if(savedPrefs.multiMega)applyMultiMega(true,false);
          if(savedPrefs.speed)resumeFive={a,guest:savedPrefs.guest,mult:savedPrefs.speed,until:Date.now()+45000,fromPrefs:true};
          if(savedPrefs.boostRare||savedPrefs.day||savedPrefs.weather||savedPrefs.season){
            pendingEnvPrefs={boostRare:savedPrefs.boostRare,day:savedPrefs.day,weather:savedPrefs.weather,season:savedPrefs.season};
          }
          restoredAtBoot=true;restoredFromPrefs=true;
        }
      }
    }catch{}
    if(!restoredAtBoot)pendingAllPrefs=savedPrefs;
  }
} catch(e) {
  bootError=e instanceof SyntaxError?'修改指令已失效，请重新打开面板。':
    e.name==='SecurityError'?'浏览器不允许访问本地存储。':e.message;
  stopRunning();
}
if(!wild&&!bootError)armWild(null,document,pace);
window.addEventListener('beforeunload',()=>{try{flushPendingGameSave();}catch{}});
window.addEventListener('pagehide',()=>{try{flushPendingGameSave();}catch{} try{pace.restoreMobileFx();}catch{} try{stopBgKeepalive();}catch{}});
document.addEventListener('visibilitychange',()=>{if(getRealHidden())try{flushPendingGameSave();}catch{}},true);

const PANEL = `<style>
:host{all:initial!important;position:fixed!important;top:0!important;left:0!important;width:0!important;height:0!important;overflow:visible!important;z-index:2147483647!important;pointer-events:none!important;display:block!important;color-scheme:dark!important;font:14px/1.45 -apple-system,BlinkMacSystemFont,"SF Pro Display","PingFang SC","Microsoft Yahei",sans-serif!important;color:#eef4fc!important;--a:#a9f57e;--a2:#5ee6a8;--gold:#ffd873;--cyan:#7be8e2;--coral:#ff6b6b;--dim:#8ea3be;--dim2:#6c819d;--line:#24344b;--p:#132033;--p2:#192940;--b:#0b1322;--well:#09101d}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
[hidden]{display:none!important}
h1,h2,h3,p{padding:0;margin:0}
h1{font-size:17.5px;font-weight:760;letter-spacing:.2px;display:flex;align-items:center;gap:7px}
h2{font-size:15px;line-height:1.35;font-weight:700;letter-spacing:.15px}
button,select,input{font:inherit;color:inherit;border:0;-webkit-appearance:none;appearance:none}
button,select,summary,label{cursor:pointer;user-select:none;-webkit-user-select:none;touch-action:manipulation}
button{font-weight:620;display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:40px;padding:0 12px;white-space:nowrap;background:#1d2e45;border-radius:12px;font-size:13px;transition:transform .12s,filter .14s,background .15s,border-color .15s,box-shadow .15s}
button:active{transform:scale(.98);filter:brightness(1.12)}
button:disabled{opacity:.4;cursor:default;transform:none}
button:focus-visible,input:focus-visible,summary:focus-visible,select:focus-visible{outline:2px solid var(--a);outline-offset:-2px}
#launcher{pointer-events:auto;position:fixed;right:calc(8px + env(safe-area-inset-right));top:58%;color:var(--a);background:linear-gradient(145deg,#142438f5,#0d1929f5);border:1px solid #486855;border-radius:99px;box-shadow:0 6px 20px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.08);min-height:44px;min-width:68px;padding:0 13px 0 10px;font-size:13.5px;font-weight:700;touch-action:none;-webkit-touch-callout:none;contain:layout style paint;will-change:transform;transform:translate3d(0,0,0)}
#launcher.live{background:linear-gradient(135deg,#b5f788,#5ce4a0);color:#0b2316;border-color:#dffed0;box-shadow:0 6px 22px rgba(105,235,148,.38),inset 0 1px 0 rgba(255,255,255,.45)}
#launcher.bad{background:linear-gradient(135deg,#7a372a,#5a251c);color:#ffe4cc;border-color:#f09a70}
#cover{pointer-events:auto;position:fixed;inset:0;height:100%;height:100dvh;contain:layout style;touch-action:manipulation;background:radial-gradient(circle at 50% 20%,rgba(14,28,50,.68),rgba(3,7,15,.82));display:flex;justify-content:center;align-items:center;padding:max(10px,env(safe-area-inset-top)) max(9px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(9px,env(safe-area-inset-left));overscroll-behavior:contain}
#card{display:flex;flex-direction:column;max-height:100%;width:min(100%,412px);touch-action:manipulation;background:linear-gradient(180deg,#122036 0%,#0c1525 26%,var(--b) 100%);border-radius:24px;border:1px solid rgba(114,154,205,.24);overflow:hidden;box-shadow:0 24px 64px rgba(0,0,0,.72),inset 0 1px 0 rgba(255,255,255,.08)}
header,footer,.row,summary{display:flex;justify-content:space-between;align-items:center;gap:8px}
header{flex:none;padding:14px 15px 12px 17px;background:linear-gradient(180deg,rgba(28,46,74,.55),rgba(14,24,40,.15));border-bottom:1px solid rgba(120,158,205,.14)}
.brandIc{width:26px;height:26px;border-radius:9px;background:linear-gradient(135deg,rgba(169,245,126,.22),rgba(94,230,168,.12));border:1px solid rgba(169,245,126,.38);display:inline-flex;align-items:center;justify-content:center;color:var(--a);flex:none}
#status,.sub,.note,#count,#rNote{font-size:12px;color:var(--dim);line-height:1.5}
#status{color:#9cebb0;font-weight:550;margin-top:2px;font-size:12px}
#labTitle small{font-size:10.5px;color:#a5c7e6;background:rgba(36,58,88,.8);border:1px solid rgba(120,165,216,.26);padding:1px 7px;border-radius:99px;font-weight:650;letter-spacing:.3px}
#close{border-radius:50%;width:36px;min-height:36px;padding:0;background:rgba(31,47,70,.85);color:#d7e4f5;font-size:21px;font-weight:400;border:1px solid rgba(120,158,205,.2)}
#scroll{min-height:0;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:12px 14px 14px;touch-action:pan-y pinch-zoom;overscroll-behavior-y:contain}
.speedDock{background:linear-gradient(180deg,#121f33,#0e192a);border:1px solid rgba(114,154,205,.18);border-radius:16px;padding:8px;box-shadow:inset 0 1px 0 rgba(255,255,255,.04)}
nav{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px}
#shortcutsSub{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px}
#speedNote{padding:7px 3px 1px;color:#9cd2ff;font-size:11.5px}
nav button,#shortcutsSub button{background:#18273e;color:#c7dbf6;padding:0 2px;border:1px solid rgba(115,152,202,.18);font-size:13px;min-height:36px;border-radius:10px;font-weight:680}
nav button[aria-pressed=true],nav button[data-custom-speed][aria-pressed=true]{background:linear-gradient(135deg,#ff565c,#d72638);border-color:#ff9494;color:#fff;box-shadow:0 3px 12px rgba(227,53,59,.42)}
nav button[data-custom-speed][data-wait=true]{color:#ffda9e;background:#513a25;border-color:#af7f47}
#shortcutsSub button{background:rgba(24,39,62,.75);color:#b7cde8;min-height:34px;font-size:12.5px}
#chapter{padding:6px 3px 0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:#8fb0d1;font-size:11.5px}
#memBanner{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;margin-top:10px;padding:10px 12px;border-radius:15px;background:linear-gradient(135deg,rgba(25,58,64,.82),rgba(19,38,60,.88));border:1px solid rgba(102,216,174,.34);text-align:left;min-height:48px;box-shadow:0 4px 16px rgba(0,0,0,.22)}
#memBanner .mbL{min-width:0;flex:1}
#memBanner .mbTop{display:flex;align-items:center;gap:6px;font-size:11px;color:#96e3bf;font-weight:680}
#memBanner .mbTag{background:rgba(169,245,126,.16);border:1px solid rgba(169,245,126,.3);color:var(--a);padding:1px 7px;border-radius:99px;font-size:10.5px}
#memBanner .mbTxt{font-size:12.5px;color:#eef8f4;margin-top:3px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:550}
#memBanner .mbGo{flex:none;font-size:12px;color:var(--a);font-weight:700;padding:4px 8px;border-radius:8px;background:rgba(169,245,126,.12)}
#hubGrid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:11px}
.hubCard{position:relative;display:flex;flex-direction:column;align-items:flex-start;justify-content:space-between;gap:8px;padding:13px 12px 11px;min-height:132px;border-radius:18px;background:linear-gradient(160deg,#18273e 0%,#101c2e 100%);border:1px solid rgba(114,154,205,.18);text-align:left;white-space:normal;box-shadow:0 6px 18px rgba(0,0,0,.24),inset 0 1px 0 rgba(255,255,255,.05);overflow:hidden}
.hubCard:before{content:"";position:absolute;inset:0 0 auto 0;height:2px;opacity:.65;background:linear-gradient(90deg,transparent,var(--c,#7dc4ff),transparent)}
.hubCard[data-open-sec=battle]{--c:#ff7a6b;--cb:rgba(255,122,107,.16)}
.hubCard[data-open-sec=mon]{--c:#6ef0a6;--cb:rgba(110,240,166,.16)}
.hubCard[data-open-sec=bag]{--c:#ffd873;--cb:rgba(255,216,115,.16)}
.hubCard[data-open-sec=world]{--c:#7cc4ff;--cb:rgba(124,196,255,.16)}
.hubCard.on{border-color:rgba(130,232,158,.46);background:linear-gradient(160deg,#182f3a 0%,#101e2f 100%);box-shadow:0 8px 22px rgba(24,96,68,.26),inset 0 1px 0 rgba(169,245,126,.14)}
.hubTop{display:flex;align-items:center;justify-content:space-between;width:100%;gap:6px}
.hubIcBox{width:34px;height:34px;border-radius:11px;background:var(--cb);border:1px solid rgba(255,255,255,.08);display:inline-flex;align-items:center;justify-content:center;color:var(--c);flex:none}
.hubBadge{font-size:10.5px;padding:2px 7px;border-radius:99px;background:rgba(15,26,42,.75);border:1px solid rgba(114,154,205,.18);color:#9db4cf;font-weight:620;max-width:96px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.hubCard.on .hubBadge{background:rgba(169,245,126,.18);border-color:rgba(169,245,126,.35);color:var(--a)}
.hubTitle{font-size:14.5px;font-weight:720;color:#f5f9ff;line-height:1.25}
.hubDesc{font-size:11.5px;color:#8ba1bc;line-height:1.38;margin-top:2px}
.hubMem{width:100%;font-size:10.5px;color:#9de0c5;background:rgba(9,16,29,.78);border:1px solid rgba(102,216,174,.2);border-left:2px solid var(--c);border-radius:7px;padding:4px 7px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#secHeader{display:flex;align-items:center;gap:9px;margin-bottom:9px;padding-bottom:9px;border-bottom:1px solid rgba(114,154,205,.15)}
#secBack{min-height:34px;padding:0 11px;border-radius:10px;background:#17273d;border:1px solid rgba(114,154,205,.24);color:#dceaff;font-size:12.5px}
#secTitle{font-size:15.5px;font-weight:740;flex:1;color:#f6faff}
#secSubBadge{font-size:11px;color:var(--a);background:rgba(169,245,126,.14);border:1px solid rgba(169,245,126,.32);padding:2px 8px;border-radius:99px;font-weight:650}
#secMem{font-size:11.5px;color:#a5e4c9;background:linear-gradient(135deg,rgba(22,49,54,.78),rgba(16,33,50,.85));border:1px solid rgba(102,216,174,.28);border-left:3px solid var(--a2);border-radius:10px;padding:7px 10px;margin-bottom:10px;line-height:1.45}
.box,#blocked,.warning{padding:13px 14px;margin:10px 0;background:linear-gradient(180deg,rgba(23,37,58,.92),rgba(17,28,45,.96));border:1px solid rgba(114,154,205,.18);border-radius:17px;box-shadow:0 6px 18px rgba(0,0,0,.2),inset 0 1px 0 rgba(255,255,255,.04)}
.box:first-child{margin-top:2px}
#blocked p,#review p{margin-top:7px;font-size:13px;line-height:1.6}
#blocked p{color:var(--dim);margin-bottom:12px}
.seg{display:grid;grid-template-columns:repeat(4,1fr);border-radius:12px;background:var(--well);border:1px solid rgba(114,154,205,.18);padding:3px;margin-top:8px;gap:3px}
.seg.five{grid-template-columns:repeat(5,1fr)}
.seg button{background:transparent;color:#b2c6df;min-height:34px;border-radius:9px;padding:0 3px;font-size:12.5px;font-weight:620}
.seg button[aria-pressed=true],button.primary{color:#0c2212;background:linear-gradient(135deg,#b8f78b,#68e6a3);box-shadow:0 2px 10px rgba(120,235,148,.3)}
.selectWrap,#memberSelect{position:relative;margin-top:8px}
.selectWrap:after,#memberSelect:after{content:"⌄";position:absolute;right:12px;top:50%;transform:translateY(-56%);color:var(--a);font-size:17px;pointer-events:none}
select{width:100%;font-size:16px;border-radius:11px;border:1px solid rgba(114,154,205,.26);padding:0 32px 0 12px;background:var(--well);color:#f2f6fb;min-height:42px;text-overflow:ellipsis;transition:border-color .14s,box-shadow .14s}
select:focus,input:focus{border-color:rgba(169,245,126,.65);box-shadow:0 0 0 3px rgba(169,245,126,.14)}
.step{display:flex;align-items:center;justify-content:space-between;background:var(--well);border:1px solid rgba(114,154,205,.24);border-radius:11px;overflow:hidden}
.scale{font-size:13.5px;margin-top:10px}
.step button{font-size:19px;min-width:38px;min-height:38px;padding:0 6px;color:var(--a);background:none}
input#level{border:0;width:50px;font-size:17px;text-align:center;background:transparent;padding:1px;font-weight:720;-moz-appearance:textfield}
input[type=number]::-webkit-inner-spin-button,input[type=number]::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
#levelNote{padding-top:8px}
button.flat{color:var(--a);background:rgba(32,62,56,.78);border:1px solid rgba(110,224,164,.3);font-size:12px;padding:0 10px;min-height:34px;border-radius:9px}
button[role=switch]{position:relative;flex:none;width:48px;min-width:48px;height:28px;min-height:28px;padding:0;border-radius:99px;background:#24354c;border:1px solid rgba(120,158,205,.28);font-size:0;color:transparent;box-shadow:inset 0 2px 4px rgba(0,0,0,.35)}
button[role=switch]:after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#dbe7f6;box-shadow:0 2px 5px rgba(0,0,0,.38);transition:transform .18s cubic-bezier(.34,1.35,.64,1),background .15s}
button[role=switch][aria-checked=true]{background:linear-gradient(135deg,#a9f57e,#4be08f);border-color:#d4ffb5;box-shadow:0 0 12px rgba(105,235,148,.35)}
button[role=switch][aria-checked=true]:after{transform:translateX(20px);background:#fff}
button[role=switch][data-live=waiting]{background:linear-gradient(135deg,#355f94,#25446d);border-color:#6ea3e6}
button[role=switch][data-live=error]{background:linear-gradient(135deg,#a84936,#752e20);border-color:#f09a70}
.option{border-top:1px solid rgba(114,154,205,.12);padding:10px 0 0;margin-top:10px}
.option b{font-size:13.5px;font-weight:640;color:#eef5fe}
.option .sub{margin-top:2px;font-size:11.5px;color:#8399b4}
.subGroup{font-size:11px;font-weight:720;letter-spacing:.35px;color:#7cb2e6;margin:13px 0 -2px;padding:3px 9px;border-radius:99px;background:rgba(28,52,82,.55);border:1px solid rgba(114,165,220,.2);display:inline-flex;align-items:center}
#packGrid{display:flex;flex-direction:column;gap:7px;margin-top:10px}
.pkItem{display:flex;align-items:flex-start;gap:10px;padding:10px 11px;border-radius:13px;background:rgba(9,16,29,.8);border:1px solid rgba(114,154,205,.16);transition:border-color .15s,background .15s,box-shadow .15s}
.pkItem:has(input:checked){border-color:rgba(130,232,158,.48);background:linear-gradient(135deg,rgba(24,52,52,.78),rgba(14,29,42,.9));box-shadow:0 3px 12px rgba(34,116,78,.18)}
.pkItem input{display:block;width:20px;height:20px;flex:none;margin-top:1px;background:#192940;border:1.5px solid #58708f;border-radius:7px;transition:background .14s,border-color .14s}
.pkItem input:checked{background:linear-gradient(135deg,#b5f788,#5ce4a0);border-color:#d4ffb5}
.pkItem input:checked:after{display:block;content:"";width:5px;height:9px;border:2px solid #0b2412;border-width:0 2.2px 2.2px 0;transform:rotate(43deg);margin:2px 0 0 6px}
.pkText{min-width:0;flex:1}
.pkText b{display:block;font-size:13.5px;color:#f1f7ff;font-weight:650}
.pkText small{display:block;font-size:11.5px;color:#889eb9;margin-top:2px;line-height:1.4}
#runUnlockPack,#addMonBtn,#addBlocBtn{width:100%;margin-top:11px;min-height:44px;color:#0b2312;background:linear-gradient(135deg,#b6f788,#5ee6a0);font-weight:750;font-size:13.5px;box-shadow:0 6px 18px rgba(96,230,148,.26)}
#blocGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin-top:9px}
.blocItem{position:relative;display:flex;align-items:center;gap:8px;width:100%;min-width:0;padding:8px 9px;min-height:50px;border-radius:12px;background:rgba(9,16,29,.88);border:1.5px solid rgba(114,154,205,.18);text-align:left;justify-content:flex-start;opacity:.52;white-space:normal;overflow:hidden;transition:border-color .15s,background .15s,box-shadow .15s,opacity .15s,transform .12s}
.blocItem[aria-pressed=true]{opacity:1;border-color:var(--bc,#93f59b);background:linear-gradient(135deg,color-mix(in srgb,var(--bc,#93f59b) 26%,#142338),rgba(13,24,42,.96));box-shadow:0 0 0 1px color-mix(in srgb,var(--bc,#93f59b) 42%,transparent),0 4px 14px color-mix(in srgb,var(--bc,#93f59b) 30%,transparent)}
.blocDot{width:15px;height:15px;border-radius:4px;flex:none;box-shadow:0 0 8px rgba(0,0,0,.45),inset 0 1px 1px rgba(255,255,255,.5)}
.blocItem[aria-pressed=true] .blocDot{box-shadow:0 0 10px var(--bc,#93f59b),inset 0 1px 1px rgba(255,255,255,.65)}
.blocInfo{min-width:0;flex:1;line-height:1.25}
.blocInfo b{display:block;font-size:12.5px;color:#b8c8dc;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.blocItem[aria-pressed=true] .blocInfo b{color:#ffffff;font-weight:740}
.blocInfo small{display:block;font-size:10.5px;color:#748aa6;font-variant-numeric:tabular-nums;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.blocItem[aria-pressed=true] .blocInfo small{color:#d3e6f8}
.blocCnt{font-size:10.5px;font-weight:720;color:#8aa4c2;font-variant-numeric:tabular-nums;padding:2px 6px;border-radius:99px;background:rgba(15,28,48,.85);border:1px solid rgba(114,154,205,.22);flex:none}
.blocItem[aria-pressed=true] .blocCnt{color:#0a1826;background:var(--bc,#a9f57e);border-color:rgba(255,255,255,.5)}
#blocQtyRow{display:flex;flex-direction:column;gap:6px;margin-top:9px}
#blocQtyWrap{display:flex;align-items:center;gap:6px;background:var(--well);border:1px solid rgba(114,154,205,.24);border-radius:11px;padding:0 12px;min-height:42px}
#blocQtyWrap span{font-size:12.5px;color:var(--dim);font-weight:680;flex:none}
#blocQty{width:100%;min-width:0;font-size:16px;font-weight:720;background:transparent;color:#f6f9ff;font-variant-numeric:tabular-nums}
#blocPresets{margin-top:0;grid-template-columns:repeat(4,1fr)}
#blocPresets button{font-size:12px}
#blocPresets button[aria-pressed=true]{background:linear-gradient(135deg,#d8b4fe,#a78bfa);color:#1f0d38;box-shadow:0 2px 10px rgba(167,139,250,.32)}
#hatchRow{display:flex;align-items:center;justify-content:space-between;gap:10px}
#hatchReady{flex:none;color:#0b2312;background:linear-gradient(135deg,#b6f788,#5ee6a0);font-weight:740;min-height:36px;padding:0 13px;border-radius:10px;box-shadow:0 3px 12px rgba(96,230,148,.22)}
#fruitNote{margin-top:2px}
summary{border-top:1px solid rgba(114,154,205,.14);padding:10px 0 0;margin:10px 0 -2px;color:#c6d4e6;list-style:none;min-height:34px;font-size:13px}
summary::-webkit-details-marker{display:none}
.caret{font-size:19px;line-height:1;transition:transform .16s}
details[open] .caret{transform:rotate(180deg)}
#berries{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:10px}
#berries label{display:flex;align-items:center;gap:7px;font-size:12.5px;background:rgba(9,16,29,.82);border:1px solid rgba(114,154,205,.16);border-radius:11px;padding:6px 8px;min-height:45px;line-height:1.3}
#berries label:has(input:checked){border-color:rgba(130,232,158,.45);background:rgba(22,48,48,.75)}
#berries small{display:block;color:var(--dim);font-size:10.5px;font-variant-numeric:tabular-nums}
#berries input{display:block;width:18px;height:18px;flex:none;background:#1b2b42;border:1.5px solid #5e7491;margin:0;border-radius:6px}
#berries input:checked{background:linear-gradient(135deg,#b5f788,#5ce4a0);border-color:#d4ffb5}
#berries input:checked:after{display:block;content:"";width:4.5px;height:8.5px;border:2px solid #0c2512;border-width:0 2px 2px 0;transform:rotate(43deg);margin:2px 0 0 5.5px}
.note{padding:4px 2px 0;white-space:pre-line}
.warning{color:#ffe5c5;background:linear-gradient(180deg,#3b2d24,#2e231d);border-color:#6e533e}
.warning h2{color:#ffcb88}
#message{font-size:12.5px;color:#ffdda5;background:#392d25;border:1px solid #625039;border-radius:12px;padding:8px 10px;margin:0 14px 8px}
footer{flex:none;padding:10px 14px 13px;border-top:1px solid rgba(114,154,205,.14);background:rgba(9,15,26,.92)}
footer button{min-height:44px;font-size:14px}
footer button.primary{flex:1;font-weight:740}
#stop{color:#ffdcd1;background:linear-gradient(135deg,#4d2b24,#391f1a);border:1px solid rgba(240,138,112,.34)}
#identity{background:linear-gradient(135deg,rgba(21,54,52,.82),rgba(16,38,44,.88));border:1px solid rgba(94,230,168,.28);border-radius:14px;padding:10px 12px;margin:2px 0 10px;line-height:1.45}
#identity b{color:var(--a);font-size:13px}
#identity p{color:#e8f6f0;font-size:12.5px;margin:2px 0;overflow-wrap:anywhere}
#identity small{display:block;color:#9fc4b9;font-size:11px}
#result{padding:9px 11px;color:#bde5ff;background:rgba(19,44,70,.85);border:1px solid rgba(86,162,232,.3);font-size:12px;line-height:1.5;border-radius:12px;margin-top:9px}
#undo{width:100%;margin:8px 0 4px;color:#dcdbf9;background:#242e47;border:1px solid rgba(130,145,196,.28)}
#start{background:linear-gradient(135deg,#ffd08a,#f5a855);color:#341a04}
#notice{color:#9aaec7;font-size:11px;margin-top:9px;text-align:center;opacity:.85}
#undoInfo{margin-top:4px}
#linkState{font-size:11.5px;color:#98afc9;padding:2px 7px;border-radius:99px;background:rgba(15,26,42,.7);border:1px solid rgba(114,154,205,.16)}
#linkState[data-state=error]{color:#ffbb8f;border-color:rgba(240,154,112,.35)}
#linkState[data-state=ready]{color:var(--a);border-color:rgba(169,245,126,.35)}
#legendHits,#roamHits,#raidHits{white-space:pre-line;color:#b8ddff;line-height:1.5;margin-top:8px;font-size:12px}
#hits{white-space:pre-line;border-radius:11px;background:var(--well);border:1px solid rgba(114,154,205,.14);padding:8px 10px;color:#bfd5ee;font-size:11.5px;margin-top:8px;line-height:1.48}
#roamHits,#raidHits{border-radius:10px;padding:7px 10px;background:var(--well)}
#raidHits{color:#c6f794;background:#173329;border:1px solid rgba(130,232,158,.28)}
#roamHits[data-state=ok]{color:#c6f794;background:#173329}
#roamHits[data-state=warn]{color:#ffcf9f;background:#392b22}
#hits[data-state=error]{color:#ffd0a0;background:#382a22}
#reviewWild{white-space:pre-line}
#balance{color:var(--gold);font-size:12.5px;font-weight:650;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;text-align:right}
#shardBalance,#reviewShards{color:var(--cyan);font-size:12.5px;font-weight:650;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;text-align:right}
#wallet h2,#shardBox h2{flex:none}
#money,#shards{border:1px solid rgba(114,154,205,.24);background:var(--well);color:#f6f9ff;margin:8px 0 0;padding:9px 12px;min-height:42px;width:100%;font-size:16px;line-height:1.35;border-radius:11px;font-variant-numeric:tabular-nums;transition:border-color .14s,box-shadow .14s}
#money::placeholder,#shards::placeholder{color:#788fa9;font-size:13.5px}
#money[aria-invalid=true],#shards[aria-invalid=true]{border-color:#ffb883}
#cashTip,#shardTip{margin-top:7px;overflow-wrap:anywhere}
#moneyFields:has(#money[aria-invalid=true]) + #cashTip,#shardFields:has(#shards[aria-invalid=true]) + #shardTip{color:#ffbe8f}
#presets,#shardPresets{margin-top:6px}
#presets button[aria-pressed=true]{background:linear-gradient(135deg,#ffe28a,#f5b942);color:#2d1e04;box-shadow:0 2px 10px rgba(255,216,115,.28)}
#shardPresets button[aria-pressed=true]{background:linear-gradient(135deg,#8ff0ea,#4cd2cc);color:#062a2c;box-shadow:0 2px 10px rgba(123,232,226,.28)}
#presets button,#shardPresets button{font-size:12px}
#wildHelp{margin-top:7px;font-size:11.5px;color:#7e95b0}
#linkState[data-state=partial]{color:#ffd288}
#hits[data-state=partial]{color:#ffe1ad;background:#382b21}
#launcher svg,#launcher span{pointer-events:none}
#readNote{padding:6px 4px 8px}
#memberSearch{width:100%;font-size:16px;margin:8px 0 0;border:1px solid rgba(114,154,205,.24);border-radius:11px;padding:9px 11px;background:var(--well)}
#pages{margin-top:7px}#pages button{font-size:12px}#pageText{color:var(--dim)}
#holdTools{width:100%;min-height:44px;justify-content:space-between;border:1px solid rgba(110,224,164,.38);background:linear-gradient(135deg,#1b3832,#142830);color:var(--a);margin:0 0 10px}
#holdTools small{font-size:11.5px;font-weight:500;color:#b2d4c8}
#holdNote{padding:1px 3px 8px;font-size:13px;color:#d3e4ee}
#koHits{margin-top:6px;color:#9fc5e0;font-size:11.5px}
#unlockNote,#addMonNote,#blocNote,#hatchNote,#envStatusNote{margin-top:9px;padding:8px 10px;border-radius:10px;background:rgba(16,38,60,.75);border:1px solid rgba(102,175,240,.24);color:#c2e4ff;font-size:12px;line-height:1.48}
#addMonSearchWrap{position:relative;margin-top:9px}
#addMonSearchWrap .srchIc{position:absolute;left:11px;top:50%;transform:translateY(-50%);color:#7892b0;pointer-events:none;display:inline-flex}
#addMonSearch{width:100%;font-size:16px;border:1px solid rgba(114,154,205,.26);border-radius:11px;padding:9px 34px 9px 33px;background:var(--well);color:#f6f9ff;transition:border-color .14s,box-shadow .14s}
#addMonSearch::placeholder{color:#788fa9}
#addMonClear{position:absolute;right:5px;top:50%;transform:translateY(-50%);min-height:28px;width:28px;padding:0;background:rgba(36,54,78,.7);color:#b2c7e0;font-size:16px;border-radius:8px}
#addMonList{display:flex;flex-direction:column;gap:4px;margin-top:6px;max-height:164px;overflow:auto;overscroll-behavior:contain;padding:5px;background:var(--well);border:1px solid rgba(114,154,205,.24);border-radius:12px}
#addMonList button{min-height:34px;justify-content:flex-start;padding:0 10px;border-radius:8px;background:#162438;color:#e5eef9;font-size:13px;text-align:left;font-weight:580}
#addMonList button[aria-pressed=true]{background:linear-gradient(135deg,#b5f788,#5ce4a0);color:#0b2312;font-weight:700}
#addMonRow{display:grid;grid-template-columns:1.15fr .85fr;gap:7px;margin-top:8px}
#addMonShinySeg{margin-top:0;grid-template-columns:1fr 1fr}
#addMonShinySeg button[data-add-shiny="1"][aria-pressed=true]{background:linear-gradient(135deg,#ffe27a,#f5a623);color:#2d1a02;box-shadow:0 2px 10px rgba(255,204,77,.34)}
#addMonLvWrap{display:flex;align-items:center;gap:5px;background:var(--well);border:1px solid rgba(114,154,205,.22);border-radius:12px;padding:0 10px;min-height:42px}
#addMonLvWrap span{font-size:12px;color:var(--dim);font-weight:700;flex:none}
#addMonLevel{width:100%;min-width:0;text-align:center;font-size:16px;font-weight:740;background:transparent;color:#f4f9ff}
.envLabel{margin-top:11px;font-size:12px;color:#99b1cc;font-weight:650;letter-spacing:.2px}
@media(max-width:360px){.box{padding:11px}.hubCard{padding:11px 10px;min-height:118px}.scale,.sub{font-size:11.5px}.step button{min-width:33px}#berries label{font-size:12px}}
@media(max-height:500px){header{padding:8px 14px}footer{padding:7px 14px}h1{font-size:16px}footer button{min-height:40px}#status{margin:0}}
@media(orientation:landscape) and (max-height:540px){
  #launcher{min-height:36px;min-width:56px;padding:0 10px 0 8px;font-size:12px}
  #cover{padding:max(6px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(6px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left))}
  #card{width:min(520px,94vw);border-radius:18px}
  #scroll{padding:9px 12px 11px}
  .hubCard{min-height:106px;padding:10px 11px}
}
@media (min-width:640px) and (pointer:fine){
  #cover{padding:20px}
  #card{width:min(464px,100%);max-height:min(860px,100%);border-radius:24px}
  #scroll{padding-inline:17px;scrollbar-width:thin;scrollbar-color:#3b516e transparent}
  header,footer{padding-inline:19px}
  #launcher{right:18px;min-height:42px;min-width:74px}
  button:not(:disabled):hover,summary:hover{filter:brightness(1.1)}
  .hubCard:hover{transform:translateY(-1.5px);border-color:rgba(140,185,235,.38)}
  #pick,#money,#shards,#memberSearch,#addMonSearch,#addMonPick,#envWeather{font-size:14px}
  #level,#money,#pick{font-variant-numeric:tabular-nums}
  #hits,#legendHits,#roamHits,#koHits{overflow-wrap:anywhere}
}
</style>
<button type="button" id="launcher" aria-label="打开原档编辑器，长按暂停辅助" aria-expanded="false" aria-keyshortcuts="Alt+Shift+P" title="打开面板 · Alt + Shift + P，长按暂停或恢复">
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true"><path d="M4 19v-4M10 19v-8M16 19V7M12 7h4v4M21 19V4"/></svg><span id="bubble">原档</span>
</button>
<div id="cover" hidden>
 <section id="card" role="dialog" aria-labelledby="labTitle" aria-modal="true">
  <header>
   <div>
    <h1 id="labTitle"><span class="brandIc" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><path d="M3 12h6m6 0h6"/><circle cx="12" cy="12" r="3"/></svg></span>原档编辑器 <small>1.1.9</small></h1>
    <p id="status" role="status">正在读取进度…</p>
   </div>
   <button id="close" aria-label="收起原档编辑器" type="button">×</button>
  </header>
  <div id="scroll">
   <div id="main">
    <button id="holdTools" hidden><span id="holdName">暂停辅助</span><small id="holdHint">查看详情或进化</small></button>
    <p class="sub" id="holdNote" hidden>辅助已暂停。可以关闭面板，正常查看详情或进化。回到冒险后点浮钮，再点“恢复辅助”。</p>
    <div id="viewHome">
     <div class="speedDock">
      <nav id="shortcuts" aria-label="游戏倍速控制">
       <button id="slow">×1</button><button id="fast">×3</button><button id="sp5" data-custom-speed="5" aria-label="冒险五倍速" aria-pressed="false">×5</button><button id="sp8" data-custom-speed="8" aria-label="冒险八倍速" aria-pressed="false">×8</button><button id="sp10" data-custom-speed="10" aria-label="冒险十倍速" aria-pressed="false">×10</button>
      </nav>
      <div id="shortcutsSub" aria-label="游戏快捷操作"><button id="map">🗺 选关</button><button id="skip">⏭ 跳过剧情</button></div>
      <p class="sub" role="status" id="speedNote" hidden></p>
      <p class="sub" id="chapter"></p>
     </div>
     <button id="memBanner" type="button" hidden>
      <div class="mbL">
       <div class="mbTop"><span>上次修改</span><span class="mbTag" id="memLastSec"></span></div>
       <div class="mbTxt" id="memLastText"></div>
      </div>
      <span class="mbGo">前往 ›</span>
     </button>
     <div id="result" role="status" hidden></div>
     <div id="blocked" hidden><h2 id="blockedTitle">还不能编辑原档</h2><p id="blockedMsg"></p><button id="retry">重新读取</button></div>
     <div id="hubGrid">
      <button type="button" class="hubCard" id="card-battle" data-open-sec="battle">
       <div class="hubTop">
        <span class="hubIcBox" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg></span>
        <span class="hubBadge" id="badge-battle">未开启</span>
       </div>
       <div><div class="hubTitle">战斗与挂机</div><div class="hubDesc">一击 · 野外/徘徊/传说/团体战 100% · 推图</div></div>
       <div class="hubMem" id="mem-battle" hidden></div>
      </button>
      <button type="button" class="hubCard" id="card-mon" data-open-sec="mon">
       <div class="hubTop">
        <span class="hubIcBox" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h6m6 0h6"/><circle cx="12" cy="12" r="2.8"/></svg></span>
        <span class="hubBadge" id="badge-mon">入库 · 等级</span>
       </div>
       <div><div class="hubTitle">精灵与养成</div><div class="hubDesc">添加精灵（闪/普）· 调等级 · 培育屋秒孵</div></div>
       <div class="hubMem" id="mem-mon" hidden></div>
      </button>
      <button type="button" class="hubCard" id="card-bag" data-open-sec="bag">
       <div class="hubTop">
        <span class="hubIcBox" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9h12l-1.5 11h-9L6 9Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/></svg></span>
        <span class="hubBadge" id="badge-bag">碎片 · 金币</span>
       </div>
       <div><div class="hubTitle">资源与背包</div><div class="hubDesc">碎片/金币 · 宝可方块 · 无限树果 · 撤销</div></div>
       <div class="hubMem" id="mem-bag" hidden></div>
      </button>
      <button type="button" class="hubCard" id="card-world" data-open-sec="world">
       <div class="hubTop">
        <span class="hubIcBox" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9 16.2 7.8"/></svg></span>
        <span class="hubBadge" id="badge-world">收集 · 环境</span>
       </div>
       <div><div class="hubTitle">任务与环境</div><div class="hubDesc">收集解锁整合包 · 现象群体 · 昼夜天气</div></div>
       <div class="hubMem" id="mem-world" hidden></div>
      </button>
     </div>
     <button id="editSave" type="button" hidden><span>碎片、金币、等级与树果</span><small>读档与撤销 ›</small></button>
     <p class="note" id="notice">全部开关与修改均免刷新实时生效 · 请留意云同步与游戏规则</p>
    </div>

    <div id="secHeader" hidden>
     <button id="secBack" type="button">‹ 总览</button>
     <h2 id="secTitle"></h2>
     <span id="secSubBadge" hidden></span>
    </div>
    <div id="secMem" hidden></div>
    <p id="readNote" class="sub" role="status" hidden></p>

    <div id="sec-battle" class="secPane" hidden>
     <div class="box">
      <div class="row"><h2>挂机与推图</h2><span class="sub">即点即生效</span></div>
      <div class="row option">
       <div><b>一击必杀</b><p class="sub">敌方首次扣血时直接击倒，保留投球与结算</p></div>
       <button id="ko" role="switch" aria-label="一击必杀" aria-checked="false">已关闭</button>
      </div>
      <p class="sub" id="koHits" aria-live="polite" hidden></p>
      <div class="row option">
       <div><b>自动下一关</b><p class="sub">自动跳过徽章/过场与图鉴卡，新地区自动全图循环</p></div>
       <button id="advance" role="switch" aria-label="自动下一关" aria-checked="false">已关闭</button>
      </div>
      <div class="row option">
       <div><b>后台持续推图</b><p class="sub">Chrome 切标签/最小化保持 ×8 不断连（iOS 切出系统会挂起）</p></div>
       <button id="bgRun" role="switch" aria-label="后台持续推图" aria-checked="false">已关闭</button>
      </div>
      <div class="row option">
       <div><b>解除队伍多只 Mega 限制</b><p class="sub">允许同一队伍同时出战多只超级进化（最多 6 只，重启自动记忆保队）</p></div>
       <button id="multiMega" role="switch" aria-label="解除队伍多只Mega限制" aria-checked="false">已关闭</button>
      </div>
     </div>
     <div class="box" id="odds">
      <div class="row"><h2>必闪与 100% 必捕</h2><span id="linkState">本标签页</span></div>
      <div class="subGroup">普通野外</div>
      <div class="row option">
       <div><b>普通野外必闪</b><p class="sub">从下一场野生遭遇开始生效</p></div>
       <button id="shiny" role="switch" aria-label="普通野外必闪" aria-checked="false">已关闭</button>
      </div>
      <div class="row option">
       <div><b>普通野外必捕 100%</b><p class="sub">普通野生遭遇投球概率拉满 100%</p></div>
       <button id="catchAll" role="switch" aria-label="普通野外必捕" aria-checked="false">已关闭</button>
      </div>
      <p class="sub" id="wildHelp">请在游戏内开启捕捉并留出仓位。</p>
      <div id="hits" hidden role="status"></div>
      <div class="subGroup">徘徊精灵（游走神兽）</div>
      <div class="row option">
       <div><b>徘徊精灵必闪</b><p class="sub">游走神兽出场自动变为异色闪光并录入图鉴</p></div>
       <button id="roamShiny" role="switch" aria-label="徘徊精灵必闪" aria-checked="false">已关闭</button>
      </div>
      <div class="row option">
       <div><b>徘徊精灵必捕 100%</b><p class="sub">游走神兽投球捕捉率拉满 100%</p></div>
       <button id="roamCatch" role="switch" aria-label="徘徊精灵必捕" aria-checked="false">已关闭</button>
      </div>
      <p class="sub" id="roamHits" role="status" hidden>未开启</p>
      <div class="subGroup">传说副本 · 世界首领 &amp; 异色团体战</div>
      <div class="row option">
       <div><b>传说副本 / 世界首领必闪</b><p class="sub">传说副本首领与世界首领（如阿尔宙斯）必出闪光</p></div>
       <button id="legendShiny" role="switch" aria-label="传说副本与世界首领必闪" aria-checked="false">已关闭</button>
      </div>
      <div class="row option">
       <div><b>传说副本 / 世界首领必捕 100%</b><p class="sub">传说首领与世界首领（如阿尔宙斯）100% 一球必捕</p></div>
       <button id="legend" role="switch" aria-label="传说副本与世界首领必捕" aria-checked="false">已关闭</button>
      </div>
      <p id="legendHits" class="sub" role="status" hidden></p>
      <div class="row option">
       <div><b>异色团体战必捕 100%</b><p class="sub">团体战直接就绪大师球保底，首球 100% 捕获</p></div>
       <button id="raidCatch" role="switch" aria-label="异色团体战必捕" aria-checked="false">已关闭</button>
      </div>
      <p id="raidHits" class="sub" role="status" hidden></p>
     </div>
    </div>

    <div id="sec-mon" class="secPane" hidden>
     <div class="box" id="addMonBox">
      <div class="row"><h2>添加精灵</h2><span class="sub">免刷新直接入库</span></div>
      <p class="sub">支持搜索普通、闪光、超级进化及全特殊形态（如 南瓜精 小尺寸/特大尺寸、超级喷火龙、黄花花蓓蓓）。</p>
      <div id="addMonSearchWrap">
       <span class="srchIc" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></span>
       <input type="text" id="addMonSearch" enterkeyhint="search" aria-label="输入中文名、形态或编号查找精灵" placeholder="打字查找：中文名 / 形态 / 超级 / 编号（如 南瓜精 / 小尺寸 / 超级喷火龙）" autocomplete="off" spellcheck="false">
       <button type="button" id="addMonClear" aria-label="清空搜索" hidden>×</button>
      </div>
      <div id="addMonList" role="listbox" aria-label="搜索结果" hidden></div>
      <div class="selectWrap" id="addMonSelect"><select id="addMonPick" aria-label="选择要添加的精灵"></select></div>
      <div id="addMonRow">
       <div class="seg" id="addMonShinySeg" role="group" aria-label="选择普通或闪光">
        <button type="button" data-add-shiny="0" aria-pressed="true">普通</button><button type="button" data-add-shiny="1" aria-pressed="false">★ 闪光</button>
       </div>
       <div id="addMonLvWrap"><span>Lv.</span><input id="addMonLevel" type="number" min="1" max="100" step="1" value="100" inputmode="numeric" aria-label="添加精灵等级"></div>
      </div>
      <button id="addMonBtn" type="button">立即添加到当前仓库</button>
      <p class="sub" id="addMonNote" role="status" hidden></p>
     </div>
     <div class="box" id="hatchBox">
      <div id="hatchRow">
       <div><h2>培育屋蛋立即就绪</h2><p class="sub">玛纳菲 / 霏欧纳 / 燃烧虫等孵化中的蛋立刻可点开</p></div>
       <button id="hatchReady" type="button">立即就绪</button>
      </div>
      <p class="sub" id="hatchNote" role="status" hidden></p>
     </div>
     <div class="box" id="levelBox">
      <div class="row"><h2>调整等级</h2><span id="count"></span></div>
      <div class="seg" id="range" role="group" aria-label="等级修改范围">
       <button data-mode="off">不改</button><button data-mode="team">出战队</button><button data-mode="one">单只</button><button data-mode="all">全部</button>
      </div>
      <div id="one" hidden>
       <input type="search" id="memberSearch" aria-label="搜索成员" placeholder="搜索中文名、编号、闪光或昵称" autocomplete="off">
       <div id="memberSelect"><select id="pick" aria-label="选择成员"></select></div>
       <div id="pages" class="row" hidden><button id="pageBack">上一页</button><small id="pageText"></small><button id="pageNext">下一页</button></div>
      </div>
      <div id="lev" hidden>
       <div class="row scale"><span>目标等级</span><div class="step"><button id="minus" aria-label="减一级">−</button><input id="level" type="number" min="1" max="100" step="1" inputmode="numeric" aria-label="目标等级"><button id="plus" aria-label="加一级">+</button></div><button class="flat" id="max">100 级</button></div>
       <p id="levelNote" class="sub"></p>
      </div>
     </div>
    </div>

    <div id="sec-bag" class="secPane" hidden>
     <aside id="identity" hidden><b id="identityName">本机队伍</b><p id="members"></p><small>所有数值修改均免刷新实时生效，支持一键撤销。</small></aside>
     <div class="box" id="shardBox">
      <div class="row"><h2>自定义碎片</h2><span id="shardBalance"></span></div>
      <div id="shardFields">
       <input id="shards" type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" spellcheck="false" aria-label="背包碎片目标总数" aria-describedby="shardTip" placeholder="输入目标总数，留空不改">
       <div class="seg" id="shardPresets" role="group" aria-label="碎片目标总数快捷设置">
        <button id="shardClear">不改</button><button id="shard1k">1,000</button><button id="shard10k">1 万</button><button id="shard100k">10 万</button>
       </div>
      </div>
      <p class="sub" id="shardTip" role="status"></p>
     </div>
     <div class="box" id="wallet">
      <div class="row"><h2>自定义金币</h2><span id="balance"></span></div>
      <div id="moneyFields">
       <input id="money" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" aria-label="金币目标余额" aria-describedby="cashTip" placeholder="输入目标余额，留空不改">
       <div class="seg" id="presets" role="group" aria-label="金币目标余额快捷设置">
        <button id="cashClear">不改</button><button id="cash10">10 万</button><button id="cash100">100 万</button><button id="cash1000">1000 万</button>
       </div>
      </div>
      <p class="sub" id="cashTip"></p>
     </div>
     <div class="box" id="blocBox">
      <div class="row">
       <div><h2>添加宝可方块</h2><p class="sub">选择颜色与数量，免刷新实时添加到背包</p></div>
       <button class="flat" id="blocAll" type="button">全选 6 种</button>
      </div>
      <div id="blocGrid"></div>
      <div id="blocQtyRow">
       <div id="blocQtyWrap"><span>数量 +</span><input id="blocQty" type="number" min="1" max="99999" step="1" value="50" inputmode="numeric" aria-label="添加宝可方块数量"></div>
       <div class="seg" id="blocPresets" role="group" aria-label="宝可方块数量快捷档位">
        <button type="button" data-bqty="10">+10</button><button type="button" data-bqty="50" aria-pressed="true">+50</button><button type="button" data-bqty="100">+100</button><button type="button" data-bqty="999">+999</button>
       </div>
      </div>
      <button id="addBlocBtn" type="button">立即添加所选方块（6 种 × 50）</button>
      <p class="sub" id="blocNote" role="status" hidden></p>
     </div>
     <div class="box" id="fruitBox">
      <div class="row">
       <div><h2>无限树果</h2><p class="sub" id="fruitNote">库存自动补至至少 9,999 颗</p></div>
       <button class="flat" id="allFruit">全选 12 种</button>
      </div>
      <details id="fruitDetail">
       <summary><span id="fruitCount">按种类选择</span><span class="caret" aria-hidden="true">⌄</span></summary>
       <div id="berries"></div>
      </details>
     </div>
     <button id="undo" hidden>撤销上次修改</button>
     <p class="note" id="undoInfo" hidden></p>
    </div>

    <div id="sec-world" class="secPane" hidden>
     <div class="box" id="unlockBox">
      <div class="row"><h2>收集与解锁整合包</h2><button class="flat" id="pkAll" type="button">全选 5 项</button></div>
      <p class="sub">按需勾选要补齐的项目，点底部按钮一次完成（保留原版图鉴与属性前置）。</p>
      <div id="packGrid">
       <label class="pkItem"><input type="checkbox" id="pkUnlock" checked><div class="pkText"><b>当前地区收集与解锁道具</b><small>断牙×10 · 细胞×100 · 灵魂×108 · 光明/黑暗石 · 现形镜 · 4卡带 · 惩戒之壶 · 三宝珠 · 全化石</small></div></label>
       <label class="pkItem"><input type="checkbox" id="pkQuests" checked><div class="pkText"><b>全地区收集与计数任务</b><small>玛纳菲 20 蛋 · 哲尔尼亚斯 50 蛋 · 亚克诺姆 1,000 训练家 · 伊裴尔塔尔 30,000 击倒 · 酋雷姆/胡帕/盖诺赛克特精英</small></div></label>
       <label class="pkItem"><input type="checkbox" id="pkDoors"><div class="pkText"><b>开启 6 扇传说石碑门</b><small>三神柱 · 雷吉奇卡斯 · 凯路迪欧 · 土地云</small></div></label>
       <label class="pkItem"><input type="checkbox" id="pkEvo"><div class="pkText"><b>补齐 29 种进化与掉落道具 ×10</b><small>全套进化石 · 连接绳 · 鳞片 · 香袋 · 泡沫奶油等</small></div></label>
       <label class="pkItem"><input type="checkbox" id="pkMega"><div class="pkText"><b>补齐全部 Mega 进化石（普通 / 异色 / 传说）</b><small>42 颗普通 + 42 颗异色超级石 + 8 只传说超级进化（普通与异色全解锁入库，不重复发放）</small></div></label>
      </div>
      <button id="runUnlockPack" type="button">一键执行所选解锁（已选 2 项）</button>
      <p class="sub" id="unlockNote" role="status" hidden></p>
     </div>
     <div class="box" id="envBox">
      <div class="row"><h2>遭遇与环境控制</h2><span class="sub">随时可切回自动</span></div>
      <div class="row option">
       <div><b>现象 / 群体战 100%</b><p class="sub">合众现象怪（差不多娃娃/电飞鼠/地鼠/三猴）与卡洛斯群体战（小碎钻）必出</p></div>
       <button id="boostRare" role="switch" aria-label="现象群体战必出" aria-checked="false">已关闭</button>
      </div>
      <div class="row option">
       <div><b>手机横屏全视野适配</b><p class="sub">横屏自动紧凑顶栏与侧栏，完整显示 6 只出战、战斗框与倍速栏</p></div>
       <button id="landFix" role="switch" aria-label="手机横屏全视野适配" aria-checked="true">已开启</button>
      </div>
      <div class="envLabel">昼夜强制</div>
      <div class="seg" id="envDay" role="group" aria-label="昼夜控制">
       <button data-day="">自动</button><button data-day="morning">清晨</button><button data-day="day">白天</button><button data-day="night">夜晚</button>
      </div>
      <div class="envLabel">天气强制（燃烧虫烈日 / 黏美龙下雨 / 天气怪）</div>
      <div class="selectWrap"><select id="envWeather" aria-label="天气强制">
       <option value="">自动（跟随游戏实时天气）</option>
       <option value="clear">晴朗（无天气）</option>
       <option value="rain">下雨 🌧️</option>
       <option value="storm">雷暴 ⛈️</option>
       <option value="sun">烈日 🔆</option>
       <option value="snow">下雪 ❄️</option>
       <option value="blizzard">暴风雪 🌨️</option>
       <option value="fog">大雾 🌫️</option>
       <option value="sand">沙暴 🌪️</option>
       <option value="ash">火山灰 🌋</option>
       <option value="gale">狂风 🌬️</option>
       <option value="breeze">微风 🍃</option>
      </select></div>
      <div class="envLabel">季节强制（四季鹿等形态）</div>
      <div class="seg five" id="envSeason" role="group" aria-label="季节控制">
       <button data-season="">自动</button><button data-season="spring">春</button><button data-season="summer">夏</button><button data-season="autumn">秋</button><button data-season="winter">冬</button>
      </div>
      <p class="sub" id="envStatusNote" role="status" hidden></p>
     </div>
    </div>
   </div>
   <div id="review" hidden>
    <div class="box">
     <h2>确认这次修改</h2>
     <p id="reviewShards" hidden></p><p id="reviewMoney"></p><p id="reviewLevels"></p><p id="reviewFruit"></p><p id="reviewWild"></p><p id="reviewNext"></p>
    </div>
    <div class="warning">
     <h2 id="riskTitle">将覆盖本机原档</h2>
     <p id="riskBody">修改判定、改档或自动代玩可能导致清档或封号。登录后游戏可能上传修改，也可能用云端进度覆盖本机数据。</p>
     <p id="riskAction">确认后页面会刷新。仅保留上次修改字段的旧值，不能恢复云端存档或解除处罚。</p>
    </div>
    <p class="note" id="rNote"></p>
   </div>
  </div>
  <div id="message" role="alert" hidden></div>
  <footer id="actions"><button id="stop" hidden>全部停止</button><button class="primary" id="apply" hidden>查看修改</button></footer>
  <footer id="check" hidden><button id="back">返回</button><button class="primary" id="start">确认覆盖原档</button></footer>
 </section>
</div>`;

function mount() {
  const host = document.createElement('div');
  const root = host.attachShadow({mode:'closed'});
  root.innerHTML = PANEL; // 固定模板，游戏数据只通过 textContent 填入
  function syncHostParent() {
    const parent = document.fullscreenElement || document.webkitFullscreenElement || document.documentElement;
    if (parent && host.parentNode !== parent) parent.append(host);
  }
  syncHostParent();
  document.addEventListener('fullscreenchange', syncHostParent);
  document.addEventListener('webkitfullscreenchange', syncHostParent);
  // 手机端横屏缩小版网页端全页面协调适配：仅在横屏矮屏（max-height: 540px）生效，桌面端与竖屏零影响。
  const LANDSCAPE_CSS = [
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  html[data-pc-land="1"] { --topbar-h: 36px !important; }',
    '  html[data-pc-land="1"] #app {',
    '    display: grid !important;',
    '    grid-template-columns: 158px minmax(0, 1fr) !important;',
    '    gap: 8px !important;',
    '    padding: 0 max(8px, env(safe-area-inset-right)) 0 max(8px, env(safe-area-inset-left)) !important;',
    '  }',
    '  html[data-pc-land="1"] .topbar {',
    '    box-sizing: border-box !important;',
    '    height: var(--topbar-h) !important;',
    '    gap: 5px !important;',
    '    margin: 0 calc(-1 * max(8px, env(safe-area-inset-right))) 0 calc(-1 * max(8px, env(safe-area-inset-left))) !important;',
    '    padding: 0 max(10px, env(safe-area-inset-right)) 0 max(10px, env(safe-area-inset-left)) !important;',
    '  }',
    '  html[data-pc-land="1"] .topbar > * { zoom: 0.70 !important; }',
    '  html[data-pc-land="1"] .side {',
    '    margin-left: 0 !important;',
    '    padding: 5px 5px !important;',
    '    gap: 4px !important;',
    '    height: calc(100vh - var(--topbar-h)) !important;',
    '    height: calc(100dvh - var(--topbar-h)) !important;',
    '    border-right: 1px solid var(--line) !important;',
    '  }',
    '  html[data-pc-land="1"] .side-chap.adv-trigger { padding: 5px 6px !important; gap: 3px !important; }',
    '  html[data-pc-land="1"] .side-chap-top { gap: 5px !important; }',
    '  html[data-pc-land="1"] .side-chap .ac-bdg { width: 26px !important; height: 26px !important; border-radius: 6px !important; }',
    '  html[data-pc-land="1"] .side-chap .ac-star { font-size: 15px !important; }',
    '  html[data-pc-land="1"] .side-chap .ac-t small { font-size: 9.5px !important; line-height: 1.15 !important; }',
    '  html[data-pc-land="1"] .side-chap .ac-t b { font-size: 12px !important; line-height: 1.15 !important; }',
    '  html[data-pc-land="1"] .side-gauge { height: 4px !important; margin: 0 2px !important; }',
    '  html[data-pc-land="1"] .side-chap-foot { font-size: 9.5px !important; gap: 3px !important; padding: 0 2px !important; white-space: nowrap !important; }',
    '  html[data-pc-land="1"] .side-chap-foot > * { white-space: nowrap !important; }',
    '  html[data-pc-land="1"] .side-nav { gap: 2px !important; }',
    '  html[data-pc-land="1"] .side-nav button { height: 28px !important; padding: 0 6px !important; gap: 5px !important; font-size: 12px !important; white-space: nowrap !important; }',
    '  html[data-pc-land="1"] .side-nav .l { font-size: 12.5px !important; line-height: 1.15 !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; }',
    '  html[data-pc-land="1"] .side-nav .ic { width: 20px !important; height: 20px !important; overflow: visible !important; display: flex !important; align-items: center !important; justify-content: center !important; flex: none !important; }',
    '  html[data-pc-land="1"] .side-nav .ic img { width: 18px !important; height: 18px !important; max-width: 18px !important; max-height: 18px !important; object-fit: contain !important; margin: 0 !important; }',
    '  html[data-pc-land="1"] .side-nav .ic svg { width: 16px !important; height: 16px !important; }',
    '  html[data-pc-land="1"] .side-nav .bdg, html[data-pc-land="1"] .side-nav .badge { min-width: 17px !important; height: 17px !important; font-size: 10px !important; padding: 0 4px !important; }',
    '  html[data-pc-land="1"] .toasts { top: 4px !important; gap: 4px !important; max-width: 64vw !important; }',
    '  html[data-pc-land="1"] .toast { padding: 4px 10px !important; gap: 6px !important; font-size: 11.5px !important; border-radius: 8px !important; }',
    '  html[data-pc-land="1"] .toast.reward { padding: 4px 10px !important; border-width: 2px !important; box-shadow: inset 0 0 0 1.5px #a9c1e8, 0 4px 14px #0006 !important; font-size: 12px !important; line-height: 1.2 !important; max-width: 62vw !important; }',
    '  html[data-pc-land="1"] .toast-ic { width: 20px !important; height: 18px !important; }',
    '  html[data-pc-land="1"] .toast-ic img, html[data-pc-land="1"] .toast img { max-width: 18px !important; max-height: 18px !important; width: auto !important; height: auto !important; object-fit: contain !important; }',
    '  html[data-pc-land="1"] #app > main { padding-top: 4px !important; padding-bottom: max(4px, env(safe-area-inset-bottom)) !important; }',
    '  html[data-pc-land="1"] #screen-adventure > .adv-main { min-height: 0 !important; display: flex !important; flex-direction: column !important; }',
    '  html[data-pc-land="1"] #screen-adventure > .zone-panel { zoom: 0.66 !important; gap: 8px !important; }',
    '  html[data-pc-land="1"] .tl-rail { padding: 0 7px !important; gap: 5px !important; margin-bottom: 4px !important; min-height: 22px !important; }',
    '  html[data-pc-land="1"] .tl-rail .tl-zone { width: 54px !important; font-size: 10.5px !important; }',
    '  html[data-pc-land="1"] .tl-rail .tl-count { font-size: 10.5px !important; min-width: 28px !important; }',
    '  html[data-pc-land="1"] .tl-rail .timeline { padding: 1px 10px !important; }',
    '  html[data-pc-land="1"] #screen-adventure .arena {',
    '    --k: 1.25 !important;',
    '    --ks: 1.05 !important;',
    '    --kt: 1.25 !important;',
    '    aspect-ratio: auto !important;',
    '    height: calc(100vh - var(--topbar-h) - 82px - env(safe-area-inset-bottom, 0px)) !important;',
    '    height: calc(100dvh - var(--topbar-h) - 82px - env(safe-area-inset-bottom, 0px)) !important;',
    '    max-height: calc(100dvh - var(--topbar-h) - 82px - env(safe-area-inset-bottom, 0px)) !important;',
    '    min-height: 195px !important;',
    '    border-width: 2px !important;',
    '  }',
    '  html[data-pc-land="1"] .arena .scene-bar { top: 4px !important; left: 5px !important; font-size: 10px !important; }',
    '  html[data-pc-land="1"] .arena .team-rail { left: 4px !important; top: 5px !important; bottom: 5px !important; gap: 2.5px !important; }',
    '  html[data-pc-land="1"] .arena .tr-row { padding-bottom: 4px !important; border-radius: 6px !important; border-width: 1.5px !important; }',
    '  html[data-pc-land="1"] .arena .tr-lv { font-size: 8.5px !important; margin-top: -6px !important; }',
    '  html[data-pc-land="1"] .arena .enemy-hud { min-width: 112px !important; padding: 3px 7px !important; right: 5px !important; top: 4px !important; border-width: 2px !important; border-radius: 7px 3px !important; }',
    '  html[data-pc-land="1"] .arena .enemy-hud .row { gap: 4px !important; margin-bottom: 2px !important; }',
    '  html[data-pc-land="1"] .arena .enemy-hud .row b { font-size: 11px !important; }',
    '  html[data-pc-land="1"] .arena .enemy-hud .hp { height: 6px !important; }',
    '  html[data-pc-land="1"] .arena .buff-stack { right: 4px !important; bottom: 34px !important; gap: 2px !important; }',
    '  html[data-pc-land="1"] .arena .buff-pill { padding: 1px 2px !important; font-size: 8.5px !important; line-height: 8.5px !important; }',
    '  html[data-pc-land="1"] .arena .buff-pill img { width: 18px !important; height: 18px !important; margin: -3px -2px -2px !important; }',
    '  html[data-pc-land="1"] .arena .ally:nth-child(1), html[data-pc-land="1"] .arena .ally:nth-child(3), html[data-pc-land="1"] .arena .enemy { bottom: 20% !important; }',
    '  html[data-pc-land="1"] .arena .ally:nth-child(2) { bottom: 16% !important; }',
    '  html[data-pc-land="1"] .arena .mini-lv { font-size: 9px !important; }',
    '  html[data-pc-land="1"] .arena .adv-controls .chk { font-size: 9.5px !important; gap: 2px !important; }',
    '  html[data-pc-land="1"] .arena .adv-controls .chk input { width: 11px !important; height: 11px !important; }',
    '  html[data-pc-land="1"] .vs-face.tr-face { --s: 62 !important; }',
    '  html[data-pc-land="1"] .vs-card { margin-top: -46px !important; gap: 3px !important; }',
    '  html[data-pc-land="1"] .vs-name { font-size: 12.5px !important; }',
    '  html[data-pc-land="1"] .vs-text { font-size: 28px !important; }',
    '  html[data-pc-land="1"] .arena .battle-log, html[data-pc-land="1"] .arena.pc-has-speeds .battle-log {',
    '    left: calc(var(--tile, 34px) + 10px) !important;',
    '    right: 192px !important;',
    '    bottom: 5px !important;',
    '    min-height: 24px !important;',
    '    padding: 3px 8px !important;',
    '    font-size: 11.5px !important;',
    '    line-height: 1.25 !important;',
    '    border-width: 2px !important;',
    '    border-radius: 7px !important;',
    '    box-shadow: inset 0 0 0 1.5px #a9c1e8 !important;',
    '  }',
    '  html[data-pc-land="1"] .arena .adv-controls { right: 5px !important; bottom: 5px !important; top: auto !important; padding: 2px 3px !important; gap: 2px !important; border-radius: 8px !important; }',
    '  html[data-pc-land="1"] #speed-btns[data-pc-has-speeds] > button { padding: 2px 4px !important; font-size: 10px !important; min-height: 22px !important; }',
    '  html[data-pc-land="1"] #screen-adventure .news-feed { height: 44px !important; min-height: 44px !important; max-height: 44px !important; margin-top: 4px !important; padding: 2px 6px !important; zoom: 0.78 !important; }',
    '  html[data-pc-land="1"] #app > main > .screen:not(#screen-adventure) { zoom: 0.68 !important; --topbar-h: 53px !important; }',
    '  html[data-pc-land="1"] #team-slots.team-slots { grid-template-columns: repeat(6, minmax(0, 1fr)) !important; gap: 8px !important; padding: 10px !important; }',
    '  html[data-pc-land="1"] #team-slots .slot { padding: 5px 5px 6px !important; }',
    '  html[data-pc-land="1"] #team-slots .slot .w { zoom: 0.80 !important; }',
    '  html[data-pc-land="1"] #team-slots .slot .name { font-size: 13px !important; margin-top: 2px !important; }',
    '  html[data-pc-land="1"] #team-slots .slot .lv { font-size: 11px !important; }',
    '  html[data-pc-land="1"] #team-slots .slot-types { top: 4px !important; left: 4px !important; gap: 2px !important; }',
    '  html[data-pc-land="1"] #team-slots .slot-types .type.sm { font-size: 8.5px !important; line-height: 12px !important; padding: 0 4px !important; }',
    '  html[data-pc-land="1"] .team-mini { zoom: 1 !important; top: var(--topbar-h) !important; padding: 4px 6px !important; gap: 6px !important; grid-template-columns: repeat(6, minmax(0, 1fr)) !important; box-sizing: border-box !important; }',
    '  html[data-pc-land="1"] .team-mini .slot { aspect-ratio: auto !important; width: 100% !important; height: 58px !important; min-height: 58px !important; max-height: 58px !important; padding: 2px 4px 4px !important; justify-content: flex-end !important; align-items: center !important; border-radius: 7px 7px 7px 14px !important; box-sizing: border-box !important; }',
    '  html[data-pc-land="1"] .team-mini .slot .w { flex: 1 1 0 !important; min-height: 0 !important; width: 100% !important; margin: 0 !important; zoom: 0.44 !important; display: flex !important; align-items: center !important; justify-content: center !important; overflow: hidden !important; }',
    '  html[data-pc-land="1"] .team-mini .slot .w .sprbox { height: 78px !important; width: 100% !important; display: flex !important; align-items: center !important; justify-content: center !important; }',
    '  html[data-pc-land="1"] .team-mini .slot .lv { font-size: 9.5px !important; line-height: 1.1 !important; flex: none !important; margin-top: 0 !important; }',
    '  html[data-pc-land="1"] .team-mini .slot .xpbar { flex: none !important; height: 3px !important; margin-top: 2px !important; }',
    '  html[data-pc-land="1"] .team-mini .slot .name { display: none !important; }',
    '  html[data-pc-land="1"] #app > main > .screen:not(#screen-adventure) .pc-sticky { top: calc(var(--topbar-h) + var(--mini-h, 0px) / 0.68) !important; margin-top: 10px !important; }',
    '  html[data-pc-land="1"] .sf-pan { max-height: calc(72dvh / 0.68) !important; }',
    '  html[data-pc-land="1"] .pc-filters input[type=search], html[data-pc-land="1"] .fr-form input { font-size: 16px !important; }',
    '  html[data-pc-land="1"] .pen-top { grid-template-columns: 260px minmax(0, 1fr) 250px !important; gap: 10px !important; padding: 10px !important; }',
    '  html[data-pc-land="1"] .pen-scene { grid-column: auto !important; order: 0 !important; min-height: 240px !important; height: auto !important; }',
    '  html[data-pc-land="1"] .pen-mini { zoom: 1 !important; padding: 3px 6px !important; gap: 10px !important; box-sizing: border-box !important; }',
    '  html[data-pc-land="1"] .pen-mini .pen-list { zoom: 0.50 !important; gap: 5px !important; }',
    '  html[data-pc-land="1"] #screen-casino .cs-main { max-width: none !important; }',
    '  html[data-pc-land="1"] #screen-casino[data-tab=shop] .cs-tabs { width: 100% !important; max-width: none !important; }',
    '  html[data-pc-land="1"] #screen-casino .cs-scene, html[data-pc-land="1"] #screen-casino .cs-shop { min-height: 0 !important; height: calc((100dvh - 38px) / 0.68 - 84px) !important; }',
    '  html[data-pc-land="1"] #screen-casino .cs-lever { height: 240px !important; margin-top: 60px !important; }',
    '  html[data-pc-land="1"] .ug-bays { grid-template-columns: 1fr 1fr !important; gap: 10px !important; }',
    '  html[data-pc-land="1"] .ug-scene { aspect-ratio: 710 / 185 !important; }',
    '  html[data-pc-land="1"] .ug-big > * { zoom: 0.72 !important; }',
    '  html[data-pc-land="1"] #map-root .pg-cols { grid-template-columns: minmax(260px, 340px) minmax(0, 1fr) !important; gap: 12px !important; }',
    '  html[data-pc-land="1"] #map-root .mp-det { height: auto !important; min-height: 0 !important; }',
    '  html[data-pc-land="1"] #map-root .map-body:not(.pg-narrow) .pg-cols > .pg-info { top: calc(var(--topbar-h) + 8px) !important; }',
    '  html[data-pc-land="1"] .mp-hero { height: 124px !important; }',
    '  html[data-pc-land="1"] .ot-grid { max-height: calc(64dvh / 0.68) !important; }',
    '  html[data-pc-land="1"] .ot-gdd { max-height: calc(58dvh / 0.68) !important; }',
    '  html[data-pc-land="1"] .mk-sell { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important; gap: 12px !important; }',
    '  html[data-pc-land="1"] .mk-pc { max-height: calc(66dvh / 0.68) !important; }',
    '  html[data-pc-land="1"] .raid-scroll { max-height: calc(66dvh / 0.68) !important; }',
    '  html[data-pc-land="1"] #raid-root > .rh-pn > .pg-info.rh-pane { max-width: 720px !important; }',
    '  html[data-pc-land="1"] #modal-root > .modal { zoom: 0.72 !important; max-height: calc((100dvh - 16px) / 0.72) !important; max-width: calc((100vw - 32px) / 0.72) !important; }',
    '  html[data-pc-land="1"] #modal-root > .modal.gd-modal, html[data-pc-land="1"] #modal-root > .modal.gd-modal.opt-modal { height: calc((100dvh - 16px) / 0.72) !important; width: min(1080px, calc((100vw - 32px) / 0.72)) !important; }',
    '  html[data-pc-land="1"] #modal-root > .modal.gd-modal.gd-tip-modal { height: auto !important; }',
    '  html[data-pc-land="1"] #modal-root > .modal.dexcard-modal .modal-body { max-height: calc((100dvh - 16px) / 0.72) !important; }',
    '  html[data-pc-land="1"] #modal-root > .modal .gt-stage { min-height: 150px !important; }',
    '  html[data-pc-land="1"] #modal-root > .modal .ug-back .modal-body { max-height: calc((100dvh - 64px) / 0.72) !important; }',
    '  html[data-pc-land="1"] #evt-pick .evt-pick { zoom: 0.66 !important; max-height: calc((100dvh - 14px) / 0.66) !important; width: min(920px, calc((100vw - 24px) / 0.66)) !important; }',
    '  html[data-pc-land="1"] #evt-pick .team-slots:not(.duo) { grid-template-columns: repeat(6, minmax(0, 1fr)) !important; gap: 8px !important; padding: 10px !important; }',
    '  html[data-pc-land="1"] #evt-pick .slot { min-height: 120px !important; }',
    '  html[data-pc-land="1"] .mvd-root .mvd { zoom: 0.74 !important; height: calc(100dvh / 0.74) !important; }',
    '}',
    '@media (orientation: landscape) and (max-height: 540px) and (min-width: 720px) {',
    '  html[data-pc-land="1"] #screen-adventure.active { display: grid !important; grid-template-columns: minmax(0, 1fr) 172px !important; column-gap: 8px !important; align-items: stretch !important; }',
    '  html[data-pc-land="1"] #screen-adventure > .adv-main { grid-column: 1 !important; grid-row: 1 !important; }',
    '  html[data-pc-land="1"] #screen-adventure > .adv-side { grid-column: 1 !important; grid-row: 2 !important; }',
    '  html[data-pc-land="1"] #screen-adventure > .zone-panel { grid-column: 2 !important; grid-row: 1 / span 2 !important; margin-top: 0 !important; height: calc((100dvh - var(--topbar-h) - 10px - env(safe-area-inset-bottom, 0px)) / 0.66) !important; overflow: hidden !important; contain: none !important; display: flex !important; flex-direction: column !important; }',
    '  html[data-pc-land="1"] #screen-adventure .zone-list { flex: 1 !important; min-height: 0 !important; display: flex !important; flex-direction: column !important; overflow: hidden !important; }',
    '  html[data-pc-land="1"] #screen-adventure .zone-scroll { flex: 1 !important; min-height: 0 !important; align-content: start !important; overflow-y: auto !important; overscroll-behavior: contain !important; padding-right: 4px !important; }',
    '}'
  ].join('\n');
  function applyLandscapeFix(on, persist = true) {
    landscapeFixOn = !!on;
    if (persist) {
      try { local?.setItem(LANDSCAPE_KEY, landscapeFixOn ? '1' : '0'); } catch {}
    }
    try {
      let st = document.getElementById('pc-landscape-style');
      if (!st) {
        st = document.createElement('style');
        st.id = 'pc-landscape-style';
        st.textContent = LANDSCAPE_CSS;
        (document.head || document.documentElement)?.appendChild(st);
      }
      if (landscapeFixOn) document.documentElement?.setAttribute('data-pc-land', '1');
      else document.documentElement?.removeAttribute('data-pc-land');
    } catch {}
  }
  try { landscapeFixOn = local?.getItem(LANDSCAPE_KEY) !== '0'; } catch { landscapeFixOn = true; }
  applyLandscapeFix(landscapeFixOn, false);
  const el = id => root.getElementById(id);
  const launcher = el('launcher'), cover = el('cover');
  const show = (id,yes) => {const n=el(id);if(n&&n.hidden!==!yes)n.hidden=!yes;};
  const label = (id,s) => {const n=el(id);if(n&&n.textContent!==s)n.textContent=s;};
  const warn = (s='') => {label('message',s); show('message',!!s);};
  const bind = (id,fn) => el(id)?.addEventListener('click',fn);
  const disabled = (id,yes) => {const n=el(id);if(n&&n.disabled!==!!yes)n.disabled=!!yes;};
  let wasGuest=false, undoRecord=null, note='';
  let revision=0,reading=false,blocked=false,menuOpen=false,activeSec='';
  const SEC_TITLES=Object.freeze({battle:'战斗与挂机',mon:'精灵与养成',bag:'资源与背包',world:'任务与环境'});
  const PACK_KEYS=Object.freeze(['unlock','quests','doors','evo','mega']);
  const PACK_IDS=Object.freeze({unlock:'pkUnlock',quests:'pkQuests',doors:'pkDoors',evo:'pkEvo',mega:'pkMega'});
  const defaultMem=()=>({lastSec:'',lastText:'',lastAt:0,sec:{},pack:{unlock:true,quests:true,doors:false,evo:false,mega:false}});
  function loadMem(){
    try{
      const rawMem=local?.getItem(MEMORY_KEY);
      if(!rawMem)return defaultMem();
      const d=parseRaw(rawMem);
      if(!obj(d))return defaultMem();
      return {
        lastSec:typeof d.lastSec==='string'&&own(SEC_TITLES,d.lastSec)?d.lastSec:'',
        lastText:typeof d.lastText==='string'?d.lastText:'',
        lastAt:Number.isFinite(d.lastAt)?d.lastAt:0,
        sec:obj(d.sec)?d.sec:{},
        pack:obj(d.pack)?{unlock:d.pack.unlock!==false,quests:d.pack.quests!==false,doors:!!d.pack.doors,evo:!!d.pack.evo,mega:!!d.pack.mega}:defaultMem().pack
      };
    }catch{return defaultMem();}
  }
  let mem=loadMem();
  function saveMem(){try{local?.setItem(MEMORY_KEY,jsonKey(mem));}catch{}}
  function fmtAgo(ts){
    if(!ts)return '';
    const diff=Math.max(0,Math.floor((Date.now()-ts)/1000));
    if(diff<60)return '刚刚';
    if(diff<3600)return Math.floor(diff/60)+'分钟前';
    if(diff<86400)return Math.floor(diff/3600)+'小时前';
    return Math.floor(diff/86400)+'天前';
  }
  function recordMem(sec,text){
    if(!own(SEC_TITLES,sec)||!text)return;
    const at=Date.now();
    mem.lastSec=sec;mem.lastText=text;mem.lastAt=at;
    mem.sec[sec]={text,at};
    saveMem();
    syncHubUI();
  }
  function syncHubUI(){
    // 1. 顶部上次修改快捷记忆条
    const hasLast=!!(mem.lastSec&&mem.lastText);
    show('memBanner',hasLast);
    if(hasLast){
      label('memLastSec',SEC_TITLES[mem.lastSec]+(mem.lastAt?' · '+fmtAgo(mem.lastAt):''));
      label('memLastText',mem.lastText);
    }
    // 2. 四大模块卡片的实时状态角标与上次修改摘要
    const battleCount=(opts.ko?1:0)+(opts.shiny?1:0)+(opts.catchAll?1:0)+(opts.roamShiny?1:0)+(opts.roamCatch?1:0)+(opts.legendShiny?1:0)+(opts.legend?1:0)+(raidCatchOn?1:0)+(advanceOn()?1:0)+(bgRun?1:0)+(multiMegaOn?1:0);
    const cardB=el('card-battle');
    if(cardB)cardB.classList.toggle('on',battleCount>0);
    label('badge-battle',battleCount?'已开 '+battleCount+' 项':'未开启');
    const cardM=el('card-mon');
    const eggN=Array.isArray(gameTable?.Game?.S?.pension?.eggs)?gameTable.Game.S.pension.eggs.length:0;
    if(cardM)cardM.classList.toggle('on',eggN>0);
    label('badge-mon',eggN?eggN+' 颗蛋待孵':'入库 · 等级');
    const cardBag=el('card-bag');
    if(cardBag)cardBag.classList.toggle('on',opts.keys.length>0);
    label('badge-bag',opts.keys.length?'树果 '+opts.keys.length+' 种':'碎片 · 金币');
    const envTags=[];
    if(boostRareOn)envTags.push('必出');
    if(gameTable?.DAYTIME?.forced)envTags.push({morning:'清晨',day:'白天',night:'夜晚'}[gameTable.DAYTIME.forced]||'昼夜');
    if(gameTable?.WEATHER?.forced)envTags.push('天气');
    if(forcedSeason)envTags.push({spring:'春',summer:'夏',autumn:'秋',winter:'冬'}[forcedSeason]||'季');
    const cardW=el('card-world');
    if(cardW)cardW.classList.toggle('on',envTags.length>0);
    label('badge-world',envTags.length?envTags.join(' · '):'收集 · 环境');
    for(const k of Object.keys(SEC_TITLES)){
      const m=mem.sec?.[k];
      show('mem-'+k,!!m?.text);
      if(m?.text)label('mem-'+k,'上次：'+m.text);
    }
    // 3. 当前子页内嵌记忆条
    if(activeSec){
      const m=mem.sec?.[activeSec];
      show('secMem',!!m?.text);
      if(m?.text)label('secMem','🕒 上次在此修改：'+m.text+(m.at?'（'+fmtAgo(m.at)+'）':''));
      const subBadge=activeSec==='battle'?(battleCount?'已开 '+battleCount+' 项':''):activeSec==='world'&&envTags.length?envTags.join(' · '):'';
      show('secSubBadge',!!subBadge);
      if(subBadge)label('secSubBadge',subBadge);
    }
  }
  function openSection(sec){
    activeSec=own(SEC_TITLES,sec)?sec:'';
    show('viewHome',!activeSec);
    show('secHeader',!!activeSec);
    for(const k of Object.keys(SEC_TITLES))show('sec-'+k,activeSec===k);
    if(activeSec){
      label('secTitle',SEC_TITLES[activeSec]);
      if(activeSec==='mon')fillAddMonPicker();
      if(activeSec==='bag')syncBlocUI();
      if(activeSec==='world'){syncPackUI();syncEnvUI();}
      if((activeSec==='mon'||activeSec==='bag')&&!initial&&!reading)readEditor();
    }else{
      show('secMem',false);show('readNote',false);
    }
    const needApply=(activeSec==='mon'||activeSec==='bag')&&!!initial;
    show('apply',needApply);
    show('stop',hasAnyActiveTool());
    show('actions',needApply||hasAnyActiveTool());
    syncHubUI();
    try{el('scroll').scrollTop=0;}catch{}
  }
  // 首帧先画可关闭、可停止的面板；异步结果必须仍属于本次打开。
  function afterPaint(fn){
    if(typeof window.requestAnimationFrame==='function')window.requestAnimationFrame(()=>setTimeout(fn,0));
    else setTimeout(fn,0);
  }
  function rosterBatch(reader){
    const began=clock();
    let part=reader.next(),batches=1;
    while(!part.done&&batches<5&&clock()-began<4){part=reader.next();batches++;}
    return part;
  }
  function cancelRead(){
    revision++;reading=false;show('readNote',false);
  }
  const pressed = (b,yes) => {const v=String(!!yes);if(b.getAttribute('aria-pressed')!==v)b.setAttribute('aria-pressed',v);};
  const segments = [...root.querySelectorAll('[data-mode]')];
  const picker = el('pick'), field = el('level');
  const boxes = new Map();
  const wallet=el('money');
  const amounts=[['cashClear',null],['cash10',100000],['cash100',1000000],['cash1000',10000000]];
  const shardInput=el('shards');
  const shardAmounts=[['shardClear',null],['shard1k',1000],['shard10k',10000],['shard100k',100000]];
  function moneyTarget(){
    if(!initial||!hasCash(initial))return null;
    const target=readCash(wallet.value);
    return target===initial.save.money?null:target;
  }
  function shardTarget(){
    if(!initial)return null;
    const current=shardCount(initial);
    if(!cashOK(current))return null;
    const target=readCash(shardInput.value);
    return target===current?null:target;
  }
  let initial = null, mode = 'off', pending = null, loading = false, advance = false, shiny = false, catchAll = false, roamShiny = false, roamCatch = false, legend=false, legendShiny=false, ko=false;
  let tapEpoch=0, lastFocus, positioned = false, drag = null, dragged = false;
  const chosen = () => FKEYS.filter(k => boxes.get(k)?.checked);
  const raw = () => {try{flushPendingGameSave();}catch{} return local?.getItem(SAVE);};
  const readyTeam = v => v.active.length > 0 && v.active.every(k => v.roster.has(k));
  const errors = e => warn(e.message || '操作未完成，请重试。');
  const elem = (tag,txt) => {const n=document.createElement(tag); if (txt!=null) n.textContent=txt; return n;};
  const pair = (x,y) => x.length === y.length && x.every(k=>y.includes(k));
  const selection = () => targets(initial,mode,picker.value);
  const wildWanted=()=>opts.shiny||opts.catchAll||opts.roamShiny||opts.roamCatch||opts.legend||opts.legendShiny||opts.ko;
  const advanceOn=()=>!!(liveAdvance||opts.advance);
  const running=()=>!!(advanceOn()||bgRun||raidCatchOn||multiMegaOn||opts.keys.length||wildWanted()||pace.selected());
  const envActive=()=>!!(boostRareOn||gameTable?.DAYTIME?.forced||gameTable?.WEATHER?.forced||forcedSeason);
  const hasAnyActiveTool=()=>!!(running()||envActive());
  const bgHidden=()=>!!(document.hidden&&!bgRun);
  const canLive=()=>!!(gameTable?.Game?.S&&Array.isArray(gameTable.Game.S.mons));
  function sameAccountGuestSync(state){
    if(!opts.a||!state||(state==='off')===opts.guest)return true;
    const s=gameTable?.Game?.S;
    if(s&&opts.a.owner&&matchesOwner(s,opts.a.owner,true)){
      opts={...opts,guest:(state==='off')};
      persistLiveOptions();
      return true;
    }
    return false;
  }
  function syncInitialAfterLiveMutation(refreshMonPicker=false){
    if(!initial||!canLive())return;
    try{
      initial=readLiveRoster(gameTable.Game.S);
      label('count','共 '+initial.roster.size+' 只');
      if(refreshMonPicker){
        resetPicker();
        if(mode==='one')fillPicker();
      }
      if(activeSec==='mon'||activeSec==='bag')refresh();
    }catch{}
  }
  let liveUndo=null,anchorCacheKey='',anchorCacheVal=null;
  function liveAnchorFromGame(){
    const s=gameTable?.Game?.S;
    if(!s||!Array.isArray(s.mons)||!s.mons.length)return null;
    const mons=s.mons,len=mons.length;
    const key=len+':'+(mons[0]?.uid||'')+':'+(mons[len-1]?.uid||'');
    if(key===anchorCacheKey&&anchorCacheVal)return anchorCacheVal;
    // 单遍 O(N) 维护字典序最小的 6 项，避免大仓库每次全表 sort + map 分配上万个临时数组。
    const top=[];
    for(let i=0;i<len;i++){
      const m=mons[i];
      if(!m||!idOK(m.uid)||!idOK(m.id))continue;
      const u=String(m.uid);
      if(top.length<6||u<top[top.length-1][0]){
        const pair=[u,String(m.id)];
        let j=top.length-1;
        while(j>=0&&u<top[j][0])j--;
        top.splice(j+1,0,pair);
        if(top.length>6)top.pop();
      }
    }
    if(!top.length)return null;
    anchorCacheKey=key;
    anchorCacheVal={owner:ownerMarks({save:s}),ids:top};
    return anchorCacheVal;
  }
  function saveLivePrefs(speedOverride){
    try{
      const s=gameTable?.Game?.S;
      const prev=loadSavedPrefs();
      const owner=s?ownerMarks({save:s}):(opts.a?.owner||prev?.owner||null);
      const sp=speedOverride!==undefined?speedOverride:(pace.targetSpeed()||resumeFive?.mult||0);
      const next={
        v:1,
        owner,
        guest:guest(document),
        ko:!!opts.ko,
        advance:advanceOn(),
        bgRun:!!bgRun,
        shiny:!!opts.shiny,
        catchAll:!!opts.catchAll,
        roamShiny:!!opts.roamShiny,
        roamCatch:!!opts.roamCatch,
        legendShiny:!!opts.legendShiny,
        legend:!!opts.legend,
        raidCatch:!!raidCatchOn,
        multiMega:!!multiMegaOn,
        speed:CUSTOM_SPEEDS.includes(Number(sp))?Number(sp):0,
        boostRare:!!boostRareOn,
        day:gameTable?.DAYTIME?.forced||'',
        weather:gameTable?.WEATHER?.forced||'',
        season:forcedSeason||'',
        keys:fruitList(opts.keys||[])
      };
      if(hasAnySavedPref(next))local?.setItem(PREFS_KEY,jsonKey(next));
      else local?.removeItem(PREFS_KEY);
    }catch{}
  }
  function persistLiveOptions(){
    try{
      if(!opts.keys.length&&!opts.advance&&!wildWanted()){
        session?.removeItem(OPTIONS);
      }else if(opts.a){
        session?.setItem(OPTIONS,jsonKey(opts));
      }
    }catch{}
    saveLivePrefs();
  }
  function syncLiveWild(){
    try{wild?.stop?.();}catch{}
    wild=null;
    if(wildWanted()&&gameTable){
      wild=armWild(opts,document,pace,gameTable);
      if(manual||!checkScene())wild.idle(true);
      else try{wild.checkLink();}catch{}
    }
    ensurePulse();
  }
  const SWITCH_NAMES=Object.freeze({ko:'一击必杀',shiny:'普通野外必闪',catchAll:'普通野外必捕',roamShiny:'徘徊精灵必闪',roamCatch:'徘徊精灵必捕 100%',legend:'传说/世界首领必捕',legendShiny:'传说/世界首领必闪'});
  function toggleLiveSwitch(key){
    let stateOn=false;
    if(key==='ko'){ko=!ko;stateOn=ko;}
    if(key==='shiny'){shiny=!shiny;stateOn=shiny;}
    if(key==='catchAll'){catchAll=!catchAll;stateOn=catchAll;}
    if(key==='roamShiny'){roamShiny=!roamShiny;stateOn=roamShiny;}
    if(key==='roamCatch'){roamCatch=!roamCatch;stateOn=roamCatch;}
    if(key==='legend'){legend=!legend;stateOn=legend;}
    if(key==='legendShiny'){legendShiny=!legendShiny;stateOn=legendShiny;}
    bootError='';warn('');
    if(!canLive()){refresh();return;}
    const a=opts.a||liveAnchorFromGame();
    if(!a){refresh();return;}
    opts={v:12,a,keys:opts.keys||[],advance:advanceOn(),guest:guest(document),shiny,catchAll,roamShiny,roamCatch,legend,legendShiny,ko};
    persistLiveOptions();
    syncLiveWild();
    if(initial)refresh();
    else switches();
    show('stop',running()||boostRareOn);show('holdTools',!manual&&running());show('actions',(activeSec==='mon'||activeSec==='bag')&&!!initial||running()||boostRareOn);
    recordMem('battle',(stateOn?'开启 ':'关闭 ')+(SWITCH_NAMES[key]||key));
    mark();
  }
  function refreshGameUI(){
    try{gameTable?.Game?.save?.({force:true});}catch{}
    try{gameTable?.App?.refreshHeader?.();}catch{}
    try{gameTable?.App?.refresh?.();}catch{}
    try{gameTable?.Screens?.adventure?.refreshTeam?.();}catch{}
  }
  let lastStatus='';
  function statusWild() {
    const state=wildWanted()?(wild?.state||'waiting'):'off';
    const t=wild?.tally, out=wild?.local;
    // 收起时只确定浮钮文案，面板里的说明、计数、样式在打开时一次更新。
    if(cover.hidden){
      if(state==='off')return '原档';
      if(state==='error')return '未接入';
      if(state==='partial')return '部分可用';
      if(state==='waiting')return '连接中';
      if(opts.ko&&!opts.shiny&&!opts.catchAll)return '一击';
      if(out?.extra&&!opts.shiny&&!opts.catchAll)return opts.roamShiny||opts.roamCatch?'徘徊':opts.legend||opts.legendShiny?'传说':'原档';
      if(out&&(out.shiny||out.catchAll)){
        if((opts.shiny&&out.seen>0&&out.bright===0)||(opts.catchAll&&out.failed>0))return '请核对';
        if(opts.catchAll&&out.wonAtBall&&out.wonAtBall===out.throws)return '野外';
        if((!opts.shiny||out.seen>0)&&(!opts.catchAll||out.native>0))return '野外';
        if(opts.catchAll&&!out.throws)return '待投球';
        return (!out.shiny||out.shiny.kind==='ready')&&(!out.catchAll||out.catchAll.kind==='ready')?'野外':'待验证';
      }
      return (!opts.shiny||t?.wild>0)&&(!opts.catchAll||t?.wildcatch>0)?'野外':'待触发';
    }
    const hit=out?.ko;
    label('koHits',ko!==!!opts.ko?'确认设置并刷新后'+(ko?'开启':'关闭')+'。':
      !opts.ko?'仅本机冒险，保留游戏投球与结算。':
      state==='error'?wild?.note||'未接入':quiet&&fieldStopped?'弹窗期间已暂停':
      hit?(hit.text+' · 本页触发 '+hit.hits+' 次'+(hit.last?' · 最近 '+hit.last:'')):'等待冒险载入');
    const rows=[];
    const labels={off:'本标签页',waiting:'连接中',ready:'待触发',partial:'部分可用',error:'未生效'};
    let title=labels[state],bubble=state==='error'?'未接入':state==='partial'?'部分可用':state==='waiting'?'连接中':'待触发';
    const legends=opts.legend||opts.legendShiny;
    const roamEnabled=!!(opts.roamShiny||opts.roamCatch||opts.catchAll||opts.legend);
    show('roamHits',roamEnabled);
    const roamTags=[opts.roamShiny?'必闪':'',(opts.roamCatch||opts.catchAll||opts.legend)?'必捕 100%':''].filter(Boolean).join(' + ');
    let roamText=!roamEnabled?'未开启':out?.roamNote||
      (state==='error'?wild?.note:out?'徘徊（'+roamTags+'）· 等待游走神兽出现':state==='waiting'?'等待游戏载入':'当前版本未接入徘徊战斗');
    if(roamEnabled&&out?.lastRoam&&out.lastRoam!==out.roamNote)roamText+='\n上一场 · '+out.lastRoam;
    if(!!(roamShiny||roamCatch||catchAll||legend)!==roamEnabled)roamText+='\n确认设置后'+(roamEnabled?'关闭':'启用')+'徘徊辅助';
    if(el('roamHits').textContent!==roamText){
      label('roamHits',roamText);
      const latest=roamText.split('\n')[0];
      el('roamHits').setAttribute('data-state',latest.includes('已核对入库')||latest.includes('闪光已确认')?'ok':
        /未捕获|未投球|无法|未核对|未接入|已满|跳过|未确认/.test(latest)?'warn':'idle');
    }
    show('raidHits',raidCatchOn);
    if(raidCatchOn)label('raidHits','异色团体战 · 大师球保底已就绪（首球 100% 捕获）');
    show('legendHits',!!(legends||opts.catchAll));
    if(!legends&&opts.catchAll)label('legendHits','传说副本必捕需单独开启。');
    if(legends){
      const lines=[opts.legend?'传说必捕已选中':'传说必捕未开启',out?.legendNote||(state==='error'?wild?.note:'等待传说首领')];
      if(out?.lastLegend&&out.lastLegend!==out.legendNote)lines.push('上一场 · '+out.lastLegend);
      label('legendHits',lines.filter(Boolean).join('\n'));
    }
    if((out?.extra||out?.ko)&&!opts.shiny&&!opts.catchAll){
      title='野外关闭';bubble='原档';
    }else if(out && (out.shiny||out.catchAll)&&state!=='off') {
      const flags=[out.shiny,out.catchAll].filter(Boolean);
      rows.push(...flags.map(x=>x.text));
      if(opts.shiny)rows.push(out.seen?'新遭遇 '+out.seen+' 场，其中闪光 '+out.bright+' 场。':'从下一场普通野外战斗开始记录。');
      if(opts.catchAll) {
        rows.push('实际投球 '+out.throws+' · 直接捕获 '+out.native+' · 核实补收 '+out.stored);
        if(out.throws&&(out.fallback?.catchAll||out.adjusted))
          rows.push('调至 100% 的投球 '+out.adjusted+' 次，其中成功 '+out.rateWon+' 次');
        if(out.inputs)rows.push('单球参数或抽取值调整 '+out.inputs+' 次');
        if(out.shakes)rows.push('摇球判定调整 '+out.shakes+' 次，其中成功 '+out.shakeWon+' 次');
        if(out.ballNote)rows.push(out.ballNote);
        if(out.lastMiss&&!out.ballNote.includes('未直接捕获'))rows.push(out.lastMiss);
        rows.push('免投球结算 '+out.auto+'（含重复）'+(out.unknown?' · 未分辨 '+out.unknown:''));
        if(out.pauseThrows)rows.push('暂停时游戏另有 '+out.pauseThrows+' 次投球，未调整、未计入上方记录');
        if(out.failed)rows.push('未核实入库 '+out.failed+' 次');
        if(out.detail)rows.push(out.detail);
      }
      if(state==='ready'){
        if((opts.shiny&&out.seen>0&&out.bright===0)||(opts.catchAll&&out.failed>0)){title='实测有差异';bubble='请核对';}
        else if(opts.catchAll&&out.wonAtBall&&out.wonAtBall===out.throws){title='直接捕获已验证';bubble='野外';}
        else if((!opts.shiny||out.seen>0)&&(!opts.catchAll||out.native>0)){title='已有记录';bubble='野外';}
        else if(opts.catchAll&&out.throws===0){title='等待投球';bubble='待投球';}
        else if(flags.every(x=>x.kind==='ready')){title='已校验参数';bubble='野外';}
        else {title='等待验证';bubble='待验证';}
      }
    } else if(state==='ready') {
      const seen=(!opts.shiny||t.wild>0) && (!opts.catchAll||t.wildcatch>0);
      if(seen){title='已触发';bubble='野外';}
      if(opts.shiny)rows.push(t.wild?'已处理 '+t.wild+' 场闪光判定':'等待新遭遇的闪光判定');
      if(opts.catchAll)rows.push(t.wildcatch?'已处理 '+t.wildcatch+' 场投球判定':'等待胜利后投球');
      rows.push('仅统计判定，实际入库请看游戏。');
    } else if(state!=='off')rows.push(wild?.note||'等待游戏载入。');
    const txt=rows.join('\n'),sig=state+title+txt;
    if(sig!==lastStatus){
      lastStatus=sig;
      for(const k of ['hits','linkState'])el(k).setAttribute('data-state',title==='实测有差异'?'error':state);
      label('linkState',title);show('hits',state!=='off'&&!!(opts.shiny||opts.catchAll||state==='error'));label('hits',txt);
    }
    for(const [id,chosen] of [['ko',ko],['roamShiny',roamShiny],['roamCatch',roamCatch],['legendShiny',legendShiny],['legend',legend],['shiny',shiny],['catchAll',catchAll]]) {
      const text=chosen!==!!opts[id]?'待确认':chosen?'已选中':'已关闭';
      if(el(id).textContent!==text)label(id,text);
      const fault=out?.[id]?.kind==='error'||state==='error';
      const code=!chosen?'off':fault?'error':!opts[id]||state==='waiting'||out?.[id]?.kind==='pending'?'waiting':'ready';
      if(el(id).getAttribute('data-live')!==code)el(id).setAttribute('data-live',code);
    }
    return bubble;
  }
  let liveBefore,badBefore;
  function mark() {
    if(document.hidden)return;
    const fast=pace.active(),live=!!(advanceOn()||bgRun||raidCatchOn||multiMegaOn||opts.keys.length||wildWanted()||fast||pace.waiting());
    if(liveBefore!==live){launcher.classList.toggle('live',live);liveBefore=live;}
    const name=statusWild();
    const bad=!!bootError||!!(wildWanted()&&(['partial','error'].includes(wild?.state)||name==='请核对'));
    if(badBefore!==bad){launcher.classList.toggle('bad',bad);badBefore=bad;}
    const waitSp=pace.waitingSpeed();
    const text=manual?'已暂停':bootError?'提示':waitSp?'×'+waitSp+' 待启':quiet&&live?(wild?.keepFight?.()&&!fieldStopped?(opts.catchAll?'野外':'一击'):'暂停中'):fast?pace.badge():wildWanted()?name:raidCatchOn?'团体战':advanceOn()?'自动':bgRun?'后台':multiMegaOn?'多Mega':opts.keys.length?'树果':receipt?.changed?'已写入':'原档';
    if(el('bubble').textContent!==text)label('bubble',text);
    const hint=manual?'辅助已暂停，轻触打开面板，长按恢复':'打开原档编辑器，长按暂停辅助';
    if(launcher.getAttribute('aria-label')!==hint)launcher.setAttribute('aria-label',hint);
  }
  function inspect(v) {
    if (receipt?.history && !validAfter(v,receipt.history,false)) {
      receipt=null; stopRunning();bootError='写入后本地数值再次变化，可能受游戏上限、自动保存或云同步影响。已停止自动功能。';
    }
    if (opts.a && (!(canLive()?matchesOwner(v.save,opts.a.owner,true):fits(v,opts.a)) || (!stock?.bound && opts.keys.some(k=>!v.bagOK || !(v.bag[k]>=FLOOR))))) {
      stopRunning();bootError='检测到存档或库存变化，自动功能已停止。没有重复覆盖。';
    }
  }

  function review(on) {
    show('check',on); show('actions',!on); show('review',on); show('main',!on);
    el('scroll').scrollTop = 0;
    if (!on) pending = null;
    warn();
  }

  function syncCoverViewport(){
    if(cover.hidden)return;
    const vv=window.visualViewport;
    if(!vv||!Number.isFinite(vv.height)||!Number.isFinite(vv.width))return;
    cover.style.top=Math.max(0,Math.round(vv.offsetTop))+'px';
    cover.style.left=Math.max(0,Math.round(vv.offsetLeft))+'px';
    cover.style.width=Math.max(240,Math.round(vv.width))+'px';
    cover.style.height=Math.max(160,Math.round(vv.height))+'px';
    cover.style.right='auto';
    cover.style.bottom='auto';
  }
  function resetCoverViewport(){
    cover.style.top=cover.style.left=cover.style.right=cover.style.bottom=cover.style.width=cover.style.height='';
  }

  function close() {
    if (loading) return;
    tapEpoch++;
    try{root.activeElement?.blur?.();}catch{}
    resetCoverViewport();
    pace.setPanelOpen(false);
    show('cover',false); show('launcher',true);
    launcher.setAttribute('aria-expanded','false');
    cancelRead();menuOpen=false;
    if(lastFocus===launcher)launcher.focus?.({preventScroll:true});
    lastFocus=null;
    initial=pending=undoRecord=null;resetPicker();
    mark();
    if(advanceOn())scheduleAdvance(150);
  }

  function block(title,reason) {
    cancelRead();blocked=true;initial=null;activeSec='';
    show('viewHome',true);show('secHeader',false);show('secMem',false);
    for(const k of Object.keys(SEC_TITLES))show('sec-'+k,false);
    show('hubGrid',false);show('identity',false);
    show('blocked',true);show('holdTools',!manual&&running());show('holdNote',false);
    show('apply',false); show('actions',running());
    label('blockedTitle',title); label('blockedMsg',reason);
  }

  function guard() {
    check(!window[Symbol.for('pc.guest.practice.1')],'检测到旧版脚本，请停用旧版后刷新。');
    check(local&&session,'请允许 Chrome 存储本网站的数据。');
    check(guest(document)===wasGuest,'账号状态已变化，请重新打开面板。');
  }

  const REGION_ZH=Object.freeze({kanto:'关都',johto:'城都',hoenn:'丰缘',sinnoh:'神奥',unova:'合众',kalos:'卡洛斯'});
  function monSpecies(dex){
    const id=Number(dex);
    const fromGame=gameTable?.Game?.DEX?.[id]?.name||gameTable?.Game?.DEX?.[dex]?.name;
    if(typeof fromGame==='string'&&fromGame.trim())return fromGame.trim();
    const fromZh=window.I18N_DATA?.['zh-Hans']?.pokemon?.[id]?.[0];
    return typeof fromZh==='string'&&fromZh.trim()?fromZh.trim():'';
  }
  function monDisplayName(m){
    const sp=monSpecies(m.dex);
    const nick=m.name||'';
    if(nick&&sp&&nick!==sp)return nick+'('+sp+')';
    return nick||sp||('#'+m.dex);
  }
  function currentRegionContext(){
    const game=gameTable?.Game,story=gameTable?.STORY,s=game?.S;
    if(!game||!story||!s)return {key:'',label:'当前地区',sideUids:null,dexSet:null};
    const reg=game.currentRegion?.()||story.regionOf?.(s.adv?.chapter??0);
    const key=reg?.key||'';
    const label=REGION_ZH[key]||(reg?.name?String(gameTable?.I18n?.t?.(reg.name)||reg.name):'当前地区');
    const sideUids=s.link&&typeof game.sideMons==='function'
      ?new Set(game.sideMons().map(x=>String(x?.uid))):null;
    let dexSet=null;
    if(reg){
      const ids=typeof game.regionDexIds==='function'?game.regionDexIds(reg):null;
      if(Array.isArray(ids)&&ids.length)dexSet=new Set(ids.map(Number));
      else if(Array.isArray(reg.dex)&&reg.dex.length===2){
        dexSet={has:id=>id>=reg.dex[0]&&id<=reg.dex[1]};
      }
    }
    return {key,label,sideUids,dexSet};
  }
  const perPage=80;
  let members=null,page=0,choices=[],searchKey='',order=null,regCtx=null,groupCounts=null;
  function resetPicker(){
    members=null;order=null;regCtx=null;groupCounts=null;choices=[];page=0;searchKey='';el('memberSearch').value='';
    picker.replaceChildren();
  }
  function fillPicker(){
    if(!initial)return;
    if(!members){
      order=new Map(initial.active.map((k,i)=>[k,i+1]));
      regCtx=currentRegionContext();
      const teamList=[],regList=[],otherList=[];
      for(const k of order.keys()){
        const m=initial.roster.get(k);
        if(m){m._group='team';teamList.push(m);}
      }
      for(const m of initial.roster.values()){
        if(order.has(m.key))continue;
        const inReg=regCtx.sideUids
          ?regCtx.sideUids.has(m.key)
          :(!!regCtx.dexSet?.has(Number(m.dex))||(!!regCtx.key&&m.rec?.reg===regCtx.key));
        if(inReg){m._group='region';regList.push(m);}
        else{m._group='other';otherList.push(m);}
      }
      const sortMon=(a,b)=>(Number(a.dex)-Number(b.dex))||((b.shiny?1:0)-(a.shiny?1:0))||(b.level-a.level);
      regList.sort(sortMon);
      otherList.sort(sortMon);
      groupCounts={team:teamList.length,region:regList.length,other:otherList.length};
      members=[...teamList,...regList,...otherList];
      choices=members;
    }
    const q=el('memberSearch').value.trim().toLowerCase().replace(/^#/,'');
    if(q!==searchKey){
      page=0;searchKey=q;
      choices=q?members.filter(m=>{
        if(m.search==null){
          const sp=monSpecies(m.dex);
          const tag=m._group==='team'?'队伍 出战':m._group==='region'?(regCtx?.label||'')+' 当前地区 本区':'其他地区';
          m.search=(m.dex+' '+sp+' '+(m.name||'')+' '+(m.shiny?'闪光 异色 shiny ★ ':'')+tag+' '+m.key).toLowerCase();
        }
        return m.search.includes(q);
      }):members;
    }
    const pages=Math.ceil(choices.length/perPage);
    page=Math.max(0,Math.min(pages-1,page));
    const slice=choices.slice(page*perPage,(page+1)*perPage);
    // 统计本页重名条目，仅重名时附带简短 ID 尾号，平时保持清爽易读。
    const sigCount=new Map();
    const baseText=m=>{
      const prefix=order.has(m.key)?'队'+order.get(m.key)+' · ':'';
      return prefix+(m.shiny?'★ ':'')+monDisplayName(m)+' (#'+m.dex+') Lv.'+m.level;
    };
    for(const m of slice){const s=baseText(m);sigCount.set(s,(sigCount.get(s)||0)+1);}
    const frag=document.createDocumentFragment();
    const groupTitle={
      team:'当前队伍 ('+(groupCounts?.team||0)+' 只)',
      region:(regCtx?.label||'当前地区')+'地区仓库 ('+(groupCounts?.region||0)+' 只)',
      other:'其他地区仓库 ('+(groupCounts?.other||0)+' 只)'
    };
    let curGroup='',curBox=null;
    for(const m of slice){
      const g=m._group||'other';
      if(g!==curGroup){
        curGroup=g;
        curBox=document.createElement('optgroup');
        curBox.label=groupTitle[g];
        frag.append(curBox);
      }
      const base=baseText(m);
      const text=sigCount.get(base)>1?base+' · '+m.key.slice(-4):base;
      const option=elem('option',text);option.value=m.key;
      (curBox||frag).append(option);
    }
    picker.replaceChildren();picker.append(frag);
    show('memberSelect',!!choices.length);
    show('pages',pages>1);disabled('pageBack',page===0);disabled('pageNext',page+1>=pages);
    label('pageText',pages?(page+1)+' / '+pages+' 页（共 '+choices.length+' 只）':'');
  }
  function switches(){
    for(const [k,checked] of [['ko',ko],['advance',advance],['bgRun',bgRun],['multiMega',multiMegaOn],['raidCatch',raidCatchOn],['roamShiny',roamShiny],['roamCatch',roamCatch],['catchAll',catchAll],['legendShiny',legendShiny],['legend',legend],['shiny',shiny]]){
      if(k==='advance'||k==='bgRun'||k==='multiMega'||k==='raidCatch')label(k,checked?'已开启':'已关闭');
      el(k).setAttribute('aria-checked',String(checked));
    }
    statusWild();
  }
  const changedFlags=()=>canLive()?false:(shiny!==opts.shiny||catchAll!==opts.catchAll||
    roamShiny!==opts.roamShiny||roamCatch!==opts.roamCatch||
    legend!==opts.legend||legendShiny!==opts.legendShiny||ko!==opts.ko);
  function refresh() {
    if(blocked)return;
    switches();
    if(!initial){
      disabled('apply',reading||!changedFlags());
      label('apply','查看设置');
      return;
    }
    if(mode==='one'&&!picker.options.length){
      label('levelNote','没有匹配的成员，请更换关键词。');disabled('apply',true);return;
    }
    const ms = selection();
    const keys = chosen();
    const level = Number(field.value);
    const valid = Number.isInteger(level) && level >= 1 && level <= 100;
    let changes = ms.filter(m=>m.level!==level).length;
    if (ms.length) {
      const lv = ms.map(m=>m.level);
      const lo = lv.reduce((a,b)=>Math.min(a,b)), hi = lv.reduce((a,b)=>Math.max(a,b));
      label('levelNote',ms.length+' 只 · 当前 Lv.'+lo+(hi===lo?'':'–'+hi)+'。'+
        (valid ? '等级变动的成员会清空本级经验。':'仅支持 1 到 100 的整数。'));
    }
    const all = keys.length===FKEYS.length;
    label('allFruit',all?'清空选择':'全选 12 种');
    label('fruitCount',keys.length?'已选 '+keys.length+' / 12 种':'按种类选择');
    label('fruitNote',initial.bagOK?'库存下限 9,999 颗，不自动食用':'未识别到标准背包');
    const before=shardCount(initial),available=cashOK(before);
    const shards=shardTarget(),badShards=Number.isNaN(shards);
    const entered=readCash(shardInput.value);
    label('shardBalance',available?'当前 '+fmtCash(before):'未读取');
    show('shardFields',available);
    shardInput.setAttribute('aria-invalid',String(badShards));
    for(const [id,n] of shardAmounts)pressed(el(id),n===entered);
    label('shardTip',!available?'背包碎片格式无法识别，其他功能仍可使用。':badShards?
      '请输入 0 到 9,007,199,254,740,991 之间的整数。':entered===null?
      '填写修改后的背包碎片总数。输入 0 会清空碎片。':shards===null?'与当前数量相同，碎片不变。':
      shards===0?'确认后将清空背包中的碎片。':'碎片将'+(shards<before?'减少至 ':'设为 ')+fmtCash(shards)+' 枚，只改这一次。');
    const cash=moneyTarget(), invalid=Number.isNaN(cash);
    const ready=hasCash(initial);
    label('balance',ready?'当前 '+fmtCash(initial.save.money):'未读取');
    show('moneyFields',ready);
    wallet.setAttribute('aria-invalid',String(invalid));
    for(const [id,n] of amounts) pressed(el(id),n===readCash(wallet.value));
    label('cashTip',!ready?'未读到有效的金币余额。其他功能可照常使用。':invalid?
      '请输入 0 到 9,007,199,254,740,991 之间的整数。':cash===null?
      '只调整冒险金钱，不影响游戏厅代币。':
      '余额将'+(cash<initial.save.money?'降低至 ':'设为 ')+fmtCash(cash)+'，只改这一次。');
    const locksChanged = !pair(keys,opts.keys);
    disabled('apply',badShards||invalid||(!valid&&ms.length>0)||(shards===null&&cash===null&&!changes&&!locksChanged&&!changedFlags()));
    label('apply',shards!==null||cash!==null||changes||keys.some(k=>initial.bag[k]==null||initial.bag[k]<FLOOR)?(canLive()?'查看实时修改':'查看覆盖内容'):'查看设置');
  }

  function changeMode(next) {
    mode = next;
    if(mode==='one'&&!members)fillPicker();
    show('one',mode==='one'); show('lev',mode!=='off');
    for (const b of segments) pressed(b,b.dataset.mode===mode);
    refresh();
  }

  function open(keyboard=false,speedError='') {
    if(loading)return;
    cancelRead();
    const stamp=revision;
    if(initial||members)resetPicker();
    menuOpen=true;blocked=false;initial=undoRecord=pending=null;mode='off';
    pace.setPanelOpen(true);
    lastFocus=keyboard?launcher:null;
    launcher.setAttribute('aria-expanded','true');
    show('cover',true);show('launcher',false);
    syncCoverViewport();
    const tools=!!(hasAnyActiveTool()||resumeFive);
    show('stop',tools);
    show('holdTools',manual||tools);show('holdNote',manual);
    label('holdName',manual?'恢复辅助':'暂停辅助');
    label('holdHint',manual?'返回冒险后生效':'查看详情或进化');
    show('shortcuts',!manual);show('shortcutsSub',!manual);
    show('apply',false);show('blocked',false);show('hubGrid',!manual);
    show('fruitDetail',true);
    for(const id of ['identity','result','undo','undoInfo','chapter','speedNote','readNote','secHeader','secMem'])show(id,false);
    for(const k of Object.keys(SEC_TITLES))show('sec-'+k,false);
    activeSec='';show('viewHome',true);
    show('check',false);show('actions',tools);show('review',false);show('main',true);
    warn(bootError);
    if(manual){
      show('actions',tools);show('memBanner',false);show('hubGrid',false);
      label('status','辅助已暂停 · 本页手动恢复');
      afterPaint(()=>{
        if(!menuOpen||revision!==stamp)return;
        el('scroll').scrollTop=0;
        if(keyboard)el('close').focus({preventScroll:true});
      });
      return;
    }
    wasGuest=guest(document);
    label('status',wasGuest?'实时控制中心 · 游客':restoredFromPrefs?'已自动恢复上次功能 · 全功能免刷新':'实时控制中心 · 全功能免刷新');
    if(note){label('result',note);show('result',true);}
    advance=advanceOn();shiny=opts.shiny;catchAll=opts.catchAll;roamShiny=opts.roamShiny;roamCatch=opts.roamCatch;legend=opts.legend;legendShiny=opts.legendShiny;ko=opts.ko;
    fillAddMonPicker();
    syncBlocUI();
    syncPackUI();
    syncEnvUI();
    syncHubUI();
    refresh();
    afterPaint(()=>{
      if(!menuOpen||revision!==stamp||document.hidden)return;
      el('scroll').scrollTop=0;
      if(keyboard)el('close').focus({preventScroll:true});
      const cap=document.getElementById('chapter-btn');
      const chapter=cap?.querySelector?.('.ac-nm')?.textContent?.trim()||'';
      const lv=cap?.querySelector?.('.ac-lvl')?.textContent?.trim()||'';
      label('chapter',[chapter,lv].filter(Boolean).join('  ·  '));show('chapter',!!(chapter||lv));
      renderSpeed(speedError);
    });
  }
  function readEditor(reviewWhenReady=false){
    if(manual||reading||loading||!menuOpen||pending)return;
    const stamp=++revision,valid=()=>menuOpen&&stamp===revision&&!loading;
    reading=true;blocked=false;
    show('blocked',false);show('readNote',true);
    show('actions',true);show('apply',true);
    label('readNote','正在读取本机存档…');disabled('apply',true);
    if(canLive()){
      try{
        guard();
        if(document.hidden)throw Error('页面已切到后台，请返回后重新读取。');
        initial=readLiveRoster(gameTable.Game.S);
        check(initial.roster.size,'请先让游戏保存队伍，再点重新读取。');
        const hadOptions=!!opts.a;
        inspect(initial);
        reading=false;show('readNote',false);
        if(hadOptions&&!opts.a){
          advance=shiny=catchAll=roamShiny=roamCatch=legend=legendShiny=ko=false;
          reviewWhenReady=false;
        }
        populate();
        if(reviewWhenReady&&!el('apply').disabled)propose(true);
      }catch(e){block('等待可用的本机存档',e.message);}
      return;
    }
    let reader=null;
    function batch(){
      if(!valid())return;
      try{
        guard();
        if(document.hidden)throw Error('页面已切到后台，请返回后重新读取。');
        if(!reader)reader=readRoster(raw());
        const part=rosterBatch(reader);
        if(!part.done){
          label('readNote','正在整理成员 · '+part.value+' 只');
          setTimeout(batch,8);return;
        }
        reader=null;
        initial=part.value;
        check(initial.roster.size,'请先让游戏保存队伍，再点重新读取。');
        const hadOptions=!!opts.a;
        inspect(initial);
        reading=false;show('readNote',false);
        if(hadOptions&&!opts.a){
          advance=shiny=catchAll=roamShiny=roamCatch=legend=legendShiny=ko=false;
          reviewWhenReady=false;
        }
        populate();
        if(reviewWhenReady&&!el('apply').disabled)propose(true);
      }catch(e){reader=null;block('等待可用的本机存档',e.message);}
    }
    afterPaint(batch);
  }
  function populate(){
    const showApply=(activeSec==='mon'||activeSec==='bag');
    show('apply',showApply);show('actions',showApply||hasAnyActiveTool());
    label('status',wasGuest?'实时控制中心 · 游客':restoredFromPrefs?'已自动恢复上次功能 · 全功能免刷新':'实时控制中心 · 全功能免刷新');
    warn(bootError);renderSpeed();
    const front=initial.active.map(id=>initial.roster.get(id)).filter(Boolean);
    show('identity',true);
    label('identityName',front.length?'当前出战 · '+front.length+' 只':'当前存档');
    label('members',front.length ?
      front.slice(0,6).map(m=>(m.shiny?'★':'')+monDisplayName(m)+' Lv.'+m.level).join('  ·  '):
      '已读取 '+initial.roster.size+' 只成员，请核对。');
    if (bootError) warn(bootError);
    if (note || receipt || running()) {
      const msg=[];
      if(note)msg.push(note);
      else if(receipt)msg.push(receipt.undo?'已撤销上次修改并核对本机原档。':receipt.changed?'已写入并核对本机原档。':'设置已更新，未改动其他存档数据。');
      if(receipt?.history?.shards){
        const s=receipt.history.shards;
        msg.push('碎片已从 '+fmtCash(s.from??0)+' 设为 '+fmtCash(s.to)+'。');
        if(shardCount(initial)!==s.to)msg.push('碎片数量随后有变化，请核对背包或云同步。');
      }
      if(receipt?.history?.cash){
        const c=receipt.history.cash;
        msg.push('金币已从 '+fmtCash(c.from)+' 设为 '+fmtCash(c.to)+'。');
        if(initial.save.money!==c.to)msg.push('余额随后有变化，请核对游戏收入、支出或云同步。');
      }
      if(opts.keys.length) msg.push(opts.keys.length+' 种树果已补充。'+(stock?.bound?'已设置库存下限。':'本次未确认持续补给。'));
      if(pace.active()&&!msg.length&&!wildWanted()&&!advanceOn())msg.push('已选择本页稳定 ×'+pace.currentSpeed()+' 倍速。');
      if(advanceOn()) msg.push('自动推进已开启。');
      if(!msg.length&&wildWanted())msg.push('战斗设置已保存，请查看判定记录。');
      label('result',msg.join(' '));show('result',true);
    }
    show('stop',hasAnyActiveTool());
    undoRecord=liveUndo||lastChange(session);
    if (undoRecord && (liveUndo || fits(initial,undoRecord.a))) {
      const ok=liveUndo?true:validAfter(initial,undoRecord,true);
      show('undo',true);disabled('undo',!ok);
      const changes=[undoRecord.shards?'碎片恢复至 '+fmtCash(undoRecord.shards.from??0):'',
        undoRecord.cash?'金币恢复至 '+fmtCash(undoRecord.cash.from):'',
        undoRecord.rows.length?undoRecord.rows.length+' 只成员':'',undoRecord.fruits.length?undoRecord.fruits.length+' 种树果':''].filter(Boolean);
      label('undoInfo',ok?'撤销范围 · '+changes.join('、')+'。'+(liveUndo?'点此可实时撤销，无需刷新。':'关闭标签页可能丢失此记录。'):
        '上次修改的等级、经验、金币、碎片或库存有变化，已停用撤销，避免覆盖后续进度。');
      show('undoInfo',true);
    }else{show('undo',false);show('undoInfo',false);}
    label('count','共 '+initial.roster.size+' 只');
    field.value='100';wallet.value='';shardInput.value='';
    picker.replaceChildren();
    for (const b of segments) b.disabled = b.dataset.mode==='team' && !readyTeam(initial);
    for (const k of FKEYS) {
      const input = boxes.get(k);
      input.checked = opts.keys.includes(k);
      input.disabled = !initial.bagOK;
      input.parentElement.querySelector('small').textContent = initial.bagOK ?
        '库存 '+(initial.bag[k]||0).toLocaleString('zh-CN') : '—';
    }
    el('fruitDetail').open = false;
    disabled('allFruit',!initial.bagOK);
    show('fruitDetail',initial.bagOK);
    resetPicker();
    changeMode('off');
  }

  function propose(fresh=false) {
    if(reading||loading||blocked)return;
    if(!initial){readEditor(true);return;}
    try {
      guard();
      const ms=selection();
      const plan={mode,uid:picker.value,level:Number(field.value),fruits:chosen(),advance,shiny,catchAll,roamShiny,roamCatch,legend,legendShiny,ko,money:moneyTarget(),shards:shardTarget()};
      const job=makeJob(initial,plan,Date.now());
      const curView=fresh===true?initial:(canLive()?readLiveRoster(gameTable.Game.S):unpack(raw()));
      verifyJob(curView,job);
      review(true); pending=job;
      const change=ms.filter(m=>m.level!==plan.level);
      const who=mode==='one'?picker.selectedOptions[0].textContent:mode==='team'?'出战队伍':'全部成员';
      const lower=change.filter(m=>m.level>plan.level).length;
      const {shards,shardBefore}=job.plan;
      show('reviewShards',shards!=null);
      label('reviewShards',shards==null?'':'背包碎片 '+fmtCash(shardBefore)+' → '+fmtCash(shards)+'。'+
        (shards===0?'将清空碎片。':shards<shardBefore?'碎片数量将减少。':''));
      label('reviewMoney',plan.money==null?'金币不变。':
        '金币 '+fmtCash(initial.save.money)+' → '+fmtCash(plan.money)+'。'+(plan.money<initial.save.money?'余额会减少。':'')+'目标值将替换刷新前的余额。');
      label('reviewLevels',change.length?who+' · '+change.length+' 只调整至 Lv.'+plan.level+'，本级经验归零。'+
        (lower?'其中 '+lower+' 只将降级。':''):'成员等级不变。');
      label('reviewFruit',plan.fruits.length?
        (plan.fruits.length===FKEYS.length?'全部 12 种树果':plan.fruits.map(k=>FRUIT[k]).join('、'))+' 补至至少 9,999 颗，尝试保持库存下限。':
        opts.keys.length?'停止补给，已写入的库存保留。':'树果库存不变。');
      label('reviewWild','普通野外 · '+(shiny?'必闪':'默认闪光率')+'，'+(catchAll?'必捕':'默认捕捉率')+'。'+
        '\n徘徊精灵 · '+(roamShiny?'必闪':'默认颜色')+'，'+(roamCatch||catchAll||legend?'必捕 100%':'默认捕捉率')+'。'+
        '\n传说副本 · '+(legendShiny?'首领必闪':'默认颜色')+'，'+(legend?'必捕。投球失败后尝试本机补收，不计通关。':'默认捕捉率。')+
        (raidCatchOn?'\n异色团体战 · 大师球保底 100% 必捕已开启。':'')+
        (catchAll?'\n普通野外必捕处理普通野外的单只投球。若改用摇球判定，游戏可能仍显示原概率。失败后尝试补收。':'')+
        (shiny||catchAll?'\n部分版本会临时调整树果倍率。游戏可能照常保存或同步。':''));
      label('reviewNext',(ko?'一击必杀开启，敌方首次扣血时击倒。':'一击必杀关闭。')+(advance?'开启自动下一关。':'自动下一关关闭。')+(pace.selected()?' 进入冒险后自动恢复 ×'+pace.targetSpeed()+'。':''));
      const writes=job.editSave;
      if(canLive()){
        label('riskAction','将在当前页面直接实时生效，无需刷新回到首页。');
        label('riskTitle',writes?'实时修改本机存档':'实时更新设置');
        label('rNote','修改后自动保存并刷新界面显示，不中断当前冒险与战斗。');
        label('start','确认实时生效');
      }else{
        label('riskAction',writes?'页面将刷新。仅保存上次覆盖的旧字段，无法恢复后续捕捉、云端数据或账号。':
          '刷新后应用本标签的设置。游戏正常保存产生的捕捉和其他进度不会因关掉开关而撤销。');
        label('riskTitle',writes?'将覆盖本机原档':'将更新本标签设置');
        label('rNote',writes?'请核对出战成员，关闭其他游戏标签。游戏可能对实际等级设限。':'开关仅对当前标签生效。关闭前已获得的成员会保留。');
        label('start',writes?'确认覆盖原档':'确认设置并刷新');
      }
    } catch(e) { errors(e); }
  }
  function undo() {
    if(!initial||!undoRecord)return;
    try {
      guard();
      if(!liveUndo)check(validAfter(unpack(raw()),undoRecord,true),'存档已变化，请重新读取。');
      review(true);
      pending={v:12,op:'undo',a:undoRecord.a,historyTime:undoRecord.at,isLive:!!liveUndo};
      label('reviewWild',liveUndo?'实时恢复上次修改的数值，保留当前战斗和开关状态。':'恢复默认判定。保留已经捕捉的成员。');
      label('riskAction',liveUndo?'将在当前页面直接实时撤销，无需刷新。':'刷新后还原上次修改过的字段，其他进度保留。');
      show('reviewShards',!!undoRecord.shards);
      label('reviewShards',undoRecord.shards?'背包碎片恢复至 '+fmtCash(undoRecord.shards.from??0)+'。':'');
      label('reviewMoney',undoRecord.cash?'金币恢复至 '+fmtCash(undoRecord.cash.from)+'。':'金币不变。');
      label('reviewLevels','还原 '+undoRecord.rows.length+' 只成员上次改动前的等级和本级经验。');
      label('reviewFruit','还原 '+undoRecord.fruits.length+' 种树果原来的数量。');
      label('reviewNext',liveUndo?'保留当前倍速与战斗开关，仅还原改档数值。':'停止本标签的自动推进与树果补给。');
      label('riskTitle','撤销上次修改');
      label('rNote','仅还原上次改动的字段，保留其他游戏进度。撤销后不会保留重做记录。');
      label('start',liveUndo?'确认实时撤销':'确认撤销并刷新');
    } catch(e) {errors(e);}
  }
  function applyLiveJob(job){
    bootError='';receipt=null;
    const game=gameTable.Game,s=game.S;
    const cur=readLiveRoster(s);
    if(job.op==='undo'){
      const h=liveUndo;
      check(h&&h.at===job.historyTime,'实时撤销记录已失效。');
      if(h.cash)s.money=h.cash.from;
      if(h.shards){
        s.items=obj(s.items)?s.items:{};
        if(h.shards.from===null)delete s.items[SHARD];
        else s.items[SHARD]=h.shards.from;
      }
      for(const r of h.rows){
        const m=cur.roster.get(r.key)?.rec;
        if(!m)continue;
        m.level=r.level;
        if(own(r,'xp'))m.xp=r.xp;else delete m.xp;
        if(own(r,'hp'))m.hp=r.hp;
        else if(m.hp!=null&&typeof game.maxHp==='function')m.hp=game.maxHp(m);
      }
      if(h.fruits.length){
        stock?.stop?.();stock=null;
        s.items=obj(s.items)?s.items:{};
        for(const [k,n] of h.fruits){
          if(n===null)delete s.items[k];
          else s.items[k]=n;
        }
        opts={...opts,keys:[]};
        persistLiveOptions();
      }
      liveUndo=null;
      try{session?.removeItem(HISTORY);}catch{}
      refreshGameUI();
      recordMem('bag','已撤销上次数值修改');
      note='已实时撤销上次修改（无需刷新页面）。';
      return;
    }
    verifyJob(cur,job);
    const p=job.plan;
    const picked=targets(cur,p.mode,p.uid);
    const rows=[];
    for(const m of picked){
      if(m.level===p.level)continue;
      const row={key:m.key,dex:m.dex,level:m.level};
      if(own(m.rec,'xp'))row.xp=m.rec.xp;
      if(own(m.rec,'hp'))row.hp=m.rec.hp;
      rows.push(row);
      m.rec.level=p.level;
      m.rec.xp=0;
      if(m.rec.hp!=null&&typeof game.maxHp==='function')m.rec.hp=game.maxHp(m.rec);
    }
    let cash=null;
    if(p.money!=null&&p.money!==s.money){
      cash={from:s.money,to:p.money};
      s.money=p.money;
    }
    let shards=null;
    if(p.shards!=null&&p.shards!==p.shardBefore){
      s.items=obj(s.items)?s.items:{};
      shards={from:own(s.items,SHARD)?s.items[SHARD]:null,to:p.shards};
      s.items[SHARD]=p.shards;
    }
    const keys=fruitList(p.fruits);
    const fruits=[];
    if(keys.length||opts.keys.length){
      s.items=obj(s.items)?s.items:{};
      stock?.stop?.();stock=null;
      for(const k of keys){
        const before=own(s.items,k)?s.items[k]:null;
        if((before||0)<FLOOR)fruits.push([k,before]);
        s.items[k]=Math.max(FLOOR,before||0);
      }
      if(keys.length)stock=bindLiveFruit(s.items,keys);
    }
    const a=opts.a||job.a;
    opts={v:12,a,keys,advance:advanceOn(),guest:guest(document),shiny,catchAll,roamShiny,roamCatch,legend,legendShiny,ko};
    persistLiveOptions();
    if(rows.length||cash||shards||fruits.length){
      liveUndo={v:12,at:job.at,a,rows,fruits,cash,shards,level:p.level};
    }
    refreshGameUI();
    const bagNotes=[];
    if(shards)bagNotes.push('碎片 '+fmtCash(shards.to));
    if(cash)bagNotes.push('金币 '+fmtCash(cash.to));
    if(fruits.length||keys.length)bagNotes.push('无限树果 '+keys.length+' 种');
    if(rows.length)recordMem('mon',rows.length+' 只精灵调至 Lv.'+p.level);
    if(bagNotes.length)recordMem('bag',bagNotes.join(' · '));
    note='已实时生效（无需刷新页面）。';
  }
  function apply() {
    if (!pending || loading) return;
    try {
      guard();
      if(canLive()&&(pending.op!=='undo'||pending.isLive)){
        applyLiveJob(pending);
        pending=null;
        review(false);
        initial=readLiveRoster(gameTable.Game.S);
        populate();
        mark();
        ensurePulse();
        return;
      }
      const current=unpack(raw());
      verifyJob(current,pending);
      if (pending.op==='undo')check(validAfter(current,undoRecord,true),'存档已发生变化，不能执行撤销。');
      queue(session,{...pending,five:pending.op==='write'?(pace.targetSpeed()||false):false,guest:wasGuest,at:Date.now()});
      loading=true;disabled('start',true);label('start','正在刷新…');
      window.location.reload();
    } catch(e) {
      loading=false;disabled('start',false);
      try {session.removeItem(STAGE);}catch{}
      errors(e);
    }
  }
  const inlineSpeeds=new Map();
  let speedBarStyle=null,obsSpeedBar=null,syncingBar=false,barSyncQueued=false;
  function ensureSpeedBarStyle(){
    if(speedBarStyle&&speedBarStyle.isConnected)return;
    try{
      speedBarStyle=document.getElementById('pc-speed-bar-style')||document.createElement('style');
      speedBarStyle.id='pc-speed-bar-style';
      speedBarStyle.textContent=[
        '#speed-btns[data-pc-has-speeds]{display:inline-flex!important;flex:none!important;width:auto!important;min-width:0!important;max-width:none!important;overflow:visible!important}',
        '#speed-btns[data-pc-has-speeds]>button{flex:none!important;white-space:nowrap!important;padding-inline:8px!important}',
        '@media(max-width:640px){#speed-btns[data-pc-has-speeds]>button{padding-inline:6px!important}}',
        '@media(min-width:641px){.arena.pc-has-speeds .battle-log{right:268px}}',
        // 像素主题 (.px) 通过 ::before / ::after + --bc 渲染 .on 红底；启用自定义倍速时彻底屏蔽原生按钮高亮。
        '#speed-btns[data-pc-speed-active] button[data-speed].on{--bc:transparent!important;background:transparent!important;color:#cfd5e4!important;box-shadow:none!important;text-shadow:none!important}',
        '#speed-btns[data-pc-speed-active] button[data-speed].on::before,#speed-btns[data-pc-speed-active] button[data-speed].on::after{content:none!important;display:none!important;opacity:0!important}',
        '#speed-btns[data-pc-speed-wait="5"] button[data-pc-speed="5"],#speed-btns[data-pc-speed-wait="8"] button[data-pc-speed="8"],#speed-btns[data-pc-speed-wait="10"] button[data-pc-speed="10"]{--bc:#af7f47!important;color:#ffda9e!important;background:#513a25!important}'
      ].join('\n');
      (document.head||document.documentElement)?.appendChild(speedBarStyle);
    }catch{}
  }
  function watchSpeedBar(bar){
    if(!bar||typeof MutationObserver!=='function')return;
    if(obsSpeedBar&&obsSpeedBar._bar===bar)return;
    try{obsSpeedBar?.disconnect();}catch{}
    obsSpeedBar=new MutationObserver(()=>{
      if(syncingBar||manual||barSyncQueued)return;
      const activeSpeed=pace.currentSpeed();
      if(!activeSpeed)return;
      // 仅当原生按钮被游戏重新点亮或当前自定义按钮失亮时才同步，杜绝空转。
      let dirty=false;
      for(const b of bar.children){
        const custom=b.getAttribute?.('data-pc-speed');
        const on=b.classList?.contains('on');
        if(custom? (on!==(Number(custom)===activeSpeed)) : on){dirty=true;break;}
      }
      if(!dirty)return;
      barSyncQueued=true;
      Promise.resolve().then(()=>{
        barSyncQueued=false;
        if(syncingBar||manual)return;
        const sp=pace.active()?pace.currentSpeed():0;
        if(sp)syncSpeedBar(sp,pace.waitingSpeed(),speedButtons(document));
      });
    });
    obsSpeedBar._bar=bar;
    obsSpeedBar.observe(bar,{subtree:true,attributes:true,attributeFilter:['class']});
  }
  function allInlineConnected(){
    if(inlineSpeeds.size!==CUSTOM_SPEEDS.length)return false;
    for(const b of inlineSpeeds.values())if(!b.isConnected)return false;
    return true;
  }
  function syncSpeedBar(activeSpeed,waitSpeed,buttons){
    const bar=document.getElementById('speed-btns');
    if(!bar)return;
    ensureSpeedBarStyle();
    watchSpeedBar(bar);
    syncingBar=true;
    try{
      if(activeSpeed){
        if(bar.getAttribute('data-pc-speed-active')!==String(activeSpeed))bar.setAttribute('data-pc-speed-active',String(activeSpeed));
      }else if(bar.hasAttribute('data-pc-speed-active')){
        bar.removeAttribute('data-pc-speed-active');
      }
      if(waitSpeed){
        if(bar.getAttribute('data-pc-speed-wait')!==String(waitSpeed))bar.setAttribute('data-pc-speed-wait',String(waitSpeed));
      }else if(bar.hasAttribute('data-pc-speed-wait')){
        bar.removeAttribute('data-pc-speed-wait');
      }
      // 互斥高亮：自定义倍速激活时直接移除原生 ×1/×3 的 .on 类；停用时还原当前原生档位的 .on。
      if(activeSpeed){
        for(const nb of buttons){
          if(!nb.hasAttribute('data-pc-speed')&&nb.classList.contains('on'))nb.classList.remove('on');
        }
      }else{
        const nat=String(pace.nativeSpeed());
        for(const nb of buttons){
          if(!nb.hasAttribute('data-pc-speed')&&nb.dataset?.speed){
            const want=nb.dataset.speed===nat;
            if(nb.classList.contains('on')!==want)nb.classList.toggle('on',want);
          }
        }
      }
      for(const n of CUSTOM_SPEEDS){
        const b=inlineSpeeds.get(n);
        if(!b)continue;
        const native=findSpeed(document,n,buttons);
        const isAct=activeSpeed===n,isWait=waitSpeed===n;
        if(b.classList.contains('on')!==isAct)b.classList.toggle('on',isAct);
        if(b.getAttribute('aria-pressed')!==String(isAct))pressed(b,isAct);
        if(b.getAttribute('data-wait')!==String(isWait))b.setAttribute('data-wait',String(isWait));
        b.title=isWait?'已选 ×'+n+'，回到冒险后开启。点击取消。':'冒险 ×'+n+' 倍速';
        const hide=manual||!!native;
        if(b.hidden!==hide)b.hidden=hide;
      }
    }finally{
      // 清空本次同步自身产生的变异记录，避免 MutationObserver 立即二次自触发。
      try{obsSpeedBar?.takeRecords();}catch{}
      syncingBar=false;
    }
  }
  function renderSpeed(error=''){
    if(manual){
      const bar=document.getElementById('speed-btns');
      if(bar){bar.removeAttribute('data-pc-speed-active');bar.removeAttribute('data-pc-speed-wait');}
      for(const b of inlineSpeeds.values())if(!b.hidden)b.hidden=true;
      return;
    }
    const active=pace.active(),activeSpeed=active?pace.currentSpeed():0,waitSpeed=pace.waitingSpeed();
    const buttons=speedButtons(document);
    for(const [id,n] of [['slow',1],['fast',3]]){
      const b=findSpeed(document,n,buttons);
      pressed(el(id),!activeSpeed&&!waitSpeed&&!!b?.classList.contains('on'));
      disabled(id,!b);
    }
    for(const n of CUSTOM_SPEEDS){
      const btn=el('sp'+n);
      if(!btn)continue;
      const isAct=activeSpeed===n,isWait=waitSpeed===n;
      pressed(btn,isAct);
      btn.setAttribute('data-wait',String(isWait));
      btn.setAttribute('aria-label',isWait?'取消等待中的 ×'+n+' 倍速':'冒险 ×'+n+' 倍速');
    }
    const hint=error||(waitSpeed?'已选 ×'+waitSpeed+' · '+(sceneReason==='dialog'?'关闭游戏弹窗':'返回冒险画面')+'后自动开启。再点 ×'+waitSpeed+' 可取消。':active?pace.meter():pace.diagnostic());
    show('speedNote',!!hint);label('speedNote',hint);
    syncSpeedBar(activeSpeed,waitSpeed,buttons);
  }
  pace.listen(()=>{
    if(manual)return;
    if(!cover.hidden||!pace.active())renderSpeed();
    else syncSpeedBar(pace.currentSpeed(),pace.waitingSpeed(),speedButtons(document));
    mark();
  });
  function draft(){
    return !cover.hidden&&(reading||changedFlags()||!!initial&&(!el('apply').disabled||wallet.getAttribute('aria-invalid')==='true'||shardInput.getAttribute('aria-invalid')==='true'||mode!=='off'));
  }
  function selectCustomSpeed(mult=DEFAULT_SPEED){
    const targetMult=CUSTOM_SPEEDS.includes(Number(mult))?Number(mult):DEFAULT_SPEED;
    if(manual){if(cover.hidden)open();return;}
    if(loading||pending||document.hidden)return;
    resumeFive=null;
    if(pace.waiting()&&pace.waitingSpeed()===targetMult){
      pace.stop();saveLivePrefs(0);renderSpeed('已取消等待中的 ×'+targetMult+'。');show('stop',running());show('holdTools',running());mark();return;
    }
    restUntil=0;
    const before=opts,ready=checkScene();
    // checkScene 可能因账号变化停止所有开关，不能让同一次点击重新排队。
    if(before!==opts||(!ready&&!quiet))return;
    if(findSpeed(document,targetMult))return shortcut(targetMult);
    const error=ready?pace.start(targetMult):pace.reserve(targetMult);
    if(error){
      if(cover.hidden)open(false,error);
      renderSpeed(error);mark();return;
    }
    saveLivePrefs(targetMult);
    renderSpeed();
    if(pace.waiting()||(!ready&&pace.active())){
      show('stop',true);show('holdTools',true);mark();return;
    }
    if(draft()){
      show('holdTools',true);show('stop',true);show('actions',true);
      warn('已选择 ×'+targetMult+'。下方改动尚未应用，请点底部按钮核对并确认。');mark();
    }else if(!cover.hidden)close();
    else mark();
  }
  function placeSpeed(){
    const bar=document.getElementById('speed-btns');
    if(!bar||(!findSpeed(document,3)&&!findSpeed(document,1)))return;
    ensureSpeedBarStyle();
    if(!bar.hasAttribute('data-pc-has-speeds'))bar.setAttribute('data-pc-has-speeds','true');
    const arena=bar.closest?.('.arena');
    if(arena&&!arena.classList.contains('pc-has-speeds'))arena.classList.add('pc-has-speeds');
    for(const n of CUSTOM_SPEEDS){
      if(findSpeed(document,n))continue;
      let b=inlineSpeeds.get(n);
      if(!b){
        b=elem('button','×'+n);
        b.type='button';
        b.setAttribute('aria-label','冒险 ×'+n+' 倍速');
        b.setAttribute('data-pc-speed',String(n));
        b.setAttribute('data-pc-five','true');
        b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();selectCustomSpeed(n);});
        inlineSpeeds.set(n,b);
      }
      if(!bar.contains(b))bar.append(b);
    }
    renderSpeed();
  }
  // 改为事件驱动监听 #modal-root 与 #screen-adventure 的类名变化，彻底避免手机端触摸触发假暂停与强制回流。
  let quiet=false,restUntil=0,deferredCheck=false,heldLabel=false;
  let pendingPause=false,manual=false,sceneReason='';
  const clock=()=>window.performance?.now?.()??Date.now();
  function inMenu(){
    const modal=document.getElementById('modal-root');
    if(modal?.classList?.contains('open')&&modal.childElementCount>0){
      sceneReason='dialog';return true;
    }
    const screen=document.getElementById('screen-adventure');
    const away=!!screen?.classList&&!pace.onRoute();
    sceneReason=away?'away':'';
    return away;
  }
  let fieldStopped=false;
  function finishPause(menuKnown){
    if(!quiet||!pendingPause)return;
    pendingPause=false;
    pace.hold(true);
    const menu=menuKnown??inMenu();
    if(manual||bgHidden()||menu||!wild?.keepFight?.()){
      if(!fieldStopped){
        fieldStopped=true;
        wild?.idle?.(true);wild?.suspend?.(!bgHidden());
      }
    }else if(fieldStopped){
      restUntil=0;checkScene();
    }
  }
  function suspendGame(defer=false,menuKnown){
    if(!quiet){
      quiet=true;pace.idle(true);
      if(!wild?.keepFight?.())wild?.idle?.(true);
    }
    if(defer){
      if(!pendingPause){pendingPause=true;afterPaint(finishPause);}
    }else{
      pendingPause=true;finishPause(menuKnown);
    }
  }
  function checkScene(){
    if(loading||manual||bgHidden())return false;
    const menu=inMenu();
    if(clock()<restUntil||menu){
      suspendGame(false,menu);
      if(!heldLabel&&pace.waiting()&&cover.hidden&&!bootError){
        label('bubble','×'+pace.waitingSpeed()+' 待启');heldLabel=true;
      }else if(!heldLabel&&running()&&cover.hidden&&!bootError){
        label('bubble',wild?.keepFight?.()&&!fieldStopped?(opts.catchAll?'野外':'一击'):'暂停中');heldLabel=true;
      }
      return false;
    }
    if(quiet){
      if(opts.a){
        const state=document.getElementById('save-btn')?.getAttribute('data-state');
        if(state&&!sameAccountGuestSync(state)){changed();return false;}
      }
      quiet=false;heldLabel=false;pendingPause=false;
      pace.idle(false);wild?.idle?.(false);
      pace.hold(false);
      if(fieldStopped){fieldStopped=false;wild?.resume?.();}
      const waiting=pace.waiting(),message=waiting?pace.startWaiting():'';
      if(message&&cover.hidden)note=message;
      if(waiting||!cover.hidden||pace.active()||document.getElementById('speed-btns')?.hasAttribute('data-pc-speed-active'))renderSpeed(message);
      mark();
    }
    if(!menuOpen&&deferredCheck){deferredCheck=false;checkSaved();}
    return true;
  }
  let sceneQueued=false,obsModal=null,obsScreen=null,obsBody=null,advTimer=null;
  const tappedFx=typeof WeakSet==='function'?new WeakSet():null;
  let lastAdvClick=0;
  function triggerAdvance(){
    if(loading||manual||bgHidden()||!advanceOn()||!cover.hidden)return;
    const now=Date.now();
    if(now-lastAdvClick<350)return;
    const hit=advanceAction(document,window);
    if(!hit)return;
    if(tappedFx?.has(hit.el))return;
    lastAdvClick=now;
    tappedFx?.add(hit.el);
    try{
      if(hit.kind==='tap'){
        if(typeof PointerEvent==='function')hit.el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,isPrimary:true}));
        else hit.el.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true,cancelable:true}));
        hit.el.click?.();
      }else{
        hit.el.click();
      }
      if(hit.loopRegion){
        const mode=hit.loopRegion;
        setTimeout(()=>{if(!manual&&advanceOn())pace.loopCurrentRegion(mode);},60);
      }
    }catch{}
  }
  function scheduleAdvance(delay=120){
    if(advTimer||loading||manual||bgHidden()||!advanceOn()||!cover.hidden)return;
    advTimer=setTimeout(()=>{advTimer=null;triggerAdvance();},delay);
  }
  function scheduleScene(){
    if(sceneQueued||bgHidden())return;
    sceneQueued=true;
    Promise.resolve().then(()=>{
      sceneQueued=false;
      if(checkScene()&&!allInlineConnected())placeSpeed();
      if(advanceOn())scheduleAdvance(120);
    });
  }
  function attachSceneObservers(){
    if(typeof MutationObserver!=='function')return false;
    const modal=document.getElementById('modal-root');
    const screen=document.getElementById('screen-adventure');
    if(modal&&!obsModal){
      obsModal=new MutationObserver(scheduleScene);
      obsModal.observe(modal,{attributes:true,attributeFilter:['class','hidden','aria-hidden'],childList:true});
    }
    if(screen&&!obsScreen){
      obsScreen=new MutationObserver(scheduleScene);
      obsScreen.observe(screen,{attributes:true,attributeFilter:['class','hidden']});
    }
    if(document.body&&!obsBody){
      obsBody=new MutationObserver(muts=>{
        if(!advanceOn()||manual||bgHidden()||!cover.hidden)return;
        for(const m of muts){
          for(const node of m.addedNodes){
            if(node.nodeType===1&&node.matches?.('.badge-fx,.heal-fx,.lk-fx,.tv-fx,.rc-fx')){
              scheduleAdvance(180);return;
            }
          }
        }
      });
      obsBody.observe(document.body,{childList:true});
    }
    return !!(obsModal&&obsScreen);
  }
  document.addEventListener('click',e=>{
    if(e.target===host||manual)return;
    const btn=e.target?.closest?.('#speed-btns button');
    if(!btn||btn.hasAttribute('data-pc-speed'))return;
    resumeFive=null;
    saveLivePrefs(0);
    if(!pace.selected())return;
    pace.stop();renderSpeed();mark();
  },true);
  attachSceneObservers();
  if(checkScene())placeSpeed();
  function resumeAfterSettings(){
    if(!resumeFive||manual)return;
    if(loading||bootError||Date.now()>resumeFive.until){resumeFive=null;return;}
    if(!checkScene()||!pace.readyFor(resumeFive)){setTimeout(resumeAfterSettings,350);return;}
    const mult=resumeFive.mult||DEFAULT_SPEED;
    resumeFive=null;
    const msg=pace.start(mult);
    if(msg)note=msg;
    renderSpeed(msg);mark();
  }
  if(resumeFive)setTimeout(resumeAfterSettings,200);
  else setTimeout(()=>{if(!pace.selected())pace.restoreMobileFx();},1500);
  // 低频兜底检查：节点挂载后由 MutationObserver 接管，空闲时几乎零开销。
  setInterval(()=>{
    if(bgHidden())return;
    const readyObs=attachSceneObservers();
    if((!readyObs||quiet||!allInlineConnected())&&checkScene()&&!allInlineConnected())placeSpeed();
    if(advanceOn()&&!manual&&cover.hidden)triggerAdvance();
  },900);
  document.addEventListener('visibilitychange',()=>{
    if(bgHidden()){tapEpoch++;drag=null;suspendGame();}
    else if(document.hidden){tapEpoch++;drag=null;}
    else if(checkScene()){
      if(!allInlineConnected())placeSpeed();
      if(!cover.hidden)renderSpeed();
      mark();
    }
  });
  function shortcut(kind) {
    const visible = b => b && b.getClientRects().length && !b.disabled &&
      b.getAttribute('aria-disabled')!=='true' && getComputedStyle(b).visibility==='visible';
    let target;
    if (typeof kind==='number') target=findSpeed(document,kind);
    if (kind==='map') target=[...document.querySelectorAll('#chapter-btn,#side-chapter')].find(visible);
    if (kind==='skip') target=[...document.querySelectorAll('button.fx-skip')].find(visible);
    if (!visible(target)) return warn(kind==='skip'?'当前没有可跳过的剧情。':'请先切回游戏的冒险页面。');
    if(typeof kind==='number'){resumeFive=null;pace.stop();saveLivePrefs(0);}
    if(typeof kind!=='number'||!draft())close();
    target.click();
    if(typeof kind==='number')renderSpeed();
  }

  for (const k of FKEYS) {
    const row=elem('label'), input=elem('input'), text=elem('span',FRUIT[k]);
    input.type='checkbox'; input.value=k; input.addEventListener('change',refresh);
    boxes.set(k,input); text.append(elem('small')); row.append(input,text); el('berries').append(row);
  }
  for (const b of segments) b.addEventListener('click',()=>changeMode(b.dataset.mode));
  el('memberSearch').addEventListener('input',()=>{fillPicker();refresh();});
  for(const [name,step] of [['pageBack',-1],['pageNext',1]])bind(name,()=>{page+=step;fillPicker();refresh();});
  picker.addEventListener('change',refresh); field.addEventListener('input',refresh);
  for (const [id,by] of [['minus',-1],['plus',1],['max',100]]) bind(id,()=>{
    field.value=String(by===100 ? 100 : Math.max(1,Math.min(100,Math.trunc(Number(field.value))+by)));
    refresh();
  });
  shardInput.addEventListener('input',refresh);
  for(const [id,n] of shardAmounts)bind(id,()=>{shardInput.value=n===null?'':String(n);refresh();});
  wallet.addEventListener('input',refresh);
  for(const [id,n] of amounts)bind(id,()=>{wallet.value=n===null?'':String(n);refresh();});
  bind('allFruit',()=>{
    const on = chosen().length!==FKEYS.length;
    boxes.forEach(b=>{b.checked=on;}); refresh();
  });
  bind('legend',()=>toggleLiveSwitch('legend'));
  bind('legendShiny',()=>toggleLiveSwitch('legendShiny'));
  bind('roamShiny',()=>toggleLiveSwitch('roamShiny'));
  bind('roamCatch',()=>toggleLiveSwitch('roamCatch'));
  bind('shiny',()=>toggleLiveSwitch('shiny'));
  bind('catchAll',()=>toggleLiveSwitch('catchAll'));
  bind('ko',()=>toggleLiveSwitch('ko'));
  bind('raidCatch',()=>{
    bootError='';warn('');
    applyRaidCatch(!raidCatchOn);
    try{gameTable?.App?.refresh?.();}catch{}
    switches();
    show('stop',running()||boostRareOn);show('holdTools',!manual&&running());show('actions',(activeSec==='mon'||activeSec==='bag')&&!!initial||running()||boostRareOn);
    saveLivePrefs();
    recordMem('battle',raidCatchOn?'开启 异色团体战必捕 100%':'关闭 异色团体战必捕 100%');
    if(initial)refresh();
    mark();
  });
  bind('advance',()=>{
    advance=!advance;
    liveAdvance=advance;
    try{
      if(liveAdvance)session?.setItem(ADVANCE_KEY,'1');
      else session?.removeItem(ADVANCE_KEY);
    }catch{}
    if(opts.a){opts={...opts,advance:liveAdvance};persistLiveOptions();}
    else{if(!liveAdvance&&opts.advance)opts={...opts,advance:false};saveLivePrefs();}
    switches();
    show('stop',running()||boostRareOn);show('holdTools',!manual&&running());show('actions',(activeSec==='mon'||activeSec==='bag')&&!!initial||running()||boostRareOn);
    recordMem('battle',liveAdvance?'开启 自动下一关':'关闭 自动下一关');
    if(initial)refresh();
    mark();
    if(liveAdvance)scheduleAdvance(150);
  });
  bind('bgRun',()=>{
    setBgRun(!bgRun);
    saveLivePrefs();
    switches();
    show('stop',hasAnyActiveTool());show('holdTools',!manual&&running());show('actions',(activeSec==='mon'||activeSec==='bag')&&!!initial||hasAnyActiveTool());
    recordMem('battle',bgRun?'开启 后台持续推图':'关闭 后台持续推图');
    if(initial)refresh();
    mark();
  });
  bind('multiMega',()=>{
    bootError='';warn('');
    applyMultiMega(!multiMegaOn);
    saveLivePrefs();
    try{gameTable?.App?.refresh?.();}catch{}
    switches();
    show('stop',hasAnyActiveTool());show('holdTools',!manual&&running());show('actions',(activeSec==='mon'||activeSec==='bag')&&!!initial||hasAnyActiveTool());
    recordMem('battle',multiMegaOn?'开启 解除多只 Mega 限制':'关闭 解除多只 Mega 限制');
    if(multiMegaOn&&!(multiMegaFormsHooked&&multiMegaGameHooked)){
      warn('请刷新页面或划掉游戏重进一次，即可生效解除多只 Mega 限制。');
    }
    if(initial)refresh();
    mark();
  });
  let addMonShiny=false,addMonCatalog=null,addMonCatalogDex=null,addMonCatalogLang='';
  const addMonSearch=el('addMonSearch'),addMonPick=el('addMonPick'),addMonLevel=el('addMonLevel');
  const addMonList=el('addMonList'),addMonClear=el('addMonClear');
  const addMonShinyBtns=[...root.querySelectorAll('#addMonShinySeg button')];
  function addMonNote(msg){label('addMonNote',msg);show('addMonNote',!!msg);}
  const BASE_FORM_LABELS=Object.freeze({
    201:'A',351:'普通形态',412:'草木蓑衣',413:'草木蓑衣',422:'西海',423:'西海',479:'普通形态',
    521:'雄性',585:'春季',586:'春季',592:'雄性',593:'雄性',666:'基础花纹',668:'雄性',
    669:'红花',670:'红花',671:'红花',676:'野生造型',678:'雄性',710:'普通尺寸',711:'普通尺寸'
  });
  const EXTRA_FORM_ZH=Object.freeze({
    'Taille Mini':'小尺寸','Taille Maxi':'大尺寸','Taille Ultra':'特大尺寸',
    'Fleur Jaune':'黄花','Fleur Orange':'橙花','Fleur Bleue':'蓝花','Fleur Blanche':'白花',
    'Forme Été':'夏季','Forme Automne':'秋季','Forme Hiver':'冬季',
    'Cape Sable':'砂土蓑衣','Cape Déchet':'垃圾蓑衣','Mer Orient':'东海',
    'Femelle':'雌性','Forme Chaleur':'加热形态','Forme Lavage':'清洗形态','Forme Froid':'结冰形态','Forme Hélice':'旋转形态','Forme Tonte':'切割形态'
  });
  function translateFormLabel(raw){
    if(!raw)return '';
    const s=String(raw);
    try{
      const t=gameTable?._t?.(s);
      if(t&&t!==s)return t;
    }catch{}
    const uiZh=window.I18N_DATA?.['zh-Hans']?.ui?.[s];
    if(uiZh)return uiZh;
    return EXTRA_FORM_ZH[s]||s;
  }
  function getAddMonCatalog(){
    const dex=gameTable?.Game?.DEX;
    if(!dex||typeof dex!=='object')return [];
    const zhMap=window.I18N_DATA?.['zh-Hans']?.pokemon||null;
    const langSig=(zhMap?'zh:':'raw:')+(dex[25]?.name||'');
    if(addMonCatalog&&addMonCatalogDex===dex&&addMonCatalogLang===langSig)return addMonCatalog;
    const formsById={...(gameTable?.FORMS?.byId||{})};
    if(Array.isArray(gameTable?.FORMS?.LIST)){
      for(const f of gameTable.FORMS.LIST)if(f&&f.id!=null)formsById[f.id]=f;
    }
    const list=[];
    for(const [k,d] of Object.entries(dex)){
      const id=Number(k);
      if(!Number.isInteger(id)||id<=0||!d)continue;
      const form=formsById[id];
      const isMega=!!(form?.mega||d.mega||gameTable?.FORMS?.isMega?.(id));
      const isForm=!!(form||gameTable?.FORMS?.isForm?.(id)||id>=10000);
      const baseId=form?.base||d.num||(typeof gameTable?.FORMS?.baseOf==='function'?gameTable.FORMS.baseOf(id):id)||id;
      const baseZh=zhMap?.[baseId]?.[0]||(baseId!==id?monSpecies(baseId):'')||'';
      const zhName=zhMap?.[id]?.[0]||baseZh||'';
      let displayName='',extraKw='';
      if(isMega){
        const rootName=baseZh||monSpecies(baseId)||d.name||('#'+baseId);
        const tag=String(form?.tag||'').toUpperCase();
        if(tag==='P'||id===73821||id===73831)displayName='原始'+rootName;
        else if(tag==='MX')displayName='超级'+rootName+' X';
        else if(tag==='MY')displayName='超级'+rootName+' Y';
        else displayName='超级'+rootName;
      }else{
        const sp=monSpecies(id)||zhName||(baseId!==id?monSpecies(baseId):'')||d.name||('#'+id);
        const rawForm=form?.form||d.form||'';
        const formZh=rawForm?translateFormLabel(rawForm):(BASE_FORM_LABELS[id]||'');
        const suffix=formZh&&!sp.includes(formZh)?' · '+formZh:'';
        displayName=sp+suffix;
        if(id===710||id===711)extraKw=' 中尺寸 中等尺寸 默认尺寸';
        if(formZh)extraKw+=' '+formZh;
      }
      const megaKw=isMega?(' 超级 mega 超级进化'+(form?.tag==='P'||id===73821||id===73831?' 原始 原始回归 primo':'')+' '+(form?.tag||'')):'';
      list.push({
        id,baseId,isMega,isForm,name:displayName,
        label:(isMega?'[Mega] ':'')+'#'+id+' '+displayName,
        search:(id+' '+baseId+' '+displayName+' '+baseZh+' '+zhName+' '+(d.name||'')+' '+(d.key||'')+' '+(form?.form||d.form||'')+' '+(form?.slug||'')+extraKw+megaKw).toLowerCase()
      });
    }
    list.sort((a,b)=>a.baseId-b.baseId||(a.isMega===b.isMega?a.id-b.id:a.isMega?1:-1));
    addMonCatalog=list;addMonCatalogDex=dex;addMonCatalogLang=langSig;
    return list;
  }
  function syncAddMonBtn(){
    const id=Number(addMonPick?.value);
    const rawLv=Math.trunc(Number(addMonLevel?.value));
    const lv=Number.isFinite(rawLv)?Math.max(1,Math.min(100,rawLv)):100;
    const item=getAddMonCatalog().find(x=>x.id===id);
    if(item){
      label('addMonBtn','添加：'+(addMonShiny?'★ 闪光 ':'普通 ')+item.name+' (#'+id+') Lv.'+lv);
    }else{
      label('addMonBtn','立即添加到当前仓库');
    }
  }
  function renderAddMonList(matched,q){
    if(!addMonList)return;
    const showList=!!q;
    show('addMonList',showList);
    if(addMonClear)show('addMonClear',showList);
    if(!showList){addMonList.replaceChildren();return;}
    if(!matched.length){
      const empty=elem('button','未找到「'+q+'」对应的宝可梦');
      empty.type='button';empty.disabled=true;
      addMonList.replaceChildren(empty);
      return;
    }
    const curVal=String(addMonPick?.value||'');
    const btns=matched.slice(0,40).map(item=>{
      const b=elem('button',item.label);
      b.type='button';
      b.setAttribute('data-mon-id',String(item.id));
      pressed(b,String(item.id)===curVal);
      b.addEventListener('click',()=>{
        if(addMonPick)addMonPick.value=String(item.id);
        for(const x of addMonList.children)pressed(x,x===b);
        syncAddMonBtn();
      });
      return b;
    });
    addMonList.replaceChildren(...btns);
  }
  function fillAddMonPicker(){
    if(!addMonPick)return;
    const all=getAddMonCatalog();
    if(!all.length){
      addMonPick.replaceChildren(elem('option','等待游戏载入图鉴…'));
      renderAddMonList([], '');
      syncAddMonBtn();
      return;
    }
    const rawQ=(addMonSearch?.value||'').trim();
    const q=rawQ.toLowerCase().replace(/^#/,'');
    const prev=addMonPick.value;
    const regCtx=currentRegionContext();
    let matched;
    if(q){
      // 精确编号/名称开头优先排在最前面
      matched=all.filter(x=>x.search.includes(q)).sort((a,b)=>{
        const aExact=String(a.id)===q||a.name.toLowerCase()===q?0:a.name.toLowerCase().startsWith(q)||String(a.id).startsWith(q)?1:2;
        const bExact=String(b.id)===q||b.name.toLowerCase()===q?0:b.name.toLowerCase().startsWith(q)||String(b.id).startsWith(q)?1:2;
        return aExact-bExact||a.baseId-b.baseId||a.id-b.id;
      }).slice(0,150);
    }else if(regCtx?.dexSet?.size){
      const megas=all.filter(x=>x.isMega);
      const cur=all.filter(x=>!x.isMega&&regCtx.dexSet.has(x.baseId));
      const rest=all.filter(x=>!x.isMega&&!regCtx.dexSet.has(x.baseId));
      matched=[...cur,...megas,...rest].slice(0,260);
    }else{
      const megas=all.filter(x=>x.isMega);
      const rest=all.filter(x=>!x.isMega);
      matched=[...rest.slice(0,200),...megas];
    }
    const nodes=[];
    if(!matched.length){
      nodes.push(elem('option','未找到匹配的宝可梦'));
    }else{
      let curBox=null,megaBox=null,otherBox=null;
      for(const item of matched){
        const o=elem('option',item.label);
        o.value=String(item.id);
        if(!q){
          if(item.isMega){
            if(!megaBox){megaBox=document.createElement('optgroup');megaBox.label='超级进化 / 原始回归（支持打字搜「超级」或「Mega」）';nodes.push(megaBox);}
            megaBox.append(o);
          }else if(regCtx?.dexSet?.size&&regCtx.dexSet.has(item.baseId)){
            if(!curBox){curBox=document.createElement('optgroup');curBox.label=(regCtx.label||'当前地区')+'图鉴';nodes.push(curBox);}
            curBox.append(o);
          }else{
            if(!otherBox){otherBox=document.createElement('optgroup');otherBox.label='其他地区图鉴（上方打字可搜全部 '+all.length+' 种）';nodes.push(otherBox);}
            otherBox.append(o);
          }
        }else{
          nodes.push(o);
        }
      }
    }
    addMonPick.replaceChildren(...nodes);
    if(prev&&matched.some(x=>String(x.id)===prev)&&!q)addMonPick.value=prev;
    else if(matched.length)addMonPick.value=String(matched[0].id);
    else addMonPick.value='';
    renderAddMonList(matched,rawQ);
    syncAddMonBtn();
  }
  if(addMonSearch){
    addMonSearch.addEventListener('input',fillAddMonPicker);
    addMonSearch.addEventListener('compositionend',fillAddMonPicker);
    addMonSearch.addEventListener('change',fillAddMonPicker);
  }
  if(addMonClear)addMonClear.addEventListener('click',()=>{
    if(addMonSearch){addMonSearch.value='';addMonSearch.focus?.();}
    fillAddMonPicker();
  });
  if(addMonPick)addMonPick.addEventListener('change',()=>{
    if(addMonList&&!addMonList.hidden){
      const curVal=String(addMonPick.value||'');
      for(const b of addMonList.children)pressed(b,b.getAttribute?.('data-mon-id')===curVal);
    }
    syncAddMonBtn();
  });
  if(addMonLevel)addMonLevel.addEventListener('input',syncAddMonBtn);
  for(const b of addMonShinyBtns)b.addEventListener('click',()=>{
    addMonShiny=b.getAttribute('data-add-shiny')==='1';
    for(const x of addMonShinyBtns)pressed(x,(x.getAttribute('data-add-shiny')==='1')===addMonShiny);
    syncAddMonBtn();
  });
  bind('addMonBtn',()=>{
    if(!canLive())return addMonNote('请先进入游戏主界面后再添加。');
    try{
      bootError='';receipt=null;
      const game=gameTable.Game,s=game.S;
      const id=Number(addMonPick?.value);
      if(!Number.isInteger(id)||!game.DEX?.[id])return addMonNote('请先选择一只有效的宝可梦。');
      const rawLv=Math.trunc(Number(addMonLevel?.value));
      const lv=Number.isFinite(rawLv)?Math.max(1,Math.min(100,rawLv)):100;
      if(addMonLevel)addMonLevel.value=String(lv);
      const mon=typeof game.makeMon==='function'
        ?game.makeMon(id,lv,{shiny:addMonShiny})
        :{uid:Math.random().toString(36).slice(2,8),id,level:lv,xp:0,caughtAt:Date.now(),shiny:addMonShiny};
      if(addMonShiny)mon.shiny=true;
      mon.hp=typeof game.maxHp==='function'?game.maxHp(mon):100;
      mon.where='原档添加';
      const itemInfo=getAddMonCatalog().find(x=>x.id===id);
      const isMega=!!(itemInfo?.isMega||game.DEX[id]?.mega||gameTable?.FORMS?.isMega?.(id));
      const isForm=!!(itemInfo?.isForm||gameTable?.FORMS?.isForm?.(id)||id>=10000);
      const home=typeof game.homeHere==='function'?game.homeHere():undefined;
      const ownedList=typeof game.ownedMons==='function'?game.ownedMons():(Array.isArray(s.mons)?s.mons:[]);
      const alreadyOwned=ownedList.find(m=>m&&m.id===id&&!!m.shiny===!!mon.shiny)||null;
      let res=null,addedMon=mon;
      if((isMega||isForm)&&!alreadyOwned){
        // 超级进化与特殊形态（如南瓜精四尺寸、花蓓蓓五色花、四季鹿、彩粉蝶、洛托姆等）确保直接入库并录入图鉴，不被重复/未开区判定拦截。
        if(typeof game.receive==='function'){
          res=game.receive(mon,home?{home}:{});
          if(res?.dup){
            res=null;
            if(Array.isArray(s.mons))s.mons.push(mon);
            if(typeof game.registerDex==='function')game.registerDex(id,mon.shiny,home,false);
          }else if(res?.mon){addedMon=res.mon;}
        }else{
          if(Array.isArray(s.mons))s.mons.push(mon);
          if(typeof game.registerDex==='function')game.registerDex(id,mon.shiny,home,false);
        }
      }else if(typeof game.receive==='function'){
        res=game.receive(mon,home?{home}:{});
        if(res?.mon&&!res?.dup)addedMon=res.mon;
      }else{
        s.mons.push(mon);
        if(typeof game.registerDex==='function')game.registerDex(id,mon.shiny,home);
      }
      if(mon.shiny){
        s.seenShiny=obj(s.seenShiny)?s.seenShiny:{};
        s.seenShiny[mon.id]=true;
        if(s.dex?.[mon.id])s.dex[mon.id].shiny=1;
      }
      if(isMega){
        if(!s.dex?.[id]){
          if(typeof game.registerDex==='function')game.registerDex(id,mon.shiny,home,false);
          else{
            s.dex=obj(s.dex)?s.dex:{};
            s.dex[id]={caught:1,firstAt:Date.now(),...(mon.shiny?{shiny:1}:{n:1})};
          }
        }
        const megaMod=gameTable?.Mega;
        const legIds=new Set(
          (typeof megaMod?.legendMegas==='function'&&Array.isArray(megaMod.legendMegas())&&megaMod.legendMegas().length)
            ?megaMod.legendMegas():[71501,71502,73801,73811,73821,73831,73841,77191]
        );
        const targetMon=res?.dup?alreadyOwned:addedMon;
        if(legIds.has(id)&&targetMon){
          syncLegendMegaElite(game,s,id,targetMon,!!mon.shiny);
        }else if(megaMod?.byMega?.[id]?.key){
          const gemKey=megaMod.byMega[id].key;
          const mBox=obj(s.mega)?s.mega:(s.mega={g:{},s:{}});
          const bucket=mon.shiny?(obj(mBox.s)?mBox.s:(mBox.s={})):(obj(mBox.g)?mBox.g:(mBox.g={}));
          const pair=Array.isArray(bucket[gemKey])?bucket[gemKey]:[0,0];
          bucket[gemKey]=[Math.max(0,Math.floor(+pair[0]||0)),Math.max(1,Math.floor(+pair[1]||0))];
        }
        try{gameTable?.Screens?.gems?.render?.();}catch{}
      }
      refreshGameUI();
      if(isMega)try{gameTable?.Cloud?.rush?.();}catch{}
      syncInitialAfterLiveMutation(true);
      const spName=itemInfo?.name||monSpecies(id)||game.DEX[id]?.name||('#'+id);
      const tag=mon.shiny?'★ 闪光 ':'普通 ';
      if(res?.dup){
        addMonNote('当前仓库已拥有'+tag+'「'+spName+' (#'+id+')」，游戏已按规则自动转化为糖果并更新图鉴。');
        recordMem('mon','添加 '+tag+spName+'（转化糖果）');
      }else{
        addMonNote('已实时添加'+tag+'「'+spName+' (#'+id+') Lv.'+lv+'」到当前地区仓库并录入图鉴！');
        recordMem('mon','添加 '+tag+spName+' Lv.'+lv);
      }
    }catch{addMonNote('添加精灵失败，请重试。');}
  });
  const BLOC_ITEMS=Object.freeze([
    {id:'taste-spicy',name:'红色方块',stat:'攻击 · 辣',color:'#ff5a4e',accent:'#ff6b5f'},
    {id:'taste-sour',name:'黄色方块',stat:'防御 · 酸',color:'#ffd23f',accent:'#ffd64f'},
    {id:'taste-dry',name:'蓝色方块',stat:'特攻 · 涩',color:'#4ea3ff',accent:'#5cb0ff'},
    {id:'taste-bitter',name:'绿色方块',stat:'特防 · 苦',color:'#4fd16b',accent:'#5ce27b'},
    {id:'taste-sweet',name:'粉红方块',stat:'速度 · 甜',color:'#ff8ad1',accent:'#ff94d6'},
    {id:'mystery-candy',name:'彩虹方块',stat:'揭晓 / 重抽',color:'linear-gradient(135deg,#ff6b6b,#ffd23f,#4fd16b,#4ea3ff,#d9a8ff)',accent:'#d49eff'}
  ]);
  const blocSelected=new Set(BLOC_ITEMS.map(x=>x.id));
  const blocGrid=el('blocGrid'),blocQty=el('blocQty');
  const blocPresetBtns=[...root.querySelectorAll('#blocPresets button')];
  const blocBtns=new Map(),blocCntEls=new Map();
  function blocNote(msg){label('blocNote',msg);show('blocNote',!!msg);}
  function parsedBlocQty(){
    const n=Math.trunc(Number(blocQty?.value));
    return Number.isFinite(n)&&n>=1?Math.min(99999,n):0;
  }
  function syncBlocBtn(){
    const q=parsedBlocQty(),n=blocSelected.size;
    for(const b of blocPresetBtns)pressed(b,q>0&&Number(b.getAttribute('data-bqty'))===q);
    label('blocAll',n===BLOC_ITEMS.length?'清空':'全选 '+BLOC_ITEMS.length+' 种');
    disabled('addBlocBtn',!n||!q);
    if(!n){label('addBlocBtn','请先选择至少一种宝可方块');return;}
    if(!q){label('addBlocBtn','请输入有效数量（1–99,999）');return;}
    if(n===1){
      const only=BLOC_ITEMS.find(x=>blocSelected.has(x.id));
      label('addBlocBtn','立即添加 '+only.name+' × '+q.toLocaleString('zh-CN'));
    }else{
      label('addBlocBtn','立即添加所选方块（'+n+' 种 × '+q.toLocaleString('zh-CN')+'）');
    }
  }
  function syncBlocUI(){
    const bag=gameTable?.Game?.S?.items||initial?.bag||{};
    for(const item of BLOC_ITEMS){
      const b=blocBtns.get(item.id);
      if(b)pressed(b,blocSelected.has(item.id));
      const cntEl=blocCntEls.get(item.id);
      if(cntEl){
        const cur=Number.isFinite(Number(bag[item.id]))?Math.max(0,Math.trunc(Number(bag[item.id]))):0;
        cntEl.textContent='×'+cur.toLocaleString('zh-CN');
      }
    }
    syncBlocBtn();
  }
  if(blocGrid){
    for(const item of BLOC_ITEMS){
      const b=elem('button');
      b.type='button';
      b.className='blocItem';
      b.style.setProperty?.('--bc',item.accent);
      b.setAttribute('data-bloc-id',item.id);
      const dot=elem('span');
      dot.className='blocDot';
      dot.style.background=item.color;
      const info=elem('span');
      info.className='blocInfo';
      info.append(elem('b',item.name),elem('small',item.stat));
      const cnt=elem('span','×0');
      cnt.className='blocCnt';
      b.append(dot,info,cnt);
      b.addEventListener('click',()=>{
        if(blocSelected.has(item.id))blocSelected.delete(item.id);
        else blocSelected.add(item.id);
        syncBlocUI();
      });
      blocGrid.append(b);
      blocBtns.set(item.id,b);
      blocCntEls.set(item.id,cnt);
    }
    syncBlocUI();
  }
  bind('blocAll',()=>{
    if(blocSelected.size===BLOC_ITEMS.length)blocSelected.clear();
    else for(const item of BLOC_ITEMS)blocSelected.add(item.id);
    syncBlocUI();
  });
  for(const b of blocPresetBtns)b.addEventListener('click',()=>{
    const q=Number(b.getAttribute('data-bqty'))||50;
    if(blocQty)blocQty.value=String(q);
    syncBlocBtn();
  });
  if(blocQty)blocQty.addEventListener('input',syncBlocBtn);
  bind('addBlocBtn',()=>{
    if(!canLive())return blocNote('请先进入游戏主界面后再添加宝可方块。');
    const q=parsedBlocQty();
    if(!q)return blocNote('请输入 1 到 99,999 之间的有效数量。');
    const chosen=BLOC_ITEMS.filter(x=>blocSelected.has(x.id));
    if(!chosen.length)return blocNote('请先勾选至少一种宝可方块。');
    try{
      bootError='';receipt=null;
      const s=gameTable.Game.S;
      if(!obj(s.items))s.items={};
      const names=[];
      for(const item of chosen){
        const prev=Number.isSafeInteger(s.items[item.id])&&s.items[item.id]>=0?s.items[item.id]:0;
        s.items[item.id]=Math.min(999999,prev+q);
        names.push(item.name.replace('方块',''));
      }
      refreshGameUI();
      syncInitialAfterLiveMutation(false);
      syncBlocUI();
      const summary=chosen.length===BLOC_ITEMS.length
        ?'全 6 种宝可方块各 +'+q.toLocaleString('zh-CN')
        :names.join('/')+'方块各 +'+q.toLocaleString('zh-CN');
      blocNote('已实时添加到背包：'+summary+'！可在宝可梦详情 → 口味页直接使用。');
      recordMem('bag','添加'+summary);
    }catch{blocNote('添加宝可方块失败，请重试。');}
  });
  let forcedSeason='',boostRareOn=false;
  let savedPhenomChance=null,savedHordeChance=null;
  resetEnvHook=()=>{forcedSeason='';if(boostRareOn)applyBoostRare(false);};
  const dayBtns=[...root.querySelectorAll('#envDay button')];
  const seasonBtns=[...root.querySelectorAll('#envSeason button')];
  const weatherSelect=el('envWeather');
  function applyBoostRare(on){
    const cfg=gameTable?.CONFIG;
    if(!cfg)return false;
    if(on){
      if(cfg.PHENOMENA&&Array.isArray(cfg.PHENOMENA.CHANCE)){
        if(!savedPhenomChance)savedPhenomChance=cfg.PHENOMENA.CHANCE.slice();
        cfg.PHENOMENA.CHANCE[0]=1;cfg.PHENOMENA.CHANCE[1]=1;
      }
      if(cfg.HORDE&&typeof cfg.HORDE.CHANCE==='number'){
        if(savedHordeChance===null)savedHordeChance=cfg.HORDE.CHANCE;
        cfg.HORDE.CHANCE=1;
      }
      boostRareOn=true;
    }else{
      if(savedPhenomChance&&cfg.PHENOMENA&&Array.isArray(cfg.PHENOMENA.CHANCE)){
        cfg.PHENOMENA.CHANCE[0]=savedPhenomChance[0];cfg.PHENOMENA.CHANCE[1]=savedPhenomChance[1];
      }
      if(savedHordeChance!==null&&cfg.HORDE)cfg.HORDE.CHANCE=savedHordeChance;
      savedPhenomChance=null;savedHordeChance=null;
      boostRareOn=false;
    }
    return true;
  }
  function syncEnvUI(){
    const curDay=gameTable?.DAYTIME?.forced||'';
    for(const b of dayBtns)pressed(b,(b.getAttribute('data-day')||'')===curDay);
    for(const b of seasonBtns)pressed(b,(b.getAttribute('data-season')||'')===forcedSeason);
    const curW=gameTable?.WEATHER?.forced||'';
    if(weatherSelect&&weatherSelect.value!==curW)weatherSelect.value=curW;
    if(el('boostRare')){el('boostRare').setAttribute('aria-checked',String(boostRareOn));label('boostRare',boostRareOn?'已开启':'已关闭');}
    if(el('landFix')){el('landFix').setAttribute('aria-checked',String(landscapeFixOn));label('landFix',landscapeFixOn?'已开启':'已关闭');}
  }
  function envNote(msg){label('unlockNote',msg);show('unlockNote',!!msg);}
  function envStatus(msg){label('envStatusNote',msg);show('envStatusNote',!!msg);}
  function hatchNote(msg){label('hatchNote',msg);show('hatchNote',!!msg);}
  function syncPackUI(){
    let count=0;
    for(const k of PACK_KEYS){
      const cb=el(PACK_IDS[k]);
      if(cb){cb.checked=!!mem.pack[k];if(cb.checked)count++;}
    }
    label('pkAll',count===PACK_KEYS.length?'清空选择':'全选 '+PACK_KEYS.length+' 项');
    label('runUnlockPack',count?'一键执行所选解锁（已选 '+count+' 项）':'请先勾选至少 1 项');
    disabled('runUnlockPack',count===0);
  }
  for(const k of PACK_KEYS){
    const cb=el(PACK_IDS[k]);
    if(cb)cb.addEventListener('change',()=>{
      mem.pack[k]=!!cb.checked;saveMem();syncPackUI();
    });
  }
  bind('pkAll',()=>{
    const allOn=PACK_KEYS.every(k=>!!mem.pack[k]);
    for(const k of PACK_KEYS)mem.pack[k]=!allOn;
    saveMem();syncPackUI();
  });
  for(const b of dayBtns)b.addEventListener('click',()=>{
    const v=b.getAttribute('data-day')||null;
    if(!gameTable?.DAYTIME?.force)return envStatus('等待游戏载入昼夜系统后再试。');
    try{
      gameTable.DAYTIME.force(v);
      try{gameTable.App?.refresh?.();}catch{}
      syncEnvUI();
      saveLivePrefs();
      recordMem('world',v?'昼夜设为「'+b.textContent+'」':'恢复自动昼夜');
      envStatus(v?'已强制切换昼夜为「'+b.textContent+'」（实时生效）。':'已恢复游戏自动昼夜。');
    }catch{envStatus('切换昼夜失败，请刷新后重试。');}
  });
  if(weatherSelect)weatherSelect.addEventListener('change',()=>{
    const v=weatherSelect.value||null;
    if(!gameTable?.WEATHER?.force)return envStatus('等待游戏载入天气系统后再试。');
    try{
      gameTable.WEATHER.force(v);
      try{gameTable.App?.refresh?.();}catch{}
      syncEnvUI();
      saveLivePrefs();
      const txt=weatherSelect.selectedOptions?.[0]?.textContent||v||'自动';
      recordMem('world',v?'天气设为「'+txt.replace(/\s+\S+$/,'')+'」':'恢复自动天气');
      envStatus(v?'已强制切换天气为「'+txt+'」（实时生效）。':'已恢复游戏自动天气。');
    }catch{envStatus('切换天气失败，请刷新后重试。');}
  });
  for(const b of seasonBtns)b.addEventListener('click',()=>{
    const v=b.getAttribute('data-season')||null;
    if(!gameTable?.DAYTIME?.forceSeason)return envStatus('等待游戏载入季节系统后再试。');
    try{
      forcedSeason=v||'';
      gameTable.DAYTIME.forceSeason(v);
      try{gameTable.App?.refresh?.();}catch{}
      syncEnvUI();
      saveLivePrefs();
      recordMem('world',v?'季节设为「'+b.textContent+'季」':'恢复自动季节');
      envStatus(v?'已强制切换季节为「'+b.textContent+'季」（实时生效）。':'已恢复游戏自动季节。');
    }catch{envStatus('切换季节失败，请刷新后重试。');}
  });
  bind('boostRare',()=>{
    if(!canLive()||!gameTable?.CONFIG)return envStatus('请先进入游戏主界面后再点击。');
    try{
      bootError='';receipt=null;
      applyBoostRare(!boostRareOn);
      syncEnvUI();saveLivePrefs();show('stop',running()||boostRareOn);show('actions',(activeSec==='mon'||activeSec==='bag')&&!!initial||running()||boostRareOn);
      recordMem('world',boostRareOn?'开启 现象/群体战 100%':'关闭 现象/群体战 100%');
      envStatus(boostRareOn?'已开启「现象 / 群体战 100%」：合众路线必刷现象怪，卡洛斯路线必刷群体战（小碎钻秒出）。':'已恢复现象与群体战原版概率。');
    }catch{envStatus('切换现象/群体战概率失败，请重试。');}
  });
  bind('landFix',()=>{
    applyLandscapeFix(!landscapeFixOn,true);
    syncEnvUI();
    recordMem('world',landscapeFixOn?'开启 手机横屏适配':'关闭 手机横屏适配');
    envStatus(landscapeFixOn?'已开启手机横屏全视野适配：横屏时自动紧凑顶栏与侧栏，完整显示 6 只出战、战斗框与倍速栏。':'已关闭手机横屏布局适配，恢复游戏默认横屏样式。');
  });
  function execGrantUnlock(s){
    s.items=obj(s.items)?s.items:{};
    let added=0;
    for(const [k,need] of UNLOCK_ITEMS){
      const cur=Number(s.items[k])||0;
      if(cur>=need)continue;
      s.items[k]=need;added++;
    }
    return added;
  }
  function execFinishQuests(game,s){
    s.stats=obj(s.stats)?s.stats:{};
    s.stats.byReg=obj(s.stats.byReg)?s.stats.byReg:{};
    s.stats.byReg.sinnoh=obj(s.stats.byReg.sinnoh)?s.stats.byReg.sinnoh:{};
    s.adv=obj(s.adv)?s.adv:{};
    s.adv.questFrom=obj(s.adv.questFrom)?s.adv.questFrom:{};
    s.elite=obj(s.elite)?s.elite:{};
    const maxNeed=Math.max(...EGG_QUESTS.map(q=>q[1]));
    const curHatched=Number.isFinite(Number(s.stats.hatched))?Math.max(0,Math.trunc(Number(s.stats.hatched))):0;
    const targetHatched=Math.max(curHatched,maxNeed);
    let changed=0;
    if(curHatched<targetHatched){s.stats.hatched=targetHatched;changed++;}
    for(const [key,need] of EGG_QUESTS){
      const wantFrom=Math.max(0,targetHatched-need);
      const prev=s.adv.questFrom[key];
      if(!Number.isFinite(prev)||targetHatched-prev<need){s.adv.questFrom[key]=wantFrom;changed++;}
    }
    if((Number(s.stats.byReg.sinnoh.trainers)||0)<1000){s.stats.byReg.sinnoh.trainers=1000;changed++;}
    if((Number(s.stats.ko)||0)<30000){s.stats.ko=30000;changed++;}
    const nowMs=typeof game.now==='function'?game.now():Date.now();
    for(const [zoneId,tier] of ELITE_QUESTS){
      const cur=obj(s.elite[zoneId])?s.elite[zoneId]:{};
      const curR=obj(cur.r)?cur.r:{t:0,ats:{}};
      if((curR.t||0)<tier){
        curR.t=tier;curR.ats=obj(curR.ats)?curR.ats:{};
        for(let lv=1;lv<=tier;lv++)if(!curR.ats[lv])curR.ats[lv]=nowMs;
        cur.r=curR;cur.t=Math.max(Number(cur.t)||0,tier);
        s.elite[zoneId]=cur;changed++;
      }
    }
    return changed;
  }
  function execOpenDoors(s){
    s.zoneDoors=obj(s.zoneDoors)?s.zoneDoors:{};
    let opened=0;
    for(const k of STONE_DOORS){if(!s.zoneDoors[k]){s.zoneDoors[k]=1;opened++;}}
    return opened;
  }
  function execGrantEvo(s){
    s.items=obj(s.items)?s.items:{};
    let added=0;
    for(const k of EVO_ITEMS){if((s.items[k]||0)<10){s.items[k]=10;added++;}}
    return added;
  }
  // 同步写入官方传说 Mega 团体战捕获记录 (s.elite[id].mc / .cx 与 fix1512 标记)，
  // 防止切换设备云同步登录或刷新时被游戏 Game.load() 内置的 73821（原始盖欧卡）校验清理掉普通与异色超级石。
  function syncLegendMegaElite(game,s,id,mon,isShiny){
    if(!s||!mon||!mon.uid)return false;
    const now=typeof game?.time==='function'?game.time():Date.now();
    if(!obj(s.elite))s.elite={};
    const rec=obj(s.elite[id])?s.elite[id]:(s.elite[id]={});
    if(!obj(rec.r))rec.r={t:0,ats:{}};
    let changed=false;
    if(id===73821){
      if(s.fix1512!==1){s.fix1512=1;changed=true;}
      if(s.fix1512r!==1){s.fix1512r=1;changed=true;}
      if(s.fix1512c!==1){s.fix1512c=1;changed=true;}
      if(obj(rec.got)&&rec.got[1]==='capture'){delete rec.got[1];changed=true;}
    }
    if(!isShiny){
      if(!obj(rec.mc))rec.mc={};
      if(!rec.mc.caught){rec.mc.caught=now;changed=true;}
      if(!(rec.mc.tries>=1)){rec.mc.tries=1;changed=true;}
      if(rec.mc.uid!==mon.uid){rec.mc.uid=mon.uid;changed=true;}
    }else{
      if(!obj(rec.cx))rec.cx={};
      if(!rec.cx.won){rec.cx.won=now;changed=true;}
      if(!rec.cx.caught){rec.cx.caught=now;changed=true;}
      if(!(rec.cx.tries>=1)){rec.cx.tries=1;changed=true;}
      if(rec.cx.uid!==mon.uid){rec.cx.uid=mon.uid;changed=true;}
    }
    return changed;
  }
  function execGrantMega(game,s){
    const mega=gameTable?.Mega;
    if(!mega||!Array.isArray(mega.GEMS)||typeof mega.give!=='function')return null;
    let normal=0,shiny=0,legNormal=0,legShiny=0,eliteSynced=0;
    for(const gem of mega.GEMS){
      if(!gem?.key)continue;
      if(!(typeof mega.found==='function'&&mega.found(gem.key,false))){
        if(mega.give(gem.key,false,1))normal++;
      }
      if(!(typeof mega.found==='function'&&mega.found(gem.key,true))){
        if(mega.give(gem.key,true,1))shiny++;
      }
    }
    const legFallback=[71501,71502,73801,73811,73821,73831,73841,77191];
    const legIds=(typeof mega.legendMegas==='function'&&Array.isArray(mega.legendMegas())&&mega.legendMegas().length)
      ?mega.legendMegas():legFallback;
    if(game&&s){
      const home=typeof game.homeHere==='function'?game.homeHere():undefined;
      for(const id of legIds){
        if(!Number.isInteger(id)||(game.DEX&&!game.DEX[id]))continue;
        for(const isShiny of [false,true]){
          const ownedList=typeof game.ownedMons==='function'?game.ownedMons():(Array.isArray(s.mons)?s.mons:[]);
          let mon=ownedList.find(m=>m&&m.id===id&&!!m.shiny===isShiny)||null;
          const hasDex=isShiny?!!s.dex?.[id]?.shiny:(typeof mega.caught==='function'?!!mega.caught(id):!!s.dex?.[id]);
          const added=!mon||!hasDex;
          if(!mon){
            mon=typeof game.makeMon==='function'
              ?game.makeMon(id,100,{shiny:isShiny})
              :{uid:Math.random().toString(36).slice(2,8),id,level:100,xp:0,caughtAt:Date.now(),shiny:isShiny};
            if(isShiny)mon.shiny=true;
            mon.hp=typeof game.maxHp==='function'?game.maxHp(mon):100;
            mon.where='原档添加';
            if(typeof game.receive==='function')game.receive(mon,home?{home}:{});
            else if(Array.isArray(s.mons))s.mons.push(mon);
          }
          if(!hasDex){
            if(typeof game.registerDex==='function'){
              game.registerDex(id,isShiny,home,false);
            }else{
              s.dex=obj(s.dex)?s.dex:{};
              const d=s.dex[id]||(s.dex[id]={caught:0,firstAt:Date.now()});
              d.caught=Math.max(1,d.caught||0);
              if(isShiny)d.shiny=1;else d.n=1;
            }
          }
          if(isShiny){
            s.seenShiny=obj(s.seenShiny)?s.seenShiny:{};
            s.seenShiny[id]=true;
            if(s.dex?.[id])s.dex[id].shiny=1;
          }
          if(mon&&syncLegendMegaElite(game,s,id,mon,isShiny))eliteSynced++;
          if(added){if(isShiny)legShiny++;else legNormal++;}
        }
      }
    }
    try{gameTable?.Screens?.gems?.render?.();}catch{}
    return {normal,shiny,legNormal,legShiny,eliteSynced,total:normal+shiny+legNormal+legShiny+eliteSynced};
  }
  bind('runUnlockPack',()=>{
    if(!canLive())return envNote('请先进入游戏主界面后再执行。');
    try{
      bootError='';receipt=null;
      const game=gameTable.Game,s=game.S;
      const picked=PACK_KEYS.filter(k=>!!mem.pack[k]);
      if(!picked.length)return envNote('请先勾选至少 1 项要执行的解锁内容。');
      const reports=[],shortTags=[];
      if(mem.pack.unlock){
        const n=execGrantUnlock(s);
        reports.push(n?'补齐收集/解锁道具 '+n+' 种':'收集/解锁道具已齐全');
        shortTags.push('收集道具');
      }
      if(mem.pack.quests){
        const n=execFinishQuests(game,s);
        reports.push(n?'完成地区收集/计数任务 '+n+' 项':'收集/计数任务均已达标');
        shortTags.push('计数任务');
      }
      if(mem.pack.doors){
        const n=execOpenDoors(s);
        reports.push(n?'开启石碑门 '+n+' 扇':'6 扇石碑门均已开启');
        shortTags.push('石碑门');
      }
      if(mem.pack.evo){
        const n=execGrantEvo(s);
        reports.push(n?'进化道具补满 '+n+' 种':'29 种进化道具已达 10+');
        shortTags.push('进化道具');
      }
      if(mem.pack.mega){
        const r=execGrantMega(game,s);
        if(!r)reports.push('未检测到 Mega 系统');
        else if(!r.total)reports.push('普通/异色 Mega 石与传说超级进化均已集齐');
        else{
          const parts=[];
          if(r.normal)parts.push('普通石 '+r.normal+' 颗');
          if(r.shiny)parts.push('异色石 '+r.shiny+' 颗');
          if(r.legNormal||r.legShiny)parts.push('传说超级进化 '+(r.legNormal+r.legShiny)+' 只');
          if(r.eliteSynced&&!(r.normal||r.shiny||r.legNormal||r.legShiny))parts.push('修复云同步防清校验 '+r.eliteSynced+' 项');
          reports.push('补齐 '+parts.join('、'));
        }
        if(r)shortTags.push('全Mega石');
      }
      refreshGameUI();
      if(mem.pack.mega)try{gameTable?.Cloud?.rush?.();}catch{}
      syncInitialAfterLiveMutation(!!mem.pack.mega);
      if(shortTags.length)recordMem('world','执行：'+shortTags.join(' + '));
      envNote('已实时生效：'+reports.join('；')+'。');
    }catch{envNote('执行解锁整合包失败，请重试。');}
  });
  bind('hatchReady',()=>{
    if(!canLive())return hatchNote('请先进入游戏主界面后再点击。');
    try{
      bootError='';receipt=null;
      const game=gameTable.Game,s=game.S;
      try{game.pensionTick?.();}catch{}
      const eggs=Array.isArray(s.pension?.eggs)?s.pension.eggs:[];
      if(!eggs.length)return hatchNote('培育屋当前没有正在孵化的蛋。');
      const nowMs=typeof game.now==='function'?game.now():Date.now();
      let ready=0;
      for(const egg of eggs){
        if(!egg||typeof egg!=='object')continue;
        if(!Number.isFinite(egg.hatchAt)||egg.hatchAt>nowMs){
          egg.hatchAt=nowMs-1000;
          if(Number.isFinite(egg.laidAt)&&egg.laidAt>egg.hatchAt-1000)egg.laidAt=egg.hatchAt-60000;
          ready++;
        }
      }
      refreshGameUI();
      syncInitialAfterLiveMutation(false);
      recordMem('mon',ready?'培育屋 '+ready+' 颗蛋立即就绪':'培育屋 '+eggs.length+' 颗蛋已就绪');
      hatchNote(ready?'已将培育屋中 '+ready+' 颗蛋设为立即就绪，进入培育屋点击即可孵化！':'培育屋里的 '+eggs.length+' 颗蛋均已就绪，可直接点击孵化。');
    }catch{hatchNote('设置培育屋蛋就绪失败，请重试。');}
  });
  for(const c of [...root.querySelectorAll('[data-open-sec]')]){
    c.addEventListener('click',()=>openSection(c.getAttribute('data-open-sec')));
  }
  bind('secBack',()=>openSection(''));
  bind('memBanner',()=>{if(mem.lastSec)openSection(mem.lastSec);});
  bind('close',close);bind('retry',()=>{open();readEditor();});bind('editSave',()=>openSection('bag'));bind('undo',undo);
  function togglePause(){
    if(loading||pending)return;
    if(!manual){
      note='';manual=true;wbCatchPaused=true;
      if(pace.waiting())pace.stop();
      suspendGame();
      stock?.pause?.();
      renderSpeed();
      if(cover.hidden)mark();else close();
      return;
    }
    manual=false;wbCatchPaused=false;
    const state=document.getElementById('save-btn')?.getAttribute('data-state');
    if(opts.a&&state&&!sameAccountGuestSync(state)){changed();return;}
    stock?.resume?.();
    restUntil=0;
    if(!cover.hidden)close();
    afterPaint(()=>{
      if(manual||document.hidden)return;
      if(checkScene()&&resumeFive)resumeAfterSettings();
      renderSpeed();mark();
    });
  }
  bind('holdTools',togglePause);
  bind('stop',()=>{
    manual=false;forcedSeason='';restoredFromPrefs=false;pendingEnvPrefs=null;pendingAllPrefs=null;
    try{local?.removeItem(PREFS_KEY);}catch{}
    if(boostRareOn)applyBoostRare(false);stopRunning();syncEnvUI();renderSpeed();note='已停止全部功能并清空自动恢复记录。现有金币、等级、库存和捕捉进度保留。';mark();open();
  });
  bind('apply',()=>propose()); bind('back',()=>review(false)); bind('start',apply);
  bind('slow',()=>shortcut(1)); bind('fast',()=>shortcut(3));
  for(const n of CUSTOM_SPEEDS)bind('sp'+n,()=>selectCustomSpeed(n));
  bind('map',()=>shortcut('map')); bind('skip',()=>shortcut('skip'));
  cover.addEventListener('click',e=>{if(e.target===cover) close();});
  root.addEventListener('keydown',e=>{
    e.stopPropagation();
    if (e.key==='Escape') {e.preventDefault(); pending ? review(false) : activeSec ? openSection('') : close();}
    if(e.key==='Tab' && !cover.hidden) {
      const stops=[...root.querySelectorAll('button:not(:disabled),input:not(:disabled),select,summary')]
        .filter(el=>el.getClientRects().length);
      if(e.shiftKey && root.activeElement===stops[0]) {e.preventDefault();stops[stops.length-1]?.focus();}
      else if(!e.shiftKey && root.activeElement===stops[stops.length-1]) {e.preventDefault();stops[0]?.focus();}
    }
  });
  ['click','keyup','pointerdown','pointerup','touchstart','touchend'].forEach(type=>
    root.addEventListener(type,e=>e.stopPropagation(),{passive:true}));
  let launcherY=null,launcherLeft=false;
  function place(y,left) {
    positioned=true;
    launcherLeft=!!left;
    const vh=window.visualViewport?.height||window.innerHeight;
    const clamped=Math.max(12,Math.min(vh-60,y));
    launcherY=clamped;
    const pad = 'calc(8px + env(safe-area-inset-'+(left?'left':'right')+'))';
    launcher.style.left=left?pad:'auto'; launcher.style.right=left?'auto':pad;
    launcher.style.top='0px';
    launcher.style.transform='translate3d(0,'+Math.round(clamped)+'px,0)';
  }
  // 桌面鼠标拖动与触屏轻触共用同一个浮钮。
  let longPress=false;
  launcher.addEventListener('pointerdown',e=>{
    if(e.isPrimary===false||e.button>0||!cover.hidden)return;
    if(e.pointerType==='mouse')try{launcher.setPointerCapture?.(e.pointerId);}catch{}
    tapEpoch++;longPress=dragged=false;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,base:null};
    // 面板本身有问题时也能直接暂停。抬手、拖动、切换窗口都使本次长按失效。
    const ticket=tapEpoch;
    setTimeout(()=>{
      if(ticket!==tapEpoch||!drag||dragged||!cover.hidden||loading||document.hidden)return;
      longPress=true;drag=null;tapEpoch++;
      togglePause();
    },650);
  },{passive:true});
  launcher.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!dragged){
      if(dx*dx+dy*dy<=144)return;
      dragged=true;drag.base=launcher.getBoundingClientRect().top;
      try{launcher.setPointerCapture?.(e.pointerId);}catch{}
    }
    place(drag.base+dy,e.clientX<window.innerWidth/2);
  },{passive:true});
  launcher.addEventListener('pointerup',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    drag=null;
    if(dragged||e.pointerType!=='touch')return;
    const ticket=tapEpoch;
    setTimeout(()=>{
      if(ticket===tapEpoch&&cover.hidden&&!drag&&!dragged&&!document.hidden)open();
    },100);
  },{passive:true});
  for(const type of ['pointercancel','lostpointercapture']){
    launcher.addEventListener(type,e=>{
      if(!drag||drag.id!==e.pointerId)return;
      drag=null;dragged=true;tapEpoch++;
    },{passive:true});
  }
  const clampLauncher=()=>{if(positioned&&launcherY!=null)place(launcherY,launcherLeft);syncCoverViewport();};
  window.addEventListener('resize',clampLauncher,{passive:true});
  window.visualViewport?.addEventListener?.('resize',clampLauncher,{passive:true});
  window.visualViewport?.addEventListener?.('scroll',syncCoverViewport,{passive:true});
  root.addEventListener('focusout',e=>{
    const tag=e.target?.tagName;
    if(tag!=='INPUT'&&tag!=='SELECT'&&tag!=='TEXTAREA')return;
    setTimeout(()=>{
      if(cover.hidden)return;
      try{window.scrollTo?.(0,0);}catch{}
      syncCoverViewport();
    },80);
    setTimeout(()=>{if(!cover.hidden)syncCoverViewport();},260);
  });
  bind('launcher',e=>{
    tapEpoch++;
    if(longPress){longPress=false;return;}
    if(cover.hidden&&(!dragged||e.detail===0))open(true);
    dragged=false;
  });

  // Chrome 工具栏只能查询界面状态、打开面板和切换暂停，不能提交或读取存档。
  const prefix='pc-editor-120:';
  function desktopState(){
    if(loading)return 'busy';
    if(!cover.hidden)return 'panel';
    if(manual)return 'paused';
    return hasAnyActiveTool()||resumeFive?'active':'ready';
  }
  for(const key of ['status','open','pause','resume']){
    window.addEventListener(prefix+key,()=>{
      const state=desktopState();
      if(key==='open'&&cover.hidden&&!loading)open(true);
      if((key==='pause'&&state==='active')||(key==='resume'&&state==='paused'))togglePause();
      window.dispatchEvent(new CustomEvent(prefix+'result',{detail:desktopState()}));
    });
  }
  document.addEventListener('keydown',e=>{
    if(!e.isTrusted||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!=='KeyP'||e.repeat||
       e.isComposing||e.defaultPrevented||document.hidden||loading)return;
    if(e.target?.isContentEditable||e.target?.closest?.('input,textarea,select'))return;
    e.preventDefault();e.stopPropagation();
    if(cover.hidden)open(true);
    else el('close').focus?.({preventScroll:true});
  },true);

  function changed() {
    if(loading)return;
    manual=false;stopRunning();renderSpeed();receipt=null;bootError='检测到其他页面写入存档或账号变化，已停止所有开关。请重新核对。';
    if (!cover.hidden) {review(false);block('进度已变化',bootError);}
    mark();
  }
  // 复核仅在冒险空闲时分批处理。与点击和弹窗相撞则丢弃旧快照，稍后重新核对。
  let checking=false;
  const canReview=()=>!manual&&!menuOpen&&!quiet&&!document.hidden&&clock()>=restUntil&&!inMenu();
  function checkSaved(){
    if(loading||checking||(!receipt&&!opts.a))return;
    if(!canReview()){deferredCheck=true;return;}
    const stamp=revision;
    checking=true;
    let reader=null;
    function next(){
      if(loading||(!receipt&&!opts.a)){checking=false;return;}
      if(stamp!==revision||!canReview()){
        reader=null;checking=false;deferredCheck=true;return;
      }
      try{
        if(!reader)reader=readRoster(raw());
        const part=rosterBatch(reader);
        if(!part.done){setTimeout(next,8);return;}
        inspect(part.value);
      }catch{stopRunning();bootError='未能复核本机存档，请在冒险页面核对。';}
      reader=null;checking=false;mark();
    }
    afterPaint(next);
  }
  window.addEventListener('storage',e=>{if(e.key===SAVE||e.key===null)changed();});
  if(receipt||opts.a) {setTimeout(checkSaved,3000);setTimeout(checkSaved,12000);}
  let pulseTimer=null,pulseMatched=false;
  function ensurePulse(){
    if(pulseTimer!=null||loading||(!opts.a&&!wildWanted()))return;
    pulseTimer=setInterval(()=>{
      if(loading||(!opts.a&&!wildWanted())){
        if(typeof clearInterval==='function')clearInterval(pulseTimer);
        pulseTimer=null;pulseMatched=false;return;
      }
      if(manual)return;
      if(bgHidden()){suspendGame();return;}
      const state=document.getElementById('save-btn')?.getAttribute('data-state');
      if(opts.a&&state&&!sameAccountGuestSync(state)){if(pulseMatched)changed();return;}
      if(state)pulseMatched=true;
      const scene=checkScene();
      if(scene&&wildWanted()){try{wild?.checkLink();}catch{} mark();}
    },1000);
  }
  function applyPendingPrefsOnTable(){
    if(!gameTable)return;
    const s=gameTable.Game?.S;
    if(restoredFromPrefs&&opts.a){
      const flag=document.getElementById('save-btn')?.getAttribute('data-state');
      if(flag)opts.guest=(flag==='off');
    }
    if(opts.keys.length&&(!stock||!stock.bound)&&obj(s?.items)){
      for(const k of opts.keys){
        if(!Number.isSafeInteger(s.items[k])||s.items[k]<FLOOR)s.items[k]=FLOOR;
      }
      stock?.stop?.();
      stock=bindLiveFruit(s.items,opts.keys);
    }
    if(pendingAllPrefs&&s){
      const p=pendingAllPrefs;pendingAllPrefs=null;
      if(!p.owner||matchesOwner(s,p.owner,true)){
        const a=liveAnchorFromGame();
        if(a){
          const validKeys=fruitList(p.keys).filter(k=>obj(s.items)&&(s.items[k]||0)>=FLOOR);
          const hasOpt=validKeys.length||p.advance||p.shiny||p.catchAll||p.roamShiny||p.roamCatch||p.legend||p.legendShiny||p.ko;
          if(hasOpt){
            opts={v:12,a,keys:validKeys,advance:p.advance,guest:guest(document),
              shiny:p.shiny,catchAll:p.catchAll,roamShiny:p.roamShiny,roamCatch:p.roamCatch,
              legend:p.legend,legendShiny:p.legendShiny,ko:p.ko};
            if(validKeys.length&&obj(s.items))stock=bindLiveFruit(s.items,validKeys);
            syncLiveWild();
          }
          if(p.advance)liveAdvance=true;
          if(p.bgRun)setBgRun(true,false);
          if(p.raidCatch)applyRaidCatch(true,false);
          if(p.multiMega)applyMultiMega(true,false);
          if(p.speed){resumeFive={a,guest:guest(document),mult:p.speed,until:Date.now()+45000,fromPrefs:true};setTimeout(resumeAfterSettings,150);}
          if(p.boostRare||p.day||p.weather||p.season){
            pendingEnvPrefs={boostRare:p.boostRare,day:p.day,weather:p.weather,season:p.season};
          }
          restoredFromPrefs=true;
        }
      }
    }
    if(pendingEnvPrefs){
      const e=pendingEnvPrefs;pendingEnvPrefs=null;
      if(e.boostRare)try{applyBoostRare(true);}catch{}
      if(e.day)try{gameTable.DAYTIME?.force?.(e.day);}catch{}
      if(e.weather)try{gameTable.WEATHER?.force?.(e.weather);}catch{}
      if(e.season)try{forcedSeason=e.season;gameTable.DAYTIME?.forceSeason?.(e.season);}catch{}
      try{gameTable.App?.refresh?.();}catch{}
    }
    advance=advanceOn();shiny=opts.shiny;catchAll=opts.catchAll;roamShiny=opts.roamShiny;roamCatch=opts.roamCatch;legend=opts.legend;legendShiny=opts.legendShiny;ko=opts.ko;
    syncEnvUI();switches();syncHubUI();mark();
    if(resumeFive)setTimeout(resumeAfterSettings,150);
  }
  if(gameTable)applyPendingPrefsOnTable();
  else gameReadyHooks.push(applyPendingPrefsOnTable);
  ensurePulse();
  mark();
}
if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',mount,{once:true});
else mount();
})();
