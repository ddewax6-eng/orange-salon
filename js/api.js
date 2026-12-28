// Слой живых данных: свободные окна, занятость и список мастеров из CRM.
// Здесь только сеть и расчёт доступности. Отрисовкой занимаются booking.js и main.js.
//
// Эндпоинты crm_server.py:
//   GET  /api/staff            — сотрудники и их направления
//   GET  /api/availability?day — занятые интервалы на день
//   GET  /api/version          — номер версии данных (страховка, если SSE недоступно)
//   GET  /api/stream           — SSE: change/hello при новой заявке или отмене
//   POST /api/bookings         — новая заявка (409, если окно успели занять)
//
// Важно: без работающего CRM-бэкенда слой не выдумывает свободное время и не
// подтверждает запись. На статичном хостинге (GitHub Pages) живая запись
// включается только внешним адресом CRM в js/api-config.js; иначе сайт честно
// предлагает позвонить.

(function () {
  'use strict';

  var CFG = window.SALON_API_BASE;
  var EXTERNAL = typeof CFG === 'string' && CFG.length > 0;
  var STATIC_HOST = /(^|\.)github\.io$/i.test(window.location.hostname) || CFG === false;
  var API_BASE = EXTERNAL
    ? CFG.replace(/\/+$/, '')
    : (window.location.protocol === 'file:' ? 'http://localhost:8000' : '');
  var LIVE = !STATIC_HOST || EXTERNAL;

  var REQUEST_TIMEOUT = 8000;

  function apiUrl(path) {
    return /^https?:\/\//i.test(path) ? path : API_BASE + path;
  }

  var BOOKING = window.BOOKING || {};
  var WORKDAY = BOOKING.workday || { open: 9, close: 21 };
  var LEAD = BOOKING.leadMinutes != null ? BOOKING.leadMinutes : 90;
  var STEP = 60;           // шаг сетки слотов, минуты
  var DURATION_MIN = 15;   // минимальная длительность услуги (для поиска ближайшего окна)

  // ---------- Даты ----------

  function pad2(n) { return String(n).padStart(2, '0'); }

  function isoDate(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function dayInfo(offset) {
    var date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + offset);
    var weekdays = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
    var months = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    var top = offset === 0 ? 'Сегодня' : offset === 1 ? 'Завтра' : weekdays[date.getDay()];
    return {
      offset: offset,
      top: top,
      short: weekdays[date.getDay()],
      date: date.getDate() + ' ' + months[date.getMonth()],
      full: weekdays[date.getDay()] + ', ' + date.getDate() + ' ' + months[date.getMonth()],
      iso: isoDate(date),
    };
  }

  // Полная дата для подтверждения записи: «26 декабря 2026»
  function longDate(iso) {
    var months = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
      'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
    var p = String(iso || '').split('-');
    if (p.length !== 3) return iso || '';
    var m = parseInt(p[1], 10);
    var d = parseInt(p[2], 10);
    if (!m || !d) return iso || '';
    return d + ' ' + months[m - 1] + ' ' + p[0];
  }

  function hhmmToMin(t) {
    var p = String(t || '').split(':');
    return Number(p[0]) * 60 + Number(p[1] || 0);
  }

  function minToHHMM(m) {
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }

  function parseDuration(text) {
    // '2 ч', '1 ч 30 мин', '30 мин', '1 ч 20 мин' → минуты
    var m = String(text || '').match(/(\d+)\s*ч/);
    var n = String(text || '').match(/(\d+)\s*мин/);
    var mins = (m ? parseInt(m[1], 10) * 60 : 0) + (n ? parseInt(n[1], 10) : 0);
    return mins > 0 ? mins : 60;
  }

  // ---------- Сеть ----------

  function request(path, options, timeoutMs) {
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = 0;
    var opts = Object.assign({ cache: 'no-store' }, options || {});
    if (controller) {
      opts.signal = controller.signal;
      timer = window.setTimeout(function () { controller.abort(); }, timeoutMs || REQUEST_TIMEOUT);
    }
    return window.fetch(apiUrl(path), opts).then(function (response) {
      if (timer) window.clearTimeout(timer);
      return response;
    }, function (error) {
      if (timer) window.clearTimeout(timer);
      throw error;
    });
  }

  function getJSON(path) {
    return request(path).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function fetchVersion() {
    return getJSON('/api/version');
  }

  function fetchStaff() {
    if (!BOOKING.endpoint || !LIVE) return Promise.resolve({ staff: [] });
    return getJSON('/api/staff');
  }

  // Занятость дня: { date, busy: [{ staff_id, direction, time, duration_min }] }
  // При ошибке сети промис отклоняется: вызывающий код обязан показать
  // «расписание недоступно», а не пустой список свободных окон.
  function fetchBusy(dayIso) {
    if (!BOOKING.endpoint || !LIVE) {
      return Promise.reject(new Error('Онлайн-запись сейчас не работает'));
    }
    return getJSON('/api/availability?day=' + encodeURIComponent(dayIso));
  }

  function sendBooking(payload) {
    if (!BOOKING.endpoint || !LIVE) {
      // Никакого «успеха» без CRM: на статичном хостинге запись не подтверждается.
      return Promise.resolve({
        ok: false,
        status: 0,
        offline: true,
        body: { error: 'Записаться онлайн сейчас не получается' },
      });
    }
    return request(BOOKING.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }, 12000).then(function (response) {
      return response.json().then(
        function (body) { return { ok: response.ok, status: response.status, body: body }; },
        function () { return { ok: response.ok, status: response.status, body: null }; }
      );
    });
  }


  function postPublic(path, payload) {
    if (!LIVE) {
      return Promise.resolve({ ok: false, status: 0, offline: true, body: { error: 'Сервис сейчас недоступен' } });
    }
    return request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
    }, 12000).then(function (response) {
      return response.json().then(
        function (body) { return { ok: response.ok, status: response.status, body: body }; },
        function () { return { ok: response.ok, status: response.status, body: null }; }
      );
    });
  }

  function sendCallback(payload) {
    return postPublic('/api/callback', payload);
  }

  function fetchManagedBooking(token) {
    if (!LIVE) return Promise.resolve({ ok: false, offline: true, body: { error: 'Сервис сейчас недоступен' } });
    return request('/api/manage/' + encodeURIComponent(token)).then(function (response) {
      return response.json().then(
        function (body) { return { ok: response.ok, status: response.status, body: body }; },
        function () { return { ok: response.ok, status: response.status, body: null }; }
      );
    }, function () { return { ok: false, status: 0, body: { error: 'Не получилось связаться с салоном' } }; });
  }

  function manageBooking(token, action, payload) {
    return postPublic('/api/manage/' + encodeURIComponent(token) + '/' + action, payload);
  }

  // ---------- Занятость ----------


  function overlaps(aStart, aDur, b) {
    var bs = hhmmToMin(b.time);
    var be = bs + Number(b.duration_min || 60);
    return bs < aStart + aDur && aStart < be;
  }

  function blocksDirection(b, direction) {
    return !b.staff_id && (!b.direction || !direction || b.direction === direction);
  }

  // Занята ли вся длительность услуги конкретным мастером
  function masterTaken(list, master, startMin, durationMin) {
    return (list || []).some(function (b) {
      return b.staff_id && b.staff_id === master && overlaps(startMin, durationMin || 60, b);
    });
  }

  // Занято ли направление целиком: заявка без конкретного мастера
  // (например, пирсинг и татуаж) занимает интервал у всех.
  function blockedForAll(list, direction, startMin, durationMin) {
    return (list || []).some(function (b) {
      return blocksDirection(b, direction) && overlaps(startMin, durationMin || 60, b);
    });
  }

  // «Любой мастер»: занято, только если занят ВЕСЬ интервал у КАЖДОГО доступного
  // мастера направления (плюс блокировка направления целиком).
  function allMastersBusy(list, staffOfDirection, startMin, durationMin) {
    if (!staffOfDirection.length) return false;
    return staffOfDirection.every(function (s) {
      return masterTaken(list, s.id, startMin, durationMin);
    });
  }

  function someMasterFree(list, staffOfDirection, direction, startMin, durationMin) {
    if (blockedForAll(list, direction, startMin, durationMin)) return false;
    if (!staffOfDirection.length) return true;
    return !allMastersBusy(list, staffOfDirection, startMin, durationMin);
  }

  // ---------- Слоты дня ----------

  // Возвращает список { time, startMin, state: 'free' | 'past' | 'taken' | 'until-close' }
  function computeSlots(opts) {
    var open = WORKDAY.open || 9;
    var close = WORKDAY.close || 21;
    var now = opts.now || new Date();
    var minuteNow = now.getHours() * 60 + now.getMinutes();
    var list = opts.busy || [];
    var staff = opts.staff || [];
    var duration = opts.durationMin || STEP;
    var out = [];
    for (var h = open; h < close; h++) {
      var start = h * 60;
      var state = 'free';
      if (opts.dayOffset === 0 && minuteNow + LEAD > start) state = 'past';
      else if (start + duration > close * 60) state = 'until-close';
      else if (!opts.master || opts.master === 'master-any') {
        if (!someMasterFree(list, staff, opts.direction, start, duration)) state = 'taken';
      } else if (masterTaken(list, opts.master, start, duration)) state = 'taken';
      out.push({ time: minToHHMM(start), startMin: start, state: state });
    }
    return out;
  }

  // Ближайшее свободное окно на несколько дней вперёд.
  // days: [{ offset, iso, busy }], staff: [{ id, directions, active }]
  function findNearest(opts) {
    var days = opts.days || [];
    var staff = (opts.staff || []).filter(function (s) {
      return s && s.active !== 0 && (!opts.direction || (s.directions || []).indexOf(opts.direction) !== -1);
    });
    var master = opts.master || 'master-any';
    var duration = opts.durationMin || DURATION_MIN;
    var now = opts.now || new Date();
    for (var i = 0; i < days.length; i++) {
      var day = days[i];
      if (day.offset < 0) continue;
      var slots = computeSlots({
        dayOffset: day.offset,
        busy: day.busy,
        direction: opts.direction,
        master: master,
        staff: staff,
        durationMin: duration,
        now: now,
      });
      for (var j = 0; j < slots.length; j++) {
        if (slots[j].state === 'free') {
          return { offset: day.offset, iso: day.iso, time: slots[j].time, info: dayInfo(day.offset) };
        }
      }
    }
    return null;
  }

  function isOpenNow(now) {
    var n = now || new Date();
    var m = n.getHours() * 60 + n.getMinutes();
    return m >= (WORKDAY.open || 9) * 60 && m < (WORKDAY.close || 21) * 60;
  }

  // ---------- Живой поток ----------

  // Подписка на SSE с страховочным опросом версии.
  // onChange() вызывается при каждом событии, только если данные действительно изменились.
  function subscribeLive(onChange) {
    var started = false;
    var version = 0;
    var pollTimer = 0;
    var streaming = false;

    function pollVersion() {
      fetchVersion().then(function (v) {
        if (v && typeof v.version !== 'undefined' && v.version !== version) {
          var first = version === 0;
          version = v.version;
          if (!first || streaming) onChange();
        }
      }).catch(function () {});
    }

    function start() {
      if (started || !BOOKING.endpoint || !LIVE) return;
      started = true;
      pollVersion();
      pollTimer = window.setInterval(pollVersion, 15000);

      if (typeof EventSource !== 'undefined') {
        try {
          var es = new EventSource(apiUrl('/api/stream'));
          es.addEventListener('hello', function () { streaming = true; });
          es.addEventListener('change', function () { onChange(); });
          es.onerror = function () { streaming = false; };
        } catch (e) { /* остаётся опрос */ }
      }

      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) onChange();
      });
      window.setInterval(function () { if (!document.hidden) onChange(); }, 60000);
    }

    return { start: start };
  }

  window.SalonAPI = {
    live: LIVE,
    apiUrl: apiUrl,
    WORKDAY: WORKDAY,
    LEAD: LEAD,
    STEP: STEP,
    pad2: pad2,
    isoDate: isoDate,
    dayInfo: dayInfo,
    longDate: longDate,
    hhmmToMin: hhmmToMin,
    minToHHMM: minToHHMM,
    parseDuration: parseDuration,
    fetchVersion: fetchVersion,
    fetchStaff: fetchStaff,
    fetchBusy: fetchBusy,
    sendBooking: sendBooking,
    sendCallback: sendCallback,
    fetchManagedBooking: fetchManagedBooking,
    manageBooking: manageBooking,
    computeSlots: computeSlots,
    findNearest: findNearest,
    isOpenNow: isOpenNow,
    subscribeLive: subscribeLive,
  };
})();
