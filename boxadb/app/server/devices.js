'use strict';
// 设备列表：存 NAS（stateDir/devices.json），跨端共享。每台按 ip:port 唯一。
// 连接成功自动 upsert；支持置顶 / 重命名 / 删除。文件 0600，仅管理员接口可读写。
const fs = require('node:fs');
const path = require('node:path');

let dir = '';
function init(stateDir) { dir = stateDir; fs.mkdirSync(dir, { recursive: true }); return dir; }
const file = () => path.join(dir, 'devices.json');

function load() {
  try { const a = JSON.parse(fs.readFileSync(file(), 'utf8')); return Array.isArray(a) ? a : []; }
  catch { return []; }
}
function save(a) { fs.writeFileSync(file(), JSON.stringify(a, null, 1), { mode: 0o600 }); }

const keyOf = (ip, port) => `${ip}:${port || 5555}`;
const autoName = (d) => ((d.brand || '') + ' ' + (d.model || '')).trim() || d.ip;
const isIPv4 = (s) => { const p = String(s || '').split('.'); return p.length === 4 && p.every(x => /^\d{1,3}$/.test(x) && +x <= 255); };

// 排序：置顶优先，其次最近使用（lastSeen 新→旧）
function list() {
  return load().sort((x, y) =>
    (!!y.pinned - !!x.pinned) ||
    String(y.lastSeen || '').localeCompare(String(x.lastSeen || '')));
}

function upsert({ ip, port = 5555, name, brand, model, wireless, android }) {
  ip = String(ip || '').trim();
  if (!isIPv4(ip)) return null;
  const a = load();
  const k = keyOf(ip, port);
  const now = new Date().toISOString();
  let d = a.find(x => keyOf(x.ip, x.port) === k);
  if (!d) {
    const nd = {
      id: now.replace(/\D/g, '') + Math.random().toString(36).slice(2, 6),
      ip, port, brand: brand || '', model: model || '', pinned: false, android: android || '',
      wireless: wireless === true, addedAt: now, lastSeen: now,
    };
    nd.name = name || autoName(nd);
    a.push(nd); save(a); return nd;
  }
  if (brand) d.brand = brand;
  if (model) d.model = model;
  if (android) d.android = android;
  if (name) d.name = name;
  else if (brand || model) d.name = autoName(d);
  if (typeof wireless === 'boolean') d.wireless = wireless;   // 明确传入则覆盖（可纠正旧的错误标记）
  d.lastSeen = now;
  save(a); return d;
}

function patch({ id, name, pinned }) {
  const a = load();
  const d = a.find(x => x.id === id);
  if (!d) return null;
  if (typeof name === 'string' && name.trim()) d.name = name.trim().slice(0, 40);
  if (typeof pinned === 'boolean') d.pinned = pinned;
  save(a); return d;
}

function remove({ id }) {
  const a = load();
  const i = a.findIndex(x => x.id === id);
  if (i < 0) return false;
  a.splice(i, 1); save(a); return true;
}

module.exports = { init, list, upsert, patch, remove };
