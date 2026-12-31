/* Shared storefront theme picker: public releases only, owner-only preview directory. */
(() => {
  'use strict';
  let visible=[],release=null,loading=true;
  const privateMarker=document.querySelector('meta[name="rita-owner-theme-preview"]')?.getAttribute('content');
  const ownerMode=!!privateMarker&&/^\/admin\/theme-preview\/?$/.test(location.pathname);
  const sheet=document.createElement('style');
  sheet.textContent=`
    .style-switch{position:relative;margin-left:auto;flex:none;z-index:10;font-size:12px;color:inherit}
    .style-switch[hidden]{display:none!important}
    .style-switch summary{display:flex;align-items:center;gap:6px;cursor:pointer;list-style:none;border:1px solid #b8a99a70;border-radius:20px;padding:6px 10px;white-space:nowrap;background:rgba(255,255,255,.55)}
    .style-switch summary::-webkit-details-marker{display:none}
    .style-switch summary svg{width:15px;height:15px;flex:none}
    .style-switch summary .style-caret{font-size:10px}
    .style-switch[open] summary{border-color:currentColor}
    .style-menu{position:absolute;right:0;top:calc(100% + 7px);width:264px;max-width:calc(100vw - 24px);padding:9px;border:1px solid #b8a99a70;border-radius:11px;background:#fffdf9;box-shadow:0 12px 32px #302c2425;z-index:11}
    .snow-edition .style-menu{background:#f8fbfd;border-color:#c7d8e1}
    .style-menu-title{font-size:10px;letter-spacing:1.5px;text-transform:uppercase;opacity:.7;padding:4px 7px 8px}
    .social-line .style-menu a.style-option{display:flex;gap:10px;align-items:center;padding:8px 7px;border-radius:7px;color:inherit;text-decoration:none;white-space:normal;width:100%}
    .social-line .style-menu a.style-option:hover,.social-line .style-menu a.style-option:focus-visible{background:#c1b7a41c;text-decoration:none;outline:1px solid #a99b8970}
    .style-swatch{width:42px;height:37px;border-radius:5px;display:flex;align-items:center;justify-content:center;flex:none;font-size:22px}
    .style-option-copy{flex:1;min-width:0}
    .style-option-copy strong{display:block;font-size:13px;font-weight:600;white-space:normal}
    .style-option-copy small{display:block;font-size:10px;opacity:.72;margin-top:3px;white-space:normal}
    .style-current{font-size:13px;flex:none}
    .style-switch a[aria-current=page]{background:#b6afa016}
    @media(max-width:600px){.style-switch{margin-left:auto;font-size:11px}.style-switch summary{padding:5px 8px}.style-menu{width:246px}}
  `;
  document.head.append(sheet);
  const root=document.querySelector('.social-line');
  if(!root||document.getElementById('styleSwitch'))return;
  const el=document.createElement('details');
  el.id='styleSwitch';el.className='style-switch';el.hidden=true;
  const summary=document.createElement('summary');
  summary.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-3.7 1.8 1.8 0 0 1 1-3.3h2a4 4 0 0 0 4-4c0-4-4-7-9-7Z"/><circle cx="7.5" cy="9" r="1" fill="currentColor"/><circle cx="12" cy="6.5" r="1" fill="currentColor"/><circle cx="16.5" cy="9" r="1" fill="currentColor"/><circle cx="6.5" cy="13.5" r="1" fill="currentColor"/></svg><span class="style-label"></span><span class="style-caret" aria-hidden="true">⌄</span>';
  const menu=document.createElement('div');menu.className='style-menu';
  el.append(summary,menu);root.append(el);
  const normalize=p=>p.replace(/\/$/,'').replace(/\.html$/i,'').split('/').pop()||'atelier';
  const normalized=normalize(location.pathname),current=ownerMode?privateMarker:normalized==='index'?'atelier':normalized;
  const cleanStyle=s=>s&&typeof s.id==='string'&&/^[a-z0-9-]+$/.test(s.id)&&s.path==='/'+s.id&&typeof s.en==='string'&&typeof s.zh==='string';
  function styleLink(style){
    const link=new URL(location.href);
    if(ownerMode){link.pathname='/admin/theme-preview';link.searchParams.set('theme',style.id);const p=link.searchParams.get('preview');if(!['customer','live','sku'].includes(p))link.searchParams.set('preview','live');link.searchParams.delete('live');}
    else {link.pathname=style.path;link.searchParams.delete('theme');link.searchParams.delete('preview');link.searchParams.delete('live');}
    // Keep explicit lang=zh/en (and product links) when changing themes; never read a saved language cookie.
    return link.pathname+link.search+link.hash;
  }
  function render(){
    const zh=document.documentElement.lang.toLowerCase().startsWith('zh');
    el.hidden=loading||visible.length<2;if(el.hidden){el.open=false;return;}
    summary.querySelector('.style-label').textContent=zh?'更换风格':'Change style';
    menu.replaceChildren();
    const title=document.createElement('div');title.className='style-menu-title';title.textContent=ownerMode?(zh?'后台主题预览':'Owner theme preview'):(zh?'选择你喜欢的风格':'Choose your style');menu.append(title);
    for(const style of visible){
      const active=current===style.id;
      const a=document.createElement('a');a.className='style-option';a.href=styleLink(style);
      a.addEventListener('click',()=>{a.href=styleLink(style);});
      if(active)a.setAttribute('aria-current','page');
      const swatch=document.createElement('span');swatch.className='style-swatch';swatch.style.background=style.color;swatch.style.color=style.accent;swatch.textContent=style.symbol;swatch.setAttribute('aria-hidden','true');
      const copy=document.createElement('div');copy.className='style-option-copy';
      const name=document.createElement('strong');name.textContent=zh?style.zh:style.en;
      const sub=document.createElement('small');const tag=style.id===release?.defaultTheme?(zh?'默认':'Default'):style.id===release?.seasonalTheme?(zh?'当季限定':'Seasonal edition'):ownerMode?(zh?'未开放 · 后台预览':'Private preview'):'';sub.textContent=(tag?tag+' · ':'')+(zh?style.descriptionZh:style.descriptionEn);copy.append(name,sub);a.append(swatch,copy);
      if(active){const check=document.createElement('span');check.className='style-current';check.textContent='✓';check.setAttribute('aria-label',zh?'当前风格':'Current style');a.append(check);a.addEventListener('click',e=>{e.preventDefault();el.open=false;summary.focus();});}
      menu.append(a);
    }
  }
  // Explicit language clicks remain explicit across themes. Initial language is controlled by the page.
  document.addEventListener('click',e=>{
    const target=e.target.closest?.('#langZh,#langEn');if(!target)return;
    try{const u=new URL(location.href);u.searchParams.set('lang',target.id==='langZh'?'zh':'en');history.replaceState(null,'',u);}catch{}
  },true);
  async function loadRelease(){
    try{
      const r=await fetch(ownerMode?'/api/admin/themes':'/api/themes',{credentials:ownerMode?'same-origin':'omit',cache:'no-store',redirect:'error'});
      if(!r.ok)throw Error('Theme settings unavailable');const cfg=await r.json();
      if(!Array.isArray(cfg.allowed)||cfg.allowed.length<1||cfg.allowed.length>2||!cfg.allowed.includes(cfg.defaultTheme)||!cfg.allowed.includes(cfg.currentTheme))throw Error('Theme release invalid');
      const all=ownerMode?cfg.directory:cfg.themes;if(!Array.isArray(all))throw Error('Theme list invalid');
      visible=all.filter(cleanStyle).filter(s=>ownerMode||cfg.allowed.includes(s.id));
      if(!ownerMode&&visible.length!==cfg.allowed.length)throw Error('Theme release incomplete');
      if(!ownerMode)visible.sort((a,b)=>Number(b.id===cfg.currentTheme)-Number(a.id===cfg.currentTheme));
      release=cfg;
    }catch{visible=[];release=null;}
    finally{loading=false;render();}
  }
  void loadRelease();
  new MutationObserver(render).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  document.addEventListener('click',e=>{if(el.open&&!el.contains(e.target))el.open=false;});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&el.open){el.open=false;summary.focus();}});
})();
