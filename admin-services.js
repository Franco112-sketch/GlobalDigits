/* Global Digits Admin — SERVICE MANAGEMENT (Betting, Education, Recharge Printing, Check Result)
   Loaded by indexadminpanel.html after its own scripts; reuses the panel's Supabase client (`sb`), aToast() and styles.
   Every write goes through Postgres RLS (public.is_admin()); a save that returns 0 rows is reported as blocked.
   Provider credentials are NEVER entered or shown here — only the NAME of a server-side secret is stored. */
(function(){
'use strict';
var KEYS=['betting','education','recharge_printing','check_result'];
var LABEL={betting:'Betting',education:'Education',recharge_printing:'Recharge Printing',check_result:'Check Result'};
var PAID=['betting','education','recharge_printing'];
var tab='services';
var $=function(id){return document.getElementById(id);};
var E=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});};
var T=function(m){if(typeof aToast==='function')aToast(m);};
var N=function(n){return '₦'+Number(n||0).toLocaleString('en-NG');};
function blocked(r,msg){
  if(r&&r.error){T(r.error.message||'Save failed');return true;}
  if(!r||!r.data||!r.data.length){T(msg||'Save was blocked — nothing was written. Check admin permissions (is_admin RLS policy).');return true;}
  return false;
}
function body(){return $('svcBody');}
function loading(){body().innerHTML='<div class="infoBox"><p>Loading…</p></div>';}
function fail(e,retry){body().innerHTML='<div class="infoBox"><strong>Could not load</strong><p>'+E((e&&e.message)||e)+' — if this is a new install, run <code>sql/gd-services.sql</code> first.</p><button class="btn btnG btnSm" onclick="'+retry+'">Retry</button></div>';}
function sw(id,on,dis){return '<label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer"><input type="checkbox" id="'+id+'"'+(on?' checked':'')+(dis?' disabled':'')+'/> <span>'+(on?'Enabled':'Disabled')+'</span></label>';}

/* ───────────── shell + tabs ───────────── */
window.svcLoad=function(){
  var pg=$('pgSvcmgmt');
  if(!pg.getAttribute('data-ready')){
    pg.setAttribute('data-ready','1');
    pg.innerHTML='<div class="aPgHead"><div><h2>Service Management</h2><p>Activate, price and configure Betting, Education, Recharge Printing and Check Result. Airtime &amp; Data is managed elsewhere and is not affected.</p></div></div>'+
      '<div class="filterBar" id="svcTabs" style="flex-wrap:wrap;gap:6px">'+
      [['services','Services'],['pricing','Pricing &amp; margins'],['providers','Providers'],['catalog','Catalogues'],['orders','Orders'],['stats','Sales']].map(function(t){return '<button class="btn btnG btnSm" data-t="'+t[0]+'">'+t[1]+'</button>';}).join('')+
      '</div><div id="svcBody"></div>';
    $('svcTabs').addEventListener('click',function(e){var b=e.target.closest('[data-t]');if(b)svcTab(b.getAttribute('data-t'));});
  }
  svcTab(tab);
};
function svcTab(t){
  tab=t;
  [].forEach.call($('svcTabs').querySelectorAll('[data-t]'),function(b){b.classList.toggle('btnP',b.getAttribute('data-t')===t);b.classList.toggle('btnG',b.getAttribute('data-t')!==t);});
  ({services:tServices,pricing:tPricing,providers:tProviders,catalog:tCatalog,orders:tOrders,stats:tStats})[t]();
}

