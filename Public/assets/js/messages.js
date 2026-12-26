/* File: Public/assets/js/messages.js
   Messages (chat) page: conversations, thread, send, live polling. */
(function () {
  var dataEl = document.getElementById('msData');
  if (!dataEl) return;
  var data = JSON.parse(dataEl.textContent);
  var base = data.base;                 
  var $ = function (id) { return document.getElementById(id); };

  var root = $('ms'), convsEl = $('msConvs'), noneEl = $('msNone'), peopleEl = $('msPeople');
  var searchEl = $('msSearch'), rolesEl = $('msRoles'), blankEl = $('msBlank'), chatEl = $('msChat');
  var scrollEl = $('msScroll'), msgsEl = $('msMsgs'), emptyEl = $('msEmpty'), formEl = $('msForm');
  var textEl = $('msText'), sendBtn = $('msSend'), errEl = $('msError');

  var state = { conversations: data.conversations || [], active: null, ids: {}, lastId: '', seenUpTo: '', role: '', busy: false };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function avatar(person, extra) {
    var a = el('span', 'ms-avatar ms-avatar--' + (person.role || 'x') + (extra ? ' ' + extra : ''));
    a.setAttribute('aria-hidden', 'true');
    a.textContent = (person.name || '?').charAt(0).toUpperCase();
    if (person.img) {
      var img = document.createElement('img');
      img.src = person.img; img.alt = ''; img.referrerPolicy = 'no-referrer'; img.loading = 'lazy';
      img.onerror = function () { img.remove(); };
      a.appendChild(img);
    }
    return a;
  }
  function roleTag(role) { return el('span', 'ms-role ms-role--' + role, role === 'admin' ? 'Organizer' : role); }
  function timeOf(iso) { return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
  function sameDay(a, b) { return a.toDateString() === b.toDateString(); }
  function dayName(iso) {
    var d = new Date(iso), now = new Date(), y = new Date(); y.setDate(now.getDate() - 1);
    if (sameDay(d, now)) return 'Today';
    if (sameDay(d, y)) return 'Yesterday';
    return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function shortTime(iso) {
    if (!iso) return '';
    var d = new Date(iso), now = new Date();
    return sameDay(d, now) ? timeOf(iso) : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
  }
  function showError(msg) { errEl.textContent = msg || ''; errEl.hidden = !msg; }
  function nearBottom() { return scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight < 140; }
  function toBottom() { scrollEl.scrollTop = scrollEl.scrollHeight; }
  function api(path, opts) {
    return fetch(base + path, Object.assign({ credentials: 'same-origin', headers: { Accept: 'application/json' } }, opts || {}))
      .then(function (r) { return r.json().catch(function () { return { ok: false }; }).then(function (j) { j.status = r.status; return j; }); });
  }

  /* ---------- conversations list ---------- */
  function renderConvs() {
    convsEl.textContent = '';
    noneEl.hidden = state.conversations.length > 0 || !peopleEl.hidden;
    state.conversations.forEach(function (c) {
      var li = el('li');
      var b = el('button', 'ms-row' + (state.active && state.active.id === c.id ? ' is-active' : '') + (c.unread ? ' has-unread' : ''));
      b.type = 'button';
      b.appendChild(avatar(c.other));
      var body = el('div', 'ms-row__body');
      var top = el('div', 'ms-row__top');
      top.appendChild(el('span', 'ms-row__name', c.other.name));
      top.appendChild(el('span', 'ms-row__time', shortTime(c.at)));
      var bottom = el('div', 'ms-row__bottom');
      bottom.appendChild(el('span', 'ms-row__last', (c.lastMine ? 'You: ' : '') + c.last));
      if (c.unread) bottom.appendChild(el('span', 'ms-badge', c.unread > 99 ? '99+' : String(c.unread)));
      body.appendChild(top); body.appendChild(bottom);
      b.appendChild(body);
      b.addEventListener('click', function () { openThread('c=' + encodeURIComponent(c.id)); });
      li.appendChild(b);
      convsEl.appendChild(li);
    });
  }

  /* ---------- thread ---------- */
  function renderHead() {
    var a = state.active;
    var av = avatar(a.other); av.id = 'msHeadAvatar';
    $('msHeadAvatar').replaceWith(av);
    $('msHeadName').textContent = a.other.name;
    var r = roleTag(a.other.role); r.id = 'msHeadRole';
    $('msHeadRole').replaceWith(r);
  }

  var lastDayShown = '';
  function addDay(iso) {
    var key = new Date(iso).toDateString();
    if (key !== lastDayShown) { msgsEl.appendChild(el('div', 'ms-day', dayName(iso))); lastDayShown = key; }
  }
  function tickFor(m) {
    var t = el('span', 'ms-tick' + (m.read || (state.seenUpTo && m.id <= state.seenUpTo) ? ' is-seen' : ''), '✓✓');
    t.dataset.id = m.id; t.title = t.classList.contains('is-seen') ? 'Seen' : 'Delivered';
    return t;
  }
  function addMessage(m, pending) {
    if (m.id && state.ids[m.id]) return;
    if (m.id) { state.ids[m.id] = true; if (m.id > state.lastId) state.lastId = m.id; }
    addDay(m.at);
    var wrap = el('div', 'ms-msg ms-msg--' + (m.mine ? 'mine' : 'theirs') + (pending ? ' is-pending' : ''));
    if (m.id) wrap.dataset.id = m.id;
    wrap.appendChild(el('div', 'ms-bubble', m.text));       // textContent: koi HTML nahi chalta
    var meta = el('div', 'ms-meta');
    meta.appendChild(el('span', null, timeOf(m.at)));
    if (m.mine && !pending) meta.appendChild(tickFor(m));
    wrap.appendChild(meta);
    msgsEl.appendChild(wrap);
    return wrap;
  }
  function renderThread(active) {
    state.active = active; state.ids = {}; state.lastId = ''; state.seenUpTo = active.seenUpTo || ''; lastDayShown = '';
    msgsEl.textContent = '';
    blankEl.hidden = true; chatEl.hidden = false; root.classList.add('is-thread');
    renderHead();
    active.messages.forEach(function (m) { addMessage(m); });
    emptyEl.hidden = active.messages.length > 0;
    showError('');
    toBottom();
    renderConvs();
    textEl.focus({ preventScroll: true });
  }
  function applySeen(upTo) {
    if (!upTo) return;
    state.seenUpTo = upTo;
    msgsEl.querySelectorAll('.ms-tick').forEach(function (t) {
      if (t.dataset.id <= upTo) { t.classList.add('is-seen'); t.title = 'Seen'; }
    });
  }

  function openThread(query, keepUrl) {
    return api('/thread?' + query).then(function (res) {
      if (!res.ok) { showError('Could not open this conversation.'); return; }
      // list mein is conversation ka unread 0
      state.conversations.forEach(function (c) { if (c.id === res.active.id) c.unread = 0; });
      renderThread(res.active);
      if (!keepUrl && window.history && history.replaceState) {
        history.replaceState(null, '', base + (res.active.id ? '?c=' + res.active.id : '?to=' + res.active.other.id));
      }
    });
  }

  /* ---------- send ---------- */
  function autosize() { textEl.style.height = 'auto'; textEl.style.height = Math.min(textEl.scrollHeight, 140) + 'px'; }
  textEl.addEventListener('input', autosize);
  textEl.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); formEl.requestSubmit(); }
  });

  formEl.addEventListener('submit', function (e) {
    e.preventDefault();
    var text = textEl.value.trim();
    if (!text || !state.active || state.busy) return;
    state.busy = true; sendBtn.disabled = true; showError('');

    var body = new URLSearchParams();
    body.set('_csrf', data.csrf); body.set('text', text);
    if (state.active.id) body.set('conversationId', state.active.id); else body.set('to', state.active.other.id);

    var temp = addMessage({ mine: true, text: text, at: new Date().toISOString() }, true);
    emptyEl.hidden = true; toBottom();
    textEl.value = ''; autosize();

    api('/send', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() })
      .then(function (res) {
        if (temp) temp.remove();
        if (!res.ok) {
          textEl.value = text; autosize();
          showError(res.status === 403 ? 'Session expired. Refresh the page and try again.' : (res.error || 'Could not send. Try again.'));
          return;
        }
        if (!state.active.id) {
          state.active.id = res.conversationId;
          if (window.history && history.replaceState) history.replaceState(null, '', base + '?c=' + res.conversationId);
        }
        addMessage(res.message);
        toBottom();
        poll();
      })
      .catch(function () { if (temp) temp.remove(); textEl.value = text; autosize(); showError('Network problem. Try again.'); })
      .then(function () { state.busy = false; sendBtn.disabled = false; textEl.focus(); });
  });

  /* ---------- live updates (har 4 second) ---------- */
  var timer = null, polling = false;
  function poll() {
    if (polling || document.hidden) return;
    polling = true;
    var q = '/poll?c=' + encodeURIComponent(state.active && state.active.id || '') + (state.lastId ? '&after=' + state.lastId : '');
    api(q).then(function (res) {
      if (!res.ok) return;
      state.conversations = res.conversations;
      if (state.active && res.messages.length) {
        var stick = nearBottom();
        res.messages.forEach(function (m) { addMessage(m); });
        emptyEl.hidden = true;
        if (stick) toBottom();
      }
      if (state.active) applySeen(res.seenUpTo);
      if (peopleEl.hidden) renderConvs();
    }).catch(function () {}).then(function () { polling = false; });
  }
  function startPolling() { clearInterval(timer); timer = setInterval(poll, 4000); }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });

  /* ---------- search people ---------- */
  var searchTimer = null;
  function showPeople(on) {
    peopleEl.hidden = !on; convsEl.hidden = on; rolesEl.hidden = !on;
    noneEl.hidden = on || state.conversations.length > 0;
  }
  function loadPeople() {
    var q = searchEl.value.trim();
    api('/people?q=' + encodeURIComponent(q) + (state.role ? '&role=' + state.role : '')).then(function (res) {
      peopleEl.textContent = '';
      peopleEl.appendChild(el('div', 'ms-people__label', q ? 'Results' : 'People'));
      var list = (res && res.people) || [];
      if (!list.length) peopleEl.appendChild(el('div', 'ms-people__none', 'No one found.'));
      list.forEach(function (p) {
        var b = el('button', 'ms-row'); b.type = 'button';
        b.appendChild(avatar(p));
        var body = el('div', 'ms-row__body');
        body.appendChild(el('span', 'ms-row__name', p.name));
        var sub = el('div'); sub.appendChild(roleTag(p.role)); body.appendChild(sub);
        b.appendChild(body);
        b.addEventListener('click', function () {
          searchEl.value = ''; showPeople(false);
          openThread('to=' + encodeURIComponent(p.id));
        });
        peopleEl.appendChild(b);
      });
    });
  }
  searchEl.addEventListener('focus', function () { showPeople(true); loadPeople(); });
  searchEl.addEventListener('input', function () { clearTimeout(searchTimer); searchTimer = setTimeout(loadPeople, 250); });
  searchEl.addEventListener('keydown', function (e) { if (e.key === 'Escape') { searchEl.value = ''; searchEl.blur(); showPeople(false); renderConvs(); } });
  rolesEl.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-role]'); if (!b) return;
    state.role = b.dataset.role;
    rolesEl.querySelectorAll('button').forEach(function (x) { x.classList.toggle('is-active', x === b); });
    loadPeople();
  });
  document.addEventListener('click', function (e) {
    if (!peopleEl.hidden && !e.target.closest('.ms-side')) { showPeople(false); renderConvs(); }
  });

  $('msBack').addEventListener('click', function () { root.classList.remove('is-thread'); state.active = null; blankEl.hidden = false; chatEl.hidden = true; renderConvs(); });

  renderConvs();
  if (data.active) renderThread(data.active);
  startPolling();
})();