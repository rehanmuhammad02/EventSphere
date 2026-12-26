(function () {
  var m = document.getElementById('aaModal'); if (!m) return;
  var $ = function (id) { return document.getElementById(id); };
  function el(t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; }
  var fmt = function (v) { return new Date(v).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); };

  function open(d) {
    $('aaName').textContent = d.name; $('aaEmail').textContent = d.email;
    $('aaAv').textContent = (d.name || '?').charAt(0).toUpperCase();
    var dl = $('aaDl'); dl.textContent = '';
    [['Phone', d.phone], ['City', d.city], ['Company / University', d.organization], ['Job title', d.jobTitle], ['Interests', d.interests],
     ['Account status', d.status], ['Profile', d.profileDone ? 'Complete' : 'Incomplete']].forEach(function (r) {
      var w = el('div'); w.appendChild(el('dt', null, r[0])); w.appendChild(el('dd', null, r[1] || '-')); dl.appendChild(w);
    });
    var ul = $('aaPasses'); ul.textContent = '';
    if (!d.passes.length) ul.appendChild(el('li', 'aa-muted', 'No entry pass yet.'));
    d.passes.forEach(function (p) {
      var li = el('li');
      var a = el('div'); a.appendChild(el('strong', null, p.title)); a.appendChild(el('span', 'aa-muted', fmt(p.start) + ' - ' + fmt(p.end) + ' · ' + p.location));
      li.appendChild(a);
      li.appendChild(el('span', 'aa-pass aa-pass--' + p.status, p.code + (p.status === 'attended' ? ' ✓ Checked in' : '')));
      ul.appendChild(li);
    });
    m.hidden = false; document.body.classList.add('aa-lock');
  }
  function close() { m.hidden = true; document.body.classList.remove('aa-lock'); }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-aa]');
    if (b) { open(JSON.parse(b.getAttribute('data-aa'))); return; }
    if (e.target.closest('[data-aa-close]') || e.target === m) close();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
})();