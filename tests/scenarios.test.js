// The app running on the fake bar, as on the real one: a workday, the
// manual pomodoro, the timer alarm, the intro, tasks, icons and meetings.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createBar } = require("./harness");

const SEC = 1000, MIN = 60 * SEC;

// Records the screen every half second: [{ t (s), layout, texts }] when it changes
async function watch(bar, ms, describe) {
  const seen = [];
  let last = "";
  for (let done = 0; done < ms; done += 500) {
    await bar.advance(500);
    const d = describe(bar.screen());
    if (d && d !== last) { seen.push({ t: bar.elapsed(), at: bar.localTime(), what: d }); last = d; }
  }
  return seen;
}
const describeAlert = s => s.texts.msg ? s.layout + ": " + s.texts.msg + (s.texts.hint ? " | " + s.texts.hint : "") : s.layout;

test("workday: break and back-to-work alerts with their sounds", async () => {
  const bar = await createBar({ start: "2026-11-17T10:34:00" });     // Tuesday, 08:00-16:00
  await bar.skipIntro();
  const seen = await watch(bar, 7 * MIN, describeAlert);
  const alerts = seen.filter(s => /stand_up|focus_alert/.test(s.what)).map(s => s.at.slice(0, 5) + " " + s.what);
  assert.deepEqual(alerts, ["10:35 stand_up: STAND UP! | BREAK 5 MIN", "10:40 focus_alert: LET'S GO! | POMO 6/15"]);
  assert.deepEqual(bar.sounds.map(s => s.name), ["calendar_reminder_ends", "calendar_event_starts"]);
  assert.ok(seen.some(s => /^pomodoro/.test(s.what)), "back to the pomodoro screen after the alerts");
  assert.deepEqual(bar.logs, []);
});

test("manual pomodoro: 2 x 1/1 min = work, break, work, break, then DONE", async () => {
  const bar = await createBar({ start: "2026-11-17T18:00:00" });     // off hours
  await bar.skipIntro();
  bar.run('pomoN = 2; pomoWork = 1; pomoBreak = 1; mode = "pomo_set"; pomoField = 2;');
  await bar.press("ok");
  const seen = await watch(bar, 5 * MIN, describeAlert);
  const alerts = seen.filter(s => s.what.includes(":")).map(s => Math.round(s.t / 60) + "m " + s.what);
  assert.deepEqual(alerts.map(a => a.replace(/^\d+m /, "")), [
    "focus_alert: LET'S GO! | POMO 1/2", "stand_up: STAND UP! | BREAK 1 MIN",
    "focus_alert: LET'S GO! | POMO 2/2", "stand_up: STAND UP! | BREAK 1 MIN",
    "manual_done: POMODORO DONE | 2 POMOS - 2 MIN"]);
  assert.equal(bar.get("manual"), null);
});

test("timer alarm: its own volume, repeats, and your volume comes back", async () => {
  const bar = await createBar({ start: "2026-11-17T18:00:00", volume: 35, settings: { timer_volume: "80" } });
  await bar.skipIntro();
  bar.run("timerEndMs = Date.now() + 3000; alarmMin = 2;");
  await bar.advance(10 * SEC);
  assert.equal(bar.screen().texts.msg, "TIME'S UP!");
  assert.equal(bar.volume, 80);
  assert.ok(bar.sounds.length >= 3, "the alarm repeats every 3 s");
  assert.ok(bar.sounds[0].at >= bar.volumeLog[0].at, "the first sound already at the alarm volume");
  await bar.press("start");
  await bar.advance(SEC);
  assert.equal(bar.volume, 35);
  assert.notEqual(bar.screen().layout, "timer_alert");
});

test("timer alarm with 'Keep' does not touch the volume", async () => {
  const bar = await createBar({ start: "2026-11-17T18:00:00", volume: 35 });
  await bar.skipIntro();
  bar.run("timerEndMs = Date.now() + 1000; alarmMin = 1;");
  await bar.advance(8 * SEC);
  await bar.press("start");
  assert.deepEqual(bar.volumeLog, []);
});

test("intro: SHIFT HAPPENS, the welcome text and your day, then the summary", async () => {
  const bar = await createBar({ start: "2026-11-17T10:20:00", settings: { welcome_text: "HOLA" } });
  const seen = await watch(bar, 12 * SEC, s => s.texts.title || s.layout);
  const order = seen.map(s => s.what);
  assert.deepEqual(order.slice(0, 3), ["SHIFT HAPPENS", "HOLA", "intro_today"]);
  assert.equal(order[3], "summary");
});

test("tasks: the current one on the pomodoro, the wheel changes it", async () => {
  const bar = await createBar({ start: "2026-11-17T10:20:10", settings: { task_1: "Write report", task_2: "Review PRs" } });
  await bar.skipIntro();
  await bar.advance(10 * SEC);                                    // after the opening summary
  assert.equal(bar.screen().texts.phase, "Write report");
  await bar.turn(1);
  await bar.advance(SEC);
  assert.equal(bar.screen().texts.phase, "Review PRs");
});

