/*
 * Play-time limit shared by the kids' games (Kitten Rescue, Dino Truck Smash).
 *
 * A grown-up picks a limit (or Off) and how long the games rest afterwards. Time is
 * counted only while a game is on screen, and it is shared: switching games or
 * reloading the page does not reset it. When time runs out the game is locked until
 * the rest is over or a grown-up unlocks it. Changing the limit, or giving more
 * time, needs a press-and-hold plus a multiplication question a young child won't know.
 *
 * Use from a game:
 *   PlayTime.init({onWarn, onUp, onUnlock})  start counting; onWarn at 1 minute left,
 *                                            onUp when time runs out (game wraps up),
 *                                            onUnlock when play is allowed again
 *   PlayTime.locked()                        true while resting
 *   PlayTime.limit()                         minutes, 0 = off
 *   PlayTime.gate(fn)                        run fn after the grown-up question (skipped when no limit)
 *   PlayTime.controls()                      a settings block to put in a game's own grown-up panel
 *   PlayTime.openPanel(onClose, extra)       the grown-up panel: more time, limit and rest (extra: a game's own settings block, shown first)
 *   PlayTime.hold(el, fn)                    press and hold el for 1.2 seconds to run fn
 *   PlayTime.restLine()                      grown-up text saying when play opens again
 *   PlayTime.left()                          ms of play left, or null when there is no limit or play is resting
 *   PlayTime.badge()                         a countdown pill (shrinking pie + m:ss) for the game to place;
 *                                            it updates itself and hides when there is no limit
 */
