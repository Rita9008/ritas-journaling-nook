(function(){
if(document.documentElement.classList.contains("rjn-public-store")||["sku","customer"].includes(new URLSearchParams(location.search).get("preview")))return;
let state=null,busy=false;
const spark=$("sparkBtn");
const count=document.createElement("small");count.id="surpriseQuotaCount";count.style.cssText="display:block;margin:5px 0;font-weight:600;";spark.insertAdjacentElement("afterend",count);
function label(){return state?state.used+"/"+state.limit:t("Checking quota…","正在查询次数…")}
function paint(){const full=t("Surprise refreshes: ","惊喜刷新次数：")+label();count.textContent=state?state.used+"/"+state.limit:"…";count.title=full;count.setAttribute("aria-label",full);const el=document.getElementById("surpriseQuotaModal");if(el)el.textContent=full;const limited=state&&state.used>=state.limit;const reroll=document.getElementById("reroll");spark.disabled=busy||!!limited;if(reroll)reroll.disabled=busy||!!limited;if(limited&&state.resetAt){const info=t("Limit reached","次数已用完")+" · "+t("Resets at ","恢复时间：")+new Date(state.resetAt).toLocaleString();count.title=full+" · "+info;count.setAttribute("aria-label",count.title);if(el)el.textContent=count.title;}}
async function quota(method){const response=await fetch("/api/surprise-quota",{method,cache:"no-store",credentials:"same-origin"});if(!response.ok&&response.status!==429)throw Error("quota unavailable");const data=await response.json();if(!Number.isInteger(data.used)||data.limit!==5||typeof data.allowed!=="boolean")throw Error("invalid quota");state=data;paint();return data;}
const original=surprise;
surprise=async function(){
 if(busy)return;
 if(products.filter(p=>remaining(p.id)>0&&p.variants.length<=1).length<3)return original();
 busy=true;paint();
 try{const q=await quota("POST");if(!q.allowed){toast(t("Refresh limit reached. Try again after 12 hours.","刷新次数已用完，请在额度恢复后再试。"));return;}
 original();const reroll=document.getElementById("reroll");if(reroll){const line=document.createElement("p");line.id="surpriseQuotaModal";line.className="muted";reroll.insertAdjacentElement("beforebegin",line);reroll.onclick=surprise;}
 }catch{toast(t("Quota service unavailable. Please try later.","次数服务暂不可用，请稍后重试。"));}finally{busy=false;paint();}
};
spark.onclick=surprise;
quota("GET").catch(()=>{count.textContent="—";count.title=t("Quota service unavailable","次数服务暂不可用");count.setAttribute("aria-label",count.title);});
document.addEventListener("visibilitychange",()=>{if(!document.hidden)quota("GET").catch(()=>{});});
setInterval(()=>quota("GET").catch(()=>{}),60000);
})();