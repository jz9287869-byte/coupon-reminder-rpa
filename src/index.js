#!/usr/bin/env node
const fs=require('fs');
const path=require('path');
const dotenv=require('dotenv');
const yargs=require('yargs/yargs');
const {hideBin}=require('yargs/helpers');
dotenv.config();

const ROOT=path.resolve(__dirname,'..');
const D={
  data:path.join(ROOT,'data'),
  exports:path.join(ROOT,'data','exports'),
  cleaned:path.join(ROOT,'data','cleaned'),
  state:path.join(ROOT,'state'),
  logs:path.join(ROOT,'logs')
};
for (const p of Object.values(D)) fs.mkdirSync(p,{recursive:true});

const today=()=>new Date().toISOString().slice(0,10);
function log(m){
  const s=`[${new Date().toISOString()}] ${m}\n`;
  fs.appendFileSync(path.join(D.logs,`${today()}.log`),s);
  console.log(m);
}
function statePath(){return path.join(D.state,'run_state.json')}
function defaultState(){return {version:1, processed:{}, failed:{}, runs:[]}}
function loadState(){
  if(!fs.existsSync(statePath())) return defaultState();
  const s=JSON.parse(fs.readFileSync(statePath(),'utf8'));
  return Object.assign(defaultState(), s);
}
function saveState(s){
  const tmp=statePath()+'.tmp';
  fs.writeFileSync(tmp,JSON.stringify(s,null,2));
  fs.renameSync(tmp,statePath());
}
function normalizePhone(v){return String(v||'').replace(/\D/g,'')}
function keyOf(x){ return [x.user_id||'',x.phone||'',x.coupon_id||''].join('|') }
function parseCsv(text){
  const lines=text.split(/\r?\n/).filter(Boolean);
  if(!lines.length) return [];
  const split=(line)=>{const out=[];let cur='',q=false;for(let i=0;i<line.length;i++){const c=line[i]; if(c==='\"'){ if(q&&line[i+1]==='\"'){cur+='\"';i++;} else q=!q;} else if(c===','&&!q){out.push(cur);cur='';} else cur+=c;} out.push(cur); return out;};
  const headers=split(lines[0]).map(x=>x.trim());
  return lines.slice(1).map(line=>{const vals=split(line); const o={}; headers.forEach((h,i)=>o[h]=vals[i]||''); return o;});
}
function readRows(file){
  if(!file || !fs.existsSync(file)) return [];
  const ext=path.extname(file).toLowerCase();
  if(ext==='.json') return JSON.parse(fs.readFileSync(file,'utf8'));
  if(ext==='.csv') return parseCsv(fs.readFileSync(file,'utf8'));
  if(ext==='.xlsx'||ext==='.xls') throw new Error('当前脱敏发布版为避免 xlsx 依赖漏洞，建议后台导出 CSV；如必须 Excel，需在内网版单独启用 Excel 解析适配。');
  throw new Error(`不支持的数据格式: ${file}`);
}
function cleanRows(rows){
  const seen=new Set(), out=[];
  for(const r of rows){
    const item={
      user_id:String(r.user_id||r.userId||r['用户ID']||r['用户id']||'').trim(),
      phone:normalizePhone(r.phone||r.mobile||r['手机号']||r['手机']||''),
      coupon_id:String(r.coupon_id||r.couponId||r['优惠券ID']||r['券ID']||'').trim(),
      status:String(r.status||r.use_status||r['使用状态']||r['状态']||'').trim(),
      raw:r
    };
    const k=keyOf(item);
    if(k==='||'||seen.has(k)) continue;
    seen.add(k);
    if(/未使用|unused|not[_ -]?used/i.test(item.status)) out.push(item);
  }
  return out;
}
async function selfCheck(){
  for(const p of Object.values(D)) if(!fs.existsSync(p)) throw new Error(`missing ${p}`);
  const envOk=fs.existsSync(path.join(ROOT,'.env')) || fs.existsSync(path.join(ROOT,'.env.example'));
  if(!envOk) throw new Error('缺少 .env.example');
  log('self-check ok: dirs/state/logs/config ready');
}
async function openBackendForManualCaptcha(){
  const { chromium } = require('@playwright/test');
  const url=process.env.BACKEND_URL;
  if(!url||url.includes('example.invalid')) throw new Error('请先复制 .env.example 为 .env 并填写后台地址/账号/密码');
  const browser=await chromium.launch({headless:String(process.env.HEADLESS).toLowerCase()==='true'});
  const page=await browser.newPage();
  await page.goto(url,{waitUntil:'domcontentloaded'});
  log('已打开后台登录页；当前版本保留人工输入图像验证码/页面选择器实测入口');
  return {browser,page};
}
async function remindOne(item,dry){
  if(dry) return {ok:true, message:'dry-run skipped real reminder'};
  // 后台提醒按钮需要页面实测 selector 后接入。这里故意不伪造成功。
  throw new Error('真实提醒动作尚未配置：需要补充优惠券列表/提醒按钮 selector');
}
async function run(opts){
  const dry=!!opts.dry;
  const state=loadState();
  let sourceFile=opts.source || process.env.SOURCE_FILE;
  if(!sourceFile){
    const candidates=fs.readdirSync(D.exports).filter(f=>/\.(json|csv|xlsx|xls)$/i.test(f)).sort().reverse();
    if(candidates[0]) sourceFile=path.join(D.exports,candidates[0]);
  }
  if(!sourceFile && dry) sourceFile=path.join(ROOT,'sample_data','coupons.json');
  const rows=readRows(sourceFile);
  const cleaned=cleanRows(rows);
  const cleanedFile=path.join(D.cleaned,`cleaned-${today()}.json`);
  fs.writeFileSync(cleanedFile,JSON.stringify(cleaned,null,2));
  const limit=Number(opts.limit||process.env.DAILY_LIMIT||100);
  const todo=cleaned.filter(x=>!state.processed[keyOf(x)]);
  const batch=todo.slice(0,limit);
  log(`source=${sourceFile||'none'} 清洗后未使用=${cleaned.length} 待处理=${todo.length} 本次=${batch.length} dry=${dry}`);
  let ok=0, fail=0;
  for(const item of batch){
    const k=keyOf(item);
    try{
      const res=await remindOne(item,dry);
      state.processed[k]={at:new Date().toISOString(), item, result:res};
      delete state.failed[k]; ok++;
      saveState(state); // 单条成功立即落盘，支持中断续跑
    }catch(e){
      fail++;
      const prev=state.failed[k]?.retry_count||0;
      state.failed[k]={at:new Date().toISOString(), retry_count:prev+1, error:String(e.message||e), item};
      saveState(state);
      log(`单条失败 ${k}: ${e.message||e}`);
    }
  }
  state.runs.push({date:today(), dry, sourceFile, cleaned:cleaned.length, planned:batch.length, ok, fail, remaining:Math.max(todo.length-ok,0)});
  saveState(state);
  log(`完成 ok=${ok} fail=${fail} 剩余=${Math.max(todo.length-ok,0)} cleanedFile=${cleanedFile}`);
  if(fail>0 && !dry) process.exitCode=2;
}
const argv=yargs(hideBin(process.argv))
  .command('run','执行真实流程（需要 .env 和 selector 实测）')
  .command('dry-run','使用样例/指定数据验证清洗、去重、续跑')
  .command('self-check','自检')
  .option('source',{type:'string',describe:'输入数据文件，支持 json/csv/xlsx/xls'})
  .option('limit',{type:'number',describe:'本次处理上限，默认 DAILY_LIMIT 或 100'})
  .demandCommand(1).argv;
const cmd=argv._[0];
(async()=>{
  if(cmd==='self-check') await selfCheck();
  else if(cmd==='dry-run') await run({...argv,dry:true});
  else if(cmd==='run') { await openBackendForManualCaptcha(); await run({...argv,dry:false}); }
})().catch(e=>{log(`ERROR ${e.stack||e}`); process.exit(1)});
