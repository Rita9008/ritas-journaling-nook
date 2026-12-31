/* Owner homepage editor; all writes use the existing authenticated Worker. */
(function(){
const api="/api/admin/homepage";
const fields=[["titleEn","英文标题",60],["titleZh","中文标题",35],["subtitleEn","英文副标题（可留空）",110],["subtitleZh","中文副标题（可留空）",65],["ctaEn","英文按钮文字",25],["ctaZh","中文按钮文字",14]];
const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n};
async function req(method="GET",body){const r=await fetch(api,{method,credentials:"same-origin",cache:"no-store",...(body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});const d=await r.json().catch(()=>({error:"接口未就绪，请刷新或核实部署"}));if(!r.ok)throw Error(d.error||"请求失败");return d}
async function compress(file){if(!file||file.size>30*1024*1024)throw Error("请选择小于30MB的图片");const url=URL.createObjectURL(file);try{const im=new Image();im.src=url;await im.decode();if(!im.naturalWidth||!im.naturalHeight)throw Error("无法读取图片");const cv=document.createElement("canvas");let size=1200;while(size>=360){const scale=Math.min(1,size/Math.max(im.naturalWidth,im.naturalHeight));cv.width=Math.max(1,Math.round(im.naturalWidth*scale));cv.height=Math.max(1,Math.round(im.naturalHeight*scale));const ctx=cv.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,cv.width,cv.height);ctx.drawImage(im,0,0,cv.width,cv.height);for(const quality of [.9,.8,.7,.58]){const data=cv.toDataURL("image/jpeg",quality);if(data.length<=200000)return data}size=Math.floor(size*.78)}throw Error("图片无法压缩，请换一张")}finally{URL.revokeObjectURL(url)}}
window.mountHomepageEditor=async function(root){
 if(!root)return;
 const note=el("p","note","正在读取首页活动…"),controls=el("div","actions"),refresh=el("button","","重新读取"),save=el("button","primary","保存并发布设置"),view=el("a","primary","打开顾客商城 ↗"),area=el("div");
 view.href="/";view.target="_blank";view.rel="noopener";refresh.type=save.type="button";save.disabled=true;controls.append(refresh,save,view);root.replaceChildren(note,controls,area);
 let config=null,dirty=false,busy=false,pending=0;
 const changed=()=>{dirty=true;note.textContent="未保存修改 · 保存后所有主题共享；启用且日期有效的活动才会展示。"};
 const toggle=()=>{save.disabled=busy||pending>0||!config;refresh.disabled=busy||pending>0;area.inert=busy;};
 const control=(parent,label,node)=>{const wrap=el("label","",label);wrap.append(node);parent.append(wrap);return node};
 function render(){
  area.replaceChildren();
  config.slides.forEach((s,i)=>{
   const section=el("section","panel"),title=el("h2","",i===0?"01 · 季度限定":"02 · 新品上线"),status=el("p","muted"),form=el("div","fields"),preview=el("div"),desktop=el("div"),mobile=el("div"),uploadRow=el("div","actions");
   const update=()=>{desktop.replaceChildren(window.RitaCampaignUI.card(s,"en",{preview:true}));mobile.replaceChildren(window.RitaCampaignUI.card(s,"zh",{compact:true,preview:true}));status.textContent=(s.enabled?"已勾选启用":"草稿 / 不展示")+" · "+(s.start||"不限开始")+" 至 "+(s.end||"不限结束");};
   const input=(key,label,max,type="text")=>{const n=el("input");n.type=type;n.value=s[key]||"";if(max)n.maxLength=max;n.oninput=()=>{s[key]=n.value;changed();update()};control(form,label,n);return n};
   const enable=el("input");enable.type="checkbox";enable.checked=s.enabled;enable.onchange=()=>{s.enabled=enable.checked;changed();update()};const enabledLabel=el("label");enabledLabel.style.cssText="display:flex;gap:8px;align-items:center";enabledLabel.append(enable,document.createTextNode("启用此活动（按日期自动显示）"));
   const template=el("select");for(const [k,name] of Object.entries(window.RitaCampaignUI.names)){const o=el("option","",name);o.value=k;template.append(o)}template.value=s.template;template.onchange=()=>{s.template=template.value;changed();update()};control(form,"海报模板",template);
   const fit=el("select");for(const [k,name] of [["contain","完整展示（推荐）"],["cover","填满图片框（会裁切）"]]){const o=el("option","",name);o.value=k;fit.append(o)}fit.value=s.fit;fit.onchange=()=>{s.fit=fit.value;changed();update()};control(form,"图片排版",fit);
   for(const [k,label,max] of fields)input(k,label,max);
   input("start","开始日期 · 多伦多时间",null,"date");input("end","结束日期（含当天）",null,"date");
   const product=el("select");const all=el("option","","全部商品 / 浏览目录");all.value="";product.append(all);
   const list=(typeof SNAP!=="undefined"&&Array.isArray(SNAP.products)?SNAP.products:[]);for(const p of list){const o=el("option","",p.id+" · "+p.name);o.value=p.id;product.append(o)}if(s.product&&!list.some(p=>p.id===s.product)){const o=el("option","",s.product);o.value=s.product;product.append(o)}product.value=s.product;product.onchange=()=>{s.product=product.value;changed();update()};control(form,"点击主推按钮跳转",product);
   const file=el("input");file.type="file";file.accept="image/*";const clear=el("button","","移除图片"),fileNote=el("small","muted","可上传原图，自动等比例缩放和压缩，不需要提前做海报。");clear.type="button";file.onchange=async()=>{const f=file.files[0];if(!f)return;pending++;toggle();file.disabled=true;clear.disabled=true;fileNote.textContent="正在处理图片…";try{s.image=await compress(f);changed();update();fileNote.textContent="已准备图片 · 保存后同步到商城。"}catch(e){fileNote.textContent=e.message}finally{pending--;file.disabled=false;clear.disabled=false;file.value="";toggle()}};clear.onclick=()=>{s.image="";changed();update();fileNote.textContent="已移除图片 · 尚未保存。"};
   uploadRow.append(file,clear);preview.style.cssText="display:grid;gap:12px;margin-top:16px";mobile.style.cssText="max-width:390px;width:100%";preview.append(el("p","muted","电脑端预览 · English"),desktop,el("p","muted","手机端预览 · 中文"),mobile);
   section.append(title,enabledLabel,status,form,uploadRow,fileNote,preview);area.append(section);update();
  });
 }
 async function load(){if(dirty&&!confirm("放弃尚未保存的修改并重新读取？"))return;busy=true;toggle();note.textContent="正在读取…";try{config=await req();dirty=false;render();note.textContent="已读取云端活动。可按月换图、改文字，或提前设置季度活动时间。"}catch(e){config=null;area.replaceChildren();note.textContent="读取失败："+e.message}finally{busy=false;toggle()}}
 refresh.onclick=load;
 save.onclick=async()=>{if(!config||busy||pending)return;if(!confirm("保存首页配置？启用且日期有效的活动会公开显示，其他保持草稿。"))return;busy=true;toggle();note.textContent="正在保存到云端…";try{const body=JSON.parse(JSON.stringify(config));const d=await req("PUT",body);config=d;dirty=false;render();note.textContent="保存成功 · 所有主题将在刷新首页后读取新活动。"}catch(e){note.textContent="保存未确认："+e.message+"。请核实后重新读取；不会自动重复提交。"}finally{busy=false;toggle()}};
 await load();
};
})();