(function () {
  var KEY = 'kidsPlayTime.v1';
  var LIMITS = [0, 5, 10, 15, 20, 30, 45, 60];
  var RESTS = [[30, '30 min'], [60, '1 hour'], [120, '2 hours'], ['day', 'Until tomorrow'], ['adult', 'Until a grown-up unlocks']];
  var DEF = { limit: 0, rest: 60, used: 0, last: 0, lock: null };
  var opts = {}, localLast = Date.now(), warned = false, upFired = false, timer = null;

  function load() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    s = Object.assign({}, DEF, s || {});
    if (LIMITS.indexOf(s.limit) < 0) s.limit = 0;
    return s;
  }
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  function midnight(now) { var d = new Date(now); d.setHours(24, 0, 0, 0); return d.getTime(); }
  function sameDay(a, b) { return new Date(a).toDateString() === new Date(b).toDateString(); }
  function lockUntil(rest, now) {
    if (rest === 'adult') return 0;
    if (rest === 'day') return midnight(now);
    return now + rest * 60000;
  }
  /* A long enough break away from the games starts a fresh play session. */
  function hadBreak(s, now) {
    if (!s.last) return false;
    if (s.rest === 'day') return !sameDay(s.last, now);
    var mins = typeof s.rest === 'number' ? s.rest : 60;
    return now - s.last > mins * 60000;
  }
  function fire(name) { try { opts[name] && opts[name](); } catch (e) { console.error(e); } }

  function tick() { step(); refresh(); }
  function step() {
    var now = Date.now(), s = load();
    if (s.lock) {
      if (s.lock.until && now >= s.lock.until) {
        s.lock = null; s.used = 0; s.last = now; save(s);
        warned = false; upFired = false; fire('onUnlock');
      }
      localLast = now;
      return;
    }
    if (document.hidden) { localLast = now; return; }
    if (hadBreak(s, now)) { s.used = 0; warned = false; }
    s.used += Math.max(0, Math.min(now - localLast, 3000));
    s.last = now;
    localLast = now;
    if (s.limit) {
      var left = s.limit * 60000 - s.used;
      if (!warned && left <= 60000 && s.limit >= 5) { warned = true; fire('onWarn'); }
      if (left <= 0) {
        s.lock = { at: now, until: lockUntil(s.rest, now) };
        save(s);
        if (!upFired) { upFired = true; fire('onUp'); }
        return;
      }
    }
    save(s);
  }

  function unlock(extraMin) {
    var s = load(), wasLocked = !!s.lock;
    s.lock = null; s.last = Date.now();
    s.used = extraMin ? (s.limit - extraMin) * 60000 : 0;
    save(s);
    warned = false; upFired = false; localLast = Date.now();
    refresh();
    if (wasLocked) fire('onUnlock');
  }

  /* ---------- countdown badge ---------- */
  var badges = [];
  function left() {
    var s = load();
    if (!s.limit || s.lock) return null;
    return Math.max(0, s.limit * 60000 - s.used);
  }
  function pie(frac) {
    if (frac >= .999) return 'M18 4a14 14 0 1 1 0 28a14 14 0 1 1 0-28z';
    if (frac <= 0) return '';
    var a = frac * 2 * Math.PI, x = 18 + 14 * Math.sin(a), y = 18 - 14 * Math.cos(a);
    return 'M18 18L18 4A14 14 0 ' + (frac > .5 ? 1 : 0) + ' 1 ' + x.toFixed(2) + ' ' + y.toFixed(2) + 'Z';
  }
  function refresh() {
    if (!badges.length) return;
    var ms = left(), s = load();
    badges.forEach(function (b) {
      b.hidden = ms == null;
      if (ms == null) return;
      var sec = Math.ceil(ms / 1000), m = Math.floor(sec / 60), txt = m + ':' + ('0' + sec % 60).slice(-2);
      b.querySelector('.pt-pie').setAttribute('d', pie(ms / (s.limit * 60000)));
      if (b.lastTxt !== txt) {
        b.lastTxt = txt;
        b.querySelector('.pt-t').textContent = txt;
        var mins = Math.max(1, Math.ceil(ms / 60000));
        b.setAttribute('aria-label', sec < 60 ? 'Less than a minute of play left' : mins + ' minutes of play left');
      }
      b.classList.toggle('pt-low', ms <= 60000);
    });
  }
  function badge() {
    addCss();
    var b = document.createElement('div');
    b.className = 'pt-badge';
    b.setAttribute('role', 'timer');
    b.innerHTML = '<svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="17" fill="#fff" stroke="#d9d2c4" stroke-width="2"/>' +
      '<path class="pt-pie"/><circle cx="18" cy="18" r="2.6" fill="#fff"/></svg><span class="pt-t" aria-hidden="true"></span>';
    badges.push(b);
    refresh();
    return b;
  }

  /* ---------- look ---------- */
  var css = '' +
    '.pt-modal{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(25,20,45,.62);font-family:inherit;color:#3b2a20;-webkit-user-select:none;user-select:none}' +
    '.pt-card{touch-action:pan-y;background:#fffaf0;border-radius:24px;padding:18px;width:min(440px,100%);max-height:92dvh;overflow:auto;display:flex;flex-direction:column;gap:12px;font-size:17px;box-shadow:0 10px 0 rgba(0,0,0,.18);text-align:left}' +
    '.pt-card h2{margin:0;font-size:26px;line-height:1.1}' +
    '.pt-card p{margin:0}' +
    '.pt-l{font-weight:700;display:block;margin-bottom:4px}' +
    '.pt-seg{display:flex;gap:6px;flex-wrap:wrap}' +
    '.pt-card button{font:inherit;color:inherit;border:0;cursor:pointer;touch-action:manipulation}' +
    '.pt-seg button,.pt-btn{min-height:44px;padding:4px 14px;border-radius:14px;background:#efe4d2;font-weight:600}' +
    '.pt-seg button.on,.pt-go{background:var(--pt-accent,#ff8a2a)!important;color:#fff!important}' +
    '.pt-note{font-size:14px;opacity:.75;line-height:1.35}' +
    '.pt-status{background:#fff3c4;border-radius:14px;padding:8px 12px;font-weight:600}' +
    '.pt-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}' +
    '.pt-q{font-size:34px;font-weight:700;text-align:center}' +
    '.pt-card input{font:inherit;font-size:30px;width:100%;text-align:center;padding:6px;border-radius:14px;border:3px solid #e0c9a6;background:#fff}' +
    '.pt-shake{animation:ptshake .35s}' +
    '@keyframes ptshake{25%{transform:translateX(-8px)}75%{transform:translateX(8px)}}' +
    '.pt-hold{position:relative}' +
    '.pt-hold.pt-on::after{content:"";position:absolute;inset:-5px;border-radius:inherit;border:5px solid var(--pt-accent,#ff8a2a);animation:ptring 1.2s linear;pointer-events:none}' +
    '@keyframes ptring{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}' +
    '.pt-badge{display:inline-flex;align-items:center;gap:5px;flex:none;background:#fff;color:#2c3e50;border-radius:999px;padding:4px 12px 4px 4px;' +
      'font-weight:800;font-size:20px;line-height:1;font-variant-numeric:tabular-nums;box-shadow:0 4px 0 rgba(0,0,0,.15);pointer-events:none;white-space:nowrap}' +
    '.pt-badge[hidden]{display:none}' +
    '.pt-badge svg{width:1.6em;height:1.6em;flex:none;transform:rotate(0)}' +
    '.pt-pie{fill:var(--pt-accent,#ff8a2a);transition:d .9s linear}' +
    '.pt-badge.pt-low{color:#c2410c}' +
    '.pt-badge.pt-low .pt-pie{fill:#ff6b3d}' +
    '.pt-badge.pt-low svg{animation:ptbeat 1s ease-in-out infinite}' +
    '@keyframes ptbeat{50%{transform:scale(1.15)}}' +
    '@media (prefers-reduced-motion:reduce){.pt-badge.pt-low svg{animation:none}.pt-pie{transition:none}}';
  function addCss() {
    if (document.getElementById('pt-css')) return;
    var st = document.createElement('style'); st.id = 'pt-css'; st.textContent = css;
    document.head.appendChild(st);
  }
  function modal(html) {
    addCss();
    var m = document.createElement('div');
    m.className = 'pt-modal';
    m.innerHTML = '<div class="pt-card" role="dialog" aria-modal="true">' + html + '</div>';
    ['pointerdown', 'pointerup', 'click', 'keydown', 'keyup'].forEach(function (ev) {
      m.addEventListener(ev, function (e) { e.stopPropagation(); });
    });
    document.body.appendChild(m);
    return m;
  }
  function fmtTime(ms) {
    return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  function restLine() {
    var s = load();
    if (!s.lock) return '';
    if (!s.lock.until) return 'Resting until a grown-up unlocks.';
    if (s.rest === 'day') return 'Resting until tomorrow.';
    return 'Resting until ' + fmtTime(s.lock.until) + '.';
  }
  function statusLine() {
    var s = load();
    if (s.lock) return "Time's up. " + restLine();
    if (!s.limit) return 'No play-time limit is set.';
    var left = Math.max(1, Math.ceil((s.limit * 60000 - s.used) / 60000));
    return left + (left === 1 ? ' minute' : ' minutes') + ' of play left this session.';
  }

  /* ---------- grown-up question ---------- */
  function gate(fn) {
    var s = load();
    if (!s.limit && !s.lock) { fn(); return; }
    var a, b;
    function ask() { a = 3 + Math.floor(Math.random() * 7); b = 6 + Math.floor(Math.random() * 4); }
    ask();
    var m = modal('<h2>Grown-ups only</h2><p class="pt-q" id="ptQ"></p>' +
      '<input id="ptA" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" aria-label="Answer">' +
      '<div class="pt-row"><button class="pt-btn" id="ptX">Cancel</button><button class="pt-btn pt-go" id="ptOk" style="flex:1">OK</button></div>');
    var q = m.querySelector('#ptQ'), inp = m.querySelector('#ptA');
    q.textContent = a + ' × ' + b + ' = ?';
    setTimeout(function () { inp.focus(); }, 50);
    function check() {
      if (parseInt(inp.value, 10) === a * b) { m.remove(); fn(); return; }
      var c = m.querySelector('.pt-card'); c.classList.remove('pt-shake'); void c.offsetWidth; c.classList.add('pt-shake');
      ask(); q.textContent = a + ' × ' + b + ' = ?'; inp.value = '';
    }
    m.querySelector('#ptOk').addEventListener('click', check);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') check(); });
    m.querySelector('#ptX').addEventListener('click', function () { m.remove(); });
  }

  /* ---------- settings ---------- */
  function controls(onChange) {
    addCss();
    var box = document.createElement('div');
    box.style.cssText = 'display:flex;flex-direction:column;gap:12px';
    function draw() {
      var s = load();
      box.innerHTML =
        '<div><span class="pt-l">Play-time limit</span><div class="pt-seg">' +
        LIMITS.map(function (v) { return '<button type="button" data-pl="' + v + '" class="' + (s.limit === v ? 'on' : '') + '">' + (v ? v + ' min' : 'Off') + '</button>'; }).join('') +
        '</div></div>' +
        (s.limit ? '<div><span class="pt-l">When time is up, rest for</span><div class="pt-seg">' +
          RESTS.map(function (r) { return '<button type="button" data-pr="' + r[0] + '" class="' + (String(s.rest) === String(r[0]) ? 'on' : '') + '">' + r[1] + '</button>'; }).join('') +
          '</div></div>' : '') +
        '<p class="pt-status">' + statusLine() + '</p>' +
        '<p class="pt-note">Shared by Kitten Rescue and Dino Truck Smash on this device, and counts only while a game is on screen. ' +
        'The game finishes gently: a minute’s warning, then the kitten goes to bed or the dino parks the truck. ' +
        'While a limit is on, these settings ask a grown-up question first.</p>';
    }
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var s = load();
      if (b.dataset.pl != null) {
        s.limit = +b.dataset.pl;
        if (!s.limit && s.lock) { save(s); unlock(0); s = load(); }
        warned = false;
        save(s);
      } else if (b.dataset.pr != null) {
        var v = b.dataset.pr; s.rest = isNaN(v) ? v : +v;
        if (s.lock) s.lock.until = lockUntil(s.rest, s.lock.at);
        save(s);
      } else return;
      draw();
      if (onChange) onChange();
      tick();
    });
    draw();
    return box;
  }

  function openPanel(onClose, extra) {
    var s = load();
    var more = s.limit || s.lock ?
      '<div><span class="pt-l">' + (s.lock ? 'Let them play a bit more' : 'Add time to this session') + '</span><div class="pt-row">' +
      '<button class="pt-btn" data-more="5">+5 min</button><button class="pt-btn" data-more="10">+10 min</button><button class="pt-btn" data-more="15">+15 min</button>' +
      '<button class="pt-btn" data-more="0">Start fresh</button></div></div>' : '';
    var m = modal('<h2>Grown-ups</h2>' + more + '<div id="ptCtl"></div><button class="pt-btn pt-go" id="ptDone" style="min-height:52px;font-size:20px">Done</button>');
    if (extra) m.querySelector('#ptCtl').before(extra);
    m.querySelector('#ptCtl').appendChild(controls());
    m.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.more != null) {
        var x = +b.dataset.more, st = load();
        if (st.lock || !x) unlock(x);
        else { st.used -= x * 60000; save(st); warned = false; }
        m.remove(); if (onClose) onClose();
      } else if (b.id === 'ptDone') { m.remove(); if (onClose) onClose(); }
    });
    return m;
  }

  function hold(el, fn, ms) {
    var t = null;
    el.classList.add('pt-hold'); addCss();
    var end = function () { clearTimeout(t); el.classList.remove('pt-on'); };
    el.addEventListener('pointerdown', function (e) {
      e.preventDefault(); e.stopPropagation(); el.classList.add('pt-on');
      t = setTimeout(function () { end(); fn(); }, ms || 1200);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { el.addEventListener(ev, end); });
    el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } });
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  function init(o) {
    opts = o || {};
    var s = load(), now = Date.now();
    if (s.lock && s.lock.until && now >= s.lock.until) { s.lock = null; s.used = 0; save(s); }
    else if (!s.lock && hadBreak(s, now)) { s.used = 0; save(s); }
    upFired = !!s.lock;
    warned = s.limit ? s.limit * 60000 - s.used <= 60000 : false;
    localLast = now;
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { localLast = Date.now(); tick(); } });
    if (!timer) timer = setInterval(tick, 1000);
    refresh();
  }

  window.PlayTime = {
    init: init,
    locked: function () { var s = load(); return !!s.lock && !(s.lock.until && Date.now() >= s.lock.until); },
    limit: function () { return load().limit; },
    gate: gate, controls: controls, openPanel: openPanel, hold: hold, restLine: restLine,
    left: left, badge: badge
  };
})();
