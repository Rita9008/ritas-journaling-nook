/* Owner-only theme settings widget. Mount inside the authenticated admin settings view. */
(function(){
"use strict";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const valid=s=>s&&typeof s.id==="string"&&/^[a-z0-9-]+$/.test(s.id)&&s.path==="/"+s.id&&typeof s.zh==="string"&&typeof s.en==="string";
const color=(v,fallback)=>typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v)?v:fallback;
window.mountThemeSettings=async function(root){
 if(!root||typeof root.querySelector!=="function")return;
 const token={};root.themeMountToken=token;let state=null,busy=false,verifyRequired=false,previewMode="live";
 const alive=()=>root.isConnected&&root.themeMountToken===token;
 root.innerHTML='<style>.rjn-theme-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin:8px 0}.rjn-theme-card{padding:9px;border:1px solid #d9cce4;border-radius:9px;background:#fffdfd}.rjn-theme-swatch{height:38px;border-radius:6px;display:grid;place-items:center;font-size:23px;margin-bottom:5px}.rjn-theme-card small{display:block}.rjn-theme-card a{display:inline-block;margin-top:4px;font-size:12px}.rjn-theme-current{font-size:12px;background:#f5f1f9;padding:6px 8px;border-radius:7px}.rjn-theme-settings-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin:8px 0;align-items:start}.rjn-theme-settings-fields select{width:100%;margin-top:2px}.rjn-theme-settings-fields label{min-width:0}.rjn-theme-badge{font-size:11px;padding:3px 6px;border-radius:10px;background:#f1ecf8;display:inline-block;margin-top:4px}.rjn-theme-preview-mode{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px}.rjn-theme-preview-mode select{width:auto;max-width:100%}</style><div class="rjn-theme-current" data-theme-state role="status">读取主题设置…</div><div data-theme-body></div>';
 const q=s=>root.querySelector(s),status=t=>{if(alive())q("[data-theme-state]").textContent=t;};
 const api=async(method="GET",body)=>{const r=await fetch("/api/admin/themes",{method,cache:"no-store",credentials:"same-origin",redirect:"error",...(body?{body:JSON.stringify(body),headers:{"Content-Type":"application/json"}}:{})});const d=await r.json().catch(()=>({error:"主题设置无法读取，请确认管理员登录"}));if(!r.ok)throw Object.assign(Error(d.error||"主题设置请求失败"),{status:r.status});return d;};
 function checked(d){
  if(!Array.isArray(d.directory)||!d.directory.every(valid)||!Number.isSafeInteger(d.revision)||!d.directory.some(v=>v.id===d.defaultTheme)||d.seasonalTheme!==null&&!d.directory.some(v=>v.id===d.seasonalTheme)||d.seasonalTheme===d.defaultTheme||!["default","seasonal"].includes(d.landing)||d.landing==="seasonal"&&!d.seasonalTheme||d.currentTheme!==(d.landing==="seasonal"?d.seasonalTheme:d.defaultTheme))throw Error("主题设置数据不完整");
  return d;
 }
 const name=id=>state?.directory?.find(x=>x.id===id)?.zh||id||"关闭";
 function drawnSaved(){return "当前顾客入口："+name(state.currentTheme)+"；公开主题："+name(state.defaultTheme)+(state.seasonalTheme?"、"+name(state.seasonalTheme):"（仅默认主题）")+"。";}
 function previewLink(t){const u=new URL("/admin/theme-preview",location.origin);u.searchParams.set("theme",t.id);u.searchParams.set("preview",previewMode);return u.pathname+u.search;}
 function choose(){
  const def=q("[data-theme-default]").value,seasonEl=q("[data-theme-seasonal]"),season=seasonEl.value,landingEl=q("[data-theme-entry]");
  for(const option of seasonEl.options)option.disabled=option.value===def;
  if(season===def)seasonEl.value="";
  const seasonalTheme=seasonEl.value||null;
  landingEl.options[1].disabled=!seasonalTheme;
  if(!seasonalTheme&&landingEl.value==="seasonal")landingEl.value="default";
  return {defaultTheme:def,seasonalTheme,landing:landingEl.value};
 }
 function cards(){
  const v=choose(),publicIds=[v.defaultTheme,...(v.seasonalTheme?[v.seasonalTheme]:[])],current=v.landing==="seasonal"?v.seasonalTheme:v.defaultTheme;
  q("[data-theme-cards]").innerHTML=state.directory.map(t=>{
   const tag=t.id===current?"优先入口":t.id===v.defaultTheme?"默认主题":t.id===v.seasonalTheme?"当季限定":"仅管理员预览";
   const now=publicIds.includes(t.id);
   return '<article class="rjn-theme-card"><div class="rjn-theme-swatch" style="background:'+color(t.color,"#efe9f4")+';color:'+color(t.accent,"#654c7b")+'" aria-hidden="true">'+esc(t.symbol||"✿")+'</div><strong>'+esc(t.zh)+'</strong><small>'+esc(t.en)+'</small><small class="admin-help">'+esc(t.descriptionZh||"")+'</small><span class="rjn-theme-badge">'+esc(tag+(now?" · 拟开放":""))+'</span><br><a class="button secondary" data-theme-preview="'+esc(t.id)+'" href="'+esc(previewLink(t))+'" target="_blank" rel="noopener noreferrer">预览 ↗</a></article>';
  }).join("");
  const dirty=v.defaultTheme!==state.defaultTheme||v.seasonalTheme!==state.seasonalTheme||v.landing!==state.landing;
  q("[data-theme-save]").disabled=busy||verifyRequired||!dirty;
  q("[data-theme-draft]").textContent=dirty?"待保存：顾客进入 "+name(current)+"，开放 "+publicIds.map(name).join("、")+"。":"当前配置已保存。";
 }
 function render(){
  if(!alive())return;status(drawnSaved());
  const options=state.directory.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.zh+" · "+t.en)+'</option>').join("");
  q("[data-theme-body]").innerHTML='<div class="rjn-theme-settings-fields"><label>默认主题<select data-theme-default>'+options+'</select><small class="admin-help muted">顾客始终可选。</small></label><label>季节主题<select data-theme-seasonal><option value="">不开放</option>'+options+'</select><small class="admin-help muted">可选一个当季限定。</small></label><label>商城入口<select data-theme-entry><option value="default">默认主题</option><option value="seasonal">当季限定主题</option></select><small class="admin-help muted">顾客首次打开时展示；保存即时生效。</small></label></div><div class="row"><button type="button" class="primary" data-theme-save>保存主题设置</button><button type="button" data-theme-refresh>重新读取</button><span data-theme-draft class="muted" role="status"></span></div><div class="rjn-theme-preview-mode"><b>全部主题预览</b><select data-theme-preview-mode><option value="live">已上架商城布局</option><option value="customer">模拟顾客购物</option><option value="sku">核对全部 SKU</option></select></div><div class="rjn-theme-grid" data-theme-cards></div>';
  q("[data-theme-default]").value=state.defaultTheme;q("[data-theme-seasonal]").value=state.seasonalTheme||"";q("[data-theme-entry]").value=state.landing;q("[data-theme-preview-mode]").value=previewMode;
  q("[data-theme-default]").onchange=cards;q("[data-theme-seasonal]").onchange=cards;q("[data-theme-entry]").onchange=cards;
  q("[data-theme-preview-mode]").onchange=e=>{previewMode=e.target.value;cards()};
  q("[data-theme-refresh]").onclick=load;q("[data-theme-save]").onclick=save;
  cards();
 }
 function same(d,v){return d.defaultTheme===v.defaultTheme&&d.seasonalTheme===v.seasonalTheme&&d.landing===v.landing;}
 async function save(){
  if(busy||verifyRequired||!alive())return;const v=choose(),before=state.revision;if(same(state,v))return;
  busy=true;q("[data-theme-save]").disabled=true;status("保存并核对主题设置…");
  try{const written=checked(await api("PATCH",{expectedRevision:before,...v}));if(!same(written,v)||written.revision!==before+1)throw Error("写入回读不一致");
   const fresh=checked(await api());if(!same(fresh,v)||fresh.revision!==written.revision)throw Error("保存后核实版本不一致");
   state=fresh;busy=false;verifyRequired=false;render();status("已保存 · "+drawnSaved());
  }catch(e){busy=false;verifyRequired=true;status("保存未确认："+e.message+"。请先重新读取，避免重复写入。");if(alive()){q("[data-theme-save]").disabled=true;if(q("[data-theme-draft]"))q("[data-theme-draft]").textContent="原输入未清除；重新读取后核实当前发布状态。";}}
 }
 async function load(){
  if(busy||!alive())return;busy=true;status("正在读取主题设置…");
  if(q("[data-theme-save]"))q("[data-theme-save]").disabled=true;
  try{state=checked(await api());verifyRequired=false;busy=false;render();}
  catch(e){busy=false;verifyRequired=true;status("主题设置暂不可读："+e.message);if(alive()){q("[data-theme-body]").innerHTML='<button type="button" data-theme-retry>重新读取</button>';q("[data-theme-retry]").onclick=load;}}
 }
 await load();
};
})();
