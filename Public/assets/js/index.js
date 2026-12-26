(function () {
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var header = document.querySelector('[data-header]');
  if (header) {
    var onScroll = function () { header.classList.toggle('is-solid', window.scrollY > 24); };
    onScroll(); window.addEventListener('scroll', onScroll, { passive: true });
    var burger = header.querySelector('[data-burger]'), nav = document.getElementById('shNav');
    if (burger && nav) {
      var setMenu = function (open) { burger.setAttribute('aria-expanded', open); nav.classList.toggle('is-open', open); };
      burger.addEventListener('click', function () { setMenu(burger.getAttribute('aria-expanded') !== 'true'); });
      nav.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
      document.addEventListener('click', function (e) { if (!header.contains(e.target)) setMenu(false); });
    }
  }

  var cd = document.querySelector('[data-countdown]');
  if (cd) {
    var target = new Date(cd.getAttribute('data-target')).getTime();
    var q = function (s) { return cd.querySelector(s); };
    var pad = function (n) { return String(n).padStart(2, '0'); };
    var tick = function () {
      var s = Math.max(0, Math.floor((target - Date.now()) / 1000));
      if (!s) { cd.classList.add('is-live'); return; }
      q('[data-d]').textContent = pad(Math.floor(s / 86400));
      q('[data-h]').textContent = pad(Math.floor(s % 86400 / 3600));
      q('[data-m]').textContent = pad(Math.floor(s % 3600 / 60));
      q('[data-s]').textContent = pad(s % 60);
    };
    tick(); setInterval(tick, 1000);
  }

  var track = document.querySelector('[data-track]');
  if (track) {
    var cards = [].slice.call(track.querySelectorAll('[data-card]'));
    var markActive = function () {
      var mid = track.scrollLeft + track.clientWidth / 2, best = null, d = Infinity;
      cards.forEach(function (c) {
        var dist = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid);
        if (dist < d) { d = dist; best = c; }
      });
      cards.forEach(function (c) { c.classList.toggle('is-active', c === best); });
    };
    var step = function () { var c = cards[0]; return c ? c.offsetWidth + 18 : 280; };
    var go = function (dir) { track.scrollBy({ left: dir * step(), behavior: reduce ? 'auto' : 'smooth' }); };
    var prev = document.querySelector('[data-prev]'), next = document.querySelector('[data-next]');
    if (prev) prev.addEventListener('click', function () { go(-1); });
    if (next) next.addEventListener('click', function () { go(1); });
    track.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    });
    var raf = 0;
    track.addEventListener('scroll', function () { cancelAnimationFrame(raf); raf = requestAnimationFrame(markActive); }, { passive: true });

    var mid = cards[Math.floor((cards.length - 1) / 2)];
    if (mid) track.scrollLeft = mid.offsetLeft + mid.offsetWidth / 2 - track.clientWidth / 2;
    markActive(); window.addEventListener('resize', markActive);
    track.querySelectorAll('.hc-star').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        var on = b.getAttribute('aria-pressed') !== 'true';
        b.setAttribute('aria-pressed', on); b.textContent = on ? '★' : '☆';
      });
    });
  }

  var chips = [].slice.call(document.querySelectorAll('[data-chip]'));
  if (chips.length && !reduce) {
    var data = [];
    try { data = JSON.parse(chips[0].getAttribute('data-stats') || '[]'); } catch (e) { data = []; }
    if (data.length > 1) {
      var n = 0;
      setInterval(function () {
        n++;
        chips.forEach(function (chip, i) {
          setTimeout(function () {
            var item = data[(parseInt(chip.getAttribute('data-offset'), 10) + n) % data.length];
            chip.classList.add('is-swap');
            setTimeout(function () {
              chip.querySelector('b').textContent = item[0];
              chip.querySelector('span').textContent = item[1];
              chip.classList.remove('is-swap');
            }, 350);
          }, i * 220);
        });
      }, 3000);
    }
  }

  var faq = document.querySelector('[data-faq]');
  if (faq) {
    var items = [].slice.call(faq.querySelectorAll('.fq-item'));
    var fixHeight = function () {
      faq.style.minHeight = '';
      var keep = items.filter(function (o) { return o.classList.contains('is-open'); });
      var max = 0;
      var cells = [].slice.call(faq.querySelectorAll('.fq-a'));
      cells.forEach(function (c) { c.style.transition = 'none'; });
      items.forEach(function (t) {
        items.forEach(function (o) { o.classList.toggle('is-open', o === t); });
        max = Math.max(max, faq.offsetHeight);
      });
      items.forEach(function (o) { o.classList.toggle('is-open', keep.indexOf(o) > -1); });
      faq.offsetHeight;
      cells.forEach(function (c) { c.style.transition = ''; });
      faq.style.minHeight = max + 'px';
    };
    fixHeight();
    window.addEventListener('resize', fixHeight);
    window.addEventListener('load', fixHeight);
    items.forEach(function (item) {
      var btn = item.querySelector('.fq-q');
      btn.addEventListener('click', function () {
        var open = btn.getAttribute('aria-expanded') !== 'true';
        items.forEach(function (o) { o.classList.remove('is-open'); o.querySelector('.fq-q').setAttribute('aria-expanded', 'false'); });
        if (open) { item.classList.add('is-open'); btn.setAttribute('aria-expanded', 'true'); }
      });
    });
  }

  var gq = document.querySelector('[data-gvq]');
  if (gq) {
    var gitems = [].slice.call(gq.querySelectorAll('.gvq__i'));
    var gFix = function () {
      gq.style.minHeight = '';
      var keep = gitems.filter(function (o) { return o.classList.contains('is-open'); });
      var cells = [].slice.call(gq.querySelectorAll('.gvq__a'));
      cells.forEach(function (c) { c.style.transition = 'none'; });
      var max = 0;
      gitems.forEach(function (t) {
        gitems.forEach(function (o) { o.classList.toggle('is-open', o === t); });
        max = Math.max(max, gq.offsetHeight);
      });
      gitems.forEach(function (o) { o.classList.toggle('is-open', keep.indexOf(o) > -1); });
      gq.offsetHeight;
      cells.forEach(function (c) { c.style.transition = ''; });
      gq.style.minHeight = max + 'px';
    };
    gitems.forEach(function (item) {
      var btn = item.querySelector('.gvq__q');
      btn.addEventListener('click', function () {
        var open = btn.getAttribute('aria-expanded') !== 'true';
        gitems.forEach(function (o) { o.classList.remove('is-open'); o.querySelector('.gvq__q').setAttribute('aria-expanded', 'false'); });
        if (open) { item.classList.add('is-open'); btn.setAttribute('aria-expanded', 'true'); }
      });
    });
    gFix();
    window.addEventListener('resize', gFix);
    window.addEventListener('load', gFix);
  }

  var hw = document.querySelector('[data-hw]');
  if (hw) {
    if (reduce || !('IntersectionObserver' in window)) hw.classList.add('is-in');
    else {
      var hio = new IntersectionObserver(function (es) {
        if (es[0].isIntersecting) { hw.classList.add('is-in'); hio.disconnect(); }
      }, { threshold: 0.25 });
      hio.observe(hw);
    }
  }

  var fb = document.querySelector('[data-fb]');
  if (fb && fb.querySelector('[data-fbc]')) {
    var fcards = [].slice.call(fb.querySelectorAll('[data-fbc]')), fdots = [].slice.call(fb.querySelectorAll('[data-fbd]'));
    var fstage = fb.querySelector('[data-fbstage]'), fcur = 0, fn = fcards.length;
    if (!fn || !fstage) fcards = [];
    var fshow = function (i) {
      fcur = (i + fn) % fn;
      fcards.forEach(function (c, k) {
        var o = k - fcur;
        c.setAttribute('data-pos', Math.abs(o) > 2 ? 'far' : String(o));
        c.classList.toggle('is-active', o === 0);
        c.setAttribute('aria-hidden', o === 0 ? 'false' : 'true');
      });
      fdots.forEach(function (d, k) {
        var on = k === fcur, bar = d.firstElementChild;
        d.classList.remove('is-on'); void d.offsetWidth;
        if (on) d.classList.add('is-on');
        d.setAttribute('aria-current', on ? 'true' : 'false');
        if (bar) bar.onanimationend = on ? function () { fshow(fcur + 1); } : null;
      });
    };
    fcards.forEach(function (c, k) { c.addEventListener('click', function () { if (k !== fcur) fshow(k); }); });
    fdots.forEach(function (d, k) { d.addEventListener('click', function () { fshow(k); }); });
    var fpause = function (v) { fb.classList.toggle('is-paused', v); };
    fb.addEventListener('mouseenter', function () { fpause(true); });
    fb.addEventListener('mouseleave', function () { fpause(false); });
    fb.addEventListener('focusin', function () { fpause(true); });
    fb.addEventListener('focusout', function () { fpause(false); });
    fstage.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); fshow(fcur + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); fshow(fcur - 1); }
    });
    var fx = null;
    fstage.addEventListener('pointerdown', function (e) { fx = e.clientX; });
    fstage.addEventListener('pointerup', function (e) {
      if (fx === null) return; var dx = e.clientX - fx; fx = null;
      if (Math.abs(dx) > 50) fshow(fcur + (dx < 0 ? 1 : -1));
    });
    fshow(0);
  }

  var scStage = document.querySelector('[data-sc]');
  if (scStage) {
    var scCards = [].slice.call(scStage.querySelectorAll('[data-sccard]')), scSlides = [].slice.call(scStage.querySelectorAll('[data-scslide]'));
    var scScreen = scStage.querySelector('.sc__screen'), scSweep = scStage.querySelector('[data-scsweep]'), scN = scCards.length, scCur = 0, scPrev = -1, scTimer = null;
    var scMetrics = function () {
      var cs = getComputedStyle(scStage), g = function (n) { return parseFloat(cs.getPropertyValue(n)) || 0; };
      return { cw: g('--cw'), ph: g('--ph'), gap: g('--gap') };
    };
    var scLayout = function () {
      var m = scMetrics(), step = m.cw + m.gap, near = m.ph / 2 + m.cw / 2 + m.gap;
      scCards.forEach(function (card, k) {
        var off = ((k - scCur) % scN + scN) % scN; if (off > scN / 2) off -= scN;
        var jump = card._off !== undefined && Math.abs(off - card._off) > 1;
        card._off = off;
        if (jump) { card.style.transition = 'none'; void card.offsetWidth; }
        var a = Math.abs(off), sign = off < 0 ? -1 : 1;
        var x = off === 0 ? 0 : sign * near + (off - sign) * step;
        var lim = window.innerWidth <= 560 ? 2 : 3;
        card.style.transform = 'translateX(' + x + 'px) scale(' + (off === 0 ? .82 : 1 - Math.max(0, a - 1) * .05) + ')';
        card.style.opacity = off === 0 || a > lim ? 0 : (a === lim ? .35 : 1);
        card.style.filter = a >= 2 ? 'blur(' + (a - 1) * 1.2 + 'px)' : 'none';
        card.style.zIndex = String(10 - a);
        if (jump) { void card.offsetWidth; card.style.transition = ''; }
      });
    };
    var scShow = function (i, animate) {
      scPrev = scCur; scCur = (i + scN) % scN;
      scSlides.forEach(function (s, k) {
        s.classList.toggle('no-anim', !animate);
        if (k === scCur) { s.classList.remove('is-prev'); s.classList.add('is-on'); }
        else if (k === scPrev && animate) { s.classList.remove('is-on'); s.classList.add('is-prev'); }
        else { s.classList.remove('is-on', 'is-prev'); }
      });
      scScreen.classList.toggle('is-qr', scSlides[scCur].getAttribute('data-kind') === 'qr');
      if (animate && scSweep) { scSweep.classList.remove('go'); void scSweep.offsetWidth; scSweep.classList.add('go'); }
      scLayout();
    };
    scCards.forEach(function (c, k) { c.addEventListener('click', function () { if (k !== scCur) { scShow(k, true); scRestart(); } }); });
    var scRestart = function () { if (scTimer) clearInterval(scTimer); if (!reduce) scTimer = setInterval(function () { scShow(scCur - 1, true); }, 3000); };
    window.addEventListener('resize', scLayout);
    scShow(0, false);
    if (!reduce && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        if (es[0].isIntersecting) scRestart(); else if (scTimer) { clearInterval(scTimer); scTimer = null; }
      }, { threshold: 0.2 }).observe(scStage);
    } else scRestart();
  }

  var ab = document.querySelector('[data-abslider]');
  if (ab) {
    var track = ab.querySelector('[data-abtrack]'), abStep = ab.querySelector('[data-abstep]'), abBar = ab.querySelector('[data-abbar]');
    var abCards = track.children, abW = function () { return abCards[0].offsetWidth + 16; };
    var abUpdate = function () {
      var i = Math.min(abCards.length - 1, Math.round(track.scrollLeft / abW()));
      if (abStep) abStep.textContent = '0' + (i + 1);
      if (abBar) abBar.style.width = ((i + 1) / abCards.length * 100) + '%';
    };
    track.addEventListener('scroll', abUpdate, { passive: true });
    ab.querySelector('[data-abprev]').addEventListener('click', function () { track.scrollBy({ left: -abW(), behavior: 'smooth' }); });
    ab.querySelector('[data-abnext]').addEventListener('click', function () { track.scrollBy({ left: abW(), behavior: 'smooth' }); });
    track.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') track.scrollBy({ left: abW(), behavior: 'smooth' });
      if (e.key === 'ArrowLeft') track.scrollBy({ left: -abW(), behavior: 'smooth' });
    });
    abUpdate();
  }
  var counts = [].slice.call(document.querySelectorAll('[data-count]'));
  if (counts.length && !reduce && 'IntersectionObserver' in window) {
    var cio = new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        if (!en.isIntersecting) return;
        cio.unobserve(en.target);
        var el = en.target, to = parseInt(el.getAttribute('data-count'), 10) || 0, t0 = null;
        if (!to) return;
        var tick = function (t) {
          if (!t0) t0 = t;
          var p = Math.min(1, (t - t0) / 1200);
          el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3)));
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    }, { threshold: 0.4 });
    counts.forEach(function (c) { cio.observe(c); });
  }

  var sacc = document.querySelector('[data-sacc]');
  if (sacc) {
    var sitems = [].slice.call(sacc.querySelectorAll('.svb__item'));
    var sFix = function () {
      sacc.style.minHeight = '';
      var keep = sitems.filter(function (o) { return o.classList.contains('is-open'); });
      var cells = [].slice.call(sacc.querySelectorAll('.svb__a'));
      cells.forEach(function (c) { c.style.transition = 'none'; });
      var max = 0;
      sitems.forEach(function (t) {
        sitems.forEach(function (o) { o.classList.toggle('is-open', o === t); });
        max = Math.max(max, sacc.offsetHeight);
      });
      sitems.forEach(function (o) { o.classList.toggle('is-open', keep.indexOf(o) > -1); });
      sacc.offsetHeight;
      cells.forEach(function (c) { c.style.transition = ''; });
      sacc.style.minHeight = max + 'px';
    };
    sFix();
    window.addEventListener('resize', sFix);
    window.addEventListener('load', sFix);
    sitems.forEach(function (item) {
      var btn = item.querySelector('.svb__q');
      btn.addEventListener('click', function () {
        var open = btn.getAttribute('aria-expanded') !== 'true';
        sitems.forEach(function (o) { o.classList.remove('is-open'); o.querySelector('.svb__q').setAttribute('aria-expanded', 'false'); });
        if (open) { item.classList.add('is-open'); btn.setAttribute('aria-expanded', 'true'); }
      });
    });
  }

  document.querySelectorAll('[data-dd]').forEach(function (dd) {
    var btn = dd.querySelector('[data-ddbtn]');
    if (!btn) return;
    var set = function (o) { dd.classList.toggle('is-open', o); btn.setAttribute('aria-expanded', o); };
    btn.addEventListener('click', function (e) { e.stopPropagation(); set(!dd.classList.contains('is-open')); });
    document.addEventListener('click', function (e) { if (!dd.contains(e.target)) set(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') set(false); });
  });

  document.querySelectorAll('[data-svj]').forEach(function (row) {
    if (reduce || !('IntersectionObserver' in window)) { row.classList.add('is-in'); return; }
    var io = new IntersectionObserver(function (es) { es.forEach(function (en) { if (en.isIntersecting) { row.classList.add('is-in'); io.disconnect(); } }); }, { threshold: 0.35 });
    io.observe(row);
  });

  document.querySelectorAll('[data-rt]').forEach(function (root) {
    var tabs = root.querySelectorAll('[data-rttab]'), panes = root.querySelectorAll('[data-rtpane]');
    function show(i) {
      tabs.forEach(function (t, k) { t.classList.toggle('is-on', k === i); t.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
      panes.forEach(function (p, k) { p.hidden = k !== i; });
    }
    tabs.forEach(function (t, k) { t.addEventListener('click', function () { show(k); }); });
    show(0);
  });

  document.querySelectorAll('.svc').forEach(function (c) {
    c.addEventListener('pointermove', function (e) {
      var r = c.getBoundingClientRect();
      c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      c.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  });

  document.querySelectorAll('form[data-autosubmit] select').forEach(function (sel) { sel.addEventListener('change', function () { sel.form.submit(); }); });

  document.addEventListener('error', function (e) {
    var im = e.target; if (!im || im.tagName !== 'IMG' || !im.closest('.dxc__logo,.dxm__logo')) return;
    var box = im.parentNode, name = (box.closest('.dxc') ? box.closest('.dxc').querySelector('h3') : document.getElementById('dxmTitle'));
    box.textContent = String((name && name.textContent) || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase();
  }, true);

  var exData = document.getElementById('exData'), exModal = document.querySelector('[data-exmodal]');
  if (exData && exModal) {
    var list = []; try { list = JSON.parse(exData.textContent); } catch (e) { list = []; }
    var box = exModal.querySelector('[data-exbody]');
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
    var openEx = function (id) {
      var c = list.filter(function (x) { return x.id === id; })[0]; if (!c) return;
      var svg = function (d) { return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
      var IC = {
        pin: svg('<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
        web: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
        mail: svg('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 8l9 6 9-6"/>'),
        tel: svg('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>')
      };
      var item = function (ic, k, v, href) {
        if (!v) return '';
        var inner = '<i>' + ic + '</i><div><small>' + k + '</small><span>' + esc(v) + '</span></div>';
        return href ? '<a class="dxm__ic" href="' + esc(href) + '"' + (href.indexOf('http') === 0 ? ' target="_blank" rel="noopener"' : '') + '>' + inner + '</a>' : '<div class="dxm__ic">' + inner + '</div>';
      };
      var contact = item(IC.pin, 'City', c.city) +
        item(IC.web, 'Website', c.website ? c.website.replace(/^https?:\/\//, '').replace(/\/$/, '') : '', c.website) +
        item(IC.mail, 'Email', c.email, c.email ? 'mailto:' + c.email : '');
      var nb = c.booths ? c.booths.length : 0, ne = c.expos ? c.expos.length : 0;
      box.innerHTML =
        '<div class="dxm__grid">' +
        '<aside class="dxm__side" style="background:' + esc(c.tone) + '">' +
          '<span class="dxm__logo">' + (c.logo ? '<img src="' + esc(c.logo) + '" alt="" />' : esc(c.initials)) + '</span>' +
          '<h3 id="dxmTitle">' + esc(c.name) + '</h3>' +
          '<div class="dxm__meta">' + (c.category ? '<span>' + esc(c.category) + '</span>' : '') + (c.city ? '<span>' + esc(c.city) + '</span>' : '') + '</div>' +
          '<span class="dxm__ok">' + svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>').replace('width="18" height="18"', 'width="15" height="15"') + 'Approved exhibitor</span>' +
          '<div class="dxm__stats"><div><b>' + nb + '</b><small>Booth' + (nb === 1 ? '' : 's') + '</small></div><div><b>' + ne + '</b><small>Expo' + (ne === 1 ? '' : 's') + '</small></div></div>' +
          '<div class="dxm__act"><a class="dxm__main" href="/auth/login">Login to message</a>' + (c.website ? '<a class="dxm__ghost" href="' + esc(c.website) + '" target="_blank" rel="noopener">Visit website</a>' : '') + '</div>' +
        '</aside>' +
        '<div class="dxm__body">' +
          (c.tagline ? '<p class="dxm__tag">' + esc(c.tagline) + '</p>' : '') +
          (c.about ? '<h4>What they do</h4><p class="dxm__about">' + esc(c.about) + '</p>' : '') +
          (c.products && c.products.length ? '<h4>Products &amp; services</h4><div class="dxm__pills">' + c.products.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
          (contact ? '<h4>Get in touch</h4><div class="dxm__info">' + contact + '</div>' : '') +
          '<p class="dxm__note">' + svg('<rect x="4" y="11" width="16" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 018 0v3"/>') + '<span>Want to contact or message this exhibitor? <a href="/auth/register">Register</a> or <a href="/auth/login">log in</a> to get in touch.</span></p>' +
          '<h4>Taking part in</h4>' + (ne ? '<div class="dxm__part">' + c.expos.map(function (x) {
            var dt = function (d) { var y = new Date(d); return isNaN(y) ? '' : y.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
            var when = x.startDate ? dt(x.startDate) + (x.endDate && dt(x.endDate) !== dt(x.startDate) ? ' – ' + dt(x.endDate) : '') : '';
            return '<div class="dxm__ex"><div class="dxm__exh"' + (x.banner ? ' style="background-image:url(\'' + esc(x.banner) + '\')"' : '') + '><div><b>' + esc(x.title) + '</b><small>' + esc([x.location, when].filter(Boolean).join(' · ')) + '</small></div><span class="dxm__st">' + (x.state === 'live' ? 'Live now' : x.state === 'ended' ? 'Ended' : 'Upcoming') + '</span></div>' +
              '<div class="dxm__bl">' + x.booths.map(function (b) { return '<div class="dxm__bt"><b>' + esc(b.no) + '</b><span><em>' + esc(b.zone) + ' zone' + (b.status === 'reserved' ? '<i class="dxm__flag">Payment pending</i>' : '') + '</em>' + esc([b.floor, b.size].filter(Boolean).join(' · ')) + '</span></div>'; }).join('') + '</div></div>';
          }).join('') + '</div>' : '<p class="dxm__none">Approved by the organizer. No booth taken yet; it will appear here once a booth is reserved.</p>') +
        '</div></div>';
      exModal.hidden = false; document.body.classList.add('is-locked');
      var f = exModal.querySelector('[data-exclose]'); if (f) f.focus();
    };
    var closeEx = function () { exModal.hidden = true; document.body.classList.remove('is-locked'); };
    document.addEventListener('click', function (e) {
      var o = e.target.closest('[data-exopen]'); if (o) { openEx(o.getAttribute('data-exopen')); return; }
      if (e.target.closest('[data-exclose]') || e.target === exModal) closeEx();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !exModal.hidden) closeEx(); });
  }

  document.querySelectorAll('[data-gd]').forEach(function (root) {
    var tabs = root.querySelectorAll('[data-gdtab]'), panes = root.querySelectorAll('[data-gdpane]');
    var show = function (k) {
      tabs.forEach(function (t) { var on = t.getAttribute('data-gdtab') === k; t.classList.toggle('is-on', on); t.setAttribute('aria-selected', on); });
      panes.forEach(function (p) { p.hidden = p.getAttribute('data-gdpane') !== k; });
    };
    tabs.forEach(function (t) { t.addEventListener('click', function () { show(t.getAttribute('data-gdtab')); }); });
    panes.forEach(function (pane) {
      var steps = pane.querySelectorAll('[data-gdstep]'), views = pane.querySelectorAll('[data-gdview]');
      var go = function (i) {
        steps.forEach(function (s, k) { s.classList.toggle('is-on', k === i); });
        views.forEach(function (v, k) { v.hidden = k !== i; });
      };
      steps.forEach(function (s, k) { s.addEventListener('click', function () { go(k); }); });
      pane.querySelectorAll('[data-gdnext]').forEach(function (n, k) { n.addEventListener('click', function () { go((k + 1) % views.length); }); });
    });

    document.querySelectorAll('[data-gvrole]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault(); show(a.getAttribute('data-gvrole'));
        root.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      });
    });
  });

})();

(function () {
  var btt = document.querySelector('[data-btt]');
  if (!btt) {
    btt = document.createElement('button');
    btt.type = 'button';
    btt.className = 'btt';
    btt.setAttribute('data-btt', '');
    btt.setAttribute('aria-label', 'Back to top');
    btt.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
    document.body.appendChild(btt);
  }
  var scroller = null, tick = false;
  var pos = function () {
    var y = window.pageYOffset || document.documentElement.scrollTop || (document.body && document.body.scrollTop) || 0;
    if (scroller && scroller.scrollTop > y) y = scroller.scrollTop;
    return y;
  };
  var sync = function () {
    tick = false;
    btt.classList.toggle('is-on', pos() > window.innerHeight);
  };
  window.addEventListener('scroll', function (e) {
    var t = e.target;
    if (t && t !== document && t.nodeType === 1 && t.scrollTop > 0) scroller = t;
    if (!tick) { tick = true; window.requestAnimationFrame(sync); }
  }, { passive: true, capture: true });
  window.addEventListener('resize', sync);
  btt.addEventListener('click', function () {
    var smooth = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var opt = { top: 0, behavior: smooth ? 'smooth' : 'auto' };
    window.scrollTo(opt);
    if (document.body.scrollTop) document.body.scrollTo(opt);
    if (scroller) scroller.scrollTo(opt);
  });
  sync();
})();