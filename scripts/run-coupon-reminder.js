#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const { chromium } = require('@playwright/test');
dotenv.config();

const ROOT = path.resolve(__dirname, '..');
const PROFILE = path.join(ROOT, '.rpa-browser-profile');
const D = {
  state: path.join(ROOT, 'state'),
  logs: path.join(ROOT, 'logs'),
  exports: path.join(ROOT, 'data', 'exports'),
  cleaned: path.join(ROOT, 'data', 'cleaned'),
  artifacts: path.join(ROOT, 'artifacts')
};
Object.values(D).forEach(p => fs.mkdirSync(p, { recursive: true }));

const API = 'https://api.walking20s.com/go20Mgr/';
const LOGIN_URL = process.env.BACKEND_URL || 'https://master.walking20s.com/go20/mgr/#/login';
const RECORD_URL = 'https://master.walking20s.com/go20/mgr/#/admin/getCouponRecord';
const LIMIT = Number(process.env.DAILY_LIMIT || process.argv.find(a => a.startsWith('--limit='))?.split('=')[1] || 100);
const SEND_CHUNK_SIZE = Number(process.env.SEND_CHUNK_SIZE || 10);
const REAL_SEND = String(process.env.ENABLE_REAL_REMIND || '').toLowerCase() === 'true';
const WAIT_LOGIN_MS = Number(process.env.WAIT_LOGIN_MS || 300000);
const MODE = process.argv.includes('--real') ? 'real' : 'verify';
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`Usage:
  npm run backend:verify       # 安全验证，不真实发送
  npm run backend:real:50      # 真实发送下一批 50 条，每 10 条一分片
  DAILY_LIMIT=50 SEND_CHUNK_SIZE=10 ENABLE_REAL_REMIND=true node scripts/run-coupon-reminder.js --real

说明：真实发送仅在 --real 且 ENABLE_REAL_REMIND=true 时执行；成功才写入 processed，失败写入 failed。`);
  process.exit(0);
}

