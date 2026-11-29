// What the bar would reject or could not run, checked before building:
// JerryScript limits, the firmware's settings.json rules, the manifest and the
// icon files, and that DEFAULTS (main.js) matches settings.json.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { createBar, SETTINGS, MAIN_JS, ROOT } = require("./harness");

// main.js without strings, comments and regular expressions (to look for syntax)
function codeOnly(src) {
  let out = "", i = 0, prev = "";
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === "/" && n === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (c === "/" && n === "*") { i = src.indexOf("*/", i + 2) + 2; continue; }
    if (c === '"' || c === "'" || c === "`") {
      const q = c; out += q === "`" ? "`" : '""'; i++;
      while (i < src.length && src[i] !== q) i += src[i] === "\\" ? 2 : 1;
      i++; prev = '"'; continue;
    }
    if (c === "/" && /[(,=:[!&|?{};+\-*%<>~^]|^$/.test(prev)) {        // a regex literal
      i++;
      let inClass = false;
      while (i < src.length && (src[i] !== "/" || inClass)) {
        if (src[i] === "\\") i++;
        else if (src[i] === "[") inClass = true;
        else if (src[i] === "]") inClass = false;
        i++;
      }
      i++;
      while (/[a-z]/.test(src[i] || "")) i++;
      out += "/r/"; prev = "/"; continue;
    }
    out += c;
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return out;
}

test("main.js runs on JerryScript (the bar)", async (t) => {
  const code = codeOnly(MAIN_JS);
  await t.test("plain ASCII (non-ASCII text written as \\u escapes)", () => {
    const bad = [...MAIN_JS].findIndex(ch => ch.charCodeAt(0) > 127);
    assert.equal(bad, -1, "non-ASCII character at " + bad);
  });
  await t.test("no String.prototype.substr (it does not exist on the bar)", () => {
    assert.doesNotMatch(code, /\.substr\s*\(/);
  });
  const FORBIDDEN = {
    "arrow functions": /=>/, "let/const": /\b(let|const)\s+[\w[{]/, "template strings": /`/,
    "classes": /\bclass\s+\w/, "async/await": /\b(async\s+function|await\s)/, "spread / rest": /\.\.\./,
    "modules": /\b(import|export)\s/,
  };
  for (const [what, re] of Object.entries(FORBIDDEN)) {
    await t.test("plain script syntax: no " + what, () => assert.doesNotMatch(code, re));
  }
  await t.test("the file parses", () => { new (require("vm").Script)(MAIN_JS); });
});

// The checks of the firmware (lib/js_app/js_app_settings.c) on settings.json
function firmwareProblems(settings) {
  const problems = [];
  if (settings.format_version !== 1) problems.push("format_version must be 1");
  function walk(fields, where, depth) {
    const keys = Object.keys(fields);
    if (!keys.length) problems.push(where + ": empty group");
    const seen = new Set();
    for (const k of keys) {
      const f = fields[k], p = where + "/" + k;
      if (!/^[a-z][a-z0-9_]*$/.test(k)) problems.push(p + ": invalid id");
      if (seen.has(k)) problems.push(p + ": duplicate id"); seen.add(k);
      if (typeof f.label !== "string") problems.push(p + ": no label");
      if ("description" in f && typeof f.description !== "string") problems.push(p + ": bad description");
      if (f.type === "group") {
        if (depth >= 4) problems.push(p + ": groups nested too deep (max 4)");
        walk(f.fields || {}, p, depth + 1);
      } else if (f.type === "string") {
        const min = f.min_length || 0, max = f.max_length === undefined ? 64 : f.max_length;
        if (max > 255 || min > max) problems.push(p + ": bad length limits");
        if (typeof f.default !== "string" || f.default.length < min || f.default.length > max) problems.push(p + ": default out of bounds");
      } else if (f.type === "integer") {
        if (!Number.isInteger(f.default)) problems.push(p + ": default not an integer");
        if ("min" in f && "max" in f && f.min > f.max) problems.push(p + ": min > max");
        if (("min" in f && f.default < f.min) || ("max" in f && f.default > f.max)) problems.push(p + ": default out of range");
      } else if (f.type === "enum") {
        const vals = (f.options || []).map(o => o.value);
        if (!vals.length || vals.length > 32) problems.push(p + ": 1-32 options");
        if (new Set(vals).size !== vals.length) problems.push(p + ": duplicate options");
        if ((f.options || []).some(o => typeof o.label !== "string" || typeof o.value !== "string")) problems.push(p + ": option without value/label");
        if (!vals.includes(f.default)) problems.push(p + ": default not among the options");
      } else if (f.type === "boolean") {
        if (typeof f.default !== "boolean") problems.push(p + ": default not a boolean");
      } else if (f.type === "time") {
        if (!/^\d\d:\d\d(:\d\d)?$/.test(f.default)) problems.push(p + ": bad time");
      } else problems.push(p + ": type " + f.type + " not used by this app");
    }
  }
  walk(settings.fields, "", 1);
  return problems;
}

function leaves(fields, out) {
  out = out || {};
  for (const k of Object.keys(fields)) {
    if (fields[k].type === "group") leaves(fields[k].fields, out); else out[k] = fields[k];
  }
  return out;
}

test("settings.json", async (t) => {
  await t.test("passes the firmware's checks", () => assert.deepEqual(firmwareProblems(SETTINGS), []));
  await t.test("the checker itself catches a bad file", () => {
    const bad = { format_version: 1, fields: { Bad: { type: "enum", label: "x", default: "z", options: [] } } };
    assert.equal(firmwareProblems(bad).length, 3);
  });
  await t.test("DEFAULTS in main.js has the same keys and values", async () => {
    const bar = await createBar();
    const defaults = JSON.parse(JSON.stringify(bar.get("DEFAULTS")));
    const fromJson = {};
    for (const [k, f] of Object.entries(leaves(SETTINGS.fields))) fromJson[k] = f.default;
    assert.deepEqual(defaults, fromJson);
  });
  await t.test("every setting key is unique in the whole file (the app reads them by key)", () => {
    const all = [];
    (function walk(fields) { for (const k of Object.keys(fields)) { all.push(k); if (fields[k].type === "group") walk(fields[k].fields); } })(SETTINGS.fields);
    assert.equal(new Set(all).size, all.length);
  });
});

test("package files", async (t) => {
  const manifestPath = path.join(ROOT, "src", "appmeta", "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  await t.test("manifest within the firmware limits", () => {
    assert.ok(fs.statSync(manifestPath).size <= 512, "manifest.json larger than 512 bytes");
    assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
    assert.ok(manifest.heap_size_kib >= 1 && manifest.heap_size_kib <= 512);
    assert.ok(MAIN_JS.includes('var APP_ID = "' + manifest.id + '"'), "APP_ID differs from the manifest id");
  });
  await t.test("every alert icon in Setup has its image and its shadow", () => {
    const missing = [];
    for (const key of ["stand_up_icon", "focus_alert_icon"]) {
      for (const o of leaves(SETTINGS.fields)[key].options) {
        if (o.value === "none") continue;
        const files = ["sh_" + o.value + ".png"];
        if (o.value.startsWith("my_")) files.push("img_" + o.value.slice(3) + ".png");
        for (const f of files) if (!fs.existsSync(path.join(ROOT, "src", "appmeta", f))) missing.push(f);
      }
    }
    assert.deepEqual(missing, []);
  });
  await t.test("font width tables cover printable ASCII", async () => {
    const bar = await createBar();
    const fw = JSON.parse(JSON.stringify(bar.get("FONT_W")));
    for (const [font, table] of Object.entries(fw)) assert.equal(table.length, 95, font);
  });
});
