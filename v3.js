/* ------------------------------------------------------------------
   Версия 3: живые превью в витрине и смотровая с настоящими демо.
   Без зависимостей. Если сценария нет — всё работает как ссылки.
   ------------------------------------------------------------------ */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var root = document.documentElement;

  /* ---------------- 1. Видео-превью в витрине -------------------- */

  var previews = Array.prototype.slice.call(document.querySelectorAll('video[data-preview]'));

  function startPreview(video) {
    if (!video.src) {
      video.src = video.getAttribute('data-preview');
    }
    var media = video.closest('.case-shelf__media');
    // превью всегда начинается с первого экрана, а не с середины прошлого проигрывания
    if (video.currentTime > 0.2) {
      try { video.currentTime = 0; } catch (e) {}
    }
    var play = video.play();
    if (play && typeof play.then === 'function') {
      play.then(function () {
        if (media) media.classList.add('is-live');
      }).catch(function () {});
    } else if (media) {
      media.classList.add('is-live');
    }
  }

  function stopPreview(video) {
    try { video.pause(); } catch (e) {}
  }

  if (previews.length && 'IntersectionObserver' in window && !reduceMotion.matches) {
    var loadObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          var video = entry.target;
          if (!video.src) video.src = video.getAttribute('data-preview');
          loadObserver.unobserve(video);
        }
      });
    }, { rootMargin: '600px 0px' });

    var playObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var video = entry.target;
        if (entry.isIntersecting && entry.intersectionRatio > 0.3 && !document.hidden && !showroomOpen) {
          startPreview(video);
        } else {
          stopPreview(video);
        }
      });
    }, { threshold: [0, 0.3, 0.75] });

    previews.forEach(function (video) {
      video.muted = true;
      loadObserver.observe(video);
      playObserver.observe(video);
    });

    document.addEventListener('visibilitychange', function () {
      previews.forEach(function (video) {
        if (document.hidden) stopPreview(video);
      });
    });
  }

  /* ---------------- 3. Экран на стойке --------------------------- */

  var exhibit = document.querySelector('[data-exhibit]');
  if (exhibit) {
    var screens = Array.prototype.slice.call(exhibit.querySelectorAll('.exhibit-screen'));
    var captionEl = exhibit.querySelector('[data-caption]');
    var captions = {
      lyublyu: '«Люблю, целую» · демо витрины',
      smena: '«Смена» · демо кофейни',
      luma: 'LUMA · панель записи'
    };
    var keyByLink = { 'case-flowers': 'lyublyu', 'smena': 'smena', 'luma': 'luma' };

    var showScreen = function (key) {
      if (!key || !captions[key]) return;
      screens.forEach(function (img) {
        img.classList.toggle('is-on', img.getAttribute('data-screen') === key);
      });
      if (captionEl) captionEl.textContent = captions[key];
    };

    var triggers = document.querySelectorAll('.case-shelf__item[data-case-link], .hero-case, .case-next');
    Array.prototype.forEach.call(triggers, function (node) {
      var key = keyByLink[node.getAttribute('data-case-link')] || keyByLink[(node.getAttribute('href') || '').replace('#', '')];
      if (!key) return;
      var activate = function () { showScreen(key); };
      node.addEventListener('mouseenter', activate);
      node.addEventListener('focusin', activate);
    });
  }

  /* ---------------- 2. Смотровая --------------------------------- */

  var overlay = document.getElementById('showroom');
  if (!overlay) return;

  var panel = overlay.querySelector('.showroom__panel');
  var stage = overlay.querySelector('.showroom__stage');
  var frame = overlay.querySelector('.showroom__frame');
  var iframe = overlay.querySelector('iframe');
  var titleEl = overlay.querySelector('.showroom__title');
  var externalLink = overlay.querySelector('.showroom__external');
  var tourButton = overlay.querySelector('.showroom__tour');
  var hintEl = overlay.querySelector('.showroom__hint');
  var widthEl = overlay.querySelector('[data-width]');
  var grip = overlay.querySelector('[data-grip]');
  var deviceButtons = Array.prototype.slice.call(overlay.querySelectorAll('.showroom__switch [data-device]'));
  var closers = Array.prototype.slice.call(overlay.querySelectorAll('[data-close]'));
  var showroomOpen = false;
  var lastFocus = null;

  var PRESETS = { desktop: 1440, mobile: 390 };
  var MIN_WIDTH = 320;
  var MAX_WIDTH = 1440;

  var state = {
    width: 1440,
    height: 900,
    scale: 1,
    demo: '',
    external: '',
    tour: true,
    raf: 0,
    y: 0,
    dir: 1,
    heldAt: 0,
    lastTs: 0,
    max: 0,
    doc: null,
    win: null
  };

  function layout() {
    var box = stage.getBoundingClientRect();
    var padding = 24;
    var scale = Math.min(
      (box.width - padding) / state.width,
      (box.height - padding) / state.height,
      1
    );
    if (!isFinite(scale) || scale <= 0) scale = 0.5;
    state.scale = scale;
    frame.style.setProperty('--fw', state.width + 'px');
    frame.style.setProperty('--fh', state.height + 'px');
    frame.style.setProperty('--scale', scale.toFixed(4));
    frame.setAttribute('data-device', state.width <= 600 ? 'mobile' : 'desktop');
    if (widthEl) widthEl.textContent = state.width + ' px';
    if (grip) grip.setAttribute('aria-valuenow', String(state.width));
    deviceButtons.forEach(function (button) {
      var preset = PRESETS[button.getAttribute('data-device')];
      button.setAttribute('aria-pressed', String(Math.abs(preset - state.width) < 12));
    });
    hintEl.textContent = state.width <= 600
      ? 'Так демо выглядит на телефоне: тот же код, другая ширина. Тяните правый край, чтобы проверить любую.'
      : 'Демо прокручивается само. Колесо мыши или клик останавливают тур. Тяните правый край рамки — макет перестраивается.';
  }

  function setWidth(width) {
    var next = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.round(width)));
    // «Телефон» — это ещё и другая высота: 390×844, как настоящий экран.
    var height = next <= 600 ? 844 : 900;
    state.width = next;
    state.height = height;
    layout();
  }

  function tourTick(now) {
    if (!showroomOpen || !state.tour || !state.doc) return;
    var win = state.win;
    var doc = state.doc;
    var viewport = win.innerHeight || 900;
    var maxY = Math.max(0, (doc.documentElement.scrollHeight || 0) - viewport);
    if (maxY !== state.max) state.max = maxY;

    if (!state.lastTs) state.lastTs = now;
    var dt = Math.min(120, now - state.lastTs);
    state.lastTs = now;

    if (state.heldAt) {
      if (now - state.heldAt < 1100) {
        state.raf = requestAnimationFrame(tourTick);
        return;
      }
      state.heldAt = 0;
    }

    var speed = 0.05; // пикселей за миллисекунду ≈ 50 px/с в масштабе страницы
    state.y += speed * dt * state.dir;

    if (state.y >= state.max) {
      state.y = state.max;
      state.dir = -1;
      state.heldAt = now;
    } else if (state.y <= 0) {
      state.y = 0;
      state.dir = 1;
      state.heldAt = now;
    }
    win.scrollTo(0, Math.round(state.y));
    state.raf = requestAnimationFrame(tourTick);
  }

  function stopTour() {
    state.tour = false;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
    if (tourButton) {
      tourButton.textContent = 'Продолжить тур';
      tourButton.setAttribute('aria-pressed', 'true');
    }
  }

  function resumeTour() {
    if (!state.doc) return;
    state.tour = true;
    state.lastTs = 0;
    if (tourButton) {
      tourButton.textContent = 'Пауза';
      tourButton.setAttribute('aria-pressed', 'false');
    }
    state.y = state.win ? state.win.scrollY : 0;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = requestAnimationFrame(tourTick);
  }

  function bindFrame() {
    state.doc = null;
    state.win = null;
    var doc;
    try {
      doc = iframe.contentDocument;
    } catch (e) {
      doc = null;
    }
    // iframe присылает load и для about:blank — ждём настоящий документ демо
    if (!doc || !doc.documentElement) return;
    if (doc.location && doc.location.href === 'about:blank') return;
    try {
      state.doc = doc;
      state.win = iframe.contentWindow;
      // демо может включать плавную прокрутку — туру нужна мгновенная
      doc.documentElement.style.scrollBehavior = 'auto';
      state.y = state.win.scrollY || 0;
      var halt = function () { if (state.tour) stopTour(); };
      doc.addEventListener('wheel', halt, { passive: true });
      doc.addEventListener('touchstart', halt, { passive: true });
      doc.addEventListener('pointerdown', halt);
      doc.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') {
          event.preventDefault();
          closeShowroom();
          return;
        }
        halt();
      });
      if (tourButton) tourButton.hidden = false;
      resumeTour();
    } catch (e) {
      // чужой домен — тур невозможен, но сайт виден
      if (tourButton) tourButton.hidden = true;
      hintEl.textContent = 'Это демо живёт на другом домене: прокрутите его внутри рамки.';
    }
  }

  function setDevice(device) {
    var preset = PRESETS[device];
    if (!preset) return;
    setWidth(preset);
  }

  function bindGrip() {
    if (!grip) return;
    var startX = 0;
    var startWidth = 0;
    var dragging = false;

    function move(event) {
      if (!dragging) return;
      var delta = (event.clientX - startX) / (state.scale || 1);
      setWidth(startWidth + delta);
    }

    function end() {
      if (!dragging) return;
      dragging = false;
      grip.classList.remove('is-dragging');
      document.body.classList.remove('is-resizing');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      // мягкая посадка на пресеты
      ['mobile', 'desktop'].forEach(function (name) {
        if (Math.abs(PRESETS[name] - state.width) < 26) setWidth(PRESETS[name]);
      });
    }

    function begin(event) {
      dragging = true;
      startX = event.clientX;
      startWidth = state.width;
      grip.classList.add('is-dragging');
      document.body.classList.add('is-resizing');
      // события ловим на window: указатель уходит с ручки на iframe,
      // и без этого pointermove до неё не доходит
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
      event.preventDefault();
    }

    grip.addEventListener('pointerdown', begin);
    grip.addEventListener('keydown', function (event) {
      var step = event.shiftKey ? 80 : 20;
      if (event.key === 'ArrowLeft') { setWidth(state.width - step); event.preventDefault(); }
      else if (event.key === 'ArrowRight') { setWidth(state.width + step); event.preventDefault(); }
      else if (event.key === 'Home') { setWidth(MIN_WIDTH); event.preventDefault(); }
      else if (event.key === 'End') { setWidth(MAX_WIDTH); event.preventDefault(); }
    });
  }

  bindGrip();

  function openShowroom(trigger) {
    if (showroomOpen) return;
    showroomOpen = true;
    lastFocus = trigger || document.activeElement;
    state.demo = trigger.getAttribute('data-demo') || '';
    state.external = trigger.getAttribute('data-open-url') || state.demo;
    var title = trigger.getAttribute('data-title') || 'Демо';
    var device = trigger.getAttribute('data-device-start') || 'desktop';

    previews.forEach(stopPreview);

    titleEl.textContent = title;
    iframe.setAttribute('title', 'Живое демо: ' + title);
    externalLink.href = state.external;
    overlay.hidden = false;
    root.classList.add('showroom-open');
    setDevice(device);
    layout();

    iframe.src = state.demo;
    iframe.addEventListener('load', bindFrame);

    window.requestAnimationFrame(function () {
      layout();
      var close = overlay.querySelector('.showroom__close');
      if (close) close.focus();
    });

    window.addEventListener('resize', layout);
    window.addEventListener('keydown', onKeydown);
  }

  function closeShowroom() {
    if (!showroomOpen) return;
    showroomOpen = false;
    state.tour = false;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
    state.doc = null;
    state.win = null;
    overlay.hidden = true;
    root.classList.remove('showroom-open');
    iframe.src = 'about:blank';
    window.removeEventListener('resize', layout);
    window.removeEventListener('keydown', onKeydown);
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    previews.forEach(function (video) {
      if (video.getAttribute('data-preview')) startPreview(video);
    });
  }

  function onKeydown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeShowroom();
      return;
    }
    if (event.key !== 'Tab') return;
    var focusable = panel.querySelectorAll('a[href], button:not([hidden]), iframe, [tabindex]:not([tabindex="-1"])');
    if (!focusable.length) return;
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  closers.forEach(function (node) {
    node.addEventListener('click', function (event) {
      event.preventDefault();
      closeShowroom();
    });
  });

  deviceButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      setDevice(button.getAttribute('data-device'));
    });
  });

  if (tourButton) {
    tourButton.addEventListener('click', function () {
      if (state.tour) stopTour(); else resumeTour();
    });
  }

  document.addEventListener('click', function (event) {
    var trigger = event.target.closest('[data-showroom]');
    if (!trigger) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    openShowroom(trigger);
  });

  /* Кнопки внутри кейсов ведут к той же смотровой */
  window.portfolioShowroom = { open: openShowroom, close: closeShowroom };
})();

