// Read-only storefront projection. Never return supplier, pricing inputs, notes or review evidence.
import {currentOption} from "./inventory-core.js";
import {parseMainOptions} from "./catalog-options.js";
import {publicDetails,parseDetails,validDetailStyles} from "./style-details.js";
import {createProductLocalizer} from "./catalog-localization.js";
const clean=v=>String(v??"").trim();
const price=v=>typeof v==="number"&&Number.isFinite(v)&&v>0&&v<=1000000?v:null;
const stock=v=>Number.isSafeInteger(v)&&v>=0&&v<=1000000?v:null;
const knownSpec=v=>!!clean(v)&&!/待确认|待核实|未能|未知|pending|unknown/i.test(clean(v));
const packs=new Set(["分装","整卷","整本","整盒","整包"]);
function image(v){
 try{const u=new URL(clean(v));return u.protocol==="https:"&&!u.username&&!u.password?u.href:""}catch{return ""}
}
function current(s,p,products,skus){
 // Shared legacy assortments were reconstructed from old SKUs, not an explicitly saved MAIN structure.
 try{const d=parseMainOptions(p.style,p.spec,skus.filter(x=>x.parent===p.id));if(d.blocked||(d.mode==="shared"&&d.legacy))return false;
 return currentOption(s,products,skus);
 }catch{return false}
}
function option(s,p,products,skus,owner,local){
 const linked=current(s,p,products,skus),valid=linked&&packs.has(clean(s.pack))&&knownSpec(s.spec)&&price(s.price)!==null&&stock(s.stock)!==null&&s.status==="Active"&&p.status==="Active";
 if(!owner&&!valid)return null;
 return {id:clean(s.id),style:clean(s.style),styleEn:local.styleEn(s.style),pack:clean(s.pack),spec:clean(s.spec),specEn:local.specEn(s.spec),price:price(s.price),stock:stock(s.stock),image:image(s.image),...(owner?{status:clean(s.status),current:linked,publicVisible:valid,reason:valid?"":p.status!=="Active"?"主商品未上架":s.status!=="Active"?"SKU 未上架":!linked?"未匹配当前规格":!knownSpec(s.spec)||!packs.has(clean(s.pack))?"规格待核实":price(s.price)===null?"售价待核实":"库存待盘点"}:{})};
}
export function buildLiveCatalog(catalog,{owner=false}={}){
 const products=catalog.products||[],skus=catalog.skus||[];
 const skuBy=new Map();for(const s of skus){if(!skuBy.has(s.parent))skuBy.set(s.parent,[]);skuBy.get(s.parent).push(s)}
 const details=new Map(publicDetails(products).map(x=>[x.id,x.details]));
 const items=products.filter(p=>owner||p.status==="Active").map(p=>{
  let extra=details.get(p.id)||[];
  if(owner&&p.status!=="Active"){try{const allowed=validDetailStyles(p.style);extra=parseDetails(p.styleDetails).filter(x=>allowed.has(x.style))}catch{}}
  const rows=skuBy.get(p.id)||[];
  const local=createProductLocalizer(p,[...rows.map(s=>s.style),...extra.map(d=>d.style)]);
  const options=rows.map(s=>option(s,p,products,skus,owner,local)).filter(Boolean);
  extra=extra.map(d=>({...d,...local.detail(d)}));
  return {id:clean(p.id),name:clean(p.name),...local.names,brand:clean(p.brand),tab:clean(p.tab),sub:clean(p.sub),kind:clean(p.kind),image:image(p.image),legacySeriesPrice:price(p.legacySeriesPrice),legacySeriesStock:stock(p.legacySeriesStock),details:extra,options,...(owner?{rawName:clean(p.name),status:clean(p.status),mainStyle:clean(p.style),mainSpec:clean(p.spec)}:{})};
 });
 const summary={series:items.length,verifiedOptions:items.reduce((n,p)=>n+p.options.filter(s=>!owner||s.publicVisible).length,0)};
 if(owner){summary.skuRows=skus.length;summary.unlinkedSkuRows=skus.filter(s=>!products.some(p=>p.id===s.parent)).length;summary.activeSeries=items.filter(p=>p.status==="Active").length;}
 return {date:catalog.date||new Date().toISOString(),mode:owner?"owner":"public",items,summary};
}
