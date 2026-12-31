// Percent off the current confirmed SKU retail price; never modify the original price.
export function validDiscountPercent(v){return typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=99&&Math.abs(v*10-Math.round(v*10))<1e-6}
export function discountPercent(v){return validDiscountPercent(v)?v:0}
export function priceForDiscount(original,rate){
 if(typeof original!=="number"||!Number.isFinite(original)||original<=0||original>1000000)return {price:null,originalPrice:null,discountPercent:0};
 const pct=discountPercent(rate),cents=Math.round(original*100),sale=Math.max(1,Math.round(cents*(1000-Math.round(pct*10))/1000));
 return {price:sale/100,originalPrice:cents/100,discountPercent:sale<cents?pct:0};
}
export function planDiscountBatch(products,targets,percent){
 if(!validDiscountPercent(percent)||!Array.isArray(targets)||!targets.length||targets.length>1000)throw Object.assign(Error("请选择商品，并填写 0–99% 的有效折扣（最多一位小数）"),{status:400});
 const map=new Map(products.map(p=>[p.id,p])),seen=new Set(),writes=[];
 for(const t of targets){
  if(!t||typeof t.id!=="string"||!validDiscountPercent(t.expected)||seen.has(t.id))throw Object.assign(Error("折扣商品或预期值无效"),{status:400});
  seen.add(t.id);const p=map.get(t.id);
  if(!p||p.discountInvalid||p.discountPercent!==t.expected)throw Object.assign(Error("商品折扣已变化或无效："+t.id+"；请刷新并重新选择"),{status:409});
  if(p.discountPercent!==percent)writes.push({id:p.id,row:p.row,percent});
 }
 return writes;
}
