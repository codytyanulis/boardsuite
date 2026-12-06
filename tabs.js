// App pages: the sidebar links (/flightboard#hours) pick which tab panel shows.
(function () {
  var panels = Array.prototype.slice.call(document.querySelectorAll('.panel'));
  var app = location.pathname.replace(/\/|\.html$/g, '');
  var links = Array.prototype.slice.call(document.querySelectorAll('.side a[data-app="' + app + '"]'));
  function show() {
    var h = location.hash.slice(1);
    if (!document.getElementById('tab-' + h)) h = panels.length ? panels[0].id.slice(4) : '';
    panels.forEach(function (p) { p.hidden = p.id !== 'tab-' + h; });
    links.forEach(function (a) { if (a.dataset.tab === h) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  }
  window.addEventListener('hashchange', function () { show(); window.scrollTo(0, 0); });
  show();
  var m = document.querySelector('.menu');
  if (m && window.matchMedia('(max-width: 820px)').matches) m.open = false;
})();
