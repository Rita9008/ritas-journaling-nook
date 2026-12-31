/**
 * Rita SKU sync v1.5 (structured shared assortments + pricing drafts + whole-row order). Replace the earlier Rita SKU sync file; keep existing doGet/onOpen.
 * Install once by running installRitaSkuMenu, then refresh the spreadsheet.
 * Does NOT publish the website, alter order records or overwrite manual prices.
 */
function installRitaSkuMenu(){
 const ss=SpreadsheetApp.getActiveSpreadsheet();
 ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='ritaSkuMenuOnOpen').forEach(t=>ScriptApp.deleteTrigger(t));
 ScriptApp.newTrigger('ritaSkuMenuOnOpen').forSpreadsheet(ss).onOpen().create();
 ritaSkuMenuOnOpen();
}
function ritaSkuMenuOnOpen(){
 SpreadsheetApp.getUi().createMenu('更新 SKU').addItem('预检当前商品（不写入）','ritaPreviewSelectedSku').addItem('预检全部商品（不写入）','ritaPreviewAllSku').addSeparator().addItem('同步当前商品','ritaSyncSelectedSku').addItem('同步全部商品','ritaSyncAllSku').addToUi();
}
function ritaPreviewSelectedSku(){ritaSkuRun_(false,true);}
function ritaPreviewAllSku(){ritaSkuRun_(true,true);}
function ritaSyncSelectedSku(){ritaSkuRun_(false);}
function ritaSyncAllSku(){ritaSkuRun_(true);}
function ritaParseOptions_(p){
 const clean=x=>String(x==null?'':x).trim(), norm=x=>clean(x)==='默认款'?'':clean(x);
 const styles=clean(p.variant).split(/[|｜]/).map(clean).filter(Boolean);
 const spec=clean(p.specs);
 const unknown='未能成功识别，需手动核实';
 const full=/^(整卷|整本|整盒|整包|完整包装（待确认）)$/;
 let out=[];
 // Flat assortment: individual styles plus ONE whole assortment, not a full pack per style.
 const shared=styles.includes('整包')&&styles.some(x=>!['分装','整包','整卷','整本','整盒','完整包装（待确认）','默认款'].includes(x));
 if(shared&&!spec.includes('@')&& /见图|未能成功识别/.test(spec)){
  out=styles.filter(x=>x!=='整包').map(style=>({style,pack:'分装',spec:spec+'；'+unknown,flat:true}));
  out.push({style:'',pack:'整包',spec:unknown,flat:true});
 }else if(shared&&spec.includes('@')){
  const expected=styles.filter(x=>x!=='整包');
  const seen=new Set();
  for(const group of spec.split(/[|｜]/)){
   const m=group.trim().match(/^([^：:]+)[：:](.+)$/);
   if(!m)throw Error('整套规格格式不正确：'+group);
   const label=clean(m[1]);
   if(seen.has(label)||(!expected.includes(label)&&label!=='整包'))throw Error('整套款式重复或 H/I 不一致：'+label);
   seen.add(label);
   const v=m[2].trim().match(/^([^@]+)@([^@、]+)$/);
   const wanted=label==='整包'?'整包':'分装';
   if(!v||clean(v[1])!==wanted||!clean(v[2]))throw Error('整套商品每款仅可有分装，整包仅可出现一次：'+label);
   out.push({style:label==='整包'?'':label,pack:wanted,spec:clean(v[2]),flat:true,explicit:true});
  }
  if(!seen.has('整包')||expected.some(x=>!seen.has(x)))throw Error('整套商品缺少款式或完整整包规格');
 }else{
  for(const group of spec.split(/[|｜]/)){
   const m=group.trim().match(/^([^：:]+)[：:](.+)$/);
   if(!m)throw Error('规格格式不正确：'+group);
   let style=norm(m[1]);
   if(style&&!styles.includes(style))throw Error('H/I款式不一致：'+style);
   const local=[];
   for(const item of m[2].split('、')){
    const v=item.trim().match(/^([^@]+)@(.+)$/);
    if(!v)throw Error('缺少单位@规格：'+item);
    const pack=clean(v[1]);if(pack!=='分装'&&!full.test(pack))throw Error('未知售卖单位：'+pack);
    local.push({style,pack,spec:clean(v[2])});
   }
   if(!local.some(x=>x.pack==='分装')||!local.some(x=>full.test(x.pack)))throw Error('每个款式须有分装及完整包装：'+(style||'默认款'));
   out.push(...local);
  }
  for(const style of styles.map(norm))if(!out.some(x=>x.style===style))throw Error('I列缺款式：'+style);
 }
 const key=x=>JSON.stringify([x.style,x.pack,x.spec]);
 if(!out.length||new Set(out.map(key)).size!==out.length)throw Error('空白或重复规格');
 return out;
}
function ritaQuantity_(spec){
 const m=String(spec).trim().match(/^(\d+(?:\.\d+)?)\s*(cm|mm|m|厘米|毫米|米|枚|张|个|片|页)(?![a-z])/i);
 if(!m)return null;
 let n=Number(m[1]),u=m[2].toLowerCase();
 if(u==='m'||u==='米'){n*=100;u='cm';}else if(u==='mm'||u==='毫米'){n/=10;u='cm';}else if(u==='厘米')u='cm';
 return n>0?{n,u}:null;
}
function ritaSkuPlan_(parents,rows){
 const ids=new Set(), byParent=new Map();
 rows.forEach(r=>{if(!r.sku_id)return;if(ids.has(r.sku_id))throw Error('重复SKU：'+r.sku_id);ids.add(r.sku_id);if(!byParent.has(r.parent_id))byParent.set(r.parent_id,[]);byParent.get(r.parent_id).push(r);});
 const plans=[],errors=[];
 for(const p of parents){
  try{
   const opts=ritaParseOptions_(p),allOld=byParent.get(p.id)||[],old=allOld.filter(r=>!r.custom_split_source_id),used=new Set(),updates=[],adds=[],retire=[];
   // Inventory-created custom sample IDs are never remapped or retired by standard sync.
   const custom=allOld.filter(r=>r.custom_split_source_id);if(opts.some(o=>o.pack==="分装"&&custom.some(r=>String(r.style||"").trim().replace(/^默认款$/,"")===String(o.style||"").trim().replace(/^默认款$/,"")&&(String(r.specs).trim()===String(o.spec).trim()||(()=>{const a=ritaQuantity_(r.specs),b=ritaQuantity_(o.spec);return a&&b&&a.n===b.n&&a.u===b.u})()))))throw Error("标准分装与自定义分装重复；请在库存与分装核实后再同步");
   const norm=s=>String(s||'').trim()==='默认款'?'':String(s||'').trim();
   const pairs=o=>JSON.stringify([norm(o.style),o.pack||o.package]);
   const desiredStyles=[...new Set(opts.map(o=>norm(o.style)))];
   // Safe rename only: one named current variant, all prior rows default, unique package identities.
   const renameDefault=desiredStyles.length===1&&desiredStyles[0]!==''&&old.length&&old.every(r=>norm(r.style)==='')&&new Set(old.map(r=>r.package)).size===old.length;
   for(const o of opts){
    let candidates=old.filter(r=>!used.has(r.row)&&(pairs(r)===pairs(o)||(renameDefault&&norm(o.style)===desiredStyles[0]&&r.package===o.pack)));
    if(!candidates.length&&norm(o.style)!==''&&old.some(r=>norm(r.style)===''&&r.package===o.pack))throw Error('旧默认款关联不明确，请手动核实后再同步：'+o.style+'/'+o.pack);
    let exact=candidates.filter(r=>String(r.specs).trim()===o.spec);
    // Preserve IDs; never guess if two same-style/package sizes could be confused.
    let match=exact.length===1?exact[0]:candidates.length===1&&opts.filter(x=>pairs(x)===pairs(o)).length===1?candidates[0]:null;
    if(exact.length>1||(!match&&candidates.length))throw Error('重复或歧义的规格，先人工核实：'+o.style+'/'+o.pack);
    let q=ritaQuantity_(o.spec);
    const full=opts.filter(x=>x.style===o.style&&x.pack!=='分装');
    const fq=o.pack!=='分装'?q:full.length===1?ritaQuantity_(full[0].spec):null;
    const qty=q&&fq&&q.u===fq.u&&q.n<=fq.n?{total:fq.n,sale:q.n,unit:q.u}:{total:'',sale:'',unit:''};
    const record={name:p.name,style:o.style,pack:o.pack,spec:o.spec,...qty};
    if(o.explicit&&o.pack==='分装'&&q&&qty.total===''){record.sale=q.n;record.unit=q.u;record.review='整套商品的独立款式包装总量需手动核实';}
    if(match){
     // For flat assortments MAIN only describes the structure. Keep existing per-style details
     // and manually entered/previously provisional quantities; they remain subject to review.
     if(o.flat&&qty.total===''){
      record.total=match.pack_total??'';
      record.sale=match.sale_quantity??'';
      record.unit=match.unit??'';
      record.review='独立款式参数需手动核实';
      if(!o.explicit)record.spec=String(match.specs||'').trim()||o.spec;
      else if(o.pack==='分装'&&q){
       const existingUnit=String(match.unit??'').trim(),existingTotal=Number(match.pack_total);
       if(existingUnit&&existingUnit!==q.u&&(match.pack_total!==''&&match.pack_total!=null||match.sale_quantity!==''&&match.sale_quantity!=null))throw Error('整套款式的新单位与已有计价单位不一致，暂停该商品：'+o.style);
       if(Number.isFinite(existingTotal)&&existingTotal>0&&q.n>existingTotal)throw Error('整套款式分装量大于已录入包装总量，暂停该商品：'+o.style);
       record.sale=q.n;record.unit=q.u;
      }
     }else if(qty.total===''&&(match.pack_total!==''&&match.pack_total!=null||match.sale_quantity!==''&&match.sale_quantity!=null)){
      throw Error('原数量存在但新规格无法识别，暂停该商品，需人工核实：'+o.style+'/'+o.pack);
     }
     used.add(match.row);
     updates.push({row:match.row,record,changed:['product_name','style','specs','pack_total','sale_quantity','unit'].some((k,i)=>String(match[k]??'')!==String([record.name,record.style,record.spec,record.total,record.sale,record.unit][i]??''))});
    }else{
     // New immutable random suffix, not based on style display order.
     let id;do{id=p.id+'-N'+Utilities.getUuid().replace(/-/g,'').slice(0,12).toUpperCase();}while(ids.has(id));ids.add(id);
     adds.push({id,record});
    }
   }
   for(const r of old)if(!used.has(r.row)&&r.status!=='Hidden')retire.push(r.row);
   plans.push({p,updates,adds,retire});
  }catch(e){errors.push(p.id+'：'+e.message);}
 }
 return {plans,errors};
}