/* ───────────── 1. availability ───────────── */
function tServices(){
  loading();
  Promise.all([sb.from('gd_services').select('*'),sb.from('gd_service_providers').select('service_key,enabled')]).then(function(r){
    if(r[0].error)throw r[0].error;
    var rows={};(r[0].data||[]).forEach(function(x){rows[x.service_key]=x;});
    var provOn={};(r[1].data||[]).forEach(function(p){if(p.enabled)provOn[p.service_key]=true;});
    body().innerHTML='<div class="infoBox"><strong>One switch per service</strong><p>The same switch controls the dashboard Quick Actions, the All Services page, the service page, purchase buttons, order creation, wallet deductions and provider requests. Each service is independent — Check Result stays on when Education is off.</p></div>'+
    KEYS.map(function(k){var s=rows[k];
      if(!s)return '<div class="sCard"><div class="sCardTitle">'+LABEL[k]+'</div><p class="infoBox">Not found — run sql/gd-services.sql.</p></div>';
      var paid=PAID.indexOf(k)>-1;
      return '<div class="sCard" style="margin-top:12px"><div class="sCardTitle" style="display:flex;justify-content:space-between;align-items:center;gap:8px">'+LABEL[k]+
        '<span class="badge '+(s.enabled?'active':'pending')+'">'+(s.enabled?'LIVE':'COMING SOON')+'</span></div>'+
        '<div class="fG"><label>Availability</label>'+sw('on_'+k,s.enabled)+'</div>'+
        (paid&&!provOn[k]?'<div class="infoBox"><p>No active provider is configured. If you switch this on, customers can open it but every order is rejected before payment until a provider is enabled.</p></div>':'')+
        '<div class="fG"><label>Coming Soon message</label><textarea class="fI" id="msg_'+k+'" rows="2">'+E(s.coming_soon_msg)+'</textarea></div>'+
        '<button class="btn btnP btnSm" onclick="svcSaveService(\''+k+'\')">Save</button></div>';
    }).join('');
  }).catch(function(e){fail(e,'svcTab(\'services\')');});
}
window.svcTab=svcTab;
window.svcSaveService=function(k){
  var on=$('on_'+k).checked;
  if(on&&PAID.indexOf(k)>-1&&!confirm('Activate '+LABEL[k]+'? Customers will be able to open it. Orders are still rejected until an active provider exists.'))return;
  sb.from('gd_services').update({enabled:on,coming_soon_msg:$('msg_'+k).value.trim()||null,updated_at:new Date().toISOString()}).eq('service_key',k).select().then(function(r){
    if(blocked(r))return;T(LABEL[k]+(on?' is now live':' is now Coming Soon'));tServices();
  });
};

