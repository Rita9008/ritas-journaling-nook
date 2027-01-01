import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const workerSource=readFileSync(new URL("../surprise-worker.js",import.meta.url),"utf8");
assert.ok(workerSource.includes("img-src 'self' data: blob: https://drive.google.com https://*.googleusercontent.com https://lh3.google.com;"));assert.ok(workerSource.includes("connect-src 'self';"));
import {printRows,filterPrintRows,selectPrintVisual,renderPrintTable,printImageURL,loadThumbs,computePrintLayout,printableWidth} from "../catalog-print.js";
const urlA="https://drive.google.com/thumbnail?id=1JcK5pAQR2gLFFjy8Mqd-RJeN_JXen9lH&sz=w1200#rjnref=official",urlB="https://drive.google.com/thumbnail?id=11a-bkF4r1beoqPZdCTBjHwmNpdzta0el&sz=w1200#rjnref=official";
const p={id:"Pack_01_Nature_02",name:"自然素材包",displayNameEn:"Nature Ephemera Packs · 02",brand:"RJN",tab:"craft_pack",sub:"nature",kind:"mixed",style:"020 · 柠檬微光1 | 021 · 柠檬微光2",spec:"020 · 柠檬微光1：整包@13枚 | 021 · 柠檬微光2：整包@25枚",status:"Active",styleDetails:JSON.stringify([{style:"020 · 柠檬微光1",dimensions:"40 mm",material:"混合纸材"},{style:"021 · 柠檬微光2",dimensions:"50 mm",material:"混合纸材"}]),discountPercent:0};
const s=(id,style,spec,price,image,n)=>({id,parent:p.id,style,pack:"整包",spec,price,stock:6,status:"Active",image,packTotal:n,saleQuantity:n,unit:"枚"});
const a=s("Nature-020","020 · 柠檬微光1","13枚",4.5,urlA,13),b=s("Nature-021","021 · 柠檬微光2","25枚",6,urlB,25);
const rows=printRows({products:[p],skus:[a,b]});assert.equal(rows.length,2);
assert.equal(filterPrintRows(rows,{tab:"craft_pack",sub:"nature",query:"Nature-021"}).length,1);assert.equal(filterPrintRows(rows,{tab:"jp"}).length,0);
const media={imageURL:v=>v,photoCrop:()=>null,isReferencePhoto:v=>v.includes("rjnref"),styleVisual:()=>({url:urlB})};
const smallA="https://drive.google.com/thumbnail?id=1JcK5pAQR2gLFFjy8Mqd-RJeN_JXen9lH&sz=w360",smallB="https://drive.google.com/thumbnail?id=11a-bkF4r1beoqPZdCTBjHwmNpdzta0el&sz=w360";
assert.equal(selectPrintVisual(rows[0],media).url,smallA);assert.equal(selectPrintVisual(rows[1],media).url,smallB);assert.equal(selectPrintVisual(rows[0],null).label,"官方参考图");assert.equal(selectPrintVisual(rows[0],null).url,smallA);
assert.equal(printImageURL("/media/1JcK5pAQR2gLFFjy8Mqd-RJeN_JXen9lH"),smallA);
assert.equal(printImageURL("https://drive.google.com/file/d/1JcK5pAQR2gLFFjy8Mqd-RJeN_JXen9lH/view"),smallA);
assert.equal(printImageURL("https://drive.google.com.evil.example/file/d/1JcK5pAQR2gLFFjy8Mqd-RJeN_JXen9lH/view"),"");
const makeImage=(src,ok)=>{let calls=[],img={dataset:{printSrc:src},naturalWidth:0,complete:false,calls,closest:()=>null};Object.defineProperty(img,"src",{set(v){calls.push(v);img.naturalWidth=ok(v)?160:0;img.complete=true;queueMicrotask(()=>img.naturalWidth?img.onload?.():img.onerror?.());}});return img;};
const retry=makeImage(smallA,v=>v.includes("w160")),proxy=makeImage(smallB,v=>v.startsWith("/media/")),direct=makeImage(smallB,v=>v.includes("w360")),bad=makeImage(smallA,()=>false);
const result=await loadThumbs({querySelectorAll:()=>[retry,proxy,direct,bad]},1,()=>true,()=>{});
assert.deepEqual(result,{loaded:3,failed:1,total:4});assert.equal(retry.calls.length,2);assert.equal(proxy.calls.length,3);assert.equal(direct.calls.length,1);assert.equal(bad.calls.length,3);assert.equal(retry.referrerPolicy,"no-referrer");

const html=renderPrintTable(rows,["photo","name","dimensions","pack","price","stock"],media);
for(const value of ["Pack_01_Nature_02","Nature-020","Nature-021","40 mm","50 mm","$4.50","$6.00","官方参考图","data-print-src"])assert.ok(html.includes(value),value);
const edition={...rows[0],s:{...a,image:"",pack:"整包（新款）"}};assert.equal(selectPrintVisual(edition,media),null);assert.match(renderPrintTable([edition],["photo"],media),/缺少对应图/);
const history={...rows[0],classification:"history",s:{...a,image:""}};assert.equal(selectPrintVisual(history,media),null);assert.equal(filterPrintRows([history],{}).length,0);assert.equal(filterPrintRows([history],{history:true}).length,1);
const discount=printRows({products:[{...p,discountPercent:10}],skus:[a,b]});assert.match(renderPrintTable(discount,["price"],media),/\$4\.05/);
console.log("catalog print: exact SKU photos, row filters, dimensions, sale price, mandatory IDs, missing edition and history passed");

const defaultKeys=["photo","parent","sku","name","style","dimensions","pack","price","stock"];
const allKeys=[...defaultKeys,"status","brand","category","material","weight","english"];
const long={...rows[0],p:{...p,id:"Molinta_038",name:"卓大王原创新款超长商品名称多材质特种纸可爱复古拼贴手账素材组合便签贴纸"},s:{...a,id:"Molinta_038-N75D13BC53EF9",style:"雾面PET特油和纸测试长款式",pack:"分装",stock:6},spec:"100cm",detail:{dimensions:"45mm",material:"PET"}};
const realistic=[long,...rows,...rows,...rows];
for(const paper of ["Letter","A4"])for(const orientation of ["portrait","landscape"])for(const keys of [defaultKeys,allKeys]){
 const layout=computePrintLayout(realistic,keys,paper,orientation),get=(key)=>layout.columns.find(c=>c.key===key);
 assert.ok(Math.abs(layout.columns.reduce((n,c)=>n+c.px,0)-layout.available)<.01);
 assert.ok(layout.widthMm===printableWidth(paper,orientation));
 assert.ok(get("name").px>get("stock").px);assert.ok(get("sku").px>get("stock").px);assert.ok(get("pack").px<get("name").px);
 for(const c of layout.columns){for(const lines of c.lines){const result=layout.font(lines,c);assert.ok(result.size>=8.5&&result.size<=12);if(result.wrap)assert.equal(result.size,8.5);}}
 const h=renderPrintTable(realistic,keys,null,paper,orientation);assert.ok(h.includes("width:"+layout.widthMm+"mm"));assert.ok(h.includes("Molinta_038-N75D13BC53EF9"));assert.ok(h.includes("font-size:8.5pt;white-space:normal"));
}
const short=computePrintLayout(rows,["name","price","stock"],"Letter","landscape");assert.equal(short.base,12);assert.equal(short.font(["6"],short.columns.find(c=>c.key==="stock")).wrap,false);
console.log("adaptive content-aware widths, minimum font, portrait/landscape, and complete long text passed");
