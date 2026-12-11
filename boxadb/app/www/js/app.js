'use strict';
import * as BoxTerm from './terminal.js';
import * as Icons from './icons.js';
// 诊断数据出口：app.js 不直接 import tango（它是懒加载的），这里挂一个取数函数
let __diagGetter = null; window.__boxadbDiag = () => (__diagGetter ? __diagGetter() : Promise.resolve({}));

// 自托管形态（Docker / 飞牛）由服务端注入该 meta；此形态下桥在 NAS 上，USB 入口不渲染。
const SELF_HOSTED = true;  // 飞牛=NAS 应用，永不自助 USB；此常量由 patch-app-fnos.py 钉死
// 诊断面板：只有 URL 带 ?diag=1 才出现，正常使用时界面里完全看不到
const DIAG = typeof location !== 'undefined' && location.search.includes('diag=1');

const state = {
  connected: false,
  connecting: false,
  demo: false,
  device: null,
  ip: '',
  prefs: {},
  appsScope: 'third', // 应用管理分组：third 第三方 / system 系统
};

// ── 小工具（function 声明，避免顶层调用时的 TDZ）────────
function $(sel, root = document) { return root.querySelector(sel); }
function $$(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function loadPrefs() { try { return JSON.parse(localStorage.getItem('boxadb') || '{}'); } catch { return {}; } }
function savePrefs() { try { localStorage.setItem('boxadb', JSON.stringify(state.prefs)); } catch {} }
function escapeHtml(s){ return String(s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }
function formatBytes(n){ const u=['B','KB','MB','GB']; let i=0; while(n>=1024&&i<3){n/=1024;i++;} return n.toFixed(n<10&&i?1:0)+' '+u[i]; }
function hue(str){ let h=0; for(let i=0;i<(str||'').length;i++) h=(h*31+str.charCodeAt(i))>>>0; return `hsl(${h%360} 50% 34%)`; }
function toast(msg, kind='info', ms=2800){ const el=document.createElement('div'); el.className='toast'+(kind!=='info'?' '+kind:''); el.textContent=msg; $('#toasts').appendChild(el); setTimeout(()=>{el.style.opacity='0';el.style.transition='opacity .2s';},ms-200); setTimeout(()=>el.remove(),ms); }

// 全屏等待倒计时：大圆环 + 秒数 + 文案；连上、取消或超时即收
const CD_LEN = 339.29;                       // 2πr，r=54
function showCountdown(totalSec, lines, onCancel) {
  const mask = $('#pair-countdown'); if (!mask) return { close: () => {}, left: () => 0 };
  const ta = $('#cd-text-a'), tb = $('#cd-text-b'), num = $('#cd-num'), bar = $('#cd-bar'), btn = $('#cd-cancel');
  if (ta) ta.textContent = (lines && lines[0]) || '请在电视上打开';
  if (tb) tb.textContent = (lines && lines[1]) || '「无线调试」开关';
  let left = totalSec;
  const paint = (s) => { num.textContent = String(s); bar.style.strokeDashoffset = String(CD_LEN * (1 - s / totalSec)); };
  paint(left);
  mask.hidden = false;
  // 秒数由遮罩自己的心跳驱动：探测/握手再慢也不该让它定格
  const timer = setInterval(() => { if (left > 1) { left--; paint(left); } else close(); }, 1000);
  function close() { clearInterval(timer); mask.hidden = true; if (btn) btn.onclick = null; }
  if (btn) btn.onclick = () => onCancel && onCancel();
  return { close, left: () => left };
}

// ── 惰性加载传输层 ─────────────────────────────────────
let _t = null;
async function tango() { if (!_t) { _t = await import('./tango.js'); if (_t.getDiag) __diagGetter = () => _t.getDiag(); } return _t; }

// ── 假设备（仅 ?demo=1 预览用）─────────────────────────
function demoDevice(ip='192.168.66.172'){ return { brand:'ONN', model:'ONN Google TV (Android 14)', android:'Android 14（SDK 34）', cpu:'Amlogic S905X4', gpu:'Mali-G31', arch:'64 位', mem:'可用 1.2 GB / 共 2.9 GB', resolution:'3840 × 2160', appCount:'18 个', uptime:'2 天 6 小时', storageText:'已用 4.1 GB / 共 11 GB（剩 6.9 GB）', storagePct:37, addr:`${ip}:5555` }; }
const DEMO_APPS = [
  { pkg:'com.netflix.ninja', name:'Netflix' }, { pkg:'com.google.android.youtube.tv', name:'YouTube' },
  { pkg:'tv.pluto.android', name:'Pluto TV' }, { pkg:'org.xbmc.kodi', name:'Kodi' },
  { pkg:'com.spotify.tv.android', name:'Spotify' }, { pkg:'com.plexapp.android', name:'Plex' },
];
const DEMO_SYSTEM_APPS = [
  { pkg:'com.android.settings', name:'设置' }, { pkg:'com.android.systemui', name:'系统界面' },
  { pkg:'com.google.android.tv', name:'电视服务' }, { pkg:'com.android.bluetooth', name:'蓝牙' },
  { pkg:'com.google.android.gms', name:'Google 服务', disabled:true }, { pkg:'com.android.providers.media', name:'媒体存储' },
];

// ── 顶栏 & 连接 ────────────────────────────────────────
function renderStatus() {
  const pill=$('#status-pill'), btn=$('#connect-btn');
  if (state.connecting)     { pill.className='pill busy'; pill.textContent=state.demo?'演示中':'连接中…'; btn.textContent='断开'; btn.disabled=true; }
  else if (state.connected) { const b=(state.device&&state.device.brand)?' · '+state.device.brand:''; pill.className='pill on';   pill.textContent=state.demo?'演示中':`已连接${b}`;   btn.textContent='断开'; btn.disabled=state.demo; }
  else                      { pill.className='pill off';  pill.textContent='未连接'; btn.textContent='连接'; btn.disabled=false; }
  renderDeviceInfo();
  if (typeof updateSummary==='function') updateSummary();
  renderDeviceList();   // 列表实时反映当前连接的那台（已连接/断开）
}
function renderDeviceInfo(){
  const d=state.device;
  const set=(id,v)=>{const e=$(id); if(e) e.textContent=v;};
  set('#i-model',d?.model??'—'); set('#i-brand',d?.brand??'—'); set('#i-android',d?.android??'—');
  set('#i-cpu',d?.cpu??'—'); set('#i-gpu',d?.gpu??'—'); set('#i-arch',d?.arch??'—');
  set('#i-mem',d?.mem??'—'); set('#i-res',d?.resolution??'—');
  set('#i-appcount',d?.appCount??'—'); set('#i-uptime',d?.uptime??'—');
  set('#i-storage',d?.storageText??'—');
  const pct=(d&&d.storagePct)||0;
  const pctEl=$('#i-storage-pct'); if(pctEl) pctEl.textContent=d?`· 已用 ${pct}%`:'';
  const bar=$('#i-storage-bar'); if(bar){ bar.style.width=Math.min(100,pct)+'%'; bar.style.background=pct>90?'var(--danger)':(pct>70?'var(--warn)':'var(--accent)'); }
}
async function doConnect() {
  if (state.demo) return;
  // crypto.subtle 只在安全上下文（https 或 localhost）可用——没有它无法生成 ADB 密钥
  if (!(window.isSecureContext && window.crypto && window.crypto.subtle)) {
    showInsecureDialog(); return;
  }
  const ip=$('#device-ip').value.trim();
  if (state.connected) {
    const T=await tango();
    if (!ip || ip === state.connectedIp) {                 // 空 IP 或就是当前这台 → 断开（保留一键断开手感）
      await T.disconnect(); BoxTerm.closeSession(); Icons.reset();
      state.connected=false; state.device=null; state.connectedIp=''; renderStatus(); toast('已断开','warn'); activateTab('device'); return;
    }
    try { await T.disconnect(); } catch {}                 // 切到另一台 → 先静默断开，继续往下连新的
    BoxTerm.closeSession(); Icons.reset();
    state.connected=false; state.device=null; state.connectedIp=''; renderStatus();
  }
  state.ip=ip; state.prefs.ip=ip; savePrefs();
  state.connecting=true; renderStatus();
  try {
    const T=await tango();
    await T.connect({ ip });
    state.device=await T.fetchDevice(ip);
    state.connected=true; state.connectedIp=ip;
    toast(`已连接：${state.device.brand} ${state.device.model}`);
    renderDiag();
    saveConnectedDevice(ip);
    activateTab('device');
  } catch (err) {
    renderDiag();
    // 端口不对的几种表现都给一次机会：A=5555 没人监听，C=有应答但不是明文 ADB，T=明文撞进加密端口
    if (err && (err.code === 'NEED_PORT' || err.code === 'NEED_PAIRING' || err.code === 'BRIDGE_UNREACHABLE')) {
      if (await autoRecover(ip)) return;          // 以前配过对：静默把端口钉回来，不打扰用户
      showPortDialog(ip, err.code === 'NEED_PAIRING' ? 'NEED_PORT' : err.code); return;
    }
    toast('连接失败：'+err.message,'err',4200);
  } finally { state.connecting=false; renderStatus(); if (state.connected) refreshApps(); }
}

// ── 把调试端口固定回 5555：先试已存凭据自愈，不行再让用户填电视上的两屏 ──
async function finishConnect(T, ip, msg) {
  try { await T.disconnect(); } catch {}
  await T.connect({ ip, authTimeoutMs: 90000, onStall: (why) => handleStall(why, {}) });
  state.device = await T.fetchDevice(ip); state.connected = true; state.connectedIp = ip;
  renderDiag();
  saveConnectedDevice(ip);
  toast(msg || '已连接');
  activateTab('device');
  return true;
}

async function autoRecover(ip) {
  if (!(await pairAvailable())) return false;
  let r;
  try { r = await (await tango()).recoverWireless(ip); } catch { return false; }
  if (r && r.ok) {
    try { return await finishConnect(await tango(), ip, '已自动恢复端口并连上，不用重新配对'); }
    catch { return false; }
  }
  if (r && r.need === 'enable-wireless') return waitWirelessOn(ip, r.hint);
  lastRecover = r && r.need === 'manual-port' ? r : null;
  return false;
}

const WAIT_SEC = 90;
let waitGen = 0;
async function waitWirelessOn(ip, hint) {
  const my = ++waitGen;
  let cancelled = false;
  const ctl = showCountdown(WAIT_SEC, null, () => { cancelled = true; waitGen++; ctl.close(); });
  const T = await tango();
  const stopAt = Date.now() + WAIT_SEC * 1000;
  let busy = false;
  while (!cancelled && waitGen === my && Date.now() < stopAt) {
    if (!busy) {
      busy = true;
      let r2 = null;
      try { r2 = await T.recoverWireless(ip, true); } catch {}
      busy = false;
      if (cancelled || waitGen !== my) break;
      if (r2 && r2.ok) {
        ctl.close();
        toast('检测到无线调试已打开，正在自动固定端口…', 'info', 2600);
        try { return await finishConnect(T, ip, '已自动固定并连上，全程没用到配对码'); } catch { return false; }
      }
      if (r2 && r2.need === 'pair') { ctl.close(); return false; }   // 确实没配过对 / 凭据失效 → 才弹表单
    }
    await new Promise(r => setTimeout(r, 2000));   // 探测节奏 2 秒；秒数由遮罩自己的心跳走
  }
  ctl.close();
  if (cancelled || waitGen !== my) return true;                    // 用户取消 / 已交给新一轮，不再多嘴
  toast('还没检测到盒子的无线调试：确认开关已打开后，再点一次连接', 'warn', 9000);
  return true;
}

// 桥说「没发现无线调试服务」＝十有八九是盒子刚重启，开关自己关了；这种别让用户去输配对码
function needsWirelessOn(hint) {
  if (!hint) return;
  toast(hint, 'warn', 12000);
}

// stall 分两类：有来文＝在等你点「允许」（显示状态块，别报失败）；完全没来文＝疑似 TLS 配对端口
function handleStall(why, ctx = {}) {
  const stall = ctx.stall, m = ctx.m;
  if (why === 'await-allow') {
    const allow = $('#pair-allow');
    if (m && !m.hidden && allow) { allow.hidden = false; allow.scrollIntoView({ block: 'nearest' }); }
    toast('设备已应答，正在等你在电视上点「允许 USB 调试」…', 'warn', 9000);
    return;
  }
  if (stall && m && !m.hidden) stall.hidden = false;
  toast('这个端口是加密端口（无线调试），需要配对', 'warn', 6000);
}

let pairCap = null;
let lastRecover = null;   // 容器等查不到广播的环境：把「请填连接端口」带到弹窗上
// 配对能力以桥的实际应答为准（/discover 404＝这个桥没有配对组件，入口自动隐藏）。
// 不再按形态写死：桌面 Pages + 随包 Node 的桥同样能配对。
async function pairAvailable() {
  if (pairCap === null) { try { pairCap = await (await tango()).wirelessAvailable(); } catch { pairCap = false; } }
  return pairCap;
}

async function showPortDialog(ip, reason){
  const m=$('#port-modal'); if(!m) return;
  const title=$('#port-title'), desc=$('#port-desc');
  const inp=$('#port-input'), hint=$('#port-modal-ip'), ok=$('#port-ok'), cancel=$('#port-cancel');
  const pinp=$('#pair-port-input'), cinp=$('#pair-code-input');
  const pg=$('#pair-group'), det=$('#port-detect'), note=$('#pair-note');
  const canPair = await pairAvailable();
  if (pg) pg.hidden = !canPair;
  if (note) note.hidden = !canPair;
  let disc = null;
  if (canPair) { try { disc = await (await tango()).discoverWireless(ip); } catch { disc = null; } }
  // NAT 容器里查不到广播：这个按钮只会让人白点，直接不显示
  if (det) det.hidden = !canPair;
  if(title) title.textContent = reason !== 'NEED_PORT' ? '这台设备的 5555 端口没有反应'
    : (canPair ? '这个端口不接受明文连接，需要配对' : '这个端口只接受加密连接');
  if (desc && lastRecover && lastRecover.hint) desc.innerHTML = lastRecover.hint;
  else if(desc) desc.innerHTML = reason !== 'NEED_PORT'
    ? '多数是重启后调试端口变成了随机值（安卓 11 以上的电视常见）。填 ① 就能连；要是提示需要配对，再补 ②。我连上后会<b>自动固定成 5555</b>，以后只填 IP 就能连。'
    : (canPair
        ? '端口上确实有服务，但它是安卓 11+「无线调试」的加密端口。把<b>第二屏</b>的配对端口和 6 位配对码填到 ②，我配完对会<b>自动固定成 5555</b>；以后重启也只要开着无线调试就行。'
        : '端口上确实有服务，但它是安卓 11+「无线调试」的加密端口，明文进不去。<b>当前这个版本（连的是本机/容器里的桥）还不能配对</b>：请先用电脑执行一次 <code>adb tcpip 5555</code> 把盒子端口固定下来，之后回到这里只填 IP 就能连。');
  if(hint) hint.textContent = ip;
  if(inp) inp.value = '';
  if(pinp) pinp.value = '';
  if(cinp) cinp.value = '';
  if(ok) ok.textContent = canPair ? '连接并固定端口' : '连接并固定端口';
  const stall=$('#port-stall'); if(stall) stall.hidden = true;
  m.hidden=false;
  const first = canPair && !(inp && inp.value) ? inp
    : (canPair && cinp && !cinp.value ? cinp : inp);
  if (first) setTimeout(()=>first.focus(), 60);
  if(cancel) cancel.onclick=()=>{ m.hidden=true; };
  if(det) det.onclick=async ()=>{
    det.disabled=true; const t0=det.textContent; det.textContent='查找中…';
    try{
      const T=await tango(); const d=await T.discoverWireless((state.ip || $('#device-ip').value || '').trim());
      const c=(d.connect||[])[0], pp=(d.pairing||[])[0];
      if(c&&inp&&!inp.value) inp.value=c.port;
      if(pp&&pinp) pinp.value=pp.port;
      toast(c ? `已自动填入：连接端口 ${c.port}${pp ? '、配对端口 ' + pp.port : ''}${c.paired ? '（这台配过对，② 留空即可）' : ''}` : '没查到无线调试广播：请确认电视上「无线调试」已打开，或手填端口');
      if (disc && disc.discoverable === false) toast('当前网络环境查不到局域网广播，请手填端口', 'warn', 6000);
    }catch(e){ toast('自动查找失败：'+(e&&e.message||e),'err',6000); }
    finally{ det.disabled=false; det.textContent=t0; }
  };
  if(!ok) return;
  ok.onclick=async ()=>{
    const port=Number((inp && inp.value || '').trim());
    const pairPort=Number((pinp && pinp.value || '').trim());
    const code=(cinp && cinp.value || '').trim();
    const wantPair = canPair && (pairPort>0 || code.length>0);
    if (wantPair){
      if(!(Number.isInteger(pairPort)&&pairPort>0&&pairPort<=65535)){ toast('配对端口请填 1-65535 的数字','warn'); return; }
      if(!/^\d{6}$/.test(code)){ toast('配对码是 6 位数字（电视第二屏上那串）','warn'); return; }
    } else if(!Number.isInteger(port) || port<1 || port>65535){ toast('端口请填 1-65535 的数字','warn'); return; }
    ok.disabled=true; ok.textContent='处理中…';
    const stall=$('#port-stall');
    try{
      const T=await tango();
      if (wantPair){
        const r=await T.pairWireless({ host:ip, pairPort, code, connPort:(Number.isInteger(port)&&port>0)?port:undefined });
        if (r.need==='conn-port') { toast('配对成功了，但没找到连接端口：请把 ① 的端口填上再提交一次','warn',8000); if(stall) stall.hidden=true; return; }
        if (!r.pinned) toast(r.hint || '已配对，但端口没固定成功，正在尝试直接连接','warn',7000);
      } else {
        await T.connect({ ip, port, onStall: (why) => handleStall(why, { stall, m }) });
        await T.enableTcpip(5555);
        await T.disconnect();
      }
      // 首次用本页面的钥匙连 5555，设备会弹「允许 USB 调试」：这不是失败，等用户点即可（给足 90 秒）
      await T.connect({ ip, authTimeoutMs: 90000, onStall: (why) => handleStall(why, { stall, m }) });
      state.device=await T.fetchDevice(ip); state.connected=true; state.connectedIp=ip;
      savePrefs();
      m.hidden=true;
      toast('已固定为 5555。第一次连本页面时电视会弹「允许 USB 调试」，点允许即可', '', 9000);
      renderDiag();
      saveConnectedDevice(ip, true);
      activateTab('device');
      const allow=$('#pair-allow'); if (allow) allow.hidden = true;
    }catch(err){
      renderDiag();
      const msg = err && err.message ? err.message : String(err);
      if (err && err.code === 'NEED_PAIRING') {
        // 填的是加密端口但没填 ②：先试已存凭据静默恢复；不行就回到同一个弹窗、聚焦 ②
        if (await autoRecover(ip)) { m.hidden = true; ok.textContent = '连接并固定端口'; return true; }
        showPortDialog(ip, 'NEED_PORT');
        const c2 = $('#pair-code-input'); if (c2) setTimeout(() => c2.focus(), 80);
        return;
      }
      if (/还在等电视|允许 USB 调试/.test(msg)) { toast(msg, 'warn', 12000); ok.textContent='我点过允许了，再连一次'; ok.disabled=false; return; }
      if (err && (err.code==='code'||err.step==='code')) toast('配对码不对或已过期：回到电视那个窗口，重新抄一遍 6 位码','err',8000);
      else if (err && (err.code==='tls'||err.code==='cnxn')) toast('这台设备的配对已失效，请重新开一次配对窗口','err',8000);
      else if (err && err.code==='plaintext') toast('这台设备不需要配对：直接填 IP 连接即可','warn',7000);
      else if (err && err.code==='pair-tls') toast('连不上配对端口：请确认电视上的配对窗口还开着，端口抄的是第二屏那个','err',8000);
      else if (err && err.code==='NEED_PORT') toast('这个端口也连不上：请确认填的是电视上当前显示的端口','err',7000);
      else toast('还是没成功：'+msg,'err',6500);
      ok.textContent='再试一次';
    }finally{
      ok.disabled=false;
      state.connecting=false; renderStatus(); if(state.connected) refreshApps();
    }
  };
}
async function doConnectUsb() {
  if (state.demo) return;
  if (!(window.isSecureContext && window.crypto && window.crypto.subtle)) {
    showInsecureDialog(); return;
  }
  if (state.connected) { toast('已连接；如需换连接方式，请先点上方「断开」。', 'warn'); return; }
  state.connecting=true; renderStatus();
  try {
    const T=await tango();
    try { await T.disconnect(); } catch {}
    await T.connectUsb();
    state.device=await T.fetchDevice('USB');
    state.connected=true; state.connectedIp='';
    toast(`已连接（USB）：${state.device.brand} ${state.device.model}`);
    activateTab('device');
  } catch (err) {
    toast('USB 连接失败：'+err.message,'err',4800);
  } finally { state.connecting=false; renderStatus(); if (state.connected) refreshApps(); }
}
function bindHeader(){
  $('#connect-btn').addEventListener('click', doConnect);
  $('#device-ip').addEventListener('keydown', e=>{ if(e.key==='Enter') doConnect(); });
  const ut=$('#usb-toggle'); if (ut) ut.addEventListener('click', ()=>{ const p=$('#usb-panel'); if (p) p.hidden=!p.hidden; });
  const ub=$('#connect-usb-btn'); if (ub) ub.addEventListener('click', doConnectUsb);
  const uc=$('#usb-close'); if (uc) uc.addEventListener('click', ()=>{ const p=$('#usb-panel'); if (p) p.hidden=true; });
  // HTML 默认 hidden：Pages / 桌面版且浏览器支持 WebUSB 时才显示
  if (!SELF_HOSTED && navigator.usb) { const t=$('#usb-toggle'); if (t) t.hidden=false; }
  else { const p=$('#usb-panel'); if (p) p.hidden=true; }
  state.prefs=loadPrefs();
  if (state.prefs.ip) $('#device-ip').value=state.prefs.ip;
}

// ── 诊断面板（?diag=1）：把连不上的原因分成 A/B/C/D/E 五类显示出来 ──
function renderDiag(){
  if (!DIAG) return;
  const box = $('#diag'); if (!box) return;
  box.hidden = false;
  const T = window.__boxadbDiag;
  Promise.resolve(T && T()).then(d => {
    const lines = [
      '桥地址：' + (d.bridge || '—'),
      '目标：' + (d.target || '未发起'),
      '分类：' + (d.kind || '—'),
      '原文：' + (d.detail || '—'),
      '固定端口(tcpip)：' + (d.tcpip || '未执行'),
    ];
    box.textContent = lines.join('\n');
  }).catch(() => { box.textContent = '诊断数据读取失败'; });
}

// ── 标签页 ─────────────────────────────────────────────
function bindTabs(){
  $$('.tab').forEach(t=>t.addEventListener('click',()=>{
    $$('.tab').forEach(x=>x.classList.remove('active')); t.classList.add('active');
    $$('.panel').forEach(p=>p.classList.add('hidden'));
    const view=$('#view-'+t.dataset.view); view.classList.remove('hidden');
    try { t.scrollIntoView({inline:'center',block:'nearest',behavior:'smooth'}); } catch {}
    if(t.dataset.view==='terminal'){ BoxTerm.open($('#term')); }
    if(t.dataset.view==='text'){ tiRefresh(); }
  }));
}
// 程序主动切到某个标签（连接成功后跳「设备信息」用）
function activateTab(view){
  const t = document.querySelector('.tab[data-view="'+view+'"]'); if (!t) return;
  $$('.tab').forEach(x=>x.classList.remove('active')); t.classList.add('active');
  $$('.panel').forEach(p=>p.classList.add('hidden'));
  const v = $('#view-'+view); if (v) v.classList.remove('hidden');
  try { t.scrollIntoView({inline:'center',block:'nearest',behavior:'smooth'}); } catch {}
}
// 标签条溢出时，用左右箭头引导“还能滑”；能排下时自动隐藏
function bindTabsNav(){
  const tabs=$('#tabs'); if(!tabs) return;
  const L=$('#tabs-left'), R=$('#tabs-right');
  function refresh(){
    const overflow=tabs.scrollWidth-tabs.clientWidth>2;
    const atL=tabs.scrollLeft<=2;
    const atR=tabs.scrollLeft+tabs.clientWidth>=tabs.scrollWidth-2;
    if(L) L.classList.toggle('show', overflow && !atL);
    if(R) R.classList.toggle('show', overflow && !atR);
  }
  const step=()=>Math.max(140, tabs.clientWidth*0.8);
  tabs.addEventListener('scroll',refresh,{passive:true});
  window.addEventListener('resize',refresh);
  if(L) L.addEventListener('click',()=>tabs.scrollBy({left:-step(),behavior:'smooth'}));
  if(R) R.addEventListener('click',()=>tabs.scrollBy({left:step(),behavior:'smooth'}));
  requestAnimationFrame(refresh);
  window.addEventListener('load',refresh);
}

// ── 安装队列 ───────────────────────────────────────────
function detectKind(n){ n=n.toLowerCase();
  if(n.endsWith('.apk'))return{k:'APK',i:'📱'}; if(n.endsWith('.xapk'))return{k:'XAPK',i:'📦'};
  if(n.endsWith('.apkm'))return{k:'APKM',i:'🧱'}; return{k:'未知',i:'❓'};}
function addFiles(files){ const ul=$('#install-queue');
  // 本机文件按钮的范围兜底：iOS 放开 accept、安卓 SAF 不按 accept 过滤，都在这一层挡下非安装包
  const arr=[...files], ok=arr.filter(f=>/\.(apk|xapk|apkm|apks)$/i.test(f.name)), skipped=arr.length-ok.length;
  if(skipped) toast(`已忽略 ${skipped} 个非安装包文件（只支持 .apk/.xapk/.apkm/.apks）`,'warn',5000);
  if(!ok.length) return;
  for(const f of ok){ const {k,i}=detectKind(f.name); const li=document.createElement('li'); li.className='q-item'; li._file=f;
    li.innerHTML=`<div class="q-ic">${i}</div><div class="q-main"><div class="q-name">${escapeHtml(f.name)}</div>
      <div class="q-meta">${formatBytes(f.size)} · ${k} · <span class="status">待安装</span></div><div class="q-bar"><i></i></div></div>
      <span class="badge detect">待安装</span><button class="btn primary q-install">安装</button><button class="q-x" title="移除">×</button>`;
    ul.appendChild(li);
    li.querySelector('.q-x').onclick=()=>{ li.remove(); updateSummary(); };
    li.querySelector('.q-install').onclick=()=>installOne(li);
  }
  updateSummary();
}
function updateSummary(){ const items=$$('#install-queue .q-item'); const n=items.length; const bytes=items.reduce((s,li)=>s+((li._file&&li._file.size)||0),0);
  const sum=$('#queue-summary'); if(sum) sum.textContent = n? `队列 ${n} 个 · ${formatBytes(bytes)}` : '队列为空';
  const all=$('#install-all'); if(all) all.disabled = n===0 || state.demo || !state.connected;
  const clr=$('#clear-queue'); if(clr) clr.disabled = n===0;
}
async function installOne(li){
  const file=li._file; const badge=li.querySelector('.badge'), status=li.querySelector('.status'), btn=li.querySelector('.q-install'), bar=li.querySelector('.q-bar>i');
  if(!state.connected){ toast('请先连接盒子','warn'); return; }
  if(state.demo){ toast('演示模式无设备，连接后才能安装','warn'); return; }
  if(li._installing) return;
  li._installing=true; btn.disabled=true; badge.className='badge detect'; badge.textContent='安装中'; status.textContent='准备…'; bar.style.width='0';
  try{
    const T=await tango();
    await T.installFile(file,(done,total)=>{ const p=Math.min(99,Math.round(done/((total||file.size)||1)*100)); bar.style.width=p+'%'; status.textContent=p+'%'; });
    badge.className='badge ok'; badge.textContent='完成'; bar.style.width='100%'; status.textContent='已安装'; toast(`已安装：${file.name}`);
  }catch(err){ badge.className='badge err'; badge.textContent='失败'; status.textContent=err.message; toast('安装失败：'+err.message,'err',4200); }
  finally{ li._installing=false; btn.disabled=false; updateSummary(); }
}
async function installAll(){ const items=$$('#install-queue .q-item');
  for(const li of items){ const st=li.querySelector('.badge')?.textContent; if(st==='完成'||st==='安装中') continue; await installOne(li); } }
function clearQueue(){ $('#install-queue').innerHTML=''; updateSummary(); }
function bindInstall(){ const dz=$('#dropzone'), input=$('#file-input');
    // 仅 iOS：WebKit 选择器不认 .apk 的 UTI，严格 accept 会整片置灰；用 octet-stream 放开，
    // 且比 */* 少给「照片图库/拍照」两项（那俩对 apk 没用），只留「浏览文件」。
    if (/iP(hone|ad|od)/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
      input.accept = 'application/octet-stream';
    }
  // 拖拽区整体可点=打开文件选择器，但区内的按钮/链接要各自生效，不能顺带弹选择器
  dz.addEventListener('click',e=>{ if(!e.target.closest('button,a')) input.click(); });
  $('#pick-files').addEventListener('click',()=>input.click());
  input.addEventListener('change',()=>{ addFiles(input.files); input.value=''; });
  ['dragenter','dragover'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.add('drag');}));
  ['dragleave','drop'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.remove('drag');}));
  dz.addEventListener('drop',e=>addFiles(e.dataTransfer.files));
  $('#install-all').addEventListener('click',installAll);
  $('#clear-queue').addEventListener('click',clearQueue);
  updateSummary();
}

