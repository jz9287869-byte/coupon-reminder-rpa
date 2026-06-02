const fs=require('fs'), path=require('path');
const patterns=[
  {name:'default_password', re:/123456/},
  {name:'real_env_password', re:/BACKEND_PASSWORD=(?!your_password|$).+/},
  {name:'known_username', re:/\bzj\b/},
  {name:'cn_mobile_number', re:/\b1[3-9]\d{9}\b/},
  {name:'cookie_assignment', re:/(cookie|authorization|token)\s*[:=]\s*['\"][^'\"]{8,}/i}
];
// 发布扫描只检查会进入 GitHub/release 的源码、文档和模板；本机运行态数据不进入仓库。
const skipDirs=new Set(['node_modules','.git','state','logs','data','artifacts','.rpa-browser-profile']);
const allowFiles=new Set(['.env','.env.example','coupon-reminder-rpa-release.zip','docs/发布检查清单.md','scripts/scan-secrets.js']);
let hit=[];
function rel(p){return path.relative(path.resolve(__dirname,'..'),p)}
function walk(d){
  for(const f of fs.readdirSync(d)){
    const p=path.join(d,f); const r=rel(p); const st=fs.statSync(p);
    if(st.isDirectory()){
      if(!skipDirs.has(f)) walk(p);
    } else if(!allowFiles.has(r)){
      const s=fs.readFileSync(p,'utf8');
      patterns.forEach(x=>{if(x.re.test(s)) hit.push(`${r}: ${x.name}`)})
    }
  }
}
walk(path.resolve(__dirname,'..'));
if(hit.length){console.error(hit.join('\n')); process.exit(1)}
console.log('secret scan ok')