/* ───────────── 2. pricing & margins ───────────── */
function tPricing(){
  loading();
  Promise.all([sb.from('gd_service_pricing').select('*').order('service_key').order('product_key'),sb.from('gd_education_products').select('*').order('exam_body').order('name')]).then(function(rs){
    if(rs[0].error)throw rs[0].error;if(rs[1].error)throw rs[1].error;
    var r={data:rs[0].data},eduP=rs[1].data||[];
    var eduPrice={};(r.data||[]).forEach(function(x){if(x.service_key==='education')eduPrice[String(x.product_key).trim().toLowerCase()]=x;});
    window.__eduRows=eduP.map(function(p){return{p:p,pr:eduPrice[String(p.product_key).trim().toLowerCase()]||null};});
    body().innerHTML=eduCard()+'<div class="sCard" style="margin-top:12px"><div class="sCardTitle">Add / update a price</div>'+
      '<div class="fG"><label>Service</label><select class="fI" id="pr_svc">'+PAID.filter(function(k){return k!=='education';}).map(function(k){return '<option value="'+k+'">'+LABEL[k]+'</option>';}).join('')+'</select></div>'+
      '<div class="fG"><label>Product key</label><input class="fI" id="pr_key" placeholder="waec_checker  |  mtn_100 (network_amount)"/></div>'+
      '<div class="fG"><label>Label</label><input class="fI" id="pr_lbl" placeholder="WAEC Result Checker PIN"/></div>'+
      '<div class="fG"><label>Provider cost (₦)</label><input class="fI" id="pr_cost" inputmode="decimal"/></div>'+
      '<div class="fG"><label>Selling price (₦)</label><input class="fI" id="pr_sell" inputmode="decimal"/></div>'+
      '<div class="fG"><label>Transaction charge / commission</label><div style="display:flex;gap:8px"><select class="fI" id="pr_ct" style="max-width:110px"><option value="flat">Flat ₦</option><option value="percent">Percent %</option></select><input class="fI" id="pr_cv" inputmode="decimal" value="0"/></div></div>'+
      '<button class="btn btnP btnSm" onclick="svcSavePrice()">Save price</button></div>'+
      '<div class="tWrap" style="margin-top:12px"><table class="aTable"><thead><tr><th>Service</th><th>Product</th><th>Cost</th><th>Selling</th><th>Charge</th><th>Margin</th><th>On</th><th></th></tr></thead><tbody>'+
      ((r.data||[]).map(function(p){var m=Number(p.selling_price)-Number(p.cost_price);
        return '<tr><td>'+E(LABEL[p.service_key]||p.service_key)+'</td><td>'+E(p.label)+'<br><small>'+E(p.product_key)+'</small></td><td>'+N(p.cost_price)+'</td><td>'+N(p.selling_price)+'</td><td>'+(p.charge_type==='percent'?E(p.charge_value)+'%':N(p.charge_value))+'</td><td style="color:'+(m<0?'var(--danger)':'inherit')+'">'+N(m)+'</td>'+
          '<td><input type="checkbox" '+(p.enabled?'checked':'')+' onchange="svcPriceToggle(\''+p.id+'\',this.checked)"/></td><td><button class="btn btnD btnSm" onclick="svcPriceDel(\''+p.id+'\')">Delete</button></td></tr>';
      }).join('')||'<tr><td colspan="8" style="text-align:center;padding:18px">No prices configured. Products without a price cannot be bought.</td></tr>')+'</tbody></table></div>';
  }).catch(function(e){fail(e,'svcTab(\'pricing\')');});
}
/* Education: the admin only types prices. The product key comes from the product itself, so nothing is entered by ID. */
function eduCard(){
  var rows=window.__eduRows||[];
  var h='<div class="sCard"><div class="sCardTitle">Education prices (WAEC, NECO, NABTEB)</div>'+
    '<p class="infoBox">Set the price for each result checker PIN and press Save. It goes live on the Education page straight away. No product keys or IDs to enter.</p>';
  if(!rows.length)return h+'<p style="padding:12px 0">No education products found. Add them to the Education products catalogue first.</p></div>';
  h+=rows.map(function(x,i){
    var p=x.p,pr=x.pr,m=pr?Number(pr.selling_price)-Number(pr.cost_price):null;
    var on=pr?!!pr.enabled:true;
    return '<div style="border-top:1px solid var(--border);padding:14px 0">'+
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><strong>'+E(p.exam_body)+' — '+E(p.name)+'</strong>'+
      '<span class="badge '+(pr&&pr.enabled?'active':'pending')+'">'+(pr?(pr.enabled?'Price live':'Price off'):'No price yet')+'</span></div>'+
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-top:10px">'+
        '<div class="fG" style="margin:0"><label>Provider cost (₦)</label><input class="fI" id="ed_cost_'+i+'" inputmode="decimal" value="'+E(pr?pr.cost_price:'')+'" placeholder="0"/></div>'+
        '<div class="fG" style="margin:0"><label>Selling price (₦)</label><input class="fI" id="ed_sell_'+i+'" inputmode="decimal" value="'+E(pr?pr.selling_price:'')+'" placeholder="e.g. 3500"/></div>'+
        '<div class="fG" style="margin:0"><label>Charge</label><div style="display:flex;gap:6px"><select class="fI" id="ed_ct_'+i+'" style="max-width:84px"><option value="flat"'+(pr&&pr.charge_type==='percent'?'':' selected')+'>₦</option><option value="percent"'+(pr&&pr.charge_type==='percent'?' selected':'')+'>%</option></select><input class="fI" id="ed_cv_'+i+'" inputmode="decimal" value="'+E(pr?pr.charge_value:0)+'"/></div></div>'+
      '</div>'+
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:10px"><label><input type="checkbox" id="ed_on_'+i+'"'+(on?' checked':'')+'/> Available for sale</label>'+
      '<span style="font-size:12px;color:'+(m!=null&&m<0?'var(--danger)':'inherit')+'">'+(m==null?'':'Margin: '+N(m))+'</span>'+
      '<button class="btn btnP btnSm" onclick="svcSaveEduPrice('+i+')">Save price</button></div></div>';
  }).join('');
  return h+'</div>';
}
window.svcSaveEduPrice=function(i){
  var x=(window.__eduRows||[])[i];if(!x)return;
  var cost=Number($('ed_cost_'+i).value||0),sell=Number($('ed_sell_'+i).value),cv=Number($('ed_cv_'+i).value||0);
  if(!isFinite(cost)||cost<0||!isFinite(cv)||cv<0){T('Enter valid numbers');return;}
  if(!(sell>0)){T('Enter a selling price above 0');return;}
  if(sell<cost&&!confirm('Selling price is below cost — you will lose money on every sale. Save anyway?'))return;
  var row={service_key:'education',product_key:x.p.product_key,label:x.p.name,cost_price:cost,selling_price:sell,charge_type:$('ed_ct_'+i).value,charge_value:cv,enabled:$('ed_on_'+i).checked,updated_at:new Date().toISOString()};
  sb.from('gd_service_pricing').upsert(row,{onConflict:'service_key,product_key'}).select().then(function(r){if(blocked(r))return;T(x.p.name+' price saved');tPricing();});
};
window.svcSavePrice=function(){
  var row={service_key:$('pr_svc').value,product_key:$('pr_key').value.trim(),label:$('pr_lbl').value.trim(),cost_price:Number($('pr_cost').value),selling_price:Number($('pr_sell').value),charge_type:$('pr_ct').value,charge_value:Number($('pr_cv').value||0),updated_at:new Date().toISOString()};
  if(!row.product_key||!row.label||!isFinite(row.cost_price)||!isFinite(row.selling_price)||row.selling_price<=0){T('Fill product key, label, cost and a selling price above 0');return;}
  if(row.selling_price<row.cost_price&&!confirm('Selling price is below cost — you will lose money on every sale. Save anyway?'))return;
  sb.from('gd_service_pricing').upsert(row,{onConflict:'service_key,product_key'}).select().then(function(r){if(blocked(r))return;T('Price saved');tPricing();});
};
window.svcPriceToggle=function(id,on){sb.from('gd_service_pricing').update({enabled:on}).eq('id',id).select().then(function(r){if(blocked(r))return;T(on?'Enabled':'Disabled');});};
window.svcPriceDel=function(id){if(!confirm('Delete this price? The product can no longer be bought.'))return;sb.from('gd_service_pricing').delete().eq('id',id).select().then(function(r){if(blocked(r))return;tPricing();});};

