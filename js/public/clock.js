/**
 * Calendar App - Clock view
 *
 * Shows the calendar as a round clock. The middle of the clock shows the
 * current server time with hour, minute and second hands. The outer ring
 * shows the events of the focused day, month or year. Between the two,
 * optional rings show the moon phases, the Western zodiac (sun signs) and
 * the Chinese zodiac with its lunar months. Use the mouse wheel to zoom
 * between day, month and year.
 *
 * This library is free software; you can redistribute it and/or
 * modify it under the terms of the GNU AFFERO GENERAL PUBLIC LICENSE
 * License as published by the Free Software Foundation; either
 * version 3 of the License, or any later version.
 */
(function (window, document) {
	'use strict';

	var SVG_NS = 'http://www.w3.org/2000/svg';
	var LEVELS = ['day', 'month', 'year'];
	var FC_VIEW = {day: 'agendaDay', month: 'month', year: 'listYear'};

	// Ring geometry, in viewBox units (the clock is drawn in -500..500)
	var R_FACE = 205;   // centre clock face
	var R_IN = 228;     // inner edge of the event ring
	var R_OUT = 392;    // outer edge of the event ring
	var R_TICK = 404;   // tick marks start here
	var R_LABEL = 452;  // labels around the outside

	function el(name, attrs, parent) {
		var node = document.createElementNS(SVG_NS, name);
		for (var key in attrs) {
			if (attrs.hasOwnProperty(key)) {
				node.setAttribute(key, attrs[key]);
			}
		}
		if (parent) {
			parent.appendChild(node);
		}
		return node;
	}

	function polar(r, frac) {
		var a = frac * 2 * Math.PI - Math.PI / 2;
		return [r * Math.cos(a), r * Math.sin(a)];
	}

	function fmt(n) {
		return Math.round(n * 100) / 100;
	}

	// Annular sector between fractions f0..f1 of the circle
	function sectorPath(r0, r1, f0, f1) {
		if (f1 - f0 >= 0.9999) {
			return 'M' + r1 + ' 0A' + r1 + ' ' + r1 + ' 0 1 1 ' + (-r1) + ' 0A' + r1 + ' ' + r1 + ' 0 1 1 ' + r1 + ' 0Z' +
				'M' + r0 + ' 0A' + r0 + ' ' + r0 + ' 0 1 0 ' + (-r0) + ' 0A' + r0 + ' ' + r0 + ' 0 1 0 ' + r0 + ' 0Z';
		}
		var large = (f1 - f0) > 0.5 ? 1 : 0;
		var a = polar(r1, f0), b = polar(r1, f1), c = polar(r0, f1), d = polar(r0, f0);
		return 'M' + fmt(a[0]) + ' ' + fmt(a[1]) +
			'A' + r1 + ' ' + r1 + ' 0 ' + large + ' 1 ' + fmt(b[0]) + ' ' + fmt(b[1]) +
			'L' + fmt(c[0]) + ' ' + fmt(c[1]) +
			'A' + r0 + ' ' + r0 + ' 0 ' + large + ' 0 ' + fmt(d[0]) + ' ' + fmt(d[1]) + 'Z';
	}

	function pad(n) {
		return (n < 10 ? '0' : '') + n;
	}

	// FullCalendar 3 hands out moments that can be "ambiguously zoned".
	// Read their wall-clock fields so times match the classic views.
	function toLocalMs(m) {
		if (!m) {
			return null;
		}
		if (typeof m.year === 'function' && typeof m.hours === 'function') {
			return new Date(m.year(), m.month(), m.date(), m.hours(), m.minutes(), m.seconds()).getTime();
		}
		return new Date(m).getTime();
	}

	function startOf(level, date) {
		var d = new Date(date);
		if (level === 'day') {
			return new Date(d.getFullYear(), d.getMonth(), d.getDate());
		}
		if (level === 'month') {
			return new Date(d.getFullYear(), d.getMonth(), 1);
		}
		return new Date(d.getFullYear(), 0, 1);
	}

	function shift(level, date, n) {
		var d = new Date(date);
		if (level === 'day') {
			return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
		}
		if (level === 'month') {
			return new Date(d.getFullYear(), d.getMonth() + n, 1);
		}
		return new Date(d.getFullYear() + n, 0, 1);
	}

	function periodOf(level, date) {
		var a = startOf(level, date);
		return {start: a.getTime(), end: shift(level, a, 1).getTime()};
	}

	function isoDate(d) {
		d = new Date(d);
		return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
	}

	function monthName(i, style) {
		return new Date(2000, i, 1).toLocaleString(undefined, {month: style || 'short'});
	}

	function weekdayName(d) {
		return new Date(d).toLocaleString(undefined, {weekday: 'long'});
	}

	function timeString(d, withSeconds) {
		d = new Date(d);
		return pad(d.getHours()) + ':' + pad(d.getMinutes()) + (withSeconds ? ':' + pad(d.getSeconds()) : '');
	}

	function longDate(d) {
		return new Date(d).toLocaleDateString(undefined, {weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'});
	}

	function escapeHtml(s) {
		return String(s).replace(/[&<>"']/g, function (c) {
			return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c];
		});
	}

	// ---------------------------------------------------------------
	// Almanac: moon phases, Western (tropical) zodiac and Chinese zodiac
	// ---------------------------------------------------------------
	var DAY_MS = 86400000;
	var SYN_MONTH = 29.530588853;
	var RAD = Math.PI / 180;

	function dsin(x) {
		return Math.sin(x * RAD);
	}

	function dcos(x) {
		return Math.cos(x * RAD);
	}

	function jdToMs(jd) {
		return (jd - 2440587.5) * DAY_MS;
	}

	function msToJd(ms) {
		return ms / DAY_MS + 2440587.5;
	}

	// Time of a principal moon phase (Meeus / moontool "truephase").
	// k counts lunations from January 1900; phase is 0, 0.25, 0.5 or 0.75.
	function truePhase(k, phase) {
		k += phase;
		var t = k / 1236.85, t2 = t * t, t3 = t2 * t;
		var pt = 2415020.75933 + SYN_MONTH * k + 0.0001178 * t2 - 0.000000155 * t3 +
			0.00033 * dsin(166.56 + 132.87 * t - 0.009173 * t2);
		var m = 359.2242 + 29.10535608 * k - 0.0000333 * t2 - 0.00000347 * t3;
		var mp = 306.0253 + 385.81691806 * k + 0.0107306 * t2 + 0.00001236 * t3;
		var f = 21.2964 + 390.67050646 * k - 0.0016528 * t2 - 0.00000239 * t3;
		if (phase < 0.01 || Math.abs(phase - 0.5) < 0.01) {
			pt += (0.1734 - 0.000393 * t) * dsin(m) + 0.0021 * dsin(2 * m) - 0.4068 * dsin(mp) +
				0.0161 * dsin(2 * mp) - 0.0004 * dsin(3 * mp) + 0.0104 * dsin(2 * f) -
				0.0051 * dsin(m + mp) - 0.0074 * dsin(m - mp) + 0.0004 * dsin(2 * f + m) -
				0.0004 * dsin(2 * f - m) - 0.0006 * dsin(2 * f + mp) + 0.0010 * dsin(2 * f - mp) +
				0.0005 * dsin(m + 2 * mp);
		} else {
			pt += (0.1721 - 0.0004 * t) * dsin(m) + 0.0021 * dsin(2 * m) - 0.6280 * dsin(mp) +
				0.0089 * dsin(2 * mp) - 0.0004 * dsin(3 * mp) + 0.0079 * dsin(2 * f) -
				0.0119 * dsin(m + mp) - 0.0047 * dsin(m - mp) + 0.0003 * dsin(2 * f + m) -
				0.0004 * dsin(2 * f - m) - 0.0006 * dsin(2 * f + mp) + 0.0021 * dsin(2 * f - mp) +
				0.0003 * dsin(m + 2 * mp) + 0.0004 * dsin(m - 2 * mp) - 0.0003 * dsin(2 * m + mp);
			var corr = 0.0028 - 0.0004 * dcos(m) + 0.0003 * dcos(mp);
			pt += phase < 0.5 ? corr : -corr;
		}
		// Dynamical time to UT (Delta T is about 70 s these decades)
		return jdToMs(pt) - 70000;
	}

	var PHASE_NAMES = ['New moon', 'First quarter', 'Full moon', 'Last quarter'];

	// Principal phases (new, first quarter, full, last quarter) between two times
	function moonEvents(fromMs, toMs) {
		var k = Math.floor((msToJd(fromMs) - 2415020.75933) / SYN_MONTH) - 1;
		var list = [];
		for (; ; k++) {
			for (var q = 0; q < 4; q++) {
				var t = truePhase(k, q / 4);
				if (t >= toMs) {
					return list;
				}
				if (t >= fromMs) {
					list.push({t: t, q: q, name: PHASE_NAMES[q]});
				}
			}
		}
	}

	// Moon age as a fraction of the cycle (0 new, 0.5 full) at a time,
	// interpolated between the exact principal phases around it.
	function moonPhase(ms) {
		var ev = moonEvents(ms - 9 * DAY_MS, ms + 9 * DAY_MS);
		var prev = null, next = null;
		for (var i = 0; i < ev.length; i++) {
			if (ev[i].t <= ms) {
				prev = ev[i];
			} else if (!next) {
				next = ev[i];
			}
		}
		var p;
		if (prev && next) {
			p = (prev.q + (ms - prev.t) / (next.t - prev.t)) / 4;
		} else {
			p = (((msToJd(ms) - 2451550.1) / SYN_MONTH) % 1 + 1) % 1;
		}
		p = ((p % 1) + 1) % 1;
		var lit = (1 - Math.cos(2 * Math.PI * p)) / 2;
		var name;
		if (p < 0.0339 || p >= 0.9661) {
			name = 'New moon';
		} else if (p < 0.2161) {
			name = 'Waxing crescent';
		} else if (p < 0.2839) {
			name = 'First quarter';
		} else if (p < 0.4661) {
			name = 'Waxing gibbous';
		} else if (p < 0.5339) {
			name = 'Full moon';
		} else if (p < 0.7161) {
			name = 'Waning gibbous';
		} else if (p < 0.7839) {
			name = 'Last quarter';
		} else {
			name = 'Waning crescent';
		}
		return {phase: p, lit: lit, name: name, age: p * SYN_MONTH};
	}

	// Apparent ecliptic longitude of the Sun in degrees (Meeus ch. 25, ~0.01 deg)
	function sunLongitude(ms) {
		var T = (msToJd(ms) - 2451545) / 36525;
		var L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
		var M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
		var C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * dsin(M) +
			(0.019993 - 0.000101 * T) * dsin(2 * M) + 0.000289 * dsin(3 * M);
		var om = 125.04 - 1934.136 * T;
		var lon = L0 + C - 0.00569 - 0.00478 * dsin(om);
		return ((lon % 360) + 360) % 360;
	}

	// First time after fromMs when the Sun reaches the given longitude
	function sunReaches(target, fromMs) {
		var lon = sunLongitude(fromMs);
		var ahead = ((target - lon) % 360 + 360) % 360;
		var guess = fromMs + ahead / 0.9856 * DAY_MS;
		var lo = guess - 3 * DAY_MS, hi = guess + 3 * DAY_MS;
		function diff(t) {
			return ((sunLongitude(t) - target + 540) % 360) - 180;
		}
		for (var i = 0; i < 40; i++) {
			var mid = (lo + hi) / 2;
			if (diff(mid) < 0) {
				lo = mid;
			} else {
				hi = mid;
			}
		}
		return Math.max(fromMs, (lo + hi) / 2);
	}

	var ZODIAC = [
		{name: 'Aries', glyph: '\u2648', el: 'fire'},
		{name: 'Taurus', glyph: '\u2649', el: 'earth'},
		{name: 'Gemini', glyph: '\u264a', el: 'air'},
		{name: 'Cancer', glyph: '\u264b', el: 'water'},
		{name: 'Leo', glyph: '\u264c', el: 'fire'},
		{name: 'Virgo', glyph: '\u264d', el: 'earth'},
		{name: 'Libra', glyph: '\u264e', el: 'air'},
		{name: 'Scorpio', glyph: '\u264f', el: 'water'},
		{name: 'Sagittarius', glyph: '\u2650', el: 'fire'},
		{name: 'Capricorn', glyph: '\u2651', el: 'earth'},
		{name: 'Aquarius', glyph: '\u2652', el: 'air'},
		{name: 'Pisces', glyph: '\u2653', el: 'water'}
	];

	// Sun signs between two times: [{start, end, sign}]
	function zodiacSegments(fromMs, toMs) {
		var segs = [];
		var t = fromMs;
		var idx = Math.floor(sunLongitude(t) / 30) % 12;
		var realStart = sunReaches(idx * 30, fromMs - 33 * DAY_MS);
		while (t < toMs) {
			var next = sunReaches(((idx + 1) % 12) * 30, t + 1000);
			segs.push({start: t, end: Math.min(next, toMs), sign: ZODIAC[idx], idx: idx, realStart: realStart, ingress: next});
			realStart = next;
			t = next;
			idx = (idx + 1) % 12;
		}
		return segs;
	}

	var ANIMALS = [
		{name: 'Rat', emoji: '\ud83d\udc00'},
		{name: 'Ox', emoji: '\ud83d\udc02'},
		{name: 'Tiger', emoji: '\ud83d\udc05'},
		{name: 'Rabbit', emoji: '\ud83d\udc07'},
		{name: 'Dragon', emoji: '\ud83d\udc09'},
		{name: 'Snake', emoji: '\ud83d\udc0d'},
		{name: 'Horse', emoji: '\ud83d\udc0e'},
		{name: 'Goat', emoji: '\ud83d\udc10'},
		{name: 'Monkey', emoji: '\ud83d\udc12'},
		{name: 'Rooster', emoji: '\ud83d\udc13'},
		{name: 'Dog', emoji: '\ud83d\udc15'},
		{name: 'Pig', emoji: '\ud83d\udc16'}
	];
	var ELEMENTS = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'];
	var STEMS = '\u7532\u4e59\u4e19\u4e01\u620a\u5df1\u5e9a\u8f9b\u58ec\u7678';
	var BRANCHES = '\u5b50\u4e11\u5bc5\u536f\u8fb0\u5df3\u5348\u672a\u7533\u9149\u620c\u4ea5';

	function chineseYearInfo(year) {
		var a = ((year - 4) % 12 + 12) % 12;
		var s = ((year - 4) % 10 + 10) % 10;
		return {
			year: year,
			animal: ANIMALS[a],
			element: ELEMENTS[Math.floor(s / 2)],
			ganzhi: STEMS.charAt(s) + BRANCHES.charAt(a)
		};
	}

	// Local midnight of the calendar day (in China time, UTC+8) that contains ms
	function chinaDay(ms) {
		var d = new Date(ms + 8 * 3600000);
		return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime();
	}

	// Lunar months from the month holding the winter solstice of December
	// (year - 1) up to the one holding the next solstice, numbered by the modern
	// rules: months start on the China-time day of a new moon, the solstice falls
	// in month 11, and in a 13-month span the first month without a principal
	// solar term is the leap month.
	function lunarSpan(year) {
		var sol1 = chinaDay(sunReaches(270, new Date(year - 1, 11, 1).getTime()));
		var sol2 = chinaDay(sunReaches(270, new Date(year, 11, 1).getTime()));
		var moons = moonEvents(sol1 - 35 * DAY_MS, sol2 + 35 * DAY_MS).filter(function (e) {
			return e.q === 0;
		}).map(function (e) {
			return chinaDay(e.t);
		});
		var a = 0, b = 0;
		moons.forEach(function (t, i) {
			if (t <= sol1) {
				a = i;
			}
			if (t <= sol2) {
				b = i;
			}
		});
		var leapYear = b - a === 13;
		var terms = [];
		if (leapYear) {
			for (var t = sunReaches(270, sol1 - DAY_MS); t < moons[b + 1]; t = sunReaches((sunLongitude(t) + 30.5 - (sunLongitude(t) + 30.5) % 30) % 360, t + DAY_MS)) {
				terms.push(chinaDay(t));
			}
		}
		var out = [];
		var num = 11, leapUsed = false;
		for (var i = a; i < b; i++) {
			var s = moons[i], e = moons[i + 1];
			var leap = false;
			if (leapYear && !leapUsed && i > a) {
				leap = !terms.some(function (d) {
					return d >= s && d < e;
				});
			}
			if (leap) {
				leapUsed = true;
				out.push({start: s, month: num, leap: true});
			} else {
				num = i === a ? 11 : num % 12 + 1;
				out.push({start: s, month: num, leap: false});
			}
		}
		// Chinese year number: months 11 and 12 before month 1 belong to year - 1
		var seenOne = false;
		out.forEach(function (m) {
			if (m.month === 1 && !m.leap) {
				seenOne = true;
			}
			m.year = seenOne ? year : year - 1;
		});
		return out;
	}

	// Chinese lunar month starts around a Gregorian year:
	// [{start, year, month, leap}] sorted by start, start = local midnight.
	var lunarCache = {};
	function lunarMonths(gYear) {
		if (!lunarCache[gYear]) {
			lunarCache[gYear] = lunarSpan(gYear).concat(lunarSpan(gYear + 1));
		}
		return lunarCache[gYear];
	}

	// Chinese lunar months overlapping [fromMs, toMs): [{start, end, year, month, leap, info}]
	function chineseSegments(fromMs, toMs) {
		var y0 = new Date(fromMs).getFullYear(), y1 = new Date(toMs - 1).getFullYear();
		var all = [];
		for (var y = y0; y <= y1; y++) {
			lunarMonths(y).forEach(function (m) {
				if (!all.length || m.start > all[all.length - 1].start) {
					all.push(m);
				}
			});
		}
		var segs = [];
		for (var i = 0; i < all.length - 1; i++) {
			var s = all[i].start, e = all[i + 1].start;
			if (e > fromMs && s < toMs) {
				segs.push({start: Math.max(s, fromMs), end: Math.min(e, toMs), monthStart: s, monthEnd: e,
					year: all[i].year, month: all[i].month, leap: all[i].leap, info: chineseYearInfo(all[i].year)});
			}
		}
		return segs;
	}

	// Start of the Chinese year that a lunar month belongs to (Chinese New Year)
	function chineseNewYear(year) {
		var list = lunarMonths(year);
		for (var i = 0; i < list.length; i++) {
			if (list[i].year === year && list[i].month === 1 && !list[i].leap) {
				return list[i].start;
			}
		}
		return null;
	}

	var ALMANAC = {
		moonEvents: moonEvents,
		moonPhase: moonPhase,
		sunLongitude: sunLongitude,
		zodiacSegments: zodiacSegments,
		chineseSegments: chineseSegments,
		chineseNewYear: chineseNewYear,
		chineseYearInfo: chineseYearInfo,
		seasonSegments: seasonSegments,
		lunarMonths: lunarMonths
	};

	// Almanac rings drawn between the centre face and the event ring, inside out
	var LAYERS = [
		{id: 'moon', label: '\u263e Moon', title: 'Moon phase calendar'},
		{id: 'zodiac', label: '\u2648\ufe0e Zodiac', title: 'Western zodiac (sun sign) calendar'},
		{id: 'seasons', label: '\u2600\ufe0e Solstices', title: 'Solstice and equinox (seasons) calendar'},
		{id: 'chinese', label: '\ud83d\udc09 Chinese', title: 'Chinese zodiac calendar'}
	];
	var BAND_W = 28;
	var BAND_GAP = 3;
	var BAND_ROOM = 96;   // most room the rings may take from the event ring
	var textScale = 1;    // labels shrink when the rings get thinner
	var arcSeq = 0;

	// Solstices and equinoxes: the Sun at ecliptic longitude 0, 90, 180, 270
	var SEASONS = [
		{lon: 0, event: 'March equinox', name: 'Spring', icon: '\ud83c\udf31', south: 'Autumn', cls: 'spring'},
		{lon: 90, event: 'June solstice', name: 'Summer', icon: '\u2600\ufe0f', south: 'Winter', cls: 'summer'},
		{lon: 180, event: 'September equinox', name: 'Autumn', icon: '\ud83c\udf42', south: 'Spring', cls: 'autumn'},
		{lon: 270, event: 'December solstice', name: 'Winter', icon: '\u2744\ufe0f', south: 'Summer', cls: 'winter'}
	];

	// Seasons overlapping [fromMs, toMs): [{start, end, realStart, realEnd, season, next}]
	function seasonSegments(fromMs, toMs) {
		var idx = Math.floor(sunLongitude(fromMs) / 90) % 4;
		var realStart = sunReaches(SEASONS[idx].lon, fromMs - 95 * DAY_MS);
		var segs = [];
		var t = fromMs;
		while (t < toMs) {
			var nextIdx = (idx + 1) % 4;
			var end = sunReaches(SEASONS[nextIdx].lon, t + 1000);
			segs.push({start: t, end: Math.min(end, toMs), realStart: realStart, realEnd: end,
				season: SEASONS[idx], next: SEASONS[nextIdx]});
			realStart = end;
			t = end;
			idx = nextIdx;
		}
		return segs;
	}

	function dayMonth(ms) {
		return new Date(ms).toLocaleDateString(undefined, {month: 'short', day: 'numeric'});
	}

	function fullDate(ms) {
		return new Date(ms).toLocaleDateString(undefined, {weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'});
	}

	function dateTime(ms) {
		return fullDate(ms) + ', ' + timeString(ms);
	}

	// Rough width of a label in viewBox units (emoji and CJK are wider)
	function textWidth(text, size) {
		var w = 0;
		for (var i = 0; i < text.length; i++) {
			var c = text.charCodeAt(i);
			if (c >= 0xd800 && c <= 0xdbff) {
				w += 1.25;
				i++;
			} else if (c >= 0x2600) {
				w += c === 0xfe0e || c === 0xfe0f ? 0 : 1.05;
			} else {
				w += 0.58;
			}
		}
		return w * size;
	}

	// Text that follows the ring at radius r, centred on fraction fMid and kept upright
	function arcText(parent, r, fMid, text, cls, size, maxSweep) {
		size = Math.round(size * textScale * 10) / 10;
		if (!text || textWidth(text, size) / (2 * Math.PI * r) > maxSweep) {
			return false;
		}
		var m = ((fMid % 1) + 1) % 1;
		var top = m <= 0.25 || m >= 0.75;
		var a = polar(r, fMid - 0.24), b = polar(r, fMid + 0.24);
		var id = 'calClockArc' + (++arcSeq);
		var d = top ?
			'M' + fmt(a[0]) + ' ' + fmt(a[1]) + 'A' + r + ' ' + r + ' 0 0 1 ' + fmt(b[0]) + ' ' + fmt(b[1]) :
			'M' + fmt(b[0]) + ' ' + fmt(b[1]) + 'A' + r + ' ' + r + ' 0 0 0 ' + fmt(a[0]) + ' ' + fmt(a[1]);
		el('path', {id: id, d: d, fill: 'none', stroke: 'none'}, parent);
		var t = el('text', {'class': cls, dy: '0.36em', 'font-size': size}, parent);
		var tp = el('textPath', {href: '#' + id, startOffset: '50%'}, t);
		tp.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', '#' + id);
		tp.textContent = text;
		return true;
	}

	// A small moon drawn as seen from the northern hemisphere
	function moonIcon(parent, x, y, r, phase, tip) {
		r *= textScale;
		var g = el('g', {'class': 'cal-clock-moon'}, parent);
		if (tip) {
			g.setAttribute('data-tip', tip);
		}
		el('circle', {cx: fmt(x), cy: fmt(y), r: r, 'class': 'cal-clock-moon-dark'}, g);
		var lit = (1 - Math.cos(2 * Math.PI * phase)) / 2;
		if (lit > 0.985) {
			el('circle', {cx: fmt(x), cy: fmt(y), r: r, 'class': 'cal-clock-moon-lit'}, g);
		} else if (lit > 0.015) {
			var waxing = phase < 0.5 ? 1 : 0;
			var rx = Math.abs(Math.cos(2 * Math.PI * phase)) * r;
			var term = lit < 0.5 ? 1 - waxing : waxing;
			el('path', {
				'class': 'cal-clock-moon-lit',
				d: 'M' + fmt(x) + ' ' + fmt(y - r) +
					'A' + r + ' ' + r + ' 0 0 ' + waxing + ' ' + fmt(x) + ' ' + fmt(y + r) +
					'A' + fmt(rx) + ' ' + r + ' 0 0 ' + term + ' ' + fmt(x) + ' ' + fmt(y - r) + 'Z'
			}, g);
		}
		return g;
	}

	function moonTip(ms, head) {
		var m = moonPhase(ms);
		return (head ? head + '\n' : '') + m.name + ', ' + Math.round(m.lit * 100) + '% lit\nMoon age ' +
			m.age.toFixed(1) + ' days';
	}

	function signDegree(ms) {
		var lon = sunLongitude(ms);
		return Math.floor(lon % 30) + '\u00b0 ' + ZODIAC[Math.floor(lon / 30) % 12].name;
	}

	function chineseTitle(info) {
		return info.animal.emoji + ' ' + info.element + ' ' + info.animal.name;
	}

	function lunarMonthName(s) {
		return (s.leap ? 'Leap month ' : 'Month ') + s.month;
	}

	/**
	 * @param {object} options
	 *   container  element the clock is drawn into
	 *   calendar   adapter with getEvents(), show(level, date), getDate(), getViewName()
	 *   serverTime server time in ms when the page was rendered
	 *   onClassic  called with (date) when the person asks for the classic view
	 */
	function CalendarClock(options) {
		this.container = options.container;
		this.calendar = options.calendar;
		this.onClassic = options.onClassic || function () {};
		this.offset = (options.serverTime || Date.now()) - Date.now();
		this.level = 'day';
		this.focus = new Date(this.now());
		this.signature = '';
		this.lastWheel = 0;
		this.wheelAcc = 0;
		this.lastViewName = null;
		this.layers = {moon: true, zodiac: true, seasons: true, chinese: true};
		try {
			var saved = JSON.parse(window.localStorage.getItem('calendar.clockLayers') || 'null');
			if (saved) {
				for (var k in this.layers) {
					if (this.layers.hasOwnProperty(k) && typeof saved[k] === 'boolean') {
						this.layers[k] = saved[k];
					}
				}
			}
		} catch (e) {
			// storage may be blocked
		}
		this.build();
		this.layout();
		this.setFocus('day', this.focus, null);
		var self = this;
		this.timer = window.setInterval(function () {
			self.tick();
		}, 100);
		this.tick();
	}

	CalendarClock.prototype.now = function () {
		return Date.now() + this.offset;
	};

	CalendarClock.prototype.build = function () {
		var self = this;
		var root = this.container;
		root.innerHTML = '';
		root.classList.add('cal-clock');

		var bar = document.createElement('div');
		bar.className = 'cal-clock-toolbar';
		bar.innerHTML =
			'<div class="cal-clock-nav">' +
			'<button type="button" class="cal-clock-btn" data-act="prev" title="Previous">&#8249;</button>' +
			'<button type="button" class="cal-clock-btn" data-act="now">Now</button>' +
			'<button type="button" class="cal-clock-btn" data-act="next" title="Next">&#8250;</button>' +
			'</div>' +
			'<div class="cal-clock-crumbs"></div>' +
			'<div class="cal-clock-levels">' +
			'<button type="button" class="cal-clock-btn" data-level="day">Day</button>' +
			'<button type="button" class="cal-clock-btn" data-level="month">Month</button>' +
			'<button type="button" class="cal-clock-btn" data-level="year">Year</button>' +
			'</div>' +
			'<div class="cal-clock-layers">' + LAYERS.map(function (l) {
				return '<button type="button" class="cal-clock-btn" data-layer="' + l.id + '" title="' + l.title + '">' + l.label + '</button>';
			}).join('') + '</div>';
		root.appendChild(bar);
		this.crumbs = bar.querySelector('.cal-clock-crumbs');

		bar.addEventListener('click', function (e) {
			var t = e.target.closest('button, a');
			if (!t) {
				return;
			}
			var act = t.getAttribute('data-act');
			var lvl = t.getAttribute('data-level');
			var layer = t.getAttribute('data-layer');
			if (layer) {
				self.toggleLayer(layer);
			} else if (act === 'prev') {
				self.move(-1);
			} else if (act === 'next') {
				self.move(1);
			} else if (act === 'now') {
				self.setFocus(self.level, new Date(self.now()), null);
			} else if (lvl) {
				var dir = LEVELS.indexOf(lvl) < LEVELS.indexOf(self.level) ? 'in' : 'out';
				self.setFocus(lvl, self.focus, dir);
			}
		});

		var stage = document.createElement('div');
		stage.className = 'cal-clock-stage';
		root.appendChild(stage);
		this.stage = stage;

		var svg = el('svg', {viewBox: '-500 -500 1000 1000', 'class': 'cal-clock-svg', role: 'img'});
		stage.appendChild(svg);
		this.svg = svg;

		var defs = el('defs', {}, svg);
		var grad = el('radialGradient', {id: 'calClockFace', cx: '50%', cy: '40%', r: '65%'}, defs);
		el('stop', {offset: '0%', 'stop-color': '#ffffff'}, grad);
		el('stop', {offset: '100%', 'stop-color': '#eef2f7'}, grad);
		var shadow = el('filter', {id: 'calClockShadow', x: '-20%', y: '-20%', width: '140%', height: '140%'}, defs);
		el('feDropShadow', {dx: 0, dy: 6, stdDeviation: 10, 'flood-color': '#1d2d44', 'flood-opacity': 0.18}, shadow);

		el('circle', {r: 488, 'class': 'cal-clock-bezel', filter: 'url(#calClockShadow)'}, svg);

		this.ringGroup = el('g', {'class': 'cal-clock-ring'}, svg);
		this.hoverPath = el('path', {'class': 'cal-clock-hover', d: ''}, svg);
		this.nowGroup = el('g', {'class': 'cal-clock-now'}, svg);
		this.nowLine = el('line', {x1: 0, y1: -R_FACE, x2: 0, y2: -R_TICK - 6}, this.nowGroup);
		this.nowDot = el('circle', {r: 9, cx: 0, cy: -R_TICK - 6}, this.nowGroup);

		// Centre clock face with the server time
		var face = el('g', {'class': 'cal-clock-face'}, svg);
		el('circle', {r: R_FACE, fill: 'url(#calClockFace)', 'class': 'cal-clock-face-bg'}, face);
		for (var i = 0; i < 60; i++) {
			var major = i % 5 === 0;
			var p0 = polar(R_FACE - (major ? 22 : 10), i / 60);
			var p1 = polar(R_FACE - 4, i / 60);
			el('line', {x1: fmt(p0[0]), y1: fmt(p0[1]), x2: fmt(p1[0]), y2: fmt(p1[1]),
				'class': major ? 'cal-clock-face-major' : 'cal-clock-face-minor'}, face);
		}
		for (var h = 1; h <= 12; h++) {
			var p = polar(R_FACE - 46, h / 12);
			var num = el('text', {x: fmt(p[0]), y: fmt(p[1]), 'class': 'cal-clock-face-num'}, face);
			num.textContent = h;
		}
		this.faceLabel = el('text', {x: 0, y: 132, 'class': 'cal-clock-face-label'}, face);
		this.faceLabel.textContent = 'SERVER TIME';
		this.digital = el('text', {x: 0, y: 66, 'class': 'cal-clock-digital'}, face);
		this.digitalDate = el('text', {x: 0, y: 100, 'class': 'cal-clock-digital-date'}, face);

		this.hourHand = el('line', {x1: 0, y1: 18, x2: 0, y2: -112, 'class': 'cal-clock-hand cal-clock-hand-hour'}, face);
		this.minuteHand = el('line', {x1: 0, y1: 24, x2: 0, y2: -165, 'class': 'cal-clock-hand cal-clock-hand-minute'}, face);
		this.secondHand = el('g', {'class': 'cal-clock-hand-second'}, face);
		el('line', {x1: 0, y1: 36, x2: 0, y2: -182}, this.secondHand);
		el('circle', {r: 10, cx: 0, cy: 0}, this.secondHand);
		el('circle', {r: 4, cx: 0, cy: 0, 'class': 'cal-clock-pin'}, face);

		var tip = document.createElement('div');
		tip.className = 'cal-clock-tip';
		stage.appendChild(tip);
		this.tip = tip;

		var hint = document.createElement('div');
		hint.className = 'cal-clock-hint';
		hint.textContent = 'Scroll to zoom between day, month and year \u00b7 Shift + scroll or \u2190 \u2192 to move \u00b7 Click an event to open it \u00b7 Hover the moon, zodiac and solstice rings for details';
		root.appendChild(hint);

		svg.addEventListener('wheel', function (e) {
			self.onWheel(e);
		}, {passive: false});
		svg.addEventListener('mousemove', function (e) {
			self.onMove(e);
		});
		svg.addEventListener('mouseleave', function () {
			self.hoverPath.setAttribute('d', '');
			self.tip.style.display = 'none';
		});
		svg.addEventListener('click', function (e) {
			self.onClick(e);
		});
		root.setAttribute('tabindex', '0');
		root.addEventListener('keydown', function (e) {
			if (e.key === 'ArrowLeft') {
				self.move(-1);
			} else if (e.key === 'ArrowRight') {
				self.move(1);
			} else if (e.key === '+' || e.key === '=') {
				self.zoom(-1, null);
			} else if (e.key === '-') {
				self.zoom(1, null);
			} else {
				return;
			}
			e.preventDefault();
		});
	};

	// Fraction of the focused period at a mouse position, or null in the centre
	CalendarClock.prototype.pointer = function (e) {
		var pt = this.svg.createSVGPoint();
		pt.x = e.clientX;
		pt.y = e.clientY;
		var ctm = this.svg.getScreenCTM();
		if (!ctm) {
			return null;
		}
		var p = pt.matrixTransform(ctm.inverse());
		var r = Math.sqrt(p.x * p.x + p.y * p.y);
		var frac = (Math.atan2(p.y, p.x) + Math.PI / 2) / (2 * Math.PI);
		if (frac < 0) {
			frac += 1;
		}
		return {r: r, frac: frac};
	};

	CalendarClock.prototype.dateAt = function (frac) {
		var per = periodOf(this.level, this.focus);
		return new Date(per.start + frac * (per.end - per.start));
	};

	// The child period (month of a year, day of a month) under a fraction
	CalendarClock.prototype.childAt = function (frac) {
		if (this.level === 'day') {
			return null;
		}
		var child = LEVELS[LEVELS.indexOf(this.level) - 1];
		var per = periodOf(this.level, this.focus);
		var date = this.dateAt(frac);
		var c = periodOf(child, date);
		return {
			level: child,
			date: date,
			f0: (c.start - per.start) / (per.end - per.start),
			f1: (c.end - per.start) / (per.end - per.start)
		};
	};

	CalendarClock.prototype.onWheel = function (e) {
		e.preventDefault();
		var delta = e.deltaY || e.deltaX;
		if (e.deltaMode === 1) {
			delta *= 33;
		}
		var t = Date.now();
		if (t - this.lastWheel > 400) {
			this.wheelAcc = 0;
		}
		this.wheelAcc += delta;
		if (Math.abs(this.wheelAcc) < 60 || t - this.lastWheel < 350) {
			return;
		}
		var dir = this.wheelAcc > 0 ? 1 : -1;
		this.wheelAcc = 0;
		this.lastWheel = t;
		if (e.shiftKey) {
			this.move(dir);
		} else {
			this.zoom(dir, this.pointer(e));
		}
	};

	// dir > 0 zooms out (day -> month -> year), dir < 0 zooms in
	CalendarClock.prototype.zoom = function (dir, ptr) {
		var idx = LEVELS.indexOf(this.level) + (dir > 0 ? 1 : -1);
		if (idx < 0 || idx >= LEVELS.length) {
			this.bump();
			return;
		}
		var target = this.focus;
		if (dir < 0) {
			var per = periodOf(this.level, this.focus);
			var now = this.now();
			if (ptr && ptr.r > R_FACE) {
				target = this.childAt(ptr.frac).date;
			} else if (now >= per.start && now < per.end) {
				target = new Date(now);
			}
		}
		this.setFocus(LEVELS[idx], target, dir < 0 ? 'in' : 'out');
	};

	CalendarClock.prototype.move = function (n) {
		this.setFocus(this.level, shift(this.level, startOf(this.level, this.focus), n), n > 0 ? 'next' : 'prev');
	};

	CalendarClock.prototype.bump = function () {
		var g = this.ringGroup;
		g.classList.remove('cal-clock-bump');
		void g.getBoundingClientRect();
		g.classList.add('cal-clock-bump');
	};

	CalendarClock.prototype.setFocus = function (level, date, anim) {
		this.level = level;
		this.focus = new Date(date);
		this.signature = '';
		this.lastViewName = FC_VIEW[level];
		this.calendar.show(level, this.focus);
		this.render();
		if (anim) {
			var g = this.ringGroup;
			g.classList.remove('cal-clock-anim-in', 'cal-clock-anim-out', 'cal-clock-anim-next', 'cal-clock-anim-prev');
			void g.getBoundingClientRect();
			g.classList.add('cal-clock-anim-' + anim);
		}
	};

	CalendarClock.prototype.updateCrumbs = function () {
		var self = this;
		var f = this.focus;
		var parts = [{level: 'year', text: String(f.getFullYear())}];
		if (this.level !== 'year') {
			parts.push({level: 'month', text: monthName(f.getMonth(), 'long')});
		}
		if (this.level === 'day') {
			parts.push({level: 'day', text: weekdayName(f) + ' ' + f.getDate()});
		}
		this.crumbs.innerHTML = parts.map(function (p, i) {
			var last = i === parts.length - 1;
			return last ? '<strong>' + escapeHtml(p.text) + '</strong>' :
				'<a href="#" data-crumb="' + p.level + '">' + escapeHtml(p.text) + '</a>';
		}).join('<span class="cal-clock-sep">\u203a</span>');
		Array.prototype.forEach.call(this.crumbs.querySelectorAll('a'), function (a) {
			a.addEventListener('click', function (e) {
				e.preventDefault();
				self.setFocus(a.getAttribute('data-crumb'), self.focus, 'out');
			});
		});
		Array.prototype.forEach.call(this.container.querySelectorAll('[data-level]'), function (b) {
			b.classList.toggle('active', b.getAttribute('data-level') === self.level);
		});
	};

	CalendarClock.prototype.collectEvents = function () {
		var raw = [];
		try {
			raw = this.calendar.getEvents() || [];
		} catch (e) {
			raw = [];
		}
		var per = periodOf(this.level, this.focus);
		var span = per.end - per.start;
		var list = [];
		raw.forEach(function (ev) {
			var s = toLocalMs(ev.start);
			var e = toLocalMs(ev.end);
			if (s === null) {
				return;
			}
			if (e === null || e <= s) {
				e = s + (ev.allDay ? 86400000 : 3600000);
			}
			if (e <= per.start || s >= per.end) {
				return;
			}
			var color = ev.backgroundColor || ev.color || (ev.source && (ev.source.backgroundColor || ev.source.color)) || '#0082c9';
			list.push({
				ev: ev,
				title: ev.title || '(untitled)',
				start: s,
				end: e,
				allDay: !!ev.allDay,
				color: color,
				f0: Math.max(0, (s - per.start) / span),
				f1: Math.min(1, (e - per.start) / span)
			});
		});
		list.sort(function (a, b) {
			return a.start - b.start || b.end - a.end;
		});
		return list;
	};

	CalendarClock.prototype.render = function () {
		this.updateCrumbs();
		var g = this.ringGroup;
		while (g.firstChild) {
			g.removeChild(g.firstChild);
		}
		var level = this.level;
		var per = periodOf(level, this.focus);
		var span = per.end - per.start;
		var nowMs = this.now();
		var R_IN = this.rIn;
		var i, f, p0, p1, t, lbl;

		// Base ring
		el('path', {d: sectorPath(R_IN, R_OUT, 0, 1), 'class': 'cal-clock-ring-bg'}, g);

		// Background sectors: night hours, weekends, alternating months
		if (level === 'day') {
			el('path', {d: sectorPath(R_IN, R_OUT, 0, 6 / 24), 'class': 'cal-clock-shade'}, g);
			el('path', {d: sectorPath(R_IN, R_OUT, 20 / 24, 1), 'class': 'cal-clock-shade'}, g);
		} else if (level === 'month') {
			var days = Math.round(span / 86400000);
			for (i = 0; i < days; i++) {
				var dd = new Date(per.start);
				dd.setDate(dd.getDate() + i);
				var dp = periodOf('day', dd);
				var df0 = (dp.start - per.start) / span, df1 = (dp.end - per.start) / span;
				var wd = dd.getDay();
				if (wd === 0 || wd === 6) {
					el('path', {d: sectorPath(R_IN, R_OUT, df0, df1), 'class': 'cal-clock-shade'}, g);
				}
				if (nowMs >= dp.start && nowMs < dp.end) {
					el('path', {d: sectorPath(R_IN, R_OUT, df0, df1), 'class': 'cal-clock-today'}, g);
				}
			}
		} else {
			for (i = 0; i < 12; i++) {
				var mp = periodOf('month', new Date(this.focus.getFullYear(), i, 1));
				if (i % 2 === 1) {
					el('path', {d: sectorPath(R_IN, R_OUT, (mp.start - per.start) / span, (mp.end - per.start) / span), 'class': 'cal-clock-shade'}, g);
				}
			}
			var tp = periodOf('day', nowMs);
			if (tp.start >= per.start && tp.start < per.end) {
				el('path', {d: sectorPath(R_IN, R_OUT, (tp.start - per.start) / span, (tp.end - per.start) / span), 'class': 'cal-clock-today'}, g);
			}
		}

		// Tick marks and labels
		var ticks = [];
		if (level === 'day') {
			for (i = 0; i < 96; i++) {
				ticks.push({f: i / 96, major: i % 4 === 0, label: i % 4 === 0 ? pad(i / 4) : null, big: i % 12 === 0});
			}
		} else if (level === 'month') {
			var n = Math.round(span / 86400000);
			for (i = 0; i < n; i++) {
				var d0 = new Date(per.start);
				d0.setDate(d0.getDate() + i);
				var dstart = periodOf('day', d0).start;
				ticks.push({f: (dstart - per.start) / span, major: true, label: null, big: d0.getDay() === 1});
				var dmid = (dstart + 43200000 - per.start) / span;
				ticks.push({f: dmid, major: false, label: String(i + 1), labelOnly: true, today: nowMs >= dstart && nowMs < dstart + 86400000});
			}
		} else {
			for (i = 0; i < 12; i++) {
				var ms = new Date(this.focus.getFullYear(), i, 1).getTime();
				var me = new Date(this.focus.getFullYear(), i + 1, 1).getTime();
				ticks.push({f: (ms - per.start) / span, major: true, big: true});
				ticks.push({f: ((ms + me) / 2 - per.start) / span, label: monthName(i), labelOnly: true,
					today: nowMs >= ms && nowMs < me});
			}
			for (t = per.start; t < per.end; t += 86400000 * 7) {
				ticks.push({f: (t - per.start) / span, major: false});
			}
		}
		ticks.forEach(function (tk) {
			if (!tk.labelOnly) {
				p0 = polar(R_TICK, tk.f);
				p1 = polar(R_TICK + (tk.big ? 26 : tk.major ? 18 : 8), tk.f);
				el('line', {x1: fmt(p0[0]), y1: fmt(p0[1]), x2: fmt(p1[0]), y2: fmt(p1[1]),
					'class': tk.big ? 'cal-clock-tick-big' : tk.major ? 'cal-clock-tick-major' : 'cal-clock-tick-minor'}, g);
				// faint radial guide through the ring
				if (tk.major) {
					var q0 = polar(R_IN, tk.f), q1 = polar(R_OUT, tk.f);
					el('line', {x1: fmt(q0[0]), y1: fmt(q0[1]), x2: fmt(q1[0]), y2: fmt(q1[1]), 'class': 'cal-clock-guide'}, g);
				}
			}
			if (tk.label) {
				var lp = polar(R_LABEL + (level === 'day' ? 4 : 0), tk.f);
				lbl = el('text', {x: fmt(lp[0]), y: fmt(lp[1]),
					'class': 'cal-clock-label' + (tk.big ? ' cal-clock-label-big' : '') + (tk.today ? ' cal-clock-label-today' : '') +
						(level === 'month' ? ' cal-clock-label-small' : '')}, g);
				lbl.textContent = tk.label;
			}
		});

		this.renderAlmanac();
		this.renderEvents();
		this.positionNow();
	};

	CalendarClock.prototype.renderEvents = function () {
		var g = this.ringGroup;
		var old = g.querySelector('.cal-clock-events');
		if (old) {
			g.removeChild(old);
		}
		var eg = el('g', {'class': 'cal-clock-events'}, g);
		var list = this.collectEvents();
		this.events = list;
		this.signature = list.map(function (x) {
			return x.title + x.start + '-' + x.end + x.color;
		}).join('|');

		// Put overlapping events in separate lanes, outermost first
		var laneEnds = [];
		var minSweep = 0.004;
		list.forEach(function (x) {
			var f1 = Math.max(x.f1, x.f0 + minSweep);
			var lane = -1;
			for (var i = 0; i < laneEnds.length; i++) {
				if (laneEnds[i] <= x.f0 + 1e-9) {
					lane = i;
					break;
				}
			}
			if (lane === -1) {
				lane = laneEnds.length;
				laneEnds.push(0);
			}
			laneEnds[lane] = f1;
			x.lane = lane;
			x.vf1 = f1;
		});
		var lanes = Math.max(1, laneEnds.length);
		var R_IN = this.rIn;
		var band = R_OUT - R_IN - 8;
		var laneW = Math.min(34, band / lanes);
		var gap = laneW > 10 ? 3 : 1;
		list.forEach(function (x, idx) {
			var r1 = R_OUT - 4 - x.lane * laneW;
			var r0 = r1 - laneW + gap;
			var path = el('path', {
				d: sectorPath(r0, r1, x.f0, Math.min(1, x.vf1)),
				'class': 'cal-clock-event',
				fill: x.color,
				'data-idx': idx
			}, eg);
			var title = el('title', {}, path);
			title.textContent = x.title;
		});

		if (!list.length) {
			var empty = el('text', {x: 0, y: -(this.rIn + R_OUT) / 2, 'class': 'cal-clock-empty'}, eg);
			empty.textContent = 'No events';
		}
	};

	CalendarClock.prototype.positionNow = function () {
		var per = periodOf(this.level, this.focus);
		var nowMs = this.now();
		if (nowMs < per.start || nowMs >= per.end) {
			this.nowGroup.style.display = 'none';
			return;
		}
		this.nowGroup.style.display = '';
		var deg = (nowMs - per.start) / (per.end - per.start) * 360;
		this.nowGroup.setAttribute('transform', 'rotate(' + fmt(deg) + ')');
	};

	CalendarClock.prototype.tick = function () {
		var nowMs = this.now();
		var d = new Date(nowMs);
		var sec = d.getSeconds() + d.getMilliseconds() / 1000;
		var min = d.getMinutes() + sec / 60;
		var hr = (d.getHours() % 12) + min / 60;
		this.hourHand.setAttribute('transform', 'rotate(' + fmt(hr * 30) + ')');
		this.minuteHand.setAttribute('transform', 'rotate(' + fmt(min * 6) + ')');
		this.secondHand.setAttribute('transform', 'rotate(' + fmt(sec * 6) + ')');
		var txt = timeString(d, true);
		if (this.digital.textContent !== txt) {
			this.digital.textContent = txt;
			this.digitalDate.textContent = d.toLocaleDateString(undefined, {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'});
			this.positionNow();
			this.sync();
		}
	};

	// Once a second: follow date changes made in the sidebar, and redraw if events changed
	CalendarClock.prototype.sync = function () {
		var cal = this.calendar;
		try {
			var viewName = cal.getViewName && cal.getViewName();
			if (viewName && viewName !== this.lastViewName) {
				this.lastViewName = viewName;
				var lvl = viewName === 'agendaDay' ? 'day' : (viewName === 'listYear' ? 'year' : 'month');
				var fcDate = cal.getDate && cal.getDate();
				this.setFocus(lvl, fcDate || this.focus, null);
				return;
			}
			var cd = cal.getDate && cal.getDate();
			if (cd) {
				var per = periodOf(this.level, this.focus);
				if (cd.getTime() < per.start || cd.getTime() >= per.end) {
					this.focus = cd;
					this.render();
					return;
				}
			}
		} catch (e) {
			// the classic calendar is not ready yet
		}
		var list = this.collectEvents();
		var sig = list.map(function (x) {
			return x.title + x.start + '-' + x.end + x.color;
		}).join('|');
		if (sig !== this.signature) {
			this.renderEvents();
		}
	};

	CalendarClock.prototype.onMove = function (e) {
		var target = e.target;
		var idx = target.getAttribute && target.getAttribute('data-idx');
		var stageRect = this.stage.getBoundingClientRect();
		if (idx !== null && idx !== undefined && this.events && this.events[idx]) {
			var x = this.events[idx];
			var when;
			if (x.allDay) {
				var lastDay = new Date(x.end - 1);
				when = isoDate(x.start) === isoDate(lastDay) ? longDate(x.start) + ', all day' :
					longDate(x.start) + ' \u2013 ' + longDate(lastDay);
			} else if (isoDate(x.start) === isoDate(x.end - 1)) {
				when = longDate(x.start) + ', ' + timeString(x.start) + ' \u2013 ' + timeString(x.end);
			} else {
				when = longDate(x.start) + ' ' + timeString(x.start) + ' \u2013 ' + longDate(x.end) + ' ' + timeString(x.end);
			}
			this.tip.innerHTML = '<span class="cal-clock-tip-dot" style="background:' + escapeHtml(x.color) + '"></span>' +
				'<strong>' + escapeHtml(x.title) + '</strong><br><span>' + escapeHtml(when) + '</span>';
			this.showTip(e, stageRect);
		} else if (target.closest && target.closest('[data-tip]') && target.closest('[data-tip]').getAttribute('data-tip')) {
			var lines = target.closest('[data-tip]').getAttribute('data-tip').split('\n');
			this.tip.innerHTML = '<strong>' + escapeHtml(lines[0]) + '</strong>' + lines.slice(1).map(function (l) {
				return '<br><span>' + escapeHtml(l) + '</span>';
			}).join('');
			this.showTip(e, stageRect);
		} else {
			this.tip.style.display = 'none';
		}

		var ptr = this.pointer(e);
		if (ptr && ptr.r > R_FACE && ptr.r < 490 && this.level !== 'day') {
			var c = this.childAt(ptr.frac);
			this.hoverPath.setAttribute('d', sectorPath(R_FACE + 6, R_TICK + 30, c.f0, c.f1));
			this.svg.style.cursor = 'zoom-in';
		} else {
			this.hoverPath.setAttribute('d', '');
			this.svg.style.cursor = '';
		}
	};

	CalendarClock.prototype.showTip = function (e, stageRect) {
		var tip = this.tip;
		tip.style.display = 'block';
		var x = e.clientX - stageRect.left + 14, y = e.clientY - stageRect.top + 14;
		if (x + tip.offsetWidth > stageRect.width - 4) {
			x = Math.max(4, e.clientX - stageRect.left - 14 - tip.offsetWidth);
		}
		if (y + tip.offsetHeight > stageRect.height - 4) {
			y = Math.max(4, e.clientY - stageRect.top - 14 - tip.offsetHeight);
		}
		tip.style.left = x + 'px';
		tip.style.top = y + 'px';
	};

	CalendarClock.prototype.onClick = function (e) {
		var idx = e.target.getAttribute && e.target.getAttribute('data-idx');
		if (idx !== null && idx !== undefined && this.events && this.events[idx]) {
			var x = this.events[idx];
			if (this.calendar.openEvent) {
				this.calendar.openEvent(x.ev, new Date(x.start));
			} else {
				this.onClassic(new Date(x.start));
			}
			return;
		}
		var ptr = this.pointer(e);
		if (ptr && ptr.r > R_FACE && this.level !== 'day') {
			this.zoom(-1, ptr);
		}
	};

	// Radii of the enabled almanac rings, and where the event ring begins
	CalendarClock.prototype.layout = function () {
		var r = R_FACE + 8;
		var bands = {};
		var self = this;
		var n = LAYERS.filter(function (l) {
			return self.layers[l.id];
		}).length;
		var w = n ? Math.min(BAND_W, (BAND_ROOM + BAND_GAP) / n - BAND_GAP) : BAND_W;
		textScale = Math.max(0.75, w / BAND_W);
		LAYERS.forEach(function (l) {
			if (self.layers[l.id]) {
				bands[l.id] = {r0: r, r1: r + w};
				r += w + BAND_GAP;
			}
		});
		this.bands = bands;
		this.rIn = r === R_FACE + 8 ? R_IN : r + 4;
		Array.prototype.forEach.call(this.container.querySelectorAll('[data-layer]'), function (b) {
			b.classList.toggle('active', !!self.layers[b.getAttribute('data-layer')]);
		});
	};

	CalendarClock.prototype.toggleLayer = function (id) {
		this.layers[id] = !this.layers[id];
		this.layout();
		try {
			window.localStorage.setItem('calendar.clockLayers', JSON.stringify(this.layers));
		} catch (e) {
			// storage may be blocked
		}
		this.layout();
		this.render();
	};

	CalendarClock.prototype.renderAlmanac = function () {
		var g = el('g', {'class': 'cal-clock-almanac'}, this.ringGroup);
		var per = periodOf(this.level, this.focus);
		if (this.bands.moon) {
			this.renderMoon(el('g', {'class': 'cal-clock-band-moon'}, g), this.bands.moon, per);
		}
		if (this.bands.zodiac) {
			this.renderZodiac(el('g', {'class': 'cal-clock-band-zodiac'}, g), this.bands.zodiac, per);
		}
		if (this.bands.seasons) {
			this.renderSeasons(el('g', {'class': 'cal-clock-band-seasons'}, g), this.bands.seasons, per);
		}
		if (this.bands.chinese) {
			this.renderChinese(el('g', {'class': 'cal-clock-band-chinese'}, g), this.bands.chinese, per);
		}
	};

	CalendarClock.prototype.renderMoon = function (g, band, per) {
		var span = per.end - per.start;
		var rm = (band.r0 + band.r1) / 2;
		var level = this.level;
		var labels = el('g', {'class': 'cal-clock-band-labels'});
		var i, p;
		el('path', {d: sectorPath(band.r0, band.r1, 0, 1), 'class': 'cal-clock-band-bg',
			'data-tip': level === 'day' ? moonTip(per.start + span / 2, 'Moon \u00b7 ' + fullDate(per.start)) : ''}, g);
		var events = moonEvents(per.start, per.end);

		if (level === 'day') {
			var mid = moonPhase(per.start + span / 2);
			arcText(labels, rm, 0, mid.name + ' \u00b7 ' + Math.round(mid.lit * 100) + '% lit', 'cal-clock-band-text', 15, 0.4);
			var next = moonEvents(per.end, per.end + 9 * DAY_MS)[0];
			if (next) {
				arcText(labels, rm, 0.5, 'Next: ' + next.name.toLowerCase() + ' ' + dayMonth(next.t), 'cal-clock-band-text cal-clock-band-text-dim', 14, 0.4);
			}
			[0.25, 0.75].forEach(function (f) {
				p = polar(rm, f);
				moonIcon(g, p[0], p[1], 11, moonPhase(per.start + f * span).phase,
					moonTip(per.start + f * span, timeString(per.start + f * span)));
			});
		} else if (level === 'month') {
			var days = Math.round(span / DAY_MS);
			for (i = 0; i < days; i++) {
				var dd = new Date(per.start);
				dd.setDate(dd.getDate() + i);
				var dp = periodOf('day', dd);
				var f0 = (dp.start - per.start) / span, f1 = (dp.end - per.start) / span;
				var key = events.filter(function (e) {
					return e.t >= dp.start && e.t < dp.end;
				})[0];
				var noon = dp.start + DAY_MS / 2;
				var head = fullDate(dp.start) + (key ? '\n' + key.name + ' at ' + timeString(key.t) : '');
				el('path', {d: sectorPath(band.r0, band.r1, f0, f1),
					'class': 'cal-clock-band-cell' + (key ? ' cal-clock-moon-key' : ''),
					'data-tip': moonTip(noon, head)}, g);
				p = polar(rm, (f0 + f1) / 2);
				moonIcon(g, p[0], p[1], 9.5, key ? key.q / 4 : moonPhase(noon).phase, moonTip(noon, head));
			}
		} else {
			events.forEach(function (e) {
				if (e.q !== 0 && e.q !== 2) {
					p = polar(rm, (e.t - per.start) / span);
					el('circle', {cx: fmt(p[0]), cy: fmt(p[1]), r: 2.5, 'class': 'cal-clock-moon-quarter',
						'data-tip': e.name + '\n' + dateTime(e.t)}, g);
					return;
				}
				p = polar(rm, (e.t - per.start) / span);
				moonIcon(g, p[0], p[1], 10, e.q / 4, e.name + '\n' + dateTime(e.t));
			});
		}
		g.appendChild(labels);
	};

	CalendarClock.prototype.renderSeasons = function (g, band, per) {
		var span = per.end - per.start;
		var rm = (band.r0 + band.r1) / 2;
		var labels = el('g', {'class': 'cal-clock-band-labels'});
		var level = this.level;
		var segs = seasonSegments(per.start, per.end);
		segs.forEach(function (s) {
			var f0 = (s.start - per.start) / span, f1 = (s.end - per.start) / span;
			var days = Math.round((s.realEnd - s.realStart) / DAY_MS * 10) / 10;
			var tip = s.season.icon + ' ' + s.season.name + ' (northern hemisphere; ' + s.season.south.toLowerCase() + ' in the south)\n' +
				s.season.event + ': ' + dateTime(s.realStart) + '\n' + s.next.event + ': ' + dateTime(s.realEnd) +
				'\nLasts ' + days + ' days';
			if (level === 'day') {
				var left = Math.ceil((s.realEnd - per.start) / DAY_MS);
				tip += '\n' + left + (left === 1 ? ' day' : ' days') + ' to the ' + s.next.event;
			}
			el('path', {d: sectorPath(band.r0, band.r1, f0, f1), 'class': 'cal-clock-band-cell cal-clock-s-' + s.season.cls,
				'data-tip': tip}, g);
			var full = f1 - f0 > 0.999;
			var mid = full ? 0 : (f0 + f1) / 2, sweep = (f1 - f0) * 0.92;
			var today = level === 'day' && s.realEnd < per.end;
			if (today && arcText(labels, rm, mid, s.next.icon + ' ' + s.next.event + ' today at ' + timeString(s.realEnd),
				'cal-clock-band-text', 15, Math.min(sweep, 0.45))) {
				return;
			}
			if (!arcText(labels, rm, mid, s.season.icon + ' ' + s.season.name, 'cal-clock-band-text', 15, Math.min(sweep, 0.4))) {
				arcText(labels, rm, mid, s.season.icon, 'cal-clock-band-text', 15, sweep);
			}
			if (full && level === 'day') {
				var n = Math.ceil((s.realEnd - per.start) / DAY_MS);
				arcText(labels, rm, 0.5, n + (n === 1 ? ' day' : ' days') + ' to the ' + s.next.event,
					'cal-clock-band-text cal-clock-band-text-dim', 14, 0.4);
			}
		});
		// Markers at the exact moment of each solstice or equinox in view
		segs.forEach(function (s, i) {
			if (i === 0 && s.realStart < per.start) {
				return;
			}
			var t = s.realStart;
			var f = (t - per.start) / span;
			var q0 = polar(band.r0 - 2, f), q1 = polar(band.r1 + 2, f);
			var mark = el('g', {'class': 'cal-clock-solstice', 'data-tip': s.season.icon + ' ' + s.season.event + '\n' + dateTime(t) +
				'\nFirst day of ' + s.season.name.toLowerCase() + ' (north), ' + s.season.south.toLowerCase() + ' (south)'}, g);
			el('line', {x1: fmt(q0[0]), y1: fmt(q0[1]), x2: fmt(q1[0]), y2: fmt(q1[1])}, mark);
			var c = polar(rm, f);
			el('circle', {cx: fmt(c[0]), cy: fmt(c[1]), r: 7 * textScale}, mark);
		});
		g.appendChild(labels);
	};

	CalendarClock.prototype.renderZodiac = function (g, band, per) {
		var span = per.end - per.start;
		var rm = (band.r0 + band.r1) / 2;
		var labels = el('g', {'class': 'cal-clock-band-labels'});
		var segs = zodiacSegments(per.start, per.end);
		var level = this.level;
		segs.forEach(function (s, i) {
			var f0 = (s.start - per.start) / span, f1 = (s.end - per.start) / span;
			var tip = s.sign.glyph + '\ufe0e ' + s.sign.name + ' \u00b7 sun sign (' + s.sign.el + ')\n' +
				dateTime(s.realStart) + ' \u2013 ' + dateTime(s.ingress);
			el('path', {d: sectorPath(band.r0, band.r1, f0, f1), 'class': 'cal-clock-band-cell cal-clock-z-' + s.sign.el +
				(i % 2 ? ' cal-clock-z-alt' : ''), 'data-tip': tip}, g);
			if (f0 > 0.0001) {
				var q0 = polar(band.r0, f0), q1 = polar(band.r1, f0);
				el('line', {x1: fmt(q0[0]), y1: fmt(q0[1]), x2: fmt(q1[0]), y2: fmt(q1[1]), 'class': 'cal-clock-band-edge'}, g);
			}
			var full = f1 - f0 > 0.999;
			var mid = full ? 0 : (f0 + f1) / 2;
			var name = s.sign.glyph + '\ufe0e ' + s.sign.name;
			var sweep = (f1 - f0) * 0.92;
			if (!arcText(labels, rm, mid, name, 'cal-clock-band-text', 15, Math.min(sweep, 0.4))) {
				arcText(labels, rm, mid, s.sign.glyph + '\ufe0e', 'cal-clock-band-text', 16, sweep);
			}
			if (full && level === 'day') {
				arcText(labels, rm, 0.5, 'Sun at ' + signDegree(per.start + span / 2), 'cal-clock-band-text cal-clock-band-text-dim', 14, 0.4);
			}
		});
		g.appendChild(labels);
	};

	CalendarClock.prototype.renderChinese = function (g, band, per) {
		var span = per.end - per.start;
		var rm = (band.r0 + band.r1) / 2;
		var labels = el('g', {'class': 'cal-clock-band-labels'});
		var segs = chineseSegments(per.start, per.end);
		var level = this.level;
		var years = [];
		segs.forEach(function (s, i) {
			var f0 = (s.start - per.start) / span, f1 = (s.end - per.start) / span;
			var cny = chineseNewYear(s.year);
			var tip = 'Year of the ' + s.info.element + ' ' + s.info.animal.name + ' ' + s.info.animal.emoji + ' ' +
				s.info.ganzhi + ' (' + s.year + ')\n' + lunarMonthName(s) + ': ' + dayMonth(s.monthStart) + ' \u2013 ' +
				dayMonth(s.monthEnd - DAY_MS) + (cny ? '\nChinese New Year: ' + fullDate(cny) : '');
			if (level === 'day') {
				tip += '\nLunar day ' + (Math.round((per.start - s.monthStart) / DAY_MS) + 1);
			}
			el('path', {d: sectorPath(band.r0, band.r1, f0, f1), 'class': 'cal-clock-band-cell cal-clock-cz-' +
				(s.year % 2 ? 'a' : 'b') + (s.month % 2 ? '' : ' cal-clock-cz-alt'), 'data-tip': tip}, g);
			if (f0 > 0.0001) {
				var q0 = polar(band.r0, f0), q1 = polar(band.r1, f0);
				el('line', {x1: fmt(q0[0]), y1: fmt(q0[1]), x2: fmt(q1[0]), y2: fmt(q1[1]),
					'class': 'cal-clock-band-edge' + (s.month === 1 && !s.leap && s.monthStart === s.start ? ' cal-clock-band-edge-strong' : '')}, g);
			}
			var last = years[years.length - 1];
			if (last && last.year === s.year) {
				last.f1 = f1;
			} else {
				years.push({year: s.year, info: s.info, f0: f0, f1: f1});
			}
			if (level === 'month') {
				var mid = (f0 + f1) / 2, sweep = (f1 - f0) * 0.92;
				if (!arcText(labels, rm, mid, chineseTitle(s.info) + ' \u00b7 ' + lunarMonthName(s).toLowerCase().replace(/^m/, 'M').replace(/^l/, 'L'), 'cal-clock-band-text', 14, sweep) &&
					!arcText(labels, rm, mid, s.info.animal.emoji + ' ' + (s.leap ? 'L' : 'M') + s.month, 'cal-clock-band-text', 14, sweep)) {
					arcText(labels, rm, mid, s.info.animal.emoji, 'cal-clock-band-text', 14, sweep);
				}
			} else if (level === 'day') {
				arcText(labels, rm, 0, 'Year of the ' + s.info.element + ' ' + s.info.animal.name + ' ' + s.info.animal.emoji, 'cal-clock-band-text', 15, 0.4);
				arcText(labels, rm, 0.5, lunarMonthName(s) + ', day ' + (Math.round((per.start - s.monthStart) / DAY_MS) + 1) +
					' \u00b7 ' + s.info.ganzhi, 'cal-clock-band-text cal-clock-band-text-dim', 14, 0.4);
			}
		});
		if (level === 'year') {
			years.forEach(function (y) {
				var sweep = (y.f1 - y.f0) * 0.92, mid = (y.f0 + y.f1) / 2;
				if (!arcText(labels, rm, mid, chineseTitle(y.info) + ' \u00b7 ' + y.info.ganzhi, 'cal-clock-band-text', 15, Math.min(sweep, 0.4))) {
					arcText(labels, rm, mid, y.info.animal.emoji, 'cal-clock-band-text', 15, sweep);
				}
			});
		}
		g.appendChild(labels);
	};

	CalendarClock.prototype.destroy = function () {
		window.clearInterval(this.timer);
	};

	CalendarClock.almanac = ALMANAC;
	window.CalendarClock = CalendarClock;

	// ---------------------------------------------------------------
	// Hook into the ownCloud Calendar app
	// ---------------------------------------------------------------
	function boot() {
		var fcElm = document.getElementById('fullcalendar');
		var content = document.getElementById('app-content');
		var $ = window.jQuery;
		if (!fcElm || !content || !$ || !$.fn || !$.fn.fullCalendar) {
			return;
		}
		// Wait until the Angular directive has created FullCalendar
		if (!$(fcElm).data('fullCalendar')) {
			window.setTimeout(boot, 200);
			return;
		}
		if (content.querySelector('.cal-clock')) {
			return;
		}

		var serverTime = parseInt(fcElm.getAttribute('data-serverTime'), 10);
		if (!isNaN(serverTime) && serverTime < 1e12) {
			serverTime *= 1000;
		}

		var holder = document.createElement('div');
		content.appendChild(holder);

		var toggle = document.createElement('button');
		toggle.type = 'button';
		toggle.className = 'cal-clock-toggle';
		content.appendChild(toggle);

		function datePickerScope() {
			try {
				return window.angular.element(document.getElementById('datepickercontainer')).scope();
			} catch (e) {
				return null;
			}
		}

		function setMode(clock) {
			content.classList.toggle('cal-clock-mode', clock);
			toggle.textContent = clock ? 'Classic view' : 'Clock view';
			try {
				window.localStorage.setItem('calendar.clockMode', clock ? '1' : '0');
			} catch (e) {
				// storage may be blocked
			}
		}

		function showClassic(date, view) {
			setMode(false);
			var v = view || (clockView.level === 'day' ? 'agendaDay' : 'month');
			var scope = datePickerScope();
			if (scope) {
				scope.$apply(function () {
					scope.selectedView = v;
					scope.dt = new Date(date);
				});
			}
			$(fcElm).fullCalendar('changeView', v);
			$(fcElm).fullCalendar('gotoDate', isoDate(date));
			$(window).trigger('resize');
		}

		var adapter = {
			getEvents: function () {
				return $(fcElm).fullCalendar('clientEvents');
			},
			show: function (level, date) {
				if (!content.classList.contains('cal-clock-mode')) {
					return;
				}
				var view = $(fcElm).fullCalendar('getView');
				if (!view || view.name !== FC_VIEW[level]) {
					$(fcElm).fullCalendar('changeView', FC_VIEW[level]);
				}
				$(fcElm).fullCalendar('gotoDate', isoDate(date));
			},
			getDate: function () {
				var m = $(fcElm).fullCalendar('getDate');
				return m ? new Date(m.year(), m.month(), m.date()) : null;
			},
			getViewName: function () {
				var view = $(fcElm).fullCalendar('getView');
				return view && view.name;
			},
			openEvent: function (ev, date) {
				showClassic(date, 'agendaDay');
			}
		};

		var stored = null;
		try {
			stored = window.localStorage.getItem('calendar.clockMode');
		} catch (e) {
			stored = null;
		}
		setMode(stored !== '0');

		var clockView = new CalendarClock({
			container: holder,
			calendar: adapter,
			serverTime: serverTime,
			onClassic: function (date) {
				showClassic(date);
			}
		});

		toggle.addEventListener('click', function () {
			if (content.classList.contains('cal-clock-mode')) {
				showClassic(clockView.focus);
			} else {
				setMode(true);
				clockView.setFocus(clockView.level, adapter.getDate() || clockView.focus, null);
			}
		});
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', boot);
	} else {
		boot();
	}
})(window, document);