// ── 应用管理 ───────────────────────────────────────────
async function refreshApps(){ const body=$('#apps-body');
  if(!state.connected){ body.innerHTML='<div class="empty">未连接设备 — 连接后将在此显示应用列表。</div>'; return; }
  const demoList = state.appsScope==='system' ? DEMO_SYSTEM_APPS : DEMO_APPS;
  if(state.demo){ renderAppGrid(demoList); return; }
  body.innerHTML='<div class="empty">正在读取应用列表…</div>';
  try { const T=await tango(); const apps=await T.listApps({scope:state.appsScope}); renderAppGrid(apps); }
  catch(err){ body.innerHTML=`<div class="empty">读取失败：${escapeHtml(err.message)}</div>`; }
}
function renderAppGrid(apps){ Icons.reset(); const q=($('#app-search').value||'').toLowerCase();
  const list=apps.filter(a=>!q||a.name.toLowerCase().includes(q)||a.pkg.toLowerCase().includes(q));
  const body=$('#apps-body'); if(!list.length){ body.innerHTML='<div class="empty">没有匹配的应用</div>'; return; }
  body.innerHTML='<div class="app-grid"></div>'; const g=body.firstElementChild;
  const sys = state.appsScope==='system';
  for(const a of list){ const card=document.createElement('div'); card.className='app-card'+(a.disabled?' off':'');
    const letter=((a.name||a.pkg||'?').trim().charAt(0)||'?').toUpperCase();
    // 第三方：可卸载；系统：不可卸载，只能禁用/启用，其余三个按钮一致
    const dangerBtn = sys
      ? (a.disabled ? '<button class="mini ok" data-act="enable">启用</button>'
                    : '<button class="mini warn" data-act="disable">禁用</button>')
      : '<button class="mini danger" data-act="uninstall">卸载</button>';
    const offTag = a.disabled ? '<span class="tag-off">已禁用</span>' : '';
    card.innerHTML=`<div class="app-ic" data-pkg="${escapeHtml(a.pkg)}" style="background:${hue(a.pkg)};color:#fff;font-weight:700">${escapeHtml(letter)}</div><div class="app-info"><div class="app-name"><span class="app-name-t">${escapeHtml(a.name)}</span>${offTag}</div>
      <div class="app-pkg">${escapeHtml(a.pkg)}</div><div class="app-acts">
      <button class="mini" data-act="launch">启动</button><button class="mini" data-act="stop">强制停止</button>
      ${dangerBtn}<button class="mini" data-act="clear">清除数据</button></div></div>`;
    card.querySelectorAll('.mini').forEach(b=>b.onclick=()=>appAction(b,a)); g.appendChild(card);
  }
  // 首屏已是字母头像；仅连上真机时后台懒加载补真图标（切走/断开会 Icons.reset 取消）
  if(state.connected && !state.demo){ requestAnimationFrame(()=>Icons.attach(g, tango)); }
}
async function appAction(btn,a){ const act=btn.dataset.act;
  if(!state.connected){ toast('未连接设备','warn'); return; }
  if(act==='uninstall' && !confirm(`确认卸载 ${a.name}？`)) return;
  if(act==='clear' && !confirm(`确认清除 ${a.name} 的数据？`)) return;
  if(act==='disable' && !confirm(`确认禁用系统应用「${a.name}」？\n\n禁用后它将停止运行并从桌面消失，可能影响相关系统功能。\n之后可在本列表点「启用」恢复。`)) return;
  if(state.demo){ toast(`（演示）${act}: ${a.pkg}`,'warn'); return; }
  btn.disabled=true;
  try { const T=await tango();
    if(act==='launch') await T.launch(a.pkg);
    else if(act==='stop') await T.forceStop(a.pkg);
    else if(act==='clear') await T.clearData(a.pkg);
    else if(act==='uninstall'){ await T.uninstall(a.pkg); toast(`已卸载 ${a.name}`); await refreshApps(); }
    else if(act==='disable'){ await T.disableApp(a.pkg); toast(`已禁用 ${a.name}`,'warn'); await refreshApps(); }
    else if(act==='enable'){ await T.enableApp(a.pkg); toast(`已启用 ${a.name}`); await refreshApps(); }
  } catch(err){ toast(act+' 失败：'+err.message,'err'); } finally { btn.disabled=false; }
}
function bindApps(){ $('#refresh-apps').addEventListener('click',refreshApps);
  $('#app-search').addEventListener('input',()=>state.connected&&refreshApps());
  $$('#apps-scope .seg-btn').forEach(b=>b.addEventListener('click',()=>{
    if(state.appsScope===b.dataset.scope) return;
    state.appsScope=b.dataset.scope;
    $$('#apps-scope .seg-btn').forEach(x=>{ const on=x===b; x.classList.toggle('active',on); x.setAttribute('aria-selected',on); });
    $('#app-search').value='';
    refreshApps();
  }));
}

