// Read-only storefront projection. Never return supplier, pricing inputs, notes or review evidence.
import {currentOption,activationIssues,saleSpecification} from "./inventory-core.js";
import {publicDetails,parseDetails,validDetailStyles} from "./style-details.js";
import {createProductLocalizer} from "./catalog-localization.js";
const clean=v=>String(v??"").trim();
const price=v=>typeof v==="number"&&Number.isFinite(v)&&v>0&&v<=1000000?v:null;
const stock=v=>Number.isSafeInteger(v)&&v>=0&&v<=1000000?v:null;

function image(v){
 try{const u=new URL(clean(v));return u.protocol==="https:"&&!u.username&&!u.password?u.href:""}catch{return ""}
}
function option(s,p,products,skus,owner,local){
 const linked=currentOption(s,products,skus),sale=saleSpecification(s,products,skus),issues=activationIssues(s,products,skus),valid=issues.length===0&&s.status==="Active";
 if(!owner&&!valid)return null;
 const spec=sale?.text||clean(s.spec);
 return {id:clean(s.id),style:clean(s.style),styleEn:local.styleEn(s.style),pack:clean(s.pack),spec,specEn:local.specEn(spec),specSource:sale?.source||"pending",price:price(s.price),stock:stock(s.stock),image:image(s.image),...(owner?{rawSpec:clean(s.spec),status:clean(s.status),current:linked,publicVisible:valid,reason:valid?"":s.status!=="Active"?"SKU 未上架":issues.join("／")}:{})};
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
  return {id:clean(p.id),name:clean(p.name),...local.names,brand:clean(p.brand),tab:clean(p.tab),sub:clean(p.sub),kind:clean(p.kind),image:image(p.image),details:extra,options,...(owner?{legacySeriesPrice:price(p.legacySeriesPrice),legacySeriesStock:stock(p.legacySeriesStock),rawName:clean(p.name),status:clean(p.status),mainStyle:clean(p.style),mainSpec:clean(p.spec)}:{})};
 });
 const summary={series:items.length,verifiedOptions:items.reduce((n,p)=>n+p.options.filter(s=>!owner||s.publicVisible).length,0)};
 if(owner){summary.skuRows=skus.length;summary.unlinkedSkuRows=skus.filter(s=>!products.some(p=>p.id===s.parent)).length;summary.activeSeries=items.filter(p=>p.status==="Active").length;}
 return {date:catalog.date||new Date().toISOString(),mode:owner?"owner":"public",items,summary};
}