/* --- Калькулятор ориентира по стоимости ---------------------------- */
(function () {
  var form = document.querySelector('[data-estimate]');
  if (!form) return;

  var sumEl = form.querySelector('[data-sum]');
  var termEl = form.querySelector('[data-term]');
  var sendEl = form.querySelector('[data-send]');
  var volumeGroup = form.querySelector('[data-volume]');

  var KIND = {
    vitrina: { base: 30000, days: 10, label: 'витрина' },
    catalog: { base: 50000, days: 15, label: 'каталог' },
    redesign: { base: 40000, days: 12, label: 'редизайн' }
  };
  var VOLUME = {
    s: { add: 0, days: 0, label: 'до 10 позиций' },
    m: { add: 8000, days: 5, label: '10–30 позиций' },
    l: { add: 20000, days: 12, label: 'больше 30 позиций' }
  };
  var CONTENT = {
    own: { add: 0, days: 0, label: 'материалы свои' },
    help: { add: 7000, days: 3, label: 'нужна помощь с текстами' },
    full: { add: 12000, days: 7, label: 'тексты и подбор фото' }
  };
  var SPEED = {
    normal: { price: 1, days: 1, label: 'обычный срок' },
    rush: { price: 1.3, days: 0.6, label: 'срочно' }
  };

  function money(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }


  function plural(n, one, few, many) {
    var tail = n % 100;
    if (tail >= 11 && tail <= 14) return many;
    tail = n % 10;
    if (tail === 1) return one;
    if (tail >= 2 && tail <= 4) return few;
    return many;
  }

  function read(name) {
    var el = form.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : '';
  }

  function render() {
    var kind = KIND[read('kind')] || KIND.vitrina;
    var content = CONTENT[read('content')] || CONTENT.own;
    var speed = SPEED[read('speed')] || SPEED.normal;
    var isCatalog = read('kind') === 'catalog';
    var volume = isCatalog ? (VOLUME[read('volume')] || VOLUME.s) : VOLUME.s;

    if (volumeGroup) volumeGroup.hidden = !isCatalog;

    var base = kind.base + (isCatalog ? volume.add : 0) + content.add;
    var low = Math.round(base * speed.price / 1000) * 1000;
    var high = Math.round(base * speed.price * 1.25 / 1000) * 1000;
    var days = Math.round((kind.days + (isCatalog ? volume.days : 0) + content.days) * speed.days);
    var daysHigh = Math.max(days + 3, Math.round(days * 1.35));

    if (sumEl) sumEl.textContent = money(low) + ' – ' + money(high) + ' ₽';
    if (termEl) {
      termEl.textContent = 'примерно ' + days + '–' + daysHigh + ' рабочих ' + plural(daysHigh, 'день', 'дня', 'дней');
    }

    if (sendEl) {
      var text = 'Здравствуйте! Прикинул на сайте: ' + kind.label +
        (isCatalog ? ', ' + volume.label : '') +
        ', ' + content.label + ', ' + speed.label +
        '. Вышло ' + money(low) + '–' + money(high) + ' ₽ и ' + days + '–' + daysHigh + ' рабочих дней. Обсудим?';
      sendEl.href = 'https://t.me/IOpaWho?text=' + encodeURIComponent(text);
    }
  }

  form.addEventListener('change', render);
  render();
})();
