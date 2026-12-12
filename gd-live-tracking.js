/* Global Digits · Live Boost Tracker · customer UI module
   Read-only: queries boost_tracking / boost_tracking_snapshots through the logged-in user's
   Supabase session (RLS restricts rows to their own). No tracking requests are made from the browser.
   Usage:  GDTracking.init(sb, uid);
           GDTracking.mountOrder(el, orderId);        // order details
           GDTracking.mountDashboard(el, {limit:5});  // dashboard "Live Tracking" section          */
(function (w) {
  'use strict';
  var sb = null, uid = null, REFRESH_MS = 30000, INTERVAL_S = 300;
  var cache = {}, open = {}, timers = {}, chan = null, listeners = [];

  var STATUS = {
    initializing: ['Initializing', 'neu'], tracking: ['Tracking', 'warn'], processing: ['Processing', 'warn'],
    completed: ['Completed', 'ok'], partially_delivered: ['Partially delivered', 'warn'],
    unavailable: ['Tracking unavailable', 'neu'], failed: ['Failed', 'bad']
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
  var CSS = ':root{--gdt-ink:var(--ink,var(--gd-text,#111));--gdt-ink2:var(--ink2,var(--gd-text-2,#777));--gdt-line:var(--line,var(--gd-border,#e5e5e5));--gdt-surface:var(--gd-surface,#fff)}.gdt-pill{display:inline-flex;align-items:center;gap:5px;white-space:nowrap;border:1px solid var(--gdt-line);border-radius:99px;padding:2px 8px;font-size:10.5px;font-weight:600;color:var(--gdt-ink)}.gdt-pill i{width:6px;height:6px;border-radius:50%;background:var(--gdt-ink2)}.gdt-pill.ok i{background:var(--gdt-ink)}.gdt-pill.bad{border-style:dashed}.gdt-sh{color:var(--gdt-ink)}' +
    '.gdt{background:var(--gdt-surface);border:1px solid var(--gdt-line);border-radius:14px;padding:12px;margin-top:10px}' +
    '.gdt-h{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}.gdt-t{font-weight:600;font-size:13px;color:var(--gdt-ink)}' +
    '.gdt-u{font-size:11px;color:var(--gdt-ink2);overflow-wrap:anywhere;margin-top:2px;display:block}' +
    '.gdt-g{display:grid;grid-template-columns:repeat(2,1fr);gap:8px 12px;margin:10px 0}' +
    '@media(min-width:420px){.gdt-g{grid-template-columns:repeat(3,1fr)}}' +
    '.gdt-g div{min-width:0}.gdt-g small{display:block;font-size:10.5px;color:var(--gdt-ink2);text-transform:uppercase;letter-spacing:.03em}' +
    '.gdt-g b{font-size:14px;font-variant-numeric:tabular-nums;color:var(--gdt-ink)}' +
    '.gdt-bar{height:6px;border-radius:99px;background:var(--gdt-line);overflow:hidden}.gdt-bar i{display:block;height:100%;background:var(--gdt-ink);border-radius:99px;transition:width .4s}' +
    '.gdt-m{display:flex;justify-content:space-between;gap:8px;font-size:11px;color:var(--gdt-ink2);margin-top:6px;flex-wrap:wrap}' +
    '.gdt-n{font-size:11.5px;color:var(--gdt-ink2);margin-top:8px;line-height:1.4;border-top:1px dashed var(--gdt-line);padding-top:8px}' +
    '.gdt-stale{display:inline-block;border:1px solid var(--gdt-line);border-radius:99px;padding:0 6px;font-size:10px;margin-left:4px;vertical-align:middle}' +
    '.gdt-btn{font:inherit;font-size:11.5px;font-weight:600;background:none;border:0;color:var(--gdt-ink);text-decoration:underline;padding:0;cursor:pointer}' +
    '.gdt-hist{margin-top:8px;font-size:11.5px;font-variant-numeric:tabular-nums}.gdt-hist div{display:flex;justify-content:space-between;padding:3px 0;border-top:1px solid var(--gdt-line)}' +
    '.gdt-empty{font-size:12px;color:var(--gdt-ink2);padding:14px;text-align:center;border:1px dashed var(--gdt-line);border-radius:12px;margin-top:10px}' +
    '.gdt-sh{display:flex;align-items:center;justify-content:space-between;margin-top:14px;font-weight:600;font-size:13px}.gdt a.gdt-l{color:inherit}';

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

  function card(t, opts) {
    opts = opts || {};
    var st = STATUS[t.status] || [t.status, 'neu'];
    var base = num(t.initial_count), cur = num(t.latest_count), req = num(t.requested_qty);
    var have = base != null && cur != null, growth = have ? cur - base : null;
    var pct = have && req > 0 ? Math.max(0, Math.min(100, Math.round(growth / req * 100))) : null;
    var rem = have ? Math.max(0, req - growth) : null;
    var stale = t.consecutive_failures > 0 && !!t.last_success_at;
    var approx = t.count_is_rounded ? '~' : '';
    var notes = [];
    if (t.error_code && ERR[t.error_code] && t.status !== 'completed') notes.push(ERR[t.error_code]);
    if (stale) notes.push('Showing the last verified count from ' + ago(t.last_success_at) + '. The latest check failed.');
    if (t.initial_is_late) notes.push('The starting count was read after the order was placed, so delivery may already have begun and growth can be understated.');
    if (t.count_is_rounded) notes.push('This platform only shows rounded numbers (e.g. 12.5K), so counts and growth are approximate.');
    if (t.status === 'completed' || t.status === 'partially_delivered') notes.push('Verified growth reflects the public account count and can differ from provider delivery.');
    if (t.paused) notes.push('Tracking is paused.');
    var url = t.target_url || '';
    var safe = /^https?:\/\//i.test(url);
    var h = '<section class="gdt" data-tid="' + esc(t.id) + '"><div class="gdt-h"><div style="min-width:0"><div class="gdt-t">' + esc(label(t)) + '</div>' +
      (safe ? '<a class="gdt-u" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(url) + '</a>' : '<span class="gdt-u">' + esc(url) + '</span>') +
      '</div><span class="gdt-pill ' + st[1] + '"><i></i>' + esc(st[0]) + '</span></div>' +
      '<div class="gdt-g"><div><small>Starting</small><b>' + approx + fmt(base) + '</b></div>' +
      '<div><small>Current' + (stale ? '<span class="gdt-stale">stale</span>' : '') + '</small><b>' + approx + fmt(cur) + '</b></div>' +
      '<div><small>Growth</small><b>' + (have ? (growth > 0 ? '+' : '') + growth.toLocaleString() : '\u2014') + '</b></div>' +
      '<div><small>Requested</small><b>' + fmt(req) + '</b></div>' +
      '<div><small>Remaining</small><b>' + fmt(rem) + '</b></div>' +
      '<div><small>Progress</small><b>' + (pct == null ? '\u2014' : pct + '%') + '</b></div></div>' +
      '<div class="gdt-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + (pct || 0) + '"><i style="width:' + (pct || 0) + '%"></i></div>' +
      '<div class="gdt-m"><span>Last verified ' + esc(ago(t.last_success_at)) + '</span>' +
      (opts.link ? '<a class="gdt-l" href="view-order.html?type=boosting&id=' + encodeURIComponent(t.order_id) + '">Order details</a>' : '') +
      (opts.history ? '<button class="gdt-btn" type="button" data-gdt-hist="' + esc(t.id) + '">' + (open[t.id] ? 'Hide history' : 'View history') + '</button>' : '') + '</div>' +
      (notes.length ? '<div class="gdt-n">' + notes.map(esc).join('<br>') + '</div>' : '') +
      '<div class="gdt-hist-w" data-gdt-hw="' + esc(t.id) + '">' + (open[t.id] && open[t.id] !== true ? open[t.id] : '') + '</div></section>';
    return h;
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
      if (open[id]) { delete open[id]; var w = el.querySelector('[data-gdt-hw="' + id + '"]'); if (w) w.innerHTML = ''; b.textContent = 'View history'; }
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
        // Order has no tracking row (older order, or unsupported type): show nothing rather than invent data.
        var html = rows.length ? '<div class="gdt-sh"><span>Live Tracking</span></div>' + card(rows[0], { history: true }) : '';
        cache[orderId] = html; el.innerHTML = html;
        if (rows[0] && open[rows[0].id] === true) history(el, rows[0].id);
      };
      paint(); keepFresh('o' + orderId, el, paint);
    },
    mountDashboard: function (el, o) {
      if (!el || !sb) return; o = o || {}; injectCss(); wire(el);
      var paint = async function () {
        var rows = await load(null, o.limit || 5); if (!rows || !el.isConnected) return;
        el.innerHTML = '<div class="gdt-sh"><span>Live Tracking</span><span style="font-weight:400;font-size:11px;color:var(--gdt-ink2)">' + rows.length + ' tracked</span></div>' +
          (rows.length ? rows.map(function (t) { return card(t, { link: true }); }).join('') :
            '<div class="gdt-empty">Boost orders you place will be tracked here with verified counts.</div>');
      };
      paint(); keepFresh('dash', el, paint);
    }
  };
  w.GDTracking = api;
})(window);
