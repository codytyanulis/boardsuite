// Tab strip on the app pages: click or arrow keys switch panels; #hash opens a tab.
(function () {
  var tabs = Array.prototype.slice.call(document.querySelectorAll('[role=tab]'));
  function show(i, focus) {
    tabs.forEach(function (t, j) {
      var on = i === j;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    });
    if (focus) tabs[i].focus();
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { show(i); history.replaceState(null, '', '#' + t.textContent.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')); });
    t.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') show((i + 1) % tabs.length, true);
      if (e.key === 'ArrowLeft') show((i - 1 + tabs.length) % tabs.length, true);
    });
  });
  var h = location.hash.slice(1);
  tabs.forEach(function (t, i) { if (h && t.textContent.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') === h) show(i); });
})();
