/* Global Digits · Live Boost Tracker · ADMIN module
   Drop into indexadminpanel.html:  <div id="gdAdminTracking"></div>  then  GDAdminTracking.mount(el, sb)
   All writes go through SECURITY DEFINER RPCs that re-check gd_is_admin() and write an audit row. */
(function (w) {
  'use strict';
  var sb, el, st = { q: '', status: 'all', rows: [], health: [], detail: null, busy: false };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function n(v) { return v == null ? '\u2014' : Number(v).toLocaleString(); }
  function ago(i) { if (!i) return 'never'; var s = (Date.now() - new Date(i)) / 1000; return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : Math.floor(s / 86400) + 'd ago'; }
  var STATUSES = ['all', 'initializing', 'tracking', 'processing', 'completed', 'partially_delivered', 'unavailable', 'failed'];

  async function load() {
    var a = await sb.rpc('gd_tracker_admin_list', { p_search: st.q || null, p_status: st.status, p_limit: 100, p_offset: 0 });
    var h = await sb.from('boost_tracking_platform_health').select('*').order('platform');
    st.rows = a.error ? [] : (a.data || []); st.health = h.data || []; st.err = a.error && a.error.message; render();
  }
  async function act(fn, args, msg) {
    if (st.busy) return; st.busy = true;
    var r = await sb.rpc(fn, args); st.busy = false;
    if (r.error) alert(r.error.message); else if (msg) st.flash = msg;
    await load(); if (st.detail) openDetail(st.detail.t.id);
  }
  async function openDetail(id) {
    var t = st.rows.find(function (r) { return r.id === id; }); if (!t) return;
    var s = await sb.from('boost_tracking_snapshots').select('*').eq('tracking_id', id).order('checked_at', { ascending: false }).limit(50);
    var a = await sb.from('boost_tracking_audit').select('*').eq('tracking_id', id).order('created_at', { ascending: false }).limit(30);
    st.detail = { t: t, snaps: s.data || [], audit: a.data || [] }; render();
  }
  function render() {
    var health = st.health.length ? st.health.map(function (h) {
      return '<tr><td>' + esc(h.platform) + '</td><td>' + esc(h.metric) + '</td><td>' + esc(h.status) + '</td><td>' + ago(h.last_success_at) + '</td><td>' + esc(h.last_error_code || '') + '</td><td>' + (h.cooldown_until && new Date(h.cooldown_until) > new Date() ? 'until ' + new Date(h.cooldown_until).toLocaleTimeString() : '') + '</td></tr>';
    }).join('') : '<tr><td colspan="6">No checks recorded yet</td></tr>';
    var rows = st.rows.map(function (r) {
      return '<tr><td>' + esc(r.username || '') + '<br><small>' + esc(String(r.order_id).slice(0, 8)) + '</small></td><td>' + esc(r.platform) + ' ' + esc(r.metric) + '</td><td>' + n(r.initial_count) + '</td><td>' + n(r.latest_count) + '</td><td>' + n(r.actual_growth) + ' / ' + n(r.requested_qty) + '</td><td>' + esc(r.status) + (r.paused ? ' (paused)' : '') + '</td><td>' + esc(r.error_code || '') + '</td>' +
        '<td style="white-space:nowrap"><button data-a="d" data-id="' + r.id + '">History</button> <button data-a="r" data-id="' + r.id + '">Retry</button> <button data-a="p" data-id="' + r.id + '" data-p="' + (r.paused ? 0 : 1) + '">' + (r.paused ? 'Resume' : 'Pause') + '</button></td></tr>';
    }).join('') || '<tr><td colspan="8">' + esc(st.err || 'No tracked orders') + '</td></tr>';
    var d = st.detail, dh = '';
    if (d) dh = '<div class="gdat-d"><b>Order ' + esc(d.t.order_id) + '</b> <button data-a="x">Close</button>' +
      '<p><small>URL checked: ' + esc(d.t.normalized_url || d.t.target_url) + ' · last error: ' + esc(d.t.error_message || 'none') + '</small></p>' +
      '<table><tr><th>Checked</th><th>Count</th><th>Source</th></tr>' + d.snaps.map(function (s) { return '<tr><td>' + new Date(s.checked_at).toLocaleString() + '</td><td>' + (s.is_rounded ? '~' : '') + n(s.count) + '</td><td>' + esc(s.source) + '</td></tr>'; }).join('') + '</table>' +
      '<p><b>Recorded correction</b> (audited; a reason is required)</p><select id="gdatF"><option value="latest_count">Current count</option><option value="initial_count">Starting count</option></select> ' +
      '<input id="gdatV" type="number" min="0" placeholder="value"> <input id="gdatR" placeholder="reason (required)" style="min-width:200px"> <button data-a="c" data-id="' + d.t.id + '">Save correction</button>' +
      '<p><b>Audit log</b></p>' + (d.audit.length ? d.audit.map(function (a) { return '<div><small>' + new Date(a.created_at).toLocaleString() + ' · ' + esc(a.action) + ' · ' + esc(JSON.stringify(a.details)) + '</small></div>'; }).join('') : '<small>No admin actions yet</small>') + '</div>';
    el.innerHTML = '<style>.gdat table{width:100%;border-collapse:collapse;font-size:12px}.gdat th,.gdat td{text-align:left;padding:6px;border-top:1px solid var(--border,#e5e5e5);vertical-align:top}.gdat button,.gdat select,.gdat input{font:inherit;font-size:12px;padding:4px 8px;border:1px solid var(--border,#ccc);border-radius:6px;background:var(--surface2,#fff);color:inherit}.gdat-d{border:1px solid var(--border,#ddd);border-radius:10px;padding:10px;margin:10px 0}.gdat-w{overflow-x:auto}</style>' +
      '<div class="gdat"><h3>Live Boost Tracker</h3><div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px"><input id="gdatQ" placeholder="Search username, order ID, platform" value="' + esc(st.q) + '" style="flex:1;min-width:180px"><select id="gdatS">' +
      STATUSES.map(function (s) { return '<option' + (s === st.status ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select><button data-a="reload">Refresh</button></div>' +
      '<div class="gdat-w"><table><tr><th>User / order</th><th>Service</th><th>Initial</th><th>Current</th><th>Growth / requested</th><th>Status</th><th>Error</th><th></th></tr>' + rows + '</table></div>' + dh +
      '<h4>Platform extraction availability</h4><div class="gdat-w"><table><tr><th>Platform</th><th>Metric</th><th>Status</th><th>Last success</th><th>Last error</th><th>Cooldown</th></tr>' + health + '</table></div></div>';
  }
  var api = {
    mount: function (target, client) {
      if (el === target && sb) { load(); return; }   // already mounted: just refresh
      el = target; sb = client;
      el.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-a]'); if (!b) return; var a = b.dataset.a, id = b.dataset.id;
        if (a === 'reload') load(); else if (a === 'd') openDetail(id); else if (a === 'x') { st.detail = null; render(); }
        else if (a === 'r') act('gd_tracker_admin_retry', { p_id: id });
        else if (a === 'p') act('gd_tracker_admin_set_paused', { p_id: id, p_paused: b.dataset.p === '1' });
        else if (a === 'c') {
          var v = el.querySelector('#gdatV').value, r = el.querySelector('#gdatR').value.trim();
          if (v === '' || r.length < 5) return alert('Enter a value and a reason (min 5 characters).');
          act('gd_tracker_admin_correct', { p_id: id, p_field: el.querySelector('#gdatF').value, p_value: Number(v), p_reason: r });
        }
      });
      el.addEventListener('change', function (e) { if (e.target.id === 'gdatS') { st.status = e.target.value; load(); } });
      el.addEventListener('keydown', function (e) { if (e.target.id === 'gdatQ' && e.key === 'Enter') { st.q = e.target.value.trim(); load(); } });
      render(); load(); setInterval(function () { if (el.isConnected && !document.hidden && !st.detail) load(); }, 30000);
    }
  };
  w.GDAdminTracking = api;
})(window);
