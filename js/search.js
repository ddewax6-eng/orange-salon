// Смысловой (контекстный) поиск услуг салона «Оранжевый».
// Подключается после js/prices.js. Без библиотек.
//
// Публичный API: window.SalonSearch = { search(query, opts), normalize(text), popularQueries }
// Дополнительно для каталога: audienceOf(item), lengthOf(item).
//
// Как устроено:
//   1) normalize + токенизация + простая основа (отбрасывание частых окончаний);
//   2) понятия (INTENTS): аудитория, стрижка, укладка, окрашивание, уход за волосами,
//      ногти, лицо, массаж, депиляция, пирсинг, акции, бюджет, быстро;
//   3) у каждой услуги один раз строятся теги (аудитория, понятия, длина волос);
//   4) запрос превращается в набор условий (И): понятия, литеральные основы и
//      числовые ограничения («до 2000», «до 30 минут», «быстро», «дешево»);
//   5) если по всем условиям пусто — мягкий режим (OR по смыслу) с пометкой relaxed.

(function () {
  'use strict';

  var popularQueries = [
    'Женская стрижка', 'Мужская стрижка', 'Окрашивание', 'Маникюр',
    'Педикюр', 'Чистка лица', 'Массаж', 'Брови', 'Шугаринг'
  ];

  var STOPWORDS = {
    'хочу': 1, 'мне': 1, 'на': 1, 'в': 1, 'и': 1, 'или': 1, 'для': 1, 'с': 1,
    'под': 1, 'пожалуйста': 1, 'можно': 1, 'сделать': 1, 'нужна': 1, 'нужен': 1,
    'нужно': 1, 'как': 1, 'что': 1, 'а': 1, 'по': 1, 'я': 1, 'мы': 1, 'вы': 1,
    'бы': 1, 'не': 1, 'ли': 1, 'за': 1, 'от': 1, 'до': 1, 'чтобы': 1, 'если': 1,
    'меня': 1, 'мой': 1, 'моя': 1, 'мои': 1, 'подскажите': 1, 'посоветуйте': 1,
    'какой': 1, 'какая': 1, 'какие': 1, 'есть': 1, 'у': 1, 'к': 1, 'о': 1, 'об': 1,
    'но': 1, 'же': 1, 'только': 1, 'очень': 1, 'хотел': 1, 'хотела': 1,
    'хотелось': 1, 'хотим': 1, 'нужны': 1, 'какую': 1, 'какое': 1, 'где': 1,
    'это': 1, 'этот': 1, 'эта': 1, 'также': 1, 'еще': 1, 'уже': 1
  };

  var ENDINGS = [
    'иями', 'ями', 'ами', 'ией', 'иях', 'ях', 'ов', 'ев', 'ий', 'ый', 'ой', 'ей',
    'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ую', 'юю', 'ом', 'ем', 'ам', 'ям', 'ах',
    'ию', 'ия', 'ии', 'ому', 'ему', 'ого', 'его', 'ыми', 'ими', 'а', 'я', 'о', 'е',
    'у', 'ю', 'ы', 'и', 'ь', 'й'
  ].sort(function (a, b) { return b.length - a.length; });

  function normalize(text) {
    return String(text == null ? '' : text)
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9]+/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function rawTokens(text) {
    var n = normalize(text);
    return n ? n.split(' ') : [];
  }

  function stem(raw) {
    var token = String(raw || '');
    if (!token) return '';
    for (var i = 0; i < ENDINGS.length; i++) {
      var end = ENDINGS[i];
      if (token.length - end.length >= 3 && token.slice(-end.length) === end) {
        return token.slice(0, -end.length);
      }
    }
    return token;
  }

  function tokenize(text) {
    return rawTokens(text).map(stem);
  }

  // Совпадение основ: точное или по префиксу (для слов от 4 символов).
  function stemMatch(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    if (a.length >= 4 && b.length >= 4 && (a.indexOf(b) === 0 || b.indexOf(a) === 0)) return true;
    return false;
  }

  function stemInList(token, stems) {
    for (var i = 0; i < stems.length; i++) {
      if (stemMatch(token, stems[i])) return true;
    }
    return false;
  }

  // ---------- Словарь понятий ----------

  var INTENT_DEFS = [
    {
      id: 'women', audience: true,
      words: ['женская', 'женские', 'женской', 'женский', 'женщина', 'женщине', 'женщину', 'женщины', 'женщин', 'девушка', 'девушке', 'девушку', 'дамская', 'дамский', 'маме', 'маму', 'мама', 'жене', 'жену', 'себе'],
      phrases: ['для меня']
    },
    {
      id: 'men', audience: true,
      words: ['мужская', 'мужские', 'мужской', 'мужской', 'мужчина', 'мужчине', 'мужчину', 'мужчины', 'мужчин', 'парень', 'парню', 'парня', 'мужу', 'мужа', 'папе', 'папу', 'отцу', 'отца', 'сыну', 'сына'],
      phrases: []
    },
    {
      id: 'kids', audience: true,
      words: ['детская', 'детские', 'детский', 'детское', 'детск', 'ребенок', 'ребенку', 'ребенка', 'дети', 'детям', 'дочке', 'дочка', 'дочери', 'малыш', 'малышу'],
      phrases: []
    },
    {
      id: 'haircut',
      words: ['стрижка', 'стрижки', 'стрижку', 'стрижек', 'стричь', 'постричь', 'постричься', 'подстричь', 'подстричься', 'подравнивание', 'подравнять', 'подравн', 'кончики', 'сеченые', 'челка', 'челку', 'челки', 'каре', 'боб', 'модельная', 'машинка', 'машинкой', 'машинк', 'бритье', 'брить', 'борода', 'бороды', 'бороду', 'полировка', 'полиров', 'оформление'],
      phrases: ['стрижка волос', 'подравнять кончики']
    },
    {
      id: 'styling',
      words: ['укладка', 'укладки', 'укладку', 'уложить', 'уложу', 'локоны', 'локон', 'кудри', 'кудр', 'волны', 'волна', 'выпрямление', 'выпрямить', 'кератин', 'кератиновое', 'ботокс', 'текстурирование', 'химия', 'химическая', 'завивка', 'завивку', 'биозавивка', 'вечерняя', 'коктейльная', 'прическа', 'прическу', 'плетение', 'косы', 'гофре', 'плойка', 'утюжок'],
      phrases: ['вечерняя укладка', 'свадебная укладка']
    },
    {
      id: 'coloring',
      words: ['окрашивание', 'окрашивания', 'окрасить', 'покрасить', 'красить', 'цвет', 'цвета', 'тон', 'тонирование', 'тонировать', 'блонд', 'блондинка', 'мелирование', 'мелировать', 'осветление', 'осветлить', 'шатуш', 'омбре', 'контуринг', 'колорирование', 'airtouch'],
      phrases: ['цвет волос', 'окрашивание волос', 'покрасить волосы', 'окрасить волосы', 'air touch']
    },
    {
      id: 'gray',
      words: ['седина', 'седины', 'седину', 'камуфляж', 'поседение'],
      phrases: ['убрать седину', 'камуфляж седины']
    },
    {
      id: 'haircare',
      words: ['восстановление', 'восстановить', 'укрепление', 'укреплять', 'сыворотка', 'ампула', 'spa', 'перхоть', 'перхоти', 'детокс', 'скраб', 'челлула', 'мадре', 'bond', 'rebuilder'],
      phrases: ['уход за волосами', 'уход за волос', 'пилинг кожи головы', 'кожа головы', 'кожи головы', 'лечение волос', 'уходовые процедуры для волос', 'ламинирование волос', 'восстановление волос']
    },
    {
      id: 'nails',
      words: ['маникюр', 'маникюра', 'маникюру', 'ногти', 'ногтей', 'ногтям', 'ноготь', 'ноготок', 'ноготки', 'ноготков', 'гельлак', 'покрытие', 'покрытия', 'наращивание', 'нарастить', 'френч', 'лунки', 'педикюр', 'педикюра', 'стопа', 'стопы', 'кутикула', 'полигель', 'шеллак', 'дизайн'],
      phrases: ['гель лак', 'кошачий глаз', 'дизайн ногтей', 'укрепление ногтей', 'наращивание ногтей']
    },
    {
      id: 'manicure',
      words: ['маникюр', 'маникюра', 'маникюру'],
      phrases: []
    },
    {
      id: 'pedicure',
      words: ['педикюр', 'педикюра'],
      phrases: []
    },
    {
      id: 'face',
      words: ['лицо', 'лица', 'лице', 'кожа', 'кожи', 'кожу', 'кожей', 'чистка', 'чистки', 'чистку', 'пилинг', 'пилинга', 'прыщ', 'прыщи', 'прыщей', 'акне', 'воспаление', 'воспалений', 'морщины', 'морщин', 'лифтинг', 'микротоки', 'микроток', 'маска', 'маски', 'антиэйдж', 'антиейдж', 'поры', 'брови', 'бровей', 'бровь', 'ресницы', 'ресниц', 'веки', 'отечность'],
      phrases: ['уход за лицом', 'чистка лица', 'массаж лица', 'тон лица', 'цвет лица', 'проблемная кожа', 'проблемной кожи', 'лифтинг лица', 'микротоковая терапия', 'ламинирование ресниц', 'ламинирование бровей', 'коррекция бровей', 'архитектура бровей', 'окрашивание бровей', 'окрашивание ресниц']
    },
    {
      id: 'cleaning',
      words: ['чистка', 'чистки', 'чистку'],
      phrases: ['чистка лица', 'чистка т зоны', 'комбинированная чистка', 'ультразвуковая чистка']
    },
    {
      id: 'peeling',
      words: ['пилинг', 'пилинга', 'пилинги'],
      phrases: ['пилинг лица', 'пилинг кожи головы']
    },
    {
      id: 'brows',
      words: ['брови', 'бровей', 'бровь', 'ресницы', 'ресниц', 'ресница'],
      phrases: ['ламинирование ресниц', 'ламинирование бровей', 'коррекция бровей', 'архитектура бровей', 'окрашивание бровей', 'окрашивание ресниц']
    },
    {
      id: 'acne',
      words: ['прыщ', 'прыщи', 'прыщей', 'акне', 'антиакне', 'воспаление', 'воспалений'],
      phrases: ['проблемная кожа', 'проблемной кожи', 'лечение акне']
    },
    {
      id: 'face_massage',
      words: [],
      phrases: ['массаж лица', 'лифтинг массаж лица']
    },
    {
      id: 'massage',
      words: ['массаж', 'массажа', 'массажу', 'массажем', 'спина', 'спины', 'спине', 'спину', 'шея', 'шеи', 'шею', 'швз', 'антицеллюлитный', 'антицеллюлит', 'лимфодренажный', 'лимфодренаж', 'расслабить', 'расслабление', 'мышцы', 'мышц', 'тело', 'тела', 'ягодицы'],
      phrases: ['массаж спины', 'массаж тела', 'общий массаж', 'шейно воротниковый массаж']
    },
    {
      id: 'depilation',
      words: ['депиляция', 'депиляции', 'депиляцию', 'шугаринг', 'шугаринга', 'воск', 'восковая', 'восковой', 'гладкая', 'гладкой', 'гладкую', 'бикини', 'подмышка', 'подмышки', 'подмышечная', 'подмышечной', 'усы', 'усики'],
      phrases: ['убрать волосы', 'убрать волос', 'гладкая кожа', 'гладкой кожи', 'гладкую кожу', 'восковая депиляция', 'зона бикини']
    },
    {
      id: 'piercing',
      words: ['пирсинг', 'пирсинга', 'прокол', 'проколоть', 'проколот', 'уши', 'ухо', 'уха', 'ушей', 'мочка', 'мочки', 'мочк', 'серьга', 'серьги', 'серег', 'татуаж', 'татуажа', 'межресничка', 'межресничк', 'губа', 'губы', 'губ', 'украшение', 'украшения'],
      phrases: ['проколоть уши', 'прокол ушей', 'прокол мочки', 'замена украшения', 'татуаж брови', 'татуаж бровей', 'татуаж губ']
    },
    {
      id: 'ears',
      words: ['уши', 'ухо', 'уха', 'ушей', 'мочка', 'мочки', 'мочк'],
      phrases: ['проколоть уши', 'прокол ушей', 'прокол мочки']
    },
    {
      id: 'promo',
      words: ['акция', 'акции', 'акций', 'акцию', 'скидка', 'скидки', 'скидок', 'выгодно', 'распродажа', 'спецпредложение'],
      phrases: ['спец предложение']
    },
    {
      id: 'budget', constraint: 'price',
      words: ['дешево', 'дешевая', 'дешевый', 'дешевые', 'дешевле', 'недорого', 'недорогая', 'недорогой', 'недорогие', 'бюджетно', 'бюджетная', 'бюджетный', 'экономно', 'экономный'],
      phrases: []
    },
    {
      id: 'fast', constraint: 'time',
      words: ['быстро', 'быстрая', 'быстрый', 'быстрое', 'быстрые', 'недолго', 'недолгий', 'срочно', 'срочный'],
      phrases: ['по быстрому']
    }
  ];

  var INTENTS = {};
  var SINGLE_INDEX = {};   // stem → array of intent ids
  var PHRASES = [];        // { tokens:[stems], intents:[ids], raw }
  var PHRASE_BY_RAW = [];

  INTENT_DEFS.forEach(function (def) {
    var intent = {
      id: def.id,
      audience: !!def.audience,
      constraint: def.constraint || '',
      words: [],
      wordRaws: [],
      phrases: []
    };
    (def.words || []).forEach(function (w) {
      var raw = normalize(w);
      var st = stem(raw);
      if (!st) return;
      if (intent.words.indexOf(st) === -1) intent.words.push(st);
      intent.wordRaws.push(raw);
      if (!SINGLE_INDEX[st]) SINGLE_INDEX[st] = [];
      if (SINGLE_INDEX[st].indexOf(def.id) === -1) SINGLE_INDEX[st].push(def.id);
    });
    (def.phrases || []).forEach(function (p) {
      var raw = normalize(p);
      var tokens = tokenize(raw);
      if (!tokens.length) return;
      var phrase = { tokens: tokens, intents: [def.id], raw: raw };
      PHRASES.push(phrase);
      PHRASE_BY_RAW.push(phrase);
      intent.phrases.push(phrase);
    });
    INTENTS[def.id] = intent;
  });

  // Для фраз, которые встречаются у нескольких понятий, объединяем интенты.
  // Например, «проблемная кожа» → face + acne, «чистка лица» → face + cleaning,
  // «проколоть уши» → piercing + ears.
  function mergePhrases() {
    var byKey = {};
    var merged = [];
    PHRASES.forEach(function (p) {
      var key = p.tokens.join(' ');
      if (!byKey[key]) {
        byKey[key] = { tokens: p.tokens.slice(), intents: [], raw: p.raw };
        merged.push(byKey[key]);
      }
      p.intents.forEach(function (id) {
        if (byKey[key].intents.indexOf(id) === -1) byKey[key].intents.push(id);
      });
    });
    merged.sort(function (a, b) { return b.tokens.length - a.tokens.length; });
    PHRASES = merged;
    PHRASE_BY_RAW = merged;
  }
  mergePhrases();

  // «Главные» слова понятия: если запрос выражен через них (например,
  // «постричься» или «женщине»), совпадение главного слова в названии услуги
  // («Стрижка …», «… женская») считаем полноценным совпадением в названии.
  var HEAD_WORDS = {};
  (function () {
    var raw = {
      women: ['женская', 'женские', 'женской', 'женщина', 'женщине', 'женщины', 'женск', 'женщин'],
      men: ['мужская', 'мужские', 'мужской', 'мужчина', 'мужчине', 'мужчины', 'мужск', 'мужчин'],
      kids: ['детская', 'детские', 'детский', 'детск'],
      haircut: ['стрижка', 'стрижки', 'стрижку', 'постричь', 'постричься', 'подстричь', 'подстричься', 'стрижк', 'пострич'],
      styling: ['укладка', 'укладки', 'уложить', 'укладк'],
      coloring: ['окрашивание', 'окрасить', 'покрасить', 'тонирование', 'блонд', 'мелирование', 'осветление'],
      haircare: ['уход', 'ламинирование', 'восстановление', 'укрепление'],
      nails: ['маникюр', 'педикюр', 'ногти', 'ногтей', 'ногт'],
      face: ['лицо', 'лица', 'кожа', 'чистка', 'пилинг'],
      massage: ['массаж', 'спина'],
      depilation: ['депиляция', 'шугаринг'],
      piercing: ['прокол', 'татуаж', 'пирсинг']
    };
    Object.keys(raw).forEach(function (id) {
      HEAD_WORDS[id] = [];
      raw[id].forEach(function (w) {
        var st = stem(normalize(w));
        if (st && HEAD_WORDS[id].indexOf(st) === -1) HEAD_WORDS[id].push(st);
      });
    });
  })();

  function matchPhraseAt(tokens, index, phrase) {
    if (index + phrase.tokens.length > tokens.length) return false;
    for (var i = 0; i < phrase.tokens.length; i++) {
      if (!stemMatch(tokens[index + i], phrase.tokens[i])) return false;
    }
    return true;
  }

  function intentsForToken(rawToken) {
    var st = stem(rawToken);
    if (!st) return [];
    var ids = [];
    Object.keys(SINGLE_INDEX).forEach(function (key) {
      if (stemMatch(st, key)) {
        SINGLE_INDEX[key].forEach(function (id) {
          if (ids.indexOf(id) === -1) ids.push(id);
        });
      }
    });
    return { stem: st, intents: ids };
  }

  // ---------- Ограничения из текста запроса ----------

  function parseNumber(str) {
    var n = parseInt(String(str || '').replace(/\D/g, ''), 10);
    return isNaN(n) ? null : n;
  }

  function parseConstraints(normalized) {
    var text = ' ' + normalized + ' ';
    var constraints = { maxPrice: null, maxTime: null };
    var intents = [];

    // Время: «до 30 минут», «до 1 часа», «30 минут», «1 час».
    text = text.replace(/(?:^|\s)(?:до|не более|максимум|за)?\s*(\d+)\s*(час(?:а|ов)?|ч|минут(?:а|ы)?|мин)(?=\s|$)/g, function (all, num, unit) {
      var n = parseInt(num, 10);
      if (!n) return all;
      var minutes = /^ч/.test(unit) ? n * 60 : n;
      if (constraints.maxTime === null || minutes < constraints.maxTime) constraints.maxTime = minutes;
      if (minutes <= 30) intents.push('fast');
      return ' ';
    });

    // Цена с предлогом: «до 2000», «дешевле 2000», «не дороже 2000», «2 тыс».
    text = text.replace(/(?:^|\s)(?:до|дешевле|не дороже|максимум|бюджет|за)\s+(\d{1,3}(?:\s+\d{3})+|\d+)\s*(тыс(?:яч[аи]?)?|к)?(?=\s|$)/g, function (all, num, unit) {
      var n = parseNumber(num);
      if (n === null) return all;
      if (unit) n *= 1000;
      if (constraints.maxPrice === null || n < constraints.maxPrice) constraints.maxPrice = n;
      intents.push('budget');
      return ' ';
    });

    // «2 тыс» без предлога.
    text = text.replace(/(?:^|\s)(\d+)\s*(тыс(?:яч[аи]?)?|к)(?=\s|$)/g, function (all, num) {
      var n = parseInt(num, 10);
      if (!n) return all;
      var price = n * 1000;
      if (constraints.maxPrice === null || price < constraints.maxPrice) constraints.maxPrice = price;
      intents.push('budget');
      return ' ';
    });

    // «2000 руб» / «2000 р».
    text = text.replace(/(?:^|\s)(\d{1,3}(?:\s+\d{3})+|\d+)\s*(?:руб(?:\.|лей|ля)?|р)(?=\s|$)/g, function (all, num) {
      var n = parseNumber(num);
      if (n === null) return all;
      if (constraints.maxPrice === null || n < constraints.maxPrice) constraints.maxPrice = n;
      intents.push('budget');
      return ' ';
    });

    // Отдельное число в запросе («2000», «стрижка 1500») — ограничение цены.
    var tokens = rawTokens(text);
    tokens.forEach(function (tok) {
      if (/^\d+$/.test(tok)) {
        var n = parseInt(tok, 10);
        if (n >= 100) {
          if (constraints.maxPrice === null || n < constraints.maxPrice) constraints.maxPrice = n;
          intents.push('budget');
          text = text.replace(new RegExp('(^|\\s)' + tok + '(?=\\s|$)'), ' ');
        }
      }
    });

    return {
      text: text.replace(/\s+/g, ' ').trim(),
      maxPrice: constraints.maxPrice,
      maxTime: constraints.maxTime,
      intents: intents
    };
  }

  // ---------- Разбор запроса на условия ----------

  function parseQuery(query) {
    var normalized = normalize(query);
    var parsed = parseConstraints(normalized);
    var text = parsed.text;
    var tokens = rawTokens(text);
    var tokenStems = tokens.map(stem);
    var used = tokens.map(function () { return false; });
    var intents = [];
    var intentTokens = {};
    var literals = [];

    function addIntent(id) {
      if (id && intents.indexOf(id) === -1) intents.push(id);
    }
    function addIntentToken(id, tokenStem) {
      if (!id || !tokenStem) return;
      if (!intentTokens[id]) intentTokens[id] = [];
      if (intentTokens[id].indexOf(tokenStem) === -1) intentTokens[id].push(tokenStem);
    }

    // Фразы (от длинных к коротким).
    for (var i = 0; i < tokenStems.length; i++) {
      if (used[i]) continue;
      for (var p = 0; p < PHRASES.length; p++) {
        var phrase = PHRASES[p];
        if (!matchPhraseAt(tokenStems, i, phrase)) continue;
        phrase.intents.forEach(function (id) {
          addIntent(id);
          phrase.tokens.forEach(function (st) { addIntentToken(id, st); });
        });
        for (var j = 0; j < phrase.tokens.length; j++) used[i + j] = true;
        i += phrase.tokens.length - 1;
        break;
      }
    }

    // Одиночные токены.
    var hasHairFiller = false;
    var nonFillerCount = 0;
    intents.forEach(function () { nonFillerCount++; });
    var tokenInfos = [];
    for (var t = 0; t < tokens.length; t++) {
      if (used[t]) continue;
      var raw = tokens[t];
      if (STOPWORDS[raw]) continue;
      var found = intentsForToken(raw);
      if (!found.intents.length && (raw === 'волос' || raw === 'волосы' || raw === 'волосам' || raw === 'волосами' || raw === 'волосах' || found.stem === 'волос')) {
        hasHairFiller = true;
        tokenInfos.push({ type: 'filler', raw: raw, stem: found.stem });
        continue;
      }
      if (found.intents.length) {
        found.intents.forEach(function (id) {
          if (INTENTS[id] && INTENTS[id].constraint) {
            addIntent(id);
            if (id === 'budget') {
              if (parsed.maxPrice === null || 2000 < parsed.maxPrice) parsed.maxPrice = 2000;
            } else if (id === 'fast') {
              if (parsed.maxTime === null || 30 < parsed.maxTime) parsed.maxTime = 30;
            }
          } else {
            addIntent(id);
            addIntentToken(id, found.stem);
          }
        });
        tokenInfos.push({ type: 'intent', raw: raw, stem: found.stem, intents: found.intents });
      } else {
        literals.push({ type: 'literal', raw: raw, stem: found.stem });
        tokenInfos.push({ type: 'literal', raw: raw, stem: found.stem });
      }
    }

    // «Волосы» — общее слово: если в запросе уже есть смысл, оно не сужает выдачу.
    var hasOtherMeaning = intents.length > 0 || literals.length > 0 || parsed.maxPrice !== null || parsed.maxTime !== null;
    if (hasHairFiller && !hasOtherMeaning) {
      tokenInfos.forEach(function (info) {
        if (info.type === 'filler') literals.push({ type: 'literal', raw: info.raw, stem: info.stem });
      });
    }

    parsed.intents.forEach(function (id) {
      if (intents.indexOf(id) === -1) intents.push(id);
    });

    return {
      normalized: normalized,
      intents: intents,
      intentTokens: intentTokens,
      literals: literals,
      constraints: { maxPrice: parsed.maxPrice, maxTime: parsed.maxTime },
      hasSemantic: intents.length > 0 || literals.length > 0,
      hasConstraints: parsed.maxPrice !== null || parsed.maxTime !== null
    };
  }

  // ---------- Теги услуг ----------

  var records = [];
  var recordsSource = null;

  function priceMin(price) {
    var compact = String(price || '').replace(/\s+/g, '');
    var m = compact.match(/\d+/);
    return m ? parseInt(m[0], 10) : 0;
  }

  function durationMin(duration) {
    var text = String(duration || '');
    var h = text.match(/(\d+)\s*ч/);
    var m = text.match(/(\d+)\s*мин/);
    return (h ? parseInt(h[1], 10) * 60 : 0) + (m ? parseInt(m[1], 10) : 0);
  }

  function lengthOfItem(item) {
    var n = String(item && item.name || '').toLowerCase();
    if (/ниже лопаток/.test(n)) return 'below';
    if (/до лопаток|лопаток/.test(n)) return 'blades';
    if (/до плеч|плеч/.test(n)) return 'shoulders';
    if (/коротк/.test(n)) return 'short';
    if (/длинн|очень длинн/.test(n)) return 'long';
    return '';
  }

  var WOMEN_CATEGORIES = {
    'женские стрижки': 1,
    'укладки волос': 1,
    'окрашивание': 1,
    'текстурирование волос': 1,
    'уход за волосами': 1,
    'маникюр': 1,
    'дизайн ногтей': 1,
    'уход за ногтями': 1,
    'педикюр': 1,
    'уходы за лицом': 1,
    'пилинги': 1,
    'чистки и уходы': 1,
    'брови и ресницы': 1,
    'массаж лица': 1,
    'массаж тела': 1,
    'депиляция': 1,
    'шугаринг': 1,
    'пирсинг и татуаж': 1
  };

  function computeAudience(nameNorm, catNorm) {
    // Дети — только если в названии есть «детск»; категория «Женские стрижки»
    // не делает детскую стрижку женской.
    if (/детск/.test(nameNorm)) return ['kids'];
    // «Стрижка модельная» лежит в категории «Мужские стрижки», но фактически унисекс.
    if (nameNorm === 'стрижка модельная') return ['women', 'men'];
    // Явно мужские позиции: категория «Мужские стрижки», «мужской …», «… мужской»,
    // «для мужчин», машинка, борода, бритьё, камуфляж.
    if (catNorm === 'мужские стрижки' || /мужск|мужчин|машинк|камуфляж|(^|[^а-я])(бород|брить)/.test(nameNorm)) return ['men'];
    if (WOMEN_CATEGORIES[catNorm]) return ['women'];
    return ['all'];
  }

  function buildRecords() {
    var prices = window.PRICES || [];
    if (recordsSource === prices && records.length === prices.length && records.length) return records;
    records = prices.map(function (item, index) {
      var nameNorm = normalize(item.name);
      var catNorm = normalize(item.category);
      var dirNorm = normalize(item.direction);
      var labelNorm = normalize((DIRECTION_LABELS[item.direction] || ''));
      var nameTokens = tokenize(nameNorm);
      var catTokens = tokenize(catNorm);
      var dirTokens = tokenize(dirNorm + ' ' + labelNorm);
      var allStems = nameTokens.concat(catTokens, dirTokens);
      var audience = computeAudience(nameNorm, catNorm);
      var tags = {};
      if (audience.indexOf('women') !== -1 || audience.indexOf('all') !== -1) tags.women = true;
      if (audience.indexOf('men') !== -1 || audience.indexOf('all') !== -1) tags.men = true;
      if (audience.indexOf('kids') !== -1) tags.kids = true;

      if (catNorm === 'женские стрижки' || catNorm === 'мужские стрижки' || /стрижк|пострич|подравн|челк|каре|боб|машинк|полиров|оформлен|(^|[^а-я])(бород|брить)/.test(nameNorm)) tags.haircut = true;
      if (catNorm === 'укладки волос' || catNorm === 'текстурирование волос' || /укладк|локон|кудр|выпрям|кератин|завивк|биозавив|химическ|прическ|плетен|косы|гофре|плойк|утюжк|вечерн|коктейльн/.test(nameNorm)) tags.styling = true;
      if (catNorm === 'окрашивание') tags.coloring = true;
      if (/камуфляж|седин/.test(nameNorm)) tags.gray = true;
      if (catNorm === 'уход за волосами' || /ламинирование волос|лечение волос|уход за волос|кожи головы|кожа головы|bond|челлула|детокс.*волос|перхот/.test(nameNorm)) tags.haircare = true;
      if (catNorm === 'маникюр' || catNorm === 'дизайн ногтей' || catNorm === 'уход за ногтями' || catNorm === 'педикюр') tags.nails = true;
      if (catNorm === 'маникюр' || catNorm === 'дизайн ногтей' || catNorm === 'уход за ногтями' || /маникюр/.test(nameNorm)) tags.manicure = true;
      if (catNorm === 'педикюр' || /педикюр/.test(nameNorm)) tags.pedicure = true;
      if (catNorm === 'уходы за лицом' || catNorm === 'пилинги' || catNorm === 'чистки и уходы' || catNorm === 'брови и ресницы' || catNorm === 'массаж лица' || (catNorm === 'акции' && /пилинг|микроток|массаж|лиц/.test(nameNorm))) tags.face = true;
      if (catNorm === 'пилинги' || /пилинг/.test(nameNorm)) tags.peeling = true;
      if (catNorm === 'чистки и уходы' || (/чистк/.test(nameNorm) && !/без чистк/.test(nameNorm))) tags.cleaning = true;
      if (catNorm === 'брови и ресницы' || /бров|ресниц/.test(nameNorm)) tags.brows = true;
      if (catNorm === 'чистки и уходы' || /антиакне|акне|проблемн|воспал/.test(nameNorm)) tags.acne = true;
      if (catNorm === 'массаж лица' || /массаж лица/.test(nameNorm)) tags.face_massage = true;
      if (catNorm === 'массаж тела') tags.massage = true;
      if (catNorm === 'депиляция' || catNorm === 'шугаринг' || /депиляц|шугаринг/.test(nameNorm)) tags.depilation = true;
      if (catNorm === 'пирсинг и татуаж' || /прокол|татуаж|межресничк|пирсинг/.test(nameNorm)) tags.piercing = true;
      if (/мочк|ух[ао]|уши|ушей/.test(nameNorm)) tags.ears = true;
      if (catNorm === 'акции' || item.category === 'Акции') tags.promo = true;

      return {
        item: item,
        index: index,
        nameNorm: nameNorm,
        catNorm: catNorm,
        dirNorm: dirNorm,
        nameTokens: nameTokens,
        catTokens: catTokens,
        dirTokens: dirTokens,
        allStems: allStems,
        audience: audience,
        tags: tags,
        length: lengthOfItem(item),
        priceMin: priceMin(item.price),
        durMin: durationMin(item.duration),
        isPromo: item.category === 'Акции'
      };
    });
    recordsSource = prices;
    return records;
  }

  var DIRECTION_LABELS = {
    salon: 'Волосы',
    nails: 'Ногти',
    cosmetology: 'Косметология',
    body: 'Тело',
    piercing: 'Пирсинг и татуаж'
  };

  // ---------- Совпадение и вес ----------

  function literalMatches(record, literal) {
    if (stemInList(literal.stem, record.allStems)) return true;
    return false;
  }

  function literalScore(record, literal) {
    var score = 0;
    if (stemInList(literal.stem, record.nameTokens)) score += 4;
    else if (stemInList(literal.stem, record.catTokens)) score += 2;
    else if (stemInList(literal.stem, record.dirTokens)) score += 1;
    return score;
  }

  function intentTokenMatchesName(record, intentId, tokenStem) {
    var intent = INTENTS[intentId];
    if (!intent) return false;
    if (tokenStem && stemInList(tokenStem, record.nameTokens)) return true;
    // Если в запросе было слово-синоним, не попавшее в основу названия,
    // допускаем совпадение с любым словом понятия в названии (вес ниже).
    return false;
  }

  function intentSynonymInName(record, intentId) {
    var intent = INTENTS[intentId];
    if (!intent) return false;
    for (var i = 0; i < intent.words.length; i++) {
      if (stemInList(intent.words[i], record.nameTokens)) return true;
    }
    return false;
  }

  function intentSynonymInCategory(record, intentId) {
    var intent = INTENTS[intentId];
    if (!intent) return false;
    for (var i = 0; i < intent.words.length; i++) {
      if (stemInList(intent.words[i], record.catTokens)) return true;
    }
    return false;
  }

  function conditionMatches(record, condition) {
    if (condition.type === 'literal') return literalMatches(record, condition);
    if (condition.type === 'intent') {
      if (!INTENTS[condition.id]) return false;
      return !!record.tags[condition.id];
    }
    return false;
  }

  function intentHeadHit(record, intentId, tokenStems) {
    var heads = HEAD_WORDS[intentId] || [];
    if (!heads.length) return false;
    var queryIsHead = false;
    (tokenStems || []).forEach(function (tok) {
      if (stemInList(tok, heads)) queryIsHead = true;
    });
    if (!queryIsHead) return false;
    for (var i = 0; i < record.nameTokens.length; i++) {
      if (stemInList(record.nameTokens[i], heads)) return true;
    }
    return false;
  }

  function conditionScore(record, condition) {
    var score = 0;
    if (condition.type === 'literal') {
      score += literalScore(record, condition);
    } else if (condition.type === 'intent') {
      var id = condition.id;
      if (record.tags[id]) score += 2;
      var literalHit = false;
      (condition.tokens || []).forEach(function (tok) {
        if (stemInList(tok, record.nameTokens)) literalHit = true;
      });
      if (literalHit || intentHeadHit(record, id, condition.tokens)) score += 4;
      else if (intentSynonymInName(record, id)) score += 2;
      if (intentSynonymInCategory(record, id)) score += 2;
    }
    return score;
  }

  // ---------- Фильтры каталога и ограничения ----------

  function matchesFilters(record, filters, queryInfo) {
    if (filters.direction && filters.direction !== 'all' && record.item.direction !== filters.direction) return false;
    if (filters.promo && !record.isPromo) return false;
    if (filters.promo !== true && filters.direction && filters.direction !== 'all' && record.isPromo) {
      // Как и раньше: в конкретном направлении акции показываем только при
      // включённом фильтре «Акции» или если запрос сам про акции.
      var promoRequested = queryInfo && queryInfo.intents && queryInfo.intents.indexOf('promo') !== -1;
      if (!promoRequested) return false;
    }
    if (filters.maxPrice && record.priceMin > 2000) return false;
    if (filters.maxTime && record.durMin > 60) return false;

    var gender = filters.gender || '';
    if (gender === 'female' || gender === 'women') {
      if (record.audience.indexOf('women') === -1 && record.audience.indexOf('all') === -1) return false;
    } else if (gender === 'male' || gender === 'men') {
      if (record.audience.indexOf('men') === -1 && record.audience.indexOf('all') === -1) return false;
    } else if (gender === 'kids') {
      if (record.audience.indexOf('kids') === -1) return false;
    }
    if (filters.length && record.length !== filters.length) return false;
    return true;
  }

  function matchesConstraints(record, maxPrice, maxTime) {
    if (maxPrice !== null && maxPrice !== undefined && record.priceMin > maxPrice) return false;
    if (maxTime !== null && maxTime !== undefined && record.durMin > maxTime) return false;
    return true;
  }

  function effectiveLimits(queryInfo, filters) {
    var maxPrice = queryInfo.constraints.maxPrice;
    var maxTime = queryInfo.constraints.maxTime;
    if (filters.maxPrice) maxPrice = maxPrice === null ? 2000 : Math.min(maxPrice, 2000);
    if (filters.maxTime) maxTime = maxTime === null ? 60 : Math.min(maxTime, 60);
    return { maxPrice: maxPrice, maxTime: maxTime };
  }

  // ---------- Поиск ----------

  function buildConditions(queryInfo) {
    var conditions = [];
    queryInfo.intents.forEach(function (id) {
      var intent = INTENTS[id];
      if (!intent) return;
      if (intent.constraint) return;
      conditions.push({ type: 'intent', id: id, tokens: (queryInfo.intentTokens && queryInfo.intentTokens[id]) || [] });
    });
    queryInfo.literals.forEach(function (lit) {
      conditions.push({ type: 'literal', raw: lit.raw, stem: lit.stem });
    });
    return conditions;
  }

  function evaluateHard(allRecords, conditions, filters, limits, queryInfo) {
    var out = [];
    allRecords.forEach(function (record) {
      if (!matchesFilters(record, filters, queryInfo)) return;
      if (!matchesConstraints(record, limits.maxPrice, limits.maxTime)) return;
      var ok = true;
      for (var i = 0; i < conditions.length; i++) {
        if (!conditionMatches(record, conditions[i])) { ok = false; break; }
      }
      if (!ok) return;
      var score = 0;
      conditions.forEach(function (c) { score += conditionScore(record, c); });
      if (queryInfo.normalized && record.nameNorm.indexOf(queryInfo.normalized) !== -1) score += 3;
      out.push({ record: record, score: score });
    });
    return out;
  }

  function evaluateRelaxed(allRecords, conditions, filters, limits, queryInfo) {
    var out = [];
    if (!conditions.length) return out;
    allRecords.forEach(function (record) {
      if (!matchesFilters(record, filters, queryInfo)) return;
      if (!matchesConstraints(record, limits.maxPrice, limits.maxTime)) return;
      var matched = 0;
      var score = 0;
      conditions.forEach(function (c) {
        if (conditionMatches(record, c)) {
          matched++;
          score += conditionScore(record, c);
        }
      });
      if (!matched) return;
      // Больше совпавших условий — выше; затем общий вес.
      score += matched * 10;
      if (queryInfo.normalized && record.nameNorm.indexOf(queryInfo.normalized) !== -1) score += 3;
      out.push({ record: record, score: score, matched: matched });
    });
    return out;
  }

  function sortScored(list) {
    list.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.record.index - b.record.index;
    });
    return list;
  }

  function search(query, opts) {
    opts = opts || {};
    var filters = {};
    var src = opts.filters || {};
    Object.keys(src).forEach(function (k) { filters[k] = src[k]; });
    if (opts.direction && !filters.direction) filters.direction = opts.direction;
    if (opts.filters && opts.filters.direction) filters.direction = opts.filters.direction;
    var limit = opts.limit == null ? null : Math.max(0, parseInt(opts.limit, 10) || 0);

    var allRecords = buildRecords();
    var queryInfo = parseQuery(query || '');
    var conditions = buildConditions(queryInfo);
    var limits = effectiveLimits(queryInfo, filters);

    var hard = evaluateHard(allRecords, conditions, filters, limits, queryInfo);
    sortScored(hard);
    var relaxed = false;
    var final = hard;

    if (!hard.length && conditions.length) {
      var soft = evaluateRelaxed(allRecords, conditions, filters, limits, queryInfo);
      if (soft.length) {
        sortScored(soft);
        final = soft;
        relaxed = true;
      } else if (limits.maxPrice !== null || limits.maxTime !== null) {
        // Последняя попытка: ослабить числовые ограничения запроса, но не фильтры каталога.
        var softLimits = {
          maxPrice: filters.maxPrice ? 2000 : null,
          maxTime: filters.maxTime ? 60 : null
        };
        soft = evaluateRelaxed(allRecords, conditions, filters, softLimits, queryInfo);
        if (soft.length) {
          sortScored(soft);
          final = soft;
          relaxed = true;
        }
      }
    }

    var total = final.length;
    var items = final;
    if (limit !== null) items = final.slice(0, limit);

    var intentNames = queryInfo.intents.slice();
    if (limits.maxPrice !== null && intentNames.indexOf('budget') === -1) intentNames.push('budget');
    if (limits.maxTime !== null && limits.maxTime <= 30 && intentNames.indexOf('fast') === -1) intentNames.push('fast');

    return {
      items: items.map(function (entry) {
        return {
          item: entry.record.item,
          score: entry.score,
          intents: Object.keys(entry.record.tags).filter(function (k) { return entry.record.tags[k]; })
        };
      }),
      total: total,
      relaxed: relaxed,
      intents: intentNames
    };
  }

  // ---------- Вспомогательные методы для каталога ----------

  function audienceOf(item) {
    if (!item) return ['all'];
    var list = buildRecords();
    for (var i = 0; i < list.length; i++) {
      if (list[i].item.name === item.name && list[i].item.direction === item.direction) return list[i].audience.slice();
    }
    return computeAudience(normalize(item.name), normalize(item.category));
  }

  function lengthOf(item) {
    return lengthOfItem(item);
  }

  window.SalonSearch = {
    search: search,
    normalize: normalize,
    popularQueries: popularQueries,
    audienceOf: audienceOf,
    lengthOf: lengthOf
  };
})();
