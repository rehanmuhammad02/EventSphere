/* File: Public/assets/js/pass.js - QR code + "Download PDF" (html2canvas + jsPDF) */
(function () {
  /* ---- QR ---- */
  document.querySelectorAll('.xp-qr').forEach(function (el) {
    var code = el.getAttribute('data-qr');
    try {
      var q = window.qrcode(0, 'M');
      q.addData('EVENTSPHERE|' + code);
      q.make();
      el.textContent = '';
      var img = new Image();
      img.alt = 'QR code for pass ' + code;
      img.src = q.createDataURL(8, 0);
      el.appendChild(img);
    } catch (e) { el.textContent = code; }     // library na chali to code hi dikhe
  });

  /* ---- PDF ---- */
  function ready() { return window.html2canvas && window.jspdf && window.jspdf.jsPDF; }

  function download(btn) {
    var card = document.querySelector('.xp[data-code="' + btn.getAttribute('data-pass-dl') + '"]') || document.querySelector('.xp');
    if (!card) return;
    if (!ready()) { window.print(); return; }        // CDN block ho to print -> Save as PDF
    var label = btn.querySelector('span'), old = label ? label.textContent : '';
    btn.disabled = true; if (label) label.textContent = 'Preparing PDF...';

    window.html2canvas(card, {
      scale: 3, backgroundColor: null, useCORS: true,
      onclone: function (doc) {
        var st = doc.createElement('style');
        st.textContent = '.xp-stage{background:#fff!important}.xp-cut::before,.xp-cut::after{background:#fff!important}';
        doc.head.appendChild(st);
      }
    }).then(function (canvas) {
      var pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      var w = 110, h = w * canvas.height / canvas.width, x = (210 - w) / 2, y = 26;
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15); pdf.text('EventSphere Entry Pass', 105, 16, { align: 'center' });
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', x, y, w, h);
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(100);
      pdf.text('Please carry a valid photo ID. Show this pass (QR or ID) at the entrance gate.', 105, y + h + 10, { align: 'center' });
      pdf.save('EventSphere-Pass-' + card.getAttribute('data-code') + '.pdf');
    }).catch(function () { window.print(); })
      .then(function () { btn.disabled = false; if (label) label.textContent = old; });
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-pass-dl]');
    if (b) { e.preventDefault(); download(b); }
    var p = e.target.closest('[data-pass-print]');
    if (p) { e.preventDefault(); window.print(); }
  });

  var auto = document.querySelector('[data-pass-dl][data-auto]');
  if (auto) window.addEventListener('load', function () { setTimeout(function () { download(auto); }, 400); });
})();