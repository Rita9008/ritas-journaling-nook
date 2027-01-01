/* Historical sales only. Parsing is local; only selected mapped fields are sent to the protected history endpoint. */
const API="/api/admin/history-sales",MAX_BYTES=24*1024*1024,MAX_EXPANDED=64*1024*1024,MAX_ROWS=15000,MAX_COLS=200,CHUNK=500;
const escape=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fields=[
 ["date","日期","date|sale date|order date|created at|交易时间|订单日期|销售日期|日期|下单时间|成交日期"],
 ["externalOrderId","外部订单号","order id|order no|order number|order code|transaction id|订单号|订单编号|交易编号|单号"],
 ["customerName","客户姓名","customer|customer name|buyer|name|客户|客户名|客户姓名|姓名|买家|昵称"],
 ["contact","联系方式","contact|email|phone|customer email|tel|联系方式|邮箱|电话|微信|联系信息"],
 ["product","商品","product|product name|item|description|商品|商品名|商品名称|品名|产品|产品名称"],
 ["sku","SKU","sku|sku id|sku code|货号|商品编号|款式编号"],
 ["spec","规格","spec|specification|variant|style|规格|款式|型号"],
 ["qty","数量","qty|quantity|units|数量|件数|购买数量"],
 ["unitPrice","单价","unit price|unit cost|price per unit|单价|售价|销售单价"],
 ["lineAmount","行金额","line amount|line total|item total|amount|商品金额|行金额|小计|销售金额"],
 ["orderTotal","订单总额","order total|total paid|total|订单总额|实付金额|订单金额|合计|总金额"],
 ["currency","币种","currency|币种|货币"],
 ["payment","支付方式","payment|payment method|付款方式|支付方式|付款渠道"],
 ["delivery","交付方式","delivery|shipping method|fulfillment|交付方式|配送方式|物流方式|配送"],
 ["status","状态","status|order status|订单状态|交易状态|状态"],
 ["notes","备注","notes|note|remarks|comment|备注|说明|附注"]
];
const norm=v=>String(v??"").normalize("NFKC").toLowerCase().replace(/[\s_\-:：()（）#]/g,"");
const empty=v=>v==null||String(v).trim()==="";
const blankRow=v=>!v.some(x=>!empty(x));
function limitRows(rows){if(rows.length>MAX_ROWS)throw Error("单次最多读取 "+MAX_ROWS+" 行。请拆分文件。");}
export function parseSalesCSV(text,delimiter){
 text=String(text).replace(/^\uFEFF/,"");
 if(!delimiter){const counts={",":0,";":0,"\t":0};let quote=false;for(let i=0;i<text.length;i++){const x=text[i];if(x==='"'){if(quote&&text[i+1]==='"'){i++;continue}quote=!quote}else if(!quote){if(x==="\r"||x==="\n")break;if(x in counts)counts[x]++}}delimiter=Object.entries(counts).sort((a,b)=>b[1]-a[1])[0][0]}
 const rows=[];let row=[],value="",quoted=false,after=false;
 function col(){row.push(value);if(row.length>MAX_COLS)throw Error("列数超过 "+MAX_COLS);value="";after=false}
 function line(){col();rows.push(row);limitRows(rows);row=[]}
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){value+='"';i++}else{quoted=false;after=true}}else value+=c;continue}
 if(c===delimiter){col();continue}if(c==="\r"||c==="\n"){if(c==="\r"&&text[i+1]==="\n")i++;line();continue}if(c==='"'&&value===""&&!after){quoted=true;continue}if(after)throw Error("CSV 引号后有不合法字符，请检查文件。");value+=c}
 if(quoted)throw Error("CSV 引号未闭合。");if(value!==""||row.length||after)line();return rows;
}
const u8=(buf)=>new Uint8Array(buf);
async function unzipXLSX(buffer){
 if(buffer.byteLength>MAX_BYTES)throw Error("XLSX 超过 24MB。");
 const bytes=u8(buffer),v=new DataView(buffer);let e=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===bytes.length){e=i;break}
 if(e<0||v.getUint16(e+4,true)||v.getUint16(e+6,true))throw Error("不是受支持的单卷 XLSX ZIP。");
 const count=v.getUint16(e+10,true),size=v.getUint32(e+12,true),offset=v.getUint32(e+16,true);
 if(count>3000||offset+size>e)throw Error("ZIP 目录无效。");
 let p=offset,expanded=0;const entries=new Map(),decoder=new TextDecoder("utf-8",{fatal:true});
 for(let i=0;i<count;i++){if(p+46>e||v.getUint32(p,true)!==0x02014b50)throw Error("ZIP 目录损坏。");let flags=v.getUint16(p+8,true),method=v.getUint16(p+10,true),compressed=v.getUint32(p+20,true),plain=v.getUint32(p+24,true),nl=v.getUint16(p+28,true),xl=v.getUint16(p+30,true),cl=v.getUint16(p+32,true),start=v.getUint32(p+42,true);if(p+46+nl+xl+cl>e)throw Error("ZIP 目录超界。");const name=decoder.decode(bytes.subarray(p+46,p+46+nl));p+=46+nl+xl+cl;
  if(name.includes("\\")||name.split("/").includes("..")||name.startsWith("/")||entries.has(name))throw Error("ZIP 路径不合法。");
  if(!/^(?:xl\/.*\.xml(?:\.rels)?|\[Content_Types\]\.xml)$/.test(name))continue;
  if(flags&1||![0,8].includes(method)||plain>MAX_EXPANDED||start+30>offset||v.getUint32(start,true)!==0x04034b50)throw Error("XLSX 压缩格式不受支持。");
  let data=start+30+v.getUint16(start+26,true)+v.getUint16(start+28,true);if(data+compressed>offset)throw Error("ZIP 数据超界。");expanded+=plain;if(expanded>MAX_EXPANDED)throw Error("工作簿解压后过大，请拆分。");entries.set(name,{data,compressed,plain,method});
 }
 async function read(path){const x=entries.get(path);if(!x)return null;const raw=bytes.subarray(x.data,x.data+x.compressed);let out;if(x.method===0)out=raw;else{const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(),parts=[];let total=0;try{for(;;){let {done,value}=await reader.read();if(done)break;total+=value.length;if(total>x.plain||total>MAX_EXPANDED)throw Error("异常 ZIP 解压尺寸");parts.push(value)}}finally{await reader.cancel().catch(()=>{})}out=new Uint8Array(total);let pos=0;for(const q of parts){out.set(q,pos);pos+=q.length}}
  if(out.length!==x.plain)throw Error("ZIP 文件长度校验失败。");return decoder.decode(out);
 }
 return read;
}
function xml(s){if(s==null)return null;if(/<!DOCTYPE|<!ENTITY/i.test(s))throw Error("拒绝包含外部实体的 XML。");const d=new DOMParser().parseFromString(s,"application/xml");if(d.getElementsByTagName("parsererror").length)throw Error("XLSX XML 损坏。");return d;}
const all=(d,name)=>d?Array.from(d.getElementsByTagNameNS("*",name)):[];
const first=(d,name)=>all(d,name)[0];
const texts=n=>all(n,"t").map(t=>t.textContent).join("");
function column(ref){const m=/^([A-Z]+)\d+$/.exec(ref||"");if(!m)return -1;let n=0;for(const c of m[1])n=n*26+c.charCodeAt(0)-64;return n-1}
function excelDate(v,base1904){const n=Number(v);if(!Number.isFinite(n)||n<0||n>2958465||(!base1904&&Math.floor(n)===60))return v;const epoch=base1904?Date.UTC(1904,0,1):Date.UTC(1899,11,n<60?31:30),d=new Date(epoch+Math.round(n*86400000));const iso=d.toISOString();return n%1?iso.slice(0,19).replace("T"," "):iso.slice(0,10)}
export async function parseSalesXLSX(buffer){
 const read=await unzipXLSX(buffer),wb=xml(await read("xl/workbook.xml")),rels=xml(await read("xl/_rels/workbook.xml.rels"));if(!wb||!rels)throw Error("缺少工作簿目录。");
 const rel=new Map(all(rels,"Relationship").filter(x=>x.getAttribute("TargetMode")!=="External"&&/\/worksheet$/.test(x.getAttribute("Type")||"")).map(x=>[x.getAttribute("Id"),x.getAttribute("Target")]));
 const shared=all(xml(await read("xl/sharedStrings.xml")),"si").map(texts);
 const style=xml(await read("xl/styles.xml")),formats=new Map(all(style,"numFmt").map(x=>[Number(x.getAttribute("numFmtId")),x.getAttribute("formatCode")||""])),dateXfs=all(first(style,"cellXfs"),"xf").map(x=>{let id=Number(x.getAttribute("numFmtId")),f=(formats.get(id)||"").replace(/"[^"]*"|\\.|\[[^\]]*\]/g,"");return [14,15,16,17,18,19,20,21,22,27,28,29,30,31,32,33,34,35,36,45,46,47,50,51,52,53,54,55,56,57,58].includes(id)||/[ydhs]/i.test(f)});
 const base1904=["1","true"].includes(first(wb,"workbookPr")?.getAttribute("date1904"));const sheets=[];let total=0;
 for(const s of all(wb,"sheet")){const rid=s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id")||s.getAttribute("r:id"),target=rel.get(rid);if(!target)continue;const path=target.startsWith("/")?target.slice(1):"xl/"+target;if(!/^xl\/worksheets\/[A-Za-z0-9_./-]+\.xml$/.test(path)||path.includes(".."))throw Error("工作表路径不合法。");const doc=xml(await read(path));if(!doc)throw Error("工作表数据缺失。");
  const rows=[];let previous=0;for(const r of all(doc,"row")){const n=Number(r.getAttribute("r")||previous+1);if(!Number.isInteger(n)||n<=previous||n>1048576)throw Error("工作表行号无效。");previous=n;const row=[];for(const c of all(r,"c")){const col=column(c.getAttribute("r"));if(col<0)throw Error("工作表单元格地址无效。");if(col>=MAX_COLS)throw Error("工作表列数超过 "+MAX_COLS+"，请拆分或删掉空格式列。");const t=c.getAttribute("t"),raw=first(c,"v")?.textContent??"",xf=Number(c.getAttribute("s")||0);let value=raw;if(t==="s"){const i=Number(raw);value=Number.isInteger(i)&&shared[i]!=null?shared[i]:""}else if(t==="inlineStr")value=texts(c);else if(t==="e")value="";else if((!t||t==="n")&&raw!==""&&dateXfs[xf])value=excelDate(raw,base1904);row[col]=value}if(!blankRow(row)){rows.push({row:n,values:row});if(++total>MAX_ROWS)throw Error("工作簿超过 "+MAX_ROWS+" 非空行，请拆分。")}}sheets.push({name:s.getAttribute("name")||"Sheet",rows})}
 if(!sheets.length)throw Error("未找到可读取的工作表。");return sheets;
}
export function suggestHistoryMapping(headers){const result={},used=new Set();for(const [key,,aliases] of fields){const names=new Set(aliases.split("|").map(norm));const idx=headers.findIndex((v,i)=>!used.has(i)&&names.has(norm(v)));if(idx>=0){result[key]=idx;used.add(idx)}}return result}
export function mapHistoryRows(sheet,headerRow,mapping){return sheet.rows.filter(r=>r.row>headerRow).map(r=>({sheet:sheet.name,row:r.row,fields:Object.fromEntries(fields.map(([k])=>[k,Number.isInteger(mapping[k])?String(r.values[mapping[k]]??""):""]))})).filter(r=>Object.values(r.fields).some(v=>!empty(v)))}
const CSS=`.hist-top,.hist-actions{display:flex;gap:7px;align-items:center;flex-wrap:wrap;margin:7px 0}.hist-box{padding:8px;border:1px solid #e5dce9;border-radius:9px;margin:8px 0}.hist-map,.hist-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:6px}.hist-map label,.hist-form label{display:grid;gap:3px;min-width:0;font-size:12px}.hist-map select,.hist-form input{width:100%;min-width:0;box-sizing:border-box}.hist-scroll{overflow:auto}.hist-table{width:100%;font-size:12px;border-collapse:collapse}.hist-table td,.hist-table th{padding:5px 7px;border-bottom:1px solid #e7dfe8;text-align:left;white-space:normal;min-width:80px;overflow-wrap:anywhere}.hist-note{font-size:12px;color:#695e6b}.hist-error{color:#a91e3b}.hist-banner{padding:8px;background:#f2effa;border-radius:8px;font-weight:600}.hist-table td:first-child{min-width:100px}.hist-status{white-space:pre-wrap;font-size:12px}`;
export async function mountHistoricalSales(root){
 let records=[],sheets=[],sourceName="",active=0,header=0,mapping={},batch=null,busy=false,query="",loadToken=0;
 root.innerHTML='<style>'+CSS+'</style><div class="hist-banner">历史销售档案 · 独立于当前订单、测试订单和库存，仅保存原始历史信息。</div><section class="hist-box"><h3>导入往年销售</h3><div class="hist-top"><input id="histFile" type="file" accept=".csv,.tsv,.xlsx"><select id="histSheet" aria-label="工作表"></select><label>表头行 <input id="histHeader" type="number" min="1" step="1" style="width:75px"></label></div><p class="hist-note">文件仅在本浏览器读取。选择对应列；没有的字段留空。只有点击预览才发送所选列的数据，原始工作簿不上传。</p><div class="hist-map" id="histMap"></div><div class="hist-actions"><button id="histPreview" type="button" disabled>预览导入</button><button id="histImport" type="button" disabled>确认导入</button></div><div id="histPreviewResult"></div></section><details class="hist-box"><summary>手工新增历史记录</summary><form id="histManual" class="hist-form">'+fields.map(([k,n])=>'<label>'+n+'<input name="'+k+'" autocomplete="off"></label>').join("")+'<button type="submit">预览手工记录</button></form></details><p id="histMsg" class="hist-status" role="status"></p><div class="hist-top"><input id="histSearch" placeholder="搜索历史订单、客户、商品、SKU"><button id="histRefresh" type="button">刷新</button><span id="histCount"></span></div><div id="histSummary" class="hist-note"></div><div class="hist-scroll" id="histRows"></div>';
 const $=id=>root.querySelector("#"+id),msg=(s,error=false)=>{if(root.isConnected){$("histMsg").textContent=s;$("histMsg").classList.toggle("hist-error",error)}};
 function locked(v){busy=v;for(const b of root.querySelectorAll("button,select,input"))b.disabled=v;if(!v){$("histPreview").disabled=!sheets.length||!Object.keys(mapping).length;$("histImport").disabled=!batch||!batch.accepted||!!batch.errors}}
 async function api(method="GET",body){const r=await fetch(API,{method,credentials:"same-origin",cache:"no-store",headers:body?{"Content-Type":"application/json"}:{},...(body?{body:JSON.stringify(body)}:{})});let d;try{d=await r.json()}catch{throw Error("历史记录服务未返回 JSON，请检查登录。")}if(!r.ok||d?.ok===false)throw Error(typeof d?.error==="string"?d.error:"请求失败 ("+r.status+")");return d}
 function totals(label,obj){if(!obj||typeof obj!=="object"||Array.isArray(obj))return "";const vals=Object.entries(obj).filter(([k,v])=>Number.isFinite(v)).map(([k,v])=>k+" "+v.toFixed(2));return vals.length?label+"："+vals.join(" · "):""}
 function table(data){const select=fields.filter(([k])=>data.some(r=>!empty(r.fields?.[k])));return '<table class="hist-table"><thead><tr><th>来源</th>'+select.map(([,n])=>'<th>'+n+'</th>').join("")+'</tr></thead><tbody>'+data.map(r=>'<tr><td>'+escape(r.source?.file||sourceName||"")+'<small style="display:block">'+escape((r.source?.sheet||r.sheet||"")+" · "+(r.source?.row||r.row||""))+'</small></td>'+select.map(([k])=>'<td>'+escape(r.fields?.[k]??"")+'</td>').join("")+'</tr>').join("")+'</tbody></table>'}
 function draw(){const q=query.toLowerCase().trim(),rows=records.filter(r=>!q||[r.source?.file,...Object.values(r.fields||{})].some(v=>String(v??"").toLowerCase().includes(q)));$("histCount").textContent=rows.length+" / "+records.length+" 条";$("histRows").innerHTML=rows.length?table(rows.slice(0,300))+(rows.length>300?'<p class="hist-note">仅显示前 300 条，请搜索进一步筛选。</p>':''):'<p class="hist-note">暂无符合条件的历史记录。</p>'}
 async function refresh(){const d=await api();if(!Array.isArray(d.records))throw Error("历史记录格式无效");records=d.records;const s=d.summary||{};$("histSummary").textContent=["合计："+records.length+" 条原始记录",totals("已知行金额",s.knownLineAmountByCurrency),totals("已知订单总额（去重）",s.knownOrderTotalByCurrency),Number.isSafeInteger(s.unpricedRows)?"金额缺失："+s.unpricedRows+" 行":"", "订单总额按明确订单号去重；无明确订单号不可可靠汇总，不混合不同币种。"].filter(Boolean).join(" · ");draw()}
 function invalidate(){batch=null;$("histPreviewResult").innerHTML="";$("histImport").disabled=true}
 function renderMapping(reset=true){invalidate();const s=sheets[active];if(!s){$("histMap").innerHTML="";return}const h=s.rows.find(r=>r.row===header);if(!h){$("histMap").textContent="此表头行为空。请选择其他行。";mapping={};$("histPreview").disabled=true;return}const headers=h.values,cols=Array.from({length:Math.max(0,...s.rows.map(r=>r.values.length))},(_,i)=>i);if(reset)mapping=suggestHistoryMapping(headers);$("histMap").innerHTML=fields.map(([k,n])=>'<label>'+n+'<select data-map="'+k+'"><option value="">未提供</option>'+cols.map(i=>'<option value="'+i+'" '+(mapping[k]===i?"selected":"")+'>'+escape(String(i+1)+" · "+(headers[i]??"（空表头）"))+'</option>').join("")+'</select></label>').join("");$("histMap").querySelectorAll("[data-map]").forEach(sel=>sel.onchange=()=>{invalidate();if(sel.value==="")delete mapping[sel.dataset.map];else mapping[sel.dataset.map]=Number(sel.value);$("histPreview").disabled=!Object.keys(mapping).length});$("histPreview").disabled=!Object.keys(mapping).length}
 function changeSheet(){active=Number($("histSheet").value)||0;header=sheets[active]?.rows[0]?.row||1;$("histHeader").value=header;renderMapping()}
 function makeBatches(rows){return Array.from({length:Math.ceil(rows.length/CHUNK)},(_,i)=>({rows:rows.slice(i*CHUNK,(i+1)*CHUNK),importId:crypto.randomUUID()}))}
 function count(v){return Array.isArray(v)?v.length:Number.isSafeInteger(v)?v:0}
 async function preview(rows,name){if(busy)return;if(!rows.length)return msg("没有可预览的非空数据。",true);locked(true);invalidate();try{const chunks=makeBatches(rows);let accepted=0,duplicates=0,errors=0;const messages=[];for(const chunk of chunks){const d=await api("POST",{action:"preview",sourceName:name,...chunk});accepted+=count(d.accepted);duplicates+=count(d.duplicates);errors+=count(d.errors);if(Array.isArray(d.errors))messages.push(...d.errors.slice(0,5).map(x=>typeof x==="string"?x:[x.sheet,x.row,x.reason].filter(Boolean).join(" · ")));}batch={chunks,sourceName:name,accepted,duplicates,errors};$("histPreviewResult").innerHTML='<p><b>预览：'+accepted+' 可导入 · '+duplicates+' 重复 · '+errors+' 错误</b></p>'+(messages.length?'<p class="hist-error">'+escape(messages.join("；"))+'</p>':'')+'<p class="hist-note">前 10 条映射样本（不代表已保存；其余共 '+rows.length+' 条）</p><div class="hist-scroll">'+table(rows.slice(0,10).map(r=>({...r,source:{file:name,sheet:r.sheet,row:r.row}})))+'</div>';msg(errors?"有错误行，暂不允许导入，请修正或重新映射。":"预览完成，尚未写入历史档案。");}
 catch(e){msg(e.message,true)}finally{locked(false)}}
 $("histFile").onchange=async e=>{const f=e.target.files?.[0];if(!f||busy)return;const token=++loadToken;locked(true);invalidate();sheets=[];mapping={};try{if(f.size>MAX_BYTES)throw Error("文件超过 24MB。请拆分。");sourceName=f.name;if(/\.xlsx$/i.test(f.name))sheets=await parseSalesXLSX(await f.arrayBuffer());else if(/\.(csv|tsv)$/i.test(f.name)){let raw=await f.arrayBuffer(),txt;try{txt=new TextDecoder("utf-8",{fatal:true}).decode(raw)}catch{txt=new TextDecoder("gb18030",{fatal:true}).decode(raw)}const parsed=parseSalesCSV(txt,/\.tsv$/i.test(f.name)?"\t":undefined);sheets=[{name:"CSV",rows:parsed.map((values,i)=>({row:i+1,values}))}]}else throw Error("仅支持 CSV、TSV、XLSX（旧版 XLS 请先另存为 XLSX）。");if(token!==loadToken)return;$("histSheet").innerHTML=sheets.map((s,i)=>'<option value="'+i+'">'+escape(s.name)+" ("+s.rows.length+' 行)</option>').join("");changeSheet();msg("文件已在本地读取。请核对字段映射。")}catch(e){sheets=[];$("histMap").innerHTML="";msg(e.message,true)}finally{locked(false)}};
 $("histSheet").onchange=changeSheet;$("histHeader").onchange=e=>{header=Number(e.target.value);renderMapping()};$("histPreview").onclick=()=>void preview(mapHistoryRows(sheets[active],header,mapping),sourceName);
 $("histManual").onsubmit=e=>{e.preventDefault();const data=new FormData(e.target),f=Object.fromEntries(fields.map(([k])=>[k,String(data.get(k)??"")]));void preview([{sheet:"Manual",row:1,sourceId:crypto.randomUUID(),fields:f}],"Manual historical entry")};
 $("histImport").onclick=async()=>{if(busy||!batch||!batch.accepted||batch.errors)return;const b=batch;if(!confirm("确认将 "+b.accepted+" 条历史记录写入独立历史档案？不会修改任何库存或订单。"+(b.errors?" 包含错误行，将由服务端校验。":"")))return;locked(true);let saved=0,done=0;try{for(const chunk of b.chunks){const d=await api("POST",{action:"import",sourceName:b.sourceName,...chunk});saved+=count(d.imported??d.accepted??d.records);done++;}invalidate();await refresh();msg("导入完成："+saved+" 条；已处理 "+done+" 批。")}catch(e){invalidate();try{await refresh()}catch{}msg("已处理 "+done+" 批，后续停止："+e.message+"。请重新预览确认哪些已写入。",true)}finally{locked(false)}};
 $("histSearch").oninput=e=>{query=e.target.value;draw()};$("histRefresh").onclick=async()=>{if(busy)return;locked(true);try{await refresh();msg("已刷新历史记录。")}catch(e){msg(e.message,true)}finally{locked(false)}};locked(true);try{await refresh()}catch(e){msg(e.message,true)}finally{locked(false)}
}
