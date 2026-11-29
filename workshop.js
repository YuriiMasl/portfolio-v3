/* Native scrolling. Artwork stays attached to the frame; no floating layers.
   The comparison works without animation libraries and with reduced motion. */
(function () {
  'use strict';
  document.querySelectorAll('.compare').forEach(function (box) {
    var range = box.querySelector('.cmp-range');
    if (!range) return;
    function paint() {
      box.style.setProperty('--split', range.value + '%');
      range.setAttribute('aria-valuetext', 'Показано ' + range.value + '% версии «стало»');
    }
    range.addEventListener('input', paint);
    range.addEventListener('change', paint);
    paint();
  });

  // Native horizontal scrolling keeps vertical page gestures untouched.
  var track = document.querySelector('.hero-cases__track');
  if (track) {
    var cards = Array.prototype.slice.call(track.querySelectorAll('.hero-case'));
    var controls = document.querySelector('.hero-cases__controls');
    var previous = controls.querySelector('[data-hero-prev]');
    var next = controls.querySelector('[data-hero-next]');
    var count = controls.querySelector('[data-hero-count]');
    var current = 0;
    controls.hidden = false;
    function updateCases() {
      var left = track.getBoundingClientRect().left;
      var distance = Infinity;
      cards.forEach(function (card, index) {
        var delta = Math.abs(card.getBoundingClientRect().left - left);
        if (delta < distance) { distance = delta; current = index; }
      });
      var label = (current + 1) + ' / ' + cards.length;
      if (count.textContent !== label) count.textContent = label;
      previous.disabled = current === 0;
      next.disabled = current === cards.length - 1;
    }
    function moveCase(direction) {
      var index = Math.max(0, Math.min(cards.length - 1, current + direction));
      var delta = cards[index].getBoundingClientRect().left - track.getBoundingClientRect().left;
      track.scrollTo({ left: track.scrollLeft + delta, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }
    previous.addEventListener('click', function () { moveCase(-1); });
    next.addEventListener('click', function () { moveCase(1); });
    track.addEventListener('scroll', updateCases, { passive: true });
    window.addEventListener('resize', updateCases);
    updateCases();
  }

  var bar = document.querySelector('.scroll-progress span');
  var scheduled = false;
  function updateProgress() {
    var total = document.documentElement.scrollHeight - window.innerHeight;
    if (bar) bar.style.width = (total > 0 ? window.scrollY / total * 100 : 0) + '%';
    scheduled = false;
  }
  window.addEventListener('scroll', function () {
    if (!scheduled) { scheduled = true; requestAnimationFrame(updateProgress); }
  }, { passive: true });
  window.addEventListener('resize', updateProgress);
  updateProgress();

  document.querySelectorAll('.mobile-menu__panel a').forEach(function (link) {
    link.addEventListener('click', function () {
      var menu = link.closest('.mobile-menu');
      if (menu) menu.open = false;
    });
  });
}());
