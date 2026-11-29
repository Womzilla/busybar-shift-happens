// Shift Happens - automatic pomodoro inside your working hours
// Front display 72x16:
//  [ 24:59 chip ]  FOCO
//  [  progress  ]  13:15
//  [            ]  # # o o
var APP_ID = "io.github.womzilla.shifthappens";
// Name used for drawings and sounds. It is the app id because the bar looks
// for "path" images in /ext/user_assets/<this name>/, where the app is installed.
var APP = APP_ID;
var BAR = "http://localhost/api";

var DEFAULTS = {
  start: "08:00", end: "16:00",
  monday: true, tuesday: true, wednesday: true, thursday: true, friday: true,
  saturday: false, sunday: false,
  work_min: 25, break_min: 5, long_break_min: 15, long_break_every: 4, last_min_min: 10,
  show_clock: true, animations: true, anim_speed: "light", big_timer: true,
  focus_text: "FOCUS", break_text: "BREAK", long_break_text: "LONG",
  stand_up_alert: true, stand_up_text: "STAND UP!", stand_up_icon: "none", stand_up_icon_pos: "left",
  focus_alert: true, focus_alert_text: "LET'S GO!", focus_alert_icon: "none", focus_alert_icon_pos: "left", welcome_text: "WELCOME",
  break_sound: "calendar_reminder_ends", work_sound: "calendar_event_starts",
  end_sound: "calendar_reminder_ends", end_text: "END", free_text: "FREE",
  timer_sound: "calendar_event_starts", timer_volume: "keep",
  free_move_every: 60, free_move_from: "09:00", free_move_to: "21:00",
  event_read_secs: 60,
  calendar_url: "", meeting_alert_min: 5, meeting_sound: "calendar_event_starts", meeting_pause: true,
  bright_work: "keep", bright_free: "keep", bright_night: "10",
  vol_work: "keep", vol_free: "keep", vol_night: "0",
  night_from: "22:00", night_to: "07:00",
  countdown_label: "", countdown_day: 0, countdown_month: "12", countdown_year: "2026",
  world_label: "", world_offset: "",
  task_1: "", task_2: "", task_3: "", task_4: "", task_5: "", tasks_daily: false,
  water_goal: 8, water_every: 60, water_sound: "volume_change"
};

// ------------------------------------------------------------ emoji
// The bar fonts have no emoji: they are removed from the texts. The icon of an
// alert is chosen in Setup (Break/Work alert > Icon), see alertIconElement.
var lastFailedLayout = "";     // layout of the last drawing the bar rejected

function splitEmoji(str) {
  var clean = str
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, "")       // emoji outside the BMP
    .replace(/[\u2190-\u2BFF\uFE0F\u200D\u20E3]/g, "")     // symbols, variation selectors, joiners
    .replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
  return { text: clean };
}

// Configurable text, without emoji: the default one when empty.
function label(s, key) {
  var v = typeof s[key] === "string" ? s[key] : "";
  var t = splitEmoji(v).text;
  return t === "" ? DEFAULTS[key] : t;
}
var PHASE_TEXT = { work: "focus_text", "break": "break_text", long_break: "long_break_text" };
var DAYS = ["", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

var RED = "#FF2A2AFF", GREEN = "#00E05AFF", BLUE = "#2A9DFFFF",
    ORANGE = "#FFAA00FF", GREY = "#606060FF", DARK_GREY = "#202020FF", YELLOW = "#FFD000FF", PURPLE = "#B04CFFFF", CYAN = "#00D0FFFF", PINK = "#FF5FB4FF",
    BLACK = "#000000FF", WHITE = "#FFFFFFFF";

var PHASES = {
  work:       { color: RED },     // the words come from Setup (label)
  "break":    { color: GREEN },
  long_break: { color: BLUE }
};

var timer = null, unbind = null;
var lastLayout = "", lastKey = "", lastPhase = "";
var dayEndSounded = false;     // the end-of-day sound plays once
var standUpUntil = 0;          // second of the day until which the stand-up alert shows
var focusUntil = 0;            // second of the day until which the back-to-work alert shows
var countdownOk = true;        // if the bar rejects "countdown", fall back to text
var lastTs = "";
var lastSettings = "";         // to detect changes in Setup
var summaryUntil = 0;          // second of the day until which the summary shows
var summaryRequested = false;  // top button pressed
var liveTimer = null, liveBusy = false;
var animChip = null, animStep = 0, animDrawn = false;
var pulseDot = null, pulseStep = 0, pulseDrawn = false;   // pulsing square of the current pomodoro
var lastDotCount = 0;          // squares of the cycle drawn last time
var lastSummaryIds = [];       // elements of the summary drawn last time
var screenGen = 0;             // bumped on every layout change (to spot late drawings)
var lastEarlyTick = 0;         // last time live() asked for a tick at 00:00
var fadeInfo = null, lastShownPhase = "";   // soft fade when a phase starts
var timerInfo = null, lastTimerText = "";   // big countdown (drawn by the app)

// ------------------------------------------------------------ utilities
function pad2(n) { return (n < 10 ? "0" : "") + n; }
function hhmm(sec) { return pad2(Math.floor(sec / 3600) % 24) + ":" + pad2(Math.floor(sec / 60) % 60); }
// "time" setting ("HH:MM" or "HH:MM:SS") -> seconds of the day
function timeToSec(v, fallback) {
  var m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(v));
  if (!m) m = /^(\d{1,2}):(\d{2})/.exec(fallback);
  return (+m[1]) * 3600 + (+m[2]) * 60 + (+(m[3] || 0));
}

// ---- display queue
// Every request to the screen goes through ONE queue, in order, one at a time.
// Otherwise a slow drawing of the previous screen could reach the bar after
// the "clear all" of the next one and both screens would end up mixed.
// A request that does not answer in 4 s does not block the queue.
var displayQueue = Promise.resolve();

function withTimeout(promise, ms) {
  return new Promise(function (resolve, reject) {
    var done = false;
    var t = setTimeout(function () { if (!done) { done = true; reject(new Error("timeout")); } }, ms);
    promise.then(function (v) {
      if (!done) { done = true; if (typeof clearTimeout === "function") clearTimeout(t); resolve(v); }
    }, function (e) {
      if (!done) { done = true; if (typeof clearTimeout === "function") clearTimeout(t); reject(e); }
    });
  });
}

function enqueue(job) {
  var p = displayQueue.then(function () { return withTimeout(job(), 4000); });
  displayQueue = p.then(function () {}, function () {});      // keep the chain alive
  return p;
}

function rawPost(elements) {
  return fetch(BAR + "/display/draw", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ application_name: APP, elements: elements })
  });
}
function rawClearAll() {
  return fetch(BAR + "/display/draw?application_name=" + APP, { method: "DELETE" });
}

function post(elements) { return enqueue(function () { return rawPost(elements); }); }

function clearAll() {
  return enqueue(rawClearAll).catch(function () {});
}

// Plays one of the bar's stock sounds (assets/shared/sounds of the firmware,
// stored as .snd). "none" = silent.
var SOUNDS = { calendar_event_starts: 1, calendar_reminder_ends: 1, volume_change: 1 };
function playSound(name) {
  if (!SOUNDS[name]) return;
  fetch(BAR + "/audio/play", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ application_name: APP, stock_path: "shared/" + name + ".snd" })
  }).then(function (r) {
    if (r && r.status >= 400) console.log("sound " + name + ": " + r.status);
  }).catch(function () {});
}

// Removes only some of the app's elements
function clearIds(ids) {
  for (var ci = 0; ci < ids.length; ci++) delete lastEls[ids[ci]];
  return enqueue(function () {
    return fetch(BAR + "/display/draw", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ application_name: APP, element_ids: ids })
    });
  }).catch(function () {});
}

// Vertical gradient: top colour -> bottom colour (gives a sense of depth)
function gradient(id, x, y, w, h, top, bottom, radius) {
  return { id: id, type: "rectangle", display: "front", x: x, y: y,
           width: w, height: h, radius: radius || 0, border_width: 0,
           fill: "gradient_v", fill_colors: [top, bottom] };
}

function hex2(n) { n = Math.max(0, Math.min(255, Math.round(n))); return (n < 16 ? "0" : "") + n.toString(16).toUpperCase(); }

// Lightens (t > 0, towards white) or darkens (t < 0, towards black) a "#RRGGBBAA"
var shadeCache = {}, shadeCount = 0;
function shade(color, t) {
  var ck = color + t, hit = shadeCache[ck];
  if (hit) return hit;
  if (++shadeCount > 300) { shadeCache = {}; shadeCount = 0; }
  var s = "#";
  for (var i = 1; i < 7; i += 2) {
    var v = parseInt(color.slice(i, i + 2), 16);   // note: substr does not exist in JerryScript
    s += hex2(t > 0 ? v + (255 - v) * t : v * (1 + t));
  }
  s += "FF";
  shadeCache[ck] = s;
  return s;
}

// Same colour with another opacity (0-255)
function withAlpha(color, a) { return color.slice(0, 7) + hex2(a); }

// Approximate width of each character (px, spacing included) per font
var CHAR_WIDTH = { tiny: 4, small: 4 };   // measured on the bar: ~4 px per letter in "small" too

// If the text fits in "width" px it is left as is (centred on its x, like the
// clock). If not, it goes into a box of that width and the bar scrolls it in a
// loop by itself (scroll_rate in characters per minute).
function scrollIfLong(el, width) {
  var cw = CHAR_WIDTH[el.font] || 5;
  if (String(el.text).length * cw - 1 <= width) return el;
  el.width = width;
  el.scroll_rate = 240;
  el.scroll_start_delay = 1200;
  el.scroll_repeat_delay = 1500;
  return el;
}

// Real width of each character (px, spacing included) of the bar fonts, for
// ASCII 32-126, one hex digit each (from the .ttf files of the firmware,
// 1 unit = 1 px). Used to pick the widest font that fits.
var FONT_W = {
  bold:   "54489982444734467777777777235757A777766775676A877777778B777464755666666665565866665666787665456",
  normal: "53466872334634456666666666234646866666666456586666666668666353655555555554454655554555666554346",
  small:  "22464552334423234344444444234444555555555245465555554546444333445444443442342644443434464444245",
  tiny:   "32464552334424254444444444224444444444444445465545444566465353443444443342242644443444464444245"
};
function textWidth(str, font) {
  var tbl = FONT_W[font], w = 0;
  str = String(str);
  if (!tbl) return str.length * (CHAR_WIDTH[font] || 5) - 1;
  for (var i = 0; i < str.length; i++) {
    var c = str.charCodeAt(i) - 32;
    w += (c >= 0 && c < tbl.length) ? parseInt(tbl.charAt(c), 16) : 5;
  }
  return w - 1;                                   // no spacing after the last letter
}

// Big text of the transition screens (alerts): the widest font that fits
// (bold > normal > small) with a soft shadow under it so it reads well.
// If not even "small" fits, it scrolls (and then without shadow, so the two
// copies can never drift apart).
function alertText(id, str, cx, cy, fg, width) {
  var fonts = ["bold", "normal", "small"], font = "small";
  for (var i = 0; i < fonts.length; i++) if (textWidth(str, fonts[i]) <= width) { font = fonts[i]; break; }
  var main = text(id, str, cx, cy, fg, font);
  if (textWidth(str, font) > width) {
    main.width = width; main.scroll_rate = 240;
    main.scroll_start_delay = 1200; main.scroll_repeat_delay = 1500;
    return [main];
  }
  var dark = fg === BLACK;                        // dark letters: a light glow; light letters: a dark shadow
  return [text(id + "_sh", str, cx + 1, cy + 1, dark ? "#FFFFFF55" : "#000000B0", font), main];
}

// Text inside a box of "width" px (never spills over its neighbours); if it
// does not fit, the bar scrolls it in a loop by itself.
function scrollBox(id, str, x, y, color, font, align, width) {
  var el = text(id, str, x, y, color, font, align);
  el.width = width;
  if (String(str).length * (CHAR_WIDTH[font] || 5) - 1 > width) {
    el.scroll_rate = 240;
    el.scroll_start_delay = 1200;
    el.scroll_repeat_delay = 1500;
  }
  return el;
}

function text(id, t, x, y, color, font, align) {
  return { id: id, type: "text", display: "front", text: t, x: x, y: y,
           color: color, font: font || "small", align: align || "center" };
}

function rect(id, x, y, w, h, color, radius) {
  return { id: id, type: "rectangle", display: "front", x: x, y: y,
           width: w, height: h, radius: radius || 0, border_width: 0,
           fill: "solid", fill_colors: [color] };   // "solid" takes ONE colour only
}

// Switching "layout" clears the previous one so nothing is left behind.
// If the bar rejects the drawing (4xx), the key is forgotten so it retries.
// Elements as last drawn on this screen (id -> JSON), to send only what changed
var lastEls = {};

function draw(layout, elements, force) {
  // Fixed stacking order from the position on the full screen, so that sending
  // only some elements never changes what is on top of what.
  for (var zi = 0; zi < elements.length; zi++) {
    if (elements[zi].z_index === undefined) elements[zi].z_index = zi * 10;
  }
  var key = JSON.stringify(elements);
  if (layout === lastLayout && key === lastKey && !force) return Promise.resolve();
  var newLayout = layout !== lastLayout;
  // Same screen: send only the elements that changed. Re-sending a scrolling
  // text makes the bar restart it from the beginning (long titles never ended).
  var toSend = elements;
  if (!newLayout && !force) {
    toSend = [];
    for (var di = 0; di < elements.length; di++) {
      if (lastEls[elements[di].id] !== JSON.stringify(elements[di])) toSend.push(elements[di]);
    }
  }
  if (newLayout) lastEls = {};
  for (var li = 0; li < elements.length; li++) lastEls[elements[li].id] = JSON.stringify(elements[li]);
  if (layout.indexOf("pomodoro") !== 0) animChip = null;   // the shine only on the pomodoro chip
  if (layout.indexOf("pomodoro") !== 0 && layout !== "summary") pulseDot = null;   // the pulse also on the summary
  if (layout !== "pomodoro_big") timerInfo = null;         // only there the app draws the timer
  if (layout.indexOf("pomodoro") !== 0) fadeInfo = null;   // the phase fade only on the chip
  if (layout.indexOf("pomodoro") !== 0 && layout !== "free" && layout !== "day_end") timerRow = null;
  if (layout !== lastLayout) {              // clearAll() removes everything drawn so far
    screenGen++;
    animDrawn = false; pulseDrawn = false; lastTimerText = "";
  }
  lastLayout = layout;
  lastKey = key;
  if (!toSend.length) return Promise.resolve();
  // a new screen clears the old one and draws in ONE queued step (nothing can sneak in between)
  return enqueue(function () {
    if (!newLayout) return rawPost(toSend);
    return rawClearAll().then(function () { return rawPost(toSend); },
                              function () { return rawPost(toSend); });
  }).then(function (r) {
      if (r && r.status >= 400) {
        lastKey = "";
        lastEls = {};                       // next time, send everything again
        lastFailedLayout = layout;
        return r.text().then(function (t) { console.log("draw " + r.status + ": " + t); });
      }
    })
    .catch(function () { lastKey = ""; lastEls = {}; });
}

// ------------------------------------------------------------ settings
// All the values of the settings JSON in one pass: { key: value }.
// (Searching the whole tree once per setting was the slowest part of tick.)
function flattenSettings(obj, out) {
  if (!obj || typeof obj !== "object") return out;
  for (var k in obj) {
    if (!obj.hasOwnProperty(k)) continue;
    var v = obj[k];
    if (v && typeof v === "object") {
      if (v.hasOwnProperty("value")) { if (!out.hasOwnProperty(k)) out[k] = v.value; }
      else flattenSettings(v, out);
    } else if (!out.hasOwnProperty(k)) out[k] = v;
  }
  return out;
}

function readSettings() {
  return fetch(BAR + "/apps/settings?app_id=" + APP_ID)
    .then(function (r) { return r.json(); })
    .then(function (j) {
      var s = {}, flat = flattenSettings(j && j.values, {});
      for (var k in DEFAULTS) {
        var v = flat[k];
        s[k] = (v === undefined || v === null) ? DEFAULTS[k] : v;
      }
      return s;
    })
    .catch(function () { return DEFAULTS; });
}

