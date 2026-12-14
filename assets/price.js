// Token price page: loads the saved prices and fills in the price, the 3-day range,
// the goblin's verdict, the hour-by-hour grid and the best and lowest payouts.
//
// The Gold Goblin bot publishes the prices to this repo's `data` branch (see the README).
(function () {
  'use strict';

  var DATA_URL = 'https://raw.githubusercontent.com/TainaMalave/gold-goblin-site/data/prices.json';
  // For previewing with a local file: price.html?data=sample.json (a path on this site only).
  var override = new URLSearchParams(location.search).get('data');
  if (override && /^[\w./-]+$/.test(override) && override.indexOf('..') === -1 && override.indexOf('//') === -1) {
    DATA_URL = override;
  }

  var HOUR = 3600;
  var RANGE_HOURS = 72;
  var REFRESH_MS = 5 * 60 * 1000;
  var WINDOW_NAMES = { 24: '24-hour', 72: '3-day', 168: '7-day', 720: '30-day' };
  var HEAT_COLORS = ['#ff74ad', '#8a3a63', '#2a2f45', '#4f7d1f', '#8fd14f'];
  var HOUR_LABELS = ['12 AM', '', '', '3 AM', '', '', '6 AM', '', '', '9 AM', '', '', '12 PM', '', '', '3 PM', '', '', '6 PM', '', '', '9 PM', '', ''];

  var $ = function (id) { return document.getElementById(id); };
  var regionButtons = document.querySelectorAll('[data-region]');
  var windowButtons = document.querySelectorAll('[data-hours]');

  var data = null;
  var region = readSaved('gg-region', 'us');
  var windowHours = 72;

  // ---- Formatting ----

  var dayFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
  var timeFmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
  var hourFmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric' });

  function gold(n) {
    return Math.round(n).toLocaleString('en-US') + 'g';
  }

  function day(t) {
    return dayFmt.format(new Date(t * 1000));
  }

  // "Dec 12, around 9 AM" or "Dec 12, around 9:30 PM", rounded to the nearest half hour.
  function around(t) {
    var d = new Date(Math.round(t / 1800) * 1800 * 1000);
    var time = d.getMinutes() ? timeFmt.format(d) : hourFmt.format(d);
    return dayFmt.format(d) + ', around ' + time;
  }

  // "today at 11:45 AM", "yesterday at 9:10 PM" or "Dec 12 at 3:05 PM".
  function updatedText(t) {
    var d = new Date(t * 1000);
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    var diffDays = Math.round((today - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
    var when = diffDays === 0 ? 'today' : diffDays === 1 ? 'yesterday' : dayFmt.format(d);
    return 'Updated ' + when + ' at ' + timeFmt.format(d);
  }

  function readSaved(key, fallback) {
    try {
      return localStorage.getItem(key) || fallback;
    } catch (e) {
      return fallback;
    }
  }

  function save(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) { /* Private browsing: fine without it. */ }
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  // ---- Data ----

  function pointsFor(r) {
    var raw = (data && data.regions && data.regions[r]) || [];
    return raw.map(function (p) { return { t: p[0], g: p[1] }; }).sort(function (a, b) { return a.t - b.t; });
  }

  function since(points, start) {
    return points.filter(function (p) { return p.t >= start; });
  }

  function lowest(points) {
    return points.reduce(function (a, b) { return b.g < a.g ? b : a; });
  }

  function highest(points) {
    return points.reduce(function (a, b) { return b.g > a.g ? b : a; });
  }

  // The price closest to a time, if one was saved within 90 minutes of it.
  function near(points, t) {
    var best = null;
    points.forEach(function (p) {
      if (Math.abs(p.t - t) <= 90 * 60 && (!best || Math.abs(p.t - t) < Math.abs(best.t - t))) best = p;
    });
    return best;
  }

  // Up to `count` highs (or lows) that are at least `gap` seconds apart, so one long peak
  // doesn't fill the whole list.
  function standouts(points, count, gap, wantHigh) {
    var sorted = points.slice().sort(function (a, b) { return wantHigh ? b.g - a.g : a.g - b.g; });
    var picked = [];
    for (var i = 0; i < sorted.length && picked.length < count; i++) {
      var p = sorted[i];
      if (picked.every(function (q) { return Math.abs(q.t - p.t) >= gap; })) picked.push(p);
    }
    return picked;
  }

  // ---- Rendering ----

  function renderAll() {
    var points = pointsFor(region);
    regionButtons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.region === region)); });
    $('price-label').textContent = '1 WoW Token (' + region.toUpperCase() + ') sells for';

    if (!points.length) {
      $('price-value').textContent = '———';
      $('price-change').hidden = true;
      $('price-updated').textContent = data ? 'No prices saved for this region yet. Check back soon.' : 'Loading prices…';
      renderRange(null, []);
      renderHeat([], null);
      return;
    }

    var now = points[points.length - 1];
    $('price-value').textContent = now.g.toLocaleString('en-US');
    $('price-updated').textContent = updatedText(now.t);
    renderChange(points, now);
    renderRange(now, since(points, now.t - RANGE_HOURS * HOUR));
    renderHeat(points, now);
  }

  function renderChange(points, now) {
    var chip = $('price-change');
    var then = near(points, now.t - 24 * HOUR);
    if (!then) {
      chip.hidden = true;
      return;
    }
    var diff = Math.round((now.g - then.g) / 100) * 100;
    var arrow = diff > 0 ? 'M12 19V5M5 12l7-7 7 7' : 'M12 5v14M5 12l7 7 7-7';
    chip.hidden = false;
    chip.className = 'change-chip ' + (diff > 0 ? 'is-up' : diff < 0 ? 'is-down' : 'is-flat');
    chip.innerHTML = diff === 0 ? '' :
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + arrow + '"/></svg>';
    chip.appendChild(document.createTextNode(diff === 0
      ? 'About the same as 24 hours ago'
      : (diff > 0 ? 'Up' : 'Down') + ' about ' + gold(Math.abs(diff)) + ' from 24 hours ago'));
  }

  function renderRange(now, points) {
    var low = points.length ? lowest(points) : null;
    var high = points.length ? highest(points) : null;
    var hasRange = !!(now && high && high.g > low.g);

    $('range-low').textContent = low ? gold(low.g) : '—';
    $('range-high').textContent = high ? gold(high.g) : '—';
    $('range-low-when').textContent = low ? around(low.t) : '';
    $('range-high-when').textContent = high ? around(high.t) : '';
    $('range-bar').hidden = !hasRange;
    $('range-empty').hidden = hasRange;

    if (!hasRange) {
      renderVerdict(null);
      return;
    }

    var position = (now.g - low.g) / (high.g - low.g);
    var left = (4 + position * 92).toFixed(1) + '%';
    $('range-flag').textContent = 'Now: ' + gold(now.g);
    $('range-flag').style.left = left;
    $('range-coin').style.left = left;
    $('range-bar').setAttribute('role', 'img');
    $('range-bar').setAttribute('aria-label', 'The price is ' + Math.round(position * 100) + '% of the way from the 3-day low to the 3-day high.');
    renderVerdict({ now: now, high: high, position: position });
  }

  function renderVerdict(v) {
    var kind = !v ? 'wait' : v.position >= 0.75 ? 'sell' : v.position < 0.4 ? 'hold' : 'okay';
    var title = { wait: 'Still watching', sell: 'Sell now!', okay: 'Not bad', hold: 'Hold for now' }[kind];
    var line;
    if (kind === 'wait') {
      line = data ? 'Gimme a few hours of prices, then I\'ll tell you if it\'s worth selling.' : 'Gimme a moment, I\'m counting the shinies.';
    } else {
      var more = v.high.g - v.now.g;
      if (kind === 'sell') {
        line = more <= 0
          ? 'Shinies! Highest in 3 days. Sell it before it slips!'
          : 'Shinies! Only ' + gold(more) + ' under the 3-day high. Sell, sell, sell!';
      } else if (kind === 'okay') {
        line = 'Decent shinies. It went for ' + gold(more) + ' more on ' + day(v.high.t) + '.';
      } else {
        line = 'Shinies, but not enough! It went for ' + gold(more) + ' more on ' + day(v.high.t) + '.';
      }
    }

    $('verdict-title').textContent = title;
    $('verdict-bubble').textContent = line;
    $('verdict-brows').setAttribute('href', kind === 'sell' ? '#brows-up' : '#brows-sly');
    $('verdict-eyes').setAttribute('href', kind === 'sell' ? '#eyes-wide' : '#eyes-sly');
    $('verdict-mouth').setAttribute('href', kind === 'sell' ? '#mouth-open' : '#mouth-grin');
    document.querySelectorAll('[data-verdict]').forEach(function (s) {
      s.classList.toggle('is-active', s.dataset.verdict === kind);
    });
  }

  function renderHeat(points, now) {
    var grid = $('heat-grid');
    var name = WINDOW_NAMES[windowHours];
    windowButtons.forEach(function (b) { b.setAttribute('aria-pressed', String(Number(b.dataset.hours) === windowHours)); });
    hideTip();
    grid.textContent = '';

    var start = now ? now.t - windowHours * HOUR : 0;
    var inWindow = now ? since(points, start) : [];
    renderStandouts(inWindow);

    if (!inWindow.length) {
      grid.appendChild(el('p', 'heat-empty', data ? 'No prices saved for this window yet.' : 'Loading prices…'));
      grid.setAttribute('aria-label', 'No hourly prices yet');
      return;
    }

    // Average price for each hour, keyed by the hour's start in local time.
    var sums = {};
    inWindow.forEach(function (p) {
      var d = new Date(p.t * 1000);
      d.setMinutes(0, 0, 0);
      var key = d.getTime();
      sums[key] = sums[key] || { total: 0, count: 0 };
      sums[key].total += p.g;
      sums[key].count++;
    });
    var averages = Object.keys(sums).map(function (k) { return sums[k].total / sums[k].count; });
    var min = Math.min.apply(null, averages);
    var max = Math.max.apply(null, averages);
    var top = highest(inWindow);
    var bottom = lowest(inWindow);

    function hourKey(t) {
      var d = new Date(t * 1000);
      d.setMinutes(0, 0, 0);
      return d.getTime();
    }
    var topKey = hourKey(top.t);
    var nowKey = hourKey(now.t);
    var startKey = hourKey(start);

    var head = el('div', 'heat-row heat-hours');
    head.appendChild(el('span'));
    HOUR_LABELS.forEach(function (label) { head.appendChild(el('span', null, label)); });
    grid.appendChild(head);

    var first = new Date(start * 1000);
    first.setHours(0, 0, 0, 0);
    var last = new Date(now.t * 1000);
    last.setHours(0, 0, 0, 0);

    for (var d = new Date(first); d <= last; d.setDate(d.getDate() + 1)) {
      var row = el('div', 'heat-row');
      row.appendChild(el('span', 'heat-day', dayFmt.format(d)));
      for (var h = 0; h < 24; h++) {
        var key = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h).getTime();
        var cell = el('div', 'heat-cell');
        var when = dayFmt.format(d) + ', ' + hourFmt.format(new Date(key));
        var bucket = sums[key];
        if (key < startKey || key > nowKey) {
          cell.classList.add('is-empty');
          cell.dataset.tip = when + ': outside this ' + name + ' window';
        } else if (!bucket) {
          cell.classList.add('is-empty');
          cell.dataset.tip = when + ': no price saved';
        } else {
          var avg = bucket.total / bucket.count;
          var level = max > min ? Math.min(4, Math.floor(((avg - min) / (max - min)) * 5)) : 2;
          cell.style.background = HEAT_COLORS[level];
          cell.dataset.tip = when + ': ' + gold(avg);
          if (key === topKey) {
            cell.classList.add('is-best');
            cell.dataset.tip = when + ': ' + gold(top.g) + ', the ' + name + ' high';
            cell.innerHTML = '<svg viewBox="-20 -20 40 40" aria-hidden="true"><use href="#coin"/></svg>';
          }
          if (key === nowKey) {
            cell.classList.add('is-now');
            cell.dataset.tip = when + ': ' + gold(now.g) + ', right now';
          }
        }
        row.appendChild(cell);
      }
      grid.appendChild(row);
    }

    var notes = el('div', 'heat-notes');
    notes.innerHTML =
      '<span><svg viewBox="-20 -20 40 40" aria-hidden="true"><use href="#coin"/></svg></span>' +
      '<span><i class="note-now" aria-hidden="true"></i></span>' +
      '<span><i class="note-empty" aria-hidden="true"></i></span>';
    notes.children[0].appendChild(document.createTextNode(cap(name) + ' high: ' + gold(top.g)));
    notes.children[1].appendChild(document.createTextNode('Right now: ' + gold(now.g)));
    notes.children[2].appendChild(document.createTextNode('Outside the ' + name + ' window'));
    grid.appendChild(notes);

    grid.setAttribute('aria-label', 'Hourly WoW Token prices for the last ' + name.replace('-', ' ') + 's. ' +
      'Highest ' + gold(top.g) + ' on ' + around(top.t) + '. Lowest ' + gold(bottom.g) + ' on ' + around(bottom.t) + '.');
  }

  function cap(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function renderStandouts(points) {
    var gap = (windowHours * HOUR) / 12;
    fillList($('best-list'), standouts(points, 4, gap, true), 'Highest');
    fillList($('low-list'), standouts(points, 4, gap, false), 'Lowest');
  }

  function fillList(list, picks, firstTag) {
    list.textContent = '';
    if (!picks.length) {
      list.appendChild(el('li', 'extreme-empty', data ? 'Not enough prices yet.' : 'Loading…'));
      return;
    }
    picks.forEach(function (p, i) {
      var item = el('li', 'extreme-row');
      var when = el('span', 'extreme-when', around(p.t));
      if (i === 0) when.appendChild(el('span', 'extreme-tag', firstTag));
      item.appendChild(when);
      item.appendChild(el('span', 'extreme-price', gold(p.g)));
      list.appendChild(item);
    });
  }

  // ---- Hover and tap readout for the grid ----

  var tip = $('heat-tip');
  var card = tip.parentNode;
  var tipCell = null;

  function showTip(cell) {
    if (!cell || !cell.dataset.tip) return;
    tipCell = cell;
    tip.textContent = cell.dataset.tip;
    tip.hidden = false;
    var c = card.getBoundingClientRect();
    var r = cell.getBoundingClientRect();
    var x = r.left + r.width / 2 - c.left;
    var half = tip.offsetWidth / 2;
    tip.style.left = Math.max(half + 8, Math.min(c.width - half - 8, x)) + 'px';
    tip.style.top = (r.top - c.top) + 'px';
  }

  function hideTip() {
    tipCell = null;
    tip.hidden = true;
  }

  card.addEventListener('pointerover', function (e) {
    if (e.pointerType === 'mouse') showTip(e.target.closest('.heat-cell'));
  });
  card.addEventListener('pointerleave', hideTip);
  card.addEventListener('click', function (e) {
    var cell = e.target.closest('.heat-cell');
    if (cell && cell !== tipCell) showTip(cell);
    else hideTip();
  });
  card.querySelector('.heat-scroll').addEventListener('scroll', hideTip, { passive: true });

  // ---- Controls ----

  regionButtons.forEach(function (b) {
    b.addEventListener('click', function () {
      region = b.dataset.region;
      save('gg-region', region);
      renderAll();
    });
  });

  windowButtons.forEach(function (b) {
    b.addEventListener('click', function () {
      windowHours = Number(b.dataset.hours);
      var points = pointsFor(region);
      renderHeat(points, points.length ? points[points.length - 1] : null);
    });
  });

  // ---- Loading ----

  function load() {
    return fetch(DATA_URL, { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (json) {
        data = json;
        renderAll();
      })
      .catch(function () {
        if (!data) $('price-updated').textContent = 'The goblin couldn\'t fetch the price right now. Try again in a few minutes.';
      });
  }

  if (!(region in { us: 1, eu: 1, kr: 1, tw: 1 })) region = 'us';
  renderAll();
  load();
  setInterval(function () {
    if (!document.hidden) load();
  }, REFRESH_MS);
})();
