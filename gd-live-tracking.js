/* Global Digits · Live Boost Tracker · customer UI module (View Order page only)
   Read-only: queries boost_tracking / boost_tracking_snapshots through the logged-in user's Supabase session
   (RLS restricts rows to their own). No tracking requests are made from the browser, nothing is estimated.
   Usage:  GDTracking.init(sb, uid);  GDTracking.mountOrder(el, orderId);                                    */
(function (w) {
  'use strict';
  var sb = null, uid = null, REFRESH_MS = 30000;
  var cache = {}, open = {}, timers = {}, chan = null, listeners = [];
  var STATUS = {
    initializing: ['Starting', 'neu', 1], tracking: ['Tracking', 'warn', 2], processing: ['Processing', 'warn', 2],
    completed: ['Completed', 'ok', 3], partially_delivered: ['Partial', 'warn', 3],
    unavailable: ['Unavailable', 'neu', 0], failed: ['Failed', 'bad', 0]
  };
  var ERR = {
    invalid_url: 'This link could not be recognised for the selected platform.',
    not_found: 'The account or post could not be found. It may be deleted, renamed or the link is wrong.',
    private: 'The account or post is private, so its numbers cannot be read.',
    blocked: 'The platform is temporarily restricting public access. We will retry automatically.',
    rate_limited: 'The platform is temporarily limiting requests. We will retry automatically.',
    metric_unavailable: 'This platform does not publicly show this number, so it cannot be verified.',
    unsupported: 'This platform does not publicly expose counts, so live verification is not available.',
    parse_failed: 'The page was reachable but the number could not be read. We will retry.',
    network: 'Temporary connection problem. We will retry automatically.'
  };
  var CSS = '.gdt{background:var(--gd-surface,#fff);border:1px solid var(--gd-border,#e5e5e5);border-radius:12px;padding:9px 11px;margin:8px auto 0;width:100%;max-width:380px;min-width:0;box-sizing:border-box;overflow:hidden;color:var(--gd-text,#111)}' +
    '.gdt *{min-width:0;box-sizing:border-box}' +
    '.gdt-h{display:flex;align-items:center;justify-content:space-between;gap:8px}.gdt-t{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:700}' +
    '.gdt-dot{width:6px;height:6px;border-radius:50%;background:currentColor;animation:gdtp 1.6s ease-in-out infinite}@keyframes gdtp{50%{opacity:.25}}' +
    '.gdt-pill{display:inline-flex;align-items:center;gap:5px;height:18px;padding:0 7px;border-radius:99px;font-size:10px;font-weight:600;white-space:nowrap;background:var(--gd-surface-2,#f4f4f4);color:var(--gd-text-2,#555)}' +
    '.gdt-pill i{width:5px;height:5px;border-radius:50%;background:currentColor}.gdt-pill.ok{background:var(--ok-bg,#ecfdf3);color:var(--ok,#067647)}.gdt-pill.warn{background:var(--warn-bg,#fffaeb);color:var(--warn,#b54708)}.gdt-pill.bad{background:var(--bad-bg,#fef3f2);color:var(--bad,#b42318)}' +
    '.gdt-u{display:block;font-size:10px;color:var(--gd-muted,#888);margin:2px 0 8px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-decoration:none}' +
    '.gdt-s{list-style:none;margin:0 0 9px;padding:0;display:grid;grid-template-columns:repeat(3,1fr)}' +
    '.gdt-s li{position:relative;display:grid;justify-items:center;gap:4px;font-size:10px;color:var(--gd-muted,#888)}' +
    '.gdt-s li:before{content:"";position:absolute;top:4px;right:50%;width:100%;height:1.5px;background:var(--gd-border,#e5e5e5)}.gdt-s li:first-child:before{display:none}' +
    '.gdt-s i{position:relative;z-index:1;width:9px;height:9px;border-radius:50%;background:var(--gd-surface,#fff);border:1.5px solid var(--gd-border-strong,#bbb)}' +
    '.gdt-s li.on{color:var(--gd-text,#111)}.gdt-s li.on:before{background:var(--gd-text,#111)}.gdt-s li.on i{background:var(--gd-text,#111);border-color:var(--gd-text,#111)}.gdt-s li.cur i{box-shadow:0 0 0 3px var(--gd-border,#e5e5e5)}' +
    '.gdt-bar{height:4px;border-radius:99px;background:var(--gd-border,#e5e5e5);overflow:hidden}.gdt-bar i{display:block;height:100%;background:var(--gd-text,#111);border-radius:99px;transition:width .4s}' +
    '.gdt-g{display:grid;grid-template-columns:repeat(3,1fr);gap:7px 8px;margin-top:8px;padding-top:8px;border-top:1px solid var(--gd-border,#e5e5e5)}' +
    '.gdt-g div{min-width:0}.gdt-g small{display:block;font-size:9.5px;color:var(--gd-muted,#888)}.gdt-g b{display:block;font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.gdt-m{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:10px;color:var(--gd-muted,#888);margin-top:7px}' +
    '.gdt-n{font-size:10.5px;color:var(--gd-text-2,#666);margin-top:8px;line-height:1.45;border-top:1px dashed var(--gd-border,#e5e5e5);padding-top:7px}' +
    '.gdt-stale{border:1px solid var(--gd-border,#e5e5e5);border-radius:99px;padding:0 5px;font-size:9px;margin-left:4px}' +
    '.gdt-btn{font:inherit;font-size:10.5px;font-weight:600;background:none;border:0;color:var(--gd-text,#111);text-decoration:underline;padding:0;cursor:pointer}' +
    '.gdt-hist{margin-top:6px;font-size:11px;font-variant-numeric:tabular-nums}.gdt-hist div{display:flex;justify-content:space-between;padding:3px 0;border-top:1px solid var(--gd-border,#e5e5e5)}';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { return v == null ? null : Number(v); }
  function fmt(v) { return v == null ? '\u2014' : Number(v).toLocaleString(); }
  function ago(iso) {
    if (!iso) return 'not yet';
    var s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' h ago'; return Math.floor(s / 86400) + ' d ago';
  }
  function label(t) { return t.platform + ' ' + ({ subscribers: 'Subscribers' }[t.metric] || t.service_type || t.metric); }
  function injectCss() { if (document.getElementById('gdt-css')) return; var s = document.createElement('style'); s.id = 'gdt-css'; s.textContent = CSS; document.head.appendChild(s); }

  function card(t) {
    var st = STATUS[t.status] || [t.status, 'neu', 0];
    var base = num(t.initial_count), cur = num(t.latest_count), req = num(t.requested_qty);
    var have = base != null && cur != null, growth = have ? cur - base : null;
    var pct = have && req > 0 ? Math.max(0, Math.min(100, Math.round(growth / req * 100))) : null;
    var rem = have ? Math.max(0, req - growth) : null;
    var stale = t.consecutive_failures > 0 && !!t.last_success_at;
    var approx = t.count_is_rounded ? '~' : '';
    var live = st[2] > 0 && st[2] < 3 && !t.paused;
    var notes = [];
    if (t.error_code && ERR[t.error_code] && t.status !== 'completed') notes.push(ERR[t.error_code]);
    if (stale) notes.push('Showing the last verified count from ' + ago(t.last_success_at) + '. The latest check failed.');
    if (t.initial_is_late) notes.push('The starting count was read after the order was placed, so delivery may already have begun and growth can be understated.');
    if (t.count_is_rounded) notes.push('This platform only shows rounded numbers (e.g. 12.5K), so counts and growth are approximate.');
    if (t.status === 'completed' || t.status === 'partially_delivered') notes.push('Verified growth reflects the public account count and can differ from provider delivery.');
    if (t.paused) notes.push('Tracking is paused.');
    var url = t.target_url || '', safe = /^https?:\/\//i.test(url);
    var rail = st[2] ? '<ol class="gdt-s">' + ['Started', 'Tracking', 'Done'].map(function (n, i) {
      return '<li class="' + (st[2] > i ? 'on' : '') + (st[2] === i + 1 && live ? ' cur' : '') + '"><i></i><span>' + n + '</span></li>'; }).join('') + '</ol>' : '';
    return '<section class="gdt" data-tid="' + esc(t.id) + '"><div class="gdt-h"><span class="gdt-t">Live tracking' + (live ? '<span class="gdt-dot" title="Updating live"></span>' : '') + '</span>' +
      '<span class="gdt-pill ' + st[1] + '"><i></i>' + esc(st[0]) + '</span></div>' +
      (safe ? '<a class="gdt-u" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(label(t)) + ' \u00b7 ' + esc(url) + '</a>' : '<span class="gdt-u">' + esc(label(t)) + (url ? ' \u00b7 ' + esc(url) : '') + '</span>') +
      rail +
      '<div class="gdt-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + (pct || 0) + '"><i style="width:' + (pct || 0) + '%"></i></div>' +
      '<div class="gdt-g"><div><small>Starting</small><b>' + approx + fmt(base) + '</b></div>' +
      '<div><small>Current' + (stale ? '<span class="gdt-stale">stale</span>' : '') + '</small><b>' + approx + fmt(cur) + '</b></div>' +
      '<div><small>Growth</small><b>' + (have ? (growth > 0 ? '+' : '') + growth.toLocaleString() : '\u2014') + '</b></div>' +
      '<div><small>Requested</small><b>' + fmt(req) + '</b></div><div><small>Remaining</small><b>' + fmt(rem) + '</b></div>' +
      '<div><small>Progress</small><b>' + (pct == null ? '\u2014' : pct + '%') + '</b></div></div>' +
      '<div class="gdt-m"><span>Verified ' + esc(ago(t.last_success_at)) + '</span><button class="gdt-btn" type="button" data-gdt-hist="' + esc(t.id) + '">' + (open[t.id] ? 'Hide history' : 'History') + '</button></div>' +
      (notes.length ? '<div class="gdt-n">' + notes.map(esc).join('<br>') + '</div>' : '') +
      '<div data-gdt-hw="' + esc(t.id) + '">' + (open[t.id] && open[t.id] !== true ? open[t.id] : '') + '</div></section>';
  }

  async function load(orderId, limit) {
    if (!sb) return null;
    var q = sb.from('boost_tracking').select('*').order('created_at', { ascending: false });
    q = orderId ? q.eq('order_id', orderId) : q.limit(limit || 50);
    var r = await q; if (r.error) return null; return r.data || [];
  }
  async function history(el, id) {
    var r = await sb.from('boost_tracking_snapshots').select('count,checked_at,is_rounded').eq('tracking_id', id).order('checked_at', { ascending: false }).limit(25);
    var w = el.querySelector('[data-gdt-hw="' + id + '"]'); if (!w) return;
    var rows = (r.data || []);
    var html = '<div class="gdt-hist">' + (rows.length ? rows.map(function (s) {
      return '<div><span>' + esc(new Date(s.checked_at).toLocaleString()) + '</span><b>' + (s.is_rounded ? '~' : '') + Number(s.count).toLocaleString() + '</b></div>';
    }).join('') : '<div><span>No verified snapshots yet</span></div>') + '</div>';
    open[id] = html; w.innerHTML = html;
  }
  function wire(el, withHistory) {
    if (el._gdtWired) return; el._gdtWired = true;
    el.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-gdt-hist]'); if (!b) return;
      var id = b.getAttribute('data-gdt-hist');
      if (open[id]) { delete open[id]; var w = el.querySelector('[data-gdt-hw="' + id + '"]'); if (w) w.innerHTML = ''; b.textContent = 'History'; }
      else { open[id] = true; b.textContent = 'Hide history'; history(el, id); }
    });
  }
  function startRealtime() {
    if (chan || !sb || !uid) return;
    try {
      chan = sb.channel('gd_tracking_' + uid).on('postgres_changes', { event: '*', schema: 'public', table: 'boost_tracking', filter: 'user_id=eq.' + uid },
        function () { listeners.forEach(function (f) { f(); }); }).subscribe();
    } catch (e) { chan = null; }
  }
  function keepFresh(key, el, fn) {
    clearInterval(timers[key]);
    var run = function () { if (!el.isConnected) { clearInterval(timers[key]); listeners = listeners.filter(function (f) { return f !== run; }); return; } if (!document.hidden) fn(); };
    timers[key] = setInterval(run, REFRESH_MS); listeners.push(run); startRealtime();
  }

  var api = {
    init: function (client, userId) { sb = client; uid = userId; injectCss(); },
    cardHtml: card,
    mountOrder: function (el, orderId) {
      if (!el || !sb) return; injectCss(); wire(el);
      if (cache[orderId]) el.innerHTML = cache[orderId];
      var paint = async function () {
        var rows = await load(orderId); if (!rows || !el.isConnected) return;
        // No tracking row (older order or unsupported type): show nothing rather than invent data.
        var html = rows.length ? card(rows[0]) : '';
        cache[orderId] = html; el.innerHTML = html;
        if (rows[0] && open[rows[0].id] === true) history(el, rows[0].id);
      };
      paint(); keepFresh('o' + orderId, el, paint);
    }
  };
  w.GDTracking = api;
})(window);
