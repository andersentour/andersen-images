'use strict';
// figma N-맵 + board → 네이버 교체 매니페스트 생성. node gen-manifest.js
const fs=require('fs'),path=require('path');
const {parseCsv}=require('./lib/csv-rules');
const KEYS={'6여':'xDoR6Wq8ldAZVMpsJwACHe','6겨':'I15TSt2dnXQy9Q4rzxwdCl','6가':'uNpo4b5MvUNUQLFLuVuu6f','7봄':'9PdvOrrWAo6YkrGFDiq0xV','7가':'15glQWMB71nkMwhHJE07jU','크루즈':'eC7wzS6LudUJnbjdQTF8DO','7여':'eDZtaO0q2da1KLx1ULsT7E','아시아':'JhgGzNxDhPp1zbyYBV6rEG','국내':'rRKGbbVndT9Yb4NE5HB49b'};
const nmaps=JSON.parse(fs.readFileSync(path.join(__dirname,'figma-6여-작업','allfiles-nmaps.json'),'utf8'));
const b=parseCsv(fs.readFileSync(path.join(__dirname,'naver-cafe-board-article-links.csv'),'utf8'));
const h=b[0].map(x=>x.trim());const I={};h.forEach((x,i)=>I[x]=i);
const board={};b.slice(1).forEach(r=>{const id=r[I.articleId];if(id&&!board[id])board[id]={url:r[I.url],title:r[I.title],menu:r[I.menuId]};});
const rows=[['articleId','file','figmaFileKey','naverUrl','title','replacePositions','replaceCount','skipPositions','exportFiles']];
let totalReplace=0; const counts={}; let gapped=0,noBoard=0;
for(const file in nmaps){
  for(const id in nmaps[file]){
    const pos=nmaps[file][id];
    const max=Math.max(...pos);
    const skip=[];for(let k=1;k<=max;k++)if(!pos.includes(k))skip.push(k);
    const exp=pos.map(n=>`exports/${id}-${n}.png`).join('|');
    const bd=board[id]||{}; if(!bd.url)noBoard++;
    const cleanUrl='https://cafe.naver.com/europilote/'+id;
    rows.push([id,file,KEYS[file],cleanUrl,(bd.title||'').replace(/[",]/g,' '),pos.join('|'),pos.length,skip.join('|'),exp]);
    totalReplace+=pos.length; counts[pos.length]=(counts[pos.length]||0)+1; if(skip.length)gapped++;
  }
}
const csv=rows.map(r=>r.map(c=>`"${String(c).replace(/"/g,'""')}"`).join(',')).join('\n');
fs.writeFileSync(path.join(__dirname,'naver-update-manifest.csv'),csv+'\n');
console.log('상품수:',rows.length-1,'| 총 교체이미지:',totalReplace,'| board매칭없음:',noBoard);
console.log('교체수 분포(개수:상품수):',JSON.stringify(Object.fromEntries(Object.entries(counts).sort((a,b)=>+a[0]-+b[0]))));
console.log('갭(선택교체 필요) 상품:',gapped,'/ 연속(1..N) 상품:',rows.length-1-gapped);
console.log('\n샘플 (선택교체 예시):');
rows.slice(1).filter(r=>r[8]).slice(0,8).forEach(r=>console.log('  ',r[0],r[1],'교체['+r[6]+'] 건너뜀['+r[8]+'] x'+r[7]));
