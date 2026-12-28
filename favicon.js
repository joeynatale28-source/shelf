/* The tab icon: black on a light system, white on a dark one, and it changes the moment the system does.
   favicon.svg has its own light/dark rule, but browsers read that rule once, when the icon loads, and keep that picture;
   Safari versions without SVG icons never see it. So the page names the right file and swaps it on a change.
   It follows the system, not Shelf's own theme, because the tab strip does: a white icon on a light tab can't be seen. */
(function () {
  if (!window.matchMedia) return; // the plain links in the page stay
  var dark = matchMedia('(prefers-color-scheme: dark)'), shown = null;
  function paint() {
    var name = dark.matches ? 'dark' : 'light'; if (name === shown) return; shown = name;
    ['png', 'svg'].forEach(function (type) {
      var old = document.getElementById('fav-' + type); if (!old) return;
      // Browsers notice a new icon reliably only when the link itself is replaced
      var link = old.cloneNode(); link.setAttribute('href', 'assets/favicon-' + name + '.' + type + '?v=13'); old.parentNode.replaceChild(link, old);
    });
  }
  paint();
  if (dark.addEventListener) dark.addEventListener('change', paint); else if (dark.addListener) dark.addListener(paint);
  // A change made while the tab was asleep or restored from the back/forward cache
  document.addEventListener('visibilitychange', paint); window.addEventListener('pageshow', paint);
})();