// ------------------------------------------------------------ time
// /api/time returns local ISO 8601 time with offset: "2025-10-02T14:30:45+02:00".
// Returns seconds of the (local) day, day of the week (1-7), Unix epoch (s)
// and the bar's UTC offset (s).
function readTime() {
  return fetch(BAR + "/time")
    .then(function (r) { return r.json(); })
    .then(function (j) {
      var ts = String(j && j.timestamp);
      var m = /(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|([+-])(\d{2}):?(\d{2}))?/.exec(ts);
      if (!m) throw new Error("format");
      var sec = (+m[4]) * 3600 + (+m[5]) * 60 + (+(m[6] || 0));
      var dayUtc = Date.UTC(+m[1], +m[2] - 1, +m[3]) / 1000;
      var offset = m[8] ? (m[8] === "-" ? -1 : 1) * ((+m[9]) * 3600 + (+m[10]) * 60) : 0;
      var w = new Date(dayUtc * 1000).getUTCDay();
      return { sec: sec, day: w === 0 ? 7 : w, epoch: dayUtc + sec - offset, offset: offset };
    })
    .catch(function () {
      var d = new Date(), w = d.getDay();
      return { sec: d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds(),
               day: w === 0 ? 7 : w, epoch: Math.floor(d.getTime() / 1000),
               offset: -d.getTimezoneOffset() * 60 };
    });
}

// The "countdown" element wants the end instant as Unix seconds, as a string.
function endTimestamp(now, endSec) {
  if (!now.epoch) return null;
  return String(now.epoch + (endSec - now.sec));
}

// ------------------------------------------------------------ calendar (.ics)
// The bar downloads the calendar itself (secret iCal address in Setup) every
// 15 min. The file can be large (~100 KB): it is cut once into events and read
// in small batches (see parseIcsAsync); only a compact list is kept.
// Times: "...Z" is UTC (converted with the bar offset); TZID/floating times
// are taken as the bar's local time. All-day events are not drawn.
var CAL_REFRESH_MS = 15 * 60 * 1000;
var calEvents = [];            // compact events (rules included) from the last download
var calStatus = "";            // "" ok/none, otherwise a short error shown in the summary
var calUrl = "", calFetchedAt = 0, calBusy = false, calLoaded = false;
var calTodayKey = -1;           // -1 = the calendar changed: per-day cache must be reset (see eventsOnDay)

// Local wall clock as "days since 1970" and seconds, so that dates are
// compared without time zones. lepoch = Date.UTC(local fields) / 1000.
function dayOf(lepoch) { return Math.floor(lepoch / 86400); }
function weekday(dayNum) { return (dayNum + 4) % 7; }        // 0 = Sunday (1970-01-01 was a Thursday)

// "20261117T103000Z" | "20261117T103000" | "20261117" -> { l: local epoch, allDay }
function icsTime(value, offset) {
  var m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/.exec(value);
  if (!m) return null;
  var l = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) / 1000;
  if (m[7]) l += offset;                                        // UTC -> bar local time
  return { l: l, allDay: !m[4] };
}

function icsUnescape(t) {
  return t.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1");
}

// Bar fonts are ASCII-only: drop accents, remove emoji
var ACCENTS = { "\u00E1": "a", "\u00E9": "e", "\u00ED": "i", "\u00F3": "o", "\u00FA": "u", "\u00FC": "u",
                "\u00F1": "n", "\u00C1": "A", "\u00C9": "E", "\u00CD": "I", "\u00D3": "O", "\u00DA": "U",
                "\u00DC": "U", "\u00D1": "N", "\u00E7": "c", "\u00C7": "C", "\u00E0": "a", "\u00E8": "e" };
function asciiTitle(t) {
  t = splitEmoji(t).text.replace(/[\u00C0-\u00FF]/g, function (c) { return ACCENTS[c] || ""; });
  return t.replace(/[^\x20-\x7E]/g, "");
}

var BYDAY = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

function parseRule(value, offset) {
  var r = { freq: "", interval: 1, until: null, count: 0, byday: null, bymonthday: null };
  var parts = value.split(";");
  for (var i = 0; i < parts.length; i++) {
    var kv = parts[i].split("="), k = kv[0], v = kv[1] || "";
    if (k === "FREQ") r.freq = v;
    else if (k === "INTERVAL") r.interval = Math.max(1, +v || 1);
    else if (k === "COUNT") r.count = +v || 0;
    else if (k === "UNTIL") { var u = icsTime(v, offset); if (u) r.until = dayOf(u.l); }
    else if (k === "BYMONTHDAY") r.bymonthday = v.split(",").map(function (x) { return +x; });
    else if (k === "BYDAY") {
      r.byday = v.split(",").map(function (x) {
        var mm = /^([+-]?\d+)?([A-Z]{2})$/.exec(x);
        return mm ? { n: mm[1] ? +mm[1] : 0, wd: BYDAY[mm[2]] } : null;
      }).filter(function (x) { return x && x.wd !== undefined; });
    }
  }
  return r;
}

function ymd(dayNum) {
  var d = new Date(dayNum * 86400000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
}
function daysInMonth(y, m) { return new Date(Date.UTC(y, m + 1, 1) - 86400000).getUTCDate(); }

// Does the rule (without COUNT) produce an occurrence on day D? d0 = first day.
function ruleHits(r, d0, D) {
  if (D < d0 || (r.until !== null && D > r.until)) return false;
  var wdD = weekday(D), i;
  if (r.freq === "DAILY") {
    if ((D - d0) % r.interval) return false;
    if (r.byday) { for (i = 0; i < r.byday.length; i++) if (r.byday[i].wd === wdD) return true; return false; }
    return true;
  }
  if (r.freq === "WEEKLY") {
    var ws = function (d) { return d - ((weekday(d) + 6) % 7); };   // weeks start on Monday
    if (((ws(D) - ws(d0)) / 7) % r.interval) return false;
    if (!r.byday) return wdD === weekday(d0);
    for (i = 0; i < r.byday.length; i++) if (r.byday[i].wd === wdD) return true;
    return false;
  }
  var a = ymd(d0), b = ymd(D);
  if (r.freq === "MONTHLY") {
    if (((b.y - a.y) * 12 + (b.m - a.m)) % r.interval) return false;
    if (r.bymonthday) {
      var dim = daysInMonth(b.y, b.m);
      for (i = 0; i < r.bymonthday.length; i++) {
        var md = r.bymonthday[i];
        if (md === b.d || (md < 0 && dim + md + 1 === b.d)) return true;
      }
      return false;
    }
    if (r.byday) {
      var dimB = daysInMonth(b.y, b.m);
      for (i = 0; i < r.byday.length; i++) {
        var bd = r.byday[i];
        if (bd.wd !== wdD) continue;
        if (bd.n === 0) return true;
        if (bd.n > 0 && Math.ceil(b.d / 7) === bd.n) return true;
        if (bd.n < 0 && Math.ceil((dimB - b.d + 1) / 7) === -bd.n) return true;
      }
      return false;
    }
    return b.d === a.d;
  }
  if (r.freq === "YEARLY") return (b.y - a.y) % r.interval === 0 && b.m === a.m && b.d === a.d;
  return false;
}

function occursOn(ev, D) {
  if (ev.ex[D] || ev.moved[D]) return false;
  if (!ev.rule) return dayOf(ev.l) === D;
  var d0 = dayOf(ev.l);
  if (!ruleHits(ev.rule, d0, D)) return false;
  if (!ev.rule.count) return true;
  var n = 0;                                    // COUNT: occurrences up to D (bounded)
  for (var d = d0; d <= D && d - d0 < 4000; d++) if (ruleHits(ev.rule, d0, d)) n++;
  return n <= ev.rule.count;
}

// Reads one VEVENT block (text after "BEGIN:VEVENT") into a compact event
function parseEventBlock(block, offset) {
  var stop = block.indexOf("END:VEVENT");
  if (stop < 0) return null;
  var lines = block.slice(0, stop).replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  var ev = { uid: "", title: "", l: 0, dur: 0, allDay: false, rule: null, ex: {}, moved: {},
             recur: null, cancelled: false }, end = null, hasStart = false;
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i], c = line.indexOf(":");
    if (c < 0) continue;
    var name = line.slice(0, c).split(";")[0], value = line.slice(c + 1);
    if (name === "UID") ev.uid = value;
    else if (name === "SUMMARY") ev.title = asciiTitle(icsUnescape(value));
    else if (name === "DTSTART") { var t = icsTime(value, offset); if (t) { ev.l = t.l; ev.allDay = t.allDay; hasStart = true; } }
    else if (name === "DTEND") end = icsTime(value, offset);
    else if (name === "DURATION") {
      var dm = /P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?/.exec(value);
      if (dm) ev.dur = (+(dm[1] || 0)) * 604800 + (+(dm[2] || 0)) * 86400 + (+(dm[3] || 0)) * 3600 +
                       (+(dm[4] || 0)) * 60 + (+(dm[5] || 0));
    }
    else if (name === "RRULE") ev.rule = parseRule(value, offset);
    else if (name === "EXDATE") {
      var xs = value.split(",");
      for (var x = 0; x < xs.length; x++) { var xt = icsTime(xs[x], offset); if (xt) ev.ex[dayOf(xt.l)] = 1; }
    }
    else if (name === "RECURRENCE-ID") { var rt = icsTime(value, offset); if (rt) ev.recur = dayOf(rt.l); }
    else if (name === "STATUS" && value === "CANCELLED") ev.cancelled = true;
  }
  if (!hasStart) return null;
  if (end && !ev.dur) ev.dur = Math.max(0, end.l - ev.l);
  return ev;
}

// Reads the .ics into calEvents WITHOUT blocking the app: on the bar the JS
// interpreter is slow, so the text is cut once into events (native split) and
// processed 20 at a time, yielding between batches so the screen keeps running.
// Past one-off events are dropped. done() is called at the end.
var CAL_BATCH = 10, CAL_PAUSE_MS = 30;

// Date "YYYYMMDD" of the line NAME (DTEND, else DTSTART) of a VEVENT block,
// read with indexOf/slice only (cheap on the bar). "" if not found.
function quickDate(block, name) {
  var i = block.indexOf("\n" + name);
  if (i < 0) return "";
  var c = block.indexOf(":", i);
  return c < 0 ? "" : block.slice(c + 1, c + 9);
}

// Past one-off events are skipped before parsing (most of a real calendar)
function isOldOneOff(block, cutoff) {
  if (block.indexOf("RRULE") >= 0 || block.indexOf("RECURRENCE-ID") >= 0) return false;
  var d = quickDate(block, "DTEND") || quickDate(block, "DTSTART");
  return d.length === 8 && d < cutoff;
}
function parseIcsAsync(ics, offset, today, done) {
  var parts = ics.split("BEGIN:VEVENT");
  ics = null;
  var events = [], overrides = [], i = 1;
  var c = ymd(today - 2);
  var cutoff = String(c.y) + pad2(c.m + 1) + pad2(c.d);       // "YYYYMMDD" two days ago
  function step() {
    var stopAt = Math.min(parts.length, i + CAL_BATCH);
    for (; i < stopAt; i++) {
      var block = parts[i];
      parts[i] = null;                                    // free memory as we go
      if (isOldOneOff(block, cutoff)) continue;
      var ev = parseEventBlock(block, offset);
      if (!ev) continue;
      if (ev.recur !== null) { if (ev.recur >= today - 1) overrides.push(ev); }
      else if (!ev.cancelled && (ev.rule || dayOf(ev.l + ev.dur) >= today - 1)) events.push(ev);
    }
    if (i < parts.length) { setTimeout(step, CAL_PAUSE_MS); return; }   // let the screen breathe
    // Modified or cancelled single occurrences replace the one of their series
    for (var o = 0; o < overrides.length; o++) {
      var ov = overrides[o];
      for (var e = 0; e < events.length; e++) if (events[e].uid === ov.uid && events[e].rule) events[e].moved[ov.recur] = 1;
      if (!ov.cancelled) { ov.rule = null; events.push(ov); }
    }
    calEvents = events;
    calTodayKey = -1;
    done();
  }
  step();
}

