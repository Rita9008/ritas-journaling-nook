// Private pricing edits use existing SKU input cells; computed formulas are never overwritten.
export const PRICE_FIELDS=Object.freeze({priceOverride:"F",purchaseRmb:"N",packTotal:"O",saleQuantity:"P",unit:"Q",weight:"H",weightSource:"Z"});
export const PRICE_UNITS=Object.freeze(["cm","mm","m","枚","张","片","个","页","本","套","盒","包","pcs"]);
const has=(v)=>v!==""&&v!==null&&v!==undefined;
const clean=v=>String(v??"").trim();
const norm=v=>clean(v)==="默认款"?"":clean(v);
// Formatting-only identity: NFKC (full-/half-width punctuation) and whitespace. Never translate units or quantities.
export const normalizeSpecIdentity=v=>clean(v).normalize("NFKC").replace(/\s+/g,"");
export const sameSpecIdentity=(a,b)=>normalizeSpecIdentity(a)===normalizeSpecIdentity(b);
export const priceKey=o=>JSON.stringify([norm(o.style),clean(o.pack),normalizeSpecIdentity(o.spec)]);
export function priceValue(k,v){
 if(v==="")return "";
 if(k==="weightSource"){if(typeof v!=="string"||!["manual","estimated"].includes(v))throw Error("重量来源无效");return v;}
 if(k==="unit"){if(typeof v!=="string"||!PRICE_UNITS.includes(v))throw Error("数量单位无效");return v;}
 if(typeof v!=="number"||!Number.isFinite(v)||v<=0||v>1000000)throw Error("价格或数量须为正数");
 if(k==="weight"&&Math.abs(v*10-Math.round(v*10))>1e-6)throw Error("重量最多一位小数（克）");
 if((k==="priceOverride"||k==="purchaseRmb")&&Math.abs(v*100-Math.round(v*100))>1e-6)throw Error("金额最多两位小数");
 return v;
}
export function checkedPriceChanges(input){
 if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).some(k=>!Object.hasOwn(PRICE_FIELDS,k)))throw Error("价格字段无效");
 return Object.fromEntries(Object.keys(PRICE_FIELDS).filter(k=>Object.hasOwn(input,k)).map(k=>[k,priceValue(k,input[k])]));
}
export function validatePriceTuple(values,pack){
 const {purchaseRmb,packTotal,saleQuantity,unit,priceOverride}=values;
 if(has(packTotal)&&has(saleQuantity)&&Number(saleQuantity)>Number(packTotal))throw Error("售卖量不能大于包装总量");
 if(pack!=="分装"&&has(packTotal)&&has(saleQuantity)&&Number(packTotal)!==Number(saleQuantity))throw Error("完整包装售卖量必须等于包装总量");
 if(Object.hasOwn(values,"weight")&&Object.hasOwn(values,"weightSource")&&!has(values.weight)&&has(values.weightSource))throw Error("重量为空时不能设置来源");
 return values;
}
export function autoPrice(v,pack,cfg){
 if(!cfg||!Number.isFinite(cfg.rate)||cfg.rate<=0||![v.purchaseRmb,v.packTotal,v.saleQuantity].every(n=>typeof n==="number"&&Number.isFinite(n)&&n>0)||!clean(v.unit)||v.saleQuantity>v.packTotal)return null;
 if(pack!=="分装"&&v.saleQuantity!==v.packTotal)return null;
 const x=v.purchaseRmb/cfg.rate*v.saleQuantity/v.packTotal*(pack==="分装"?cfg.sample:cfg.full);
 if(!Number.isFinite(x)||x<=0)return null;
 const cents=Math.ceil(x*100-1e-8),base=Math.floor(cents/100)*100;
 return [0,50,80,100].map(t=>base+t).find(t=>t>=cents)/100;
}
export function pricingMatch(option,options,skus){
 skus=skus.filter(s=>!s.customSplitSourceId);
 if(options.filter(o=>priceKey(o)===priceKey(option)).length!==1)return {sku:null,ambiguous:true,exact:false};
 const pack=clean(option.pack),style=norm(option.style),exact=skus.filter(s=>norm(s.style)===style&&clean(s.pack)===pack&&sameSpecIdentity(s.spec,option.spec));
 if(exact.length===1)return {sku:exact[0],exact:true};
 if(exact.length>1)return {sku:null,ambiguous:true,exact:false};
 const pair=skus.filter(s=>norm(s.style)===style&&clean(s.pack)===pack);
 if(pair.length===1)return {sku:pair[0],exact:false};
 if(pair.length>1)return {sku:null,ambiguous:true,exact:false};
 // Sole user-named variant may retain its old default IDs; never infer across multiple styles.
 const names=new Set(options.filter(o=>norm(o.style)).map(o=>norm(o.style))),shared=options.some(o=>!norm(o.style)&&o.pack==="整包")&&names.size>0;
 if(style&&!shared&&names.size===1&&names.has(style)&&skus.length&&skus.every(s=>!norm(s.style))){
  const old=skus.filter(s=>clean(s.pack)===pack);if(old.length===1)return {sku:old[0],exact:false,alias:true};
  if(old.length>1)return {sku:null,ambiguous:true,exact:false};
 }
 return {sku:null,exact:false};
}
export function parsePending(raw){
 if(!raw)return [];
 let v;try{v=JSON.parse(raw)}catch{throw Error("待同步定价记录损坏，请先核实");}
 if(!Array.isArray(v)||v.length>200)throw Error("待同步定价结构无效");
 const seen=new Set();
 return v.map(r=>{
  if(!r||typeof r.style!=="string"||typeof r.pack!=="string"||typeof r.spec!=="string"||r.style.length>120||r.pack.length>40||r.spec.length>300||!r.pack||!r.spec)throw Error("待同步规格身份无效");
  const k=priceKey(r);if(seen.has(k))throw Error("待同步定价身份重复");seen.add(k);
  const changes=checkedPriceChanges(r.changes);if(!Object.keys(changes).length)throw Error("待同步定价为空");
  const expected=r.expected?checkedPriceChanges(r.expected):{};
  const previousId=typeof r.previousId==="string"&&r.previousId.length<=200?r.previousId:"";
  return {style:norm(r.style),pack:clean(r.pack),spec:clean(r.spec),changes,expected,previousId,...(r.allowWeightEstimate===true?{allowWeightEstimate:true}:{})};
 });
}
export function serializePending(rows){
 const raw=JSON.stringify(parsePending(JSON.stringify(rows)));
 if(raw.length>40000)throw Error("待同步定价记录太长");
 return raw;
}
export function pendingCanApply(pending,sku){
 if(pending.changes.weightSource==="estimated"&&isManualWeight(sku)&&pending.allowWeightEstimate!==true)return false;
 for(const [k,v] of Object.entries(pending.changes)){
  if(sku[k]===v)continue;
  // A saved edit tied to an existing SKU may replace only the exact expected value.
  if(pending.previousId){if(pending.previousId===sku.id&&Object.hasOwn(pending.expected,k)&&pending.expected[k]===sku[k])continue;return false;}
  if(!has(sku[k]))continue;return false;
 }
 return true;
}

