// Раздел «Работы наших мастеров»: ровная сетка фото с подписями (услуга и мастер),
// фильтры, порция до 8 фото + кнопка «Показать ещё», лайтбокс без тяжёлых
// анимаций прокрутки. Используются только собственные фото салона из js/data.js.

(function () {
  'use strict';

  var WORKS = window.WORKS || [];
  var CATEGORIES = window.WORK_CATEGORIES || [];
  var PAGE = 8;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function icon(name) {
    return '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  }

  var state = { filter: 'all', limit: PAGE, visible: [] };
  var lightbox = { root: null, index: 0, lastFocused: null };

  function categoryLabel(key) {
    var item = CATEGORIES.filter(function (c) { return c.key === key; })[0];
    return item ? item.label : '';
  }

  function filteredWorks() {
    return WORKS.filter(function (work) {
      return state.filter === 'all' || work.category === state.filter;
    });
  }

  function cardHTML(work, index) {
    var service = work.service || '';
    var master = work.master || '';
    return '<article class="work-card">' +
      '<button class="work-card__open" type="button" data-index="' + index + '"' +
        ' aria-label="Открыть фото: ' + escapeHTML(service) + (master ? ', мастер ' + escapeHTML(master) : '') + '">' +
        '<span class="work-card__media">' +
          '<img src="' + escapeHTML(work.src) + '" alt="' + escapeHTML(work.alt || service) + '"' +
            (work.width ? ' width="' + work.width + '" height="' + work.height + '"' : '') +
            ' loading="lazy" decoding="async">' +
        '</span>' +
      '</button>' +
      '<div class="work-card__caption">' +
        '<span class="work-card__service">' + escapeHTML(service) + '</span>' +
        (master ? '<span class="work-card__master">Мастер: ' + escapeHTML(master) + '</span>' : '') +
        '<button class="work-card__want" type="button" data-work-want="' + index + '">Хочу так же</button>' +
      '</div>' +
    '</article>';
  }

  function renderGrid() {
    var grid = $('#works-grid');
    var more = $('#works-more');
    if (!grid) return;

    state.visible = filteredWorks();
    var shown = state.visible.slice(0, state.limit);

    if (!shown.length) {
      grid.innerHTML = '<p class="works__empty">В этой категории пока нет фото. Посмотрите другие работы.</p>';
    } else {
      grid.innerHTML = shown.map(cardHTML).join('');
    }

    if (more) {
      var hasMore = state.visible.length > state.limit;
      more.hidden = !hasMore;
      more.textContent = 'Показать ещё';
    }
  }

  function setFilter(key, fromBar) {
    if (key === state.filter) return;
    if (!CATEGORIES.some(function (c) { return c.key === key; })) return;
    state.filter = key;
    state.limit = PAGE;
    renderGrid();
    if (fromBar && fromBar.sync) fromBar.sync(key);
  }

  function createFilterBar(container, items, activeKey, onChange) {
    if (!container) return null;
    var current = activeKey;

    function sync(key) {
      current = key;
      $$('button[data-key]', container).forEach(function (btn) {
        var active = btn.dataset.key === key;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }

    container.innerHTML = items.map(function (item) {
      var active = item.key === current;
      return '<button type="button" class="chip' + (active ? ' is-active' : '') + '"' +
        ' data-key="' + escapeHTML(item.key) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        escapeHTML(item.label) + '</button>';
    }).join('');

    function select(key) {
      if (key === current) return;
      if (!items.some(function (i) { return i.key === key; })) return;
      sync(key);
      onChange(key);
    }

    container.addEventListener('click', function (event) {
      var btn = event.target.closest('button[data-key]');
      if (btn) select(btn.dataset.key);
    });

    container.addEventListener('keydown', function (event) {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') return;
      var buttons = $$('button', container);
      var cur = buttons.indexOf(document.activeElement);
      if (cur === -1) return;
      var next;
      if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = buttons.length - 1;
      else next = (cur + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
      event.preventDefault();
      buttons[next].focus();
      select(buttons[next].dataset.key);
    });

    return { sync: sync, select: select };
  }

  /* ====================== Лайтбокс ====================== */

  function showSlide(index) {
    var list = state.visible;
    if (!list.length) return;
    lightbox.index = (index + list.length) % list.length;
    var work = list[lightbox.index];
    var img = $('#lightbox-img');
    if (!img) return;
    img.src = work.src;
    img.alt = work.alt || work.service || '';
    $('#lightbox-title').textContent = [work.service, work.master ? 'мастер ' + work.master : ''].filter(Boolean).join(' · ');
    var cat = categoryLabel(work.category);
    $('#lightbox-count').textContent = (cat ? cat + ' · ' : '') + (lightbox.index + 1) + ' / ' + list.length;
  }

  function openLightbox(index, sourceEl) {
    if (!lightbox.root) return;
    lightbox.lastFocused = sourceEl || document.activeElement;
    showSlide(index);
    lightbox.root.hidden = false;
    document.body.classList.add('is-locked');
    var closeBtn = $('.lightbox__close', lightbox.root);
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }

  function closeLightbox() {
    if (!lightbox.root || lightbox.root.hidden) return;
    lightbox.root.hidden = true;
    document.body.classList.remove('is-locked');
    var back = lightbox.lastFocused;
    if (back && back.isConnected && back.focus) back.focus({ preventScroll: true });
  }

  function initLightbox() {
    lightbox.root = $('#lightbox');
    if (!lightbox.root) return;

    $('.lightbox__close', lightbox.root).addEventListener('click', closeLightbox);
    $('.lightbox__prev', lightbox.root).addEventListener('click', function () { showSlide(lightbox.index - 1); });
    $('.lightbox__next', lightbox.root).addEventListener('click', function () { showSlide(lightbox.index + 1); });

    lightbox.root.addEventListener('click', function (event) {
      if (event.target === lightbox.root) closeLightbox();
    });

    var touchX = null;
    var touchY = null;
    lightbox.root.addEventListener('touchstart', function (event) {
      if (!event.touches || event.touches.length !== 1) return;
      touchX = event.touches[0].clientX;
      touchY = event.touches[0].clientY;
    }, { passive: true });
    lightbox.root.addEventListener('touchend', function (event) {
      if (touchX === null || !event.changedTouches || !event.changedTouches.length) return;
      var dx = event.changedTouches[0].clientX - touchX;
      var dy = event.changedTouches[0].clientY - touchY;
      touchX = null;
      touchY = null;
      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
      showSlide(lightbox.index + (dx < 0 ? 1 : -1));
    }, { passive: true });

    document.addEventListener('keydown', function (event) {
      if (lightbox.root.hidden) return;
      if (event.key === 'Escape') { event.preventDefault(); closeLightbox(); return; }
      if (event.key === 'ArrowLeft') { showSlide(lightbox.index - 1); return; }
      if (event.key === 'ArrowRight') { showSlide(lightbox.index + 1); return; }
      if (event.key === 'Tab') {
        var focusable = $$('button', lightbox.root);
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
    });
  }

  function init() {
    var filters = $('#work-filters');
    var grid = $('#works-grid');
    if (!grid) return;

    var bar = createFilterBar(filters, CATEGORIES, state.filter, function (key) {
      setFilter(key, bar);
    });
    renderGrid();
    initLightbox();

    var more = $('#works-more');
    if (more) {
      more.addEventListener('click', function () {
        state.limit += PAGE;
        renderGrid();
      });
    }

    grid.addEventListener('click', function (event) {
      var want = event.target.closest('[data-work-want]');
      if (want) {
        var idx = Number(want.dataset.workWant);
        var work = state.visible[idx];
        if (!work || !window.SalonBooking || typeof window.SalonBooking.open !== 'function') return;
        var dir = work.category === 'nails' ? 'nails' : 'salon';
        var staff = (window.BOOKING_STAFF || window.MASTERS || []).filter(function (m) { return m.name === work.master; })[0];
        var masterId = work.masterId || (staff && staff.id) || '';
        var wantName = work.priceName || work.service;
        var exact = (window.PRICES || []).filter(function (p) { return p.name === wantName; })[0];
        if (exact) window.SalonBooking.open({ direction: exact.direction, service: exact.name, masterId: masterId });
        else if (masterId) window.SalonBooking.open({ masterId: masterId, direction: dir });
        else window.SalonBooking.open({ direction: dir });
        return;
      }
      var card = event.target.closest('.work-card__open');
      if (card) openLightbox(Number(card.dataset.index), card);
    });

    window.SalonGallery = {
      setFilter: function (key) { if (bar) bar.select(key); },
      open: openLightbox,
      close: closeLightbox,
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
