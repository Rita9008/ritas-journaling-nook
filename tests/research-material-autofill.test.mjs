import {parseMainOptions,importReviewRows,serializeOptions,researchCandidates} from "../catalog-options.js";
import {planCatalogSync,buildSyncBatch} from "../catalog-sync.js";
const assert=(v,m)=>{if(!v)throw Error(m)};
const evidence=[
 {style:"特油和纸",sampleSpec:"100cm",fullPackage:"整卷",fullSpec:"5m",material:"和纸",dimensions:"宽45mm",finish:"局部特油、模切",detailSummary:"色块模切和纸胶带，局部特油。"},
 {style:"雾面PET",sampleSpec:"100cm",fullPackage:"整卷",fullSpec:"5m",material:"雾面PET",dimensions:"宽45mm",texture:"雾面",finish:"模切",detailSummary:"雾面PET基础色块，适合层叠拼贴。"}
];
const old=[{id:"Molinta_003-S",row:2,parent:"Molinta_003",style:"",pack:"分装",spec:"100cm",status:"Draft",stock:"",priceOverride:"",purchaseRmb:"",packTotal:500,saleQuantity:100,unit:"cm",weight:"",weightSource:""},{id:"Molinta_003-R",row:3,parent:"Molinta_003",style:"",pack:"整卷",spec:"5m",status:"Hidden",stock:0,priceOverride:"",purchaseRmb:"",packTotal:500,saleQuantity:500,unit:"cm",weight:"",weightSource:""}];
const initial=parseMainOptions("分装｜整卷","默认款：分装@100cm、整卷@5m",old);
assert(initial.legacy&&initial.rows.length===1,"real 003 starts legacy unassigned default");
const draft=importReviewRows(initial,evidence,{append:true,expandDefault:true});
assert(draft.expandedDefault&&draft.rows.length===2&&draft.rows[0].style==="特油和纸"&&draft.rows[1].style==="雾面PET","two distinct materials, no default row");
assert(draft.rows.every(r=>r.sampleSpec==="100cm"&&r.fullPackage==="整卷"&&r.fullSpec==="5m"),"both candidates get known specifications");
const manual={mode:"standard",rows:[{style:"特油和纸",sampleSpec:"120cm",fullPackage:"整卷",fullSpec:"6m",detailSummary:"手动确认"}]};
const merged=importReviewRows(manual,evidence,{append:true});
assert(merged.rows.length===2&&merged.rows[0].sampleSpec==="120cm"&&merged.rows[0].fullSpec==="6m"&&merged.rows[0].detailSummary==="手动确认","manual style/spec preserved");
const unknown=importReviewRows(initial,[{style:"A",sampleSpec:"待核实",fullPackage:"整卷",fullSpec:""}],{append:true,expandDefault:true});
assert(unknown.rows[0].sampleSpec===""&&unknown.rows[0].fullSpec==="","unknown not copied from generic default");
assert(researchCandidates([{style:"A",material:"和纸"},{style:"A",material:"PET"}]).map(x=>x.style).join("|")==="A · 和纸|A · PET","same style distinct materials");
let blocked=false;try{importReviewRows(initial,evidence,{append:true})}catch{blocked=true}assert(blocked,"protected default never silently expanded");
const next=serializeOptions(draft),snap={products:[{id:"Molinta_003",row:4,name:"阿卓一块块胶带",style:next.style,spec:next.spec,status:"Active",pendingPricing:""}],skus:old,main:{sheetId:0,rowCount:100,columnCount:29,rows:[],lastUsed:4},sku:{sheetId:123,rowCount:100,columnCount:26,rows:[],lastUsed:3},templateRow:2};
const plan=planCatalogSync(snap,"Molinta_003",{applySavedSpecs:true});
assert(plan.adds.length===4&&plan.updates.length===0&&plan.history.length===2&&!plan.conflicts.length,"saved named materials create 4 new Draft options, retain old IDs");
let n=0;const b=buildSyncBatch(snap,plan,()=>String(++n).padStart(12,"0"));
assert(b.created.length===4&&b.created.every(r=>r.fields[8]==="Draft"&&r.fields[6]===undefined&&r.fields[5]===undefined&&r.fields[13]===undefined),"no transferred stock, price, cost");
assert(!b.requests.some(r=>r.updateCells?.range?.sheetId===123&&r.updateCells.range.startRowIndex<3),"old default rows never overwritten");
console.log("003 two material variants, unknown blank, preserve manual/default history and price/stock: PASS");
