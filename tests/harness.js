// A fake BUSY Bar for the tests: runs src/main.js in an isolated context with
// a controlled clock, fake timers and a fake HTTP API (screen, sounds, volume,
// settings, time, calendar). Like the real bar (JerryScript), there is no
// String.prototype.substr.
//
//   const bar = await createBar({ start: "2026-11-17T10:34:00", settings: {...} });
//   await bar.advance(60 * 1000);          // run the app for one minute
//   bar.screen()                            // what is on the display
//   await bar.press("start");               // buttons: ok, start, back
//   bar.get("lastLayout"), bar.call("phaseAt", ...)   // the app's own globals
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
// SHIFT_MAIN=<file> runs the tests on another build of the app (e.g. busy-cli's output)
const MAIN_PATH = process.env.SHIFT_MAIN || path.join(ROOT, "src", "main.js");
const MAIN_JS = fs.readFileSync(MAIN_PATH, "utf8");
const SETTINGS = JSON.parse(fs.readFileSync(path.join(ROOT, "src", "appmeta", "settings.json"), "utf8"));

// The settings as the bar sends them: nested by group, each leaf { value }
function settingsValues(overrides) {
  const o = overrides || {};
  function build(fields) {
    const out = {};
    for (const k of Object.keys(fields)) {
      const f = fields[k];
      out[k] = f.type === "group" ? build(f.fields) : { value: k in o ? o[k] : f.default };
    }
    return out;
  }
  return build(SETTINGS.fields);
}

function flush(times) {
  let p = Promise.resolve();
  for (let i = 0; i < (times || 6); i++) p = p.then(() => new Promise(r => setImmediate(r)));
  return p;
}