// Weight is an independent measured anchor/estimated partner, never a shared
// series total. Count units only match the same count unit; lengths convert.
export const isManualWeight=v=>typeof v?.weight==="number"&&v.weight>0&&Number.isFinite(v.weight)&&v.weightSource!=="estimated";
const gramsValid=v=>typeof v==="number"&&Number.isFinite(v)&&v>0&&v<=1000000;
function physicalQuantity(n,u){
 if(typeof n!=="number"||!Number.isFinite(n)||n<=0||!PRICE_UNITS.includes(u))return null;
 const factors={cm:10,mm:1,m:1000};
 return Object.hasOwn(factors,u)?{family:"length",n:n*factors[u]}:{family:u,n};
}
const physicalEqual=(a,b)=>!!a&&!!b&&a.family===b.family&&Math.abs(a.n-b.n)<1e-6;
export function derivePairedWeight(sample,full,anchor){
 if(!sample||!full||!["sample","full"].includes(anchor))return null;
 const a=physicalQuantity(sample.saleQuantity,sample.unit),st=physicalQuantity(sample.packTotal,sample.unit),b=physicalQuantity(full.saleQuantity,full.unit),ft=physicalQuantity(full.packTotal,full.unit);
 if(!a||!b||!physicalEqual(st,ft)||!physicalEqual(b,ft)||a.family!==b.family||a.n>b.n)return null;
 const measured=anchor==="sample"?sample.weight:full.weight;if(!gramsValid(measured))return null;
 const result=anchor==="sample"?measured*b.n/a.n:measured*a.n/b.n;
 if(!gramsValid(result))return null;
 return Math.max(.1,Math.round(result*10)/10);
}