// Keep this pure ordering logic consistent with sku-order.js. It has no write side effects.
function ritaOrderedSkuRows_(parents,rows){
// Pure ordering plan, shared in spirit with the Apps Script implementation.
// Moves whole rows only; never copies/replaces SKU attributes or prices.
const clean=v=>String(v??"").trim();
const norm=v=>clean(v)==="默认款"?"":clean(v);
const packs=new Set(["分装","整卷","整本","整盒","整包","完整包装（待确认）"]);
const wholeLabels=new Set(["整包","整套","全套"]);
const pair=(s,p)=>JSON.stringify([norm(s),clean(p)]);
function skuOrderKeys(parent){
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
function desiredSkuOrder(parents,skus){
 const parentOrder=new Map(),keys=new Map();
 for(const p of parents){if(parentOrder.has(p.id))throw Error("重复主商品编号");parentOrder.set(p.id,parentOrder.size);keys.set(p.id,skuOrderKeys(p))}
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
   const exact=group.filter(x=>k.expected.has(identity)&&clean(x.spec)===k.expected.get(identity));
   // Only unique exact matches rank in the current list; ambiguity stays historical.
   current=exact.length===1&&exact[0].id===s.id;
  }
  return [parent,current?0:1,current?styleRank:Infinity,current?(p==="分装"?0:2):Infinity,index];
 }
 return skus.map((s,i)=>({id:s.id,rank:rank(s,i)})).sort((a,b)=>{for(let i=0;i<a.rank.length;i++){if(a.rank[i]<b.rank[i])return -1;if(a.rank[i]>b.rank[i])return 1}return 0}).map(x=>x.id);
}
function planRowMoves(rows,desired,sheetId){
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

 const p=parents.filter(r=>r.id).map(r=>({id:String(r.id),style:r.variant,spec:r.specs}));
 const s=rows.filter(r=>r.sku_id).map(r=>({id:String(r.sku_id),parent:String(r.parent_id),style:r.style,pack:r.package,spec:r.specs,row:r.row,customSplitSourceId:r.custom_split_source_id||""}));
 const wanted=desiredSkuOrder(p,s);
 return {wanted,moves:planRowMoves(s,wanted,0)};
}
function ritaApplySkuOrder_(main,sku,read){
 const first=read(main),before=read(sku),plan=ritaOrderedSkuRows_(first.rows,before.rows);
 const signature=(m,s)=>JSON.stringify([m.rows.map(r=>[r.row,r.id,r.variant,r.specs]),s.rows.map(r=>[r.row,r.sku_id,r.parent_id,r.style,r.package,r.specs,r.custom_split_source_id])]);
 if(signature(first,before)!==signature(read(main),read(sku)))throw Error('排序前发现并发款式或 SKU 行变化，已暂停');
 for(const step of plan.moves){const m=step.moveDimension;sku.moveRows(sku.getRange(m.source.startIndex+1,1,1,sku.getMaxColumns()),m.destinationIndex+1);}
 SpreadsheetApp.flush();
 const actual=read(sku).rows.filter(r=>r.sku_id).map(r=>String(r.sku_id));
 if(JSON.stringify(actual)!==JSON.stringify(plan.wanted))throw Error('已移动但顺序回读核对失败，请核实 SKU');
 return plan.moves.length;
}


