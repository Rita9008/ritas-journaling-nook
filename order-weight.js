/* Shared estimated order-weight arithmetic, no network, persistence, or checkout effects. */
(function(root){
"use strict";
const DEFAULT_BOX_WEIGHT_G=250;
const MAX_WEIGHT_G=1000000;
const SHIP_METHODS=new Set(["letter","courier","parcel","shipping","mail"]);
function isKnownWeight(v){return typeof v==="number"&&Number.isFinite(v)&&v>0&&v<=MAX_WEIGHT_G;}
function validQty(v){return Number.isSafeInteger(v)&&v>=1&&v<=1000000;}
function normalizedBoxWeight(value){return isKnownWeight(value)?value:DEFAULT_BOX_WEIGHT_G;}
function calculate(lines,method,configuredBoxWeight){
 const rows=Array.isArray(lines)?lines:[],pickup=method==="pickup",shipping=SHIP_METHODS.has(method),deliveryKnown=pickup||shipping;
 let knownProductWeightG=0,knownLineCount=0,unknownLineCount=0,unknownUnitCount=0,unknownQuantityLineCount=0,unitCount=0;
 for(const line of rows){
  const q=line?.qty,w=line?.weight;
  if(!validQty(q)){unknownLineCount++;unknownQuantityLineCount++;continue;}
  unitCount+=q;
  if(!isKnownWeight(w)){unknownLineCount++;unknownUnitCount+=q;continue;}
  const contribution=w*q;
  if(!Number.isFinite(contribution)||!Number.isFinite(knownProductWeightG+contribution)||knownProductWeightG+contribution>Number.MAX_SAFE_INTEGER){unknownLineCount++;unknownUnitCount+=q;continue;}
  knownProductWeightG+=contribution;knownLineCount++;
 }
 const boxWeightG=shipping&&rows.length?normalizedBoxWeight(configuredBoxWeight):0;
 const complete=unknownLineCount===0;
 const productWeightG=complete?knownProductWeightG:null;
 return {deliveryMethod:method,deliveryKnown,shipping,pickup,empty:rows.length===0,unitCount,knownLineCount,
  unknownLineCount,unknownUnitCount,unknownQuantityLineCount,knownProductWeightG,productWeightG,boxWeightG,
  boxWeightDefaulted:shipping&&rows.length>0&&!isKnownWeight(configuredBoxWeight),
  estimatedTotalWeightG:deliveryKnown&&complete?knownProductWeightG+boxWeightG:null,
  knownEstimatedWeightG:deliveryKnown?knownProductWeightG+boxWeightG:null};
}
function grams(v){return typeof v==="number"&&Number.isFinite(v)?v.toLocaleString("en-CA",{maximumFractionDigits:3})+" g":"—";}
function lowerGrams(v){return grams(Math.floor(v*1000)/1000);}
function rowsFor(summary,translate=(en,zh)=>en){
 const s=summary;
 if(!s)return [[translate("Order weight","订单重量"),translate("Weight unavailable","重量暂不可用")]];
 const rows=[];
 if(s.productWeightG!==null)rows.push([s.pickup?translate("Product weight · pickup (no shipping box)","商品预估重量 · 自提（不含邮寄箱）"):translate("Estimated product weight","商品预估重量"),grams(s.productWeightG)]);
 else{
  rows.push([translate("Known product weight (partial)","已知商品重量（部分）"),s.knownLineCount?grams(s.knownProductWeightG):translate("None confirmed","暂无已确认重量")]);
  const q=s.unknownQuantityLineCount?translate(" + unknown quantity on "," + 数量未知行 ")+s.unknownQuantityLineCount:"";
  rows.push([translate("Weight pending","重量待确认"),s.unknownLineCount+translate(" option(s) / "," 个规格 / ")+s.unknownUnitCount+translate(" unit(s)"," 件")+q]);
 }
 if(s.shipping&&!s.empty){
  rows.push([translate("Estimated packaging box","预估包装箱重量"),grams(s.boxWeightG)+(s.boxWeightDefaulted?translate(" (default estimate)","（默认预估）"):"")]);
  rows.push([translate("Estimated shipping total weight","邮寄预估总重"),s.estimatedTotalWeightG!==null?grams(s.estimatedTotalWeightG):translate("Pending · known estimate at least ","待确认 · 已知部分至少 ")+lowerGrams(s.knownEstimatedWeightG)]);
 }else if(s.pickup&&s.productWeightG===null){
  rows.push([translate("Pickup product weight (no shipping box)","自提商品重量（不含邮寄箱）"),s.knownLineCount?translate("Pending · known portion at least ","待确认 · 已知部分至少 ")+lowerGrams(s.knownProductWeightG):translate("Pending","待确认")]);
 }else if(!s.deliveryKnown){
  rows.push([translate("Total weight","预估总重"),translate("Delivery type not selected","交付方式未确认")]);
 }
 return rows;
}
root.RitaOrderWeight=Object.freeze({DEFAULT_BOX_WEIGHT_G,isKnownWeight,normalizedBoxWeight,calculate,grams,rowsFor});
})(typeof globalThis!=="undefined"?globalThis:this);
