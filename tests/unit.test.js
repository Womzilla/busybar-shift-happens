// Pure logic of the app: pomodoro schedule, manual sessions, text layout,
// settings, countdown, world clock and the calendar parser.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createBar } = require("./harness");

const MIN = 60;
// values made inside the fake bar come from another realm: compare them as plain JSON
const plain = v => JSON.parse(JSON.stringify(v));
const DEFAULT_POMO = { work_min: 25, break_min: 5, long_break_min: 15, long_break_every: 4, last_min_min: 10 };

test("pomodoro schedule (phaseAt)", async (t) => {
  const bar = await createBar();
  const dayLen = 8 * 60 * MIN;                                   // 08:00-16:00
  const at = m => bar.call("phaseAt", m * MIN, DEFAULT_POMO, dayLen);

  await t.test("starts with work, then a 5 min break", () => {
    assert.deepEqual([at(0).id, at(0).n, at(24).id, at(25).id, at(29).id, at(30).id],
                     ["work", 1, "work", "break", "break", "work"]);
  });
  await t.test("every 4th pomodoro is followed by a long break", () => {
    // 4 x 25 + 3 x 5 = 115 min: the long break runs 115-130
    assert.equal(at(115).id, "long_break");
    assert.equal(at(115).dur, 15 * MIN);
    assert.equal(at(130).id, "work");
    assert.equal(at(130).n, 5);
  });
  await t.test("an 8 h day has 15 pomodoros, the last one shortened", () => {
    const c = bar.call("countPomodoros", DEFAULT_POMO, 8 * 3600, 16 * 3600);
    assert.equal(c.total, 15);
  });
  await t.test("near the end, the last break runs to the end of the day", () => {
    const p = bar.call("phaseAt", dayLen - 3 * MIN, DEFAULT_POMO, dayLen);
    assert.notEqual(p.id, "work");
    assert.equal(p.start + p.dur, dayLen);
  });
});

test("manual pomodoro session", async (t) => {
  const bar = await createBar();
  bar.run("manual = { work: 1, brk: 1 };");
  const s = bar.call("manualSettings", Object.assign({}, DEFAULT_POMO));
  const len = bar.call("manualLength", s, 2);

  await t.test("2 pomodoros of 1/1 min last 4 min (every pomodoro has its break)", () => {
    assert.equal(len, 4 * MIN);
  });
  await t.test("phases: work, break, work, break (no end-of-day rule, no long break)", () => {
    const seq = [];
    for (let tt = 0; tt < len;) { const p = bar.call("phaseAt", tt, s, len); seq.push(p.id + " " + p.dur / MIN); tt = p.start + p.dur; }
    assert.deepEqual(seq, ["work 1", "break 1", "work 1", "break 1"]);
  });
  await t.test("5 pomodoros: all breaks the chosen length", () => {
    const len5 = bar.call("manualLength", s, 5);
    const ids = [];
    for (let tt = 0; tt < len5;) { const p = bar.call("phaseAt", tt, s, len5); ids.push(p.id); tt = p.start + p.dur; }
    assert.ok(!ids.includes("long_break"));
    assert.equal(ids.length, 10);
  });
});

test("text layout", async (t) => {
  const bar = await createBar();
  await t.test("real widths of the bar fonts", () => {
    assert.equal(bar.call("textWidth", "STAND UP!", "bold"), 58);
    assert.equal(bar.call("textWidth", "STAND UP!", "normal"), 49);
    assert.equal(bar.call("textWidth", "BREAK 5 MIN", "tiny"), 45);
  });
  await t.test("alert titles take the widest font that fits", () => {
    const font = (str, w) => bar.call("alertText", "m", str, 36, 8, "#FFFFFFFF", w).slice(-1)[0].font;
    assert.equal(font("STAND UP!", 68), "bold");
    assert.equal(font("STAND UP!", 53), "normal");
    assert.equal(font("POMODORO DONE", 68), "small");
  });
  await t.test("a title that does not fit scrolls, without shadow", () => {
    const els = bar.call("alertText", "m", "STRETCH YOUR LEGS NOW", 36, 8, "#FFFFFFFF", 68);
    assert.equal(els.length, 1);
    assert.equal(els[0].width, 68);
    assert.ok(els[0].scroll_rate > 0);
  });
  await t.test("emoji are removed from the texts; empty means the default", () => {
    assert.equal(bar.call("label", { stand_up_text: "☕ GO GO 🍅" }, "stand_up_text"), "GO GO");
    assert.equal(bar.call("label", { stand_up_text: "  " }, "stand_up_text"), "STAND UP!");
    assert.equal(bar.call("label", { stand_up_text: "A POR ELLO!" }, "stand_up_text"), "A POR ELLO!");
  });
  await t.test("short versions of the line below when there is little room", () => {
    assert.deepEqual(plain(bar.call("breakSub", { id: "break", dur: 300 })), ["BREAK 5 MIN", "5 MIN"]);
    assert.deepEqual(plain(bar.call("pomoSub", 3, 15)), ["POMO 3/15", "3/15"]);
  });
});