// ── 遥控器 ─────────────────────────────────────────────
function bindRemote(){
  $$('#view-remote .rkey, #view-remote .dp').forEach(btn=>btn.addEventListener('click',async()=>{
    if(!state.connected){ toast('未连接设备','warn'); return; }
    btn.classList.add('flash'); setTimeout(()=>btn.classList.remove('flash'),120);
    const code=btn.dataset.key, label=btn.title||btn.textContent.trim();
    if(state.demo){ toast(`（演示）${label} → keyevent ${code}`,'info',1200); return; }
    try { const T=await tango(); await T.keyevent(code); } catch(err){ toast('按键失败：'+err.message,'err'); }
  }));
  $$('#view-remote .action').forEach(btn=>btn.addEventListener('click',()=>runDeviceAction(btn.dataset.act,btn)));
}
async function runDeviceAction(act,btn){
  if(!state.connected){ toast('未连接设备','warn'); return; }
  const names={screenshot:'截屏',reboot:'重启',ntpfix:'修改NTP'};
  const label=names[act]||act;
  if(state.demo && act!=='ntpfix'){ toast(`（演示）${label}`,'warn'); return; }
  if(act==='ntpfix') return ntpFix(btn);
  if(act==='reboot' && !confirm('确认重启盒子？')) return;
  btn.disabled=true;
  try { const T=await tango();
    if(act==='screenshot'){ const blob=await T.screenshot(); downloadBlob(blob, `boxadb-${Date.now()}.png`); toast('已截屏并下载'); }
    else if(act==='reboot'){ await T.reboot(''); toast('已发送重启'); }
  } catch(err){ toast(label+' 失败：'+err.message,'err',4200); } finally { btn.disabled=false; }
}
function downloadBlob(blob,name){ const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000); }

