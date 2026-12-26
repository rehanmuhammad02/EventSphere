(function () {
  var box = document.getElementById('adCount');
  if (!box) return;
  var start = new Date(box.getAttribute('data-start'));     // browser ke local time mein
  if (isNaN(start)) return;
  var el = {}; ['d', 'h', 'm', 's'].forEach(function (u) { el[u] = box.querySelector('[data-u="' + u + '"]'); });
  var pad = function (n) { return String(n).padStart(2, '0'); };

  function tick() {
    var ms = start - new Date();
    if (ms <= 0) { box.outerHTML = '<p class="ad-live-note">The expo has started. Show your pass at the gate.</p>'; clearInterval(t); return; }
    var s = Math.floor(ms / 1000);
    el.d.textContent = Math.floor(s / 86400);
    el.h.textContent = pad(Math.floor(s % 86400 / 3600));
    el.m.textContent = pad(Math.floor(s % 3600 / 60));
    el.s.textContent = pad(s % 60);
  }
  var t = setInterval(tick, 1000); tick();
})();