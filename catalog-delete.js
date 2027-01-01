// Owner-confirmed catalog record deletion; never delete media files or transaction history.
const tables=[
 ["MAIN_Preview",3,"id","preview"],["Product_Input",0,"id","inputs"],
 ["Spec_Review",0,"parent_id","research"],["drive_links",0,"id","mediaRefs"],
 ["SKU",11,"parent_id","skus"],["MAIN",3,"id","products"]
];
export const DELETE_RANGES=["MAIN_Preview!A1:R","Product_Input!A1:R","Spec_Review!A1:Q","drive_links!A1:D","SKU!A1:Z","MAIN!A1:AE","Orders!J1:J","Holds!C1:C","Orders_Log!G1:G"];
const bad=(message,status=409)=>{throw Object.assign(Error(message),{status});};
const text=v=>String(v??"");
export function planCatalogDeletion(snapshot,id){
 if(typeof id!=="string"||!id||id.length>200||!/^[A-Za-z0-9_-]+$/.test(id))bad("商品编号无效",400);
 const refs=snapshot.orders||[];
 if(refs.some(v=>text(v).includes(id)))bad("此商品存在订单或预留库存记录，不能彻底删除；请下架，保留交易历史。");
 const targets=[],counts={};
 for(const [name,col,header,key] of tables){
  const t=snapshot.tables[name];if(!t||!Number.isInteger(t.sheetId)||t.rows?.[0]?.[col]!==header)bad(name+" 表格结构已变化，未删除任何数据。");
  const matches=t.rows.slice(1).map((r,i)=>({row:i+2,values:r})).filter(x=>x.values[col]===id);
  if(name==="MAIN"&&matches.length!==1)bad(matches.length?"主商品编号重复，请先核实":"商品已不存在，请刷新",409);
  if(name==="SKU"&&t.rows.slice(1).some(r=>text(r[10]).startsWith(id+"-")&&r[11]!==id))bad("有 SKU 编号与所属商品不一致；请先核实。");
  counts[key]=matches.length;targets.push({name,sheetId:t.sheetId,matches});
 }
 const main=targets.find(x=>x.name==="MAIN").matches[0].values,sku=targets.find(x=>x.name==="SKU").matches.map(x=>x.values),ids=new Set(sku.map(s=>s[10]));const allSku=snapshot.tables.SKU.rows.slice(1);
 if(allSku.some(s=>s[11]!==id&&ids.has(s[24])))bad("其他商品引用此商品的拆分来源；请先解除依赖。");
 const requests=[];for(const t of targets){const rows=t.matches.map(x=>x.row).sort((a,b)=>b-a);while(rows.length){let end=rows.shift(),start=end;while(rows[0]===start-1)start=rows.shift();requests.push({deleteDimension:{range:{sheetId:t.sheetId,dimension:"ROWS",startIndex:start-1,endIndex:end}}});}}
 return {id,name:text(main[6]),counts,nonzeroStock:sku.filter(s=>typeof s[6]==="number"&&s[6]>0).length,requests,fingerprint:JSON.stringify(targets.map(t=>[t.name,t.sheetId,t.matches]))};
}
export function deletionAbsent(snapshot,id){
 return tables.every(([name,col])=>snapshot.tables[name]?.rows&&!snapshot.tables[name].rows.slice(1).some(r=>r[col]===id));
}
export function buildDeleteSnapshot(valueRanges,metadata){
 const byName=new Map((metadata.sheets||[]).map(x=>[x.properties?.title,x.properties?.sheetId]));const names=tables.map(t=>t[0]);const result={tables:{},orders:[]};
 names.forEach((name,i)=>{result.tables[name]={sheetId:byName.get(name),rows:valueRanges[i]?.values||[]};});
 const orderNames=["Orders","Holds","Orders_Log"],headers=["items_json","product_id","items_summary"];orderNames.forEach((name,i)=>{const r=valueRanges[names.length+i]?.values||[];if(!byName.has(name)||r[0]?.[0]!==headers[i])bad(name+" 交易引用表无法核实，未删除。");result.orders.push(...r.slice(1).map(x=>x[0]));});
 return result;
}