// ── 一键修改 NTP 与网络探测 ──────────────────────────────
// 原生 TV 出厂指向 pool.ntp.org 与 Google 的连通性探测地址，国内取不到 →
// 时间校验失败 + 系统误判无网。这里把 5 项改成国内可用地址，写完必须重启才生效，
// 所以重启交给自定义弹框确认（不用浏览器原生 confirm）。
const NTP_ITEMS = [
  { key:'ntp_server',                       val:'ntp3.aliyun.com',                          label:'时间服务器 → 阿里 NTP' },
  { key:'captive_portal_mode',              val:'1',                                        label:'连通性探测 → 只探测 URL' },
  { key:'captive_portal_detection_enabled', val:'1',                                        label:'开启连通性探测' },
  { key:'captive_portal_use_https',         val:'0',                                        label:'探测走 HTTP' },
  { key:'captive_portal_http_url',          val:'http://connect.rom.miui.com/generate_204',  label:'探测地址 → 小米 204 接口' },
];
function ntpCmd(it){ return `settings put global ${it.key} ${it.val}`; }
function renderNtpList(results){
  $('#ntp-list').innerHTML = NTP_ITEMS.map(it => {
    const st = results.get(it.key) || 'todo';
    const icon = st === 'ok' ? '✓' : st === 'err' ? '!' : '·';
    return `<li class="ntp-item ${st}"><span class="ntp-dot">${icon}</span><span>${it.label}</span><code>${it.key}</code></li>`;
  }).join('');
}
async function ntpFix(btn){
  const m = $('#ntp-modal'); if(!m) return;
  const title = $('#ntp-title'), okBtn = $('#ntp-reboot'), verify = $('#ntp-verify'), warnEl = $('#ntp-warn');
  const results = new Map();
  renderNtpList(results);
  title.textContent = '正在把时间和网络探测改成国内地址';
  okBtn.disabled = true; okBtn.textContent = '🔄 重启盒子并生效';
  verify.hidden = true; warnEl.hidden = true;
  m.hidden = false;
  btn.disabled = true;
  let failed = 0;
  try {
    if (state.demo) {                       // 演示模式：只走界面，不碰设备
      for (const it of NTP_ITEMS){ await sleep(200); results.set(it.key, 'ok'); renderNtpList(results); }
      verify.hidden = false; verify.textContent = '（演示模式）未连接真机，仅演示流程与界面。';
    } else {
      const T = await tango();
      for (const it of NTP_ITEMS){
        try { await T.shell(ntpCmd(it)); results.set(it.key, 'ok'); }
        catch { results.set(it.key, 'err'); failed++; }
        renderNtpList(results);
      }
      // 回读校验：命令没报错不等于系统真存下了，逐项读回来给用户看
      try {
        const out = await T.shell(NTP_ITEMS.map(it => `settings get global ${it.key}`).join(';'));
        const lines = out.split(/\r?\n/).map(s => s.trim());
        const got = NTP_ITEMS.map((it, i) => ({ it, v: lines[i] || '' }));
        const wrong = got.filter(g => g.v !== g.it.val);
        verify.hidden = false;
        verify.innerHTML = '回读校验：' + got.map(g =>
          `<code>${g.it.key}</code>=<b>${escapeHtml(g.v || '空')}</b>`).join('　');
        if (wrong.length){ failed += wrong.length; }
      } catch (err){ verify.hidden = false; verify.textContent = '回读校验失败：' + err.message; }
      if (failed) warnEl.hidden = false;
    }
    title.textContent = failed ? `有 ${failed} 项没能生效` : '已写入，重启后生效';
    okBtn.disabled = false;
  } finally { btn.disabled = false; }
}
function bindNtpModal(){
  const m = $('#ntp-modal'); if(!m) return;
  $('#ntp-close').onclick = () => { m.hidden = true; };
  $('#ntp-reboot').onclick = async () => {
    const b = $('#ntp-reboot'); b.disabled = true; b.textContent = '正在发送重启…';
    try {
      if (!state.demo){ const T = await tango(); await T.reboot(''); }
      m.hidden = true; b.textContent = '🔄 重启盒子并生效';
      toast('已发送重启，等盒子开机后重新填 IP 连接', 'ok', 4200);
    } catch (err){ toast('重启失败：' + err.message, 'err', 4200); }
    finally { b.disabled = false; }
  };
}

