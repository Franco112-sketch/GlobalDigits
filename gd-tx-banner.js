/* ════════════════════════════════════════════════════════════════════════════
   GLOBAL DIGITS — RECENT TRANSACTION BANNER  (gd-tx-banner.js)
   A compact OPay-style carousel under the wallet card. It reuses what already exists:
     • the same `transactions` table the Activity list reads (filtered to the signed-in user)
     • the same sign-in state (`currentUser`) and Supabase client (`sb`)
     • the same live refresh: the dashboard's existing `tx_ch` realtime channel calls
       refreshDashboard() whenever a transaction is created or its status changes — this file
       wraps that function, so the banner updates with no extra table, channel or polling.
     • the same formatters (gdFmtMoney, gdEsc, cap) and the existing history page.
   Nothing is hardcoded or sampled: with no transactions (or on an error) the banner stays hidden.
   ════════════════════════════════════════════════════════════════════════════ */
(function(){
'use strict';
if(window.gdTxBannerLoad)return;

var HISTORY='transaction-history.html';
var LIMIT=5;
var seq=0,rows=[];

var css=
'.gdTxBn{order:2;min-width:0;}'+
'.gdTxBn.hidden{display:none!important;}'+
'.gdTxBnTrack{display:flex;gap:8px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;border-radius:16px;}'+
'.gdTxBnTrack::-webkit-scrollbar{display:none}'+
'.gdTxSl{flex:0 0 100%;scroll-snap-align:start;display:flex;align-items:center;gap:11px;min-width:0;width:100%;padding:11px 12px;text-align:left;cursor:pointer;'+
  'background:var(--gd-surface);border:1px solid var(--gd-border);border-radius:16px;color:var(--gd-text);-webkit-tap-highlight-color:transparent;transition:border-color .15s,transform .15s;}'+
'@media (hover:hover){.gdTxSl:hover{border-color:var(--gd-border-strong,var(--gd-border));}}'+
'.gdTxSl:active{transform:scale(.99);}'+
'.gdTxSl:focus-visible{outline:2px solid var(--gd-text);outline-offset:2px;}'+
'.gdTxIc{flex:0 0 auto;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;}'+
'.gdTxIc.ok{background:rgba(62,207,122,.14);color:var(--gd-ok,#3ecf7a);}'+
'.gdTxIc.wait{background:rgba(230,162,60,.14);color:var(--gd-warn,#e6a23c);}'+
'.gdTxIc.bad{background:rgba(240,98,95,.14);color:var(--gd-err,#f0625f);}'+
'.gdTxIc.neutral{background:var(--gd-surface-2);color:var(--gd-text-2);}'+
'.gdTxMid{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;}'+
'.gdTxTtl{font-size:12.5px;font-weight:600;line-height:1.25;color:var(--gd-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}'+
'.gdTxSub{display:flex;align-items:baseline;gap:7px;min-width:0;font-size:11px;line-height:1.2;}'+
'.gdTxAmt{font-weight:700;font-size:12.5px;color:var(--gd-text);white-space:nowrap;}'+
'.gdTxSt{font-weight:600;white-space:nowrap;}'+
'.gdTxSt.ok{color:var(--gd-ok,#3ecf7a);}.gdTxSt.wait{color:var(--gd-warn,#e6a23c);}.gdTxSt.bad{color:var(--gd-err,#f0625f);}.gdTxSt.neutral{color:var(--gd-text-2);}'+
'.gdTxGo{flex:0 0 auto;display:inline-flex;align-items:center;gap:2px;font-size:11.5px;font-weight:600;color:var(--gd-text-2);white-space:nowrap;}'+
'.gdTxDots{display:flex;justify-content:center;gap:5px;margin-top:7px;}'+
'.gdTxDots i{width:5px;height:5px;border-radius:50%;background:var(--gd-border-strong,var(--gd-border));transition:width .2s,background .2s;cursor:pointer;}'+
'.gdTxDots i.on{width:14px;border-radius:3px;background:var(--gd-text-2);}'+
'@media (prefers-reduced-motion:reduce){.gdTxSl,.gdTxDots i{transition:none}}'+
'@container gd (min-width:680px){.gdTxBn{grid-column:1/-1;}}'+
'@container gd (min-width:1000px){.gdTxBn{grid-column:1;}}';

function el(id){return document.getElementById(id);}
function esc(s){return typeof gdEsc==='function'?gdEsc(s):String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function capf(s){return typeof cap==='function'?cap(s):(s?s.charAt(0).toUpperCase()+s.slice(1):s);}

/* status -> kind + label (same buckets the Activity list uses) */
function kind(s){
  var k=String(s||'').toLowerCase();
  if(/^(completed|complete|success|successful|paid|approved|done|delivered)$/.test(k))return 'ok';
  if(/^(pending|processing|in[_ ]progress|awaiting|queued)/.test(k))return 'wait';
  if(/(fail|cancel|reject|declin|error|expired|refund)/.test(k))return 'bad';
  return 'neutral';
}
function label(s,kd){
  if(kd==='ok')return 'Successful';
  if(kd==='wait')return 'Pending';
  if(kd==='bad')return /refund/i.test(s)?'Refunded':/cancel/i.test(s)?'Cancelled':'Failed';
  return s?capf(String(s).replace(/_/g,' ')):'';
}
var SVG={
  ok:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 12.5 10 17.5 19 7.5"/></svg>',
  wait:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>',
  bad:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>',
  neutral:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><circle cx="12" cy="12" r="1"/><circle cx="6" cy="12" r="1"/><circle cx="18" cy="12" r="1"/></svg>'
};
var ARROW='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 6 15 12 9 18"/></svg>';

function money(tx){
  var n=Math.abs(+tx.amount||0);
  return typeof gdFmtMoney==='function'?gdFmtMoney(n,tx):'\u20a6'+n.toLocaleString();
}
function slide(tx,i){
  var kd=kind(tx.status);
  var inc=tx.direction==='cr';
  var title=tx.title||capf(tx.category||'Transaction');
  var sign=inc?'+':'\u2212';
  var st=label(tx.status,kd);
  return '<button type="button" class="gdTxSl" data-i="'+i+'" aria-label="'+esc(title+', '+(inc?'received ':'')+money(tx)+', '+st+'. Open transactions')+'">'+
    '<span class="gdTxIc '+kd+'" aria-hidden="true">'+SVG[kd]+'</span>'+
    '<span class="gdTxMid"><span class="gdTxTtl">'+esc(title)+'</span>'+
      '<span class="gdTxSub"><span class="gdTxAmt">'+sign+esc(money(tx))+'</span>'+(st?'<span class="gdTxSt '+kd+'">'+esc(st)+'</span>':'')+'</span></span>'+
    '<span class="gdTxGo">Transactions '+ARROW+'</span></button>';
}

function ensure(){
  var bn=el('gdTxBn');if(!bn)return null;
  if(!el('gdTxBnCss')){var s=document.createElement('style');s.id='gdTxBnCss';s.textContent=css;document.head.appendChild(s);}
  if(!bn.getAttribute('data-ready')){
    bn.setAttribute('data-ready','1');
    bn.innerHTML='<div class="gdTxBnTrack" id="gdTxBnTrack"></div><div class="gdTxDots" id="gdTxDots" aria-hidden="true"></div>';
    var track=el('gdTxBnTrack');
    track.addEventListener('click',function(e){
      if(e.target.closest('.gdTxSl')){
        if(typeof gdGoTo==='function')gdGoTo(HISTORY);else location.href=HISTORY;   // existing transaction history page
      }
    });
    var raf=0;
    track.addEventListener('scroll',function(){
      if(raf)return;raf=requestAnimationFrame(function(){raf=0;
        var w=track.clientWidth||1,i=Math.round(track.scrollLeft/(w+8));mark(i);});
    },{passive:true});
    el('gdTxDots').addEventListener('click',function(e){
      var d=e.target.closest('i');if(!d)return;
      track.scrollTo({left:(track.clientWidth+8)*(+d.getAttribute('data-i')),behavior:'smooth'});
    });
    el('gdTxDots').style.pointerEvents='auto';
  }
  return bn;
}
function mark(i){
  var d=el('gdTxDots');if(!d)return;
  [].forEach.call(d.children,function(x,k){x.classList.toggle('on',k===i);});
}
function hide(){var bn=el('gdTxBn');if(bn)bn.classList.add('hidden');}

function render(){
  var bn=ensure();if(!bn)return;
  if(!rows.length){hide();return;}                       // never show placeholder content
  el('gdTxBnTrack').innerHTML=rows.map(slide).join('');
  el('gdTxDots').innerHTML=rows.map(function(_,i){return '<i data-i="'+i+'" class="'+(i===0?'on':'')+'"></i>';}).join('');
  el('gdTxBnTrack').scrollLeft=0;
  bn.classList.remove('hidden');
}

/* Latest first, only the signed-in user's rows (RLS enforces it server-side as well). */
window.gdTxBannerLoad=function(){
  var uid=(typeof currentUser!=='undefined'&&currentUser&&currentUser.id)||null;
  if(!uid||typeof sb==='undefined'){rows=[];hide();return Promise.resolve();}   // signed out: drop anything cached
  var mine=++seq;
  return sb.from('transactions').select('*').eq('user_id',uid).order('created_at',{ascending:false}).limit(LIMIT)
    .then(function(r){
      if(mine!==seq)return;                               // a newer load superseded this one
      if(r.error){console.warn('gdTxBanner:',r.error.message);if(!rows.length)hide();return;}
      rows=(r.data||[]).filter(function(t){return t&&t.user_id===uid;});
      render();
    },function(e){if(mine===seq&&!rows.length)hide();});
};

/* Ride on the dashboard's existing refresh (its tx_ch realtime channel already calls it on every
   transaction insert/update), so no second subscription or table is needed. */
function hook(){
  if(typeof window.refreshDashboard==='function'&&!window.refreshDashboard.__txbn){
    var orig=window.refreshDashboard;
    var w=function(){var r=orig.apply(this,arguments);try{window.gdTxBannerLoad();}catch(e){}return r;};
    w.__txbn=true;window.refreshDashboard=w;
  }
}
hook();
document.addEventListener('visibilitychange',function(){if(!document.hidden)try{window.gdTxBannerLoad();}catch(e){}});
window.addEventListener('gd:txbanner:reset',function(){rows=[];seq++;hide();});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){hook();window.gdTxBannerLoad();});
else setTimeout(function(){hook();window.gdTxBannerLoad();},0);
})();