function ritaApplyPendingPricing_(main,sku,read,parents,newIds){
 const m=read(main),s=read(sku),keys={priceOverride:'price_override',purchaseRmb:'purchase_rmb',packTotal:'pack_total',saleQuantity:'sale_quantity',unit:'unit'};
 const column=h=>s.headers.indexOf(h)+1,aa=m.headers.indexOf('pending_price_json')+1;
 if(!aa)return {applied:0,left:0,warnings:['MAIN 未配置待同步定价列']};
 const norm=v=>String(v==null?'':v).trim()==='默认款'?'':String(v==null?'':v).trim(),text=v=>String(v==null?'':v).trim();
 const cell=v=>v==null?'':v,valid=(k,v)=>v===''||(k==='unit'?['cm','mm','m','枚','张','片','个','页','本','套','盒','包','pcs'].includes(v):typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=1000000&&(!['priceOverride','purchaseRmb'].includes(k)||Math.abs(v*100-Math.round(v*100))<1e-6));
 const warnings=[];let applied=0,left=0;
 for(const p of parents){
  const source=m.rows.find(r=>r.id===p.p.id);if(!source||!source.pending_price_json)continue;
  let entries;try{entries=JSON.parse(source.pending_price_json);if(!Array.isArray(entries)||entries.length>200)throw Error();}catch{warnings.push(p.p.id+' 待同步定价格式异常，保留原记录');continue;}
  const remaining=[];
  // If AA changed from the confirmed plan during sync, leave it alone.
  if(cell(source.pending_price_json)!==cell(p.p.pending_price_json)){warnings.push(p.p.id+' 待同步定价在同步期间变化，保留原值');left+=entries.length;continue;}
  for(const e of entries){
   const matches=s.rows.filter(r=>!r.custom_split_source_id&&r.parent_id===p.p.id&&norm(r.style)===norm(e?.style)&&text(r.package)===text(e?.pack)&&text(r.specs)===text(e?.spec));
   const fields=e?.changes,ks=fields&&typeof fields==='object'&&!Array.isArray(fields)?Object.keys(fields):[];
   if(matches.length!==1||!ks.length||ks.some(k=>!keys[k]||!valid(k,fields[k])||column(keys[k])<1)){remaining.push(e);continue;}
   const row=matches[0],fresh={};for(const k of Object.keys(keys))fresh[k]=cell(sku.getRange(row.row,column(keys[k])).getValue());
   // For a genuinely new row, O/P/Q were just derived by this same sync; confirmed pending numbers may replace them.
   // Never overwrite a different nonempty manual cost or override, even on a new row.
   const conflict=ks.some(k=>fresh[k]!==''&&fresh[k]!==fields[k]&&!(newIds.has(row.sku_id)&&['packTotal','saleQuantity','unit'].includes(k))&&!(e.previousId===row.sku_id&&Object.prototype.hasOwnProperty.call(e.expected||{},k)&&fresh[k]===e.expected[k]));
   const next={...fresh,...fields};
   if(conflict||next.packTotal!==''&&next.saleQuantity!==''&&(next.saleQuantity>next.packTotal||row.package!=='分装'&&next.saleQuantity!==next.packTotal)||row.status==='Active'&&!next.priceOverride&&(!next.purchaseRmb||!next.packTotal||!next.saleQuantity||!next.unit)){
    remaining.push(e);warnings.push(p.p.id+' '+row.sku_id+' 待同步定价冲突/数量不足，保留现有手动值');continue;
   }
   try{
    for(const k of ks)sku.getRange(row.row,column(keys[k])).setValue(fields[k]);
    SpreadsheetApp.flush();
    if(ks.some(k=>cell(sku.getRange(row.row,column(keys[k])).getValue())!==fields[k]))throw Error('回读未匹配');
    applied++;
   }catch(err){remaining.push(e);warnings.push(p.p.id+' '+row.sku_id+' 定价未确认，保留待同步记录');}
  }
  left+=remaining.length;
  // Remove only entries whose writes were read back, and only if AA has not been changed since reading.
  if(remaining.length!==entries.length&&cell(main.getRange(source.row,aa).getValue())===cell(source.pending_price_json))main.getRange(source.row,aa).setValue(JSON.stringify(remaining));
 }
 return {applied,left,warnings};
}