async function createBar(opts) {
  opts = opts || {};
  const offset = opts.offset || "+01:00";
  const offsetMin = (offset[0] === "-" ? -1 : 1) * (+offset.slice(1, 3) * 60 + +offset.slice(4, 6));
  const clock = { ms: Date.parse((opts.start || "2026-11-17T10:34:00") + offset) };
  const t0 = clock.ms;
  let settings = Object.assign({}, opts.settings);
  const timers = [];
  let seq = 0, input = null;

  const bar = {
    canvas: {}, draws: [], sounds: [], logs: [], requests: [],
    volume: opts.volume === undefined ? 50 : opts.volume, volumeLog: [], brightness: null,
    store: Object.assign({}, opts.localStorage),
    reject: opts.reject || null,           // (body) => true to answer 400 to a drawing
    ics: opts.ics || null,
    now() { return clock.ms; },
    elapsed() { return Math.round((clock.ms - t0) / 1000); },
    localTime() { return new Date(clock.ms + offsetMin * 60000).toISOString().slice(11, 19); },
    setSettings(o) { settings = Object.assign({}, settings, o); },
  };

  function respond(status, body) {
    return Promise.resolve({
      status: status,
      json: () => (typeof body === "string" ? JSON.parse(body) : body),
      text: () => Promise.resolve(typeof body === "string" ? body : JSON.stringify(body || {})),
    });
  }

  function fetch(url, o) {
    o = o || {};
    const method = o.method || "GET";
    const route = String(url).replace(/^http:\/\/localhost\/api\//, "").replace(/\?.*$/, "");
    bar.requests.push({ at: clock.ms, method: method, route: route });
    if (!/^https?:\/\/localhost\//.test(url)) {                     // calendar download
      return bar.ics ? respond(200, bar.ics) : respond(404, "not found");
    }
    if (route === "time") {
      const iso = new Date(clock.ms + offsetMin * 60000).toISOString().slice(0, 19) + offset;
      return respond(200, { timestamp: iso });
    }
    if (route === "apps/settings") return respond(200, { values: settingsValues(settings) });
    if (route === "display/draw") {
      if (method === "DELETE") {
        if (o.body) JSON.parse(o.body).element_ids.forEach(id => delete bar.canvas[id]);
        else bar.canvas = {};
        return respond(200, {});
      }
      if (bar.reject && bar.reject(o.body)) return respond(400, { error: "rejected" });
      const els = JSON.parse(o.body).elements;
      bar.draws.push({ at: clock.ms, elements: els });
      els.forEach(e => { bar.canvas[e.id] = e; });
      return respond(200, {});
    }
    if (route === "audio/play") {
      bar.sounds.push({ at: clock.ms, name: JSON.parse(o.body).stock_path.slice(7, -4) });
      return respond(200, {});
    }
    if (route === "audio/volume") {
      if (method === "POST") {
        bar.volume = +/volume=(\d+)/.exec(url)[1];
        bar.volumeLog.push({ at: clock.ms, volume: bar.volume });
        return respond(200, {});
      }
      return respond(200, { volume: bar.volume });
    }
    if (route === "display/brightness") {
      bar.brightness = /value=([^&]+)/.exec(url)[1];
      return respond(200, {});
    }
    return respond(404, { error: "unknown " + route });
  }

  function addTimer(fn, ms, every) {
    timers.push({ id: ++seq, due: clock.ms + Math.max(0, ms || 0), fn: fn, every: every, seq: seq });
    return seq;
  }
  function clearTimer(id) {
    const i = timers.findIndex(t => t.id === id);
    if (i >= 0) timers.splice(i, 1);
  }

  const sandbox = {
    fetch: fetch,
    listen: (name, fn) => { input = fn; return () => { input = null; }; },
    setTimeout: (fn, ms) => addTimer(fn, ms, 0),
    setInterval: (fn, ms) => addTimer(fn, ms, Math.max(1, ms)),
    clearTimeout: clearTimer,
    clearInterval: clearTimer,
    localStorage: {
      getItem: k => (k in bar.store ? bar.store[k] : null),
      setItem: (k, v) => { bar.store[k] = String(v); },
    },
    console: { log: m => bar.logs.push(String(m)) },
    __now: () => clock.ms,
  };
  const ctx = vm.createContext(sandbox);
  // the bar's clock, and no Annex B String.prototype.substr (as in JerryScript)
  vm.runInContext(
    "(function () { var R = Date;" +
    " function D() { var a = Array.prototype.slice.call(arguments);" +
    "  return a.length ? new (Function.prototype.bind.apply(R, [null].concat(a)))() : new R(__now()); }" +
    " D.now = function () { return __now(); }; D.UTC = R.UTC; D.parse = R.parse; D.prototype = R.prototype;" +
    " Date = D; })(); delete String.prototype.substr;", ctx);

  bar.get = name => vm.runInContext(name, ctx);
  bar.set = (name, value) => { ctx.__v = value; vm.runInContext(name + " = __v", ctx); };
  bar.call = (name, ...args) => ctx[name](...args);
  bar.run = code => vm.runInContext(code, ctx);

  // Moves the clock forward running every timer that falls due, in order
  bar.advance = async function (ms) {
    const target = clock.ms + ms;
    for (;;) {
      timers.sort((a, b) => a.due - b.due || a.seq - b.seq);
      const t = timers[0];
      if (!t || t.due > target) break;
      clock.ms = Math.max(clock.ms, t.due);
      if (t.every) t.due += t.every; else timers.shift();
      t.fn();
      await flush();
    }
    clock.ms = target;
    await flush();
  };
  bar.press = async function (key, action) {
    input({ key: key, action: action || "short" });
    await flush();
  };
  bar.turn = async function (delta) {
    input({ key: "encoder", action: delta > 0 ? "clockwise" : "counterclockwise", delta: delta });
    await flush();
  };
  // What is on the display: { layout, texts: { id: text }, images: [path], ids }
  bar.screen = function () {
    const texts = {}, images = [];
    for (const id of Object.keys(bar.canvas)) {
      const e = bar.canvas[id];
      if (e.type === "text") texts[id] = e.text;
      if (e.type === "image") images.push(e.path || e.stock_path);
    }
    let layout = null;
    try { layout = bar.get("lastLayout"); } catch (e) { /* minified build: internal names are renamed */ }
    return { layout: layout, texts: texts, images: images.sort(), ids: Object.keys(bar.canvas) };
  };
  bar.skipIntro = async function () {
    bar.run("introStage = -1; introShownMs = 0;");
    await bar.advance(5000);                                     // next tick draws the normal screen
  };

  // SHIFT_STRICT=1: as an ES module would run it (busy-cli builds the app as one)
  vm.runInContext((process.env.SHIFT_STRICT ? "\"use strict\";" + String.fromCharCode(10) : "") + MAIN_JS, ctx, { filename: "main.js" });
  await flush();
  return bar;
}

module.exports = { createBar, settingsValues, SETTINGS, MAIN_JS, MAIN_PATH, ROOT };
