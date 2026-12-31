/* Secondary-style product facts; public endpoint contains only owner-confirmed attributes. */
(function(){
"use strict";
const preview=new URLSearchParams(location.search).get("preview");
const fields={material:["Material","材质 / 纸质"],dimensions:["Size / tape width","尺寸 / 胶带宽度"],texture:["Texture","特殊纹理"],finish:["Finish","工艺"],detailSummary:["Details","简短介绍"]};
const key=v=>["","Standard","默认款"].includes(String(v??"").trim())?"默认款":String(v??"").trim();
const clean=v=>typeof v==="string"?v.trim():"";
const has=r=>r&&Object.keys(fields).some(k=>clean(r[k]));
function paint(box,confirmed,suggestion){
 if(!box)return;box.replaceChildren();const rows=Object.keys(fields).map(k=>({k,value:clean(confirmed?.[k])||clean(suggestion?.[k]),draft:!clean(confirmed?.[k])&&!!clean(suggestion?.[k])})).filter(r=>r.value);
 box.hidden=!rows.length;if(!rows.length)return;
 const zh=document.documentElement.lang.toLowerCase().startsWith("zh"),heading=document.createElement("h3");heading.textContent=zh?"款式详情":"Style details";box.append(heading);
 const dl=document.createElement("dl");
 for(const r of rows){const dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=fields[r.k][zh?1:0];dd.textContent=r.value;if(r.draft){const badge=document.createElement("small");badge.className="rjn-detail-draft";badge.textContent=zh?" · 待核实":" · draft";dd.append(badge)}dl.append(dt,dd)}
 box.append(dl);
}
function match(rows,style){return Array.isArray(rows)?rows.find(r=>key(r.style)===key(style)):null;}
function parse(raw){try{const r=JSON.parse(raw||"[]");return Array.isArray(r)?r:[]}catch{return []}}
function matchResearch(rows,style,styles){const names=[...new Set(styles.map(key))];return match(rows,style)||(Array.isArray(rows)&&rows.length===1&&key(rows[0].style)==="默认款"&&names.length===1&&names[0]===key(style)?rows[0]:null);}
window.RitaStyleDetails={paint,match,matchResearch,parse};
const css=document.createElement("style");css.textContent=".rjn-style-details{margin:9px 0 14px;padding:11px 13px;border:1px solid #aca2b254;border-radius:10px;text-align:left;line-height:1.5}.rjn-style-details[hidden]{display:none!important}.rjn-style-details h3{font:600 14px/1.4 system-ui;margin:0 0 6px}.rjn-style-details dl{display:grid;grid-template-columns:minmax(80px,auto) minmax(0,1fr);gap:4px 10px;margin:0;font-size:13px}.rjn-style-details dt{opacity:.73}.rjn-style-details dd{margin:0;overflow-wrap:anywhere;white-space:pre-wrap}.rjn-detail-draft{color:inherit;opacity:.65}.customer-preview-active #skuPreviewInfo[hidden]{display:none!important}";
document.head.append(css);
if(preview==="customer"||preview==="sku")return; // private preview uses authenticated catalog response.
const original=detail;let rowsByProduct=new Map(),open=null;
function refresh(){
 if(!open||!modal.open)return;
 const host=$("content"),buy=host.querySelector(".detail-purchase");if(!buy||!host.querySelector(".detail-heading"))return;
 const p=products.find(v=>v.id===open);if(!p)return;
 const selected=host.querySelector(".variant-tiles button[aria-pressed='true']"),index=selected?.dataset.variant;
 const style=index!=null?p.variants[Number(index)]:!p.variants.length?"默认款":p.variants.length===1?p.variants[0]:null;
 let rows=rowsByProduct.get(open)||[],r=style!=null?match(rows,style):null;
 // Historical public product cards sometimes use only the package labels as variants.
 if(!r&&rows.length===1&&key(rows[0].style)==="默认款"&&p.variants.every(v=>["分装","整卷","整本","整盒","整包","Standard","默认款"].includes(v)))r=rows[0];
 let box=host.querySelector(".rjn-style-details");if(!box){box=document.createElement("section");box.className="rjn-style-details";buy.before(box)}
 paint(box,r,null);
}
detail=function(id){open=id;original(id);refresh();};
$("content").addEventListener("click",e=>{if(e.target.closest("[data-variant]"))refresh()});
modal.addEventListener("close",()=>{open=null});
fetch("/api/catalog-details",{cache:"no-cache",credentials:"omit"}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(d=>{if(Array.isArray(d.items)){rowsByProduct=new Map(d.items.filter(v=>typeof v.id==="string").map(v=>[v.id,v.details]));refresh()}}).catch(()=>{});
})();