test("habits: with 'Reset every day' the done marks clear at midnight", async () => {
  for (const daily of [true, false]) {
    const bar = await createBar({ start: "2026-11-17T23:58:00", settings: { task_1: "Water", tasks_daily: daily } });
    await bar.skipIntro();
    bar.run('taskDone["Water"] = 1; saveTaskDone();');
    await bar.advance(4 * MIN);                                    // 00:02 the next day
    const done = bar.call("taskList", bar.get("lastSettingsObj"))[0].done;
    assert.equal(done, !daily, daily ? "cleared" : "kept");
  }
});

test("alert icons: where you chose them, with shadows", async () => {
  const bar = await createBar({ start: "2026-11-17T10:34:50",
    settings: { stand_up_icon: "my_water", focus_alert_icon: "tomato", focus_alert_icon_pos: "both" } });
  await bar.skipIntro();
  await bar.advance(10 * SEC);                                    // 10:35:05, break alert
  assert.deepEqual(bar.screen().images, ["appmeta/img_water.png", "appmeta/sh_my_water.png"]);
  await bar.advance(5 * MIN - 3 * SEC);                           // 10:40:02, back-to-work alert (5 s)
  assert.deepEqual(bar.screen().images, ["appmeta/sh_tomato.png", "appmeta/sh_tomato.png",
                                         "shared/dt_tomato.image", "shared/dt_tomato.image"]);
});

test("if the bar rejects the shadows, the alert comes back with the icon only", async () => {
  const bar = await createBar({ start: "2026-11-17T10:34:50", settings: { stand_up_icon: "my_water" },
                                reject: body => body.includes("appmeta/sh_") });
  await bar.skipIntro();
  await bar.advance(12 * SEC);                                    // rejected at 10:35:00, redrawn at 10:35:05
  assert.equal(bar.screen().layout, "stand_up");
  assert.deepEqual(bar.screen().images, ["appmeta/img_water.png"]);
  assert.equal(bar.screen().texts.msg, "STAND UP!");
});

test("meeting alert before a calendar event", async () => {
  const ics = ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:m", "SUMMARY:Planning", "DTSTART:20261117T110000",
               "DTEND:20261117T113000", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const bar = await createBar({ start: "2026-11-17T10:50:00", ics: ics,
                                settings: { calendar_url: "https://example.test/cal.ics", meeting_alert_min: 5 } });
  await bar.skipIntro();
  const seen = await watch(bar, 7 * MIN, s => s.layout === "meeting" ? "meeting" : "");
  assert.equal(seen.length, 1);
  assert.equal(seen[0].at.slice(0, 5), "10:55");
  assert.ok(bar.sounds.some(s => s.name === "calendar_event_starts"));
});

test("load on the bar: few requests per minute on the pomodoro screen", async () => {
  const bar = await createBar({ start: "2026-11-17T10:20:00" });
  await bar.skipIntro();
  await bar.advance(MIN);
  const from = bar.now();
  await bar.advance(MIN);
  const reqs = bar.requests.filter(r => r.at >= from);
  const count = route => reqs.filter(r => r.route === route).length;
  assert.ok(count("display/draw") <= 70, "drawings: " + count("display/draw"));
  assert.ok(count("apps/settings") <= 2, "settings: " + count("apps/settings"));
  assert.ok(count("time") <= 1, "time: " + count("time"));
});

test("a break that starts while the summary is on screen still rings and shows", async () => {
  const bar = await createBar({ start: "2026-11-17T10:34:50" });
  await bar.skipIntro();                                         // 10:34:55, opening summary until 10:35:00+
  assert.equal(bar.screen().layout, "summary");
  await bar.advance(7 * SEC);                                    // 10:35:02
  assert.equal(bar.screen().layout, "stand_up");
  assert.deepEqual(bar.sounds.map(s => s.name), ["calendar_reminder_ends"]);
});

test("a break that starts while you are in the menu rings, without leaving the menu", async () => {
  const bar = await createBar({ start: "2026-11-17T10:34:45" });
  await bar.skipIntro();                                         // 10:34:50
  await bar.press("ok");                                         // opens the menu (closes itself after 20 s idle)
  await bar.advance(13 * SEC);                                   // 10:35:03
  assert.equal(bar.screen().layout, "menu");
  assert.deepEqual(bar.sounds.map(s => s.name), ["calendar_reminder_ends"]);
  await bar.press("back");                                       // back to the normal screens: the alert
  await bar.advance(SEC);
  assert.equal(bar.screen().layout, "stand_up");
});

