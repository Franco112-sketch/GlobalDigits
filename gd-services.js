/* ════════════════════════════════════════════════════════════════════════════
   GLOBAL DIGITS — SERVICES MODULE  (gd-services.js)
   One source of truth for the NEW services (Betting, Education, Recharge
   Printing, Check Result). Availability is read from public.gd_services, so the
   dashboard Quick Actions, the All Services page, service detail pages and the
   Coming Soon notification can never disagree. Nothing about Airtime & Data /
   VTU, Buy Numbers, Boosting or Gift Card is configured or changed here.

   Fail-closed rule: if the config cannot be loaded, paid services (Betting,
   Education, Recharge Printing) are treated as Coming Soon. Check Result is a
   free official-portal redirect, so it stays available.
   ════════════════════════════════════════════════════════════════════════════ */
(function(){
  'use strict';
  if(window.GDServices)return;

  var ICONS={
    trophy:'<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0V4z"/><path d="M17 5h3v2a3 3 0 01-3 3M7 5H4v2a3 3 0 003 3"/>',
    cap:'<path d="M22 9L12 4 2 9l10 5 10-5z"/><path d="M6 11.2V16c0 1.2 2.7 3 6 3s6-1.8 6-3v-4.8"/><path d="M22 9v6"/>',
    printer:'<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><rect x="7" y="14" width="10" height="7" rx="1"/><path d="M17 12h.01"/>',
    filecheck:'<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5z"/><path d="M14 3v5h5"/><path d="M9 14.5l2 2 4-4.2"/>'
  };
  function svg(name,size){
    size=size||22;
    return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ICONS[name]||'')+'</svg>';
  }

  /* Presentation metadata only (labels, icons, routes). NO availability here —
     availability always comes from the gd_services table. */
  var META={
    betting:          {title:'Betting',           sub:'Fund supported betting accounts',        icon:'trophy',    cat:'Betting',   route:'betting.html',           order:5, failOpen:false},
    education:        {title:'Education',         sub:'Purchase examination PINs',              icon:'cap',       cat:'Education', route:'education.html',         order:6, failOpen:false},
    recharge_printing:{title:'Recharge Printing', sub:'Generate and print recharge cards',      icon:'printer',   cat:'Printing',  route:'recharge-printing.html', order:7, failOpen:false},
    check_result:     {title:'Check Result',      sub:'Check WAEC, NECO, NABTEB and JAMB results', icon:'filecheck', cat:'Education', route:'check-result.html',      order:8, failOpen:true}
  };
  var KEYS=Object.keys(META);
  var DEFAULT_MSG='This service is coming soon. We will notify you when it goes live.';

  var state={rows:{},loaded:false,failed:false,at:0,listeners:[]};

  function client(){
    if(window.__gdSb)return window.__gdSb;
    try{if(typeof sb!=='undefined'&&sb)return sb;}catch(e){}
    return null;
  }
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}

  function load(force){
    if(!force&&state.loaded&&Date.now()-state.at<30000)return Promise.resolve(state);
    var c=client();
    if(!c){state.failed=true;state.loaded=true;state.at=Date.now();return Promise.resolve(state);}
    return c.from('gd_services').select('service_key,title,description,enabled,coming_soon_msg,route,quick_order,sort_order')
      .in('service_key',KEYS).then(function(r){
        if(r.error||!r.data)throw (r.error||new Error('empty'));
        var m={};r.data.forEach(function(x){m[x.service_key]=x;});
        state.rows=m;state.failed=false;
      }).catch(function(e){
        state.failed=true;try{console.warn('[GDServices] config load failed',e&&e.message||e);}catch(_){}
      }).then(function(){state.loaded=true;state.at=Date.now();return state;});
  }

  function info(key){
    var m=META[key]||{},row=state.rows[key];
    var enabled;
    if(row)enabled=row.enabled===true;
    else enabled=state.loaded&&state.failed?!!m.failOpen:false; // unknown row => closed (except Check Result when config is unreachable)
    if(!state.loaded)enabled=!!m.failOpen;   // before config arrives: only the free Check Result looks active
    return {
      key:key,
      enabled:enabled,
      title:(row&&row.title)||m.title||key,
      sub:(row&&row.description)||m.sub||'',
      route:(row&&row.route)||m.route,
      message:(row&&row.coming_soon_msg)||DEFAULT_MSG,
      icon:m.icon,cat:m.cat,
      order:row&&row.quick_order!=null?row.quick_order:m.order
    };
  }

  /* ── Coming Soon notification ── */
  function injectCss(){
    if(document.getElementById('gdSvcCss'))return;
    var s=document.createElement('style');s.id='gdSvcCss';
    s.textContent=
    '.gdSoonOv{position:fixed;inset:0;z-index:100000;display:none;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.6);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);padding:16px}'+
    '.gdSoonOv.show{display:flex}'+
    '@media(min-width:560px){.gdSoonOv{align-items:center}}'+
    '.gdSoonBox{width:100%;max-width:360px;background:var(--gd-surface,#111);color:var(--gd-text,#fff);border:1px solid var(--gd-border,rgba(255,255,255,.14));border-radius:20px;padding:22px 20px 18px;text-align:center;box-shadow:0 24px 60px -20px rgba(0,0,0,.7)}'+
    '.gdSoonIc{width:46px;height:46px;margin:0 auto 12px;display:grid;place-items:center;border-radius:14px;border:1px solid var(--gd-border,rgba(255,255,255,.14))}'+
    '.gdSoonBox h3{margin:0 0 4px;font-size:16px;font-weight:700}'+
    '.gdSoonBox .gdSoonTag{display:inline-block;margin:0 0 10px;padding:2px 9px;border-radius:999px;font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;border:1px solid var(--gd-border,rgba(255,255,255,.2));opacity:.85}'+
    '.gdSoonBox p{margin:0 0 16px;font-size:12.5px;line-height:1.5;opacity:.7}'+
    '.gdSoonBox button{width:100%;height:40px;border-radius:12px;border:0;font-weight:700;font-size:13px;cursor:pointer;background:var(--gd-accent,#fff);color:var(--gd-on-accent,#000)}';
    document.head.appendChild(s);
  }
  var lastFocus=null;
  function ensureModal(){
    var ov=document.getElementById('gdSoonOv');
    if(ov)return ov;
    injectCss();
    ov=document.createElement('div');ov.id='gdSoonOv';ov.className='gdSoonOv';
    ov.innerHTML='<div class="gdSoonBox" role="dialog" aria-modal="true" aria-labelledby="gdSoonT"><div class="gdSoonIc" id="gdSoonIc"></div><span class="gdSoonTag">Coming Soon</span><h3 id="gdSoonT"></h3><p id="gdSoonP"></p><button type="button" id="gdSoonOk">Got it</button></div>';
    document.body.appendChild(ov);
    ov.addEventListener('click',function(e){if(e.target===ov)hideSoon();});
    ov.querySelector('#gdSoonOk').addEventListener('click',hideSoon);
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&ov.classList.contains('show'))hideSoon();});
    return ov;
  }
  function showSoon(key){
    var i=info(key),ov=ensureModal();
    ov.querySelector('#gdSoonIc').innerHTML=svg(i.icon,22);
    ov.querySelector('#gdSoonT').textContent=i.title+' is coming soon';
    ov.querySelector('#gdSoonP').textContent=i.message;
    lastFocus=document.activeElement;
    ov.classList.add('show');
    try{ov.querySelector('#gdSoonOk').focus({preventScroll:true});}catch(e){}
  }
  function hideSoon(){
    var ov=document.getElementById('gdSoonOv');if(ov)ov.classList.remove('show');
    try{if(lastFocus&&lastFocus.focus)lastFocus.focus({preventScroll:true});}catch(e){}
  }

  /* ── Open a service (single entry point for Quick Actions + Services page) ── */
  function open(key){
    var go=function(){
      var i=info(key);
      if(!i.enabled){showSoon(key);return;}
      if(typeof window.gdGoTo==='function')window.gdGoTo(i.route);else window.location.href=i.route;
    };
    // Always re-check the live config at click time, so an admin change applies without a reload.
    load(true).then(function(){render();go();});
  }

  /* ── Rendering: dashboard Quick Actions (new services only; existing 4 untouched) ── */
  function renderQuick(){
    var grid=document.getElementById('gdQuickGrid');if(!grid)return;
    grid.querySelectorAll('[data-gdsvc]').forEach(function(n){n.remove();});
    KEYS.map(info).sort(function(a,b){return a.order-b.order;}).forEach(function(i){
      var b=document.createElement('button');
      b.type='button';b.className='gdCard gdQItem'+(i.enabled?'':' gdSoon');
      b.setAttribute('data-gdsvc',i.key);
      b.setAttribute('aria-label',i.title+(i.enabled?'':' — coming soon'));
      b.innerHTML='<span class="gdIc">'+svg(i.icon,22)+(i.enabled?'':'<i class="gdQBadge">Soon</i>')+'</span><b>'+esc(i.title)+'</b>';
      b.addEventListener('click',function(){open(i.key);});
      grid.appendChild(b);
    });
  }

  /* ── Rendering: existing All Services page (bottom sheet) ── */
  function renderSheet(){
    var grid=document.getElementById('gdSheetGrid');if(!grid)return;
    grid.querySelectorAll('[data-gdsvc]').forEach(function(n){n.remove();});
    KEYS.map(info).sort(function(a,b){return a.order-b.order;}).forEach(function(i){
      var d=document.createElement('div');
      d.className='gdSheetItem'+(i.enabled?' gdSvcLive':' gdSvcSoon');
      d.setAttribute('data-gdsvc',i.key);
      d.setAttribute('data-cat',i.cat);
      d.setAttribute('data-name',(i.title+' '+i.sub).toLowerCase());
      d.innerHTML=(i.enabled?'':'<span class="gdSheetBadge soon">Coming Soon</span>')+
        '<div class="gdSheetIcon">'+svg(i.icon,18)+'</div>'+
        '<div class="gdSheetTextWrap"><div class="gdSheetLbl">'+esc(i.title)+'</div><div class="gdSheetSub">'+esc(i.sub)+'</div></div>';
      d.addEventListener('click',function(){
        if(typeof window.closeMoreSheet==='function')window.closeMoreSheet();
        open(i.key);
      });
      grid.appendChild(d);
    });
  }

  function render(){
    renderQuick();renderSheet();
    state.listeners.forEach(function(f){try{f(state);}catch(e){}});
  }

  function subscribe(){
    var c=client();if(!c||!c.channel||state.sub)return;
    try{
      state.sub=c.channel('gd_services_cfg').on('postgres_changes',{event:'*',schema:'public',table:'gd_services'},function(){load(true).then(render);}).subscribe();
    }catch(e){}
  }

  function init(opts){
    if(opts&&opts.client)window.__gdSb=opts.client;
    injectCss();
    render();                                   // first paint: everything closed (fail-closed) until config arrives
    return load(true).then(function(){render();subscribe();return state;});
  }

  window.GDServices={
    META:META,KEYS:KEYS,icon:svg,esc:esc,
    init:init,load:load,info:info,open:open,render:render,showComingSoon:showSoon,
    onChange:function(f){state.listeners.push(f);},
    isEnabled:function(k){return info(k).enabled;}
  };

  if(!window.__gdSvcNoAuto){
    var go=function(){if(document.getElementById('gdQuickGrid')||document.getElementById('gdSheetGrid'))init();};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',go);else go();
  }
})();
