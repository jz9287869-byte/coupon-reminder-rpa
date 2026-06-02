#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const { chromium } = require('@playwright/test');

dotenv.config();

const ROOT = path.resolve(__dirname, '..');
const ART = path.join(ROOT, 'artifacts');
fs.mkdirSync(ART, { recursive: true });

function mask(v) {
  if (!v) return '';
  return String(v).slice(0, 1) + '***' + String(v).slice(-1);
}

async function main() {
  const backendUrl = process.env.BACKEND_URL || 'https://master.walking20s.com/go20/mgr/#/login';
  const username = process.env.BACKEND_USER || '';
  const password = process.env.BACKEND_PASSWORD || '';
  const useChrome = String(process.env.USE_SYSTEM_CHROME || 'true').toLowerCase() !== 'false';
  const headless = String(process.env.HEADLESS || 'false').toLowerCase() === 'true';
  const submit = String(process.env.AUTO_SUBMIT || 'false').toLowerCase() === 'true';

  const launchOptions = { headless };
  if (useChrome) launchOptions.channel = 'chrome';

  const browser = await chromium.launch(launchOptions).catch(async (err) => {
    console.warn(`system Chrome launch failed, fallback chromium: ${err.message}`);
    return chromium.launch({ headless });
  });

  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto(backendUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(2000);

  const title = await page.title();
  const url = page.url();
  const inputs = await page.locator('input').evaluateAll(nodes => nodes.map((n, i) => ({
    i,
    type: n.getAttribute('type') || '',
    name: n.getAttribute('name') || '',
    placeholder: n.getAttribute('placeholder') || '',
    id: n.id || '',
    aria: n.getAttribute('aria-label') || ''
  })));
  const buttons = await page.locator('button').evaluateAll(nodes => nodes.map((n, i) => ({
    i,
    text: (n.innerText || n.textContent || '').trim().slice(0, 50),
    type: n.getAttribute('type') || '',
    disabled: n.disabled || false
  })));

  let filled = { username: false, password: false, captcha: false };
  if (username) {
    const userLoc = page.locator('input').filter({ hasText: /^$/ }).nth(0);
    const candidates = [
      'input[name="username"]', 'input[name="userName"]', 'input[placeholder*="账号"]',
      'input[placeholder*="用户名"]', 'input[type="text"]'
    ];
    for (const sel of candidates) {
      const loc = page.locator(sel).first();
      if (await loc.count()) { await loc.fill(username).catch(()=>{}); filled.username = true; break; }
    }
  }
  if (password) {
    const loc = page.locator('input[type="password"]').first();
    if (await loc.count()) { await loc.fill(password).catch(()=>{}); filled.password = true; }
  }

  const screenshot = path.join(ART, `backend-login-${new Date().toISOString().replace(/[:.]/g,'-')}.png`);
  await page.screenshot({ path: screenshot, fullPage: true });

  const report = {
    checkedAt: new Date().toISOString(),
    backendUrl,
    pageUrl: url,
    title,
    browser: useChrome ? 'system-chrome-or-fallback' : 'playwright-chromium',
    headless,
    accountMasked: username ? mask(username) : '',
    inputs,
    buttons,
    filled,
    screenshot,
    note: '图像验证码需要人工输入；本脚本不自动提交，除非 AUTO_SUBMIT=true。'
  };
  const reportPath = path.join(ART, 'backend-validate-report.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

  console.log(JSON.stringify(report, null, 2));

  const waitMs = Number(process.env.WAIT_MS || (submit ? 60000 : 0));
  if (waitMs > 0) {
    console.log(`等待人工处理验证码/点击登录：${waitMs}ms 后检查状态并关闭。`);
    await page.waitForTimeout(waitMs);
    const after = {
      checkedAt: new Date().toISOString(),
      pageUrl: page.url(),
      title: await page.title(),
      bodyText: (await page.locator('body').innerText().catch(()=> '')).slice(0, 1000),
      screenshot: path.join(ART, `backend-after-manual-${new Date().toISOString().replace(/[:.]/g,'-')}.png`)
    };
    await page.screenshot({ path: after.screenshot, fullPage: true }).catch(()=>{});
    fs.writeFileSync(path.join(ART, 'backend-after-manual-report.json'), JSON.stringify(after, null, 2));
    console.log(JSON.stringify(after, null, 2));
  }
  await browser.close();
}

main().catch((err) => {
  console.error(err.stack || err.message || err);
  process.exit(1);
});