function ritaSkuRun_(all,preview=false){
 const ss=SpreadsheetApp.getActiveSpreadsheet(), ui=SpreadsheetApp.getUi();
 const main=ss.getSheetByName('MAIN'), sku=ss.getSheetByName('SKU');
 if(!main||!sku)throw Error('缺少 MAIN 或 SKU');
 if(!all&&(ss.getActiveSheet().getName()!=='MAIN'||ss.getActiveRange().getRow()<2)){ui.alert('请先在 MAIN 选中商品所在行。');return;}
 const row=all?0:ss.getActiveRange().getRow();
 function read(sh){
  const grid=sh.getDataRange().getValues(), headers=grid[0].map(String);
  return {headers,rows:grid.slice(1).map((v,i)=>Object.assign({row:i+2},Object.fromEntries(headers.map((h,j)=>[h,v[j]]))))};
 }
 function plan(){
  const m=read(main),s=read(sku);
  for(const h of ['id','name','variant','specs','sku_sync_check'])if(!m.headers.includes(h))throw Error('MAIN缺列 '+h);
  for(const h of ['product_name','style','package','specs','price_cad','price_override','stock','weight_g','status','notes','sku_id','parent_id','pricing_check','purchase_rmb','pack_total','sale_quantity','unit','auto_price_cad','unit_cost_cad','source','custom_split_source_id'])if(!s.headers.includes(h))throw Error('SKU缺列 '+h);
  const parents=m.rows.filter(p=>/^Molinta_\d{3}$/i.test(String(p.id))&&(all||p.row===row));
  if(!parents.length)throw Error('未选中支持的商品编号');
  if(new Set(parents.map(p=>p.id)).size!==parents.length)throw Error('MAIN主商品编号重复');
  return {m,s,...ritaSkuPlan_(parents,s.rows)};
 }
 let initial;try{initial=plan();}catch(e){ui.alert(e.message);return;}
 const summary=x=>x.plans.reduce((a,p)=>[a[0]+p.adds.length,a[1]+p.updates.filter(u=>u.changed).length,a[2]+p.retire.length],[0,0,0]);
 const counts=summary(initial);
 const msg='已确认的待同步定价仅在唯一匹配 SKU 且不覆盖不同手动值时应用；冲突保留待审核。\n同步完成后会按 MAIN 系列、款式及分装→整件移动整行，不会覆盖SKU编号、库存、价格、公式或格式。\n新增 '+counts[0]+'；规格/名称变更 '+counts[1]+'；停用旧选项 '+counts[2]+'。\n保留已有售价、库存、重量、采购价和编号。新整包/整卷等库存0且Hidden，新分装Draft。\n'+(initial.errors.length?'以下商品跳过：\n'+initial.errors.join('\n'):'无格式错误。');
 if(preview){ui.alert('SKU 预检（未写入）',msg,ui.ButtonSet.OK);return;}
 if(ui.alert('确认更新 SKU',msg,ui.ButtonSet.OK_CANCEL)!==ui.Button.OK)return;
 const lock=LockService.getDocumentLock();if(!lock.tryLock(10000)){ui.alert('同步繁忙，请稍后重试');return;}
 let result='';
 try{
  const now=plan();
  // Detect source or SKU edits made during the confirmation dialog.
  const signature=x=>JSON.stringify([x.m.rows,x.s.rows]);
  if(signature(now)!==signature(initial)){result='表格在确认期间已变化，请重新运行。';return;}
  const col=(h)=>now.s.headers.indexOf(h)+1, mc=now.m.headers.indexOf('sku_sync_check')+1;
  const set=(r,h,v)=>sku.getRange(r,col(h)).setValue(v);
  let end=sku.getLastRow();const newIds=new Set();
  const record=(r,v,isNew)=>{
   set(r,'product_name',v.name);set(r,'style',v.style);set(r,'package',v.pack);set(r,'specs',v.spec);
   set(r,'pack_total',v.total);set(r,'sale_quantity',v.sale);set(r,'unit',v.unit);
   if(isNew){set(r,'notes','新SKU；库存、价格待核实');}
   else if(v.total===''||v.sale===''||v.review){
    const previous=String(sku.getRange(r,col('notes')).getValue()||'').trim();
    const marker=v.review||'参数缺失，需手动核实；原库存/售价保留';
    if(!previous.includes(marker))set(r,'notes',previous?previous+'；'+marker:marker);
   }
  };
  for(const p of now.plans){
   for(const u of p.updates)record(u.row,u.record,false);
   for(const a of p.adds){
    const r=++end;if(r>sku.getMaxRows())sku.insertRowsAfter(sku.getMaxRows(),100);
    sku.getRange(2,1,1,now.s.headers.length).copyTo(sku.getRange(r,1,1,now.s.headers.length),SpreadsheetApp.CopyPasteType.PASTE_FORMAT,false);
    sku.getRange(2,1,1,now.s.headers.length).copyTo(sku.getRange(r,1,1,now.s.headers.length),SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION,false);
    sku.getRange(r,1,1,now.s.headers.length).clearContent();
    for(const h of ['price_cad','pricing_check','auto_price_cad','unit_cost_cad'])sku.getRange(2,col(h)).copyTo(sku.getRange(r,col(h)),SpreadsheetApp.CopyPasteType.PASTE_FORMULA,false);
    record(r,a.record,true);set(r,'sku_id',a.id);newIds.add(a.id);set(r,'parent_id',p.p.id);
    set(r,'status',a.record.pack==='分装'?'Draft':'Hidden');if(a.record.pack!=='分装')set(r,'stock',0);
    set(r,'source','MAIN 手动菜单同步');
   }
   for(const r of p.retire)set(r,'status','Hidden');
   main.getRange(p.p.row,mc).setValue('已同步 '+Utilities.formatDate(new Date(),ss.getSpreadsheetTimeZone(),'yyyy-MM-dd HH:mm')+'；'+(p.updates.length+p.adds.length)+' 个当前选项');
  }
  for(const err of now.errors){const id=err.split('：')[0],p=now.m.rows.find(x=>x.id===id);if(p)main.getRange(p.row,mc).setValue('未同步：'+err);}
  SpreadsheetApp.flush();
  const priceResult=ritaApplyPendingPricing_(main,sku,read,now.plans,newIds);const priceMsg='\n待同步定价已应用 '+priceResult.applied+' 条，保留 '+priceResult.left+' 条。'+(priceResult.warnings.length?'\n'+priceResult.warnings.join('\n'):'');
  try{const moved=ritaApplySkuOrder_(main,sku,read);result='同步完成，SKU 已排序并回读核对（移动 '+moved+' 行）。'+msg+priceMsg;}
  catch(e){result='同步完成，但自动排序未确认：'+e.message+'。请刷新 SKU 核实，不要重复同步。\n'+msg+priceMsg;}
 }catch(e){result='同步未完整完成：'+e.message+'。请检查SKU后再执行。';}
 finally{lock.releaseLock();if(result)ui.alert(result);}
}
