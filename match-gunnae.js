'use strict';
// 국내 no-id 페이지 → board 매칭 (이름 키워드 기반). node match-gunnae.js
const fs=require('fs'),path=require('path');
const {parseCsv}=require('./lib/csv-rules');
const clean=s=>s.replace(/\[[^\]]*\]/g,'').replace(/\([^)]*\)/g,'').replace(/[\d.]+\s*만원/g,'').replace(/~\s*[\d.\/]+/g,'')
  .replace(/조기모집특가|런칭특가|특가모집|조기모집|슈퍼얼리버드|얼리버드|선착순모집|선착순|특별가|런칭|특가|모집|조기|마감일X|모집종료/g,'')
  .replace(/202\d년?|\d+월|\d+학기|여행가는달|상시|겨울방학|여름방학|봄방학|가정의달/g,'')
  .replace(/[^가-힣A-Za-z]/g,'');
const bg=s=>{const g=new Set();for(let i=0;i<s.length-1;i++)g.add(s.slice(i,i+2));return g;};
const jac=(a,b)=>{let n=0;a.forEach(x=>{if(b.has(x))n++;});return n/((a.size+b.size-n)||1);};
const board=parseCsv(fs.readFileSync(path.join(__dirname,'naver-cafe-board-article-links.csv'),'utf8'));
const bh=board[0].map(x=>x.trim());const bi={};bh.forEach((h,i)=>bi[h]=i);
const seen=new Set();
const posts=board.slice(1).map(r=>({id:r[bi.articleId],t:r[bi.title]})).filter(p=>p.id&&p.t&&!seen.has(p.id)&&seen.add(p.id)).map(p=>({...p,bg:bg(clean(p.t))}));
const pages=JSON.parse(fs.readFileSync(path.join(__dirname,'figma-6여-작업','gunnae-noid-enum.json'),'utf8'));
const rows=[];
for(const pg of pages){
  const fbg=bg(clean(pg.page));
  const sc=posts.map(p=>({p,s:jac(fbg,p.bg)})).sort((a,b)=>b.s-a.s);
  const top=sc[0],sec=sc[1];
  const flag=!top||top.s<0.25?'LOW':(sec&&top.s-sec.s<0.05?'AMBIG':'OK');
  rows.push({i:pg.i,page:pg.page,id:top?top.p.id:'',title:top?top.p.t:'',score:top?top.s.toFixed(2):'',flag});
}
const pad=(s,n)=>String(s==null?'':s).padEnd(n);
rows.forEach(r=>console.log(pad(r.i,4),pad(r.page,32),'=>',pad(r.id,7),pad(r.score,5),pad(r.flag,6),(r.title||'').slice(0,40)));
const dup={};rows.forEach(r=>{if(r.flag!=='LOW')(dup[r.id]=dup[r.id]||[]).push(r.i)});
const dups=Object.entries(dup).filter(([,a])=>a.length>1);
console.log('\nOK:'+rows.filter(r=>r.flag==='OK').length,'AMBIG:'+rows.filter(r=>r.flag==='AMBIG').length,'LOW:'+rows.filter(r=>r.flag==='LOW').length);
if(dups.length)console.log('중복배정:',dups.map(([id,a])=>id+'←'+a.join(',')).join(' | '));
fs.writeFileSync(path.join(__dirname,'figma-6여-작업','gunnae-match.json'),JSON.stringify(rows));
