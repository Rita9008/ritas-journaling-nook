import {EDITION_PACKAGES} from "./catalog-options.js";
import {sameSpecIdentity} from "./catalog-pricing.js";
// Pure ordering plan, shared in spirit with the Apps Script implementation.
// Moves whole rows only; never copies/replaces SKU attributes or prices.
const clean=v=>String(v??"").trim();
const norm=v=>clean(v)==="默认款"?"":clean(v);
const packs=new Set(["分装","整卷","整本","整盒","整包","完整包装（待确认）",...EDITION_PACKAGES]);
const wholeLabels=new Set(["整包","整套","全套"]);
const pair=(s,p)=>JSON.stringify([norm(s),clean(p)]);
export function skuOrderKeys(parent){
 const raw=clean(parent.style).split(/[|｜]/).map(clean).filter(Boolean);
 const shared=raw.some(x=>wholeLabels.has(x))&&raw.some(x=>!packs.has(x)&&!wholeLabels.has(x)&&x!=="默认款");
 const styles=shared?raw.filter(x=>!wholeLabels.has(x)):!raw.length||raw.every(x=>packs.has(x))?[""]:raw.map(norm);
 if(new Set(styles).size!==styles.length)throw Error("重复款式 "+parent.id);
 const order=new Map(),expected=new Map();
 styles.forEach((s,i)=>order.set(s,i));
 for(const group of clean(parent.spec).split(/[|｜]/)){
  const m=group.trim().match(/^([^：:]+)[：:](.+)$/);if(!m)continue;
  let style=norm(m[1]);if(shared&&wholeLabels.has(style))style="";
  for(const token of m[2].split("、")){const v=token.trim().match(/^([^@]+)@(.+)$/);if(!v||!packs.has(clean(v[1])))continue;const k=pair(style,v[1]);if(expected.has(k))throw Error("重复售卖单位 "+parent.id);expected.set(k,clean(v[2]));}
 }
 const canonical=expected.size>0;
 // When old MAIN is not canonical, preserve recognized style/package identity, not guessed specs.
 return {order,expected,canonical,shared};
}
export function desiredSkuOrder(parents,skus){
 const parentOrder=new Map(),keys=new Map();
 const byId=parents.slice().sort((a,b)=>String(a.id).localeCompare(String(b.id),"en",{numeric:true,sensitivity:"base"}));
 for(const p of byId){if(parentOrder.has(p.id))throw Error("重复主商品编号");parentOrder.set(p.id,parentOrder.size);keys.set(p.id,skuOrderKeys(p))}
 const ids=new Set(),pairGroups=new Map(),singleRename=new Map();
 for(const p of parents){const k=keys.get(p.id),old=skus.filter(s=>s.parent===p.id&&!s.customSplitSourceId);if(!k.shared&&k.order.size===1&&!k.order.has("")&&old.length&&old.every(s=>norm(s.style)==="")&&new Set(old.map(s=>s.pack)).size===old.length)singleRename.set(p.id,[...k.order.keys()][0]);}
 skus.forEach(s=>{if(!s.id||ids.has(s.id))throw Error("空白或重复 SKU 编号");ids.add(s.id);if(s.customSplitSourceId)return;const key=JSON.stringify([s.parent,pair(s.style,s.pack)]);const g=pairGroups.get(key)||[];g.push(s);pairGroups.set(key,g)});
 function rank(s,index){
  const parent=parentOrder.get(s.parent)??parentOrder.size,k=keys.get(s.parent);if(!k)return [parent,1,Infinity,Infinity,index];
  const actualStyle=norm(s.style),style=actualStyle||singleRename.get(s.parent)||"",p=clean(s.pack),identity=pair(style,p);
  let styleRank=k.shared&&style===""&&p==="整包"?k.order.size:k.order.get(style);
  if(s.customSplitSourceId){const source=skus.find(x=>x.id===s.customSplitSourceId),sourceKey=source&&pair(source.style,source.pack);const valid=!!(source&&!source.customSplitSourceId&&source.parent===s.parent&&norm(source.style)===actualStyle&&p==="分装"&&styleRank!==undefined&&!k.shared&&packs.has(source.pack)&&source.pack!=="分装"&&(!k.canonical||k.expected.get(sourceKey)===clean(source.spec)));return [parent,valid?0:1,valid?styleRank:Infinity,valid?1:Infinity,index];}
  let current=styleRank!==undefined&&packs.has(p)&&(!k.shared||p==="分装"&&style!==""||p==="整包"&&style==="")&&(!k.canonical||k.expected.has(identity));
  const group=pairGroups.get(JSON.stringify([s.parent,pair(actualStyle,p)]));
  if(current&&group.length>1){
   const exact=group.filter(x=>k.expected.has(identity)&&sameSpecIdentity(x.spec,k.expected.get(identity)));
   // Only unique exact matches rank in the current list; ambiguity stays historical.
   current=exact.length===1&&exact[0].id===s.id;
  }
  return [parent,current?0:1,current?styleRank:Infinity,current?(p==="分装"?0:2):Infinity,index];
 }
 return skus.map((s,i)=>({id:s.id,rank:rank(s,i)})).sort((a,b)=>{for(let i=0;i<a.rank.length;i++){if(a.rank[i]<b.rank[i])return -1;if(a.rank[i]>b.rank[i])return 1}return 0}).map(x=>x.id);
}
export function planRowMoves(rows,desired,sheetId){
 // A contiguous block is required: never position unidentified/blank auxiliary cells.
 const ordered=rows.slice().sort((a,b)=>a.row-b.row);
 if(ordered.some((r,i)=>r.row!==i+2))throw Error("SKU 行内有无编号记录或空白行；自动排序已暂停");
 if(desired.length!==ordered.length||new Set(desired).size!==desired.length||desired.some(id=>!ordered.some(r=>r.id===id)))throw Error("排序编号不匹配");
 const ids=ordered.map(r=>r.id),moves=[];
 for(let i=0;i<desired.length;i++){if(ids[i]===desired[i])continue;const j=ids.indexOf(desired[i],i+1);if(j<0)throw Error("排序编号不匹配");
  // Header is row index 0; source and destination are zero-based Sheets indices.
  moves.push({moveDimension:{source:{sheetId,dimension:"ROWS",startIndex:j+1,endIndex:j+2},destinationIndex:i+1}});
  ids.splice(i,0,...ids.splice(j,1));
 }
 return moves;
}
