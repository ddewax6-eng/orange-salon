// Онлайн-запись салона «Оранжевый».
//
// Шаги: 1 Услуга → 2 Время (мастер, день, слоты) → 3 Подтверждение (сводка и контакты).
// Каталог услуг живёт отдельно — в секции «Услуги и цены»; в записи только поиск,
// популярные услуги и выбранные услуги. Свободное время берётся ТОЛЬКО из
// расписания CRM (GET /api/availability). Если CRM не подключена или расписание
// не загрузилось, время не показывается, форма не имитируется — выводится
// объяснение, телефон и заявка на обратный звонок.
//
// Публичный API: window.SalonBooking.open(...), bookWithMaster(...),
// selectService(...), toggleService(...), clearCart(), getNearestFor(staffId),
// getNearestAny(), onUpdate(fn), formatPhone(), readBookings().

(function () {
  'use strict';

  var API = window.SalonAPI;
  var SALON = window.SALON || {};
  var BOOKING = window.BOOKING || {};
  var PRICES = window.PRICES || [];
  var POPULAR = window.POPULAR_SERVICES || {};
  var DIRECTIONS = window.DIRECTIONS || [];
  var MASTERS = window.MASTERS || [];
  var DAYS_COUNT = 7;
  var STORE_KEY = 'salon_bookings_v1';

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

  function dirLabel(key) {
    var d = DIRECTIONS.filter(function (x) { return x.key === key; })[0];
    return d ? d.label : '';
  }

  function findPrice(direction, name) {
    for (var i = 0; i < PRICES.length; i++) {
      if (PRICES[i].name === name && (!direction || PRICES[i].direction === direction)) return PRICES[i];
    }
    return null;
  }

  function findStaff(id) {
    for (var i = 0; i < state.staff.length; i++) {
      if (state.staff[i].id === id) return state.staff[i];
    }
    return null;
  }

  function staffDirections(person) {
    if (!person) return [];
    if (Array.isArray(person.directions) && person.directions.length) return person.directions;
    if (person.direction) return [person.direction];
    return [];
  }

  function staffHandles(person, direction) {
    if (!person || !direction) return false;
    return staffDirections(person).indexOf(direction) !== -1;
  }

  function phoneMain() {
    var p = (SALON.phones && SALON.phones[0]) || { label: '+7 (495) 434-45-90', href: '+74954344590' };
    return p;
  }

  // ---------- Корзина услуг ----------

  function cartHas(direction, name) {
    return state.cart.some(function (item) {
      return item.direction === direction && item.name === name;
    });
  }

  function isInCart(direction, name) {
    return cartHas(direction, name);
  }

  function cartDirection() {
    return state.cart.length ? state.cart[0].direction : state.direction;
  }

  function cartDurationMin() {
    return state.cart.reduce(function (sum, item) {
      return sum + (API ? API.parseDuration(item.duration) : 60);
    }, 0);
  }

  function priceMinNumber(price) {
    var compact = String(price || '').replace(/\s+/g, '');
    var m = compact.match(/\d+/);
    return m ? parseInt(m[0], 10) : 0;
  }

  function cartHasRange() {
    return state.cart.some(function (item) {
      return /[-–—]/.test(String(item.price || ''));
    });
  }

  function cartPriceNote() {
    if (!state.cart.length) return '';
    if (cartHasRange()) return 'Цена указана от — точную стоимость мастер подтвердит после осмотра.';
    return 'Стоимость фиксированная.';
  }

  function formatRub(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ₽';
  }

  function cartTotalPrice() {
    if (!state.cart.length) return '';
    if (state.cart.length === 1) return state.cart[0].price;
    var total = 0;
    var hasRange = false;
    state.cart.forEach(function (item) {
      total += priceMinNumber(item.price);
      if (/[-–—]/.test(String(item.price || ''))) hasRange = true;
    });
    return (hasRange ? 'от ' : '') + formatRub(total);
  }

  function cartDurationLabel() {
    var total = cartDurationMin();
    if (!total) return '';
    var h = Math.floor(total / 60);
    var m = total % 60;
    if (h && m) return h + ' ч ' + m + ' мин';
    if (h) return h + ' ч';
    return m + ' мин';
  }

  function cartNames() {
    return state.cart.map(function (item) { return item.name; }).join(' + ');
  }

  function cartSubmitName() {
    var name = state.cart.map(function (item) { return item.name; }).join('; ');
    return name.length > 300 ? name.slice(0, 297) + '…' : name;
  }

  function reduceMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function plural(n, forms) {
    var abs = Math.abs(n) % 100;
    var last = abs % 10;
    if (abs > 10 && abs < 20) return forms[2];
    if (last > 1 && last < 5) return forms[1];
    if (last === 1) return forms[0];
    return forms[2];
  }

  function normText(value) {
    return String(value == null ? '' : value)
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // ---------- Телефон ----------

  var PHONE_MAX_BY_CODE = {
    '20':12,'27':11,'30':12,'31':12,'32':12,'33':11,'34':11,'36':12,'39':12,'40':12,'41':11,'43':12,'44':12,'45':11,'46':11,'47':11,'48':11,'49':13,
    '51':11,'52':12,'53':11,'54':12,'55':13,'56':11,'57':12,'58':12,'60':11,'61':11,'62':12,'63':11,'64':11,'65':10,'66':11,
    '81':12,'82':12,'84':12,'86':13,'90':12,'91':12,'92':12,'93':11,'94':11,'95':11,'98':12,
    '212':12,'213':12,'216':11,'218':12,'220':12,'221':12,'222':11,'223':11,'224':12,'225':13,'226':11,'227':11,'228':11,'229':11,
    '230':11,'231':11,'232':11,'233':12,'234':13,'235':11,'236':11,'237':12,'238':10,'239':10,'240':12,'241':11,'242':12,'243':12,'244':12,'245':11,'246':10,'248':10,'249':12,
    '250':12,'251':12,'252':11,'253':11,'254':12,'255':12,'256':12,'257':11,'258':12,'260':12,'261':12,'262':12,'263':12,'264':11,'265':11,'266':11,'267':11,'268':10,'269':10,
    '350':11,'351':12,'352':11,'353':12,'354':10,'355':12,'356':11,'357':11,'358':12,'359':12,'370':11,'371':11,'372':10,'373':11,'374':11,'375':12,'376':9,'377':11,'378':13,'380':12,'381':12,'382':11,'383':11,'385':12,'386':11,'387':11,'389':11,
    '420':12,'421':12,'423':10,'500':8,'501':10,'502':11,'503':11,'504':11,'505':11,'506':11,'507':11,'508':9,'509':11,
    '590':12,'591':11,'592':10,'593':12,'594':12,'595':12,'596':12,'597':10,'598':11,'599':10,
    '670':11,'672':8,'673':10,'674':10,'675':11,'676':8,'677':8,'678':8,'679':10,'680':8,'681':8,'682':8,'683':7,'685':7,'686':8,'687':8,'688':8,'689':8,
    '850':11,'852':11,'853':11,'855':12,'856':12,'880':13,'886':12,'960':10,'961':10,'962':12,'963':12,'964':13,'965':11,'966':12,'967':12,'968':11,
    '970':12,'971':12,'972':12,'973':11,'974':11,'975':11,'976':11,'977':13,'992':12,'993':11,'994':12,'995':12,'996':12,'998':12
  };

  function normalizeDigits(value) {
    var d = String(value || '').replace(/\D/g, '');
    if (d.length === 10) d = '7' + d;
    if (d.length === 11 && d.charAt(0) === '8') d = '7' + d.slice(1);
    return d;
  }

  function phoneMaxDigits(afterPlus) {
    var d = String(afterPlus || '');
    if (!d) return 15;
    if (d.charAt(0) === '1' || d.charAt(0) === '7') return 11;
    if (d.length >= 2 && PHONE_MAX_BY_CODE[d.slice(0, 2)]) return PHONE_MAX_BY_CODE[d.slice(0, 2)];
    if (d.length >= 3 && PHONE_MAX_BY_CODE[d.slice(0, 3)]) return PHONE_MAX_BY_CODE[d.slice(0, 3)];
    if (d.length >= 3) {
      if (d.charAt(0) === '2') return 13;
      if (/[345689]/.test(d.charAt(0))) return 13;
    }
    return 15;
  }

  function phoneCodeLength(d) {
    if (!d) return 0;
    if (d.charAt(0) === '1' || d.charAt(0) === '7') return 1;
    if (d.length >= 2 && PHONE_MAX_BY_CODE[d.slice(0, 2)]) return 2;
    if (d.length >= 3 && PHONE_MAX_BY_CODE[d.slice(0, 3)]) return 3;
    return Math.min(d.length, 3);
  }

  function validPhone(value) {
    var raw = String(value || '').trim();
    var compact = raw.replace(/[^\d+]/g, '');
    if (compact.charAt(0) === '+') {
      var after = compact.slice(1).replace(/\D/g, '');
      if (!after) return false;
      if (after.charAt(0) === '7') return after.length === 11;
      return after.length >= 7 && after.length <= phoneMaxDigits(after);
    }
    var d = normalizeDigits(raw);
    return d.length === 11 && d.charAt(0) === '7';
  }

  function formatPhone(value) {
    var raw = String(value || '').trim();
    var compact = raw.replace(/[^\d+]/g, '');
    if (compact.charAt(0) === '+') {
      var after = compact.slice(1).replace(/\D/g, '');
      if (after.charAt(0) === '7' && after.length === 11) {
        return '+7 (' + after.slice(1, 4) + ') ' + after.slice(4, 7) + '-' + after.slice(7, 9) + '-' + after.slice(9, 11);
      }
      if (after.length >= 7 && after.length <= phoneMaxDigits(after)) return '+' + after;
      return raw;
    }
    var d = normalizeDigits(raw);
    if (d.length !== 11 || d.charAt(0) !== '7') return raw;
    return '+7 (' + d.slice(1, 4) + ') ' + d.slice(4, 7) + '-' + d.slice(7, 9) + '-' + d.slice(9, 11);
  }

  function formatPhoneLocal(local) {
    if (!local) return ' ';
    var out = ' (' + local.slice(0, 3);
    if (local.length >= 3) out += ')';
    if (local.length > 3) out += ' ' + local.slice(3, 6);
    if (local.length > 6) out += '-' + local.slice(6, 8);
    if (local.length > 8) out += '-' + local.slice(8, 10);
    return out;
  }

  // Маска: по умолчанию стоит +7, вводятся следующие 10 цифр.
  // Если стереть 7, можно набрать номер с нуля: длина определяется по коду страны после +.
  function formatPhoneInput(raw, deleting) {
    var value = String(raw || '');
    if (deleting && (value === '' || value === '+')) return '+';
    if (deleting && (value === '+7' || value === '+7 ')) return value;
    var digits = value.replace(/\D/g, '');
    var d = digits.slice(0, 15);
    var max = phoneMaxDigits(d);
    if (d.length > max) d = d.slice(0, max);
    if (!d) return '+';
    if (d.charAt(0) === '7') {
      return '+7' + formatPhoneLocal(d.slice(1, 11));
    }
    if (d.charAt(0) === '1') {
      var rest = d.slice(1, 11);
      var out = '+1';
      if (rest) out += ' (' + rest.slice(0, 3);
      if (rest.length >= 3) out += ')';
      if (rest.length > 3) out += ' ' + rest.slice(3, 6);
      if (rest.length > 6) out += '-' + rest.slice(6, 10);
      return out;
    }
    var codeLen = phoneCodeLength(d);
    var code = d.slice(0, codeLen);
    var tail = d.slice(codeLen);
    var chunks = tail.match(/.{1,3}/g) || [];
    return '+' + code + (chunks.length ? ' ' + chunks.join(' ') : '');
  }

  // ---------- Хранилище записей этого браузера ----------

  function readBookings() {
    try {
      var list = JSON.parse(window.localStorage.getItem(STORE_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function storeBooking(booking) {
    var list = readBookings();
    list.unshift(booking);
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(list.slice(0, 12)));
    } catch (e) { /* приватный режим — просто не сохраняем */ }
    renderStoredBookings();
  }

  function renderStoredBookings() {
    var details = $('#bookings-details');
    var listEl = $('#bookings-list');
    if (!details || !listEl) return;
    var list = readBookings();
    if (!list.length) {
      details.hidden = true;
      return;
    }
    details.hidden = false;
    listEl.innerHTML = list.map(function (b) {
      return '<li class="bookings__item">' +
        '<span><strong>' + escapeHTML(b.dateText || b.date || '') + ', ' + escapeHTML(b.time || '') + '</strong>' +
          ' · ' + escapeHTML(b.service || '') + '</span>' +
        '<span>' + escapeHTML(b.masterName || 'Любой свободный мастер') + '</span>' +
      '</li>';
    }).join('');
  }

  // ---------- Состояние ----------

  var state = {
    ready: false,
    live: false,
    status: 'loading',        // loading | live | offline
    staff: [],
    staffLoaded: false,
    days: [],
    busy: {},                 // iso → { status: 'loading' | 'ok' | 'error', list: [] }
    nearest: {},
    nearestAny: null,         // ближайшее окно к любому мастеру (для первого экрана)
    nearestStatus: 'idle',    // idle | ok | error
    step: 'service',          // service | time | contact
    direction: DIRECTIONS[0] ? DIRECTIONS[0].key : 'salon', // контекст для популярных услуг
    service: null,            // первый выбранный объект из PRICES (для совместимости)
    cart: [],                 // корзина услуг: объекты из PRICES
    cartNotice: '',           // примечание в карточке «Ваша запись»
    pendingConflict: null,    // { direction, name } — услуга другого направления
    clientToken: '',
    lastDetails: null,
    lastSaved: null,
    lastManageUrl: '',
    master: 'master-any',
    masterChosen: false,
    day: 0,
    time: '',
    timeNotice: '',
    slots: [],
    submitting: false,
    pendingOpen: null,
  };

  var listeners = [];
  var liveSubscribed = false;
  var els = {};
  var lastFocusedBeforeDone = null;

  function notify() {
    listeners.forEach(function (fn) {
      try { fn(); } catch (e) { /* обработчик не должен ломать запись */ }
    });
  }

  function onUpdate(fn) {
    if (typeof fn === 'function') listeners.push(fn);
  }

  function doneVisible() {
    return !!(els.done && !els.done.hidden);
  }

  function computeNearest() {
    state.nearest = {};
    state.nearestAny = null;
    if (!state.live || !API || typeof API.findNearest !== 'function') {
      state.nearestStatus = 'error';
      return;
    }
    var allOk = state.days.every(function (d) {
      return state.busy[d.iso] && state.busy[d.iso].status === 'ok';
    });
    if (!allOk) {
      state.nearestStatus = 'error';
      return;
    }
    var now = new Date();
    var daysData = state.days.map(function (d) {
      return { offset: d.offset, iso: d.iso, busy: state.busy[d.iso].list };
    });
    var result = {};
    state.staff.forEach(function (s) {
      if (!s || !s.id || s.active === 0) return;
      var dirs = staffDirections(s);
      var near = API.findNearest({
        days: daysData,
        staff: state.staff,
        direction: dirs[0] || '',
        master: s.id,
        durationMin: 15,
        now: now,
      });
      result[s.id] = near || null;
    });
    state.nearest = result;
    state.nearestAny = API.findNearest({
      days: daysData,
      staff: state.staff,
      direction: '',
      master: 'master-any',
      durationMin: 15,
      now: now,
    }) || null;
    state.nearestStatus = 'ok';
  }

  function getNearestFor(staffId) {
    if (!state.live || state.nearestStatus !== 'ok') return undefined;
    return Object.prototype.hasOwnProperty.call(state.nearest, staffId) ? state.nearest[staffId] : null;
  }

  // Ближайшее окно к любому мастеру для строки под кнопками на первом экране.
  // undefined — расписание ещё не загружено или CRM недоступна; null — окон нет.
  function getNearestAny() {
    if (!state.live || state.nearestStatus !== 'ok') return undefined;
    return state.nearestAny;
  }

  /* ====================== Загрузка расписания ====================== */

  function setNote(text) {
    var note = $('#booking-note');
    if (!note) return;
    note.textContent = text || '';
    note.hidden = !text;
  }

  function showLoading() {
    if (els.loading) els.loading.hidden = false;
    if (els.offline) els.offline.hidden = true;
    if (els.wizard) els.wizard.hidden = true;
    if (els.done) els.done.hidden = true;
  }

  function enterOffline() {
    state.ready = true;
    state.live = false;
    state.status = 'offline';
    state.nearestStatus = 'error';
    if (els.loading) els.loading.hidden = true;
    if (els.wizard) els.wizard.hidden = true;
    if (els.done) els.done.hidden = true;
    if (els.offline) els.offline.hidden = false;
    // В офлайн-режиме объяснение уже внутри карточки: не дублируем его в подзаголовке.
    setNote('');
    notify();
  }

  function goLive() {
    state.ready = true;
    state.live = true;
    state.status = 'live';
    state.staffLoaded = true;
    window.BOOKING_STAFF = state.staff;
    computeNearest();
    if (els.loading) els.loading.hidden = true;
    if (els.offline) els.offline.hidden = true;
    if (els.done) els.done.hidden = true;
    if (els.wizard) els.wizard.hidden = false;
    setNote('Выберите услуги, мастера и удобное время — покажем, когда можно прийти, и сразу примем запись.');

    if (state.pendingOpen) {
      var pending = state.pendingOpen;
      state.pendingOpen = null;
      var pendingApplied = applyOpen(pending);
      if (pendingApplied) {
        scrollToStep();
        focusStep();
      }
    } else {
      renderAll();
    }

    if (!liveSubscribed && typeof API.subscribeLive === 'function') {
      liveSubscribed = true;
      var sub = API.subscribeLive(function () { refreshSchedule(); });
      if (sub && typeof sub.start === 'function') sub.start();
    }
    notify();
  }

  function loadInitial() {
    state.days = [];
    for (var i = 0; i < DAYS_COUNT; i++) state.days.push(API.dayInfo(i));
    state.busy = {};
    state.days.forEach(function (d) { state.busy[d.iso] = { status: 'loading', list: [] }; });

    if (!API || !API.live) {
      enterOffline();
      return;
    }
    showLoading();

    var staffPromise = API.fetchStaff().then(
      function (res) { return { ok: true, staff: (res && res.staff) || [] }; },
      function () { return { ok: false, staff: [] }; }
    );
    var dayPromises = state.days.map(function (d) {
      return API.fetchBusy(d.iso).then(
        function (res) { return { ok: true, iso: d.iso, busy: (res && res.busy) || [] }; },
        function () { return { ok: false, iso: d.iso, busy: [] }; }
      );
    });

    Promise.all([staffPromise, Promise.all(dayPromises)]).then(function (results) {
      var staffRes = results[0];
      var daysRes = results[1];
      if (!staffRes.ok) {
        enterOffline();
        return;
      }
      state.staff = staffRes.staff.filter(function (s) { return s && s.id && s.active !== 0; });
      var okDays = 0;
      daysRes.forEach(function (r) {
        state.busy[r.iso] = r.ok ? { status: 'ok', list: r.busy } : { status: 'error', list: [] };
        if (r.ok) okDays++;
      });
      if (!okDays) {
        enterOffline();
        return;
      }
      goLive();
    }, function () {
      enterOffline();
    });
  }

  // Фоновая сверка расписания (SSE/опрос версии, после успешной записи или 409).
  function refreshSchedule() {
    if (!state.live || !API) return Promise.resolve();
    var staffPromise = API.fetchStaff().then(function (res) {
      if (res && Array.isArray(res.staff)) {
        state.staff = res.staff.filter(function (s) { return s && s.id && s.active !== 0; });
        window.BOOKING_STAFF = state.staff;
      }
    }, function () { /* оставляем прежний список */ });

    return staffPromise.then(function () {
      return Promise.all(state.days.map(function (d) {
        return API.fetchBusy(d.iso).then(
          function (res) { return { iso: d.iso, ok: true, busy: (res && res.busy) || [] }; },
          function () { return { iso: d.iso, ok: false }; }
        );
      }));
    }).then(function (results) {
      if (!state.live) return;
      results.forEach(function (r) {
        if (r.ok) {
          state.busy[r.iso] = { status: 'ok', list: r.busy };
        } else if (!state.busy[r.iso] || state.busy[r.iso].status !== 'ok') {
          state.busy[r.iso] = { status: 'error', list: [] };
        }
      });
      computeNearest();
      if (doneVisible()) { notify(); return; }
      invalidateChosenTime();
      if (state.step === 'time' && !doneVisible()) autoSelectDay();
      renderAll();
      notify();
    });
  }

  function staffOfDirection(direction) {
    return state.staff.filter(function (s) {
      return s && s.active !== 0 && staffHandles(s, direction);
    });
  }

  function slotsForDay(offset, master) {
    if (!state.live || !state.cart.length) return null;
    var day = state.days[offset];
    var cell = day ? state.busy[day.iso] : null;
    if (!cell || cell.status !== 'ok') return null;
    var dir = cartDirection();
    return API.computeSlots({
      dayOffset: offset,
      busy: cell.list,
      direction: dir,
      master: master || 'master-any',
      staff: staffOfDirection(dir),
      durationMin: cartDurationMin() || 15,
      now: new Date(),
    });
  }

  function freeCountForDay(offset, master) {
    var slots = slotsForDay(offset, master);
    if (!slots) return null;
    return slots.filter(function (s) { return s.state === 'free'; }).length;
  }

  function currentSlots() {
    if (!state.live || !state.cart.length) return [];
    var master = state.masterChosen ? state.master : 'master-any';
    return slotsForDay(state.day, master) || [];
  }

  // Автовыбор дня: если текущий день не подходит (нет окон или нет данных),
  // выбираем первый день со свободными окнами; если окон нет нигде — первый
  // загруженный день, чтобы показать пустое состояние с телефоном.
  function autoSelectDay() {
    var current = freeCountForDay(state.day, state.master);
    if (current !== null && current > 0) return false;
    var firstAvailable = -1;
    var firstLoaded = -1;
    for (var i = 0; i < state.days.length; i++) {
      var count = freeCountForDay(i, state.master);
      if (count === null) continue;
      if (firstLoaded === -1) firstLoaded = i;
      if (count > 0 && firstAvailable === -1) firstAvailable = i;
    }
    var next = firstAvailable !== -1 ? firstAvailable : firstLoaded;
    if (next !== -1 && next !== state.day) {
      state.day = next;
      state.time = '';
      return true;
    }
    return false;
  }

  function invalidateChosenTime() {
    if (!state.cart.length || !state.time) return;
    var slots = currentSlots();
    var stillFree = slots.some(function (s) { return s.time === state.time && s.state === 'free'; });
    if (stillFree) return;
    state.time = '';
    state.timeNotice = 'Выбранное время только что заняли. Выберите, пожалуйста, другое время.';
    if (state.step === 'contact') {
      state.step = 'time';
      if (!doneVisible() && state.ready) focusStep();
    }
  }

  /* ====================== Отрисовка ====================== */

  function dayInfo(offset) {
    return state.days[offset] || API.dayInfo(offset);
  }

  // ---------- Прогресс, карточка «Ваша запись», мобильная плашка ----------

  var STEP_ORDER = ['service', 'time', 'contact'];
  var STEP_NUMBERS = { service: 1, time: 2, contact: 3 };
  var STEP_TITLES = { service: 'Услуга', time: 'Время', contact: 'Подтверждение' };

  function renderProgress() {
    var root = $('#book-progress');
    if (!root) return;
    var currentIndex = STEP_ORDER.indexOf(state.step);
    $$('.book-progress__item', root).forEach(function (item) {
      var idx = STEP_ORDER.indexOf(item.dataset.progress);
      var current = idx === currentIndex;
      var done = idx < currentIndex;
      item.classList.toggle('is-current', current);
      item.classList.toggle('is-done', done);
      if (current) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
  }

  function syncStepStatus() {
    var status = $('#book-step-status');
    if (!status) return;
    status.textContent = 'Шаг ' + (STEP_NUMBERS[state.step] || 1) + ' из 3: ' + (STEP_TITLES[state.step] || '') + '.';
  }

  function pickedListHTML() {
    return state.cart.map(function (item) {
      return '<li class="book-picked__item">' +
        '<div class="book-picked__main">' +
          '<span class="book-picked__name">' + escapeHTML(item.name) + '</span>' +
          '<span class="book-picked__meta">' + escapeHTML(item.duration) + ' · ' + escapeHTML(item.price) + '</span>' +
        '</div>' +
        '<button class="book-picked__remove" type="button"' +
          ' data-cart-remove-dir="' + escapeHTML(item.direction) + '"' +
          ' data-cart-remove-name="' + escapeHTML(item.name) + '"' +
          ' aria-label="Убрать из записи: ' + escapeHTML(item.name) + '">Убрать</button>' +
      '</li>';
    }).join('');
  }

  function renderAside() {
    if (!els.aside) return;
    var list = $('#book-aside-list');
    var empty = $('#book-aside-empty');
    var total = $('#book-aside-total');
    var price = $('#book-aside-price');
    var dur = $('#book-aside-duration');
    var masterEl = $('#book-aside-master');
    var note = $('#book-aside-note');
    var next = $('#book-aside-next');
    var hasCart = state.cart.length > 0;

    if (list) {
      list.innerHTML = pickedListHTML();
      list.hidden = !hasCart;
    }
    if (empty) empty.hidden = hasCart;

    var person = (state.masterChosen && state.master !== 'master-any') ? findStaff(state.master) : null;
    if (masterEl) {
      masterEl.hidden = !person;
      masterEl.innerHTML = person ? '<span>Мастер:</span> <strong>' + escapeHTML(person.name) + '</strong>' : '';
    }
    if (total) total.hidden = !hasCart;
    if (price) price.textContent = hasCart ? cartTotalPrice() : '—';
    if (dur) dur.textContent = hasCart ? cartDurationLabel() : '';
    if (note) {
      note.textContent = state.cartNotice || '';
      note.hidden = !state.cartNotice;
    }
    if (next) {
      next.hidden = state.step !== 'service';
      next.disabled = !hasCart;
    }
  }

  function renderMobileCart() {
    var box = $('#book-mobile-cart');
    if (!box) return;
    if (!state.cart.length) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    box.hidden = false;
    box.innerHTML = '<p class="book-mobile-cart__title">Выбранные услуги <span>· ' + state.cart.length + '</span></p>' +
      '<ul class="book-picked">' + pickedListHTML() + '</ul>';
  }

  // Плашка показывается только когда открыт мастер записи, шаг «Услуга» и корзина
  // не пуста. На десктопе её скрывает CSS (медиазапрос < 1024px).
  function renderBookBar() {
    var bar = $('#book-bar');
    var summary = $('#book-bar-summary');
    var visible = !!(els.wizard && !els.wizard.hidden && state.live && state.step === 'service' && state.cart.length);
    if (bar) bar.hidden = !visible;
    document.body.classList.toggle('book-bar-visible', visible);
    if (!summary) return;
    if (!visible) {
      summary.textContent = '';
      return;
    }
    var n = state.cart.length;
    summary.textContent = n + ' ' + plural(n, ['услуга', 'услуги', 'услуг']) + ' · ' + cartTotalPrice() + ' · ' + cartDurationLabel();
  }

  // ---------- Шаг 1: услуга (поиск, популярные, конфликт направлений) ----------

  function normSearchText(value) {
    var ss = window.SalonSearch;
    if (ss && typeof ss.normalize === 'function') return ss.normalize(value);
    return normText(value);
  }

  // Смысловой поиск по услугам. Если выбран конкретный мастер — ищем по его
  // направлению; если корзина не пуста — сначала услуги направления корзины,
  // затем остальные (при добавлении другой направление покажет конфликт).
  function searchOfferItems(query) {
    var q = normSearchText(query);
    if (!q) return { entries: [], total: 0, relaxed: false, intents: [] };
    var person = (state.masterChosen && state.master !== 'master-any') ? findStaff(state.master) : null;
    var masterDir = person ? (staffDirections(person)[0] || '') : '';
    var ss = window.SalonSearch;

    if (ss && typeof ss.search === 'function') {
      var res;
      if (state.cart.length) {
        var prefDir = cartDirection();
        res = ss.search(query, {});
        var sorted = (res.items || []).slice().sort(function (a, b) {
          var ad = a.item.direction === prefDir ? 0 : 1;
          var bd = b.item.direction === prefDir ? 0 : 1;
          return ad - bd;
        });
        return { entries: sorted.slice(0, 10), total: res.total || sorted.length, relaxed: !!res.relaxed, intents: res.intents || [] };
      }
      var opts = { limit: 10 };
      if (masterDir) opts.direction = masterDir;
      res = ss.search(query, opts);
      return { entries: res.items || [], total: res.total || 0, relaxed: !!res.relaxed, intents: res.intents || [] };
    }

    // Фолбэк, если js/search.js не загрузился: простая подстрока без исключений.
    var list = PRICES.filter(function (item) {
      if (masterDir && !state.cart.length && item.direction !== masterDir) return false;
      return normText(item.name).indexOf(q) !== -1;
    });
    if (state.cart.length) {
      var dir = cartDirection();
      list.sort(function (a, b) {
        var ad = a.direction === dir ? 0 : 1;
        var bd = b.direction === dir ? 0 : 1;
        return ad - bd;
      });
    }
    return {
      entries: list.slice(0, 10).map(function (item) { return { item: item, score: 0, intents: [] }; }),
      total: list.length,
      relaxed: false,
      intents: []
    };
  }

  function buildBookHints() {
    var root = $('#book-service-hints');
    if (!root || root.children.length) return;
    var ss = window.SalonSearch;
    var hints = ss && Array.isArray(ss.popularQueries) ? ss.popularQueries : [];
    if (!hints.length) {
      root.hidden = true;
      return;
    }
    root.hidden = false;
    root.innerHTML = hints.map(function (hint) {
      return '<button class="book-hint" type="button" data-book-hint="' + escapeHTML(hint) + '" aria-pressed="false">' +
        escapeHTML(hint) + '</button>';
    }).join('');
  }

  function syncBookHints() {
    var root = $('#book-service-hints');
    if (!root) return;
    var search = $('#book-service-search');
    var q = normSearchText(search ? search.value : '');
    $$('[data-book-hint]', root).forEach(function (btn) {
      var active = !!q && normSearchText(btn.dataset.bookHint) === q;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function popularItems() {
    var list = [];
    var person = (state.masterChosen && state.master !== 'master-any') ? findStaff(state.master) : null;
    if (person) {
      var dir = staffDirections(person)[0];
      (POPULAR[dir] || []).slice(0, 6).forEach(function (name) {
        var item = findPrice(dir, name);
        if (item) list.push(item);
      });
      return list;
    }
    var plan = [['salon', 2], ['nails', 2], ['cosmetology', 2], ['body', 1], ['piercing', 1]];
    plan.forEach(function (pair) {
      (POPULAR[pair[0]] || []).slice(0, pair[1]).forEach(function (name) {
        var item = findPrice(pair[0], name);
        if (item) list.push(item);
      });
    });
    return list;
  }

  function offerHTML(item) {
    var inCart = isInCart(item.direction, item.name);
    return '<div class="book-offer">' +
      '<div class="book-offer__main">' +
        '<span class="book-offer__name">' + escapeHTML(item.name) + '</span>' +
        '<span class="book-offer__cat">' + escapeHTML(item.category || '') + '</span>' +
        '<span class="book-offer__meta">' + escapeHTML(item.price) + ' · ' + escapeHTML(item.duration) + '</span>' +
      '</div>' +
      '<button class="book-offer__add' + (inCart ? ' is-added' : '') + '" type="button" data-book-add' +
        ' data-dir="' + escapeHTML(item.direction) + '" data-name="' + escapeHTML(item.name) + '"' +
        ' aria-pressed="' + (inCart ? 'true' : 'false') + '">' +
        (inCart ? 'Добавлено' : 'Добавить') +
      '</button>' +
    '</div>';
  }

  function renderMasterHint() {
    var hint = $('#book-master-hint');
    if (!hint) return;
    var person = (state.masterChosen && state.master !== 'master-any') ? findStaff(state.master) : null;
    if (!person) {
      hint.hidden = true;
      hint.innerHTML = '';
      return;
    }
    hint.hidden = false;
    hint.innerHTML = 'Вы записываетесь к мастеру: <strong>' + escapeHTML(person.name) + '</strong>. ' +
      'Выберите услугу — мастера можно поменять на шаге «Время».';
  }

  function renderConflict() {
    var box = $('#book-direction-conflict');
    if (!box) return;
    if (!state.pendingConflict) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    var currentDir = cartDirection();
    box.hidden = false;
    box.innerHTML = '<p class="book-direction-conflict__text">В записи уже услуги направления „' + escapeHTML(dirLabel(currentDir)) +
        '“. Услуги другого направления — отдельный визит.</p>' +
      '<div class="book-direction-conflict__actions">' +
        '<button class="btn btn--primary btn--sm" type="button" data-book-replace>Заменить услуги в записи</button>' +
        '<button class="btn btn--ghost btn--sm" type="button" data-book-cancel-replace>Оставить как есть</button>' +
      '</div>';
  }

  function renderServiceStep() {
    buildBookHints();
    syncBookHints();
    renderMasterHint();
    renderConflict();
    var search = $('#book-service-search');
    var clear = $('#book-service-clear');
    var resultsEl = $('#book-service-results');
    var popularEl = $('#book-service-popular');
    var query = search ? search.value : '';
    var q = normSearchText(query);
    if (clear) clear.hidden = !query;

    if (q) {
      if (popularEl) {
        popularEl.hidden = true;
        popularEl.innerHTML = '';
      }
      if (resultsEl) {
        resultsEl.hidden = false;
        var found = searchOfferItems(query);
        if (!found.entries.length) {
          resultsEl.innerHTML = '<p class="book-offers__empty">Ничего не нашлось. Попробуйте сказать иначе — например, «женская стрижка», «маникюр», «чистка лица» — или позвоните: ' +
            '<a href="tel:+74954344590">+7 (495) 434-45-90</a>.</p>';
        } else {
          resultsEl.innerHTML =
            '<p class="book-results__status" id="book-results-status" role="status">Найдено ' + found.total + ' ' +
              plural(found.total, ['услуга', 'услуги', 'услуг']) + '</p>' +
            (found.relaxed ? '<p class="book-results__relaxed">Точных совпадений нет — вот близкие по смыслу варианты.</p>' : '') +
            '<div class="book-offers">' + found.entries.map(function (entry) { return offerHTML(entry.item); }).join('') + '</div>';
        }
      }
      return;
    }

    if (resultsEl) {
      resultsEl.hidden = true;
      resultsEl.innerHTML = '';
    }
    if (popularEl) {
      popularEl.hidden = false;
      var list = popularItems();
      popularEl.innerHTML = '<p class="book-offers__title">Популярные услуги</p>' +
        '<div class="book-offers">' + list.map(offerHTML).join('') + '</div>';
    }
  }

  function findOfferButton(dir, name) {
    if (!els.wizard) return null;
    var buttons = $$('[data-book-add]', els.wizard);
    for (var i = 0; i < buttons.length; i++) {
      if (buttons[i].dataset.dir === dir && buttons[i].dataset.name === name) return buttons[i];
    }
    return null;
  }

  function restoreOfferFocus(dir, name) {
    var btn = findOfferButton(dir, name);
    if (btn) {
      btn.focus({ preventScroll: true });
      return;
    }
    restoreAfterCartChange();
  }

  function restoreAfterCartChange() {
    if (document.activeElement && document.activeElement !== document.body) return;
    var asideNext = $('#book-aside-next');
    if (asideNext && !asideNext.hidden && !asideNext.disabled && asideNext.offsetParent !== null) {
      asideNext.focus({ preventScroll: true });
      return;
    }
    var barNext = $('#book-bar-next');
    var bar = $('#book-bar');
    if (barNext && bar && !bar.hidden && barNext.offsetParent !== null) {
      barNext.focus({ preventScroll: true });
      return;
    }
    var search = $('#book-service-search');
    if (search) search.focus({ preventScroll: true });
  }

  // ---------- Шаг 2: мастера, дни, слоты ----------

  function compatibleStaff(direction) {
    var order = {};
    MASTERS.forEach(function (m, i) { order[m.id] = i; });
    return state.staff.filter(function (s) {
      return s && s.active !== 0 && staffHandles(s, direction);
    }).sort(function (a, b) {
      var ai = order[a.id] == null ? 999 : order[a.id];
      var bi = order[b.id] == null ? 999 : order[b.id];
      return ai - bi;
    });
  }

  function renderMasterPills() {
    var root = $('#book-masters');
    if (!root) return;
    var people = compatibleStaff(cartDirection());
    if (state.master !== 'master-any' && !people.some(function (p) { return p.id === state.master; })) {
      state.master = 'master-any';
    }
    var html = '<button class="book-master-pill' + (state.master === 'master-any' ? ' is-selected' : '') + '" type="button"' +
      ' data-master-id="master-any" aria-pressed="' + (state.master === 'master-any' ? 'true' : 'false') + '">Любой свободный</button>';
    people.forEach(function (person) {
      var selected = state.master === person.id;
      html += '<button class="book-master-pill' + (selected ? ' is-selected' : '') + '" type="button"' +
        ' data-master-id="' + escapeHTML(person.id) + '" aria-pressed="' + (selected ? 'true' : 'false') + '">' +
        escapeHTML(person.name) + '</button>';
    });
    root.innerHTML = html;
  }

  function dayAriaLabel(d, count) {
    var label = d.top + ', ' + d.date;
    if (count === null) return label + ' — загружаем свободное время';
    if (count === 0) return label + ' — нет свободного времени';
    return label + ' — ' + count + ' ' + plural(count, ['окно', 'окна', 'окон']);
  }

  function renderDays() {
    var daysEl = $('#book-days');
    if (!daysEl) return;
    var html = '';
    state.days.forEach(function (d, i) {
      var count = freeCountForDay(i, state.master);
      var isEmpty = count === 0;
      var active = i === state.day;
      var countText = count === null ? '…' : (count === 0 ? 'нет окон' : count + ' ' + plural(count, ['окно', 'окна', 'окон']));
      html += '<button class="book-day' + (active ? ' is-active' : '') + (isEmpty ? ' is-empty' : '') + '" type="button"' +
        ' data-day="' + i + '" aria-pressed="' + (active ? 'true' : 'false') + '"' +
        ' aria-label="' + escapeHTML(dayAriaLabel(d, count)) + '"' +
        (isEmpty ? ' disabled' : '') + '>' +
        '<span class="book-day__top">' + escapeHTML(d.top) + '</span>' +
        '<span class="book-day__date">' + escapeHTML(d.date) + '</span>' +
        '<span class="book-day__count">' + escapeHTML(countText) + '</span>' +
      '</button>';
    });
    daysEl.innerHTML = html;
  }

  function showTimeHelp(text) {
    var help = $('#book-time-help');
    if (!help) return;
    var p = phoneMain();
    help.hidden = false;
    help.innerHTML = '<p>' + escapeHTML(text) + '</p>' +
      '<a class="btn btn--primary btn--sm" href="tel:' + escapeHTML(p.href) + '">' +
        icon('phone') + 'Позвонить ' + escapeHTML(p.label) +
      '</a>';
  }

  function slotPeriod(time) {
    var h = parseInt(String(time || '0').split(':')[0], 10) || 0;
    if (h < 12) return 'morning';
    if (h < 17) return 'day';
    return 'evening';
  }

  var PERIOD_TITLES = { morning: 'Утро', day: 'День', evening: 'Вечер' };

  function renderSlots() {
    var slotsEl = $('#book-slots');
    var notice = $('#book-time-notice');
    var help = $('#book-time-help');
    if (!slotsEl) return;

    if (notice) {
      notice.hidden = true;
      notice.textContent = '';
      notice.className = 'book-notice';
    }
    if (help) {
      help.hidden = true;
      help.innerHTML = '';
    }
    if (!state.cart.length) {
      slotsEl.innerHTML = '';
      return;
    }

    var day = state.days[state.day];
    var cell = day ? state.busy[day.iso] : null;

    if (!cell || cell.status === 'loading') {
      slotsEl.innerHTML = '';
      if (notice) {
        notice.hidden = false;
        notice.textContent = 'Смотрим свободное время на этот день…';
      }
      return;
    }
    if (cell.status === 'error') {
      slotsEl.innerHTML = '';
      if (notice) {
        notice.hidden = false;
        notice.className = 'book-notice book-notice--warn';
        notice.textContent = 'Не получилось показать свободное время на этот день. Выберите другой день или позвоните — подберём время вручную.';
      }
      showTimeHelp('Позвоните — подберём удобное время и запишем вас.');
      return;
    }

    var allSlots = currentSlots();
    state.slots = allSlots;
    var free = allSlots.filter(function (s) { return s.state === 'free'; });
    var warnText = state.timeNotice || '';

    if (warnText && notice) {
      notice.hidden = false;
      notice.className = 'book-notice book-notice--warn';
      notice.textContent = warnText;
    }

    if (!free.length) {
      slotsEl.innerHTML = '';
      var emptyText = 'На этот день свободного времени нет. Выберите другой день или позвоните — подберём время вручную.';
      if (notice) {
        notice.hidden = false;
        if (warnText) notice.className = 'book-notice book-notice--warn';
        notice.textContent = warnText ? warnText + ' ' + emptyText : emptyText;
      }
      showTimeHelp('Позвоните — подберём удобное время и запишем вас.');
      // Если выбран конкретный мастер, а у «Любого свободного» окна есть —
      // предлагаем переключиться одним нажатием.
      if (state.master !== 'master-any') {
        var anyCount = freeCountForDay(state.day, 'master-any');
        if (anyCount && anyCount > 0 && help) {
          var anyBtn = document.createElement('button');
          anyBtn.type = 'button';
          anyBtn.className = 'btn btn--ghost btn--sm book-time-help__any';
          anyBtn.setAttribute('data-time-any-master', '');
          anyBtn.textContent = 'Выбрать „Любой свободный“';
          help.appendChild(anyBtn);
        }
      }
      return;
    }

    var groups = { morning: [], day: [], evening: [] };
    free.forEach(function (slot) { groups[slotPeriod(slot.time)].push(slot); });
    var html = '';
    ['morning', 'day', 'evening'].forEach(function (key) {
      if (!groups[key].length) return;
      html += '<div class="book-slots__group">' +
        '<p class="book-slots__period">' + PERIOD_TITLES[key] + '</p>' +
        '<div class="book-slots__grid">' +
          groups[key].map(function (slot) {
            var selected = state.time === slot.time;
            return '<button class="book-slot' + (selected ? ' is-selected' : '') + '" type="button"' +
              ' data-time="' + escapeHTML(slot.time) + '" aria-pressed="' + (selected ? 'true' : 'false') + '">' +
              escapeHTML(slot.time) + '</button>';
          }).join('') +
        '</div>' +
      '</div>';
    });
    slotsEl.innerHTML = html;
  }

  function renderMobileChosen() {
    var el = $('#book-mobile-chosen');
    if (!el) return;
    if (!state.cart.length) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.hidden = false;
    el.textContent = cartNames() + ' · ' + cartDurationLabel() + ' · ' + cartTotalPrice();
  }

  // ---------- Шаг 3: сводка и контакты ----------

  function reviewMasterText() {
    if (state.masterChosen && state.master !== 'master-any') {
      var st = findStaff(state.master);
      return st ? st.name : (state.masterName || 'Выбранный мастер');
    }
    return 'Любой свободный мастер';
  }

  function renderReview() {
    var root = $('#book-review');
    if (!root) return;
    var day = state.days[state.day] || API.dayInfo(state.day);
    var when = (API.longDate(day.iso) || day.full) + ', ' + state.time;
    var itemsHtml = state.cart.map(function (item) {
      return '<li class="book-review__service"><span>' + escapeHTML(item.name) + '</span>' +
        '<strong>' + escapeHTML(item.price) + ' · ' + escapeHTML(item.duration) + '</strong></li>';
    }).join('');
    root.innerHTML =
      '<div class="book-review__block">' +
        '<div class="book-review__block-head"><h4>Услуги</h4>' +
          '<button class="book-review__edit" type="button" data-edit="service">Изменить</button></div>' +
        '<ul class="book-review__services">' + itemsHtml + '</ul>' +
        '<p class="book-review__line">Длительность: <strong>' + escapeHTML(cartDurationLabel()) + '</strong></p>' +
      '</div>' +
      '<div class="book-review__block">' +
        '<div class="book-review__block-head"><h4>Мастер и время</h4>' +
          '<button class="book-review__edit" type="button" data-edit="time">Изменить</button></div>' +
        '<p class="book-review__master">' + escapeHTML(reviewMasterText()) + '</p>' +
        '<p class="book-review__when">' + escapeHTML(when) + '</p>' +
      '</div>' +
      '<div class="book-review__total"><span>Итого</span><strong>' + escapeHTML(cartTotalPrice()) + '</strong></div>' +
      '<p class="book-review__note">' + escapeHTML(cartPriceNote()) + '</p>' +
      '<p class="book-review__address">Москва, ул. Щорса, 2, 1 этаж · вход со стороны улицы</p>';
  }

  function setBackVisibility() {
    $$('.book-back', els.wizard).forEach(function (btn) {
      btn.hidden = state.step === 'service';
    });
  }

  function renderAll() {
    if (!els.wizard) return;
    renderProgress();
    $$('.book-step', els.wizard).forEach(function (stepEl) {
      stepEl.hidden = stepEl.dataset.step !== state.step;
    });
    if (state.step === 'service') {
      renderServiceStep();
      renderMobileCart();
    } else if (state.step === 'time') {
      renderMasterPills();
      renderMobileChosen();
      renderDays();
      renderSlots();
    } else if (state.step === 'contact') {
      renderReview();
    }
    if (els.aside) els.aside.hidden = state.step === 'contact';
    renderAside();
    renderBookBar();
    setBackVisibility();
    syncStepStatus();
  }

  function focusStep() {
    var title = $('.book-step:not([hidden]) .book-step__title', els.wizard);
    if (!title) return;
    if (!title.hasAttribute('tabindex')) title.setAttribute('tabindex', '-1');
    title.focus({ preventScroll: true });
  }

  // Прокрутка к началу активного шага с отступом под липкую шапку.
  // Вызывается только при пользовательской смене шага — не из renderAll().
  function scrollToStep() {
    if (!els.wizard) return;
    var step = $('.book-step:not([hidden])', els.wizard);
    if (!step) return;
    var header = $('.header');
    var headerH = header ? header.getBoundingClientRect().height : 72;
    // offsetTop не учитывает transform анимации появления шага (translateY(10px)),
    // поэтому шаг встаёт ровно под шапку с отступом 16px.
    var pageTop = 0;
    var node = step;
    while (node) {
      pageTop += node.offsetTop;
      node = node.offsetParent;
    }
    var top = pageTop - (headerH + 16);
    window.scrollTo({ top: Math.max(0, top), behavior: reduceMotion() ? 'auto' : 'smooth' });
  }

  function scrollToBooking() {
    var section = $('#booking');
    if (!section) return;
    section.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  }

  /* ====================== Действия ====================== */

  function hideDone() {
    if (els.done) els.done.hidden = true;
    if (els.offline) els.offline.hidden = true;
    if (els.wizard) els.wizard.hidden = !state.live;
  }

  function focusActive(selector) {
    var el = els.wizard ? $(selector, els.wizard) : null;
    if (el) el.focus({ preventScroll: true });
  }

  function resetDownstreamForCart() {
    state.time = '';
    state.timeNotice = '';
    if (state.masterChosen && state.master !== 'master-any' && state.cart.length) {
      var person = findStaff(state.master);
      var dir = cartDirection();
      if (person && !staffHandles(person, dir)) {
        state.master = 'master-any';
        // masterChosen не сбрасываем: «любой свободный» — валидный выбор.
        state.cartNotice = 'Мастер ' + person.name + ' не выполняет услуги этого направления — подберём другого специалиста.';
      }
    }
  }

  // Добавить услугу в корзину или убрать её оттуда.
  // При конфликте направлений корзина не меняется: возвращаем { ok:false, conflict:true }
  // и показываем блок выбора «Заменить услуги в записи» / «Оставить как есть».
  function toggleService(direction, name) {
    var item = findPrice(direction, name);
    if (!item) return { ok: false };
    var idx = -1;
    for (var i = 0; i < state.cart.length; i++) {
      if (state.cart[i].direction === item.direction && state.cart[i].name === item.name) { idx = i; break; }
    }

    if (idx !== -1) {
      state.cart.splice(idx, 1);
      state.pendingConflict = null;
      state.cartNotice = 'Убрано: ' + item.name;
      state.service = state.cart[0] || null;
      state.direction = state.cart.length ? cartDirection() : state.direction;
      resetDownstreamForCart();
      if (!state.cart.length) state.step = 'service';
      renderAll();
      notify();
      return { ok: true, added: false };
    }

    // Повторный клик по той же конфликтной услуге = «Оставить как есть».
    if (state.pendingConflict && state.pendingConflict.direction === item.direction && state.pendingConflict.name === item.name) {
      state.pendingConflict = null;
      renderConflict();
      return { ok: false, conflict: true };
    }

    if (state.cart.length && state.cart[0].direction !== item.direction) {
      state.pendingConflict = { direction: item.direction, name: item.name };
      renderConflict();
      return { ok: false, conflict: true };
    }

    state.pendingConflict = null;
    state.cart.push(item);
    state.cartNotice = 'Добавлено: ' + item.name;
    state.service = state.cart[0];
    state.direction = item.direction;
    resetDownstreamForCart();
    if (state.step !== 'service') state.step = 'service';
    renderAll();
    notify();
    return { ok: true, added: true };
  }

  function applyConflictReplace() {
    if (!state.pendingConflict) return;
    var item = findPrice(state.pendingConflict.direction, state.pendingConflict.name);
    state.pendingConflict = null;
    if (!item) {
      renderAll();
      return;
    }
    var person = (state.masterChosen && state.master !== 'master-any') ? findStaff(state.master) : null;
    var note = 'Услуги заменены: ' + item.name;
    if (person && !staffHandles(person, item.direction)) {
      state.master = 'master-any';
      note = 'Услуги заменены. Подберём свободного мастера для нового направления.';
    }
    state.cart = [item];
    state.service = item;
    state.direction = item.direction;
    state.time = '';
    state.timeNotice = '';
    state.cartNotice = note;
    state.step = 'service';
    renderAll();
    notify();
    restoreOfferFocus(item.direction, item.name);
  }

  function cancelConflictReplace() {
    state.pendingConflict = null;
    renderConflict();
    var search = $('#book-service-search');
    if (search) search.focus({ preventScroll: true });
  }

  function clearCart() {
    state.cart = [];
    state.service = null;
    state.cartNotice = '';
    state.pendingConflict = null;
    state.master = 'master-any';
    state.masterChosen = false;
    state.time = '';
    state.timeNotice = '';
    state.step = 'service';
    renderAll();
    notify();
  }

  function goToTimeFromCart() {
    if (!state.cart.length) return;
    state.masterChosen = true;
    if (state.master !== 'master-any') {
      var person = findStaff(state.master);
      if (!person || !staffHandles(person, cartDirection())) state.master = 'master-any';
    }
    state.pendingConflict = null;
    state.cartNotice = '';
    state.time = '';
    state.timeNotice = '';
    state.step = 'time';
    autoSelectDay();
    renderAll();
    notify();
    scrollToStep();
    focusStep();
  }

  function selectService(direction, name) {
    return toggleService(direction, name);
  }

  function selectMaster(id) {
    if (id !== 'master-any') {
      var person = findStaff(id);
      if (!person) return;
      if (!staffHandles(person, cartDirection())) return;
      state.master = person.id;
    } else {
      state.master = 'master-any';
    }
    state.masterChosen = true;
    state.time = '';
    state.timeNotice = '';
    autoSelectDay();
    renderAll();
    notify();
    // Фокус возвращаем на выбранную пилюлю, страницу не прокручиваем.
    focusActive('[data-master-id="' + id + '"]');
  }

  function selectDay(offset) {
    if (offset < 0 || offset >= state.days.length) return;
    if (freeCountForDay(offset, state.master) === 0) return;
    state.day = offset;
    state.time = '';
    state.timeNotice = '';
    renderAll();
    focusActive('[data-day="' + offset + '"]');
  }

  function selectSlot(time) {
    if (!time) return;
    var isFree = currentSlots().some(function (s) { return s.time === time && s.state === 'free'; });
    if (!isFree) return;
    state.time = time;
    state.timeNotice = '';
    state.step = 'contact';
    renderAll();
    notify();
    scrollToStep();
    focusStep();
  }

  function goBack() {
    if (state.step === 'service') return;
    if (state.step === 'contact') {
      state.timeNotice = '';
      state.step = 'time';        // день и время сохраняются и остаются подсвеченными
    } else if (state.step === 'time') {
      state.timeNotice = '';
      state.step = 'service';
    }
    renderAll();
    notify();
    scrollToStep();
    focusStep();
  }

  function editStep(which) {
    if (which !== 'service' && which !== 'time') return;
    state.timeNotice = '';
    state.step = which;
    renderAll();
    notify();
    scrollToStep();
    focusStep();
  }

  // Возвращает true, если open() с параметрами что-то применил.
  function applyOpen(opts) {
    if (!state.live) return false;
    opts = opts || {};
    var applied = false;
    hideDone();
    state.timeNotice = '';

    if (opts.service) {
      var item = findPrice(opts.direction, opts.service) || findPrice('', opts.service);
      if (item) {
        var desired = null;
        if (opts.masterId) {
          var pre = findStaff(opts.masterId);
          if (pre && staffHandles(pre, item.direction)) desired = pre.id;
        } else if (state.masterChosen && state.master !== 'master-any') {
          var cur = findStaff(state.master);
          if (cur && staffHandles(cur, item.direction)) desired = cur.id;
        }
        state.pendingConflict = null;
        state.cartNotice = '';
        state.direction = item.direction;
        state.cart = [item];
        state.service = item;
        state.time = '';
        state.master = desired || 'master-any';
        state.masterChosen = true;
        state.step = 'time';
        applied = true;
      }
    }

    if (!applied && opts.masterId) {
      var person = findStaff(opts.masterId);
      if (person) {
        state.pendingConflict = null;
        state.cart = [];
        state.service = null;
        state.cartNotice = '';
        state.time = '';
        state.timeNotice = '';
        state.master = person.id;
        state.masterChosen = true;
        var dirs = staffDirections(person);
        state.direction = dirs[0] || opts.direction || state.direction;
        state.step = 'service';
        applied = true;
      }
    }

    if (!applied && opts.direction) {
      var validDir = DIRECTIONS.some(function (d) { return d.key === opts.direction; });
      if (validDir) {
        state.direction = opts.direction;
        state.step = 'service';
        applied = true;
      }
    }

    if (applied && state.step === 'time') autoSelectDay();
    renderAll();
    notify();
    return applied;
  }

  function open(opts) {
    opts = opts || {};
    if (!state.ready) {
      state.pendingOpen = opts;
      scrollToBooking();
      return;
    }
    if (!state.live) {
      scrollToBooking();
      var title = $('.booking-offline__title');
      if (title) {
        if (!title.hasAttribute('tabindex')) title.setAttribute('tabindex', '-1');
        title.focus({ preventScroll: true });
      }
      return;
    }
    var applied = applyOpen(opts);
    if (applied) {
      scrollToStep();
      focusStep();
    } else {
      scrollToBooking();
    }
  }

  function resetAll() {
    state.cart = [];
    state.cartNotice = '';
    state.pendingConflict = null;
    state.clientToken = '';
    state.lastDetails = null;
    state.lastSaved = null;
    state.lastManageUrl = '';
    state.service = null;
    state.master = 'master-any';
    state.masterChosen = false;
    state.time = '';
    state.timeNotice = '';
    state.step = 'service';
    state.submitting = false;
    clearFormErrors();
    if (els.form) els.form.reset();
    if (els.phone) els.phone.value = '+7';
    setSubmitBusy(false);
    if (els.done) els.done.hidden = true;
    if (els.offline) els.offline.hidden = true;
    if (els.loading) els.loading.hidden = true;
    if (els.wizard) els.wizard.hidden = !state.live;
    var search = $('#book-service-search');
    if (search) search.value = '';
    renderAll();
    notify();
  }

  /* ====================== Форма: ошибки и отправка ====================== */

  function setFieldError(input, errorEl, message) {
    if (!input || !errorEl) return;
    errorEl.textContent = message;
    errorEl.hidden = !message;
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  function clearFormErrors() {
    if (!els.form) return;
    setFieldError(els.name, $('#book-name-error'), '');
    setFieldError(els.phone, $('#book-phone-error'), '');
    setFieldError(els.consent, $('#book-consent-error'), '');
    if (els.formError) {
      els.formError.hidden = true;
      els.formError.textContent = '';
    }
  }

  function setSubmitBusy(busy) {
    state.submitting = busy;
    if (els.submit) els.submit.disabled = busy;
    var label = els.submit ? $('.btn__label', els.submit) : null;
    if (label) label.textContent = busy ? 'Записываем…' : 'Записаться';
  }

  function validateForm() {
    clearFormErrors();
    var firstInvalid = null;
    var nameValue = els.name ? els.name.value.trim() : '';
    if (nameValue.length < 2) {
      setFieldError(els.name, $('#book-name-error'), 'Напишите, пожалуйста, имя — как к вам обращаться.');
      firstInvalid = firstInvalid || els.name;
    }
    if (!validPhone(els.phone ? els.phone.value : '')) {
      setFieldError(els.phone, $('#book-phone-error'), 'Кажется, в номере не хватает цифр. Пример: +7 (999) 123-45-67.');
      firstInvalid = firstInvalid || els.phone;
    }
    if (els.consent && !els.consent.checked) {
      setFieldError(els.consent, $('#book-consent-error'), 'Поставьте, пожалуйста, галочку согласия — без неё не сможем принять запись.');
      firstInvalid = firstInvalid || els.consent;
    }
    return firstInvalid;
  }

  function showFormError(message) {
    if (!els.formError) return;
    els.formError.textContent = message;
    els.formError.hidden = false;
  }

  function doneRow(label, value) {
    return '<div class="book-done__row"><dt>' + escapeHTML(label) + '</dt><dd>' + value + '</dd></div>';
  }

  function showDone(saved, details) {
    if (!els.done) return;
    state.step = 'contact';
    if (els.wizard) els.wizard.hidden = true;
    if (els.offline) els.offline.hidden = true;
    els.done.hidden = false;
    renderBookBar();

    var masterName = (saved && saved.staff_name) ||
      (state.masterChosen && state.master !== 'master-any' ? ((findStaff(state.master) || {}).name || '') : '') ||
      'Любой свободный мастер';
    var p = phoneMain();
    var rows = [
      doneRow('Номер записи', escapeHTML(saved.id || '—')),
      doneRow('Услуги', escapeHTML(details.service)),
      doneRow('Мастер', escapeHTML(masterName)),
      doneRow('Дата', escapeHTML(API.longDate(details.date))),
      doneRow('Время', escapeHTML(details.time)),
      doneRow('Длительность', escapeHTML(details.duration || '')),
      doneRow('Стоимость', escapeHTML(details.price)),
      doneRow('Адрес', escapeHTML(SALON.address || 'Москва, ул. Щорса, 2, 1 этаж')),
      doneRow('Вход', 'со стороны улицы'),
      doneRow('Телефон салона', '<a href="tel:' + escapeHTML(p.href) + '">' + escapeHTML(p.label) + '</a>'),
    ];
    var rowsEl = $('#book-done-rows');
    if (rowsEl) rowsEl.innerHTML = rows.join('');

    var cancelEl = $('#book-done-cancel');
    if (cancelEl) {
      cancelEl.innerHTML = state.lastManageUrl
        ? 'Перенести или отменить запись можно по ссылке «Перенести или отменить» или по телефону ' +
          '<a href="tel:' + escapeHTML(p.href) + '">' + escapeHTML(p.label) + '</a>.'
        : 'Чтобы отменить или перенести запись, позвоните в салон по телефону ' +
          '<a href="tel:' + escapeHTML(p.href) + '">' + escapeHTML(p.label) + '</a> и назовите имя и время визита.';
    }
    var manageLink = $('#book-manage');
    if (manageLink) {
      if (state.lastManageUrl) { manageLink.href = state.lastManageUrl; manageLink.hidden = false; }
      else manageLink.hidden = true;
    }

    // Фокус на главное действие в блоке успеха: так следующий Tab не уводит
    // клавиатурного пользователя из подтверждения в соседний раздел.
    var againBtn = $('#book-again');
    if (againBtn) againBtn.focus({ preventScroll: true });
    else if (els.done) {
      if (!els.done.hasAttribute('tabindex')) els.done.setAttribute('tabindex', '-1');
      els.done.focus({ preventScroll: true });
    }
    els.done.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
  }

  // Отправка формы шага 3. Отдельного шага подтверждения нет: проверяем
  // корзину/время, валидируем поля и сразу отправляем запись.
  function confirmBooking(event) {
    if (event) event.preventDefault();
    if (state.submitting) return;
    if (!state.cart.length) {
      state.step = 'service';
      renderAll();
      notify();
      scrollToStep();
      focusStep();
      return;
    }
    if (!state.masterChosen || !state.time) {
      state.step = 'time';
      state.timeNotice = '';
      renderAll();
      notify();
      scrollToStep();
      focusStep();
      return;
    }
    var invalid = validateForm();
    if (invalid) {
      if (invalid.focus) invalid.focus();
      return;
    }

    var name = els.name.value.trim();
    var phone = formatPhone(els.phone.value);
    var comment = els.comment ? els.comment.value.trim() : '';
    var marketing = !!(els.marketing && els.marketing.checked);
    var day = state.days[state.day];
    var firstService = state.cart[0];
    var serviceName = cartSubmitName();
    var priceText = cartTotalPrice();
    var durationMin = cartDurationMin() || 15;
    var staffId = state.master === 'master-any' ? '' : state.master;
    var staffName = '';
    if (staffId) {
      var staffObj = findStaff(staffId);
      staffName = staffObj ? staffObj.name : '';
    }
    if (!state.clientToken) state.clientToken = 'web-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    var servicesPayload = state.cart.map(function (item) {
      return {
        name: item.name, price: item.price, duration: item.duration,
        direction: item.direction, category: item.category,
        staff_id: staffId, staff_name: staffName,
      };
    });

    var payload = {
      name: name, phone: phone,
      direction: firstService.direction,
      directionLabel: dirLabel(firstService.direction),
      category: state.cart.length === 1 ? firstService.category : 'Несколько услуг',
      service: serviceName,
      services: servicesPayload,
      price: priceText,
      duration_min: Math.min(durationMin, 480),
      staff_id: staffId,
      date: day.iso, time: state.time,
      comment: comment,
      consent: true,
      marketing_consent: marketing,
      client_token: state.clientToken,
    };
    var details = {
      name: name, phone: phone, comment: comment,
      direction: firstService.direction,
      category: state.cart.length === 1 ? firstService.category : 'Несколько услуг',
      service: serviceName,
      services: servicesPayload,
      duration: cartDurationLabel(),
      duration_min: durationMin,
      price: priceText,
      date: day.iso, dateText: API.longDate(day.iso),
      time: state.time,
      masterId: staffId, masterName: staffName || 'Любой свободный мастер',
    };

    setSubmitBusy(true);
    API.sendBooking(payload).then(function (res) {
      setSubmitBusy(false);
      if (res && res.ok) {
        var saved = (res.body && res.body.booking) || {};
        state.lastSaved = saved;
        state.lastDetails = details;
        if (els.form) els.form.reset();
        if (els.phone) els.phone.value = '+7 ';
        clearFormErrors();
        var token = saved.manage_token || res.body && res.body.manage_token || '';
        state.lastManageUrl = token ? 'manage.html?t=' + encodeURIComponent(token) : '';
        var bookingRecord = {
          id: saved.id || String(Date.now()),
          name: name, phone: phone,
          service: serviceName,
          services: servicesPayload,
          price: priceText,
          masterId: staffId, masterName: saved.staff_name || staffName || '',
          direction: firstService.direction,
          date: day.iso, dateText: API.longDate(day.iso),
          time: details.time,
          duration: details.duration,
          manageUrl: state.lastManageUrl,
          createdAt: new Date().toISOString(),
        };
        storeBooking(bookingRecord);
        showDone(saved, details);
        refreshSchedule();
        return;
      }
      if (res && res.status === 409) {
        state.time = '';
        state.timeNotice = 'Это время только что заняли. Выберите другое — свободные покажем заново.';
        state.step = 'time';
        renderAll();
        notify();
        scrollToStep();
        focusStep();
        refreshSchedule();
        return;
      }
      var msg;
      if (res && res.offline) {
        msg = 'Записаться онлайн сейчас не получается. Позвоните нам: ' + phoneMain().label + ' — администратор подберёт время.';
      } else {
        msg = (res && res.body && res.body.error) || 'Не получилось отправить запись. Попробуйте ещё раз или позвоните: ' + phoneMain().label + '.';
        msg = msg.replace('уже занято', 'уже заняли');
      }
      showFormError(msg);
    }, function () {
      setSubmitBusy(false);
      var msg = 'Не получилось отправить запись. Проверьте интернет и попробуйте ещё раз или позвоните: ' + phoneMain().label + '.';
      showFormError(msg);
    });
  }

  /* ====================== События ====================== */

  function bind() {
    if (els.wizard) {
      els.wizard.addEventListener('click', function (event) {
        var addBtn = event.target.closest('[data-book-add]');
        if (addBtn) {
          var dir = addBtn.dataset.dir;
          var name = addBtn.dataset.name;
          var res = toggleService(dir, name);
          if (res && res.ok) restoreOfferFocus(dir, name);
          return;
        }
        if (event.target.closest('[data-book-replace]')) { applyConflictReplace(); return; }
        if (event.target.closest('[data-book-cancel-replace]')) { cancelConflictReplace(); return; }

        var removeBtn = event.target.closest('[data-cart-remove-dir]');
        if (removeBtn) {
          toggleService(removeBtn.dataset.cartRemoveDir, removeBtn.dataset.cartRemoveName);
          restoreAfterCartChange();
          return;
        }
        if (event.target.closest('#book-aside-next')) { goToTimeFromCart(); return; }

        var masterBtn = event.target.closest('[data-master-id]');
        if (masterBtn && masterBtn.closest('#book-masters')) {
          selectMaster(masterBtn.dataset.masterId);
          return;
        }
        var dayBtn = event.target.closest('[data-day]');
        if (dayBtn) {
          if (!dayBtn.disabled) selectDay(Number(dayBtn.dataset.day));
          return;
        }
        var slotBtn = event.target.closest('.book-slot[data-time]');
        if (slotBtn) {
          if (!slotBtn.disabled) selectSlot(slotBtn.dataset.time);
          return;
        }
        if (event.target.closest('[data-time-any-master]')) {
          state.master = 'master-any';
          state.masterChosen = true;
          state.time = '';
          state.timeNotice = '';
          autoSelectDay();
          renderAll();
          notify();
          focusActive('[data-master-id="master-any"]');
          return;
        }
        var edit = event.target.closest('[data-edit]');
        if (edit) { editStep(edit.dataset.edit); return; }
        var back = event.target.closest('[data-back]');
        if (back) { goBack(); return; }
      });
    }

    var barNext = $('#book-bar-next');
    if (barNext) barNext.addEventListener('click', function () { goToTimeFromCart(); });

    var search = $('#book-service-search');
    var searchClear = $('#book-service-clear');
    if (search) {
      search.addEventListener('input', function () {
        renderServiceStep();
      });
      search.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && search.value) {
          event.preventDefault();
          search.value = '';
          renderServiceStep();
        }
      });
    }
    if (searchClear) {
      searchClear.addEventListener('click', function () {
        if (search) { search.value = ''; search.focus(); }
        renderServiceStep();
      });
    }
    var bookHints = $('#book-service-hints');
    if (bookHints) {
      bookHints.addEventListener('click', function (event) {
        var hint = event.target.closest('[data-book-hint]');
        if (!hint) return;
        if (search) search.value = hint.dataset.bookHint;
        renderServiceStep();
      });
    }

    if (els.form) els.form.addEventListener('submit', confirmBooking);

    var retryBtn = $('#booking-retry');
    if (retryBtn) retryBtn.addEventListener('click', function () { loadInitial(); });

    var callbackOpen = $('#callback-open');
    var callbackForm = $('#callback-form');
    if (callbackOpen && callbackForm) {
      callbackOpen.addEventListener('click', function () { callbackForm.hidden = !callbackForm.hidden; });
      callbackForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var cName = $('#callback-name'), cPhone = $('#callback-phone'), cTime = $('#callback-time'), cStatus = $('#callback-status'), cSubmit = $('#callback-submit');
        if (!cName || !cPhone) return;
        if (cName.value.trim().length < 2 || !validPhone(cPhone.value)) {
          if (cStatus) { cStatus.hidden = false; cStatus.textContent = 'Проверьте имя и телефон — без них не сможем перезвонить.'; }
          return;
        }
        if (cSubmit) cSubmit.disabled = true;
        if (API && typeof API.sendCallback === 'function') {
          API.sendCallback({ name: cName.value.trim(), phone: formatPhone(cPhone.value), preferred_time: cTime ? cTime.value.trim() : '' }).then(function (res) {
            if (cSubmit) cSubmit.disabled = false;
            if (res && res.ok) {
              if (cStatus) { cStatus.hidden = false; cStatus.textContent = 'Спасибо! Перезвоним в рабочее время салона.'; }
              cName.value = ''; if (cPhone) cPhone.value = '+7 '; if (cTime) cTime.value = '';
            } else if (cStatus) {
              cStatus.hidden = false; cStatus.textContent = 'Не получилось отправить. Позвоните нам: ' + phoneMain().label + '.';
            }
          }, function () {
            if (cSubmit) cSubmit.disabled = false;
            if (cStatus) { cStatus.hidden = false; cStatus.textContent = 'Не получилось отправить. Позвоните нам: ' + phoneMain().label + '.'; }
          });
        }
      });
    }

    var calendarBtn = $('#book-calendar');
    if (calendarBtn) calendarBtn.addEventListener('click', function () { downloadCalendar(); });
    var repeatBtn = $('#book-repeat');
    if (repeatBtn) repeatBtn.addEventListener('click', function () { repeatBooking(); });

    if (els.name) {
      els.name.addEventListener('input', function () {
        if (els.name.getAttribute('aria-invalid') === 'true' && els.name.value.trim().length >= 2) {
          setFieldError(els.name, $('#book-name-error'), '');
        }
      });
    }
    if (els.phone) {
      var phoneHint = $('#book-phone-hint');
      function syncPhoneHint() {
        if (!phoneHint) return;
        var v = els.phone.value.trim();
        phoneHint.hidden = !(v === '+7' || v === '+7 ');
      }
      if (!els.phone.value) els.phone.value = '+7';
      els.phone.dataset.prev = els.phone.value;
      syncPhoneHint();
      els.phone.addEventListener('focus', function () {
        if (!els.phone.value) els.phone.value = '+7';
        els.phone.dataset.prev = els.phone.value;
        syncPhoneHint();
      });
      els.phone.addEventListener('input', function (event) {
        var prev = els.phone.dataset.prev || '';
        var raw = els.phone.value;
        var deleting = !!(event && event.inputType && event.inputType.indexOf('delete') === 0);
        if (deleting && prev) {
          var prevDigits = prev.replace(/\D/g, '');
          var rawDigits = raw.replace(/\D/g, '');
          if (prevDigits && rawDigits === prevDigits) {
            prevDigits = prevDigits.slice(0, -1);
            if (prevDigits === '' || prevDigits === '7') raw = prevDigits === '7' ? '+7' : '+';
            else if (prevDigits.charAt(0) === '7') raw = '+7 ' + prevDigits.slice(1);
            else raw = prevDigits;
          }
        }
        if (raw === '') raw = '+';
        var partial = raw === '+' || raw === '+7' || raw === '+7 ';
        var formatted = formatPhoneInput(raw, deleting && partial);
        if (formatted !== els.phone.value) els.phone.value = formatted;
        els.phone.dataset.prev = els.phone.value;
        syncPhoneHint();
        if (els.phone.getAttribute('aria-invalid') === 'true' && validPhone(els.phone.value)) {
          setFieldError(els.phone, $('#book-phone-error'), '');
        }
      });
      els.phone.addEventListener('blur', function () {
        if (validPhone(els.phone.value)) {
          els.phone.value = formatPhone(els.phone.value);
        } else if (els.phone.value === '' || els.phone.value === '+' || els.phone.value === '+7' || els.phone.value === '+7 ') {
          els.phone.value = '+7';
        }
        els.phone.dataset.prev = els.phone.value;
        syncPhoneHint();
      });
    }
    if (els.consent) {
      els.consent.addEventListener('change', function () {
        if (els.consent.checked) setFieldError(els.consent, $('#book-consent-error'), '');
      });
    }

    var again = $('#book-again');
    if (again) {
      again.addEventListener('click', function () {
        resetAll();
        scrollToStep();
        focusStep();
      });
    }
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function downloadCalendar() {
    var d = state.lastDetails;
    if (!d) return;
    var start = d.date.replace(/-/g, '') + 'T' + d.time.replace(':', '') + '00';
    var dur = Number(d.duration_min || 60);
    var startDate = new Date(d.date + 'T' + d.time + ':00');
    var endDate = new Date(startDate.getTime() + dur * 60000);
    var end = endDate.getFullYear() + pad2(endDate.getMonth() + 1) + pad2(endDate.getDate()) + 'T' +
      pad2(endDate.getHours()) + pad2(endDate.getMinutes()) + '00';
    var lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Oranzhevy//Booking//RU',
      'BEGIN:VEVENT', 'UID:' + (state.lastSaved && state.lastSaved.id || Date.now()) + '@oranzhevy',
      'DTSTAMP:' + start, 'DTSTART:' + start, 'DTEND:' + end,
      'SUMMARY:' + 'Салон «Оранжевый» — ' + d.service,
      'LOCATION:' + 'Москва, ул. Щорса, 2, 1 этаж',
      'DESCRIPTION:' + ('Мастер: ' + d.masterName + '\nУслуги: ' + d.service + '\nТелефон: ' + phoneMain().label),
      'END:VEVENT', 'END:VCALENDAR'
    ];
    var blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'oranzhevy-booking.ics';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function repeatBooking() {
    var d = state.lastDetails;
    if (!d || !d.services || !d.services.length) return;
    var items = d.services.map(function (s) { return findPrice(s.direction, s.name); }).filter(Boolean);
    if (!items.length) return;
    state.cart = items;
    state.service = items[0];
    state.direction = items[0].direction;
    state.cartNotice = '';
    state.pendingConflict = null;
    var masterId = d.masterId && d.masterId !== 'master-any' ? d.masterId : '';
    if (masterId) {
      var person = findStaff(masterId);
      state.master = (person && staffHandles(person, items[0].direction)) ? person.id : 'master-any';
    } else {
      state.master = 'master-any';
    }
    state.masterChosen = true;
    state.time = '';
    state.timeNotice = '';
    state.day = 0;
    state.clientToken = '';
    state.step = 'time';
    hideDone();
    if (els.wizard) els.wizard.hidden = false;
    autoSelectDay();
    renderAll();
    notify();
    scrollToStep();
    focusStep();
  }

  /* ====================== Инициализация ====================== */

  function init() {
    els.loading = $('#booking-loading');
    els.offline = $('#booking-offline');
    els.wizard = $('#book-wizard');
    els.done = $('#book-done');
    els.form = $('#book-form');
    els.aside = $('#book-aside');
    els.name = $('#book-name');
    els.phone = $('#book-phone');
    els.consent = $('#book-consent');
    els.marketing = $('#book-marketing');
    els.comment = $('#book-comment');
    els.submit = $('#book-submit');
    els.formError = $('#book-form-error');

    renderStoredBookings();
    bind();

    if (!API) {
      enterOffline();
      return;
    }
    loadInitial();
  }

  window.SalonBooking = {
    open: open,
    selectService: function (opts) { open(opts || {}); },
    bookWithMaster: function (opts) {
      opts = opts || {};
      open({ masterId: opts.masterId, direction: opts.direction });
    },
    toggleService: toggleService,
    isInCart: isInCart,
    clearCart: clearCart,
    getNearestFor: getNearestFor,
    getNearestAny: getNearestAny,
    onUpdate: onUpdate,
    formatPhone: formatPhone,
    readBookings: readBookings,
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