// ── 设备列表（存 NAS，跨端共享）──────────────────────────
let _devices = [];
async function devApi(body){
  const T = await tango();
  const r = await fetch(T.BRIDGE_BASE + '/devices', {
    method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin', cache: 'no-store', body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error('设备接口 ' + r.status);
  return r.json();
}
function devName(d){ return d.name || (((d.brand || '') + ' ' + (d.model || '')).trim() || d.ip); }
function devLetter(d){ const n = devName(d); return n ? n.trim().charAt(0).toUpperCase() : '盒'; }
// 品牌 → 图标（www/assets/brands/）。键为归一化后的品牌/别名，值为文件名。
const BRAND_LOGOS = {
  xiaomi:'xiaomi.svg', mi:'xiaomi.svg', redmi:'xiaomi.svg', 小米:'xiaomi.svg', 红米:'xiaomi.svg',
  sony:'sony.svg', google:'google.svg', chromecast:'google.svg', samsung:'samsung.svg', lg:'lg.svg',
  huawei:'huawei.svg', honor:'honor.svg', lenovo:'lenovo.svg', amazon:'amazon.svg', meizu:'meizu.svg',
  vivo:'vivo.svg', oppo:'oppo.svg', oneplus:'oneplus.svg', asus:'asus.svg',
  hisense:'hisense.svg', tcl:'tcl.svg', skyworth:'skyworth.svg', coocaa:'coocaa.svg',
  changhong:'changhong.svg', haier:'haier.svg', letv:'letv.svg', leeco:'letv.svg', 乐视:'letv.svg',
  philips:'philips.svg', xgimi:'xgimi.svg',
  sharp:'sharp.png', pptv:'pptv.png', konka:'konka.png', 康佳:'konka.png', dangbei:'dangbei.png', 当贝:'dangbei.png',
  tmall:'tmall.png', 天猫:'tmall.png', himedia:'himedia.png', onn:'onn.png', toshiba:'toshiba.png', 东芝:'toshiba.png',
  tencent:'jiguang.png', jiguang:'jiguang.png', 极光:'jiguang.png', 腾讯:'jiguang.png',
  phicomm:'phicomm.png', 斐讯:'phicomm.png', zidoo:'zidoo.png', 芝杜:'zidoo.png',
  panasonic:'panasonic.svg', 松下:'panasonic.svg', nvidia:'nvidia.png',
};
function brandLogoFile(d){
  const raw = ((d.brand || '') + ' ' + (d.name || '')).toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
  if (!raw) return null;
  if (BRAND_LOGOS[raw]) return BRAND_LOGOS[raw];
  for (const k in BRAND_LOGOS) {
    const kk = k.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
    if (kk.length >= 3 && (raw === kk || raw.startsWith(kk) || raw.includes(kk))) return BRAND_LOGOS[k];
  }
  return null;
}
function devAvatarHtml(d){
  const logo = brandLogoFile(d);
  if (logo) return `<div class="dev-av logo"><img src="assets/brands/${logo}" alt="" loading="lazy"></div>`;
  return `<div class="dev-av" style="background:${hue(d.ip)}">${escapeHtml(devLetter(d))}</div>`;
}
function devAndroid(d){
  const a = (d.android || '').trim(); if (!a) return '';
  if (!/^[\d.]+$/.test(a)) return a;                       // 非 Android（如 Tizen）原样显示
  const p = a.split('.').slice(0, 2).join('.');            // 7.1.2 → 7.1
  return p ? `Android ${p}` : '';
}
function renderDeviceList(){
  const box = $('#dev-list'); if (!box) return;
  if (!_devices.length){ box.innerHTML = '<div class="dev-empty">还没有保存的设备。连上任意一台会自动收录，或点下方「＋ 添加新设备」。</div>'; return; }
  const curIp = (state.connected && state.connectedIp) ? state.connectedIp : '';
  box.innerHTML = _devices.map(d => {
    const cur = curIp && d.ip === curIp;
    const and = devAndroid(d);
    return `
    <div class="dev-item${d.pinned ? ' pinned' : ''}${cur ? ' cur' : ''}" data-id="${escapeHtml(d.id)}">
      <div class="dev-row">
        ${devAvatarHtml(d)}
        <div class="dev-info">
          <div class="dev-name" title="${escapeHtml(devName(d))}">${d.pinned ? '📌 ' : ''}${escapeHtml(devName(d))}${cur ? '<span class="dev-cur">● 已连接</span>' : ''}</div>
          <div class="dev-sub"><span class="dev-ip">${escapeHtml(d.ip)}</span><span class="dev-ok">已授权·免弹窗</span>${d.wireless ? '<span class="dev-wtag">📶 重启需重开无线调试</span>' : ''}</div>
          ${and ? `<div class="dev-and">${escapeHtml(and)}</div>` : ''}
        </div>
        <span class="dev-conn${cur ? ' off' : ''}">${cur ? '断开' : '连接 ›'}</span>
        <span class="dev-more" data-menu="1" title="置顶 / 重命名 / 删除">⋮</span>
      </div>
    </div>`;
  }).join('');
}
function updateDevBadge(){ const c = $('#dev-count'); if (!c) return; if (_devices.length){ c.textContent = _devices.length; c.hidden = false; } else c.hidden = true; }
async function loadDevices(){ try { const j = await devApi(); _devices = j.devices || []; } catch (e) { _devices = []; } renderDeviceList(); updateDevBadge(); }
async function devAction(action, payload){
  try { const j = await devApi(Object.assign({ action }, payload)); if (j.devices) _devices = j.devices; renderDeviceList(); updateDevBadge(); }
  catch (e) { toast('操作失败：' + e.message, 'err', 3600); }
}
function openDevSheet(){ const m = $('#dev-modal'); if (m){ devAddReset(); const f = $('#dev-found'); if (f){ f.hidden = true; f.innerHTML = ''; } const sb = $('#dev-scan'); if (sb && !_scanning) { sb.classList.remove('busy'); sb.textContent = '🔍 扫描局域网'; } loadDevices(); m.hidden = false; } }
function closeDevSheet(){ const m = $('#dev-modal'); if (m) m.hidden = true; }
function devAddReset(){ const add = $('#dev-add'), form = $('#dev-addform'), ni = $('#dev-new-ip'); if (form) form.hidden = true; if (add) add.style.display = ''; if (ni) ni.value = ''; }
async function devAddConnect(){
  const ni = $('#dev-new-ip'); const ip = ((ni && ni.value) || '').trim();
  if (!/^(?:\d{1,3}\.){3}\d{1,3}$/.test(ip)) { toast('请输入合法 IPv4，如 192.168.66.172', 'warn'); if (ni) ni.focus(); return; }
  $('#device-ip').value = ip; state.ip = ip;
  await doConnect();
  if (state.connected) { devAddReset(); closeDevSheet(); loadDevices(); }   // 连上→关弹层+刷新；需配对时 doConnect 已自动弹配对框
}
// 连上后按 ip 收录品牌+型号；仅网络连接有 ip，演示/USB 跳过。失败不影响连接
async function saveConnectedDevice(ipArg, wirelessHint){
  if (state.demo || !state.connected) return;
  const ip = ipArg || state.ip || ($('#device-ip') ? $('#device-ip').value.trim() : '');
  const dev = state.device || {};
  if (!ip) return;
  state.ip = ip;
  // 无线调试判定：不靠"走的哪条连接路径"，直接问设备——Android 11+ 的「无线调试」开关=全局 adb_wifi_enabled=1。
  // 配对路径已传 true 就信它；否则探测该设置。一旦为真就保留（重启后仍需重开无线调试）。
  let wireless = wirelessHint === true;
  let rel = '';
  if (!wireless) {
    // 仅 Android 11+（SDK≥30）的「无线调试」重启后才失效、需重开；Fire TV 等旧系统 adb_wifi_enabled=1 是持久 tcpip，不算。
    try {
      const T = await tango();
      const sdk = parseInt((await T.shell('getprop ro.build.version.sdk')).trim(), 10) || 0;
      const aw = (await T.shell('settings get global adb_wifi_enabled')).trim();
      wireless = sdk >= 30 && aw === '1';
    } catch (e) { wireless = false; }
  }
  try { const T = await tango(); rel = (await T.shell('getprop ro.build.version.release')).trim(); } catch (e) {}
  try { const j = await devApi({ action: 'add', ip, brand: dev.brand, model: dev.model, wireless, android: rel }); if (j.devices) _devices = j.devices; renderDeviceList(); updateDevBadge(); } catch (e) {}
}
async function connectToDevice(d){ $('#device-ip').value = d.ip; state.ip = d.ip; closeDevSheet(); await doConnect(); }
// ── 扫描局域网（mDNS _adb-tls-connect）──
let _scanning = false;
async function devScan(){
  if (_scanning) return;
  const btn = $('#dev-scan'), hint = $('#dev-scanhint'), found = $('#dev-found');
  const T = await tango();
  _scanning = true; if (btn) { btn.classList.add('busy'); btn.innerHTML = '<span class="dev-spin"></span> 扫描中…'; }
  if (hint) hint.hidden = false; if (found) found.hidden = true;
  try {
    const r = await fetch(T.BRIDGE_BASE + '/scan', { credentials: 'same-origin', cache: 'no-store' });
    const j = await r.json();
    renderScanFound(j.devices || [], j.discoverable !== false);
  } catch (e) {
    if (found) { found.hidden = false; found.innerHTML = '<div class="dev-scanempty">扫描失败：' + escapeHtml(e.message) + '</div>'; }
  } finally {
    _scanning = false; if (btn) { btn.classList.remove('busy'); btn.innerHTML = '🔍 重新扫描'; } if (hint) hint.hidden = true;
  }
}
function renderScanFound(list, discoverable){
  const found = $('#dev-found'); if (!found) return;
  if (!discoverable){ found.hidden = false; found.innerHTML = '<div class="dev-scanempty">当前环境无法组播发现（需与设备同网段）。</div>'; return; }
  const saved = new Set(_devices.map(d => d.ip));
  const rows = (list || []).filter(d => d.ip && !saved.has(d.ip));
  if (!rows.length){ found.hidden = false; found.innerHTML = '<div class="dev-scanempty">没发现新设备。确认盒子已开 USB 调试（或无线调试）、与 NAS 同网段，且已在网络上监听。</div>'; return; }
  found.hidden = false;
  found.innerHTML = '<div class="dev-sect">发现的设备 · ' + rows.length + '</div>' + rows.map(d => {
    const badge = d.paired ? '<span class="dev-ok">已配对 · 可直连</span>'
      : (d.kind === 'tcp' ? '<span class="dev-ok">可连接</span>' : '<span class="dev-wtag">需配对</span>');
    const conn = (d.paired || d.kind === 'tcp') ? '连接 ›' : '配对 ›';
    return `
    <div class="dev-item" data-sip="${escapeHtml(d.ip)}" data-kind="${escapeHtml(d.kind || '')}" data-paired="${d.paired ? 1 : 0}">
      <div class="dev-row">
        <div class="dev-av" style="background:${hue(d.ip)}">${escapeHtml((d.name || d.ip).trim().charAt(0).toUpperCase())}</div>
        <div class="dev-info"><div class="dev-name">${escapeHtml(d.name || d.ip)}</div>
          <div class="dev-sub"><span class="dev-ip">${escapeHtml(d.ip)}</span>${badge}</div></div>
        <span class="dev-conn${(d.paired || d.kind === 'tcp') ? '' : ' pair'}">${conn}</span>
      </div>
    </div>`;
  }).join('');
}
function editDeviceName(item, d){
  const nameEl = item.querySelector('.dev-name'); if (!nameEl) return;
  item.classList.add('editing');
  const wrap = document.createElement('div'); wrap.className = 'dev-edit';
  const inp = document.createElement('input'); inp.className = 'dev-name-edit'; inp.value = devName(d); inp.maxLength = 40; inp.placeholder = '设备名称';
  const okBtn = document.createElement('button'); okBtn.type = 'button'; okBtn.className = 'dev-edit-ok'; okBtn.textContent = '确定';
  const cancelBtn = document.createElement('button'); cancelBtn.type = 'button'; cancelBtn.className = 'dev-edit-cancel'; cancelBtn.textContent = '取消';
  wrap.appendChild(inp); wrap.appendChild(okBtn); wrap.appendChild(cancelBtn);
  nameEl.replaceWith(wrap);
  inp.focus(); inp.select();
  let done = false;
  const finish = () => { if (done) return; done = true; renderDeviceList(); };
  const commit = () => { if (done) return; done = true; const v = inp.value.trim(); if (v) devAction('rename', { id: d.id, name: v }); else renderDeviceList(); };
  okBtn.addEventListener('click', commit);
  cancelBtn.addEventListener('click', finish);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); commit(); } else if (e.key === 'Escape') { e.preventDefault(); finish(); } });
}
function bindDevices(){
  const btn = $('#dev-btn'); if (btn) btn.addEventListener('click', openDevSheet);
  const x = $('#dev-close'); if (x) x.addEventListener('click', closeDevSheet);
  const m = $('#dev-modal'); if (m) m.addEventListener('click', e => { if (e.target === m) closeDevSheet(); });
  const add = $('#dev-add'), form = $('#dev-addform'), cancel = $('#dev-add-cancel'), nc = $('#dev-new-connect'), ni = $('#dev-new-ip');
  if (add) add.addEventListener('click', () => { add.style.display = 'none'; if (form) form.hidden = false; if (ni) { ni.value = ''; ni.focus(); } });
  if (cancel) cancel.addEventListener('click', devAddReset);
  if (nc) nc.addEventListener('click', devAddConnect);
  if (ni) ni.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); devAddConnect(); } });
  const box = $('#dev-list');
  if (box) box.addEventListener('click', e => {
    const item = e.target.closest('.dev-item'); if (!item) return;
    const d = _devices.find(x => x.id === item.dataset.id); if (!d) return;
    if (item.classList.contains('editing')) return;   // 编辑态：只认框内操作，绝不触发连接
    if (e.target.closest('.dev-more')) {
      const prev = item.querySelector('.dev-acts'); if (prev) { prev.remove(); return; }
      const acts = document.createElement('div'); acts.className = 'dev-acts';
      acts.innerHTML = `<button data-a="pin">${d.pinned ? '取消置顶' : '置顶'}</button><button data-a="rename">重命名</button><button class="danger" data-a="delete">删除</button>`;
      item.appendChild(acts);
      acts.addEventListener('click', ev => {
        const a = ev.target.dataset.a; if (!a) return;
        if (a === 'pin') devAction('pin', { id: d.id, pinned: !d.pinned });
        else if (a === 'rename') editDeviceName(item, d);
        else if (a === 'delete') { if (confirm(`删除设备「${devName(d)}」？`)) devAction('delete', { id: d.id }); }
      });
      return;
    }
    if (e.target.closest('input,button,a')) return;   // 输入框/按钮不连带连接
    if (e.target.closest('.dev-row')) connectToDevice(d);
  });
  const scan = $('#dev-scan'); if (scan) scan.addEventListener('click', devScan);
  const fnd = $('#dev-found');
  if (fnd) fnd.addEventListener('click', e => {
    const it = e.target.closest('.dev-item'); if (!it) return;
    const ip = it.dataset.sip; if (!ip) return;
    if (it.dataset.paired === '1' || it.dataset.kind === 'tcp') connectToDevice({ ip });
    else { closeDevSheet(); showPortDialog(ip, 'NEED_PAIRING'); }
  });
}

