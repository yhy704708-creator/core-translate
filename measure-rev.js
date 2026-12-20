const { JSDOM } = require('jsdom'); const fs=require('fs'), path=require('path');
const root=__dirname, X=path.join(root,'..','opus','x');
const dom=new JSDOM('<!doctype html>',{url:'https://x/',runScripts:'outside-only'});const w=dom.window;
w.fetch=(u)=>{const p=path.join(root,String(u).replace('https://x/',''));if(!fs.existsSync(p))return Promise.resolve({ok:false,text:()=>Promise.resolve(''),json:()=>Promise.resolve({})});const b=fs.readFileSync(p,'utf8');return Promise.resolve({ok:true,text:()=>Promise.resolve(b),json:()=>Promise.resolve(JSON.parse(b))});};
w.eval(fs.readFileSync(path.join(root,'core-translate.js'),'utf8'));w.eval(fs.readFileSync(path.join(root,'pack-loader.js'),'utf8'));
function sample(code){
  const dirs=fs.existsSync(X)?fs.readdirSync(X).filter(d=>d.indexOf('-b')>0&&(d.indexOf('en-'+code)===0||d.indexOf(code+'-en')===0)):[];
  for(const d of dirs){const dir=path.join(X,d);for(const f of fs.readdirSync(dir)){if(f.endsWith('.'+code)){const ls=fs.readFileSync(path.join(dir,f),'utf8').split('\n').map(x=>x.trim()).filter(x=>x&&x.split(/\s+/).length>=3&&x.split(/\s+/).length<=18);if(ls.length>40)return ls.slice(-60);}}}
  return [];
}
(async()=>{
 const idx=JSON.parse(fs.readFileSync(path.join(root,'packs','index.json'),'utf8'));
 const rev=idx.packs.filter(p=>p.to==='ar'&&p.from!=='en');
 const rows=[];
 for(const p of rev){
   const s=sample(p.from); if(!s.length){rows.push({id:p.id,cov:null});continue;}
   await w.CorePacks.open(p.from,'ar',{});
   let cov=0,n=0;
   for(const line of s){const r=await w.CorePacks.translateIn(line,p.from,'ar');cov+=r.covered;n+=r.words;}
   rows.push({id:p.id,cov:n?Math.round(cov/n*100):0,mb:p.model_mb});
 }
 rows.sort((a,b)=>(b.cov||0)-(a.cov||0));
 console.log(rows.map(r=>r.id+' '+(r.cov===null?'no-test':r.cov+'%')+' '+r.mb+'MB').join('\n'));
 const ok=rows.filter(r=>r.cov!==null);
 saveJ(Object.assign(loadJ(), Object.fromEntries(rows.filter(r=>r.cov!==null).map(r => [r.id, r.cov]))));
  console.log('--- measured',ok.length,'| under 90:',ok.filter(r=>r.cov<90).length,'| min',Math.min(...ok.map(r=>r.cov)),'max',Math.max(...ok.map(r=>r.cov)));
})();
