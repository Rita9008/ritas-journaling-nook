import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const source=await readFile(new URL("../catalog-options.js",import.meta.url),"utf8");
const m=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const unknown=m.UNKNOWN_SPEC;
const existing=[{style:"",pack:"分装",spec:unknown,stock:5,status:"Draft",priceOverride:"",purchaseRmb:"",weight:""},{style:"",pack:"整包",spec:unknown,stock:0,status:"Hidden",priceOverride:"",purchaseRmb:"",weight:""}];
const initial=m.parseMainOptions("默认款","默认款：分装@"+unknown+"、整包@"+unknown,existing);
const reviews=["绿款（公园动物）","棕款（咖啡阅读）","粉款（甜品）","蓝款（海滨）"].map(style=>({style,fullPackage:"整包",fullSpec:"",sampleSpec:"",material:"毛毡",texture:"毛绒"}));
test("Generic unallocated stock must not block named research drafts",()=>{
 assert.equal(m.protectedDefaultResearch({existing}),false);
 const d=m.importReviewRows(initial,reviews,{append:true,expandDefault:true});
 assert.deepEqual(d.rows.map(r=>r.style),reviews.map(r=>r.style));
 assert.ok(d.rows.every(r=>r.sampleSpec===""&&r.fullSpec===""&&r.fullPackage==="整包"));
 assert.equal(existing[0].stock,5);
 assert.equal(m.serializeOptions(d).rows.length,4);
});
test("Confirmed manual information needs protection, not an anonymous stock count",()=>{
 assert.equal(m.protectedDefaultResearch({existing:[{...existing[0],priceOverride:4}]}),true);
 assert.equal(m.protectedDefaultResearch({existing:[{...existing[0],status:"Active",spec:"10枚"}]}),true);
 assert.equal(m.protectedDefaultResearch({existing:[{...existing[0],status:"Active"}]}),false);
 assert.equal(m.protectedDefaultResearch({confirmed:[{material:"毛毡"}],detailKeys:["material"]}),true);
 assert.equal(m.protectedDefaultResearch({confirmed:[{material:unknown}],detailKeys:["material"]}),false);
 assert.equal(m.protectedDefaultResearch({hasPending:true}),true);
});
