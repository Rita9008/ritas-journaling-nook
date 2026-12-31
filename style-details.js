// Confirmed style details: only five customer-facing text properties are persisted.
export const DETAIL_FIELDS=Object.freeze({material:"材质 / 纸质",dimensions:"尺寸 / 胶带宽度",texture:"特殊纹理",finish:"工艺 / 烫金烫银",detailSummary:"简短介绍"});
const clean=v=>String(v??"").trim();
export const detailStyle=v=>["","默认款","Standard"].includes(clean(v))?"默认款":clean(v);
const aliases=new Set(["分装","整卷","整本","整盒","整包","完整包装（待确认）"]);
export function validDetailStyles(style){
 const names=clean(style).split(/[|｜]/).map(clean).filter(Boolean);
 return new Set(!names.length||names.every(n=>aliases.has(n))?["默认款"]:names.map(detailStyle));
}
export function parseDetails(raw){
 if(!raw)return [];
 let v;try{v=JSON.parse(raw)}catch{throw Error("已保存的详情无法解析，请先核对原始记录");}
 if(!Array.isArray(v)||v.length>100)throw Error("详情结构无效");
 const seen=new Set();
 return v.map(row=>{
  if(!row||typeof row!=="object"||Array.isArray(row)||typeof row.style!=="string"||Object.keys(row).some(k=>k!=="style"&&!Object.hasOwn(DETAIL_FIELDS,k)))throw Error("详情结构无效");
  const style=detailStyle(row.style);if(style.length>120||seen.has(style))throw Error("二级详情款式名称重复或过长");seen.add(style);
  const result={style};
  for(const k of Object.keys(DETAIL_FIELDS)){if(row[k]!=null&&typeof row[k]!=="string")throw Error("详情字段必须是文字");const val=clean(row[k]);if(val.length>(k==="detailSummary"?500:150))throw Error("详情文字过长");result[k]=val;}
  return result;
 });
}
export function serializeDetails(rows,style){
 const permitted=validDetailStyles(style),data=parseDetails(JSON.stringify(rows)).filter(r=>Object.keys(DETAIL_FIELDS).some(k=>r[k]));
 if(data.some(r=>!permitted.has(r.style)))throw Error("详情的二级款式不在商品当前款式中，请核实");
 const raw=JSON.stringify(data);
 if(raw.length>40000)throw Error("商品详情文字总量过大");
 return raw;
}
export function publicDetails(products){
 return products.filter(p=>p.status==="Active").flatMap(p=>{
  try{const permitted=validDetailStyles(p.style),details=parseDetails(p.styleDetails).filter(r=>permitted.has(r.style)&&Object.keys(DETAIL_FIELDS).some(k=>r[k]));return details.length?[{id:p.id,details}]:[];}catch{return [];}
 });
}
// Price research suggestions: do not infer acquisition cost from list/sale prices.
function specAmount(value){
 const s=clean(value).normalize("NFKC");
 const m=s.match(/^(\d+(?:\.\d+)?)\s*(cm|mm|m|枚|张|片|个|pcs|sheets?)$/i);
 if(!m)return null;
 const n=Number(m[1]);if(!(n>0&&Number.isFinite(n)))return null;
 const unit=m[2].toLowerCase();
 return ["cm","mm","m"].includes(unit)?{n:n*({cm:10,mm:1,m:1000}[unit]),unit:"length"}:{n,unit};
}
export function roundPrice(x){
 if(!(x>0&&Number.isFinite(x)))return null;
 const cents=Math.ceil(x*100-1e-8),base=Math.floor(cents/100)*100;
 return ([0,50,80,100].map(t=>base+t).find(t=>t>=cents))/100;
}
export function suggestedPricing(row,sampleSpec,fullSpec,config={rate:4.6,sample:3,full:2.2},manualFraction=null){
 const rate=Number(config.rate),sample=Number(config.sample),full=Number(config.full);
 if(!(sample>0&&full>0&&Number.isFinite(sample)&&Number.isFinite(full)))return null;
 const raw=clean(row?.priceRmb),r=Number(raw);
 if(!/^\d+(?:\.\d+)?$/.test(raw)||!(r>0&&Number.isFinite(r))||!(rate>0&&Number.isFinite(rate)))return null;
 const kind=clean(row.priceKind).toLowerCase();
 if(kind!=="purchase"||!clean(row.priceEvidence))return {reference:r,kind:kind||"reference"};
 const a=specAmount(sampleSpec),b=specAmount(fullSpec);
 const fraction=manualFraction!==null?(manualFraction>0&&manualFraction<=1?manualFraction:null):a&&b&&a.unit===b.unit&&a.n<=b.n?a.n/b.n:null;
 return {purchase:r,full:(b||fraction!==null)?roundPrice(r*full/rate):null,sample:fraction===null?null:roundPrice(r*sample*fraction/rate),rate};
}

// A sole default research row may describe a sole user-named current variant.
// It supplies only research details; it never changes the confirmed variant name.
export function matchResearchDetail(reviews,style,styles){
 const rows=Array.isArray(reviews)?reviews:[],target=detailStyle(style),names=[...new Set(styles.map(detailStyle))];
 return rows.find(r=>detailStyle(r.style)===target)||
  (names.length===1&&names[0]===target&&rows.length===1&&detailStyle(rows[0].style)==="默认款"?rows[0]:null);
}