test("settings, countdown and world clock", async (t) => {
  const bar = await createBar();
  await t.test("settings are found by key in any group", () => {
    const flat = bar.call("flattenSettings", { a: { x: { value: 1 }, b: { y: { value: "z" } } }, w: 3 }, {});
    assert.deepEqual(JSON.parse(JSON.stringify(flat)), { x: 1, y: "z", w: 3 });
  });
  await t.test("countdown date: day 0 = off, day clamped to the month", () => {
    assert.equal(bar.call("countdownDate", { countdown_day: 0, countdown_month: "12", countdown_year: "2026" }), null);
    assert.deepEqual(JSON.parse(JSON.stringify(bar.call("countdownDate", { countdown_day: 31, countdown_month: "2", countdown_year: "2027" }))),
                     { d: 28, m: 2, y: 2027 });
  });
  await t.test("world clock offsets", () => {
    const off = v => bar.call("worldOffset", { world_offset: v });
    assert.equal(off("-05:00"), -5 * 3600);
    assert.equal(off("+5:30"), 5.5 * 3600);
    assert.equal(off("UTC+2"), 2 * 3600);
    assert.equal(off("nonsense"), null);
  });
});

test("calendar (.ics)", async (t) => {
  const ics = [
    "BEGIN:VCALENDAR",
    "BEGIN:VEVENT", "UID:a", "SUMMARY:Daily standup", "DTSTART:20261110T093000", "DTEND:20261110T094500",
    "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", "EXDATE:20261118T093000", "END:VEVENT",
    "BEGIN:VEVENT", "UID:b", "SUMMARY:Reunión con el equipo", "DTSTART:20261117T110000", "DTEND:20261117T120000", "END:VEVENT",
    "BEGIN:VEVENT", "UID:c", "SUMMARY:Holiday", "DTSTART;VALUE=DATE:20261119", "DTEND;VALUE=DATE:20261120", "END:VEVENT",
    "BEGIN:VEVENT", "UID:d", "SUMMARY:Old one", "DTSTART:20250101T100000", "DTEND:20250101T110000", "END:VEVENT",
    "END:VCALENDAR"].join("\r\n");
  const bar = await createBar({ start: "2026-11-17T08:00:00" });
  const day = s => Math.floor(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000);
  let done = false;
  bar.call("parseIcsAsync", ics, 3600, day("2026-11-17"), () => { done = true; });
  await bar.advance(2000);
  assert.ok(done, "the parser finishes (in batches)");
  const on = s => JSON.parse(JSON.stringify(bar.call("eventsOnDay", day(s))));

  await t.test("a weekly event on its days, with accents removed from the title", () => {
    const tue = on("2026-11-17");
    assert.deepEqual(tue.timed.map(e => e.title), ["Daily standup", "Reunion con el equipo"]);
    assert.equal(tue.timed[0].start, 9.5 * 3600);
  });
  await t.test("an excluded date (EXDATE) is skipped", () => {
    assert.deepEqual(on("2026-11-18").timed.map(e => e.title), []);
  });
  await t.test("all-day events and weekends", () => {
    assert.deepEqual(on("2026-11-19").allDay, ["Holiday"]);
    assert.deepEqual(on("2026-11-21").timed, []);
  });
});
