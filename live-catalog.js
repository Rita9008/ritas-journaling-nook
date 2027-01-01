// Read-only storefront projection. Never return supplier, pricing inputs, notes or review evidence.
import {priceForDiscount} from "./catalog-discount.js";
import {currentOption,activationIssues,saleSpecification,isPublicSku} from "./inventory-core.js";
import {reconcileMainOptions} from "./catalog-options.js";
import {publicDetails,parseDetails,validDetailStyles} from "./style-details.js";
import {createProductLocalizer} from "./catalog-localization.js";
const clean=v=>String(v??"").trim();
const price=v=>typeof v==="number"&&Number.isFinite(v)&&v>0&&v<=1000000?v:null;
const stock=v=>Number.isSafeInteger(v)&&v>=0&&v<=1000000?v:null;

function image(v){
 try{const u=new URL(clean(v));return u.protocol==="https:"&&!u.username&&!u.password?u.href:""}catch{return ""}
}
const styleIdentity=v=>clean(v)==="默认款"||!clean(v)?"默认款":clean(v);
// Product facts verified directly from the owner's published product charts.
// A material-consolidated style must not claim which material was purchased.
// This is a read-only fallback, overridden by the owner's MAIN details.
const verifiedCommonDetails={Molinta_018:{dimensions:"宽47mm",finish:"模切、离型纸"}};
function confirmedStyleNames(p,rows,extra){
 const seen=new Set();
 try{
  const draft=reconcileMainOptions(p,rows);
  if(!draft.blocked)for(const r of draft.rows){const name=styleIdentity(r.style);if(name)seen.add(name)}
 }catch{}
 for(const d of extra)seen.add(styleIdentity(d.style));
 return seen;
}
function projectedStyles(p,rows,extra,options,products,skus,local,names){
 // No Spec_Review candidates: only MAIN styles, saved details or eligible, current SKU data.
 const namesWithOptions=new Set(names);
 // An empty style on a shared whole-package SKU is not an extra variant.
 for(const o of options){if(!o.publicVisible&&Object.hasOwn(o,"publicVisible"))continue;const a=styleIdentity(o.style);if(a==="默认款"&&[...names].some(x=>x!=="默认款"))continue;namesWithOptions.add(a);}
 return [...namesWithOptions].slice(0,100).map(style=>{
  const urls=new Set(rows.filter(s=>styleIdentity(s.style)===style&&currentOption(s,products,skus)).map(s=>image(s.image)).filter(Boolean));
  return {style,styleEn:local.styleEn(style),...(urls.size===1?{styleImage:[...urls][0]}:{})};
 });
}
function option(s,p,products,skus,owner,local){
 const linked=currentOption(s,products,skus),sale=saleSpecification(s,products,skus),issues=activationIssues(s,products,skus),valid=isPublicSku(s,products,skus);
 if(!owner&&!valid)return null;
 const spec=sale?.text||clean(s.spec);
 return {id:clean(s.id),style:clean(s.style),styleEn:local.styleEn(s.style),pack:clean(s.pack),spec,specEn:local.specEn(spec),specSource:sale?.source||"pending",...priceForDiscount(price(s.price),p.discountPercent),stock:stock(s.stock),image:image(s.image),...(owner?{rawSpec:clean(s.spec),saleQuantity:typeof s.saleQuantity==="number"&&Number.isFinite(s.saleQuantity)?s.saleQuantity:null,packTotal:typeof s.packTotal==="number"&&Number.isFinite(s.packTotal)?s.packTotal:null,unit:clean(s.unit),weight:typeof s.weight==="number"&&Number.isFinite(s.weight)?s.weight:null,status:clean(s.status),current:linked,publicVisible:valid,reason:valid?"":s.status!=="Active"?"SKU 未上架":issues.join("／")}:{})};
}
export function buildLiveCatalog(catalog,{owner=false}={}){
 const products=catalog.products||[],skus=catalog.skus||[];
 const skuBy=new Map();for(const s of skus){if(!skuBy.has(s.parent))skuBy.set(s.parent,[]);skuBy.get(s.parent).push(s)}
 const details=new Map(publicDetails(products).map(x=>[x.id,x.details]));
 const items=products.filter(p=>owner||p.status==="Active").map(p=>{
  let extra=details.get(p.id)||[];
  if(owner&&p.status!=="Active"){try{const allowed=validDetailStyles(p.style);extra=parseDetails(p.styleDetails).filter(x=>allowed.has(x.style))}catch{}}
  const rows=skuBy.get(p.id)||[];
  const names=confirmedStyleNames(p,rows,extra);
  const verified=verifiedCommonDetails[p.id];if(verified&&!extra.length&&!clean(p.styleDetails))extra=[...names].map(style=>({style,material:"",dimensions:verified.dimensions,texture:"",finish:verified.finish,detailSummary:""}));
  const local=createProductLocalizer(p,[...names,...rows.map(s=>s.style),...extra.map(d=>d.style)]);
  const options=rows.map(s=>option(s,p,products,skus,owner,local)).filter(Boolean);
  const styles=projectedStyles(p,rows,extra,options,products,skus,local,names);
  extra=extra.map(d=>({...d,...local.detail(d)}));
  return {id:clean(p.id),name:clean(p.name),...local.names,brand:clean(p.brand),tab:clean(p.tab),sub:clean(p.sub),kind:clean(p.kind),image:image(p.image),details:extra,styles,options,...(owner?{legacySeriesPrice:price(p.legacySeriesPrice),legacySeriesStock:stock(p.legacySeriesStock),rawName:clean(p.name),status:clean(p.status),mainStyle:clean(p.style),mainSpec:clean(p.spec)}:{})};
 });
 const summary={series:items.length,verifiedOptions:items.reduce((n,p)=>n+p.options.filter(s=>!owner||s.publicVisible).length,0)};
 if(owner){summary.skuRows=skus.length;summary.unlinkedSkuRows=skus.filter(s=>!products.some(p=>p.id===s.parent)).length;summary.activeSeries=items.filter(p=>p.status==="Active").length;}
 return {date:catalog.date||new Date().toISOString(),mode:owner?"owner":"public",items,summary};
}
