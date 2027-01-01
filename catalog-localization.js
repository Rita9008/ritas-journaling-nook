// Customer-safe translation projection. Research dictionary is private and is never returned wholesale.
const clean=v=>String(v??"").trim();
const cjk=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
export function englishText(v,max=500){
 if(typeof v!=="string")return "";
 const s=v.trim();return !s||s.length>max||cjk.test(s)||/[\u0000-\u001f\u007f]/.test(s)?"":s;
}
export function validEnglishTitle(v){return typeof v==="string"&&v.length<=180&&(v.trim()===""||englishText(v,180)!=="");}
const object=v=>v&&typeof v==="object"&&!Array.isArray(v)?v:null;
const own=(o,k)=>object(o)&&Object.hasOwn(o,k)?o[k]:undefined;
export function parseEnglishTranslations(raw){
 if(typeof raw!=="string"||!raw||raw.length>100000)return {};
 try{const d=JSON.parse(raw);return object(d)||{};}catch{return {}}
}
const lookup=(map,raw,max)=>typeof raw==="string"?englishText(own(map,raw),max):"";
const safeId=v=>clean(v).replace(/[^A-Za-z0-9_-]/g,"").slice(0,80)||"Item";
const kindNames={tapes:"Tape",tape:"Tape",memos:"Memo Paper",memo:"Memo Paper",stickers:"Stickers",sticker:"Stickers",mixed:"Stationery",bundles:"Stationery Set",bundle:"Stationery Set",ephemera:"Ephemera"};
function fallbackBrand(p){
 const brand=englishText(p.brand,50);
 if(brand)return brand;
 if(/molinta|zzoton/i.test(p.id)||/卓大王/.test(p.brand||""))return "Molinta";
 if(/sanrio/i.test(p.sub||""))return "Sanrio";
 return "";
}
export function cleanChineseTitle(p){
 let raw=clean(p.name).replace(/^\s*(?:Molinta|ZZOTON)[_\- ]?\d+[_\-\s]*/i,"").replace(/^\s*卓大王\s*/,"").replace(/^\s*20\d{2}\s*新品\s*/,"");
 const bracket=raw.match(/【\s*([^】]{2,80})\s*】/);
 if(bracket)raw=bracket[1].trim();
 else raw=raw.replace(/(?:手帐装饰(?:文)?|手帐搭配|手帐配件|手帐用品|手帐素材|手工DIY|DIY素材|新品现货)\s*$/i,"").trim();
 return raw||clean(p.name)||safeId(p.id);
}
export function localizedNames(p){
 const title=englishText(p.displayNameEn,180);
 const kind=kindNames[clean(p.kind).toLowerCase()]||"Stationery";
 const brand=fallbackBrand(p),id=safeId(p.id);
 return {nameEn:title||[brand,kind,id].filter(Boolean).join(" · "),nameZh:cleanChineseTitle(p),brandEn:brand,kindEn:kind};
}
export function englishSpecification(raw){
 let v=clean(raw).normalize("NFKC");if(!v||v.length>300)return "";
 // Units and a few well-understood qualifiers only. Any untranslated Chinese
 // residue results in an empty translation, not an inaccurate guessed quantity.
 v=v.replace(/(\d+(?:\.\d+)?)\s*(厘米|毫米|米|cm|mm|m)(?![A-Za-z])/gi,(_,n,u)=>n+" "+({厘米:"cm",毫米:"mm",米:"m"}[u]||u.toLowerCase()))
  .replace(/(\d+(?:\.\d+)?)\s*(枚|张|片|页|个|本|套|盒|包|款|卷)/g,(_,n,u)=>n+" "+({枚:"piece",张:"sheet",片:"piece",页:"page",个:"piece",本:"book",套:"set",盒:"box",包:"pack",款:"style",卷:"roll"}[u])+(Number(n)===1?"":"s"))
  .replace(/无封面/g,"no cover").replace(/不含封面/g,"no cover").replace(/含封面/g,"cover included")
  .replace(/每款/g,"each style").replace(/每卷/g,"each roll").replace(/共(?=\s*\d)/g,"total ").replace(/约(?=\s*\d)/g,"approx. ")
  .replace(/宽度|宽(?=\s*\d)/g,"width ").replace(/长度|长(?=\s*\d)/g,"length ")
  .replace(/尺寸[:：]?/g,"size ").replace(/循环/g,"repeat").replace(/\s+/g," ").trim();
 // Chinese punctuation in otherwise translated strings is normalized for English typography.
 v=v.replace(/、/g,", ").replace(/；/g,"; ").replace(/。/g,".").replace(/\s+,/g,",").replace(/([A-Za-z0-9])\(/g,"$1 (").replace(/\(\s+/g,"(").replace(/\s+\)/g,")");
 return englishText(v,300);
}
// A product owner may consolidate material variants into the base style.
// Reuse an existing translation only when all exact base-name aliases agree.
// Do not label an unspecified material or use approximate name matching.
const zhMaterialSuffix=/\s*\(\s*(?:和纸|书写纸|特油和纸|雾面PET|透明PET|PET|纸质|铜版纸|白牛皮纸|硫酸纸|棉浆纸|刚古纸)\s*\)\s*$/i;
const enMaterialSuffix=/\s*\(\s*(?:Washi(?: Paper)?|Writing Paper|Specialty Ink Washi|Matte PET|Clear PET|PET|Paper|Coated Paper|White Kraft Paper|Vellum|Cotton Paper|Laid Paper)\s*\)\s*$/i;
function baseAlias(map,raw){
 if(!object(map))return "";
 const key=clean(raw).normalize("NFKC");if(!key||zhMaterialSuffix.test(key))return "";
 const candidates=Object.entries(map).filter(([k])=>{const normalized=clean(k).normalize("NFKC");return zhMaterialSuffix.test(normalized)&&normalized.replace(zhMaterialSuffix,"").trim()===key;});
 if(!candidates.length)return "";
 const labels=candidates.map(([,v])=>englishText(v,100)).map(v=>v.replace(enMaterialSuffix,"").trim());
 return labels.every(Boolean)&&new Set(labels).size===1?labels[0]:"";
}
export function createProductLocalizer(p,styles=[]){
 const d=parseEnglishTranslations(p.englishTranslations);
 const indices=new Map();for(const s of styles){const raw=String(s??"");if(raw&&raw!=="默认款"&&!indices.has(raw))indices.set(raw,indices.size+1);}
 function styleEn(raw){
  raw=String(raw??"");
  const mapped=lookup(d.styles,raw,100)||baseAlias(d.styles,raw);if(mapped)return mapped;
  if(!raw.trim()||raw.trim()==="默认款")return "Default";
  const already=englishText(raw,100);if(already)return already;
  if(!indices.has(raw))indices.set(raw,indices.size+1);
  return "Style "+indices.get(raw);
 }
 function detail(row){
  const result={styleEn:styleEn(row.style)};
  for(const key of ["material","dimensions","texture","finish","detailSummary"]){
   const raw=typeof row[key]==="string"?row[key]:"",translated=lookup(own(d.fields,key),raw,key==="detailSummary"?800:500);
   result[key+"En"]=translated||englishText(raw,key==="detailSummary"?500:150)||(key==="dimensions"?englishSpecification(raw):"");
  }
  return result;
 }
 return {names:localizedNames(p),styleEn,specEn:englishSpecification,detail};
}