// ── 文字输入（内置 ADBKeyBoard）──────────────────────────
const ADBK_PKG = 'com.android.adbkeyboard';
const ADBK_IME = 'com.android.adbkeyboard/.AdbIME';
let _tiOrigIme = '';   // 启用前记录的原始输入法，用于恢复
const b64utf8 = (s) => { const b = new TextEncoder().encode(s); let bin = ''; for (const x of b) bin += String.fromCharCode(x); return btoa(bin); };
async function tiBroadcast(action, extra) { const T = await tango(); return T.shell(`am broadcast -a ${action}${extra ? ' ' + extra : ''}`); }
async function tiRefresh(){
  const box = $('#ti-setup'); if (!box) return;
  const sh = $('#ti-sh'), sp = $('#ti-sp'), en = $('#ti-enable'), inp = $('#ti-input'),
        send = $('#ti-send'), paste = $('#ti-paste'), restore = $('#ti-restore'), lbl = $('#ti-imelabel');
  const lock = () => { inp.disabled = send.disabled = paste.disabled = true; restore.hidden = true; };
  if (!state.connected){ box.className = 'ti-box ti-setup'; sh.textContent = '未连接设备';
    sp.textContent = '先连接一台盒子，才能使用文字输入。'; en.style.display = 'none'; lock(); lbl.innerHTML = '当前输入法：<code>—</code>'; return; }
  const T = await tango();
  let installed = false, cur = '';
  try { installed = (await T.shell('pm list packages ' + ADBK_PKG)).includes(ADBK_PKG);
        cur = (await T.shell('settings get secure default_input_method')).trim(); } catch (e) {}
  const isAdbk = cur.includes('adbkeyboard');
  const curLabel = (cur && cur !== 'null') ? cur.split('/').pop() : '系统默认';
  lbl.innerHTML = '当前输入法：<code>' + escapeHtml(isAdbk ? 'ADBKeyBoard' : curLabel) + '</code>';
  if (installed && isAdbk){
    box.className = 'ti-box ti-setup ready'; sh.textContent = '✅ 文字输入已就绪';
    sp.innerHTML = 'ADBKeyBoard 已是当前输入法，可直接把文字发进电视聚焦的输入框。用完点下方「恢复原输入法」。';
    en.style.display = 'none'; inp.disabled = send.disabled = paste.disabled = false; restore.hidden = false;
  } else if (installed){
    box.className = 'ti-box ti-setup'; sh.textContent = '⚠️ 已安装，但未设为当前输入法';
    sp.innerHTML = 'ADBKeyBoard 已装，但当前输入法不是它。点「启用」切过去即可发送。';
    en.style.display = ''; en.textContent = '⚡ 设为当前输入法'; lock();
  } else {
    box.className = 'ti-box ti-setup'; sh.textContent = '⚠️ 文字输入未启用';
    sp.innerHTML = '需要一个极小的输入法 <b>ADBKeyBoard</b>（已内置，约 18 KB，无广告、不联网）。点「启用」会自动安装并设为当前输入法。';
    en.style.display = ''; en.textContent = '⚡ 一键启用文字输入'; lock();
  }
}
async function tiEnable(btn){
  if (!state.connected){ toast('未连接设备', 'warn'); return; }
  const T = await tango(); btn.disabled = true; const old = btn.textContent;
  try {
    const cur = (await T.shell('settings get secure default_input_method')).trim();
    if (cur && cur !== 'null' && !cur.includes('adbkeyboard')) _tiOrigIme = cur;
    if (!(await T.shell('pm list packages ' + ADBK_PKG)).includes(ADBK_PKG)){
      btn.textContent = '安装 ADBKeyBoard…';
      const r = await fetch(T.BRIDGE_BASE + '/assets/ADBKeyboard.apk'); if (!r.ok) throw new Error('内置 APK 读取失败 ' + r.status);
      const file = new File([await r.blob()], 'ADBKeyBoard.apk', { type: 'application/vnd.android.package-archive' });
      await T.installFile(file);
    }
    btn.textContent = '切换输入法…';
    await T.shell('ime enable ' + ADBK_IME);
    await T.shell('ime set ' + ADBK_IME);
    toast('已启用 · 现在可发送文字', 'ok');
    await sleep(600);        // 等 default_input_method 在设备侧落定，否则立刻查会误判「未就绪」
    await tiRefresh();
  } catch (err){ toast('启用失败：' + err.message, 'err', 4200); }
  finally { btn.disabled = false; btn.textContent = old; tiRefresh(); }
}
async function tiSend(){
  const v = $('#ti-input').value; if (!v){ toast('请输入文字', 'warn'); return; }
  try { await tiBroadcast('ADB_INPUT_B64', "--es msg '" + b64utf8(v) + "'"); $('#ti-input').value = ''; toast('已发送', 'ok', 1600); }
  catch (e){ toast('发送失败：' + e.message, 'err'); }
}
// 动作按钮：框里有文字就「先发文字→再触发→清空」一气呵成；空则只触发该动作
async function tiAction(action, extra){
  const ta = $('#ti-input'); const v = ta.value;
  try {
    if (v) { await tiBroadcast('ADB_INPUT_B64', "--es msg '" + b64utf8(v) + "'"); ta.value = ''; }
    await tiBroadcast(action, extra);
    toast('已发送并触发', 'ok', 1400);
  } catch (e){ toast('失败：' + e.message, 'err'); }
}
async function tiRestore(btn){
  const T = await tango(); btn.disabled = true;
  try { await T.shell(_tiOrigIme ? ('ime set ' + _tiOrigIme) : 'ime reset'); toast('已恢复原输入法', 'ok'); }
  catch (e){ toast('恢复失败：' + e.message, 'err'); }
  finally { btn.disabled = false; tiRefresh(); }
}
function bindTextTab(){
  $('#ti-enable').addEventListener('click', (e) => tiEnable(e.currentTarget));
  $('#ti-send').addEventListener('click', tiSend);
  $('#ti-restore').addEventListener('click', (e) => tiRestore(e.currentTarget));
  $('#ti-clear').addEventListener('click', async () => { $('#ti-input').value = ''; try { await tiBroadcast('ADB_CLEAR_TEXT'); toast('已清空', 'ok', 1400); } catch (e) {} });
  $('#ti-back').addEventListener('click', async () => { try { await tiBroadcast('ADB_INPUT_CODE', '--ei code 67'); } catch (e) { toast('失败：' + e.message, 'err'); } });
  $('#ti-selectall').addEventListener('click', async () => { try { await tiBroadcast('ADB_INPUT_TEXT', "--es mcode '4096,29'"); toast('已全选', 'ok', 1200); } catch (e) { toast('失败：' + e.message, 'err'); } });
  $('#ti-search').addEventListener('click', () => tiAction('ADB_ACTION_SEARCH'));
  $('#ti-done').addEventListener('click', () => tiAction('ADB_ACTION_DONE'));
  $('#ti-enter').addEventListener('click', () => tiAction('ADB_INPUT_CODE', '--ei code 66'));
  $('#ti-paste').addEventListener('click', async () => {
    try { const txt = await navigator.clipboard.readText(); if (!txt){ toast('剪贴板为空', 'warn'); return; } $('#ti-input').value = txt; await tiSend(); }
    catch (e){ toast('读剪贴板失败：' + (e.message || '需允许粘贴权限'), 'err', 3600); }
  });
}

