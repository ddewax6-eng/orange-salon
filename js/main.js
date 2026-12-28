// main.js — оркестрация главной страницы: шапка и мобильное меню, услуги и цены,
// отзывы, мастера, контакты, мобильная панель. Запись — в booking.js + api.js,
// галерея работ — в gallery.js.
// Цены, длительности и популярные услуги берутся из js/prices.js — одного
// источника с формой записи.

(function () {
  'use strict';

  var SALON = window.SALON || {};
  var DIRECTIONS = window.DIRECTIONS || [];
  var PRICES = window.PRICES || [];
  var POPULAR = window.POPULAR_SERVICES || {};
  var MASTERS = window.MASTERS || [];
  var REVIEW_STATS = window.REVIEW_STATS || [];
  var REVIEWS = window.REVIEWS || [];
  var API = window.SalonAPI;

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

  function plural(n, forms) {
    var abs = Math.abs(n) % 100;
    var last = abs % 10;
    if (abs > 10 && abs < 20) return forms[2];
    if (last > 1 && last < 5) return forms[1];
    if (last === 1) return forms[0];
    return forms[2];
  }

  function initials(name) {
    return String(name || '').trim().split(/\s+/).slice(0, 2).map(function (w) {
      return w.charAt(0).toUpperCase();
    }).join('');
  }

  function openBooking(opts) {
    if (window.SalonBooking && typeof window.SalonBooking.open === 'function') {
      window.SalonBooking.open(opts || {});
    } else {
      var target = document.getElementById('booking');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  /* ====================== Шапка и мобильное меню ====================== */

  function initHeader() {
    var header = $('.header');
    var burger = $('.burger');
    var nav = $('#nav');
    if (!header || !burger || !nav) return;

    function setMenu(open) {
      nav.classList.toggle('is-open', open);
      burger.classList.toggle('is-active', open);
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
      burger.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
    }

    burger.addEventListener('click', function () {
      setMenu(!nav.classList.contains('is-open'));
    });

    $$('a', nav).forEach(function (link) {
      link.addEventListener('click', function () { setMenu(false); });
    });

    document.addEventListener('click', function (event) {
      if (!nav.classList.contains('is-open')) return;
      if (header.contains(event.target)) return;
      setMenu(false);
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && nav.classList.contains('is-open')) {
        setMenu(false);
        burger.focus();
      }
    });

    window.addEventListener('resize', function () {
      if (window.innerWidth >= 1080) setMenu(false);
    });

    // Подсветка текущего раздела в меню (только для ссылок-якорей).
    // Считаем по положению прокрутки, а не по IntersectionObserver: высота
    // блоков меняется при раскрытии прайса, фильтров и шагов записи, и
    // наблюдатель мог оставить подсветку на соседнем разделе.
    var links = $$('.nav__link', nav).filter(function (a) { return /^#/.test(a.getAttribute('href')); });
    if (links.length) {
      var targets = links.map(function (a) {
        return { link: a, section: document.getElementById(a.getAttribute('href').slice(1)) };
      }).filter(function (t) { return t.section; });
      var spyTick = false;

      function updateSpy() {
        spyTick = false;
        var probe = window.scrollY + 150;
        var current = null;
        targets.forEach(function (t) {
          if (t.section.getBoundingClientRect().top + window.scrollY <= probe) current = t;
        });
        if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
          current = targets[targets.length - 1];
        }
        links.forEach(function (a) {
          if (current && a === current.link) a.setAttribute('aria-current', 'true');
          else a.removeAttribute('aria-current');
        });
      }

      function scheduleSpy() {
        if (spyTick) return;
        spyTick = true;
        window.requestAnimationFrame(updateSpy);
      }

      window.addEventListener('scroll', scheduleSpy, { passive: true });
      window.addEventListener('resize', scheduleSpy);
      updateSpy();
    }
  }

  /* ====================== Направления и цены ====================== */

  var VISIT_TILES = [
    { title: 'Волосы', no: '01', examples: ['Стрижка', 'Окрашивание', 'Укладка'], image: 'assets/img/work-coloring-wavy.webp', alt: 'Работа мастера салона: окрашивание и укладка волос' },
    { title: 'Ногти', no: '02', examples: ['Маникюр', 'Педикюр', 'Покрытие'], image: 'assets/img/work-manicure-pink.webp', alt: 'Работа мастера салона: маникюр в нежно-розовом покрытии' },
    { title: 'Косметология', no: '03', examples: ['Чистка', 'Пилинг', 'Уход за лицом'], image: '', alt: '' },
    { title: 'Массаж', no: '04', examples: ['Массаж лица', 'Массаж тела'], image: '', alt: '' },
    { title: 'Депиляция', no: '05', examples: ['Воск', 'Шугаринг'], image: '', alt: '' },
    { title: 'Пирсинг и татуаж', no: '06', examples: ['Прокол ушей', 'Замена украшения'], image: '', alt: '' },
  ];

  /* ---------- Прайс: 151 услуга, поиск, фильтры и аккордеон ---------- */

  var PRICE_DIR_ORDER = ['salon', 'nails', 'cosmetology', 'body', 'piercing'];
  var PRICE_CATEGORY_ORDER = {
    salon: ['Женские стрижки', 'Мужские стрижки', 'Укладки волос', 'Окрашивание', 'Текстурирование волос', 'Уход за волосами'],
    nails: ['Маникюр', 'Дизайн ногтей', 'Уход за ногтями', 'Педикюр'],
    cosmetology: ['Уходы за лицом', 'Пилинги', 'Чистки и уходы', 'Брови и ресницы', 'Массаж лица'],
    body: ['Массаж тела', 'Депиляция', 'Шугаринг'],
    piercing: ['Пирсинг и татуаж'],
  };
  var PRICE_QUICK = [
    { key: 'promo', label: 'Акции' },
    { key: 'maxPrice', label: 'до 2 000 ₽' },
    { key: 'maxTime', label: 'до 1 часа' },
  ];
  var PRICE_PROMO_KEY = 'promo';
  var priceCatalog = [];
  var priceCatalogByKey = {};
  var priceState = {
    direction: 'all',
    promo: false,
    maxPrice: false,
    maxTime: false,
    length: '',
    gender: '',
    query: '',
    openGroups: { promo: true },
    openRows: {},
  };

  function normPriceText(value) {
    return String(value == null ? '' : value)
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9]+/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normSearch(value) {
    var ss = window.SalonSearch;
    if (ss && typeof ss.normalize === 'function') return ss.normalize(value);
    return normPriceText(value);
  }

  function priceKey(name, direction) {
    return String(name || '') + '|' + String(direction || '');
  }

  function parsePriceMin(value) {
    var compact = String(value || '').replace(/\s+/g, '');
    var m = compact.match(/\d+/);
    return m ? parseInt(m[0], 10) : 0;
  }

  function parseDurationMin(value) {
    var text = String(value || '');
    var h = text.match(/(\d+)\s*ч/);
    var m = text.match(/(\d+)\s*мин/);
    var mins = (h ? parseInt(h[1], 10) * 60 : 0) + (m ? parseInt(m[1], 10) : 0);
    return mins > 0 ? mins : 0;
  }

  function shortenPriceDescription(value) {
    var text = String(value || '').replace(/\s+/g, ' ').trim();
    if (!text) return '';
    var sentences = text.match(/[^.!?…]+[.!?…]+/g) || [text];
    var out = '';
    for (var i = 0; i < sentences.length && i < 3; i++) {
      var next = sentences[i].trim();
      if (out && (out.length + next.length) > 320) break;
      out += (out ? ' ' : '') + next;
    }
    if (!out) out = text;
    if (out.length > 340) out = out.slice(0, 320).replace(/\s+\S*$/, '') + '…';
    return out;
  }

  function formatPriceLabel(price) {
    var value = String(price || '').trim();
    if (!value) return '';
    return /[-–—]/.test(value) ? value : 'от ' + value;
  }

  function buildPriceCatalog() {
    if (priceCatalog.length) return;
    var ss = window.SalonSearch;
    priceCatalog = [];
    priceCatalogByKey = {};
    PRICES.forEach(function (item, index) {
      var audience = ss && typeof ss.audienceOf === 'function' ? ss.audienceOf(item) : ['all'];
      var length = ss && typeof ss.lengthOf === 'function' ? ss.lengthOf(item) : (function () {
        var n = item.name.toLowerCase();
        if (/ниже лопаток/.test(n)) return 'below';
        if (/до лопаток|лопаток/.test(n)) return 'blades';
        if (/до плеч|плеч/.test(n)) return 'shoulders';
        if (/коротк/.test(n)) return 'short';
        if (/длинн|очень длинн/.test(n)) return 'long';
        return '';
      })();
      var entry = {
        id: 'price-item-' + index,
        category: item.category,
        direction: item.direction,
        name: item.name,
        price: item.price,
        duration: item.duration,
        desc: shortenPriceDescription(item.desc || item.full || ''),
        priceMin: parsePriceMin(item.price),
        durMin: parseDurationMin(item.duration),
        isPromo: item.category === 'Акции',
        audience: Array.isArray(audience) && audience.length ? audience.slice() : ['all'],
        length: length || '',
      };
      priceCatalog.push(entry);
      priceCatalogByKey[priceKey(entry.name, entry.direction)] = entry;
    });
  }

  function priceActiveQuery() {
    var q = normSearch(priceState.query);
    return q.length >= 2 ? q : '';
  }

  function priceAudienceMatches(audience, gender) {
    var a = Array.isArray(audience) ? audience : ['all'];
    if (gender === 'female' || gender === 'women') return a.indexOf('women') !== -1 || a.indexOf('all') !== -1;
    if (gender === 'male' || gender === 'men') return a.indexOf('men') !== -1 || a.indexOf('all') !== -1;
    if (gender === 'kids') return a.indexOf('kids') !== -1;
    return true;
  }

  // Смысловой поиск по каталогу. Если js/search.js не загрузился — простой
  // фолбэк без исключений (страница продолжает работать).
  function priceSearch(query) {
    var filters = {
      direction: priceState.direction,
      promo: priceState.promo,
      maxPrice: priceState.maxPrice,
      maxTime: priceState.maxTime,
      gender: priceState.gender,
      length: priceState.length,
    };
    var ss = window.SalonSearch;
    if (ss && typeof ss.search === 'function') {
      return ss.search(query || '', { filters: filters });
    }
    var out = [];
    var q = priceActiveQuery();
    priceCatalog.forEach(function (item) {
      if (filters.direction !== 'all' && item.direction !== filters.direction) return;
      if (filters.promo && !item.isPromo) return;
      if (!filters.promo && filters.direction && filters.direction !== 'all' && item.isPromo) return;
      if (filters.maxPrice && item.priceMin > 2000) return;
      if (filters.maxTime && item.durMin > 60) return;
      if (filters.length && item.length !== filters.length) return;
      if (filters.gender && !priceAudienceMatches(item.audience, filters.gender)) return;
      if (q && normSearch(item.name).indexOf(q) === -1) return;
      out.push({ item: item, score: 0, intents: [] });
    });
    return { items: out, total: out.length, relaxed: false, intents: [] };
  }

  function buildPriceGroups(matchedItems, query) {
    var groups = [];
    var promos = matchedItems.filter(function (item) { return item.isPromo; });
    if (promos.length) groups.push({ key: PRICE_PROMO_KEY, title: 'Акции', items: promos });

    var dirs = priceState.direction === 'all' ? PRICE_DIR_ORDER : [priceState.direction];
    dirs.forEach(function (dirKey) {
      var cats = PRICE_CATEGORY_ORDER[dirKey] || [];
      cats.forEach(function (cat) {
        var items = matchedItems.filter(function (item) {
          return !item.isPromo && item.direction === dirKey && item.category === cat;
        });
        if (items.length) groups.push({ key: dirKey + '|' + cat, title: cat, items: items });
      });
    });

    // Категории вне фиксированного порядка не теряем.
    matchedItems.forEach(function (item) {
      if (item.isPromo) return;
      var dirCats = PRICE_CATEGORY_ORDER[item.direction] || [];
      if (dirCats.indexOf(item.category) !== -1) return;
      if (priceState.direction !== 'all' && priceState.direction !== item.direction) return;
      var key = item.direction + '|' + item.category;
      var group = groups.filter(function (g) { return g.key === key; })[0];
      if (!group) {
        group = { key: key, title: item.category, items: [] };
        groups.push(group);
      }
      if (group.items.indexOf(item) === -1) group.items.push(item);
    });
    return groups;
  }

  function safePriceId(value) {
    return String(value || '').replace(/[^a-zа-я0-9]+/gi, '-');
  }

  function rangeReason(item) {
    if (!/[-–—]/.test(String(item.price || ''))) return '';
    var text = String(item.desc || '').toLowerCase();
    if (/длин|густот/.test(text)) return 'длина и густота волос';
    if (/объ[её]м/.test(text)) return 'объём работы';
    if (/покрыт|дизайн/.test(text)) return 'выбранное покрытие и дизайн';
    if (/сложност/.test(text)) return 'сложность работы';
    return 'Точную стоимость мастер подтвердит после осмотра.';
  }

  function priceRowHTML(item, groupKey) {
    var hasDesc = !!item.desc;
    var rowKey = groupKey + '::' + item.id;
    var isOpen = priceState.openRows[groupKey] === item.id;
    var tag = item.isPromo ? '<span class="price-row__tag">Акция</span>' : '';
    var content =
      '<span class="price-row__main">' +
        '<span class="price-row__name">' + tag + escapeHTML(item.name) + '</span>' +
        '<span class="price-row__dur">' + escapeHTML(item.duration) + '</span>' +
      '</span>' +
      '<span class="price-row__side">' +
        '<span class="price-row__price">' + escapeHTML(formatPriceLabel(item.price)) + '</span>' +
        (hasDesc ? '<span class="price-row__chevron" aria-hidden="true"></span>' : '') +
      '</span>';

    // Ссылка работает и без JS (якорь #booking), а с JS открывает запись
    // с уже выбранной услугой на шаге «Время».
    var bookLink = '<a class="price-row__cart" href="#booking"' +
      ' data-price-book data-dir="' + escapeHTML(item.direction) + '"' +
      ' data-name="' + escapeHTML(item.name) + '"' +
      ' aria-label="Записаться: ' + escapeHTML(item.name) + '">Записаться</a>';

    if (!hasDesc) {
      return '<li class="price-item price-item--static" data-row-key="' + escapeHTML(rowKey) + '">' +
        '<div class="price-row">' +
          '<div class="price-row__toggle price-row__toggle--static">' + content + '</div>' +
          bookLink +
        '</div>' +
      '</li>';
    }

    var descId = 'price-desc-' + safePriceId(rowKey);
    return '<li class="price-item' + (isOpen ? ' is-open' : '') + '" data-row-key="' + escapeHTML(rowKey) + '">' +
      '<div class="price-row">' +
        '<button class="price-row__toggle" type="button" aria-expanded="' + (isOpen ? 'true' : 'false') + '"' +
          ' aria-controls="' + escapeHTML(descId) + '" data-price-row="' + escapeHTML(item.id) + '">' +
          content +
        '</button>' +
        bookLink +
      '</div>' +
      '<div class="price-row__desc" id="' + escapeHTML(descId) + '"' + (isOpen ? '' : ' hidden') + '>' +
        '<p>' + escapeHTML(item.desc) + '</p>' +
        (rangeReason(item) ? '<p class="price-row__range"><strong>От чего зависит цена:</strong> ' + escapeHTML(rangeReason(item)) + '</p>' : '') +
        '<p class="price-row__desc-meta">Длительность: ' + escapeHTML(item.duration) + '</p>' +
      '</div>' +
    '</li>';
  }

  function priceGroupHTML(group, query) {
    var isSearch = !!query;
    var isOpen = isSearch || !!priceState.openGroups[group.key];
    var groupId = 'price-group-' + safePriceId(group.key);
    var countLabel = group.items.length + ' ' + plural(group.items.length, ['услуга', 'услуги', 'услуг']);

    return '<section class="price-group' + (isOpen ? ' is-open' : '') + '" data-group-key="' + escapeHTML(group.key) + '">' +
      '<h3 class="price-group__heading">' +
        '<button class="price-group__head" type="button" aria-expanded="' + (isOpen ? 'true' : 'false') + '"' +
          ' aria-controls="' + escapeHTML(groupId) + '">' +
          '<span class="price-group__title">' + escapeHTML(group.title) +
            ' <span class="price-group__count">· ' + escapeHTML(countLabel) + '</span>' +
          '</span>' +
          '<span class="price-group__icon" aria-hidden="true"></span>' +
        '</button>' +
      '</h3>' +
      '<div class="price-group__body" id="' + escapeHTML(groupId) + '"' + (isOpen ? '' : ' inert') + '>' +
        '<div class="price-group__inner">' +
          '<ul class="price-list">' + group.items.map(function (item) { return priceRowHTML(item, group.key); }).join('') + '</ul>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  // Чипы строятся один раз. При переключениях обновляются только активные
  // классы и aria-pressed — так фокус остаётся на нажатом чипе.
  function buildPriceChips() {
    var dirsRoot = $('#price-dirs');
    if (dirsRoot && !dirsRoot.children.length) {
      var dirs = [{ key: 'all', label: 'Все' }].concat(DIRECTIONS.map(function (d) {
        return { key: d.key, label: d.label };
      }));
      dirsRoot.innerHTML = dirs.map(function (dir) {
        return '<button class="price-chip" type="button"' +
          ' data-price-dir="' + escapeHTML(dir.key) + '" aria-pressed="false">' +
          escapeHTML(dir.label) + '</button>';
      }).join('');
    }
    var quickRoot = $('#price-quick');
    if (quickRoot && !quickRoot.children.length) {
      quickRoot.innerHTML = PRICE_QUICK.map(function (item) {
        return '<button class="price-chip price-chip--quick" type="button"' +
          ' data-price-quick="' + escapeHTML(item.key) + '" aria-pressed="false">' +
          escapeHTML(item.label) + '</button>';
      }).join('');
    }
    var filtersRoot = $('#price-filters');
    if (filtersRoot && !filtersRoot.children.length) {
      var genders = [
        { key: '', label: 'Любой пол' }, { key: 'female', label: 'Женские' },
        { key: 'male', label: 'Мужские' }, { key: 'kids', label: 'Детские' },
      ];
      filtersRoot.innerHTML = genders.map(function (g) {
        return '<button class="price-chip price-chip--filter" type="button"' +
          ' data-price-gender="' + escapeHTML(g.key) + '" aria-pressed="false">' +
          escapeHTML(g.label) + '</button>';
      }).join('');
    }
    var lengthRoot = $('#price-length');
    if (lengthRoot && !lengthRoot.children.length) {
      var lengths = [
        { key: '', label: 'Любая длина' }, { key: 'short', label: 'Короткие' },
        { key: 'shoulders', label: 'До плеч' }, { key: 'blades', label: 'До лопаток' },
        { key: 'below', label: 'Ниже лопаток' }, { key: 'long', label: 'Длинные' },
      ];
      lengthRoot.innerHTML = lengths.map(function (l) {
        return '<button class="price-chip price-chip--filter" type="button"' +
          ' data-price-length="' + escapeHTML(l.key) + '" aria-pressed="false">' +
          escapeHTML(l.label) + '</button>';
      }).join('');
    }
  }

  function syncPriceChips() {
    var dirsRoot = $('#price-dirs');
    if (dirsRoot) {
      $$('[data-price-dir]', dirsRoot).forEach(function (chip) {
        var active = priceState.direction === chip.dataset.priceDir;
        chip.classList.toggle('is-active', active);
        chip.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
    var quickRoot = $('#price-quick');
    if (quickRoot) {
      $$('[data-price-quick]', quickRoot).forEach(function (chip) {
        var active = !!priceState[chip.dataset.priceQuick];
        chip.classList.toggle('is-active', active);
        chip.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
    var filtersRoot = $('#price-filters');
    if (filtersRoot) {
      $$('[data-price-gender]', filtersRoot).forEach(function (chip) {
        var active = priceState.gender === chip.dataset.priceGender;
        chip.classList.toggle('is-active', active);
        chip.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
    var lengthRoot = $('#price-length');
    if (lengthRoot) {
      var showLength = priceState.direction === 'all' || priceState.direction === 'salon';
      lengthRoot.hidden = !showLength;
      $$('[data-price-length]', lengthRoot).forEach(function (chip) {
        var active = priceState.length === chip.dataset.priceLength;
        chip.classList.toggle('is-active', active);
        chip.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
  }

  function renderPriceChips() {
    buildPriceChips();
    buildPriceHints();
    syncPriceChips();
    syncPriceHints();
  }

  function buildPriceHints() {
    var root = $('#price-hints');
    if (!root || root.children.length) return;
    var ss = window.SalonSearch;
    var hints = ss && Array.isArray(ss.popularQueries) ? ss.popularQueries : [];
    if (!hints.length) {
      root.hidden = true;
      return;
    }
    root.hidden = false;
    root.innerHTML = hints.map(function (hint) {
      return '<button class="price-chip price-chip--hint" type="button" data-search-hint="' + escapeHTML(hint) + '" aria-pressed="false">' +
        escapeHTML(hint) + '</button>';
    }).join('');
  }

  function syncPriceHints() {
    var root = $('#price-hints');
    if (!root) return;
    var q = normSearch(priceState.query);
    $$('[data-search-hint]', root).forEach(function (btn) {
      var active = !!q && normSearch(btn.dataset.searchHint) === q;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function updatePriceStatus(total, relaxed) {
    var countEl = $('#price-count');
    if (countEl) {
      countEl.textContent = 'Найдено ' + total + ' ' + plural(total, ['услуга', 'услуги', 'услуг']);
    }
    var note = $('#price-search-note');
    if (note) note.hidden = !relaxed;
    var reset = $('#price-reset');
    if (reset) {
      var active = priceState.direction !== 'all' || priceState.promo || priceState.maxPrice ||
        priceState.maxTime || priceState.length !== '' || priceState.gender !== '' || priceState.query.trim() !== '';
      reset.hidden = !active;
    }
    var clear = $('#price-search-clear');
    if (clear) clear.hidden = !priceState.query;
  }

  function renderPricePanel() {
    buildPriceCatalog();
    var root = $('#price-panel');
    if (!root) return;
    var query = priceActiveQuery();
    var result = priceSearch(query);
    var matched = (result.items || []).map(function (entry) {
      var it = entry.item || {};
      return priceCatalogByKey[priceKey(it.name, it.direction)];
    }).filter(Boolean);
    var groups = buildPriceGroups(matched, query);

    if (!groups.length) {
      root.innerHTML = '<div class="price-empty">' +
        '<p class="price-empty__title">Ничего не нашлось. Попробуйте сказать иначе — например, «женская стрижка», «маникюр», «чистка лица» — или позвоните: ' +
          '<a href="tel:+74954344590">+7 (495) 434-45-90</a>.</p>' +
        '<button class="btn btn--ghost" type="button" data-price-reset>Сбросить</button>' +
      '</div>';
    } else {
      root.innerHTML = groups.map(function (group) { return priceGroupHTML(group, query); }).join('');
    }
    updatePriceStatus(result.total || 0, !!result.relaxed);
  }

  function resetPriceFilters() {
    priceState.direction = 'all';
    priceState.promo = false;
    priceState.maxPrice = false;
    priceState.maxTime = false;
    priceState.length = '';
    priceState.gender = '';
    priceState.query = '';
    priceState.openGroups = { promo: true };
    priceState.openRows = {};
    var input = $('#price-search');
    if (input) input.value = '';
    syncPriceChips();
    syncPriceHints();
    renderPricePanel();
  }

  function setPriceDirection(key) {
    if (key !== 'all' && !DIRECTIONS.some(function (d) { return d.key === key; })) return;
    priceState.direction = key;
    priceState.openRows = {};
    priceState.openGroups = {};
    if (key === 'all') {
      priceState.openGroups.promo = true;
    } else {
      // При выборе направления сразу раскрываем все его группы.
      (PRICE_CATEGORY_ORDER[key] || []).forEach(function (cat) {
        priceState.openGroups[key + '|' + cat] = true;
      });
      if (priceState.promo) priceState.openGroups[PRICE_PROMO_KEY] = true;
    }
    syncPriceChips();
    renderPricePanel();
  }

  function initPriceControls() {
    var search = $('#price-search');
    var clear = $('#price-search-clear');
    var dirsRoot = $('#price-dirs');
    var quickRoot = $('#price-quick');
    var filtersRoot = $('#price-filters');
    var lengthRoot = $('#price-length');
    var reset = $('#price-reset');
    var panel = $('#price-panel');
    var hintsRoot = $('#price-hints');

    if (search) {
      search.addEventListener('input', function () {
        priceState.query = search.value;
        priceState.openRows = {};
        syncPriceHints();
        renderPricePanel();
      });
    }
    if (clear) {
      clear.addEventListener('click', function () {
        priceState.query = '';
        priceState.openRows = {};
        if (search) { search.value = ''; search.focus(); }
        syncPriceHints();
        renderPricePanel();
      });
    }
    if (hintsRoot) {
      hintsRoot.addEventListener('click', function (event) {
        var hint = event.target.closest('[data-search-hint]');
        if (!hint) return;
        // Подсказка — готовый популярный запрос: сбрасываем сужающие фильтры,
        // чтобы результат был предсказуемым из любого состояния каталога.
        resetPriceFilters();
        priceState.query = hint.dataset.searchHint;
        if (search) search.value = hint.dataset.searchHint;
        syncPriceHints();
        renderPricePanel();
      });
    }
    if (dirsRoot) {
      dirsRoot.addEventListener('click', function (event) {
        var chip = event.target.closest('[data-price-dir]');
        if (chip) setPriceDirection(chip.dataset.priceDir);
      });
    }
    if (quickRoot) {
      quickRoot.addEventListener('click', function (event) {
        var chip = event.target.closest('[data-price-quick]');
        if (!chip) return;
        var key = chip.dataset.priceQuick;
        priceState[key] = !priceState[key];
        if (key === 'promo' && priceState.promo) priceState.openGroups[PRICE_PROMO_KEY] = true;
        priceState.openRows = {};
        syncPriceChips();
        renderPricePanel();
      });
    }
    function onChipFilterClick(event) {
      var genderBtn = event.target.closest('[data-price-gender]');
      if (genderBtn) {
        priceState.gender = genderBtn.dataset.priceGender;
        priceState.openRows = {};
        syncPriceChips();
        renderPricePanel();
        return;
      }
      var lengthBtn = event.target.closest('[data-price-length]');
      if (lengthBtn) {
        priceState.length = lengthBtn.dataset.priceLength;
        priceState.openRows = {};
        syncPriceChips();
        renderPricePanel();
      }
    }
    if (filtersRoot) filtersRoot.addEventListener('click', onChipFilterClick);
    if (lengthRoot) lengthRoot.addEventListener('click', onChipFilterClick);
    if (reset) reset.addEventListener('click', resetPriceFilters);

    if (panel) {
      panel.addEventListener('click', function (event) {
        var resetBtn = event.target.closest('[data-price-reset]');
        if (resetBtn) { resetPriceFilters(); return; }

        var head = event.target.closest('.price-group__head');
        if (head) {
          var group = head.closest('.price-group');
          var key = group.dataset.groupKey;
          var open = !group.classList.contains('is-open');
          group.classList.toggle('is-open', open);
          head.setAttribute('aria-expanded', open ? 'true' : 'false');
          var body = $('.price-group__body', group);
          if (body) body.inert = !open;
          priceState.openGroups[key] = open;
          return;
        }

        var bookLink = event.target.closest('[data-price-book]');
        if (bookLink) {
          event.preventDefault();
          openBooking({ direction: bookLink.dataset.dir, service: bookLink.dataset.name });
          return;
        }

        var row = event.target.closest('[data-price-row]');
        if (row) {
          var item = row.closest('.price-item');
          var groupEl = row.closest('.price-group');
          var groupKey = groupEl ? groupEl.dataset.groupKey : '';
          var desc = $('.price-row__desc', item);
          var wasOpen = item.classList.contains('is-open');

          if (groupEl) {
            $$('.price-item.is-open', groupEl).forEach(function (other) {
              other.classList.remove('is-open');
              var otherBtn = $('.price-row__toggle', other);
              if (otherBtn) otherBtn.setAttribute('aria-expanded', 'false');
              var otherDesc = $('.price-row__desc', other);
              if (otherDesc) otherDesc.hidden = true;
            });
          }

          if (!wasOpen) {
            item.classList.add('is-open');
            row.setAttribute('aria-expanded', 'true');
            if (desc) desc.hidden = false;
            priceState.openRows[groupKey] = row.dataset.priceRow;
          } else {
            delete priceState.openRows[groupKey];
          }
        }
      });
    }
  }

  function renderVisitBoard() {
    var root = $('#visit-board');
    if (!root) return;
    root.innerHTML = VISIT_TILES.map(function (tile) {
      var media = tile.image
        ? '<span class="visit-tile__media"><img src="' + escapeHTML(tile.image) + '" alt="' + escapeHTML(tile.alt) + '" loading="lazy" decoding="async"></span>'
        : '<span class="visit-tile__media visit-tile__media--type" aria-hidden="true"><span class="visit-tile__big-no">' + escapeHTML(tile.no) + '</span></span>';
      return '<article class="visit-tile">' +
        media +
        '<div class="visit-tile__body">' +
          '<span class="visit-tile__no" aria-hidden="true">' + escapeHTML(tile.no) + '</span>' +
          '<h3 class="visit-tile__title">' + escapeHTML(tile.title) + '</h3>' +
          '<ul class="visit-tile__examples">' +
            tile.examples.map(function (example) { return '<li>' + escapeHTML(example) + '</li>'; }).join('') +
          '</ul>' +
          '<a class="visit-tile__link" href="#services">Смотреть цены</a>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  function initDirectionsAndPrices() {
    renderVisitBoard();
    renderPriceChips();
    renderPricePanel();
    initPriceControls();
  }

  /* ====================== Отзывы ====================== */

  function renderReviews() {
    var root = $('#reviews-grid');
    if (!root) return;
    var list = REVIEWS.slice(0, 3);
    root.innerHTML = list.map(function (review, index) {
      return '<article class="review-quote' + (index === 0 ? ' review-quote--featured' : '') + '">' +
        '<p class="review-quote__text">«' + escapeHTML(review.short || review.text) + '»</p>' +
        '<footer class="review-quote__author">' +
          '<strong>' + escapeHTML(review.author) + '</strong>' +
          (review.service ? ' · ' + escapeHTML(review.service) : '') +
          (review.date ? ' · <time>' + escapeHTML(review.date) + '</time>' : '') +
          ' · <a href="' + escapeHTML((window.SALON && window.SALON.yandexReviewsUrl) || 'https://yandex.ru/maps/org/oranzhevy/34059623543/reviews/') + '" target="_blank" rel="noopener">Яндекс Карты</a>' +
        '</footer>' +
      '</article>';
    }).join('');
  }

  /* ====================== Мастера ====================== */

  var lastRosterSignature = '';

  function toDirections(value, fallback) {
    if (Array.isArray(value) && value.length) return value.slice();
    if (typeof value === 'string' && value) return [value];
    return fallback ? fallback.slice() : ['salon'];
  }

  function featuredIds() {
    var ids = MASTERS.filter(function (m) { return m.featured; }).map(function (m) { return m.id; });
    // На главной — не больше трёх мастеров; если в данных отмечено меньше, добираем первых по списку.
    MASTERS.forEach(function (m) {
      if (ids.length < 3 && ids.indexOf(m.id) === -1) ids.push(m.id);
    });
    return ids.slice(0, 3);
  }

  function rosterSource() {
    var staticById = {};
    var order = {};
    MASTERS.forEach(function (m, i) {
      staticById[m.id] = m;
      order[m.id] = i;
    });

    var fromCrm = (window.BOOKING_STAFF || []).filter(function (s) {
      return s && s.name && s.active !== 0;
    }).map(function (s) {
      var base = staticById[s.id] || {};
      return {
        id: s.id,
        name: s.name,
        role: s.role || base.role || '',
        phrase: base.phrase || '',
        directions: toDirections(s.directions, base.directions || (base.direction ? [base.direction] : ['salon'])),
        photo: base.photo || '',
      };
    });

    var list = fromCrm.length ? fromCrm : MASTERS.map(function (m) {
      return {
        id: m.id,
        name: m.name,
        role: m.role || '',
        phrase: m.phrase || '',
        directions: toDirections(m.directions, m.direction ? [m.direction] : ['salon']),
        photo: m.photo || '',
      };
    });

    // Сохраняем порядок из data.js: сначала постоянные мастера, затем остальные.
    list.sort(function (a, b) {
      var ai = order[a.id] == null ? 999 : order[a.id];
      var bi = order[b.id] == null ? 999 : order[b.id];
      return ai - bi;
    });

    var featured = featuredIds();
    list.forEach(function (person) {
      person.featured = featured.indexOf(person.id) !== -1;
    });
    return list;
  }

  function nearestOf(person) {
    if (!window.SalonBooking || typeof window.SalonBooking.getNearestFor !== 'function') return undefined;
    return window.SalonBooking.getNearestFor(person.id);
  }

  function slotLine(person) {
    // Ближайшее окно показываем только когда есть живые данные расписания.
    if (!API || !API.live) return '';
    var near = nearestOf(person);
    if (near === undefined) return '';
    if (near === null) {
      return '<span class="master-card__slot master-card__slot--none"><span class="master-card__slot-dot"></span>Свободного времени на ближайшие дни нет</span>';
    }
    var when = near.offset === 0 ? 'сегодня' : (near.offset === 1 ? 'завтра' : API.dayInfo(near.offset).short + ', ' + API.dayInfo(near.offset).date);
    return '<span class="master-card__slot"><span class="master-card__slot-dot"></span>Ближайшее время: ' + escapeHTML(when) + ', ' + escapeHTML(near.time) + '</span>';
  }

  function directionIcon(person) {
    var dirs = person.directions || [];
    if (dirs.indexOf('nails') !== -1) return 'polish';
    if (dirs.indexOf('salon') !== -1) return 'scissors';
    return 'sparkles';
  }

  function masterPhoto(person, index) {
    var tone = index % 2 === 0 ? 'graphite' : 'orange';
    if (person.photo) {
      return '<div class="master-card__photo">' +
        '<img src="' + escapeHTML(person.photo) + '" alt="Мастер ' + escapeHTML(person.name) + '"' +
        ' width="480" height="600" loading="lazy" decoding="async">' +
      '</div>';
    }
    // Реальных портретов пока нет: цветная плашка «Фото готовится», без стока.
    return '<div class="master-card__photo master-card__photo--' + tone + '" role="img" aria-label="Фото мастера ' + escapeHTML(person.name) + ' готовится">' +
      icon(directionIcon(person)) +
      '<span class="master-card__photo-note" aria-hidden="true">Фото готовится</span>' +
    '</div>';
  }

  function cardHTML(person, index) {
    var dir = (person.directions && person.directions[0]) || 'salon';
    var nameTone = index % 2 === 0 ? 'orange' : 'graphite';
    return '<li class="master-card" data-staff="' + escapeHTML(person.id) + '">' +
      masterPhoto(person, index) +
      '<div class="master-card__body">' +
        '<div class="master-card__plate master-card__plate--' + nameTone + '">' +
          '<h3 class="master-card__name">' + escapeHTML(person.name) + '</h3>' +
        '</div>' +
        '<p class="master-card__role">' + escapeHTML(person.role) + '</p>' +
        (person.phrase ? '<p class="master-card__phrase">' + escapeHTML(person.phrase) + '</p>' : '') +
        '<div class="master-card__slot-wrap">' + slotLine(person) + '</div>' +
        '<button class="btn btn--primary btn--sm master-card__btn" type="button"' +
          ' data-master-id="' + escapeHTML(person.id) + '"' +
          ' data-master-name="' + escapeHTML(person.name) + '"' +
          ' data-master-direction="' + escapeHTML(dir) + '">' +
          'Записаться к мастеру ' + icon('arrow') +
        '</button>' +
      '</div>' +
    '</li>';
  }

  function visibleMasters(list) {
    var featured = list.filter(function (p) { return p.featured; }).slice(0, 3);
    return featured.length ? featured : list.slice(0, 3);
  }

  function renderRoster() {
    var root = $('#masters-roster');
    if (!root) return;
    var list = rosterSource();
    var visible = visibleMasters(list);
    root.innerHTML = visible.length
      ? visible.map(cardHTML).join('')
      : '<p class="works__empty">Мастера скоро появятся.</p>';
    lastRosterSignature = JSON.stringify(list);
  }

  function updateRosterSlots() {
    var root = $('#masters-roster');
    if (!root) return;
    var byId = {};
    rosterSource().forEach(function (p) { byId[p.id] = p; });
    $$('.master-card', root).forEach(function (card) {
      var person = byId[card.dataset.staff];
      var wrap = $('.master-card__slot-wrap', card);
      if (person && wrap) wrap.innerHTML = slotLine(person);
    });
  }

  function refreshMastersFromBooking() {
    var list = rosterSource();
    var signature = JSON.stringify(list);
    if (signature !== lastRosterSignature) {
      renderRoster();
    } else {
      updateRosterSlots();
    }
  }

  function initMasters() {
    var root = $('#masters-roster');
    if (!root) return;
    renderRoster();

    root.addEventListener('click', function (event) {
      var btn = event.target.closest('.master-card__btn');
      if (!btn) return;
      openBooking({
        masterId: btn.dataset.masterId,
        direction: btn.dataset.masterDirection,
      });
    });

    if (window.SalonBooking && typeof window.SalonBooking.onUpdate === 'function') {
      window.SalonBooking.onUpdate(refreshMastersFromBooking);
    }
    // Если данные CRM уже успели загрузиться до инициализации разметки.
    refreshMastersFromBooking();
  }

  /* ====================== Первый экран: ближайшее окно ====================== */

  function initHeroSlot() {
    var slot = $('#hero-slot');
    if (!slot) return;

    function render() {
      var near = (window.SalonBooking && typeof window.SalonBooking.getNearestAny === 'function')
        ? window.SalonBooking.getNearestAny()
        : undefined;
      if (!API || !API.live || !near) {
        slot.hidden = true;
        slot.removeAttribute('data-time');
        slot.removeAttribute('data-iso');
        slot.removeAttribute('data-offset');
        return;
      }
      var when = near.offset === 0 ? 'сегодня' : (near.offset === 1 ? 'завтра' : API.dayInfo(near.offset).full);
      slot.hidden = false;
      slot.dataset.offset = String(near.offset);
      slot.dataset.time = near.time;
      slot.dataset.iso = near.iso || '';
      slot.innerHTML = '<span class="hero__slot-dot" aria-hidden="true"></span>' +
        '<span>Ближайшее время: <strong>' + escapeHTML(when) + ' в ' + escapeHTML(near.time) + '</strong></span>';
    }

    if (window.SalonBooking && typeof window.SalonBooking.onUpdate === 'function') {
      window.SalonBooking.onUpdate(render);
    }
    render();
  }

  /* ====================== Контакты и служебное ====================== */

  function initContacts() {
    var status = $('#contacts-status');
    if (!status) return;
    var now = new Date();
    var m = now.getHours() * 60 + now.getMinutes();
    var open = 9, close = 21;
    var isOpen = m >= open * 60 && m < close * 60;
    status.classList.toggle('is-closed', !isOpen);
    status.innerHTML = '<span class="contacts__status-dot" aria-hidden="true"></span>' +
      (isOpen ? '<span>Сейчас открыто до 21:00</span>' : '<span>Сейчас закрыто — откроемся в 09:00</span>');
  }

  function initMap() {
    var card = $('#map-card');
    var img = $('#map-img');
    if (!card || !img) return;
    var zoomIn = $('#map-zoom-in');
    var zoomOut = $('#map-zoom-out');
    var layers = $('#map-layers');
    var mapState = { zoom: 17, layer: 'map' };

    function renderMap() {
      var prefix = mapState.layer === 'sat' ? 'map-salon-sat-z' : 'map-salon-z';
      var ext = mapState.layer === 'sat' ? '.jpg' : '.png';
      img.src = 'assets/img/' + prefix + mapState.zoom + ext;
      img.alt = (mapState.layer === 'sat' ? 'Спутниковая карта' : 'Карта') +
        ': салон «Оранжевый» на ул. Щорса, 2 в Солнцеве';
      if (zoomIn) zoomIn.disabled = mapState.zoom >= 18;
      if (zoomOut) zoomOut.disabled = mapState.zoom <= 16;
      if (layers) {
        var sat = mapState.layer === 'sat';
        layers.setAttribute('aria-pressed', sat ? 'true' : 'false');
        layers.setAttribute('aria-label', sat ? 'Включить схему карты' : 'Включить спутниковую карту');
        layers.title = sat ? 'Схема карты' : 'Спутниковая карта';
      }
    }

    if (zoomIn) {
      zoomIn.addEventListener('click', function () {
        if (mapState.zoom < 18) {
          mapState.zoom += 1;
          renderMap();
        }
      });
    }
    if (zoomOut) {
      zoomOut.addEventListener('click', function () {
        if (mapState.zoom > 16) {
          mapState.zoom -= 1;
          renderMap();
        }
      });
    }
    if (layers) {
      layers.addEventListener('click', function () {
        mapState.layer = mapState.layer === 'sat' ? 'map' : 'sat';
        renderMap();
      });
    }
    renderMap();
  }

  function initReviewStats() {
    var root = $('#review-stats');
    if (!root) return;
    var cards = $$('.review-stat', root);
    if (!cards.length) return;

    function setValue(card, value) {
      var num = $('.review-stat__num', card);
      var fill = $('.review-stat__fill', card);
      if (num) num.textContent = String(value);
      if (fill) fill.style.setProperty('--value', String(value));
    }

    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (reduce || !('IntersectionObserver' in window) || typeof window.requestAnimationFrame !== 'function') {
      cards.forEach(function (card) {
        setValue(card, Number(card.dataset.statValue) || 0);
      });
      return;
    }

    cards.forEach(function (card) { setValue(card, 0); });
    var animated = false;

    function animate() {
      if (animated) return;
      animated = true;
      var duration = 800;
      var started = null;
      function tick(now) {
        if (started === null) started = now;
        var progress = Math.min(1, (now - started) / duration);
        var eased = 1 - Math.pow(1 - progress, 3);
        cards.forEach(function (card) {
          var target = Number(card.dataset.statValue) || 0;
          setValue(card, Math.round(target * eased));
        });
        if (progress < 1) window.requestAnimationFrame(tick);
        else cards.forEach(function (card) { setValue(card, Number(card.dataset.statValue) || 0); });
      }
      window.requestAnimationFrame(tick);
    }

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting || entry.intersectionRatio < 0.33) return;
        animate();
        observer.disconnect();
      });
    }, { threshold: [0.33] });
    observer.observe(root);
  }

  function initStrands() {
    var list = $$('.strand');
    if (!list.length) return;
    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (reduce) return;

    var paths = list.map(function (el) {
      var path = $('path', el);
      if (path) path.setAttribute('pathLength', '1');
      return { el: el, path: path };
    }).filter(function (item) { return item.path; });

    document.documentElement.classList.add('strands-ready');
    var ticking = false;

    function update() {
      ticking = false;
      var vh = window.innerHeight || document.documentElement.clientHeight;
      var start = vh * 0.85;
      var endOffset = vh * 0.25;
      paths.forEach(function (item) {
        var rect = item.el.getBoundingClientRect();
        var span = rect.height + start - endOffset;
        var progress = span > 0 ? (start - rect.top) / span : 1;
        progress = Math.max(0, Math.min(1, progress));
        item.path.style.strokeDashoffset = String(1 - progress);
      });
    }

    function schedule() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    }

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    update();
  }

  function initReveal() {
    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (reduce || !('IntersectionObserver' in window)) return;
    var selector = '.visit-tile, .work-card, .master-card, .review-quote, .review-stat, .brands__item, .contacts__fact, .contacts__address, .map-card, .section-head';
    var items = $$(selector);
    if (!items.length) return;

    items.forEach(function (el) {
      var siblings = el.parentElement ? Array.prototype.filter.call(el.parentElement.children, function (child) {
        return child.matches && child.matches(selector);
      }) : [];
      var index = siblings.indexOf(el);
      if (index > 0) el.style.setProperty('--reveal-delay', String(Math.min(index, 5)));
      el.classList.add('reveal');
    });

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

    items.forEach(function (el) { observer.observe(el); });
  }

  function initQuiz() {
    var root = $('#quiz-app');
    if (!root) return;
    var progress = $('#quiz-progress');
    var tasksRoot = $('#quiz-tasks');
    var resultRoot = $('#quiz-result');
    var state = { zone: '', task: '', when: '', step: 1 };
    var tasks = {
      salon: [['подстричься', /стрижк|каре|боб/i], ['изменить цвет', /окрашиван|мелирован|осветлен|камуфляж/i], ['уход за волосами', /уход|ламинирован|кератин|биозавив|полиров/i], ['укладка', /укладк/i]],
      nails: [['маникюр', /маникюр/i], ['педикюр', /педикюр/i], ['дизайн', /дизайн|наращиван/i], ['укрепление', /укреплен|уход/i]],
      cosmetology: [['чистка', /чистк/i], ['пилинг', /пилинг/i], ['уход за лицом', /уход за лицом|уход «|массаж лица/i], ['брови и ресницы', /бров|ресниц/i]],
      body: [['массаж', /массаж/i], ['депиляция', /депиляц/i], ['шугаринг', /шугаринг/i]],
      piercing: [['прокол', /прокол/i], ['татуаж', /татуаж/i], ['замена украшения', /замен/i]],
    };
    function showStep(n) {
      state.step = n;
      $$('.quiz__step', root).forEach(function (el) { el.hidden = Number(el.dataset.quizStep) !== n; });
      if (resultRoot) resultRoot.hidden = true;
      if (progress) progress.textContent = 'Шаг ' + n + ' из 3';
    }
    function renderTasks() {
      if (!tasksRoot) return;
      var list = tasks[state.zone] || [];
      tasksRoot.innerHTML = list.map(function (item) {
        return '<button class="quiz__option" type="button" data-quiz-value="' + escapeHTML(item[0]) + '" data-quiz-pattern="' + escapeHTML(item[1].source) + '">' + escapeHTML(item[0]) + '</button>';
      }).join('');
    }
    function renderResult() {
      var list = (tasks[state.zone] || []).filter(function (item) { return item[0] === state.task; })[0];
      var pattern = list ? list[1] : /./;
      var matches = PRICES.filter(function (p) {
        return p.direction === state.zone && pattern.test(p.name);
      });
      if (!matches.length) matches = PRICES.filter(function (p) { return p.direction === state.zone; });
      matches = matches.slice(0, 3);
      $$('.quiz__step', root).forEach(function (el) { el.hidden = true; });
      if (progress) progress.textContent = 'Готово';
      if (!resultRoot) return;
      resultRoot.hidden = false;
      if (!matches.length) {
        resultRoot.innerHTML = '<div class="quiz__empty"><p>Ничего не подошло. Позвоните нам: <a href="tel:+74954344590">+7 (495) 434-45-90</a> — подскажем.</p><button class="btn btn--ghost" type="button" data-quiz-reset>Начать заново</button></div>';
        return;
      }
      resultRoot.innerHTML = '<p class="quiz__result-title">Подходящие услуги</p>' +
        '<div class="quiz__cards">' + matches.map(function (item) {
          var desc = item.desc ? String(item.desc).replace(/\s+/g, ' ').slice(0, 180) : 'Точную стоимость и детали мастер подтвердит на консультации.';
          return '<article class="quiz-card">' +
            '<h3 class="quiz-card__title">' + escapeHTML(item.name) + '</h3>' +
            '<p class="quiz-card__meta">' + escapeHTML(formatPriceLabel(item.price)) + ' · ' + escapeHTML(item.duration) + '</p>' +
            '<p class="quiz-card__desc">' + escapeHTML(desc) + '</p>' +
            '<div class="quiz-card__actions">' +
              '<button class="btn btn--primary btn--sm" type="button" data-quiz-book data-dir="' + escapeHTML(item.direction) + '" data-name="' + escapeHTML(item.name) + '">Записаться</button>' +
            '</div>' +
          '</article>';
        }).join('') + '</div>' +
        '<div class="quiz__result-actions">' +
          '<button class="btn btn--ghost" type="button" data-quiz-all>Все варианты</button>' +
          '<button class="btn btn--ghost" type="button" data-quiz-reset>Начать заново</button>' +
        '</div>';
    }
    root.addEventListener('click', function (event) {
      var opt = event.target.closest('.quiz__option');
      if (opt) {
        var group = opt.closest('[data-quiz-group]');
        if (group) {
          var g = group.dataset.quizGroup;
          state[g] = opt.dataset.quizValue;
          if (g === 'zone') { renderTasks(); showStep(2); }
          else if (g === 'when') renderResult();
          return;
        }
        if (opt.dataset.quizValue) { state.task = opt.dataset.quizValue; showStep(3); return; }
      }
      if (event.target.closest('#quiz-back-2')) { showStep(1); return; }
      if (event.target.closest('#quiz-back-3')) { showStep(2); return; }
      var bookBtn = event.target.closest('[data-quiz-book]');
      if (bookBtn) {
        if (window.SalonBooking && typeof window.SalonBooking.open === 'function') {
          window.SalonBooking.open({ direction: bookBtn.dataset.dir, service: bookBtn.dataset.name });
        } else {
          location.hash = '#booking';
        }
        return;
      }
      var allBtn = event.target.closest('[data-quiz-all]');
      if (allBtn) {
        var dir = state.zone;
        var tab = $('[data-price-dir="' + dir + '"]');
        if (tab) tab.click();
        var target = $('#price-controls') || $('#services');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      if (event.target.closest('[data-quiz-reset]')) {
        state = { zone: '', task: '', when: '', step: 1 };
        renderTasks();
        showStep(1);
      }
    });
    renderTasks();
    showStep(1);
  }

  function initMobileBar() {
    var booking = $('#booking');
    if (!booking || !('IntersectionObserver' in window)) return;
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        document.body.classList.toggle('is-booking-visible', entry.isIntersecting);
      });
    }, { threshold: 0, rootMargin: '-72px 0px 0px 0px' });
    // Верхние 72px перекрывает фиксированная шапка: если от блока записи
    // видна только полоска под ней, панель звонка уже возвращаем.
    observer.observe(booking);
  }

  function init() {
    initHeader();
    initDirectionsAndPrices();
    renderReviews();
    initReviewStats();
    initQuiz();
    initMasters();
    initHeroSlot();
    initMap();
    initStrands();
    initReveal();
    initMobileBar();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