/* ───────────── 3. providers (no secrets here) ───────────── */
function tProviders(){
  loading();
  sb.from('gd_service_providers').select('*').order('service_key').then(function(r){
    if(r.error)throw r.error;
    body().innerHTML='<div class="infoBox"><strong>Credentials are never entered here</strong><p>Store an API key as a Supabase secret (<code>supabase secrets set EDU_PROVIDER_KEY=…</code>) and type only its <em>name</em> below. A provider only works if its adapter exists in the <code>gd-service-order</code> function.</p></div>'+
      '<div class="sCard" style="margin-top:12px"><div class="sCardTitle">Add provider</div>'+
      '<div class="fG"><label>Service</label><select class="fI" id="pv_svc">'+PAID.map(function(k){return '<option value="'+k+'">'+LABEL[k]+'</option>';}).join('')+'</select></div>'+
      '<div class="fG"><label>Provider name (must match its adapter)</label><input class="fI" id="pv_name"/></div>'+
      '<div class="fG"><label>API base URL</label><input class="fI" id="pv_url" type="url" placeholder="https://"/></div>'+
      '<div class="fG"><label>Secret name</label><input class="fI" id="pv_sec" placeholder="EDU_PROVIDER_KEY"/></div>'+
      '<button class="btn btnP btnSm" onclick="svcAddProvider()">Add provider</button></div>'+
      '<div class="tWrap" style="margin-top:12px"><table class="aTable"><thead><tr><th>Service</th><th>Provider</th><th>Secret</th><th>Last status</th><th>Active</th><th></th></tr></thead><tbody>'+
      ((r.data||[]).map(function(p){return '<tr><td>'+E(LABEL[p.service_key]||p.service_key)+'</td><td>'+E(p.name)+'<br><small>'+E(p.base_url||'')+'</small></td><td>'+E(p.secret_name||'—')+'</td><td>'+E(p.last_status||'—')+'</td><td><input type="checkbox" '+(p.enabled?'checked':'')+' onchange="svcProvToggle(\''+p.id+'\',this.checked)"/></td><td><button class="btn btnD btnSm" onclick="svcProvDel(\''+p.id+'\')">Remove</button></td></tr>';}).join('')||'<tr><td colspan="6" style="text-align:center;padding:18px">No providers yet.</td></tr>')+'</tbody></table></div>';
  }).catch(function(e){fail(e,'svcTab(\'providers\')');});
}
window.svcAddProvider=function(){
  var u=$('pv_url').value.trim();if(u&&!/^https:\/\//i.test(u)){T('Base URL must start with https://');return;}
  var row={service_key:$('pv_svc').value,name:$('pv_name').value.trim(),base_url:u||null,secret_name:$('pv_sec').value.trim()||null,enabled:false};
  if(!row.name){T('Enter the provider name');return;}
  sb.from('gd_service_providers').insert(row).select().then(function(r){if(blocked(r))return;T('Provider added (inactive)');tProviders();});
};
window.svcProvToggle=function(id,on){sb.from('gd_service_providers').update({enabled:on}).eq('id',id).select().then(function(r){if(blocked(r))return;T(on?'Provider active':'Provider paused');});};
window.svcProvDel=function(id){if(!confirm('Remove this provider?'))return;sb.from('gd_service_providers').delete().eq('id',id).select().then(function(r){if(blocked(r))return;tProviders();});};

/* ───────────── 4. catalogues: exam bodies + official portals, betting, networks, products ───────────── */
function tCatalog(){
  loading();
  Promise.all([sb.from('gd_exam_bodies').select('*').order('sort_order'),sb.from('gd_betting_platforms').select('*').order('sort_order'),sb.from('gd_recharge_networks').select('*').order('sort_order'),sb.from('gd_recharge_denominations').select('*').order('amount'),sb.from('gd_education_products').select('*').order('exam_body')]).then(function(r){
    for(var i=0;i<r.length;i++)if(r[i].error)throw r[i].error;
    var eb=r[0].data,bp=r[1].data,nw=r[2].data,dn=r[3].data,ep=r[4].data;
    body().innerHTML=
    '<div class="sCard"><div class="sCardTitle">Examination bodies &amp; official result portals</div><p class="infoBox">Portal links must be the examination body’s own official website (https only). Check Result opens exactly this address.</p>'+
    eb.map(function(b){return '<div style="border-top:1px solid var(--border);padding:12px 0"><div style="display:flex;justify-content:space-between;align-items:center"><strong>'+E(b.code)+' — '+E(b.name)+'</strong>'+sw('eb_on_'+b.code,b.enabled)+'</div>'+
      '<div class="fG"><label>Official portal URL</label><input class="fI" id="eb_url_'+b.code+'" value="'+E(b.portal_url)+'"/></div>'+
      '<div class="fG"><label>Instructions (one step per line)</label><textarea class="fI" id="eb_ins_'+b.code+'" rows="4">'+E((b.instructions||[]).join('\n'))+'</textarea></div>'+
      '<div class="fG"><label>Note shown to customers</label><input class="fI" id="eb_note_'+b.code+'" value="'+E(b.note||'')+'"/></div>'+
      '<div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:8px"><label><input type="checkbox" id="eb_pin_'+b.code+'" '+(b.needs_pin?'checked':'')+'/> PIN field</label><label><input type="checkbox" id="eb_ser_'+b.code+'" '+(b.needs_serial?'checked':'')+'/> Serial field</label></div>'+
      '<button class="btn btnP btnSm" onclick="svcSaveBody(\''+b.code+'\')">Save '+E(b.code)+'</button></div>';}).join('')+'</div>'+

    '<div class="sCard" style="margin-top:12px"><div class="sCardTitle">Betting platforms</div><div class="tWrap"><table class="aTable"><thead><tr><th>Platform</th><th>Min</th><th>Max</th><th>Charge</th><th>On</th><th></th></tr></thead><tbody>'+
    bp.map(function(p){return '<tr><td>'+E(p.name)+'</td><td><input class="fI" style="width:90px" id="bp_min_'+p.code+'" value="'+E(p.min_amount)+'"/></td><td><input class="fI" style="width:100px" id="bp_max_'+p.code+'" value="'+E(p.max_amount)+'"/></td><td><div style="display:flex;gap:4px"><select class="fI" id="bp_ct_'+p.code+'" style="width:80px"><option value="flat"'+(p.charge_type==='flat'?' selected':'')+'>₦</option><option value="percent"'+(p.charge_type==='percent'?' selected':'')+'>%</option></select><input class="fI" style="width:70px" id="bp_cv_'+p.code+'" value="'+E(p.charge_value)+'"/></div></td><td><input type="checkbox" id="bp_on_'+p.code+'" '+(p.enabled?'checked':'')+'/></td><td><button class="btn btnP btnSm" onclick="svcSaveBet(\''+p.code+'\')">Save</button></td></tr>';}).join('')+'</tbody></table></div>'+
    '<div class="fG" style="margin-top:10px"><label>Add platform</label><div style="display:flex;gap:6px"><input class="fI" id="bp_new_code" placeholder="code e.g. nairabet"/><input class="fI" id="bp_new_name" placeholder="Name"/><button class="btn btnP btnSm" onclick="svcAddBet()">Add</button></div></div></div>'+

    '<div class="sCard" style="margin-top:12px"><div class="sCardTitle">Recharge networks &amp; denominations</div>'+
    nw.map(function(n){var ds=dn.filter(function(d){return d.network_code===n.code;});
      return '<div style="border-top:1px solid var(--border);padding:10px 0"><div style="display:flex;justify-content:space-between;align-items:center"><strong>'+E(n.name)+'</strong><label><input type="checkbox" '+(n.enabled?'checked':'')+' onchange="svcNetToggle(\''+n.code+'\',this.checked)"/> Enabled</label></div>'+
        '<div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0">'+ds.map(function(d){return '<span class="badge '+(d.enabled?'active':'pending')+'" style="cursor:pointer" onclick="svcDenToggle(\''+d.id+'\','+(!d.enabled)+')" title="Tap to '+(d.enabled?'disable':'enable')+'">'+N(d.amount)+'</span><button class="btn btnD btnSm" style="padding:1px 6px!important" onclick="svcDenDel(\''+d.id+'\')">×</button>';}).join('')+'</div>'+
        '<div style="display:flex;gap:6px"><input class="fI" id="dn_new_'+n.code+'" inputmode="numeric" placeholder="New amount" style="max-width:130px"/><button class="btn btnG btnSm" onclick="svcAddDen(\''+n.code+'\')">Add denomination</button></div></div>';}).join('')+'</div>'+

    '<div class="sCard" style="margin-top:12px"><div class="sCardTitle">Education products</div><div class="tWrap"><table class="aTable"><thead><tr><th>Body</th><th>Product</th><th>Year</th><th>On</th></tr></thead><tbody>'+
    ep.map(function(p){return '<tr><td>'+E(p.exam_body)+'</td><td>'+E(p.name)+'<br><small>'+E(p.product_key)+'</small></td><td><input class="fI" style="width:80px" value="'+E(p.exam_year||'')+'" placeholder="—" onchange="svcProdYear(\''+p.id+'\',this.value)"/></td><td><input type="checkbox" '+(p.enabled?'checked':'')+' onchange="svcProdToggle(\''+p.id+'\',this.checked)"/></td></tr>';}).join('')+'</tbody></table></div></div>';
  }).catch(function(e){fail(e,'svcTab(\'catalog\')');});
}
window.svcSaveBody=function(c){
  var url=$('eb_url_'+c).value.trim();
  if(!/^https:\/\//i.test(url)){T('Portal URL must be an https:// address');return;}
  sb.from('gd_exam_bodies').update({portal_url:url,instructions:$('eb_ins_'+c).value.split('\n').map(function(x){return x.trim();}).filter(Boolean),note:$('eb_note_'+c).value.trim()||null,needs_pin:$('eb_pin_'+c).checked,needs_serial:$('eb_ser_'+c).checked,enabled:$('eb_on_'+c).checked,updated_at:new Date().toISOString()}).eq('code',c).select().then(function(r){if(blocked(r))return;T(c+' saved');});
};
window.svcSaveBet=function(c){
  sb.from('gd_betting_platforms').update({min_amount:Number($('bp_min_'+c).value),max_amount:Number($('bp_max_'+c).value),charge_type:$('bp_ct_'+c).value,charge_value:Number($('bp_cv_'+c).value||0),enabled:$('bp_on_'+c).checked}).eq('code',c).select().then(function(r){if(blocked(r))return;T('Saved');});
};
window.svcAddBet=function(){var c=$('bp_new_code').value.trim().toLowerCase().replace(/[^a-z0-9]/g,''),n=$('bp_new_name').value.trim();if(!c||!n){T('Enter a code and name');return;}sb.from('gd_betting_platforms').insert({code:c,name:n,sort_order:100}).select().then(function(r){if(blocked(r))return;tCatalog();});};
window.svcNetToggle=function(c,on){sb.from('gd_recharge_networks').update({enabled:on}).eq('code',c).select().then(function(r){blocked(r);});};
window.svcDenToggle=function(id,on){sb.from('gd_recharge_denominations').update({enabled:on}).eq('id',id).select().then(function(r){if(blocked(r))return;tCatalog();});};
window.svcDenDel=function(id){sb.from('gd_recharge_denominations').delete().eq('id',id).select().then(function(r){if(blocked(r))return;tCatalog();});};
window.svcAddDen=function(c){var a=Number($('dn_new_'+c).value);if(!(a>0)){T('Enter an amount');return;}sb.from('gd_recharge_denominations').insert({network_code:c,amount:a}).select().then(function(r){if(blocked(r))return;tCatalog();});};
window.svcProdToggle=function(id,on){sb.from('gd_education_products').update({enabled:on}).eq('id',id).select().then(function(r){blocked(r);});};
window.svcProdYear=function(id,v){var y=v.trim()===''?null:parseInt(v,10);if(v.trim()!==''&&!(y>=2000&&y<=2100)){T('Enter a valid year');return;}sb.from('gd_education_products').update({exam_year:y}).eq('id',id).select().then(function(r){blocked(r);});};

/* ───────────── 5. orders / transactions / provider responses / refunds ───────────── */
function tOrders(){
  loading();
  body().innerHTML='<div class="filterBar"><select class="fI" id="od_svc" style="max-width:170px"><option value="">All services</option>'+PAID.map(function(k){return '<option value="'+k+'">'+LABEL[k]+'</option>';}).join('')+'</select><select class="fI" id="od_st" style="max-width:150px"><option value="">All statuses</option><option>pending</option><option>processing</option><option>success</option><option>failed</option><option>refunded</option></select><button class="btn btnG btnSm" onclick="svcOrdersLoad()">Refresh</button></div><div id="od_list"><div class="infoBox"><p>Loading…</p></div></div>';
  $('od_svc').onchange=$('od_st').onchange=svcOrdersLoad;svcOrdersLoad();
}
window.svcOrdersLoad=function(){
  var q=sb.from('gd_service_orders').select('*').order('created_at',{ascending:false}).limit(100);
  if($('od_svc').value)q=q.eq('service_key',$('od_svc').value);if($('od_st').value)q=q.eq('status',$('od_st').value);
  q.then(function(r){
    var el=$('od_list');
    if(r.error){el.innerHTML='<div class="infoBox"><p>'+E(r.error.message)+'</p></div>';return;}
    window.__svcOrders=r.data||[];
    el.innerHTML='<div class="tWrap"><table class="aTable"><thead><tr><th>Reference</th><th>Service</th><th>Customer</th><th>Amount</th><th>Status</th><th>Date</th><th></th></tr></thead><tbody>'+
      (window.__svcOrders.map(function(o,i){return '<tr><td>'+E(o.reference)+'</td><td>'+E(LABEL[o.service_key]||o.service_key)+'</td><td><small>'+E(String(o.user_id).slice(0,8))+'…</small></td><td>'+N(Number(o.amount)+Number(o.charge))+'</td><td><span class="badge '+E(o.status==='success'?'completed':o.status)+'">'+E(o.status)+'</span></td><td>'+E(new Date(o.created_at).toLocaleString('en-NG'))+'</td><td><button class="btn btnG btnSm" onclick="svcOrderView('+i+')">View</button></td></tr>';}).join('')||'<tr><td colspan="7" style="text-align:center;padding:18px">No orders yet.</td></tr>')+'</tbody></table></div><div id="od_detail"></div>';
  });
};
window.svcOrderView=function(i){
  var o=window.__svcOrders[i];
  $('od_detail').innerHTML='<div class="sCard" style="margin-top:12px"><div class="sCardTitle">'+E(o.reference)+'</div><p>Status: <strong>'+E(o.status)+'</strong>'+(o.failure_reason?' — '+E(o.failure_reason):'')+'</p><p>Provider ref: '+E(o.provider_ref||'—')+'</p><p>Details</p><pre style="white-space:pre-wrap;font-size:11px">'+E(JSON.stringify(o.details||{},null,2))+'</pre><p>Provider response</p><pre style="white-space:pre-wrap;font-size:11px;max-height:220px;overflow:auto">'+E(o.provider_response?JSON.stringify(o.provider_response,null,2):'—')+'</pre>'+
    (o.status==='failed'&&o.wallet_debit_ref?'<button class="btn btnD btnSm" onclick="svcRefund(\''+o.id+'\')">Refund '+N(Number(o.amount)+Number(o.charge))+' to wallet</button>':'')+'</div>';
  $('od_detail').scrollIntoView({behavior:'smooth'});
};
window.svcRefund=function(id){
  if(!confirm('Refund this failed order to the customer’s wallet? This cannot be repeated.'))return;
  sb.rpc('gd_admin_refund_order',{p_order_id:id}).then(function(r){if(r.error){T(r.error.message);return;}T('Refunded');svcOrdersLoad();});
};

/* ───────────── 6. sales & revenue ───────────── */
function tStats(){
  loading();
  Promise.all([sb.rpc('gd_admin_service_stats'),sb.from('gd_result_checks').select('id',{count:'exact',head:true})]).then(function(r){
    if(r[0].error)throw r[0].error;
    var rows={};(r[0].data||[]).forEach(function(x){rows[x.service_key]=x;});
    body().innerHTML='<div class="tWrap"><table class="aTable"><thead><tr><th>Service</th><th>Orders</th><th>Successful</th><th>Pending</th><th>Failed / refunded</th><th>Revenue</th></tr></thead><tbody>'+
      PAID.map(function(k){var s=rows[k]||{};return '<tr><td>'+LABEL[k]+'</td><td>'+(s.orders||0)+'</td><td>'+(s.success||0)+'</td><td>'+(s.pending||0)+'</td><td>'+(s.failed||0)+'</td><td>'+N(s.revenue||0)+'</td></tr>';}).join('')+
      '<tr><td>Check Result</td><td colspan="4">'+(r[1].count!=null?r[1].count+' official-portal redirects':'—')+'</td><td>Free (no charge)</td></tr></tbody></table></div>'+
      '<div class="infoBox" style="margin-top:12px"><p>Revenue counts successful orders only (amount + transaction charge). Provider cost and margin per product are in Pricing &amp; margins.</p></div>';
  }).catch(function(e){fail(e,'svcTab(\'stats\')');});
}
})();