// ── 日志（一次 logcat -d 抓取；连续流下一步接入）────────
function bindLog(){
  $('#log-start').onclick=async()=>{ if(!state.connected){toast('未连接设备','warn');return;} if(state.demo){toast('（演示）日志稍后接入','warn');return;}
    $('#log-out').textContent='拉取中…'; try{ const T=await tango(); $('#log-out').textContent=await T.shell('logcat -d -v brief -t 400'); }catch(err){ $('#log-out').textContent='! '+err.message; } };
  $('#log-clear').onclick=()=>$('#log-out').textContent='';
  $('#log-download').onclick=()=>{ const txt=$('#log-out').textContent; if(!txt){toast('无日志','warn');return;} downloadBlob(new Blob([txt],{type:'text/plain'}),`logcat-${Date.now()}.txt`); };
  $('#log-filter').addEventListener('input',e=>{ /* 过滤展示下一步增强 */ });
}

function bindProto(){ const b=$('#prototype-banner'); if(b) $('#proto-close')?.addEventListener('click',()=>b.remove()); }

// ── 演示预览 ───────────────────────────────────────────
function seedDemo(){ state.demo=true; state.connected=true; state.device=demoDevice(); renderStatus(); renderAppGrid(DEMO_APPS); }

// ── 非加密访问引导（浏览器禁止 http 页面生成 ADB 密钥）────────
// 计算最可能的 https 地址：飞牛默认 5666(http)→5667(https)；http 默认端口→https 默认端口；其余端口原样保留
// 飞牛网关路径（/app/xxx）统一跳桌面主页：飞牛没有可直达应用窗口的深链，
// 窗口开关由桌面自己负责，跳主页最一致
function insecureFixUrl(){
  try{
    const u=new URL(location.href);
    let p=u.port;
    if(p==='5666') p='5667';
    else if(p==='80') p='';
    const host=p?`${u.hostname}:${p}`:u.hostname;
    if(/^\/app\//i.test(u.pathname)) return `https://${host}/`;
    return `https://${host}${u.pathname}${u.search}${u.hash}`;
  }catch(err){ return ''; }
}
function showInsecureDialog(){
  const m=$('#insecure-modal'); if(!m) return;
  // 两套引导按「服务是否自带 https 端口」分流（不能复用 SELF_HOSTED）：
  //   有 boxadb-tls-port（Docker/NAS 容器）→ 一键切自己的 https；
  //   没有（飞牛网关，加密入口是 5667）→ 走「打开飞牛加密主页」
  const tlsPort=(document.querySelector('meta[name="boxadb-tls-port"]')?.content||'').trim();
  const ownTls=/^\d{2,5}$/.test(tlsPort);
  const fnosBox=$('#insecure-fnos'), selfBox=$('#insecure-selfhost');
  if(fnosBox) fnosBox.hidden = ownTls || !SELF_HOSTED;
  if(selfBox) selfBox.hidden = !ownTls;

  const httpsUrl=ownTls
    ? `https://${location.hostname}:${tlsPort}${location.pathname}${location.search}` : '';
  const tbtn=$('#insecure-tls'), turl=$('#insecure-tls-url');
  if(tbtn) tbtn.hidden=!httpsUrl;
  if(turl) turl.textContent=httpsUrl?`将打开：${httpsUrl}`:'';
  if(tbtn) tbtn.onclick=()=>{
    if(window.self===window.top){ location.replace(httpsUrl); return; }
    const w=window.open(httpsUrl,'_blank','noopener');
    if(!w){ toast('浏览器拦住了新标签，请手动把地址里的 http:// 改成 https://','err',8000); return; }
    toast('证书提示页点「高级 → 继续访问」，只需一次即可长期使用','info',7000);
  };
  const url=ownTls?'':insecureFixUrl();
  const s=$('#insecure-url'); if(s) s.textContent=url?`将打开：${url}`:'';
  const b=$('#insecure-fix');
  if(b) b.onclick=()=>{
    if(!url){ toast('无法自动计算地址，请手动修改','warn'); return; }
    if (window.self === window.top) { location.replace(url); return; }
    // iframe 内（飞牛桌面）必须开新标签：自签证书警告只在整页可点「继续访问」
    const w=window.open(url, '_blank', 'noopener');
    if(!w){ toast('浏览器拦住了新标签：请手动把地址里的 http:// 改成 https://、端口 5666 改成 5667','err',8000); return; }
    toast('已打开飞牛加密主页：证书提示页点「高级 → 继续访问」，然后在桌面重新点开「盒子助手」','info',8000);
  };
  const l=$('#insecure-later'); if(l) l.onclick=()=>{ m.hidden=true; };
  m.hidden=false;
}

// ── 启动 ───────────────────────────────────────────────
function boot(){
  bindProto(); bindHeader(); bindTabs(); bindTabsNav(); bindInstall(); bindApps(); bindRemote(); bindNtpModal(); bindLog(); bindDevices(); bindTextTab();
  renderStatus();
  loadDevices();
  // ── 飞牛版钩子（由 patch-app-fnos.py 在构建期注入，桌面源码不含此段）──
  window.__boxadb = { addFiles, toast };
  import('../fnos/nas-pick.js').catch(() => {});
  if (location.search.includes('demo=1')) seedDemo();
  // 非加密页面整个 ADB 流程都不可用 → 打开页面就主动引导（演示模式除外）
  if (!(window.isSecureContext && window.crypto && window.crypto.subtle) && !state.demo) showInsecureDialog();
}
document.addEventListener('DOMContentLoaded', boot);