// Downloads the calendar when the URL changed or every 15 min
function refreshCalendar(s, now) {
  var url = typeof s.calendar_url === "string" ? s.calendar_url.replace(/^\s+|\s+$/g, "") : "";
  url = url.replace(/^webcal:\/\//i, "https://");               // iCloud / Apple style links
  if (!url) { calUrl = ""; calEvents = []; calStatus = ""; calLoaded = false; calTodayKey = -1; return; }
  if (calBusy || (url === calUrl && Date.now() - calFetchedAt < CAL_REFRESH_MS)) return;
  calBusy = true;
  if (url !== calUrl) { calLoaded = false; calEvents = []; calTodayKey = -1; }
  calUrl = url;
  calFetchedAt = Date.now();
  if (!calLoaded) calStatus = "calendar loading...";
  var finish = function () {
    calBusy = false;
    if (lastLayout === "summary") { lastKey = ""; tick(); }   // summary on screen: show the result now
  };
  fetch(url).then(function (r) {
    if (!r || r.status >= 400) throw new Error("http " + (r ? r.status : "?"));
    return r.text();
  }).then(function (ics) {
    if (ics.indexOf("BEGIN:VCALENDAR") < 0) throw new Error("not ics");
    parseIcsAsync(ics, now.offset || 0, dayOf(now.epoch + (now.offset || 0)), function () {
      calStatus = "";
      calLoaded = true;
      finish();
    });
  }).catch(function (e) {
    var msg = (e && e.message) ? e.message : String(e);
    console.log("calendar: " + msg);
    calStatus = /memory|alloc/i.test(msg) ? "calendar too big" : "calendar " + msg.slice(0, 20);
    calFetchedAt = Date.now() - CAL_REFRESH_MS + 60000;          // retry in 1 min
    finish();
  });
}

// Events of day D (days since 1970, local), cached until the calendar changes:
// { timed: [{ start, end, title }] sorted (s of the day), allDay: [titles] }
var calDayCache = {};
function eventsOnDay(D) {
  if (calTodayKey !== -2) { calDayCache = {}; calTodayKey = -2; }   // new calendar: reset cache
  if (calDayCache[D]) return calDayCache[D];
  var timed = [], allDay = [];
  for (var i = 0; i < calEvents.length; i++) {
    var ev = calEvents[i];
    if (!occursOn(ev, D)) continue;
    if (ev.allDay) { allDay.push(ev.title || "event"); continue; }
    var start = ((ev.l % 86400) + 86400) % 86400;
    timed.push({ start: start, end: Math.min(86400, start + Math.max(ev.dur, 60)), title: ev.title || "event" });
  }
  timed.sort(function (x, y) { return x.start - y.start; });
  calDayCache[D] = { timed: timed, allDay: allDay };
  return calDayCache[D];
}

// Today's timed events (drawn on the summary line)
function eventsToday(now) { return eventsOnDay(dayOf(now.epoch + (now.offset || 0))).timed; }

// Line about the next event: today "11:30 Title" / "now: Title"; if nothing is
// left today, the first thing in the next 3 days ("WED 09:30 Title", all-day
// events as "THU Title"); otherwise a status so you know the calendar loaded.
var CAL_DAYS_AHEAD = 3;
function nextEventLine(now) {
  if (calStatus) return calStatus;
  var today = dayOf(now.epoch + (now.offset || 0)), list = eventsOnDay(today).timed;
  for (var i = 0; i < list.length; i++) {
    if (list[i].end <= now.sec) continue;
    return (list[i].start <= now.sec ? "now: " : hhmm(list[i].start) + " ") + list[i].title;
  }
  if (!calLoaded) return "";
  for (var k = 1; k <= CAL_DAYS_AHEAD; k++) {
    var day = eventsOnDay(today + k), wd = weekday(today + k);
    var abbr = DAY_ABBR[wd === 0 ? 7 : wd];
    if (day.allDay.length) return abbr + " " + day.allDay[0];
    if (day.timed.length) return abbr + " " + hhmm(day.timed[0].start) + " " + day.timed[0].title;
  }
  return "nothing in " + CAL_DAYS_AHEAD + " days";
}

// ------------------------------------------------------------ pomodoro
// Phase at second t of the workday (dayLen = length of the workday in s).
// The end of the day shapes the last blocks:
//  - a pomodoro that would overrun the end is shortened to end on time
//    (and is marked "short");
//  - if, after a break, less than last_min_min would be left for another
//    pomodoro, none is started: that break lasts until the end of the day.
function phaseAt(t, s, dayLen) {
  var work = s.work_min * 60, minLast = s.last_min_min * 60, n = 0, base = 0;
  while (true) {
    n++;
    var isLong = (n % s.long_break_every === 0);
    var rest = (isLong ? s.long_break_min : s.break_min) * 60;
    var w = Math.min(work, dayLen - base);
    if (t < base + w) return { id: "work", start: base, dur: w, n: n, isShort: w < work };
    var restStart = base + w, nextWork = restStart + rest;
    if (nextWork < dayLen && dayLen - nextWork < minLast) rest = dayLen - restStart;
    if (t < restStart + rest) return { id: isLong ? "long_break" : "break", start: restStart, dur: rest, n: n };
    base = restStart + rest;
  }
}

// Pomodoros of the workday (the last one may be short), grouped by cycle.
// Returns { total, cycles (complete), extra (in the last, incomplete cycle), lastShort }
var countCacheKey = "", countCacheVal = null;
function countPomodoros(s, start, end) {
  var ck = [start, end, s.work_min, s.break_min, s.long_break_min, s.long_break_every, s.last_min_min].join(",");
  if (ck === countCacheKey) return countCacheVal;
  countCacheKey = ck;
  countCacheVal = countPomodorosRaw(s, start, end);
  return countCacheVal;
}
function countPomodorosRaw(s, start, end) {
  var dayLen = end - start, total = 0, base = 0, lastShort = false;
  while (base < dayLen && total < 500) {
    var p = phaseAt(base, s, dayLen);           // work block starting at base
    total++;
    lastShort = p.isShort;
    if (p.start + p.dur >= dayLen) break;       // the day ends with this pomodoro
    var rest = phaseAt(p.start + p.dur, s, dayLen);   // its break
    base = rest.start + rest.dur;               // next work block
  }
  return { total: total, cycles: Math.floor(total / s.long_break_every),
           extra: total % s.long_break_every, lastShort: lastShort };
}

// ------------------------------------------------------------ screens
// Workday line: pomodoro (red, 3px) - break (green, 1px) -
// long break (blue, 2px), back to back. phase = current phase (null outside hours).
// Inside the workday: past and current in colour, pending dimmed,
// and a small triangle under the current block (pomodoro or break).
function showSummary(s, start, end, phase, now) {
  var c = countPomodoros(s, start, end), every = s.long_break_every, dayLen = end - start;

  // Outside working hours there is nothing about pomodoros: when the next
  // workday starts (blue) and, below, the next calendar event. Without a
  // calendar, the next workday goes alone in the middle.
  if (!phase) {
    var nx = now ? nextWorkday(s, now, start) : null;
    var nextEv = now ? nextEventLine(now) : "";
    var below = !!nextEv || !!(now && countdownShort(s, now));   // something on the bottom line
    var els0 = [];
    if (nx) els0.push(text("next_day", "NEXT: " + (nx.k === 0 ? "TODAY" : DAY_ABBR[nx.day]) + " " + hhmm(start),
                           36, below ? 3 : 8, BLUE, below ? "tiny" : "small"));
    summaryLines = [];
    summaryRight = [];
    var cds0 = now ? countdownShort(s, now) : "";
    if (cds0) {
      summaryRight.push({ t: cds0, c: ORANGE });
      var rs0 = rightSlotElement();
      lastRightKey = rs0.text + rs0.color;
      els0.push(rs0);
    }
    if (!nextEv && cds0) {
      var cl = asciiTitle(String(s.countdown_label || "")) || "COUNTDOWN";
      els0.push(scrollBox("total", cl, 1, 11, ORANGE, "small", "mid_left", 68 - cds0.length * 4));
    }
    if (nextEv) {
      var rw0 = cds0 ? cds0.length * 4 : 0;
      els0.push(scrollBox("total", nextEv, 1, 11, YELLOW, "small", "mid_left", (cds0 ? 68 : 70) - rw0));
    }
    pulseDot = null;
    var ids0 = {}, gone0 = [];
    for (var e0 = 0; e0 < els0.length; e0++) ids0[els0[e0].id] = true;
    if (lastLayout === "summary") {
      for (var g0 = 0; g0 < lastSummaryIds.length; g0++) if (!ids0[lastSummaryIds[g0]]) gone0.push(lastSummaryIds[g0]);
      if (gone0.length) clearIds(gone0);
    }
    lastSummaryIds = [];
    for (var id0 in ids0) lastSummaryIds.push(id0);
    return draw("summary", els0).then(function () { live(); });
  }

  // blocks in order: pomodoro i -> 2i, break after pomodoro i -> 2i+1,
  // with their time span (t0, dur: seconds since the start of the workday)
  var blocks = [], base = 0;
  for (var i = 0; i < c.total; i++) {
    var wp = phaseAt(base, s, dayLen);
    // the last pomodoro, if shortened by the end of the day, is drawn narrower
    blocks.push({ id: "q" + i, kind: (i === c.total - 1 && c.lastShort) ? "short_work" : "work",
                  t0: wp.start, dur: wp.dur });
    // its break; after the last pomodoro too, if the day ends with a break
    if (i < c.total - 1 || wp.start + wp.dur < dayLen) {
      var bp = phaseAt(wp.start + wp.dur, s, dayLen);
      blocks.push({ id: "d" + i, kind: ((i + 1) % every === 0) ? "long_break" : "break",
                    t0: bp.start, dur: bp.dur });
      base = bp.start + bp.dur;
    }
  }
  var current = -1;
  if (phase) current = 2 * (phase.n - 1) + (phase.id === "work" ? 0 : 1);
  if (current >= blocks.length) current = -1;    // last stretch that is not a full pomodoro

  // widths: pomodoro 3px, short last one 2px, break 1px, long break 2px
  var widths = { work: 3, short_work: 2, "break": 1, long_break: 2 };
  var total = 0, currentCentre = 0;
  for (var k = 0; k < blocks.length; k++) {
    if (k === current) currentCentre = total + widths[blocks[k].kind] / 2;
    total += widths[blocks[k].kind];
  }

  // If the whole day fits it is centred. If not (many short pomodoros), the
  // line becomes a window centred on the current block (start of the day
  // outside working hours, end of it in the last stretch), with faded edges
  // where there is more.
  var offset;
  if (total <= 72) offset = Math.floor((72 - total) / 2);
  else {
    var anchor = current >= 0 ? currentCentre : (phase ? total : 0);
    offset = Math.max(72 - total, Math.min(0, Math.round(36 - anchor)));
  }

  var els = [], pulse = null, x = offset;
  for (var k = 0; k < blocks.length; k++) {
    var b = blocks[k], w = widths[b.kind], color = PHASES[b.kind === "short_work" ? "work" : b.kind].color;
    var x0 = Math.max(0, x), x1 = Math.min(72, x + w);       // clipped to the screen
    if (x1 > x0) {
      var pending = phase && current >= 0 && k > current;
      // the current block pulses (live()): drawn dimmed, the pulse lights it up
      var pulsing = k === current && s.animations !== false;
      if (pulsing) pulse = { x: x0, y: 1, w: x1 - x0, h: 3, color: color, flat: true };
      els.push(rect(b.id, x0, 1, x1 - x0, 3, (pending || pulsing) ? withAlpha(color, 0x40) : color));
      if (k === current) {                // small triangle pointing up
        var cx = x + Math.floor((w - 1) / 2);
        els.push(rect("tri_tip", cx, 5, 1, 1, WHITE));
        els.push(rect("tri_base", cx - 1, 6, 3, 1, WHITE));
      }
    }
    x += w;
  }
  if (offset < 0) {                       // more to the left
    var fl = gradient("fade_l", 0, 1, 5, 3, "#000000FF", "#00000000");
    fl.fill = "gradient_h"; fl.z_index = 600; els.push(fl);
  }
  if (offset + total > 72) {              // more to the right
    var fr = gradient("fade_r", 67, 1, 5, 3, "#00000000", "#000000FF");
    fr.fill = "gradient_h"; fr.z_index = 600; els.push(fr);
  }

  // Calendar: a yellow line above the blocks over the time of each event.
  // Time -> x inside the block that contains it (blocks are not to scale).
  var timeToX = function (sec) {
    var rel = sec - start, bx = offset;
    if (rel <= 0) return offset;
    for (var q = 0; q < blocks.length; q++) {
      var bw = widths[blocks[q].kind];
      if (rel < blocks[q].t0 + blocks[q].dur) {
        return bx + Math.floor(Math.max(0, rel - blocks[q].t0) / blocks[q].dur * bw);
      }
      bx += bw;
    }
    return offset + total;
  };
  var todayEvents = now ? eventsToday(now) : [], shown = 0;
  for (var v = 0; v < todayEvents.length && shown < 12; v++) {
    var evS = Math.max(todayEvents[v].start, start), evE = Math.min(todayEvents[v].end, end);
    if (evE <= evS || blocks.length === 0) continue;
    var ex0 = Math.max(0, timeToX(evS)), ex1 = Math.min(72, Math.max(timeToX(evE), timeToX(evS) + 1));
    if (ex1 <= ex0) continue;
    els.push(rect("ev" + shown, ex0, 0, ex1 - ex0, 1, YELLOW));
    shown++;
  }

  // Bottom line. With a calendar event: the event stays (yellow, on the left,
  // scrolling if long) and the pomodoro count goes small on the right ("5/15").
  // Without one: the pomodoro information, centred.
  var line;
  if (current < 0) line = c.total + (c.total === 1 ? " pomodoro" : " pomodoros");
  else if (phase.id === "work") line = phase.n + " of " + c.total;
  else line = phase.n + "/" + c.total + " done";
  var next = now ? nextEventLine(now) : "";
  var cds = now ? countdownShort(s, now) : "";
  summaryLines = [];
  summaryRight = [];
  if (next) summaryRight.push({ t: current < 0 ? String(c.total) : phase.n + "/" + c.total, c: GREY });
  if (cds) summaryRight.push({ t: cds, c: ORANGE });
  if (next || cds) {
    var rw = 0;                                        // widest right item (tiny font, 4 px/char)
    for (var ri = 0; ri < summaryRight.length; ri++) rw = Math.max(rw, summaryRight[ri].t.length * 4);
    var rs = text("count", summaryRight[0].t, 71, 12, summaryRight[0].c, "tiny", "mid_right");
    lastRightKey = "";                                 // live() puts the right one at once
    els.push(rs);
    var leftText = next || line;
    els.push(scrollBox("total", leftText, 1, 11, next ? YELLOW : WHITE, "small", "mid_left", 68 - rw));
  } else {
    els.push(text("total", line, 36, 11, WHITE, "small"));
  }
  pulseDot = pulse;
  if (!pulseDot && pulseDrawn && lastLayout === "summary") { pulseDrawn = false; clearIds(["p_pulse"]); }

  // The window may have moved while the summary is open: remove what left it
  var ids = {}, gone = [];
  for (var e = 0; e < els.length; e++) ids[els[e].id] = true;
  if (lastLayout === "summary") {
    for (var g = 0; g < lastSummaryIds.length; g++) if (!ids[lastSummaryIds[g]]) gone.push(lastSummaryIds[g]);
    if (gone.length) clearIds(gone);
  }
  lastSummaryIds = [];
  for (var id in ids) lastSummaryIds.push(id);

  return draw("summary", els).then(function () { live(); });   // start pulsing right away
}

// How long the summary stays: longer when there is a calendar event to read
// How long the summary stays: with a calendar event, the reading time of
// Setup (Display > Event text time, 60 s by default); otherwise 5 s.
function readSecs(s) { return Math.max(10, Math.min(120, +s.event_read_secs || 60)); }
function summarySecs(s, now) { return nextEventLine(now) ? readSecs(s) : 5; }

// Small slot at the bottom right of the summary: pomodoro count (grey) and/or
// countdown ("2d", orange), alternating every 3 s when both (see live()).
var summaryRight = [], lastRightKey = "";
function countdownShort(s, now) {
  var d = countdownDays(s, now);
  return (d === null || d < 0) ? "" : (d === 0 ? "TODAY" : d + "d");
}
function rightSlotElement() {
  if (!summaryRight.length) return null;
  var it = summaryRight[Math.floor(Date.now() / 3000) % summaryRight.length];
  return text("count", it.t, 71, 12, it.c, "tiny", "mid_right");
}

// The line of the summary that should be visible now (they alternate every 2.5 s)
var summaryLines = [], lastSummaryText = "", summaryWhite = 1;   // first summaryWhite lines are white, the rest (events) yellow
function summaryLineElement() {
  var i = Math.floor(Date.now() / 2500) % (summaryLines.length || 1), t = summaryLines[i] || "";
  return scrollIfLong(text("total", t, 36, 11, i < summaryWhite ? WHITE : YELLOW, "small"), 72);
}

// Fill of the progress chip with the shape of the chip: rounded on the left
// like the chip, a straight edge on the right (a level that fills up), and
// rounded on the right only when it reaches the end. The API has one radius
// for all corners, so it is built from three pieces with the same gradient:
//  - chip_fill:  rounded block at the left (at least 7 px wide)
//  - chip_body:  square block from x 3 to the edge (hides the right curve)
//  - chip_erase: while the fill is narrower than 7 px, a square in the
//    colour of the empty chip (opaque) covers what is not filled yet
function chipFillElements(progress, CHIP, color) {
  var top = shade(color, 0.25), bottom = shade(color, -0.5), NONE = "#00000000";
  if (progress >= CHIP - 2) {                                   // full: chip-shaped
    return [gradient("chip_fill", 0, 0, progress, 16, top, bottom, 3),
            rect("chip_body", 0, 0, 1, 1, NONE), rect("chip_erase", 0, 0, 1, 1, NONE)];
  }
  var els = [gradient("chip_fill", 0, 0, 7, 16, top, bottom, 3)];
  els.push(progress > 3 ? gradient("chip_body", 3, 0, progress - 3, 16, top, bottom, 0)
                        : rect("chip_body", 0, 0, 1, 1, NONE));
  els.push(progress < 7 ? gradient("chip_erase", progress, 0, 7 - progress, 16,
                                   shade(color, -(1 - 0x60 / 255)), shade(color, -(1 - 0x18 / 255)), 0)
                        : rect("chip_erase", 0, 0, 1, 1, NONE));
  return els;
}

function showPomodoro(phase, s, now, dayStart, dayEnd, knownTotal) {
  var info = PHASES[phase.id];
  // A new phase has started (not when the app opens): soft fade, see live()
  var phaseKey = phase.id + ":" + phase.n;
  if (phaseKey !== lastShownPhase) {
    if (lastShownPhase !== "" && s.animations !== false) fadeInfo = { color: info.color, step: 0 };
    lastShownPhase = phaseKey;
  }
  var elapsed = (now.sec - dayStart) - phase.start;
  var phaseEnd = Math.min(dayStart + phase.start + phase.dur, dayEnd);
  var left = Math.max(0, phaseEnd - now.sec);
  // Progress chip (left, 46x16): dimmed background that fills up with the
  // phase colour, with the countdown on top in white.
  var CHIP = 46;
  var progress = Math.max(1, Math.min(CHIP, Math.round(CHIP * elapsed / phase.dur)));

  // Depth: gradients (light on top, dark at the bottom), highlight and shadow
  var els = [
    gradient("chip_bg", 0, 0, CHIP, 16, withAlpha(info.color, 0x60), withAlpha(info.color, 0x18), 3)
  ].concat(chipFillElements(progress, CHIP, info.color), [
    rect("chip_shadow", 2, 15, CHIP - 4, 1, "#00000080"),
    // right column (x 48-71): phase, clock and pomodoros of the cycle
    phaseRowElement(s, phase)
  ]);
  // highlight up to the edge (to 2 px from the right end when full)
  // (always present, transparent when too short: same ids and layers on every tick)
  els.splice(4, 0, progress > 3 ? rect("chip_highlight", 2, 1, Math.min(progress, CHIP - 2) - 2, 1, "#FFFFFF70")
                                : rect("chip_highlight", 2, 1, 1, 1, "#00000000"));
  animChip = (s.animations !== false && progress >= 4) ? { p: progress } : null;
  if (!animChip && animDrawn) {             // remove leftovers of the shine
    animDrawn = false;
    clearIds(ANIM_IDS);
  }
  // clock row; a running timer takes its place (purple, see live())
  timerRow = rowActive() ? { id: "clock", y: 8, clock: s.show_clock !== false, meeting: !!currentMeeting(now) } : null;
  if (timerRow) { var tre = timerRowElement(); lastTimerRowText = rowKey(tre); els.push(tre); }
  else if (s.show_clock !== false)              // orange while a calendar event is on
    els.push(text("clock", hhmm(now.sec), 60, 8, currentMeeting(now) ? ORANGE : GREY, "tiny"));
  // Squares = pomodoros of the current cycle (until the long break). In the
  // last cycle of the day only the pomodoros that actually fit are shown.
  var cycle = Math.floor((phase.n - 1) / s.long_break_every);
  var dayTotal = knownTotal || countPomodoros(s, dayStart, dayEnd).total;   // manual session: known
  var inCycle = Math.max(1, Math.min(s.long_break_every, dayTotal - cycle * s.long_break_every));
  var every = Math.min(inCycle, 6);
  if (lastLayout.indexOf("pomodoro") === 0 && every < lastDotCount) {   // fewer squares: remove the extra ones
    var extra = [];
    for (var e = every; e < lastDotCount; e++) extra.push("p" + e);
    clearIds(extra);
  }
  lastDotCount = every;
  var done = ((phase.n - 1) % s.long_break_every) + (phase.id === "work" ? 0 : 1);
  var x0 = 48 + Math.floor((24 - (every * 4 - 1)) / 2);
  // The square of the pomodoro we are in pulses softly (live()): the one being
  // worked on, or during a break the one that break belongs to. It is drawn
  // off and the pulse lights it up.
  var pulseIdx = phase.id === "work" ? done : done - 1;
  if (s.animations === false || pulseIdx < 0 || pulseIdx >= every) pulseIdx = -1;
  for (var i = 0; i < every; i++) {
    els.push(i < done && i !== pulseIdx
      ? gradient("p" + i, x0 + i * 4, 13, 3, 3, shade(info.color, 0.3), shade(info.color, -0.4))
      : rect("p" + i, x0 + i * 4, 13, 3, 3, DARK_GREY));
  }
  pulseDot = pulseIdx >= 0 ? { x: x0 + pulseIdx * 4, y: 13, w: 3, h: 3, color: info.color } : null;
  if (!pulseDot && pulseDrawn) {            // remove the pulse when it is no longer needed
    pulseDrawn = false;
    clearIds(["p_pulse"]);
  }

  // Big timer: the app draws it as text in a large font and live() updates it
  // every half second (the native "countdown" has a fixed, small font).
  // Here we only record when the phase ends.
  if (s.big_timer !== false && now.epoch) {
    timerInfo = { end: now.epoch + (phaseEnd - now.sec), base: now.epoch, t0: Date.now() };
    return draw("pomodoro_big", els).then(function () { live(); });
  }

  var ts = endTimestamp(now, phaseEnd);
  if (countdownOk && ts) {
    var newLayout = lastLayout !== "pomodoro";
    return draw("pomodoro", els).then(function () {
      if (!newLayout && ts === lastTs) return null;
      lastTs = ts;
      var countdown = function (id, color, d, z) {
        return { id: id, type: "countdown", display: "front",
                 timestamp: ts, direction: "time_left", show_hours: "when_non_zero",
                 color: color, x: CHIP / 2 + d, y: 8 + d, align: "center", z_index: z };
      };
      // shadow (dark, 1 px down-right) and the digits on top; both above fill and shine
      return post([countdown("timer_shadow", "#000000B0", 1, 900),
                   countdown("timer", WHITE, 0, 1000)]);
    }).then(function (r) {
      if (r && r.status && r.status >= 400) { countdownOk = false; lastLayout = ""; }
    }).catch(function () { countdownOk = false; lastLayout = ""; });
  }
  els.push(text("timer_txt_shadow", Math.ceil(left / 60) + " min", CHIP / 2 + 1, 9, "#000000B0", "small"));
  els.push(text("timer_txt", Math.ceil(left / 60) + " min", CHIP / 2, 8, WHITE, "small"));
  return draw("pomodoro_txt", els);
}

// ------------------------------------------------------------ fast loop
// Every 500 ms, in a single drawing:
//  - the big countdown (only when the digits changed)
//  - the animation: a shine sweeping the filled part and a "beating" edge
// Everything above the fill; the digits above everything.
var BEAT = [0x20, 0x45, 0x70, 0xA0, 0x70, 0x45];

function formatLeft(sec) {
  if (sec >= 3600) return Math.floor(sec / 3600) + ":" + pad2(Math.floor(sec / 60) % 60) + ":" + pad2(sec % 60);
  return pad2(Math.floor(sec / 60)) + ":" + pad2(sec % 60);
}

function timerElements() {
  var nowEpoch = timerInfo.base + (Date.now() - timerInfo.t0) / 1000;
  var left = Math.ceil(timerInfo.end - nowEpoch);
  // Phase over: switch now instead of waiting up to 5 s at 00:00
  // (retried every second in case the bar clock has not ticked over yet).
  if (left <= 0 && Date.now() - lastEarlyTick > 1000) {
    lastEarlyTick = Date.now();
    tick();
  }
  var s = formatLeft(Math.max(0, left));
  if (s === lastTimerText) return [];
  lastTimerText = s;
  var t = function (id, color, d, z) {
    var el = text(id, s, 23 + d, 8 + d, color, "extra_large");
    el.z_index = z;
    return el;
  };
  return [t("timer_shadow", "#000000B0", 1, 900), t("timer", WHITE, 0, 1000)];
}

function animElements() {
  animStep++;
  var p = animChip.p;
  var lap = Math.ceil(p / 2) + 10;                  // sweep + pause
  var x = (animStep % lap) * 2 - 2;                 // shine position
  var visible = x >= 1 && x < p - 2;
  var width = visible ? Math.min(3, p - 1 - x) : 1;
  return [
    { id: "a_edge", type: "rectangle", display: "front", x: p - 1, y: 1, width: 1, height: 14,
      border_width: 0, fill: "solid", fill_colors: ["#FFFFFF" + hex2(BEAT[animStep % BEAT.length])],
      z_index: 500 },
    { id: "a_shine", type: "rectangle", display: "front", x: visible ? x : 0, y: 1,
      width: width, height: 14, border_width: 0, fill: "gradient_h",
      fill_colors: visible ? ["#FFFFFF10", "#FFFFFF55"] : ["#FFFFFF00", "#FFFFFF00"], z_index: 500 },
    { id: "a_shine2", type: "rectangle", display: "front", x: visible ? Math.min(x + width, p - 2) : 0,
      y: 1, width: 1, height: 14, border_width: 0, fill: "solid",
      fill_colors: [visible ? "#FFFFFF25" : "#FFFFFF00"], z_index: 500 }
  ];
}

// Pulse of the current pomodoro square: opacity rising and falling softly
// (one full breath every 3 s at 500 ms per step), drawn above the dot.
var PULSE = [0x30, 0x58, 0xB0, 0xE0, 0xB0, 0x58];

// pulseDot = { x, y, w, h, color, flat }: flat = plain colour (summary line),
// otherwise the same gradient as the cycle squares.
function pulseElements() {
  pulseStep++;
  var a = PULSE[pulseStep % PULSE.length], d = pulseDot, c = d.color;
  var el = d.flat ? rect("p_pulse", d.x, d.y, d.w, d.h, withAlpha(c, a))
                  : gradient("p_pulse", d.x, d.y, d.w, d.h,
                             withAlpha(shade(c, 0.3), a), withAlpha(shade(c, -0.4), a));
  el.z_index = 500;
  return [el];
}

// Phase fade: when a new phase starts, a veil of its colour covers the chip
// and fades out (below the digits), instead of an abrupt change.
var FADE = [0xC0, 0x90, 0x60, 0x30, 0x00];

function fadeElements() {
  var a = FADE[fadeInfo.step];
  var el = rect("t_fade", 0, 0, 46, 16, withAlpha(shade(fadeInfo.color, 0.2), a), 3);
  el.z_index = 800;
  fadeInfo.step++;
  if (fadeInfo.step >= FADE.length) fadeInfo = null;   // last frame is fully transparent
  return [el];
}

var ANIM_IDS = ["a_edge", "a_shine", "a_shine2"];
var liveSent = {}, liveSentGen = -1;   // shine/pulse pieces already on screen (skip repeats)

function live() {
  if (liveBusy) return;
  // While the calendar downloads and is read, the shine and the pulse pause:
  // the bar has little time to spare and the countdown matters more.
  var withTimer = !!timerInfo, withAnim = !!animChip && !calBusy, withPulse = !!pulseDot && !calBusy,
      withFade = !!fadeInfo;
  var tEls = withTimer ? timerElements() : [];
  // The shine and the pulse move together with the countdown (once a second, in
  // the same request): half as many requests for the bar to handle.
  // "light" (default): only when the digits change, 1 step/s. "smooth": every call, 2 steps/s.
  var smooth = !!lastSettingsObj && lastSettingsObj.anim_speed === "smooth";
  if (withTimer && !tEls.length && !smooth) { withAnim = false; withPulse = false; }
  var els = tEls
    .concat(withAnim ? animElements() : [])
    .concat(withPulse ? pulseElements() : [])
    .concat(withFade ? fadeElements() : []);
  if (alarmOn && lastLayout === "timer_alert") els = els.concat(alarmElements());
  // task <-> state, every minute: cheap check first, the element only when it flips
  if (lastPhaseRow && lastPhaseRow.task && lastLayout.indexOf("pomodoro") === 0 &&
      ((secNow() % 60) < 5) !== lastPhaseRow.showState) {
    var pr = phaseRowElement(lastPhaseRow.s, lastPhaseRow.phase);
    pr.z_index = JSON.parse(lastEls.phase || "{}").z_index;     // keep its layer
    lastEls.phase = JSON.stringify(pr);
    els.push(pr);
  }
  if (introActive()) {                                         // intro: growing line, next screen
    introAdvance();
    if (introStage === 0 && introShownMs) {
      var ln = introLine(), lj = JSON.stringify(ln);
      if (lastEls.line !== lj) { lastEls.line = lj; els.push(ln); }
    }
  }
  if (lastLayout === "in_meeting" && inMeeting) {               // time left of the meeting
    var imb = inMeetingBig();
    if (imb[1].text !== lastInMeetText) { lastInMeetText = imb[1].text; els = els.concat(imb); }
  }
  if (lastLayout === "meeting" && meetInfo) {                  // meeting countdown, every second
    var mh = cardSubElement(meetingSub(), cardBox.x0, cardBox.w);
    if (mh.text !== lastMeetText) { lastMeetText = mh.text; els.push(mh); }
  }
  if (lastLayout === "stopwatch" && swText() !== lastSwText) {   // stopwatch screen, every second
    lastSwText = swText();
    els = els.concat(swDynamic());
  }
  var tRow = timerRowElement();                                 // running timer, every second
  if (tRow && rowKey(tRow) !== lastTimerRowText) { lastTimerRowText = rowKey(tRow); els.push(tRow); }
  if (timerEndMs && Date.now() >= timerEndMs && Date.now() - lastTimerTick > 1000) {
    lastTimerTick = Date.now();
    tick();                                                     // "TIME'S UP!" right away
  }
  if (lastLayout === "summary" && summaryRight.length > 1) {   // right slot: count / countdown
    var rsl = rightSlotElement();
    if (rsl.text + rsl.color !== lastRightKey) { lastRightKey = rsl.text + rsl.color; els.push(rsl); }
  }
  if (lastLayout === "summary" && summaryLines.length > 1) {   // summary line: pomodoros / next event
    var lineEl = summaryLineElement();
    if (lineEl.text !== lastSummaryText) { lastSummaryText = lineEl.text; els.push(lineEl); }
  }
  if (liveSentGen !== screenGen) { liveSent = {}; liveSentGen = screenGen; }
  var kept = [];
  for (var li = 0; li < els.length; li++) {
    var lid = els[li].id;
    if (lid === "a_edge" || lid === "a_shine" || lid === "a_shine2" || lid === "p_pulse") {
      var lj2 = JSON.stringify(els[li]);
      if (liveSent[lid] === lj2) continue;
      liveSent[lid] = lj2;
    }
    kept.push(els[li]);
  }
  els = kept;
  if (!els.length) return;
  var gen = screenGen;
  liveBusy = true;
  post(els).then(function () {
    // The screen changed while this drawing was on its way: remove only what
    // it drew (never the whole screen, that caused a black flash); the next
    // live() redraws whatever the new screen needs.
    if (gen !== screenGen) {
      var ids = [];
      for (var i = 0; i < els.length; i++) ids.push(els[i].id);
      animDrawn = false; pulseDrawn = false; lastTimerText = ""; liveSent = {};
      return clearIds(ids);
    }
    // Same screen, but the shine or the pulse were switched off meanwhile
    var stale = [];
    if (withAnim) { if (animChip) animDrawn = true; else stale = stale.concat(ANIM_IDS); }
    if (withPulse) { if (pulseDot) pulseDrawn = true; else stale.push("p_pulse"); }
    for (var si = 0; si < stale.length; si++) delete liveSent[stale[si]];
    if (stale.length) return clearIds(stale);
  }).catch(function () { lastTimerText = ""; liveSent = {}; })
    .then(function () { liveBusy = false; });
}

// Full-screen alerts: green when a break starts, red when work starts again.
// Optional icon chosen in Setup (none / one of the list), on the left, the
// right or both sides, on the same background as the text. The text takes the
// rest: the widest font that fits, or scrolling if it does not fit at all.
//   "my_<name>" -> our own 16x16 image (appmeta/img_<name>.png, see icons.py)
//   "<name>"    -> stock image of the bar (shared/dt_<name>.image)
var iconBroken = {};           // icons the bar rejected once: not used again
var lastAlertIcon = "";
// Icon shadow: the silhouette of the icon in translucent black (appmeta/sh_<icon>.png,
// made by icons.py), 1 px down-right, below it. If a drawing with shadows is
// rejected, the shadows go first (and the icon only if it fails again).
var shadowsBroken = false, lastAlertShadow = false;

function alertIconElement(id, name, x) {
  var el = { id: id, type: "image", display: "front", x: x, y: 0, align: "top_left" };
  if (name.indexOf("my_") === 0) el.path = "appmeta/img_" + name.slice(3) + ".png";
  else el.stock_path = "shared/dt_" + name + ".image";
  return el;
}

// -> { icon, left, right }: the icon to draw and the px it takes on each side
function alertIconLayout(s, layout, iconKey) {
  if (lastFailedLayout === layout && lastAlertIcon) {
    if (lastAlertShadow) shadowsBroken = true; else iconBroken[lastAlertIcon] = 1;
    lastFailedLayout = "";
  }
  var icon = String(s[iconKey] || "none"), pos = s[iconKey + "_pos"];
  if (icon === "none" || iconBroken[icon]) icon = "";
  lastAlertIcon = icon;
  if (!icon) return { icon: "", left: 0, right: 0 };
  return { icon: icon, left: pos === "right" ? 0 : 17, right: (pos === "right" || pos === "both") ? 17 : 0 };
}

function alertIconEls(ic) {
  var els = [], xs = [];
  if (ic.left) xs.push(["l", 0]);
  if (ic.right) xs.push(["r", 56]);
  lastAlertShadow = !!ic.icon && !shadowsBroken;
  for (var i = 0; i < xs.length; i++) {
    if (lastAlertShadow) {
      els.push({ id: "icon_sh_" + xs[i][0], type: "image", display: "front", x: xs[i][1] + 1, y: 1,
                 align: "top_left", path: "appmeta/sh_" + ic.icon + ".png", shadow: true });
    }
    els.push(alertIconElement("icon_" + xs[i][0], ic.icon, xs[i][1]));
  }
  return els;
}

// ---- alert card: ONE look for every transition screen (break, back to work,
// pomodoro done, time's up, breathing done):
//   - gradient of the alert colour, light on top and dark below, thin frame
//   - title in white with a shadow, in the widest font that fits
//   - below, a small line with something useful (break length, POMO 3/8,
//     the current task, the timer length...); scrolls if it does not fit
//   - optional icon on the left / right / both sides (Setup)
// o = { color, title, sub, ic (alertIconLayout), frame, subEl }
function alertCard(layout, o) {
  var ic = o.ic || { icon: "", left: 0, right: 0 };
  var x0 = ic.left ? 16 : 0, x1 = ic.right ? 56 : 72, w = x1 - x0, cx = x0 + Math.floor(w / 2);
  var two = !!(o.sub || o.subEl);
  var bg = gradient("bg", 0, 0, 72, 16, shade(o.color, 0.1), shade(o.color, -0.55), 3);
  bg.z_index = 0;
  var frame = o.frame || { id: "frame", type: "rectangle", display: "front", x: 0, y: 0, width: 72, height: 16,
                           radius: 3, fill: "none", border_width: 1, border_color: "#FFFFFF40" };
  frame.z_index = 5;
  var els = [bg, frame];
  var icons = alertIconEls(ic);
  for (var i = 0; i < icons.length; i++) {
    icons[i].z_index = icons[i].shadow ? 11 : 12;
    delete icons[i].shadow;
    els.push(icons[i]);
  }
  var title = alertText("msg", o.title, cx, two ? 6 : 8, WHITE, w - 2);
  for (var t = 0; t < title.length; t++) { title[t].z_index = t === title.length - 1 ? 10 : 8; els.push(title[t]); }
  cardBox = { x0: x0, w: w };
  if (two) els.push(o.subEl || cardSubElement(o.sub, x0, w));
  return draw(layout, els);
}

// The small line of a card. sub: a text or [long, short...]: the first one
// that fits; if none, the long one scrolls.
var cardBox = { x0: 0, w: 72 };      // text area of the card on screen (for live updates)
function cardSubElement(sub, x0, w) {
  var subs = typeof sub === "string" ? [sub] : sub, fit = null;
  for (var k = 0; k < subs.length && fit === null; k++) if (textWidth(subs[k], "tiny") <= w - 2) fit = subs[k];
  var el = fit !== null ? text("hint", fit, x0 + Math.floor(w / 2), 13, WHITE, "tiny")
                        : scrollBox("hint", subs[0], x0 + 1, 13, WHITE, "tiny", "mid_left", w - 2);
  el.z_index = 10;
  return el;
}

// Small line of a break alert: "BREAK 5 MIN" / "LONG BREAK 15 MIN" (shorter
// versions for when icons leave little room)
function breakSub(phase) {
  var m = Math.max(1, Math.round(phase.dur / 60)) + " MIN";
  return phase.id === "long_break" ? ["LONG BREAK " + m, "LONG " + m, m] : ["BREAK " + m, m];
}
function pomoSub(n, total) { return ["POMO " + n + "/" + total, n + "/" + total]; }

function showAlert(s, layout, key, color, iconKey, sub) {
  return alertCard(layout, { color: color, title: label(s, key), sub: sub, ic: alertIconLayout(s, layout, iconKey) });
}

function showStandUp(s, sub) { return showAlert(s, "stand_up", "stand_up_text", GREEN, "stand_up_icon", sub); }
// LET'S GO!: below, the current task if there is one, otherwise the pomodoro number
function showFocusAlert(s, sub) {
  return showAlert(s, "focus_alert", "focus_alert_text", RED, "focus_alert_icon", currentTask(s) || sub);
}

// Outside the workday: same look as the pomodoro screen. Chip on the left with
// depth and the big clock inside; right column with the tag and two info rows.
//  END  (orange, 2 min after the day ends): full chip, "15/15" pomodoros
//  FREE (blue, until the next workday):     soft chip, next start "08:00" + day
var DAY_ABBR = ["", "MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

// Next workday start: { k: days from today, day: 1-7 } or null
function nextWorkday(s, now, start) {
  for (var k = 0; k <= 7; k++) {
    var d = ((now.day - 1 + k) % 7) + 1;
    if (s[DAYS[d]] === true && (k > 0 || now.sec < start)) return { k: k, day: d };
  }
  return null;
}

function showOffHours(s, now, isEnd, start, end) {
  var color = isEnd ? ORANGE : BLUE;
  var tag = label(s, isEnd ? "end_text" : "free_text");
  var info1 = "", info2 = "";
  if (isEnd) {
    var total = countPomodoros(s, start, end).total;
    info1 = total + "/" + total;
  } else {
    var next = nextWorkday(s, now, start);
    if (next) { info1 = hhmm(start); info2 = next.k === 0 ? "TODAY" : DAY_ABBR[next.day]; }
    var cd = countdownDays(s, now);                          // countdown set up: alternates with the day
    if (cd !== null && cd >= 0 && (Math.floor(now.sec / 5) % 2 === 1 || !info2)) info2 = cd + "d";
  }
  var CHIP = 46;
  var els = [
    gradient("chip_bg", 0, 0, CHIP, 16, withAlpha(color, 0x60), withAlpha(color, 0x18), 3)
  ];
  if (isEnd) {                   // day completed: the chip is full
    els.push(gradient("chip_fill", 0, 0, CHIP, 16, shade(color, 0.25), shade(color, -0.5), 3));
    els.push(rect("chip_highlight", 2, 1, CHIP - 4, 1, "#FFFFFF70"));
  }
  els.push(rect("chip_shadow", 2, 15, CHIP - 4, 1, "#00000080"));

  var withClock = s.show_clock !== false;
  var big = withClock ? hhmm(now.sec) : tag;                 // without clock the tag goes big
  var bigFont = withClock ? "extra_large" : "small";
  var bigColor = (withClock && currentMeeting(now)) ? ORANGE : WHITE;   // orange during a meeting
  var sh = text("big_shadow", big, 24, 9, "#000000B0", bigFont), bg = text("big", big, 23, 8, bigColor, bigFont);
  if (!withClock) { sh = scrollIfLong(sh, 44); bg = scrollIfLong(bg, 44); }
  els.push(sh, bg);

  // right column (x 48-71)
  if (withClock) els.push(scrollIfLong(text("tag", tag, 60, 3, color, "tiny"), 24));
  if (info1) els.push(text("info1", info1, 60, withClock ? 8 : 5, GREY, "tiny"));
  // a running timer takes the place of the last info row (purple, see live())
  timerRow = rowActive() ? { id: "info2", y: withClock ? 13 : 10, clock: false } : null;
  if (timerRow) { var tro = timerRowElement(); lastTimerRowText = rowKey(tro); els.push(tro); }
  else if (info2) els.push(text("info2", info2, 60, withClock ? 13 : 10, GREY, "tiny"));
  return draw(isEnd ? "day_end" : "free", els);
}

// ------------------------------------------------------------ menu and timer
// OK opens a small menu (wheel = choose, OK = select, Back = back):
//   TIMER / STOP TIMER  -> set minutes with the wheel, OK starts it
//   SUMMARY             -> the day summary
// The running timer shows in purple in the right column; when it ends: sound
// and a purple "TIME'S UP!" screen for 10 s. (The app API cannot open other
// apps of the bar, so the menu lives inside this app.)
var mode = "main";             // "main" | "menu" | "timer_set" | "pomo_set" | "stopwatch" | "tasks" | "water" | "breathe" | "days" | "world" | "calendar"
var menuSel = 0, modeUntil = 0;              // modeUntil: back to main after 20 s idle
var timerEndMs = 0, lastTimerTick = 0;
// Alarm when the timer ends: until the top (start) button is pressed the
// screen blinks and the sound repeats every 3 s (sound stops after 5 min).
var ALARM_EVERY_MS = 3000, ALARM_MAX_MS = 5 * 60 * 1000;
var alarmOn = false, alarmStartMs = 0, lastAlarmMs = 0, alarmSound = "";
var timerRow = null, lastTimerRowText = "";  // where the running timer is drawn: { id, y }

function loadTimerMin() {
  try { var v = +localStorage.getItem("timer_min"); if (v >= 1 && v <= 180) return v; } catch (e) {}
  return 25;
}
function saveTimerMin(v) { try { localStorage.setItem("timer_min", String(v)); } catch (e) {} }
var timerMin = loadTimerMin();

// Wheel steps: 1 min up to 10, then 5 min; 1..180
function stepTimer(min, delta) {
  var n = Math.abs(delta);
  for (var i = 0; i < n; i++) {
    if (delta > 0) min += (min < 10 ? 1 : 5);
    else min -= (min <= 10 ? 1 : 5);
  }
  return Math.max(1, Math.min(180, min));
}

// Menu entries: { id, label }. DAYS and WORLD only appear when set up in Setup.
function menuEntries() {
  var s = lastSettingsObj || DEFAULTS, e = [];
  e.push({ id: "timer", label: timerEndMs ? "STOP " + formatLeft(Math.max(0, Math.ceil((timerEndMs - Date.now()) / 1000))) : "TIMER" });
  e.push({ id: "pomo", label: manual ? "STOP POMO" : "POMODORO" });
  e.push({ id: "chrono", label: swActive() ? "CHRONO " + swText() : "CHRONO" });
  e.push({ id: "tasks", label: "TASKS" });
  e.push({ id: "water", label: "WATER " + waterToday().count + "/" + waterGoal(s) });
  e.push({ id: "breathe", label: "BREATHE" });
  if (countdownDays(s, nowApprox()) !== null) e.push({ id: "days", label: "DAYS" });
  if (worldOffset(s) !== null) e.push({ id: "world", label: "WORLD" });
  e.push({ id: "calendar", label: "CALENDAR" });
  e.push({ id: "summary", label: "SUMMARY" });
  return e;
}
function menuItems() {
  var e = menuEntries(), out = [];
  for (var i = 0; i < e.length; i++) out.push(e[i].label);
  return out;
}

function timerLeftText() { return formatLeft(Math.max(0, Math.ceil((timerEndMs - Date.now()) / 1000))); }

// Running timer (purple) or, if none, the stopwatch (cyan) in the right
// column of the normal screens; refreshed every second by live()
// When several things are active they take turns every 2 s, each in its
// colour: timer (purple), stopwatch (cyan) and, on the pomodoro screen, the
// clock (orange during a meeting, grey otherwise).
function rowActive() { return !!timerEndMs || swActive(); }
function rowItems() {
  var it = [];
  if (timerEndMs) it.push("timer");
  if (swActive()) it.push("chrono");
  if (timerRow && timerRow.clock) it.push("clock");
  return it;
}
function timerRowElement() {
  if (!timerRow || !rowActive()) return null;
  var it = rowItems(), k = it[Math.floor(Date.now() / 2000) % it.length];
  if (k === "timer") return text(timerRow.id, timerLeftText(), 60, timerRow.y, PURPLE, "tiny");
  if (k === "chrono") return text(timerRow.id, swText(), 60, timerRow.y, CYAN, "tiny");
  return text(timerRow.id, hhmm(secNow()), 60, timerRow.y, timerRow.meeting ? ORANGE : GREY, "tiny");
}
function rowKey(el) { return el.text + el.color; }

function showMenu() {
  var items = menuItems(), sel = menuSel % items.length;
  var els = [
    gradient("menu_bg", 0, 0, 72, 16, withAlpha(PURPLE, 0x50), withAlpha(PURPLE, 0x10), 3),
    text("menu_title", "MENU " + (sel + 1) + "/" + items.length, 36, 3, GREY, "tiny"),
    text("menu_l", "<", 4, 10, PURPLE, "small"),
    text("menu_r", ">", 68, 10, PURPLE, "small"),
    scrollIfLong(text("menu_item", items[sel], 36, 10, WHITE, "small"), 56)
  ];
  return draw("menu", els);
}

function showTimerSet() {
  var CHIP = 46, n = String(timerMin);
  return draw("timer_set", [
    gradient("chip_bg", 0, 0, CHIP, 16, shade(PURPLE, 0.2), shade(PURPLE, -0.5), 3),
    rect("chip_shadow", 2, 15, CHIP - 4, 1, "#00000080"),
    text("big_shadow", n, 24, 9, "#000000B0", "extra_large"),
    text("big", n, 23, 8, WHITE, "extra_large"),
    text("unit", "MIN", 60, 3, PURPLE, "tiny"),
    text("hint1", "OK GO", 60, 8, GREY, "tiny"),
    text("hint2", "< >", 60, 13, GREY, "tiny")
  ]);
}

// "TIME'S UP!": steady purple gradient, a white frame that beats, the title
// in bold and, below, alternating every 1.5 s, the timer length / PRESS START.
var FRAME_BEAT = [0x30, 0x70, 0xC0, 0xFF, 0xC0, 0x70];
var alarmMin = 0;              // length of the timer that ended (min)

function alarmFrame(step) {
  return { id: "frame", type: "rectangle", display: "front", x: 0, y: 0, width: 72, height: 16,
           radius: 3, fill: "none", border_width: 1,
           border_color: "#FFFFFF" + hex2(FRAME_BEAT[step % FRAME_BEAT.length]), z_index: 5 };
}
function alarmHint(step) {
  var t = (Math.floor(step / 3) % 2 === 0) ? alarmMin + " MIN TIMER" : "PRESS START";
  var el = text("hint", t, 36, 13, WHITE, "tiny");
  el.z_index = 10;
  return el;
}

function showTimerAlert() {        // the same card, with a beating frame (live)
  return alertCard("timer_alert", { color: PURPLE, title: "TIME'S UP!", frame: alarmFrame(0), subEl: alarmHint(0) });
}

// Volume of the alarm (Setup > Sounds > Timer volume): the bar's volume is
// read, the alarm one is set, and the previous one comes back when the alarm
// stops (top button or after 5 min). "keep" = the volume you already have.
var alarmVolPrev = null, alarmVolBusy = false;
function alarmVolumeOn(v) {
  if (v === "keep" || !/^\d+$/.test(String(v))) return Promise.resolve();
  alarmVolBusy = true;
  return fetch(BAR + "/audio/volume")
    .then(function (r) { return r.json(); })
    .then(function (j) { alarmVolPrev = (j && typeof j.volume === "number") ? j.volume : null; })
    .catch(function () { alarmVolPrev = null; })
    .then(function () {
      return fetch(BAR + "/audio/volume?volume=" + v + "&silent=1", { method: "POST" }).catch(function () {});
    })
    .then(function () { alarmVolBusy = false; lastAlarmMs = 0; });   // first sound now, at the new volume
}
function alarmVolumeOff() {
  if (alarmVolPrev === null) return;
  var v = alarmVolPrev;
  alarmVolPrev = null;
  fetch(BAR + "/audio/volume?volume=" + v + "&silent=1", { method: "POST" }).catch(function () {});
}

// Called by live() every 0.5 s: the frame beats, the hint alternates and the
// sound repeats every 3 s (until 5 min)
function alarmElements() {
  var nowMs = Date.now(), step = Math.floor((nowMs - alarmStartMs) / 500);
  if (!alarmVolBusy && nowMs - lastAlarmMs >= ALARM_EVERY_MS && nowMs - alarmStartMs < ALARM_MAX_MS) {
    lastAlarmMs = nowMs;
    playSound(alarmSound);
  }
  if (nowMs - alarmStartMs >= ALARM_MAX_MS) alarmVolumeOff();      // the sound is over: volume back
  return [alarmFrame(step), alarmHint(step)];
}

// ---- calendar view (menu > CALENDAR): one upcoming event per screen, the
// wheel moves through them (today and the next 7 days).
var CAL_VIEW_DAYS = 7;
var calSel = 0, lastNow = null, lastNowMs = 0;   // lastNow: time of the last tick (for the views)

function upcomingEvents(now) {
  var list = [], today = dayOf(now.epoch + (now.offset || 0));
  for (var k = 0; k <= CAL_VIEW_DAYS; k++) {
    var day = eventsOnDay(today + k), wd = weekday(today + k);
    var abbr = k === 0 ? "TODAY" : DAY_ABBR[wd === 0 ? 7 : wd];
    for (var a = 0; a < day.allDay.length; a++) list.push({ when: abbr + " ALL DAY", title: day.allDay[a], now: false });
    for (var i = 0; i < day.timed.length; i++) {
      var ev = day.timed[i];
      if (k === 0 && ev.end <= now.sec) continue;                 // already over today
      var on = k === 0 && ev.start <= now.sec;
      list.push({ when: on ? "NOW" : abbr + " " + hhmm(ev.start), title: ev.title, now: on });
    }
  }
  return list;
}

function showCalendarView() {
  var els = [gradient("cal_bg", 0, 0, 72, 16, withAlpha(YELLOW, 0x40), withAlpha(YELLOW, 0x08), 3)];
  var msg = "";
  if (!calUrl) msg = "no calendar";
  else if (calStatus) msg = calStatus;
  var list = (!msg && lastNow) ? upcomingEvents(lastNow) : [];
  if (!msg && !list.length) msg = calLoaded ? "nothing in " + CAL_VIEW_DAYS + " days" : "calendar loading...";
  if (msg) {
    els.push(text("cal_head", "CALENDAR", 36, 3, YELLOW, "tiny"));
    els.push(scrollIfLong(text("cal_title", msg, 36, 11, WHITE, "small"), 70));
  } else {
    calSel = Math.max(0, Math.min(calSel, list.length - 1));
    var ev = list[calSel];
    els.push(text("cal_head", ev.when, 2, 3, ev.now ? GREEN : YELLOW, "tiny", "mid_left"));
    els.push(text("cal_pos", (calSel + 1) + "/" + list.length, 70, 3, GREY, "tiny", "mid_right"));
    els.push(scrollBox("cal_title", ev.title, 1, 11, WHITE, "small", "mid_left", 70));
  }
  return draw("calendar_view", els);
}

// ---- manual pomodoro (menu > POMODORO): N pomodoros right now, at any time.
// Set up in 3 steps with the wheel (OK / top button = next, last one starts,
// Back = previous step): how many, work minutes, break minutes. Only for this
// session (Setup is not changed); the long break follows Setup.
var manual = null;             // { startEpoch, len (s), n, work, brk }
var manualDoneUntil = 0;       // second of the day until which "POMODORO DONE" shows
var pomoField = 0;             // 0 = how many, 1 = work, 2 = break
function loadNum(key, lo, hi) {
  try { var v = +localStorage.getItem(key); if (v >= lo && v <= hi) return v; } catch (e) {}
  return 0;
}
function saveNum(key, v) { try { localStorage.setItem(key, String(v)); } catch (e) {} }
var pomoN = loadNum("pomo_n", 1, 12) || 1;
var pomoWork = loadNum("pomo_work", 1, 120);     // 0 = not chosen yet: take Setup's
var pomoBreak = loadNum("pomo_break", 1, 30);

// Settings of the manual session: Setup with its own work/break minutes
function manualSettings(s) {
  var o = {};
  for (var k in s) if (s.hasOwnProperty(k)) o[k] = s[k];
  if (manual) { o.work_min = manual.work; o.break_min = manual.brk; }
  // The session is exactly what was chosen: every pomodoro with its own break
  // (also the last one), all breaks the same length (no long break), and
  // without the end-of-day rule (a break running to the end when little is left).
  o.last_min_min = 0;
  o.long_break_every = 1000;
  return o;
}

// Length of N pomodoros, each one followed by its break (the last one too)
function manualLength(s, n) {
  return n * (s.work_min + s.break_min) * 60;
}

var POMO_FIELDS = [
  { label: "POMOS", color: RED },
  { label: "WORK", color: RED },
  { label: "BREAK", color: GREEN }
];
function pomoValue() { return pomoField === 0 ? pomoN : pomoField === 1 ? pomoWork : pomoBreak; }

// Elements that change while turning the wheel / changing step
function pomoSetDynamic() {
  var f = POMO_FIELDS[pomoField], v = String(pomoValue());
  return [
    text("big_shadow", v, 24, 9, "#000000B0", "extra_large"),
    text("big", v, 23, 8, WHITE, "extra_large"),
    text("unit", pomoField === 0 && pomoN === 1 ? "POMO" : f.label, 60, 3, f.color, "tiny"),
    text("hint1", (pomoField + 1) + "/3", 60, 8, GREY, "tiny"),
    text("hint2", pomoField === 2 ? "OK GO" : "OK >", 60, 13, GREY, "tiny")
  ];
}

function showPomoSet(s) {
  if (!pomoWork) pomoWork = (s || DEFAULTS).work_min;
  if (!pomoBreak) pomoBreak = (s || DEFAULTS).break_min;
  var CHIP = 46, color = POMO_FIELDS[pomoField].color;
  return draw("pomo_set", [
    gradient("chip_bg", 0, 0, CHIP, 16, shade(color, 0.2), shade(color, -0.5), 3),
    rect("chip_shadow", 2, 15, CHIP - 4, 1, "#00000080")
  ].concat(pomoSetDynamic()));
}

var manualDoneSub = [""];      // ["2 POMOS - 50 MIN", "50 MIN"] of the session that just ended
function showManualDone() {
  return alertCard("manual_done", { color: ORANGE, title: "POMODORO DONE", sub: manualDoneSub });
}

var lastSettingsObj = null;   // last settings read (for screens drawn from the menu)

// ---- stopwatch (menu > CHRONO): counts up. On its screen the top button
// starts/pauses, OK resets it when paused, Back goes to the menu. It keeps
// running in the background (cyan, in the right column of the normal screens).
var sw = { running: false, startMs: 0, accMs: 0 };
var lastSwText = "";
function swMs() { return sw.accMs + (sw.running ? Date.now() - sw.startMs : 0); }
function swText() { return formatLeft(Math.floor(swMs() / 1000)); }
function swActive() { return sw.running || sw.accMs > 0; }

function swDynamic() {
  var t = swText(), state = sw.running ? "RUN" : (sw.accMs > 0 ? "PAUSE" : "READY");
  return [
    text("big_shadow", t, 24, 9, "#000000B0", "extra_large"),
    text("big", t, 23, 8, WHITE, "extra_large"),
    text("sw_state", state, 60, 8, sw.running ? CYAN : GREY, "tiny"),
    text("sw_hint", sw.running ? " " : (sw.accMs > 0 ? "OK=0" : "START"), 60, 13, GREY, "tiny")
  ];
}

function showStopwatch() {
  var CHIP = 46;
  var els = [
    gradient("chip_bg", 0, 0, CHIP, 16, withAlpha(CYAN, sw.running ? 0xA0 : 0x50), withAlpha(CYAN, 0x18), 3),
    rect("chip_shadow", 2, 15, CHIP - 4, 1, "#00000080"),
    text("sw_label", "CHRONO", 60, 3, CYAN, "tiny")
  ].concat(swDynamic());
  lastSwText = swText();
  return draw("stopwatch", els);
}

// ---- meeting alert: N min before each timed event of today (calendar) a
// yellow screen for 15 s with sound and a live countdown; when it starts,
// "MEETING NOW" for 10 s. Any button closes it. Each event alerts once.
var meetUntil = 0, meetInfo = null;          // meetUntil: second of the day; meetInfo: { title, start, now }
var meetDone = {}, meetDay = -1, lastMeetText = "";

function checkMeetings(s, now) {
  var minutes = +s.meeting_alert_min || 0;
  if (minutes <= 0 || !calLoaded) return;
  var day = dayOf(now.epoch + (now.offset || 0));
  if (day !== meetDay) { meetDone = {}; meetDay = day; }
  var list = eventsToday(now);
  for (var i = 0; i < list.length; i++) {
    var ev = list[i], dt = ev.start - now.sec, key = ev.start + "|" + ev.title;
    if (dt > 0 && dt <= minutes * 60 && !meetDone["soon|" + key]) {
      meetDone["soon|" + key] = 1;
      meetInfo = { title: ev.title, start: ev.start, now: false };
      meetUntil = now.sec + readSecs(s);                         // time to read the name
      playSound(s.meeting_sound);
      return;
    }
    if (dt <= 0 && dt > -60 && !meetDone["now|" + key]) {
      meetDone["now|" + key] = 1;
      meetDone["soon|" + key] = 1;
      meetInfo = { title: ev.title, start: ev.start, now: true };
      meetUntil = now.sec + 10;
      playSound(s.meeting_sound);
      return;
    }
  }
}

// ---- pause during meetings (manual pomodoro only): while a timed event of
// today is on, the manual session freezes and a yellow screen shows the time
// left of the meeting; afterwards the session resumes where it was.
var inMeeting = null, lastInMeetText = "";
function currentMeeting(now) {
  if (!calLoaded) return null;
  var list = eventsToday(now);
  for (var i = 0; i < list.length; i++) if (list[i].start <= now.sec && now.sec < list[i].end) return list[i];
  return null;
}

function inMeetingBig() {
  var t = formatLeft(Math.max(0, inMeeting.end - secNow()));
  return [text("big_shadow", t, 24, 9, "#000000B0", "extra_large"), text("big", t, 23, 8, WHITE, "extra_large")];
}

function showInMeeting(ev) {
  inMeeting = ev;
  var CHIP = 46, big = inMeetingBig();
  lastInMeetText = big[1].text;
  return draw("in_meeting", [
    gradient("chip_bg", 0, 0, CHIP, 16, shade(YELLOW, 0.1), shade(YELLOW, -0.55), 3),
    rect("chip_shadow", 2, 15, CHIP - 4, 1, "#00000080"),
    big[0], big[1],
    text("tag", "MEET", 60, 3, YELLOW, "tiny"),
    text("info1", hhmm(ev.end), 60, 8, GREY, "tiny"),
    scrollIfLong(text("info2", ev.title, 60, 13, GREY, "tiny"), 24)
  ]);
}

// Seconds of the day right now, between ticks (for live countdowns)
function secNow() { return lastNow ? lastNow.sec + Math.floor((Date.now() - lastNowMs) / 1000) : 0; }

// Meeting alert: the same card as the other alerts. Title = the event (it
// scrolls if long, for "Event text time"); below, the time left, every second.
var MEET_COLOR = "#C79A00FF";        // amber: the calendar yellow, dark enough for white text
function meetingSub() {
  if (meetInfo.now) return ["STARTS NOW", "NOW"];
  var sec = Math.max(0, meetInfo.start - secNow());
  var left = Math.floor(sec / 60) + ":" + pad2(sec % 60);            // "4:53" (no leading zero)
  return ["STARTS IN " + left, "IN " + left];
}

function showMeeting() {
  var p = alertCard("meeting", { color: MEET_COLOR, title: meetInfo.title || "MEETING", sub: meetingSub(),
                                 ic: alertIconLayout({ meet_icon: "dialog" }, "meeting", "meet_icon") });
  lastMeetText = cardSubElement(meetingSub(), cardBox.x0, cardBox.w).text;
  return p;
}

// ---- guided breathing (menu > BREATHE): box breathing 4-4-4-4 s, 4 rounds.
// A bar grows (in), stays full (hold), shrinks (out), stays empty (hold).
// Its own 300 ms loop only while on this screen; any button closes it.
var BR_PHASES = [{ name: "IN", secs: 4 }, { name: "HOLD", secs: 4 }, { name: "OUT", secs: 4 }, { name: "HOLD", secs: 4 }];
var BR_ROUNDS = 4, BR_ROUND_S = 16;
var brStartMs = 0, brTimer = null, brLastW = -1, brLastTxt = "", brDoneUntilMs = 0;

function brState() {
  var t = (Date.now() - brStartMs) / 1000;
  if (t >= BR_ROUNDS * BR_ROUND_S) return null;                  // finished
  var round = Math.floor(t / BR_ROUND_S), inRound = t - round * BR_ROUND_S;
  var k = Math.floor(inRound / 4), p = (inRound - k * 4) / 4;   // phase and its progress 0..1
  var w = k === 0 ? 4 + 60 * p : k === 1 ? 64 : k === 2 ? 64 - 60 * p : 4;
  return { w: Math.round(w), label: BR_PHASES[k].name + " " + Math.ceil(4 - (inRound - k * 4)) +
           "   " + (round + 1) + "/" + BR_ROUNDS, holding: k === 1 || k === 3 };
}

function brBar(st) {
  var w = st.w;
  var el = gradient("br_bar", 36 - Math.floor(w / 2), 2, w, 7,
                    withAlpha(CYAN, st.holding ? 0xA0 : 0xFF), withAlpha(BLUE, st.holding ? 0xA0 : 0xFF), 3);
  el.z_index = 10;
  return el;
}

function showBreathe() {
  var st = brState();
  if (!st) {                                                      // done
    return alertCard("breathe_done", { color: CYAN, title: "WELL DONE", sub: "BREATHING DONE" });
  }
  brLastW = st.w; brLastTxt = st.label;
  return draw("breathe", [
    gradient("bg", 0, 0, 72, 16, withAlpha(BLUE, 0x30), withAlpha(BLUE, 0x08), 3),
    rect("br_track", 4, 4, 64, 3, withAlpha(CYAN, 0x30), 1),
    brBar(st),
    text("br_label", st.label, 36, 13, WHITE, "tiny")
  ]);
}

function startBreathe() {
  brStartMs = Date.now();
  brDoneUntilMs = 0;
  if (brTimer === null) brTimer = setInterval(breatheStep, 300);
}
function stopBreathe() {
  if (brTimer !== null) clearInterval(brTimer);
  brTimer = null;
}

function breatheStep() {
  if (mode !== "breathe") { stopBreathe(); return; }
  var st = brState();
  if (!st) {
    if (!brDoneUntilMs) { brDoneUntilMs = Date.now() + 2500; showBreathe(); }
    else if (Date.now() > brDoneUntilMs) { stopBreathe(); mode = "main"; tick(); }
    return;
  }
  if (lastLayout !== "breathe") return;
  var els = [];
  if (st.w !== brLastW) { brLastW = st.w; els.push(brBar(st)); }
  if (st.label !== brLastTxt) { brLastTxt = st.label; els.push(text("br_label", st.label, 36, 13, WHITE, "tiny")); }
  if (els.length) post(els);
}

// ---- light & sound by time slot: night (night_from..night_to, may cross
// midnight), workday (schedule or a manual pomodoro) and free time. Each slot
// has a brightness ("keep" | "auto" | 0-100) and a volume ("keep" | 0-100).
// Only sent when the slot's value changes, so manual changes are respected
// until the next slot.
var lastBright = "", lastVol = "";
function inWindow(sec, from, to) { return from <= to ? (sec >= from && sec < to) : (sec >= from || sec < to); }
function applyLightSound(s, now, working) {
  var night = inWindow(now.sec, timeToSec(s.night_from, DEFAULTS.night_from), timeToSec(s.night_to, DEFAULTS.night_to));
  var slot = night ? "night" : (working ? "work" : "free");
  var b = String(s["bright_" + slot]), v = String(s["vol_" + slot]);
  if (b !== "keep" && b !== lastBright) {
    fetch(BAR + "/display/brightness?value=" + b, { method: "POST" }).catch(function () {});
  }
  lastBright = b;
  if (v !== "keep" && v !== lastVol) {
    fetch(BAR + "/audio/volume?volume=" + v + "&silent=1", { method: "POST" }).catch(function () {});
  }
  lastVol = v;
}

// The current time between ticks (for screens drawn from the menu)
function nowApprox() {
  if (!lastNow) return null;
  var d = Math.floor((Date.now() - lastNowMs) / 1000);
  return { epoch: lastNow.epoch + d, sec: (lastNow.sec + d) % 86400, day: lastNow.day, offset: lastNow.offset };
}

// ---- countdown to a date (Setup > Countdown: day, month, year; day 0 = off).
// A day past the end of the month (31 Feb) counts as the month's last day.
function countdownDate(s) {
  var d = +s.countdown_day || 0, m = +s.countdown_month || 0, y = +s.countdown_year || 0;
  if (d < 1 || m < 1 || m > 12 || y < 1970) return null;
  return { d: Math.min(d, daysInMonth(y, m - 1)), m: m, y: y };
}
function countdownDays(s, now) {
  var c = countdownDate(s);
  if (!c || !now) return null;
  return Math.round(Date.UTC(c.y, c.m - 1, c.d) / 86400000) - dayOf(now.epoch + (now.offset || 0));
}

function showDays() {
  var s = lastSettingsObj || DEFAULTS, now = nowApprox(), d = countdownDays(s, now), CHIP = 46;
  var big = d === null ? "--" : String(Math.abs(d));
  var head = d === null ? "DATE?" : d === 0 ? "TODAY" : d < 0 ? "AGO" : (d === 1 ? "DAY" : "DAYS");
  var cdt = countdownDate(s);
  return draw("days", [
    gradient("chip_bg", 0, 0, CHIP, 16, shade(ORANGE, 0.1), shade(ORANGE, -0.5), 3),
    rect("chip_shadow", 2, 15, CHIP - 4, 1, "#00000080"),
    text("big_shadow", big, 24, 9, "#000000B0", "extra_large"),
    text("big", big, 23, 8, WHITE, "extra_large"),
    text("tag", head, 60, 3, ORANGE, "tiny"),
    scrollIfLong(text("info1", asciiTitle(String(s.countdown_label || "")) || "COUNTDOWN", 60, 8, GREY, "tiny"), 24),
    text("info2", cdt ? pad2(cdt.d) + "-" + pad2(cdt.m) : " ", 60, 13, GREY, "tiny")   // DD-MM
  ]);
}

// ---- world clock (Setup > World clock: name + UTC offset "+05:30" / "-05:00")
function worldOffset(s) {
  var m = /^\s*(?:UTC|GMT)?\s*([+-])(\d{1,2})(?::?(\d{2}))?\s*$/i.exec(String(s.world_offset || ""));
  if (!m) return null;
  return (m[1] === "-" ? -1 : 1) * ((+m[2]) * 3600 + (+(m[3] || 0)) * 60);
}

function showWorld() {
  var s = lastSettingsObj || DEFAULTS, now = nowApprox(), off = worldOffset(s), CHIP = 46;
  var t = (off === null || !now) ? "--:--" : hhmm((((now.epoch + off) % 86400) + 86400) % 86400);
  var diffH = (off === null || !now) ? "" : ((off - (now.offset || 0)) / 3600);
  var diff = diffH === "" ? " " : (diffH > 0 ? "+" : "") + (Math.round(diffH * 10) / 10) + "h";
  return draw("world", [
    gradient("chip_bg", 0, 0, CHIP, 16, shade(BLUE, 0.1), shade(BLUE, -0.5), 3),
    rect("chip_shadow", 2, 15, CHIP - 4, 1, "#00000080"),
    text("big_shadow", t, 24, 9, "#000000B0", "extra_large"),
    text("big", t, 23, 8, WHITE, "extra_large"),
    scrollIfLong(text("tag", asciiTitle(String(s.world_label || "")) || "WORLD", 60, 3, BLUE, "tiny"), 24),
    text("info1", String(s.world_offset || "").replace(/\s/g, "") || "UTC?", 60, 8, GREY, "tiny"),
    text("info2", diff, 60, 13, GREY, "tiny")
  ]);
}

// ---- intro when the app opens (~8 s, any button skips it):
//  0) SHIFT HAPPENS (visible at once), a red line growing under it (3 s)
//  1) the welcome message of Setup ("WELCOME" by default) (2 s)
//  2) "your day": the pomodoro of the day (5/15) with its phase and time left,
//     the manual session, or outside hours when you start (3 s)
// then the usual summary. The calendar starts downloading at the first tick,
// so it is usually ready by then.
// Each screen counts its time from the moment it is really drawn, and the
// intro moves on by itself with the data already read (no extra requests).
var INTRO_DURATION_MS = [3000, 2000, 3000];
var introStage = -1;           // -1 = no intro; 0 splash, 1 welcome, 2 your day
var introShownMs = 0;          // when the current screen was drawn (0 = not yet)
var introBusy = false;

function introActive() { return introStage >= 0 && introStage < INTRO_DURATION_MS.length; }

// Draw the current screen of the intro and note when it is on screen
function renderIntro() {
  if (introBusy || !introActive()) return;
  var st = lastSettingsObj || DEFAULTS, now = nowApprox();
  var p;
  if (introStage === 0) p = showSplash();
  else if (introStage === 1) p = showWelcome(st);
  else {
    if (!now) { introStage = -1; return; }
    var start = timeToSec(st.start, DEFAULTS.start), end = timeToSec(st.end, DEFAULTS.end);
    p = showToday(st, now, start, end, st[DAYS[now.day]] === true);
  }
  introBusy = true;
  p.then(function () { introBusy = false; if (!introShownMs) introShownMs = Date.now(); },
         function () { introBusy = false; if (!introShownMs) introShownMs = Date.now(); });
}

// live(): next screen when the current one has had its time; at the end, normal flow
function introAdvance() {
  if (!introActive() || !introShownMs || introBusy) return;
  if (Date.now() - introShownMs < INTRO_DURATION_MS[introStage]) return;
  introStage++;
  introShownMs = 0;
  if (introActive()) renderIntro();
  else { introStage = -1; tick(); }
}

function introLine() {                       // red line under the title, growing from the centre
  var t = introShownMs ? Math.min(1, (Date.now() - introShownMs) / 2500) : 0;
  var w = Math.max(2, Math.round(60 * t));
  return { id: "line", type: "rectangle", display: "front", x: 36 - Math.floor(w / 2), y: 13, width: w,
           height: 1, radius: 0, border_width: 0, fill: "gradient_h",
           fill_colors: [withAlpha(RED, 0x60), RED], z_index: 30 };
}

// Title with a dark shadow, centred
function shadowTitle(str, color) {
  var sh = scrollIfLong(text("title_shadow", str, 37, 8, "#000000C0", "small"), 70);
  var tt = scrollIfLong(text("title", str, 36, 7, color, "small"), 70);
  sh.z_index = 10; tt.z_index = 20;
  return [sh, tt];
}

function showSplash() {
  return draw("intro", [
    gradient("bg", 0, 0, 72, 16, withAlpha(RED, 0x38), withAlpha(RED, 0x04), 3)
  ].concat(shadowTitle("SHIFT HAPPENS", WHITE), [introLine()]));
}

function showWelcome(s) {
  var line = introLine();
  line.x = 6; line.width = 60;                 // full line (it has finished growing)
  return draw("intro", [
    gradient("bg", 0, 0, 72, 16, withAlpha(ORANGE, 0x40), withAlpha(ORANGE, 0x06), 3)
  ].concat(shadowTitle(label(s, "welcome_text"), YELLOW), [line]));
}

function showToday(s, now, start, end, today) {
  var CHIP = 46, big, color, r1, r2, r3;
  var inDay = today && now.sec >= start && now.sec < end;
  if (manual) {
    var msx = manualSettings(s), t = Math.max(0, now.epoch - manual.startEpoch);
    var mp = phaseAt(t, msx, manual.len);
    big = mp.n + "/" + manual.n; color = PHASES[mp.id].color;
    r1 = "MANUAL"; r2 = label(s, PHASE_TEXT[mp.id]); r3 = formatLeft(Math.max(0, mp.start + mp.dur - t));
  } else if (inDay) {
    var ph = phaseAt(now.sec - start, s, end - start), total = countPomodoros(s, start, end).total;
    big = ph.n + "/" + total; color = PHASES[ph.id].color;
    r1 = "TODAY"; r2 = label(s, PHASE_TEXT[ph.id]);
    r3 = formatLeft(Math.max(0, start + Math.min(ph.start + ph.dur, end - start) - now.sec));
  } else {
    var nx = nextWorkday(s, now, start);
    big = hhmm(start); color = BLUE;
    r1 = "NEXT"; r2 = nx ? (nx.k === 0 ? "TODAY" : DAY_ABBR[nx.day]) : "-";
    r3 = countPomodoros(s, start, end).total + " POMO";
  }
  return draw("intro_today", [
    gradient("chip_bg", 0, 0, CHIP, 16, shade(color, 0.2), shade(color, -0.5), 3),
    rect("chip_shadow", 2, 15, CHIP - 4, 1, "#00000080"),
    text("big_shadow", big, 24, 9, "#000000B0", "extra_large"),
    text("big", big, 23, 8, WHITE, "extra_large"),
    text("tag", r1, 60, 3, color, "tiny"),
    scrollIfLong(text("info1", r2, 60, 8, GREY, "tiny"), 24),
    text("info2", r3, 60, 13, GREY, "tiny")
  ]);
}

// ---- tasks: a list of tasks and the current one. The SOURCE is separate
// (taskSource), so later the list can come from a file or from Obsidian
// without touching the rest. Source today: Setup > Tasks (5 fields).
// Done tasks are remembered (localStorage) until their text changes.
var taskDone = loadTaskDone();
var taskCurrent = "";          // text of the current task ("" = first pending one)
var taskSel = 0;               // position in menu > TASKS

function loadTaskDone() {
  try { var v = JSON.parse(localStorage.getItem("tasks_done") || "{}"); if (v && typeof v === "object") return v; } catch (e) {}
  return {};
}
// Saving the marks also notes their day, so "Reset every day" knows when they are old
function saveTaskDone() {
  try { localStorage.setItem("tasks_done", JSON.stringify(taskDone)); } catch (e) {}
  var n = nowApprox();
  if (n) setTaskDoneDay(Math.floor((n.epoch + (n.offset || 0)) / 86400));
}
function setTaskDoneDay(day) {
  if (taskDoneDay === day) return;
  taskDoneDay = day;
  try { localStorage.setItem("tasks_done_day", String(day)); } catch (e) {}
}

// "Reset every day" (habits): the done marks are cleared when the date changes.
// The day of the marks is remembered too, so it also works after a restart.
var taskDoneDay = loadTaskDoneDay();
function loadTaskDoneDay() { try { var v = +localStorage.getItem("tasks_done_day"); return v > 0 ? v : 0; } catch (e) { return 0; } }
function dailyTaskReset(s) {
  if (s.tasks_daily !== true) return;
  var n = nowApprox();
  if (!n) return;
  var today = Math.floor((n.epoch + (n.offset || 0)) / 86400);
  if (taskDoneDay === today) return;
  if (taskDoneDay) {                                          // a new day: everything pending again
    taskDone = {};
    try { localStorage.setItem("tasks_done", "{}"); } catch (e) {}
  }
  setTaskDoneDay(today);
}

// Cached: the texts are only cleaned again when the fields of Setup change
// (live() asks for the current task twice a second; the bar is slow).
var taskSrcKey = null, taskSrcVal = [];
function taskSource(s) {                       // -> [text]
  var key = "";
  for (var k = 1; k <= 5; k++) key += String(s["task_" + k] || "") + "|";
  if (key === taskSrcKey) return taskSrcVal;
  var out = [];
  for (var i = 1; i <= 5; i++) {
    var t = asciiTitle(String(s["task_" + i] || "")).replace(/^\s+|\s+$/g, "");
    if (t) out.push(t);
  }
  taskSrcKey = key; taskSrcVal = out;
  return out;
}

function taskList(s) {                         // -> [{ text, done }], forgetting old done marks
  dailyTaskReset(s);
  var texts = taskSource(s), list = [], keep = {};
  for (var i = 0; i < texts.length; i++) {
    list.push({ text: texts[i], done: !!taskDone[texts[i]] });
    if (taskDone[texts[i]]) keep[texts[i]] = 1;
  }
  var stale = false;                           // a done mark of a task that is gone
  for (var dk in taskDone) if (!keep[dk]) { stale = true; break; }
  if (stale) { taskDone = keep; saveTaskDone(); }
  return list;
}

// The current task: the chosen one if still pending, otherwise the first pending
function currentTask(s) {
  var list = taskList(s), first = "";
  for (var i = 0; i < list.length; i++) {
    if (list[i].done) continue;
    if (list[i].text === taskCurrent) return taskCurrent;
    if (!first) first = list[i].text;
  }
  taskCurrent = first;
  return first;
}

// Wheel on the pomodoro screen: next / previous pending task
function stepTask(s, d) {
  var pend = [], list = taskList(s);
  for (var i = 0; i < list.length; i++) if (!list[i].done) pend.push(list[i].text);
  if (pend.length < 2) return false;
  var k = pend.indexOf(currentTask(s));
  taskCurrent = pend[((k + (d > 0 ? 1 : -1)) % pend.length + pend.length) % pend.length];
  return true;
}

// Menu > TASKS: one task per screen; wheel = move, OK = done / not done
function showTasks() {
  var s = lastSettingsObj || DEFAULTS, list = taskList(s);
  var els = [gradient("bg", 0, 0, 72, 16, withAlpha(PINK, 0x30), withAlpha(PINK, 0x06), 3)];
  if (!list.length) {
    els.push(text("t_head", "TASKS", 36, 3, PINK, "tiny"));
    els.push(text("t_title", "add them in Setup", 36, 11, WHITE, "small"));
  } else {
    taskSel = Math.max(0, Math.min(taskSel, list.length - 1));
    var t = list[taskSel], cur = !t.done && t.text === currentTask(s);
    els.push(text("t_head", t.done ? "DONE" : (cur ? "NOW" : "TODO"), 2, 3, t.done ? GREEN : (cur ? PINK : GREY), "tiny", "mid_left"));
    els.push(text("t_pos", (taskSel + 1) + "/" + list.length, 70, 3, GREY, "tiny", "mid_right"));
    els.push(scrollBox("t_title", t.text, 1, 11, t.done ? GREY : PINK, "small", "mid_left", 70));
  }
  return draw("tasks", els);
}

// Top-right row of the pomodoro: while working with a current task, the task in
// pink; for 5 s at the start of every minute, the state (FOCUS...) in its colour.
// live() switches it at the right second (lastPhaseRow keeps what it needs).
var lastPhaseRow = null;
function phaseRowElement(s, phase) {
  var task = phase.id === "work" ? currentTask(s) : "";
  var showState = !task || (secNow() % 60) < 5;
  lastPhaseRow = { s: s, phase: phase, task: task, showState: showState };
  return scrollIfLong(text("phase", showState ? label(s, PHASE_TEXT[phase.id]) : task, 60, 3,
                           showState ? PHASES[phase.id].color : PINK, "tiny"), 24);
}

// ---- water (menu > WATER and a reminder): glasses drunk today, a daily goal
// (Setup > Water) and, during working hours, a reminder after N minutes
// without a glass. OK on the reminder counts a glass. Starts from 0 every day.
var water = loadWater();             // { day, count, last: epoch of the last glass (0 = none) }
var waterUntil = 0;                  // reminder on screen until (second of the day)
var lastWaterReminder = 0;           // epoch of the last reminder
var WATER_COLOR = "#2050B0FF";       // deep blue: the light blue glass stands out on it

function loadWater() {
  try {
    var v = JSON.parse(localStorage.getItem("water") || "null");
    if (v && typeof v.count === "number") return v;
  } catch (e) {}
  return { day: 0, count: 0, last: 0 };
}
function saveWater() { try { localStorage.setItem("water", JSON.stringify(water)); } catch (e) {} }

function waterToday() {
  var n = nowApprox(), d = n ? Math.floor((n.epoch + (n.offset || 0)) / 86400) : 0;
  if (d && water.day !== d) { water = { day: d, count: 0, last: 0 }; saveWater(); }   // a new day
  return water;
}
function addWater(delta) {
  var w = waterToday(), n = nowApprox();
  w.count = Math.max(0, Math.min(99, w.count + delta));
  if (delta > 0 && n) w.last = n.epoch;
  saveWater();
}
function waterGoal(s) { return Math.max(1, +s.water_goal || 8); }
function waterSub(s) {
  var w = waterToday(), g = waterGoal(s);
  return [w.count + "/" + g + " GLASSES", w.count + "/" + g];
}

// Working hours only: every water_every minutes without a glass (counted from
// the last glass, the start of the day, the last reminder or when the app
// opened), until the goal
function checkWater(s, now, dayStartEpoch) {
  var every = (+s.water_every || 0) * 60, w = waterToday();
  if (!lastWaterReminder) lastWaterReminder = now.epoch;     // never right when the app opens
  if (every <= 0 || w.count >= waterGoal(s)) return;
  var since = Math.max(w.last || 0, dayStartEpoch, lastWaterReminder);
  if (now.epoch - since < every) return;
  lastWaterReminder = now.epoch;
  waterUntil = now.sec + 10;
  playSound(s.water_sound);
}

function showWaterAlert(s) {
  return alertCard("water_alert", { color: WATER_COLOR, title: "DRINK WATER", sub: waterSub(s),
                                    ic: alertIconLayout({ water_icon: "my_water" }, "water_alert", "water_icon") });
}

// Menu > WATER: glasses today on a chip that fills up towards the goal
function showWater() {
  var s = lastSettingsObj || DEFAULTS, w = waterToday(), goal = waterGoal(s), CHIP = 46, NONE = "#00000000";
  var fill = w.count > 0 ? chipFillElements(Math.max(2, Math.min(CHIP, Math.round(CHIP * w.count / goal))), CHIP, BLUE)
                         : [rect("chip_fill", 0, 0, 1, 1, NONE), rect("chip_body", 0, 0, 1, 1, NONE), rect("chip_erase", 0, 0, 1, 1, NONE)];
  var done = w.count >= goal;
  return draw("water", [
    gradient("chip_bg", 0, 0, CHIP, 16, withAlpha(BLUE, 0x60), withAlpha(BLUE, 0x18), 3)
  ].concat(fill, [
    rect("chip_shadow", 2, 15, CHIP - 4, 1, "#00000080"),
    text("big_shadow", String(w.count), 24, 9, "#000000B0", "extra_large"),
    text("big", String(w.count), 23, 8, WHITE, "extra_large"),
    text("tag", "WATER", 60, 3, BLUE, "tiny"),
    text("info1", "OF " + goal, 60, 8, GREY, "tiny"),
    text("info2", done ? "DONE!" : "OK +1", 60, 13, done ? GREEN : GREY, "tiny")
  ]));
}

// Wheel/buttons inside the menu redraw straight away from memory: no settings
// or time requests, and in the timer only the number is sent. Fast clicks are
// merged: while a drawing is on its way only the latest value is kept.
var fastBusy = false, fastDirty = false;
function fastRender() {
  if (fastBusy) { fastDirty = true; return; }
  fastBusy = true;
  var p;
  if (mode === "timer_set" && lastLayout === "timer_set") {
    var n = String(timerMin);
    p = post([text("big_shadow", n, 24, 9, "#000000B0", "extra_large"),
              text("big", n, 23, 8, WHITE, "extra_large")]).then(function () {}, function () {});
  } else if (mode === "timer_set") p = showTimerSet();
  else if (mode === "pomo_set") p = showPomoSet(lastSettingsObj);
  else if (mode === "menu") p = showMenu();
  else if (mode === "calendar") p = showCalendarView();
  else if (mode === "stopwatch") p = showStopwatch();
  else if (mode === "breathe") p = showBreathe();
  else if (mode === "days") p = showDays();
  else if (mode === "tasks") p = showTasks();
  else if (mode === "water") p = showWater();
  else if (mode === "world") p = showWorld();
  else { fastBusy = false; return tick(); }
  p.then(function () {
    fastBusy = false;
    if (fastDirty) { fastDirty = false; fastRender(); }
  });
}

function onInput(e) {
  var nowMs = Date.now();
  if (introActive()) {                                         // any button skips the intro
    if (e.action === "short" || e.key === "encoder") { introStage = -1; introShownMs = 0; tick(); }
    return;
  }
  if (alarmOn) {                                               // only the top button stops the alarm
    if (e.key === "start" && e.action === "short") { alarmOn = false; alarmVolumeOff(); return tick(); }
    return;
  }
  if (e.key === "encoder") {
    var d = (typeof e.delta === "number" && e.delta) ? e.delta : (e.action === "clockwise" ? 1 : -1);
    if (mode === "menu") {
      var n = menuItems().length;
      menuSel = ((menuSel + d) % n + n) % n;
    } else if (mode === "timer_set") {
      timerMin = stepTimer(timerMin, d);
    } else if (mode === "calendar") {
      calSel = Math.max(0, calSel + d);                         // clamped when drawing
    } else if (mode === "pomo_set") {
      if (pomoField === 0) pomoN = Math.max(1, Math.min(12, pomoN + d));
      else if (pomoField === 1) pomoWork = Math.min(120, stepTimer(pomoWork, d));
      else pomoBreak = Math.max(1, Math.min(30, pomoBreak + d));
    } else if (mode === "tasks") {
      taskSel = Math.max(0, taskSel + d);                       // clamped when drawing
    } else if (mode === "water") {
      addWater(d > 0 ? 1 : -1);                                 // the wheel corrects the count
    } else {
      // main screens: on the pomodoro, the wheel changes the current task
      if (lastLayout.indexOf("pomodoro") === 0 && lastSettingsObj && stepTask(lastSettingsObj, d)) {
        lastKey = "";
        return tick();
      }
      return;
    }
    modeUntil = nowMs + 20000;
    return fastRender();
  }
  if (e.action !== "short") return;
  if (mode === "main" && lastLayout === "water_alert" && waterUntil) {   // OK = I drank; any button closes it
    if (e.key === "ok") addWater(1);
    waterUntil = 0;
    return tick();
  }
  if (mode === "main" && lastLayout === "meeting" && meetUntil) {   // any button closes the meeting alert
    meetUntil = 0;
    return tick();
  }
  if (mode === "breathe") {                                    // any button closes it
    stopBreathe();
    mode = "main";
    return tick();
  }
  if (mode === "stopwatch") {                                  // its own buttons
    if (e.key === "start") {
      if (sw.running) { sw.accMs += nowMs - sw.startMs; sw.running = false; }
      else { sw.startMs = nowMs; sw.running = true; }
    } else if (e.key === "ok") {
      if (!sw.running) sw.accMs = 0;                            // reset when paused
    } else if (e.key === "back") {
      mode = "menu";
      modeUntil = nowMs + 20000;
    } else return;
    return fastRender();
  }
  // Buttons: OK and the top button (start) both CONFIRM inside the menus
  // (open the option, start the timer); Back goes back. On the normal screens
  // OK opens the menu and the top button the summary.
  var key = (e.key === "start" && mode !== "main") ? "ok" : e.key;
  if (key === "back") {
    if (mode === "main") return quit();
    if (mode === "pomo_set" && pomoField > 0) {             // previous step
      pomoField--;
      modeUntil = nowMs + 20000;
      return fastRender();
    }
    mode = (mode === "timer_set" || mode === "calendar" || mode === "pomo_set" ||
            mode === "days" || mode === "world" || mode === "tasks" || mode === "water") ? "menu" : "main";
  } else if (key === "ok") {
    if (mode === "main") { mode = "menu"; menuSel = 0; }
    else if (mode === "menu") {
      var ents = menuEntries(), id = ents[menuSel % ents.length].id;
      if (id === "timer") {
        if (timerEndMs) { timerEndMs = 0; mode = "main"; }      // STOP TIMER
        else mode = "timer_set";
      } else if (id === "pomo") {
        if (manual) { manual = null; lastPhase = ""; mode = "main"; }   // STOP POMO
        else { mode = "pomo_set"; pomoField = 0; }
      } else if (id === "chrono") { mode = "stopwatch"; }
      else if (id === "tasks") { mode = "tasks"; taskSel = 0; }
      else if (id === "water") { mode = "water"; }
      else if (id === "breathe") { mode = "breathe"; startBreathe(); }
      else if (id === "days") { mode = "days"; }
      else if (id === "world") { mode = "world"; }
      else if (id === "calendar") { mode = "calendar"; calSel = 0; }
      else { mode = "main"; summaryRequested = true; }          // SUMMARY
    } else if (mode === "water") {
      addWater(1);                                              // OK: one more glass
    } else if (mode === "tasks") {
      var tl = taskList(lastSettingsObj || DEFAULTS);           // OK: done / not done
      if (tl.length) {
        var tt = tl[Math.min(taskSel, tl.length - 1)].text;
        if (taskDone[tt]) delete taskDone[tt]; else taskDone[tt] = 1;
        saveTaskDone();
      }
    } else if (mode === "calendar" || mode === "days" || mode === "world") {
      mode = "menu";
    } else if (mode === "pomo_set" && pomoField < 2) {
      pomoField++;                                              // next step
    } else if (mode === "pomo_set") {
      var base = lastSettingsObj || DEFAULTS;
      manual = { startEpoch: lastNow ? lastNow.epoch + Math.round((nowMs - lastNowMs) / 1000) : Math.floor(nowMs / 1000),
                 n: pomoN, work: pomoWork, brk: pomoBreak };
      manual.len = manualLength(manualSettings(base), pomoN);
      saveNum("pomo_n", pomoN); saveNum("pomo_work", pomoWork); saveNum("pomo_break", pomoBreak);
      lastPhase = "break";                                      // -> "LET'S GO!" + sound on the first tick
      mode = "main";
    } else if (mode === "timer_set") {
      timerEndMs = nowMs + timerMin * 60000;
      alarmMin = timerMin;
      saveTimerMin(timerMin);
      mode = "main";
    }
  } else if (key === "start") {                                // normal screens: summary
    summaryRequested = true;
  } else return;
  modeUntil = nowMs + 20000;
  if (mode === "main") tick(); else fastRender();
}

// ------------------------------------------------------------ move reminders (free time)
// Outside working hours, inside the window [free_move_from, free_move_to),
// every free_move_every minutes (0 = off): the green stand-up alert + sound.
var lastMoveKey = "";
function moveDue(s, now) {
  var every = +s.free_move_every || 0;
  if (every <= 0) { lastMoveKey = ""; return false; }
  var from = timeToSec(s.free_move_from, DEFAULTS.free_move_from);
  var to = timeToSec(s.free_move_to, DEFAULTS.free_move_to);
  if (now.sec < from || now.sec >= to) return false;
  var slot = Math.floor((now.sec - from) / (every * 60));
  var key = dayOf(now.epoch + (now.offset || 0)) + ":" + slot + ":" + every;
  if (lastMoveKey === "") { lastMoveKey = key; return false; }   // app just opened: not now
  if (key === lastMoveKey) return false;
  lastMoveKey = key;
  return slot > 0;                                              // not right at the window start
}

// Alerts and sounds on the phase changes (not when the app opens: lastPhase is "")
// The phase is followed on every tick, before deciding what to draw: a break
// that starts while the summary, a menu or the intro is on screen still rings
// (and its alert shows as soon as the normal screens are back, if still on).
// Off hours, lastPhase is left to the day-end logic of tick().
function trackPhase(s, now, start, end, today) {
  if (manual) {
    if (manual.pausedAt !== undefined) return;                  // frozen during a meeting
    var t = now.epoch - manual.startEpoch;
    if (t >= 0 && t < manual.len) phaseEffects(phaseAt(t, manualSettings(s), manual.len), manualSettings(s), now);
    return;
  }
  if (today && now.sec >= start && now.sec < end) phaseEffects(phaseAt(now.sec - start, s, end - start), s, now);
}

function phaseEffects(phase, s, now) {
  var breakStarts = phase.id !== "work" && lastPhase === "work";
  var workStarts = phase.id === "work" && lastPhase !== "" && lastPhase !== "work";
  if (breakStarts) {
    if (s.stand_up_alert !== false) standUpUntil = now.sec + 15;
    playSound(s.break_sound);
  }
  if (workStarts) {
    if (s.focus_alert !== false) focusUntil = now.sec + 5;
    playSound(s.work_sound);
  }
  lastPhase = phase.id;
}

// ------------------------------------------------------------ main loop
// The bar is asked for its settings every 30 s and for the time every 60 s;
// in between, the last values are used and the clock runs on locally.
// (Asking for both every 5 s kept the bar busy and the countdown skipped.)
var SETTINGS_EVERY_MS = 30000, TIME_EVERY_MS = 60000;
var setCache = null, setCacheMs = 0, timeBase = null, timeBaseMs = 0;

function cachedSettings() {
  if (setCache && Date.now() - setCacheMs < SETTINGS_EVERY_MS) return Promise.resolve(setCache);
  return readSettings().then(function (st) {
    if (st !== DEFAULTS) { setCache = st; setCacheMs = Date.now(); }   // a failed read is retried next time
    return st;
  });
}

function cachedTime() {
  var age = Date.now() - timeBaseMs;
  if (timeBase && age >= 0 && age < TIME_EVERY_MS) {
    var epoch = timeBase.epoch + Math.floor(age / 1000);
    var local = epoch + timeBase.offset, dayNum = Math.floor(local / 86400);
    var w = (dayNum + 4) % 7;                                    // 1970-01-01 was a Thursday
    return Promise.resolve({ sec: local - dayNum * 86400, day: w === 0 ? 7 : w,
                             epoch: epoch, offset: timeBase.offset });
  }
  return readTime().then(function (t) { timeBase = t; timeBaseMs = Date.now(); return t; });
}

function tick() {
  Promise.all([cachedSettings(), cachedTime()]).then(function (r) {
    var s = r[0], now = r[1];
    lastNow = now;
    lastNowMs = Date.now();
    lastSettingsObj = s;
    refreshCalendar(s, now);                 // downloads the .ics when needed (async)
    var start = timeToSec(s.start, DEFAULTS.start);
    var end = timeToSec(s.end, DEFAULTS.end);
    var today = s[DAYS[now.day]] === true;
    applyLightSound(s, now, !!manual || (today && now.sec >= start && now.sec < end));
    trackPhase(s, now, start, end, today);     // alerts and sounds even behind another screen

    // Intro when the app opens (splash, then the pomodoro of the day)
    if (introActive()) {                     // intro running: it draws itself (renderIntro)
      if (!introShownMs) renderIntro();
      return;
    }

    // Timer ended: alarm until the top button is pressed (see alarmElements)
    if (timerEndMs && Date.now() >= timerEndMs) {
      timerEndMs = 0;
      alarmOn = true;
      alarmStartMs = Date.now();
      lastAlarmMs = 0;                                           // first sound right away
      alarmSound = s.timer_sound;
      alarmVolumeOn(s.timer_volume);
      mode = "main";
    }
    if (alarmOn) return showTimerAlert().then(function () { live(); });
    if (mode !== "main" && mode !== "stopwatch" && mode !== "breathe" && Date.now() > modeUntil) mode = "main";   // idle in the menu: back
    if (mode === "menu") return showMenu();
    if (mode === "timer_set") return showTimerSet();
    if (mode === "calendar") return showCalendarView();
    if (mode === "pomo_set") return showPomoSet(s);
    if (mode === "stopwatch") return showStopwatch();
    if (mode === "breathe") return showBreathe();
    if (mode === "days") return showDays();
    if (mode === "tasks") return showTasks();
    if (mode === "water") return showWater();
    if (mode === "world") return showWorld();

    // When the app opens or something changes in Setup: day summary for 5 s
    // (also with the top button, see main)
    var settingsKey = JSON.stringify(s);
    if (settingsKey !== lastSettings) {
      lastSettings = settingsKey;
      summaryUntil = now.sec + summarySecs(s, now);
    }
    if (summaryRequested) {
      summaryRequested = false;
      summaryUntil = (now.sec < summaryUntil) ? 0 : now.sec + summarySecs(s, now);   // 2nd press closes it
    }
    // Meeting alert (calendar): N min before and when it starts. Like the
    // break / back-to-work alerts, it wins over the summary.
    checkMeetings(s, now);
    if (meetInfo && now.sec < meetUntil) return showMeeting();

    var alertOn = now.sec < standUpUntil || now.sec < focusUntil;   // alerts win over the summary
    if (now.sec < summaryUntil && !alertOn) {
      var inWorkday = today && now.sec >= start && now.sec < end;
      return showSummary(s, start, end, inWorkday ? phaseAt(now.sec - start, s, end - start) : null, now);
    }

    // Manual pomodoro session: takes over until it ends
    if (manual) {
      // Meeting on: the manual session freezes (real pause) and resumes after it
      var mt0 = s.meeting_pause !== false ? currentMeeting(now) : null;
      if (mt0 && manual.pausedAt === undefined) manual.pausedAt = now.epoch;
      if (!mt0 && manual.pausedAt !== undefined) {
        manual.startEpoch += now.epoch - manual.pausedAt;          // shift by the meeting time
        delete manual.pausedAt;
      }
      if (mt0) return showInMeeting(mt0);
      var t = now.epoch - manual.startEpoch;
      if (t >= manual.len) {
        manualDoneSub = [manual.n + (manual.n === 1 ? " POMO - " : " POMOS - ") + (manual.n * manual.work) + " MIN",
                         (manual.n * manual.work) + " MIN"];
        manual = null;
        lastPhase = "";
        manualDoneUntil = now.sec + 5;
        playSound(s.end_sound);
      } else {
        var msx = manualSettings(s);
        var mp = phaseAt(Math.max(0, t), msx, manual.len);
        phaseEffects(mp, msx, now);
        if (now.sec < standUpUntil) return showStandUp(msx, breakSub(mp));
        if (now.sec < focusUntil) return showFocusAlert(msx, pomoSub(mp.n, manual.n));
        return showPomodoro(mp, msx, now, now.sec - t, now.sec - t + manual.len, manual.n);
      }
    }
    if (now.sec < manualDoneUntil) return showManualDone();

    if (!(today && now.sec >= start && now.sec < end)) {
      if (today && lastPhase !== "" && now.sec >= end && now.sec < end + 120) {
        if (!dayEndSounded) { dayEndSounded = true; playSound(s.end_sound); }
        return showOffHours(s, now, true, start, end);
      }
      lastPhase = "";
      if (moveDue(s, now)) {                     // free time: reminder to move
        standUpUntil = now.sec + 15;
        playSound(s.break_sound);
      }
      if (now.sec < standUpUntil && now.sec >= standUpUntil - 15) return showStandUp(s, "TIME TO MOVE");
      return showOffHours(s, now, false, start, end);
    }
    dayEndSounded = false;

    var phase = phaseAt(now.sec - start, s, end - start);
    phaseEffects(phase, s, now);

    if (now.sec < standUpUntil) return showStandUp(s, breakSub(phase));
    if (now.sec < focusUntil) return showFocusAlert(s, pomoSub(phase.n, countPomodoros(s, start, end).total));
    checkWater(s, now, now.epoch - (now.sec - start));
    if (now.sec < waterUntil) return showWaterAlert(s);
    return showPomodoro(phase, s, now, start, end);
  }).catch(function (e) {
    // An error must not freeze the screen: log it and force a full redraw
    // on the next tick.
    console.log("tick error: " + (e && e.message ? e.message : e));
    lastLayout = ""; lastKey = ""; animChip = null; pulseDot = null;
  });
}

// live() runs every 500 ms, but with a countdown on screen its calls are
// placed just after each change of second, so the digits never wait (or skip).
var liveStopped = false;
function liveDelay() {
  if (!timerInfo) return 500;
  var nowEpoch = timerInfo.base + (Date.now() - timerInfo.t0) / 1000;
  var frac = (timerInfo.end - nowEpoch) % 1;
  if (frac < 0) frac += 1;
  var toEdge = Math.round(frac * 1000) + 30;                    // just after the next second
  return toEdge > 530 ? toEdge - 500 : toEdge;
}
function liveLoop() {
  if (liveStopped) return;
  try { live(); } catch (e) { console.log("live error: " + (e && e.message ? e.message : e)); }
  var d = 500;
  try { d = liveDelay(); } catch (e2) {}
  liveTimer = setTimeout(liveLoop, Math.max(30, Math.min(530, d)));
}

function quit() {
  if (timer !== null) clearInterval(timer);
  liveStopped = true;
  if (liveTimer !== null && typeof clearTimeout === "function") clearTimeout(liveTimer);
  stopBreathe();
  timer = null; liveTimer = null; animChip = null; pulseDot = null; timerInfo = null;
  clearAll();
  if (unbind) unbind();
  unbind = null;
}

function main() {
  unbind = listen("input", onInput);
  introStage = 0;                                            // the intro starts at the first drawing
  tick();
  timer = setInterval(tick, 5000);
  liveLoop();
}

main();
