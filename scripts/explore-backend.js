#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const { chromium } = require('@playwright/test');

dotenv.config();
const ROOT = path.resolve(__dirname, '..');
const ART = path.join(ROOT, 'artifacts');
const PROFILE = path.join(ROOT, '.rpa-browser-profile');
fs.mkdirSync(ART, { recursive: true });

const backendUrl = process.env.BACKEND_URL || 'https://master.walking20s.com/go20/mgr/#/login';
const username = process.env.BACKEND_USER || '';
const password = process.env.BACKEND_PASSWORD || '';
const headless = String(process.env.HEADLESS || 'false').toLowerCase() === 'true';
const waitLoginMs = Number(process.env.WAIT_LOGIN_MS || 300000);

function stamp(){ return new Date().toISOString().replace(/[:.]/g,'-'); }
async function visibleText(page){ return (await page.locator('body').innerText().catch(()=> '')).slice(0, 4000); }
async function inspectPage(page, name){
  await page.waitForTimeout(2500);
  const screenshot = path.join(ART, `${name}-${stamp()}.png`);
  await page.screenshot({ path: screenshot, fullPage: true }).catch(()=>{});
  const report = {
    name,
    checkedAt: new Date().toISOString(),
    url: page.url(),
    title: await page.title().catch(()=>''),
    text: await visibleText(page),
    inputs: await page.locator('input').evaluateAll(nodes => nodes.map((n,i)=>({i,type:n.getAttribute('type')||'',placeholder:n.getAttribute('placeholder')||'',value:n.value ? '***' : ''}))).catch(()=>[]),
    buttons: await page.locator('button').evaluateAll(nodes => nodes.map((n,i)=>({i,text:(n.innerText||n.textContent||'').trim().slice(0,80),disabled:!!n.disabled}))).catch(()=>[]),
    selects: await page.locator('.el-select, select').evaluateAll(nodes => nodes.map((n,i)=>({i,text:(n.innerText||n.textContent||'').trim().slice(0,200)}))).catch(()=>[]),
    tableHeaders: await page.locator('th,.el-table__header th').evaluateAll(nodes => nodes.map(n=>(n.innerText||n.textContent||'').trim()).filter(Boolean)).catch(()=>[]),
    screenshot
  };
  fs.writeFileSync(path.join(ART, `${name}-report.json`), JSON.stringify(report, null, 2));
  console.log(`REPORT ${name}: ${report.url}`);
  console.log(`SCREENSHOT ${screenshot}`);
  console.log((report.text || '').slice(0, 1000));
  return report;
}
async function fillLogin(page){
  if (username) {
    const loc = page.locator('input[placeholder*="帐号"], input[placeholder*="账号"], input[placeholder*="用户名"], input[type="text"]').first();
    if (await loc.count()) await loc.fill(username).catch(()=>{});
  }
  if (password) {
    const loc = page.locator('input[type="password"], input[placeholder*="密码"]').first();
    if (await loc.count()) await loc.fill(password).catch(()=>{});
  }
}
async function main(){
  const context = await chromium.launchPersistentContext(PROFILE, { channel: 'chrome', headless, viewport: { width: 1440, height: 1000 } }).catch(() => chromium.launchPersistentContext(PROFILE, { headless, viewport: { width: 1440, height: 1000 } }));
  const page = context.pages()[0] || await context.newPage();
  await page.goto(backendUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(1500);
  await fillLogin(page);
  await inspectPage(page, 'login-or-current');

  if (page.url().includes('/login')) {
    console.log(`需要人工输入图像验证码并点击登录；最多等待 ${waitLoginMs}ms。`);
    await page.waitForFunction(() => !location.href.includes('/login') || document.body.innerText.includes('优惠券管理'), null, { timeout: waitLoginMs }).catch(()=>{});
  }
  const home = await inspectPage(page, 'after-login');
  if (page.url().includes('/login')) {
    console.log('仍在登录页，停止后续路由验证。');
    await context.close();
    process.exit(2);
  }

  const routes = [
    ['coupon-list', 'https://master.walking20s.com/go20/mgr/#/admin/couponList'],
    ['coupon-record', 'https://master.walking20s.com/go20/mgr/#/admin/getCouponRecord'],
    ['export-list', 'https://master.walking20s.com/go20/mgr/#/admin/exportList']
  ];
  const all=[];
  for (const [name,url] of routes) {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(async()=>{ await page.goto(url, { waitUntil: 'load', timeout: 60000 }).catch(()=>{}); });
    all.push(await inspectPage(page, name));
  }
  fs.writeFileSync(path.join(ART, 'backend-explore-summary.json'), JSON.stringify(all, null, 2));
  await context.close();
}
main().catch(e=>{ console.error(e.stack||e); process.exit(1); });
