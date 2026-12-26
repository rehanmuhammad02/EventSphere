(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---- Expos list: search + chips ---- */
  var grid = $('#axExpoGrid');
  if (grid) {
    var q = $('#axExpoSearch'), cur = 'all', none = $('#axExpoNone');
    var run = function () {
      var term = (q.value || '').trim().toLowerCase(), shown = 0;
      $$('.ax-card', grid).forEach(function (c) {
        var okF = cur === 'all' || (cur === 'mine' ? c.dataset.mine === '1' : c.dataset.phase === cur);
        var ok = okF && (!term || c.dataset.search.indexOf(term) > -1);
        c.hidden = !ok; if (ok) shown++;
      });
      if (none) none.hidden = shown > 0;
    };
    q.addEventListener('input', run);
    $$('#axExpoChips .ax-chip').forEach(function (b) {
      b.addEventListener('click', function () {
        cur = b.dataset.f;
        $$('#axExpoChips .ax-chip').forEach(function (x) { x.classList.toggle('is-on', x === b); });
        run();
      });
    });
  }

  /* ---- Expo hub: tabs ---- */
  var tabs = $$('.ax-tab');
  if (tabs.length) {
    var show = function (name, push) {
      tabs.forEach(function (t) { var on = t.dataset.tab === name; t.classList.toggle('is-on', on); t.setAttribute('aria-selected', String(on)); });
      ['schedule', 'exhibitors', 'floor'].forEach(function (n) { var p = $('#panel-' + n); if (p) p.hidden = n !== name; });
      if (push) { try { var u = new URL(location.href); u.searchParams.set('tab', name); u.searchParams.delete('msg'); history.replaceState(null, '', u.pathname + u.search); } catch (e) {} }
    };
    tabs.forEach(function (t) { t.addEventListener('click', function () { show(t.dataset.tab, true); }); });

    /* schedule: type chips + "My plan" */
    var typeChips = $$('#axTypeChips .ax-chip');
    typeChips.forEach(function (b) {
      b.addEventListener('click', function () {
        typeChips.forEach(function (x) { x.classList.toggle('is-on', x === b); });
        var f = b.dataset.type, any = 0;
        $$('.ax-sess').forEach(function (s) {
          var ok = f === 'all' || (f === 'mine' ? s.dataset.mine === '1' : s.dataset.type === f);
          s.hidden = !ok; if (ok) any++;
        });
        $$('[data-day]').forEach(function (g) { g.hidden = !$$('.ax-sess:not([hidden])', g).length; });
        var n = $('#axSessNone'); if (n) n.hidden = any > 0;
      });
    });

    /* exhibitors: search + category */
    var es = $('#axExSearch'), ec = $('#axExCat');
    if (es && ec) {
      var runEx = function () {
        var t = es.value.trim().toLowerCase(), c = ec.value, n = 0;
        $$('#axExGrid .ax-ex').forEach(function (x) {
          var ok = (!c || x.dataset.cat === c) && (!t || x.dataset.search.indexOf(t) > -1);
          x.hidden = !ok; if (ok) n++;
        });
        $('#axExCount').textContent = n + (n === 1 ? ' exhibitor' : ' exhibitors');
        $('#axExNone').hidden = n > 0;
      };
      es.addEventListener('input', runEx); ec.addEventListener('change', runEx);
    }

    /* floor plan: zone chips + find */
    var zone = 'all', find = $('#axFloorFind');
    var runFloor = function () {
      var t = find ? find.value.trim().toLowerCase() : '';
      $$('#axFloor .ax-booth').forEach(function (b) {
        var inZone = zone === 'all' || b.dataset.zone === zone;
        var hit = !!t && b.dataset.find.indexOf(t) > -1;
        b.classList.toggle('is-dim', !inZone || (!!t && !hit));
        b.classList.toggle('is-hit', hit && inZone);
      });
    };
    if (find) find.addEventListener('input', runFloor);
    $$('#axZoneChips .ax-chip').forEach(function (b) {
      b.addEventListener('click', function () {
        zone = b.dataset.zone;
        $$('#axZoneChips .ax-chip').forEach(function (x) { x.classList.toggle('is-on', x === b); });
        runFloor();
      });
    });
  }

  /* ---- Exhibitor profile: appointment dialog ---- */
  var dlg = $('#axAppt');
  if (dlg && typeof dlg.showModal === 'function') {
    $$('[data-open-appt]').forEach(function (b) { b.addEventListener('click', function () { dlg.showModal(); }); });
    $$('[data-close-appt]').forEach(function (b) { b.addEventListener('click', function () { dlg.close(); }); });
    dlg.addEventListener('click', function (e) {
      var r = dlg.getBoundingClientRect();
      if (e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) dlg.close();
    });
  }
})();