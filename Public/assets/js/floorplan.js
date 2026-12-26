(function () {
  function init(root) {
    if (root.dataset.ready) return;
    root.dataset.ready = '1';
    var stage = root.querySelector('[data-stage]');
    var plane = root.querySelector('[data-plane]');
    var floor = root.querySelector('[data-floor]');
    var dataEl = root.querySelector('[data-fp-data]');
    if (!stage || !plane || !floor || !dataEl) return;

    var data = [];
    try { data = JSON.parse(dataEl.textContent || '[]'); } catch (e) { data = []; }
    var mode = root.dataset.mode;
    var canPick = root.dataset.canPick === '1';
    var payBase = root.dataset.payBase || '';
    var tiles = Array.prototype.slice.call(root.querySelectorAll('.fp-b'));
    var panel = root.querySelector('[data-panel]');
    var empty = root.querySelector('[data-empty]');
    var det = root.querySelector('[data-det]');
    var payForm = root.querySelector('[data-pay-form]');
    var hint = root.querySelector('[data-hint]');
    var small = window.matchMedia('(max-width:720px)').matches;

    var st = { rx: 56, rz: -38, zm: 1, view: small ? '2d' : '3d', sel: -1, drag: false, moved: false };

    function money(n) { return '$' + Number(n || 0).toLocaleString('en-US'); }

    function project(w, h, s, rxd, rzd) {
      var P = 2200;
      var rx = rxd * Math.PI / 180, rz = rzd * Math.PI / 180;
      var c = { minx: 1e9, maxx: -1e9, miny: 1e9, maxy: -1e9 };
      [-1, 1].forEach(function (ix) {
        [-1, 1].forEach(function (iy) {
          [-24, 62].forEach(function (z0) {
            var x = ix * w / 2 * s, y = iy * h / 2 * s;
            var x1 = x * Math.cos(rz) - y * Math.sin(rz);
            var y1 = x * Math.sin(rz) + y * Math.cos(rz);
            var y2 = y1 * Math.cos(rx) - z0 * Math.sin(rx);
            var z2 = y1 * Math.sin(rx) + z0 * Math.cos(rx);
            var k = P / (P - z2);
            var px = x1 * k, py = y2 * k;
            c.minx = Math.min(c.minx, px); c.maxx = Math.max(c.maxx, px);
            c.miny = Math.min(c.miny, py); c.maxy = Math.max(c.maxy, py);
          });
        });
      });
      return { w: c.maxx - c.minx, h: c.maxy - c.miny, cx: (c.minx + c.maxx) / 2, cy: (c.miny + c.maxy) / 2 };
    }

    function fit(lock) {
      var w = floor.offsetWidth, h = floor.offsetHeight;
      if (!w || !h) return;
      var is3 = st.view === '3d';
      var rxv = is3 ? st.rx : 0, rzv = is3 ? st.rz : 0;
      var pad = 96;
      var maxH = 920;
      var s, H;
      if (lock && st.s) {
        s = st.s; H = st.H;
      } else {
        var avail = Math.max(240, stage.clientWidth - 48);
        s = 1;
        for (var i = 0; i < 4; i++) s *= avail / project(w, h, s, rxv, rzv).w;
        s = Math.min(s, is3 ? 1.35 : 1.6);
        var m0 = project(w, h, s * st.zm, rxv, rzv);
        if (st.zm <= 1 && m0.h + pad > maxH) {
          for (var j = 0; j < 4; j++) s *= (maxH - pad) / project(w, h, s, rxv, rzv).h;
        }
        s = s * st.zm;
        var m1 = project(w, h, s, rxv, rzv);
        H = Math.round(Math.max(is3 ? 400 : 320, Math.min(maxH, m1.h + pad)));
        st.s = s; st.H = H;
      }
      var m = project(w, h, s, rxv, rzv);
      stage.style.setProperty('--fph', H + 'px');
      plane.style.setProperty('--zm', s.toFixed(4));
      plane.style.setProperty('--rx', rxv + 'deg');
      plane.style.setProperty('--rz', rzv + 'deg');
      plane.style.setProperty('--tx', (-m.cx).toFixed(1) + 'px');
      plane.style.setProperty('--ty', (-m.cy - 8).toFixed(1) + 'px');
    }

    function setView(v) {
      st.view = v;
      root.dataset.view = v;
      root.querySelectorAll('[data-view]').forEach(function (b) {
        if (b.classList.contains('fp__btn')) b.classList.toggle('is-on', b.dataset.view === v);
      });
      if (hint) hint.hidden = v === '2d';
      fit();
    }

    function select(i) {
      st.sel = i;
      tiles.forEach(function (t) { t.classList.toggle('is-sel', Number(t.dataset.i) === i); });
      if (!panel) return;
      var b = data[i];
      if (!b) { empty.hidden = false; det.hidden = true; return; }
      empty.hidden = true;
      det.hidden = false;
      var f = function (k) { return det.querySelector('[data-f="' + k + '"]'); };
      f('number').textContent = b.number;
      var unp = b.mine && b.pay !== 'paid';
      var sKey = b.mine ? (unp ? 'unpaid' : 'mine') : b.status;
      var stEl = f('status');
      stEl.textContent = b.mine ? (unp ? 'Unpaid' : 'Yours') : (b.status === 'available' ? 'Available' : (b.status === 'reserved' ? 'Reserved' : 'Booked'));
      stEl.setAttribute('data-s', sKey);
      f('zone').textContent = b.zone;
      f('size').textContent = b.size || '—';
      f('row').textContent = b.row;
      f('priceTxt').textContent = b.price ? money(b.price) : '—';
      f('price').textContent = money(b.price);
      var who = f('who');
      if (b.status !== 'available' && b.company && !b.mine) { who.textContent = (b.status === 'reserved' ? 'Reserved by ' : 'Booked by ') + b.company; who.hidden = false; }
      else who.hidden = true;

      det.querySelectorAll('[data-act]').forEach(function (a) { a.hidden = true; });
      var show = function (k) { var a = det.querySelector('[data-act="' + k + '"]'); if (a) a.hidden = false; };
      if (b.mine && unp && b.resume) { var rl = det.querySelector('[data-resume]'); if (rl) rl.href = '/exhibitor/payments/resume/' + b.resume; show('resume'); }
      else if (b.mine) show('mine');
      else if (b.status !== 'available') { if (mode !== 'overview') show('taken'); }
      else if (mode === 'exhibitor') {
        if (canPick && payForm) { payForm.action = payBase + b.id; var btn = payForm.querySelector('button'); if (btn) btn.disabled = false; show('pay'); }
        else show('blocked');
      } else if (mode !== 'overview') show('login');
    }

    function filter(k) {
      root.querySelectorAll('[data-filter]').forEach(function (c) { c.classList.toggle('is-on', c.dataset.filter === k); });
      tiles.forEach(function (t) {
        var b = data[Number(t.dataset.i)];
        var ok = k === 'all' || (k === 'mine' ? b.mine : b.status === k);
        t.classList.toggle('is-dim', !ok);
      });
    }

    var tip = document.createElement('div');
    tip.className = 'fp__tip';
    tip.hidden = true;
    stage.appendChild(tip);

    function tipText(b) {
      var s = b.mine ? (b.pay === 'paid' ? 'Yours' : 'Unpaid') : (b.status === 'available' ? 'Available' : (b.status === 'reserved' ? 'Reserved' : 'Booked'));
      var extra = b.status === 'available' ? (b.price ? ' · ' + money(b.price) : '') : (b.company && !b.mine ? ' · ' + b.company : '');
      return '<b>' + b.number + '</b><span>' + s + extra + '</span>';
    }

    function moveTip(e) {
      var r = stage.getBoundingClientRect();
      var x = e.clientX - r.left, y = e.clientY - r.top;
      tip.style.left = Math.min(Math.max(x, 70), r.width - 70) + 'px';
      tip.style.top = Math.max(y - 14, 40) + 'px';
    }

    tiles.forEach(function (t) {
      t.addEventListener('pointerenter', function (e) {
        if (st.drag || e.pointerType === 'touch') return;
        tip.innerHTML = tipText(data[Number(t.dataset.i)]);
        tip.hidden = false;
        moveTip(e);
      });
      t.addEventListener('pointermove', function (e) { if (!tip.hidden) moveTip(e); });
      t.addEventListener('pointerleave', function () { tip.hidden = true; });
    });

    tiles.forEach(function (t) {
      t.addEventListener('click', function () {
        if (st.moved) return;
        select(Number(t.dataset.i));
        if (panel && window.matchMedia('(max-width:980px)').matches && mode !== 'admin') {
          setTimeout(function () { panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, 60);
        }
      });
      t.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t.click(); }
      });
    });

    root.querySelectorAll('[data-filter]').forEach(function (c) {
      c.addEventListener('click', function () { filter(c.dataset.filter); });
    });
    root.querySelectorAll('.fp__btn[data-view]').forEach(function (b) {
      b.addEventListener('click', function () { setView(b.dataset.view); });
    });
    root.querySelectorAll('[data-rot]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (st.view !== '3d') setView('3d');
        st.rz += Number(b.dataset.rot);
        fit();
      });
    });
    root.querySelectorAll('[data-zoom]').forEach(function (b) {
      b.addEventListener('click', function () {
        st.zm = Math.max(0.55, Math.min(1.8, st.zm + Number(b.dataset.zoom)));
        fit();
      });
    });
    var reset = root.querySelector('[data-reset]');
    if (reset) reset.addEventListener('click', function () {
      st.rx = 56; st.rz = -38; st.zm = 1;
      setView(small ? '2d' : '3d');
    });

    var sx = 0, sy = 0, down = false;
    stage.addEventListener('pointerdown', function (e) {
      if (st.view !== '3d' || e.button > 0) return;
      down = true; st.moved = false; sx = e.clientX; sy = e.clientY;
    });
    window.addEventListener('pointermove', function (e) {
      if (!down) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (!st.drag && Math.abs(dx) + Math.abs(dy) < 6) return;
      st.drag = true; st.moved = true;
      stage.classList.add('is-drag');
      st.rz += dx * 0.35;
      st.rx = Math.max(24, Math.min(80, st.rx - dy * 0.25));
      sx = e.clientX; sy = e.clientY;
      fit(true);
    });
    window.addEventListener('pointerup', function () {
      if (!down) return;
      down = false;
      stage.classList.remove('is-drag');
      st.drag = false;
      fit();
      setTimeout(function () { st.moved = false; }, 60);
    });

    if (payForm) {
      payForm.addEventListener('submit', function () {
        var b = payForm.querySelector('button');
        if (b) b.disabled = true;
      });
      window.addEventListener('pageshow', function () {
        var b = payForm.querySelector('button');
        if (b) b.disabled = false;
      });
    }

    var raf = 0;
    window.addEventListener('resize', function () {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function () { fit(); });
    });
    if (window.ResizeObserver) new ResizeObserver(function () { fit(); }).observe(stage);

    setView(st.view);
  }

  function boot() {
    document.querySelectorAll('[data-fp]').forEach(init);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();