test("water: the menu counts glasses (OK +1, wheel corrects)", async () => {
  const bar = await createBar({ start: "2026-11-17T18:00:00", settings: { water_goal: 3 } });
  await bar.skipIntro();
  await bar.press("ok");                                         // menu
  const items = bar.call("menuItems");
  bar.set("menuSel", [...items].findIndex(i => /^WATER/.test(i)));
  await bar.press("ok");                                         // WATER
  assert.equal(bar.screen().layout, "water");
  await bar.press("ok"); await bar.press("ok"); await bar.press("ok");
  await bar.turn(-1);
  await bar.advance(SEC);
  const t = bar.screen().texts;
  assert.deepEqual([t.big, t.info1, t.info2], ["2", "OF 3", "OK +1"]);
  await bar.press("ok");
  await bar.advance(SEC);
  assert.equal(bar.screen().texts.info2, "DONE!");
  assert.equal(JSON.parse(bar.store.water).count, 3, "saved on the bar");
});

test("water: reminder after N min without a glass; OK counts it", async () => {
  const bar = await createBar({ start: "2026-11-17T09:00:00", settings: { water_every: 30, water_goal: 8 } });
  await bar.skipIntro();
  await bar.advance(29 * MIN);                                   // 09:29:05
  assert.notEqual(bar.screen().layout, "water_alert", "not before 30 min");
  await bar.advance(70 * SEC);                                   // 09:30:15 (the reminder stays 10 s)
  const sc = bar.screen();
  assert.equal(sc.layout, "water_alert");
  assert.deepEqual([sc.texts.msg, sc.texts.hint], ["DRINK WATER", "0/8 GLASSES"]);
  assert.deepEqual(sc.images, ["appmeta/img_water.png", "appmeta/sh_my_water.png"]);
  assert.ok(bar.sounds.some(s => s.name === "volume_change"));
  await bar.press("ok");
  await bar.advance(SEC);
  assert.notEqual(bar.screen().layout, "water_alert");
  assert.equal(bar.call("waterToday").count, 1);
  await bar.advance(25 * MIN);                                   // counted again from that glass
  assert.notEqual(bar.screen().layout, "water_alert");
});

test("water: no reminders off hours, after the goal, or with 0; new day from zero", async () => {
  const off = await createBar({ start: "2026-11-17T18:00:00", settings: { water_every: 15 } });
  await off.skipIntro();
  await off.advance(40 * MIN);
  assert.ok(!off.sounds.length, "off hours");
  const goal = await createBar({ start: "2026-11-17T09:00:00", settings: { water_every: 15, water_goal: 1 } });
  await goal.skipIntro();
  goal.call("addWater", 1);
  await goal.advance(40 * MIN);
  assert.ok(!goal.sounds.some(s => s.name === "volume_change"), "goal reached");
  const zero = await createBar({ start: "2026-11-17T09:00:00", settings: { water_every: 0 } });
  await zero.skipIntro();
  await zero.advance(90 * MIN);
  assert.ok(!zero.sounds.some(s => s.name === "volume_change"), "0 = off");
  const night = await createBar({ start: "2026-11-17T23:59:00" });
  await night.skipIntro();
  night.call("addWater", 2);
  await night.advance(2 * MIN);
  assert.equal(night.call("waterToday").count, 0);
});

test("meeting alert: the event as the title, the time left below, then STARTS NOW", async () => {
  const ics = ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:m", "SUMMARY:Planning", "DTSTART:20261117T110000",
               "DTEND:20261117T113000", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const bar = await createBar({ start: "2026-11-17T10:54:00", ics: ics,
                                settings: { calendar_url: "https://example.test/cal.ics", meeting_alert_min: 5 } });
  await bar.skipIntro();
  await bar.advance(62 * SEC);                                   // 10:55:07
  let sc = bar.screen();
  assert.equal(sc.layout, "meeting");
  assert.equal(sc.texts.msg, "Planning");
  assert.match(sc.texts.hint, /^STARTS IN 4:5\d$/);
  assert.deepEqual(sc.images, ["shared/dt_dialog.image", "appmeta/sh_dialog.png"].sort());
  const before = sc.texts.hint;
  await bar.advance(3 * SEC);
  assert.notEqual(bar.screen().texts.hint, before, "the countdown moves every second");
  await bar.advance(5 * MIN - 12 * SEC);                         // 10:59:58
  const seen = await watch(bar, 10 * SEC, s => s.layout === "meeting" ? s.texts.hint : "");
  assert.ok(seen.some(x => x.what === "STARTS NOW" && x.at >= "11:00:00"), JSON.stringify(seen));
});

test("a meeting alert that comes while the summary is on screen still shows", async () => {
  const ics = ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:m", "SUMMARY:Team sync", "DTSTART:20261117T110000",
               "DTEND:20261117T113000", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  // with an event, the opening summary stays "Event text time" (60 s): 10:54:45 -> 10:55:45
  const bar = await createBar({ start: "2026-11-17T10:54:40", ics: ics,
                                settings: { calendar_url: "https://example.test/cal.ics", meeting_alert_min: 5 } });
  await bar.skipIntro();
  assert.equal(bar.screen().layout, "summary");
  await bar.advance(25 * SEC);                                   // 10:55:10
  assert.equal(bar.screen().layout, "meeting");
  assert.equal(bar.screen().texts.msg, "Team sync");
});
