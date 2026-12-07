/* Global Digits — shared bootstrap for the paid new-service pages (Betting, Education, Recharge Printing).
   - signs the customer in (redirects to index.html if there is no session)
   - reads availability from the central config (GDServices) and shows Coming Soon when disabled
   - the ONLY way a page talks to a provider is the server function `gd-service-order`; the browser never
     holds provider credentials and never deducts wallet funds itself. */
(function(){
'use strict';
var SUPA_URL='https://pzronmbvusjwrcizxwef.supabase.co',SUPA_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InB6cm9ubWJ2dXNqd3JjaXp4d2VmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzkwNTE0MjUsImV4cCI6MjA5NDYyNzQyNX0.v6bz5YeLWKzRN4g09QYTY0x-ur5KGfeXupglKfTVKwA';
window.__gdSvcNoAuto=true;
var $=function(id){return document.getElementById(id);};

var P=window.GDPage={
  sb:null,uid:null,$:$,esc:function(s){return GDServices.esc(s);},
  toast:function(m){var t=$('toast');if(!t)return;t.textContent=m;t.classList.add('show');clearTimeout(P._t);P._t=setTimeout(function(){t.classList.remove('show');},2000);},
  copy:function(text){
    if(!text){P.toast('Nothing to copy');return;}
    var ok=function(){P.toast('Copied');};
    var fb=function(){try{var ta=document.createElement('textarea');ta.value=text;ta.setAttribute('readonly','');ta.style.cssText='position:fixed;opacity:0';document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove();ok();}catch(e){P.toast('Copy failed');}};
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(ok,fb);else fb();
  },
  money:function(n){return '₦'+Number(n||0).toLocaleString('en-NG',{minimumFractionDigits:0,maximumFractionDigits:2});},
  date:function(d){try{return new Date(d).toLocaleString('en-NG',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});}catch(e){return '';}},
  err:function(el,title,msg,retry){
    el.innerHTML='<div class="svcErr"><b>'+P.esc(title)+'</b>'+P.esc(msg)+(retry?'<div style="margin-top:12px"><button class="svcBtn" type="button" data-retry>Try again</button></div>':'')+'</div>';
    var b=el.querySelector('[data-retry]');if(b)b.onclick=retry;
  },
  /* One server call for every paid action. The server re-checks the service switch, the provider, the price and
     the wallet before anything happens; a disabled service can never reach a provider or the wallet. */
  call:function(service,action,payload){
    var idem=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():String(Date.now())+Math.random().toString(16).slice(2);
    return P.sb.functions.invoke('gd-service-order',{body:{service:service,action:action,idempotency_key:(payload&&payload.idempotency_key)||idem,payload:payload||{}}})
      .then(function(r){
        if(r.error){
          var ctx=r.error.context;
          if(ctx&&ctx.json)return ctx.json().then(function(j){return {ok:false,code:j&&j.code,message:(j&&j.message)||r.error.message};},function(){return {ok:false,message:r.error.message};});
          return {ok:false,message:r.error.message||'Request failed'};
        }
        return r.data||{ok:false,message:'Empty response'};
      });
  },
  statusPill:function(s){return '<span class="svcPill '+P.esc(s)+'">'+P.esc(s)+'</span>';},
  /* boot(serviceKey, onReady) */
  boot:function(key,onReady){
    var back=$('backBtn');if(back)back.onclick=function(){if(history.length>1&&document.referrer)history.back();else location.href='index.html';};
    if(!window.supabase||!window.supabase.createClient){document.getElementById('app').innerHTML='<div class="svcErr"><b>Couldn’t load the page</b>A required script did not load. Refresh and try again.</div>';return;}
    P.sb=window.supabase.createClient(SUPA_URL,SUPA_KEY);
    GDServices.init({client:P.sb}).then(function(){
      var i=GDServices.info(key);
      if(!i.enabled){
        $('app').classList.add('hidden');
        var g=$('gate');
        g.querySelector('.ic').innerHTML=GDServices.icon(i.icon,24);
        g.querySelector('h2').textContent=i.title+' is coming soon';
        g.querySelector('p').textContent=i.message;
        g.classList.remove('hidden');
        var tag=$('liveTag');if(tag){tag.textContent='Coming Soon';tag.classList.remove('live');}
        return;                                            // nothing else is loaded: no catalogue, no orders, no provider calls
      }
      return P.sb.auth.getSession().then(function(s){
        var ses=s&&s.data&&s.data.session;
        if(!ses){location.href='index.html';return;}
        P.uid=ses.user.id;
        onReady(P);
      });
    });
  }
};
})();
