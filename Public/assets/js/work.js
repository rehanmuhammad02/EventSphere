/* File: Public/assets/js/work.js - /work page: filter, search, card style, saved */
(function () {
  var root = document.getElementById('wk'); if (!root) return;
  var cards = [].slice.call(root.querySelectorAll('.wk-card'));
  var none = document.getElementById('wkNone'), q = document.getElementById('wkQ');
  var f = 'all', text = '';
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  function apply() {
    var n = 0;
    cards.forEach(function (c) {
      var ok = (f === 'all' || c.dataset.status === f) && (!text || c.dataset.text.indexOf(text) > -1);
      c.hidden = !ok; if (ok) n++;
    });
    if (none) none.hidden = n > 0;
  }
  root.querySelectorAll('[data-f]').forEach(function (b) {
    b.addEventListener('click', function () {
      f = b.dataset.f;
      root.querySelectorAll('[data-f]').forEach(function (x) { x.classList.toggle('is-on', x === b); });
      apply();
    });
  });
  if (q) q.addEventListener('input', function () { text = q.value.trim().toLowerCase(); apply(); });

  function setStyle(s) {
    root.dataset.style = s;
    root.querySelectorAll('[data-s]').forEach(function (x) { x.classList.toggle('is-on', x.dataset.s === s); });
    set('wk-style', s);
  }
  root.querySelectorAll('[data-s]').forEach(function (b) { b.addEventListener('click', function () { setStyle(b.dataset.s); }); });
  var saved = get('wk-style'); if (saved === 'framed' || saved === 'overlay') setStyle(saved);

})();