// Structured product options shared by the private admin and Worker validation.
export const DEFAULT_STYLE="默认款";
export const UNKNOWN_SPEC="未能成功识别，需手动核实";
export const FULL_PACKAGES=Object.freeze(["整卷","整本","整盒","整包","完整包装（待确认）"]);
export const EDITION_PACKAGES=Object.freeze(["整包（新款）","整包（老款）","整包（新小包）","整包（老款规格待核）","整包（大包）","整包（小包）","整包（A款）","整包（B款）","整包（26枚）","整包（20枚）","整包（新B）","整包（老A）"]);
export const isEditionPack=v=>EDITION_PACKAGES.includes(v);
const FULL=new Set([...FULL_PACKAGES,...EDITION_PACKAGES]);
const validFulls=list=>list.length<=1||list.length<=12&&new Set(list.map(v=>v.pack)).size===list.length&&list.every(v=>v.pack==="整包"||isEditionPack(v.pack));
const WHOLE=new Set(["整包","整套","全套"]);
const clean=v=>String(v??"").trim();
const styleLabel=v=>clean(v)||DEFAULT_STYLE;
const normalStyle=v=>styleLabel(v)===DEFAULT_STYLE?"":styleLabel(v);
const specText=v=>clean(v)||UNKNOWN_SPEC;
const splitStyles=v=>clean(v).split(/[|｜]/).map(clean).filter(Boolean);
export const knownResearchValue=v=>!["","待核实","待确认","未能成功识别，需手动核实","未能成功识别","规格待核实","规格待确认"].includes(clean(v));
export function protectedDefaultResearch({existing=[],confirmed=[],detailKeys=[],detailError=false,hasPending=false}={}){
 if(detailError||hasPending||confirmed.some(r=>detailKeys.some(k=>knownResearchValue(r[k]))))return true;
 const supplied=v=>v!==""&&v!==null&&v!==undefined;
 // A legacy, unallocated stock count is NOT a named variant or manually confirmed specification.
 // Keep the original SKU/history and quantity; never distribute it to the named research drafts.
 return existing.some(s=>s.customSplitSourceId||(s.status==="Active"&&knownResearchValue(s.spec))||supplied(s.priceOverride)||supplied(s.purchaseRmb)||supplied(s.weight));
}
export const disabledSaleSpec=v=>["不售卖","不分装","不销售","不单卖","not sold","n/a"].includes(clean(v).toLowerCase());
const blankRow=()=>({style:DEFAULT_STYLE,sampleEnabled:true,fullEnabled:true,sampleSpec:"",fullPackage:"完整包装（待确认）",fullSpec:""});
function fail(message){throw Error(message);}
function isPackAlias(v){return v==="分装"||FULL.has(v);}
function parseGroups(value){
 const groups=[];
 for(const raw of clean(value).split(/[|｜]/)){
  const m=raw.trim().match(/^([^：:]+)[：:](.+)$/);
  if(!m)fail("原规格格式无法识别");
  const label=styleLabel(m[1]),items=[];
  for(const part of m[2].split("、")){
   const v=part.trim().match(/^([^@]+)@([^@]+)$/);
   if(!v)fail("原规格内容不完整");
   const pack=clean(v[1]),spec=clean(v[2]);
   if(!spec||(pack!=="分装"&&!FULL.has(pack)))fail("原规格含未知售卖单位");
   items.push({pack,spec});
  }
  groups.push({style:label,items});
 }
 if(new Set(groups.map(g=>g.style)).size!==groups.length)fail("原规格款式重复");
 return groups;
}
function skuDraftRows(skus,styles,flat=false){
 const rows=[];
 const names=styles.length?styles:[DEFAULT_STYLE];
 const items=Array.isArray(skus)?skus:[];
 for(const label of names){
  const current=items.filter(x=>normalStyle(x.style)===normalStyle(label));
  const sample=current.filter(x=>x.pack==="分装");
  const full=current.filter(x=>FULL.has(x.pack));
  rows.push({style:styleLabel(label),sampleSpec:sample.length===1?clean(sample[0].spec):"",
   fullPackage:full.length?full[0].pack:"完整包装（待确认）",fullSpec:full.length?clean(full[0].spec):"",...(full.length>1&&validFulls(full)?{extraFulls:full.slice(1).map(s=>({pack:s.pack,spec:clean(s.spec)}))}:{})});
 }
 return rows;
}
export function parseMainOptions(style,spec,skus=[]){
 skus=skus.filter(s=>!s.customSplitSourceId);
 const h=splitStyles(style),i=clean(spec),flat=h.some(x=>WHOLE.has(x))&&h.some(x=>!WHOLE.has(x)&&!isPackAlias(x)&&x!==DEFAULT_STYLE);
 if(flat&&!i.includes("@")){
  const rows=skuDraftRows(skus,h.filter(x=>!WHOLE.has(x)),true);
  const full=skus.filter(x=>!normalStyle(x.style)&&x.pack==="整包");
  return {mode:"shared",rows,sharedSpec:full.length===1?clean(full[0].spec):"",
   warning:"历史整套商品：原 MAIN 未记录每款独立规格。当前表单从现有 SKU 辅助读取；保存前请逐项核实。",legacy:true,blocked:false};
 }
 if(!i&&!h.length)return {mode:"standard",rows:[blankRow()],sharedSpec:"",warning:"尚未设置售卖规格，请填写或留空待核实。",legacy:false,blocked:false};
 try{
  const groups=parseGroups(i),rows=[];
  let sharedSpec="",sharedCount=0;
  for(const g of groups){
   const samples=g.items.filter(x=>x.pack==="分装"),fulls=g.items.filter(x=>FULL.has(x.pack));
   if(flat&&WHOLE.has(g.style)){
    if(samples.length||fulls.length!==1||fulls[0].pack!=="整包")fail("整套包装格式不正确");
    sharedSpec=fulls[0].spec;sharedCount++;continue;
   }
   if(samples.length>1||!validFulls(fulls)||(flat?(samples.length!==1||fulls.length!==0):samples.length+fulls.length<1))fail("每款至少启用一个售卖规格；整套商品各款仅分装并共用整包");
   rows.push({style:g.style,sampleEnabled:samples.length===1,fullEnabled:flat?false:fulls.length>0,sampleSpec:samples[0]?.spec||"",fullPackage:flat?"整包":fulls[0]?.pack||"完整包装（待确认）",fullSpec:flat?"":fulls[0]?.spec||"",...(fulls.length>1?{extraFulls:fulls.slice(1).map(x=>({...x}))}:{})});
  }
  if(flat&&sharedCount!==1)fail("整套商品缺少唯一整包规格");
  const actual=rows.map(x=>x.style).concat(flat?["整包"]:[]);
  const normalized=h.map(x=>flat&&WHOLE.has(x)?"整包":x);
  const alias=h.length>0&&h.every(isPackAlias)&&rows.length===1&&rows[0].style===DEFAULT_STYLE&&!flat;
  if(!alias&&normalized.length&&JSON.stringify([...normalized].sort())!==JSON.stringify([...actual].sort()))fail("原款式与售卖规格不一致");
  if(!rows.length)fail("没有可编辑款式");
  return {mode:flat?"shared":"standard",rows,sharedSpec,warning:alias?"旧表使用了售卖单位作为款式；本次修改将规范为默认款，旧 SKU 编号不变。":"",legacy:alias,blocked:false};
 }catch(e){
  return {mode:flat?"shared":"standard",rows:skuDraftRows(skus,h.filter(x=>!isPackAlias(x)&&!WHOLE.has(x))),sharedSpec:"",
   warning:e.message+"。表单仅根据可辨认的现有记录辅助填写，不会自动覆盖原 MAIN。需人工确认重建。",legacy:true,blocked:true};
 }
}
function checkedStyle(value){
 const v=styleLabel(value);
 if(v.length>120||/[|｜、@：:\r\n]/.test(v)||WHOLE.has(v))fail("款式名称含不支持的符号，或与整套包装重名；请用普通文字、空格、括号或连字符");
 return v;
}
function checkedSpec(value){
 const v=specText(value);
 if(v.length>300||/[|｜、@\r\n]/.test(v))fail("规格请填写简短的数量／尺寸文字，例如 100cm、8枚。不要输入分隔符或换行");
 return v;
}
export function serializeOptions(draft){
 const mode=draft?.mode;
 if(!["standard","shared"].includes(mode)||!Array.isArray(draft.rows)||!draft.rows.length||draft.rows.length>100)fail("请设置至少一款，最多100款");
 const rows=draft.rows.map(r=>{const sampleEnabled=mode==="shared"||r.sampleEnabled!==false,fullEnabled=mode==="standard"&&r.fullEnabled!==false;if(!sampleEnabled&&!fullEnabled)fail("每款至少启用一个售卖规格");return {style:checkedStyle(r.style),sampleEnabled,fullEnabled,sampleSpec:sampleEnabled?checkedSpec(r.sampleSpec):"",fullPackage:clean(r.fullPackage),fullSpec:fullEnabled?checkedSpec(r.fullSpec):"",...(fullEnabled&&Array.isArray(r.extraFulls)&&r.extraFulls.length?{extraFulls:r.extraFulls.map(x=>({pack:clean(x.pack),spec:checkedSpec(x.spec)}))}:{})}});
 const names=rows.map(r=>r.style);
 if(new Set(names.map(x=>x.toLowerCase())).size!==names.length)fail("款式名称重复；颜色与材质请合并为唯一名称");
 if(names.includes(DEFAULT_STYLE)&&(names.length!==1||mode==="shared"))fail("只有单一款式时才能使用默认款；多款请为每款命名");
 const parts=rows.map(r=>{
  if(r.fullEnabled&&(!FULL.has(r.fullPackage)||r.extraFulls?.some(v=>!FULL.has(v.pack))||!validFulls([{pack:r.fullPackage},...(r.extraFulls||[])])))fail("同款多个整包版本须使用不同版本标签");
  return r.style+"："+[...(r.sampleEnabled?["分装@"+r.sampleSpec]:[]),...(r.fullEnabled?[r.fullPackage+"@"+r.fullSpec,...(r.extraFulls||[]).map(x=>x.pack+"@"+x.spec)]:[])].join("、");
 });
 const sharedSpec=mode==="shared"?checkedSpec(draft.sharedSpec):"";
 if(mode==="shared"){names.push("整包");parts.push("整包：整包@"+sharedSpec);}
 const style=names.join(" | "),spec=parts.join(" | ");
 if(style.length>2000||spec.length>5000)fail("款式／规格总长度超出表格限制，请缩短文字");
 return {style,spec,mode,rows,sharedSpec};
}
export function validateCanonicalOptions(style,spec){
 const parsed=parseMainOptions(style,spec);
 if(parsed.blocked||parsed.legacy)fail("后台保存必须采用可识别的结构化规格");
 const canonical=serializeOptions(parsed);
 if(canonical.style!==style||canonical.spec!==spec)fail("规格与款式结构不一致，请用后台表单重新保存");
 return canonical;
}
export function plannedOptions(data){
 const d=serializeOptions(data);
 const pairs=d.rows.flatMap(r=>[...(r.sampleEnabled?[{style:normalStyle(r.style),pack:"分装",spec:r.sampleSpec}]:[]),
 ...(r.fullEnabled?[{style:normalStyle(r.style),pack:r.fullPackage,spec:r.fullSpec},...(r.extraFulls||[]).map(x=>({style:normalStyle(r.style),pack:x.pack,spec:x.spec}))]:[])]);
 if(d.mode==="shared")pairs.push({style:"",pack:"整包",spec:d.sharedSpec});
 return pairs;
}
// Read existing unique independent SKUs as authoritative for their editable
// specification and a single renamed default style. MAIN still defines the
// allowed style/package structure; ambiguous or retired rows never get revived.
export function reconcileMainOptions(parent,skus){
 const rows=skus.filter(s=>s.parent===parent.id&&!s.customSplitSourceId),parsed=parseMainOptions(parent.style,parent.spec,rows);
 if(parsed.blocked)return parsed;
 const draft={...parsed,rows:parsed.rows.map(r=>({...r}))};
 const named=[...new Set(rows.map(s=>normalStyle(s.style)).filter(Boolean))];
 const renamed=draft.mode==="standard"&&draft.rows.length===1&&normalStyle(draft.rows[0].style)===""&&named.length===1&&rows.length>0&&rows.every(s=>normalStyle(s.style)===named[0])&&new Set(rows.map(s=>s.pack)).size===rows.length;
 if(renamed)draft.rows[0].style=named[0];
 const byPair=(style,pack)=>rows.filter(s=>normalStyle(s.style)===normalStyle(style)&&s.pack===pack);
 function useSpec(style,pack,old){const candidates=byPair(style,pack);return candidates.length===1&&clean(candidates[0].spec)?clean(candidates[0].spec):old;}
 for(const r of draft.rows){
  if(r.sampleEnabled!==false)r.sampleSpec=useSpec(r.style,"分装",r.sampleSpec);
  if(draft.mode==="standard"&&r.fullEnabled!==false){r.fullSpec=useSpec(r.style,r.fullPackage,r.fullSpec);if(r.extraFulls)r.extraFulls=r.extraFulls.map(x=>({...x,spec:useSpec(r.style,x.pack,x.spec)}));}
 }
 if(draft.mode==="shared")draft.sharedSpec=useSpec("","整包",draft.sharedSpec);
 return draft;
}
// Research rows may describe several materials under a generic or repeated style name.
// Produce stable, distinct secondary choices before building the editor draft.
export function researchCandidates(reviews){
 if(!Array.isArray(reviews))return [];
 const placeholder=v=>["","待核实","待确认","未能成功识别，需手动核实","未能成功识别","规格待核实","规格待确认"].includes(clean(v));
 const candidates=reviews.map(r=>({...r,style:placeholder(r.style)?DEFAULT_STYLE:styleLabel(r.style),material:placeholder(r.material)?"":clean(r.material)}));
 const counts=new Map();for(const r of candidates)counts.set(r.style,(counts.get(r.style)||0)+1);
 const multiple=candidates.length>1;
 for(const r of candidates){
  if(multiple&&r.style===DEFAULT_STYLE&&r.material)r.style=r.material;
  else if((counts.get(r.style)||0)>1&&r.material&&r.style!==DEFAULT_STYLE)r.style=r.style+" · "+r.material;
 }
 const seen=new Set();
 for(const r of candidates){const k=r.style.toLowerCase();if(seen.has(k))fail("研究建议中的款式/材质仍重复："+r.style+"，请先核实");seen.add(k);}
 return candidates;
}
export function importReviewRows(current,reviews,{append=false,expandDefault=false}={}){
 if(!Array.isArray(reviews)||!reviews.length)fail("该商品暂时没有研究建议");
 reviews=researchCandidates(reviews);
 const mode=current.mode,rows=current.rows.map(r=>({...r}));let sharedSpec=current.sharedSpec||"";
 const isBlank=v=>["","待核实","待确认","未能成功识别，需手动核实","未能成功识别","规格待核实","规格待确认"].includes(clean(v));
 const named=rows.map(r=>styleLabel(r.style));
 const fromResearch=item=>({style:styleLabel(item.style),sampleEnabled:mode==="shared"||!disabledSaleSpec(item.sampleSpec),fullEnabled:mode==="standard"&&!disabledSaleSpec(item.fullSpec),sampleSpec:isBlank(item.sampleSpec)||disabledSaleSpec(item.sampleSpec)?"":clean(item.sampleSpec),fullPackage:FULL.has(clean(item.fullPackage))?clean(item.fullPackage):"完整包装（待确认）",fullSpec:isBlank(item.fullSpec)||disabledSaleSpec(item.fullSpec)?"":clean(item.fullSpec)});
 // An unassigned generic default is not a real named material. When the editor
 // explicitly allows it, replace only that draft placeholder with each supplied
 // named candidate; never copy its old price, inventory or guessed specs.
 if(append&&expandDefault&&mode==="standard"&&rows.length===1&&named[0]===DEFAULT_STYLE){
  const namedResearch=reviews.filter(r=>styleLabel(r.style)!==DEFAULT_STYLE);
  if(namedResearch.length)return {mode,rows:namedResearch.map(fromResearch),sharedSpec,expandedDefault:true};
 }
 for(const item of reviews){
  const style=styleLabel(item.style);
  if(mode==="shared"&&WHOLE.has(style)){if(isBlank(sharedSpec)&&clean(item.fullSpec))sharedSpec=clean(item.fullSpec);continue;}
  let index=rows.findIndex(r=>styleLabel(r.style)===style);
  if(index<0&&named.length===1&&reviews.length===1&&style===DEFAULT_STYLE)index=0;
  if(index<0){
   if(!append)continue;
   if(rows.some(r=>styleLabel(r.style)===DEFAULT_STYLE))fail("原默认款已有确认资料或手动输入，不能猜它对应哪种材质；请先为原款命名，再添加研究款");
   if(style===DEFAULT_STYLE)continue;
   if(mode==="shared"&&clean(item.fullSpec))fail("整套商品不能追加每款独立整件规格，请审核");
   rows.push(fromResearch(item));continue;
  }
  const r=rows[index];
  if(mode==="standard"&&r.sampleEnabled!==false&&isBlank(r.sampleSpec)&&disabledSaleSpec(item.sampleSpec))r.sampleEnabled=false;
  if(mode==="standard"&&r.fullEnabled!==false&&isBlank(r.fullSpec)&&disabledSaleSpec(item.fullSpec))r.fullEnabled=false;
  if(r.sampleEnabled!==false&&isBlank(r.sampleSpec)&&!isBlank(item.sampleSpec)&&!disabledSaleSpec(item.sampleSpec))r.sampleSpec=clean(item.sampleSpec);
  if((!FULL.has(r.fullPackage)||r.fullPackage==="完整包装（待确认）")&&FULL.has(clean(item.fullPackage)))r.fullPackage=clean(item.fullPackage);
  if(mode==="standard"&&r.fullEnabled!==false&&isBlank(r.fullSpec)&&!isBlank(item.fullSpec)&&!disabledSaleSpec(item.fullSpec))r.fullSpec=clean(item.fullSpec);
 }
 return {mode,rows,sharedSpec};
}
