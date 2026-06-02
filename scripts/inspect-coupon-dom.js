#!/usr/bin/env node
const fs=require('fs'); const path=require('path'); const dotenv=require('dotenv'); const { chromium }=require('@playwright/test'); dotenv.config();
const ROOT=path.resolve(__dirname,'..'); const ART=path.join(ROOT,'artifacts'); const PROFILE=path.join(ROOT,'.rpa-browser-profile'); fs.mkdirSync(ART,{recursive:true});
(async()=>{
 const context=await chromium.launchPersistentContext(PROFILE,{channel:'chrome',headless:false,viewport:{width:1440,height:1000}}).catch(()=>chromium.launchPersistentContext(PROFILE,{headless:false,viewport:{width:1440,height:1000}}));
 const page=context.pages()[0]||await context.newPage();
 await page.goto('https://master.walking20s.com/go20/mgr/#/admin/getCouponRecord',{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForTimeout(5000);
 const data=await page.evaluate(()=>{
   const txt=el=>(el.innerText||el.textContent||'').trim();
   const rows=[...document.querySelectorAll('.el-table__body-wrapper tbody tr')].slice(0,5).map((tr,ri)=>({ri,text:txt(tr), cells:[...tr.querySelectorAll('td')].map((td,ci)=>({ci,text:txt(td), html:td.innerHTML.slice(0,300), inputs:[...td.querySelectorAll('input')].map(i=>({type:i.type,checked:i.checked}))}))}));
   const buttons=[...document.querySelectorAll('button')].map((b,i)=>({i,text:txt(b), cls:b.className, disabled:b.disabled, html:b.outerHTML.slice(0,300)}));
   const selects=[...document.querySelectorAll('.el-select')].map((s,i)=>({i,text:txt(s), html:s.outerHTML.slice(0,500)}));
   return {url:location.href,title:document.title, body:txt(document.body).slice(0,2000), rows, buttons, selects};
 });
 const out=path.join(ART,'coupon-dom-inspect.json'); fs.writeFileSync(out,JSON.stringify(data,null,2)); console.log(JSON.stringify(data,null,2).slice(0,12000)); console.log('WROTE',out);
 await context.close();
})().catch(e=>{console.error(e.stack||e);process.exit(1)});