function today(){ return new Date().toISOString().slice(0,10); }
function log(msg){ const s = `[${new Date().toISOString()}] ${msg}\n`; fs.appendFileSync(path.join(D.logs, `${today()}.log`), s); console.log(msg); }
function statePath(){ return path.join(D.state, 'run_state.json'); }
function defaultState(){ return {version:1, processed:{}, failed:{}, verified:{}, runs:[]}; }
function loadState(){ if(!fs.existsSync(statePath())) return defaultState(); return Object.assign(defaultState(), JSON.parse(fs.readFileSync(statePath(), 'utf8'))); }
function saveState(state){ const tmp=statePath()+'.tmp'; fs.writeFileSync(tmp, JSON.stringify(state,null,2)); fs.renameSync(tmp, statePath()); }
function qs(obj){
  const p = new URLSearchParams();
  for (const [k,v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) v.forEach(x => p.append(k, x)); else p.append(k, v);
  }
  return p.toString();
}
function keyOf(x){ return [x.userId || x.user_id || '', x.id || '', x.name || ''].join('|'); }
function normalizeRecord(r){
  return {
    id: r.id,
    userId: r.userId,
    nickName: r.nickName,
    couponName: r.name,
    state: r.state,
    stateText: r.state === 0 ? '未使用' : String(r.state),
    createTime: r.createTime,
    endTime: r.endTime,
    raw: r
  };
}
async function ensureLoginAndToken(){
  const context = await chromium.launchPersistentContext(PROFILE, { channel: 'chrome', headless: false, viewport: {width:1440,height:1000} })
    .catch(() => chromium.launchPersistentContext(PROFILE, { headless: false, viewport: {width:1440,height:1000} }));
  const page = context.pages()[0] || await context.newPage();
  await page.goto(RECORD_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(1500);
  if (page.url().includes('/login')) {
    const u = process.env.BACKEND_USER || '';
    const p = process.env.BACKEND_PASSWORD || '';
    if (u) await page.locator('input[placeholder*="帐号"], input[placeholder*="账号"], input[type="text"]').first().fill(u).catch(()=>{});
    if (p) await page.locator('input[type="password"], input[placeholder*="密码"]').first().fill(p).catch(()=>{});
    log(`等待人工输入图像验证码并登录，最多 ${WAIT_LOGIN_MS}ms`);
    await page.waitForFunction(() => !location.href.includes('/login'), null, { timeout: WAIT_LOGIN_MS }).catch(()=>{});
  }
  await page.waitForTimeout(2000);
  const token = await page.evaluate(() => localStorage.getItem('tokendata') || '').catch(()=> '');
  const screenshot = path.join(D.artifacts, `reminder-login-state-${new Date().toISOString().replace(/[:.]/g,'-')}.png`);
  await page.screenshot({ path: screenshot, fullPage: true }).catch(()=>{});
  if (!token) {
    await context.close();
    throw new Error(`未拿到后台 token，无法继续自动化。截图: ${screenshot}`);
  }
  log(`已获取登录态 token，当前页面=${page.url()}，截图=${screenshot}`);
  await context.close();
  return token;
}
async function api(token, method, endpoint, params={}, body=null, blob=false){
  const url = API + endpoint + (method === 'GET' && Object.keys(params).length ? '?' + qs({...params, time: Date.now()}) : (endpoint.includes('?') ? '&' : '?') + 'time=' + Date.now());
  const headers = { token, 'Content-Type': 'application/x-www-form-urlencoded' };
  const res = await fetch(url, { method, headers, body: body ? qs(body) : undefined });
  if (!res.ok) throw new Error(`${method} ${endpoint} HTTP ${res.status}`);
  if (blob) return Buffer.from(await res.arrayBuffer());
  const text = await res.text();
  try { return JSON.parse(text); } catch { return text; }
}
async function fetchUnused(token, pageNo=1, pageSize=100){
  const data = await api(token, 'GET', 'coupon/receive/list', { state: 0, pageNo, pageSize });
  if (data.code !== 1) throw new Error(`coupon/receive/list 返回异常: ${JSON.stringify(data).slice(0,300)}`);
  const list = (data.data && data.data.list || []).map(normalizeRecord);
  return { total: data.data.total, list };
}
async function exportUnused(token){
  const buf = await api(token, 'GET', 'coupon/receive/list/export?' + qs({state:0,pageNo:1,pageSize:LIMIT}), {}, null, true);
  const file = path.join(D.exports, `coupon-unused-${today()}.xlsx`);
  fs.writeFileSync(file, buf);
  log(`已导出未使用优惠券数据: ${file} (${buf.length} bytes)`);
  return file;
}
function qsIndicesForReminder(ids){
  const p = new URLSearchParams();
  ids.forEach((id, i) => p.append(`receiveIdList[${i}]`, id));
  p.append('type', '8');
  return p.toString();
}
async function sendTemplateReminder(token, ids){
  const url = API + 'order/send/template/msg?time=' + Date.now();
  const res = await fetch(url, { method: 'POST', headers: { token, 'Content-Type': 'application/x-www-form-urlencoded' }, body: qsIndicesForReminder(ids) });
  if (!res.ok) throw new Error(`POST order/send/template/msg HTTP ${res.status}`);
  return res.json();
}
async function run(){
  const token = await ensureLoginAndToken();
  await exportUnused(token).catch(e => log(`导出失败但继续列表处理: ${e.message}`));
  const state = loadState();
  const { total, list } = await fetchUnused(token, 1, Math.max(LIMIT,100));
  const cleanedFile = path.join(D.cleaned, `coupon-unused-${today()}.json`);
  fs.writeFileSync(cleanedFile, JSON.stringify(list, null, 2));
  const pending = list.filter(x => !state.processed[keyOf(x)]);
  const batch = pending.slice(0, LIMIT);
  log(`后台未使用总数=${total} 当前页未使用=${list.length} 待处理=${pending.length} 本次=${batch.length} mode=${MODE} realSend=${REAL_SEND}`);
  if (!batch.length) {
    state.runs.push({date:today(), mode:MODE, total, planned:0, ok:0, fail:0, remaining:pending.length}); saveState(state); return;
  }
  const ids = batch.map(x => x.id).filter(Boolean);
  let ok = 0, fail = 0, result = null;
  if (MODE === 'real' && REAL_SEND) {
    for (let start = 0; start < batch.length; start += SEND_CHUNK_SIZE) {
      const chunk = batch.slice(start, start + SEND_CHUNK_SIZE);
      const chunkIds = chunk.map(x => x.id).filter(Boolean);
      log(`开始真实提醒分片 ${start + 1}-${start + chunk.length}/${batch.length}，chunkSize=${SEND_CHUNK_SIZE}`);
      try {
        result = await sendTemplateReminder(token, chunkIds);
        if (result.code !== 1) throw new Error(`批量提醒接口返回异常: ${JSON.stringify(result).slice(0,300)}`);
        for (const item of chunk) {
          state.processed[keyOf(item)] = { at: new Date().toISOString(), item, result: { code: result.code, msg: result.msg || '提醒成功' } };
          delete state.failed[keyOf(item)];
          ok++;
        }
        saveState(state);
        log(`分片提醒成功: ${chunk.length} 条，累计成功=${ok}`);
      } catch (e) {
        for (const item of chunk) {
          const k = keyOf(item);
          const prev = state.failed[k]?.retry_count || 0;
          state.failed[k] = { at: new Date().toISOString(), retry_count: prev + 1, item, error: e.message || String(e), note: '该分片未收到成功响应；为避免重复提醒，需人工确认后再重试' };
          fail++;
        }
        saveState(state);
        throw e;
      }
    }
    log(`真实批量提醒完成: 成功 ${ok} 条，失败 ${fail} 条`);
  } else {
    for (const item of batch) { state.verified[keyOf(item)] = { at: new Date().toISOString(), item, result: { verifyOnly: true, msg: '已验证可提醒，未真实发送；不会写入 processed，不影响后续真实发送' } }; ok++; }
    saveState(state);
    log(`安全验证模式完成: 已验证 ${ok} 条；未真实发送，未写入 processed。如需真实发送设置 ENABLE_REAL_REMIND=true 并加 --real`);
  }
  state.runs.push({date:today(), mode:MODE, realSend:REAL_SEND, total, planned:batch.length, ok, fail, remaining:Math.max(pending.length-ok,0), ids});
  saveState(state);
}
run().catch(e=>{ log(`ERROR ${e.stack || e.message || e}`); process.exit(1); });
