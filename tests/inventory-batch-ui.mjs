// Lightweight DOM-event harness. No real browser/session/Sheets writes.
import {mountInventory} from "../inventory-ui.js";
let payloads=[],confirmations=[],state;
globalThis.fetch=async(path,o)=>{if(o?.method==="POST"){const body=JSON.parse(o.body);payloads.push(body);state={...state,skus:state.skus.map(s=>{const i=body.items.find(i=>i.id===s.id);return i?{...s,...i}:s})};return {ok:true,json:async()=>({ok:true,receipt:{summary:{kind:"batch_review"}},catalog:state})}}return {ok:true,json:async()=>state}};
globalThis.confirm=s=>{confirmations.push(s);return true};
const map=new Map();
class El {constructor(id=""){this.id=id;this.value="";this.disabled=false;this.textContent="";this.dataset={};this.isConnected=true;this._html="";}set innerHTML(v){this._html=v;for(const m of v.matchAll(/<([a-z][\w-]*)\b[^>]*\bid="([^"]+)"[^>]*>/gi)){const e=new El(m[2]);if(m[1].toLowerCase()==="input")e.value=m[0].match(/\bvalue="([^"]*)"/)?.[1]||"";map.set(m[2],e);}}get innerHTML(){return this._html}querySelector(s){return map.get(s.slice(1))||null}querySelectorAll(){return []}focus(){}scrollIntoView(){}click(){this.onclick?.({target:this});}}
const products=[],skus=[];for(let i=0;i<11;i++){const p={id:"Molinta_"+String(i+1).padStart(3,"0"),name:"fixture "+i,style:"蓝色",spec:"蓝色：分装@100cm、整卷@5m",status:"Active",legacySeriesStock:90+i,legacySeriesPrice:12,syncCheck:"已同步"};products.push(p);for(const [pack,spec,total,sale,unit,suffix] of [["分装","100cm",500,100,"cm","S"],["整卷","5m",5,5,"m","F"]])skus.push({id:p.id+"-"+suffix,parent:p.id,name:p.name,style:"蓝色",pack,spec,stock:"",status:"Draft",price:i===0&&suffix==="S"?"":2.5,priceOverride:"",purchaseRmb:20,packTotal:total,saleQuantity:sale,unit,row:skus.length+2});}
skus[1].stock=5;
const old={...skus[0],id:"Molinta_001-OLD-RETIRED",style:"旧红色",stock:7,price:9,status:"Hidden",row:99};skus.push(old);
products.push({id:"NO_SKU",name:"no SKU group",style:"默认款",spec:"",status:"Active",legacySeriesStock:5,legacySeriesPrice:7});
state={date:new Date().toISOString(),products,skus,recentLogs:[],pricingConfig:{rate:4.6,sample:3,full:2.2}};
const root=new El("root");await mountInventory(root);
const assert=(x,m)=>{if(!x)throw Error(m)};const e=id=>map.get(id);assert(!e("invAudit").innerHTML.includes("旧网站参考")&&!e("invAudit").innerHTML.includes("旧总库存")&&!e("invAudit").innerHTML.includes("旧系列价")&&e("invAudit").innerHTML.includes("NO_SKU")&&e("invAudit").innerHTML.includes("暂无当前 SKU"),"main groups displayed without legacy series price/stock");
assert(!e("invAudit").innerHTML.includes(old.id)&&e("invHistory").innerHTML.includes(old.id)&&e("invAudit").innerHTML.includes("历史 1")&&e("invMain").innerHTML.includes("历史 SKU · 1 条")&&e("invSelectedSummary").textContent==="选中 0 / 22","historical isolation and exact current/history counts");
assert(!e("invMain").innerHTML.includes("value=\""+old.id+"\""),"historical SKU excluded from current scan/convert/custom selects");
// Focus must clear only the visible input, not the live or draft inventory.
const input={dataset:{reviewStock:skus[1].id},value:"5",placeholder:"未盘点",closest:()=>null,blur(){}};
const focus=()=>e("invAudit").onfocusin({target:input}),type=v=>{input.value=v;e("invAudit").oninput({target:input})},blur=()=>e("invAudit").onfocusout({target:input});
focus();assert(input.value===""&&e("invSelectedSummary").textContent==="选中 0 / 22","focus clears visually without selecting");blur();assert(input.value==="5"&&payloads.length===0&&e("invReviewSaveTop").disabled,"empty blur restores 5");
focus();type("0");blur();assert(input.value==="0"&&!e("invReviewSaveTop").disabled&&e("invReviewDiff").textContent.includes("待保存 1"),"explicit zero creates a draft");
focus();blur();assert(input.value==="0"&&e("invReviewDiff").textContent.includes("待保存 1"),"empty blur on edited draft restores zero, not live five");
focus();type("23");type("");blur();assert(input.value==="0"&&e("invReviewDiff").textContent.includes("待保存 1"),"typed then erased restores previous draft");
focus();type("7");e("invAudit").onkeydown({target:input,key:"Escape",preventDefault(){}});assert(input.value==="0","Escape restores previous draft");
focus();type("-2");blur();assert(input.value==="0"&&payloads.length===0,"invalid value never becomes stock");
e("invReviewReset").click();e("invSelectClear").click();confirmations.length=0;
assert(e("invAudit").innerHTML.includes('inputmode="numeric"')&&!e("invAudit").innerHTML.includes('inv-review-note "+" title='),"numeric replacement field and no audit tooltip");
e("invSelect20").click();assert(e("invSelectedSummary").textContent==="选中 20 / 22","select 20");
for(const s of skus.slice(0,20))e("invAudit").oninput({target:{dataset:{reviewStock:s.id},value:"3",closest:()=>null}});
e("invBulkActive").click();assert(e("invBulkNotice").textContent.includes("1 条未满足")&&e("invAudit").innerHTML.includes("售价待确认"),"invalid skipped");
assert(e("invReviewDiff").textContent.includes("待保存 20"),"20 count drafts");
e("invReviewSaveTop").click();for(let i=0;i<15;i++)await Promise.resolve();
assert(confirmations.length===1&&payloads.length===1,"single confirm and post");
const b=payloads[0];assert(b.kind==="batch_review"&&b.items.length===20&&b.items.filter(i=>i.status==="Active").length===19&&b.items.every(i=>i.stock===3)&&b.items[0].status===undefined,"only eligible activate while all stock changes saved");
assert(state.skus.slice(20,22).every(s=>s.stock==="")&&state.skus.find(s=>s.id===old.id).stock===7&&state.skus.find(s=>s.id===old.id).status==="Hidden","unselected and historical never overwritten");
console.log("PASS 20 selected SKU UI: one confirm, one atomic request, 19 eligible activations, pending-price row stock saved without activation, unselected stock untouched");
