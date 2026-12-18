// Issue #4: the card follows the HA profile's time zone ("Use server time zone"), language and 12/24h,
// even when the browser runs in UTC (a kiosk). Run: node locale-test.js
const { chromium } = require("playwright"); const http = require("http"), path = require("path");
const root = path.resolve(__dirname, "..");
const srv = http.createServer((q, r) => { const p = path.join(root, decodeURIComponent(q.url.split("?")[0])); r.writeHead(200, { "Content-Type": (p.endsWith(".js") ? "text/javascript" : p.endsWith(".svg") ? "image/svg+xml" : "text/html") + "; charset=utf-8" }); require("fs").createReadStream(p).pipe(r); }).listen(8781, async () => {
  const b = await chromium.launch();
  const ok = (cond, msg) => { console.log((cond ? "PASS " : "FAIL ") + msg); if (!cond) process.exitCode = 1; };
  // 03:30 UTC on Dec 18 is 22:30 on Dec 17 in New York
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, timezoneId: "UTC", locale: "en-US" });
  const pg = await ctx.newPage(); const logs = [];
  pg.on("console", (m) => logs.push(m.text())); pg.on("pageerror", (e) => logs.push("PAGEERROR " + e.message));
  await pg.clock.install({ time: new Date("2026-12-18T03:30:00Z") });
  await pg.goto("http://localhost:8781/test/harness.html"); await pg.waitForTimeout(600);
  const c = () => pg.locator("skyfam-card"), modal = () => c().locator(".modal");
  const setLocale = (locale) => pg.evaluate((locale) => {
    const k = window.card; window.paths = [];
    const api = async (m, p) => { window.paths.push(p); return p.includes("calendar.alex") ? [{ uid: "ny", summary: "Dinner", start: { dateTime: "2026-12-17T18:00:00-05:00" }, end: { dateTime: "2026-12-17T19:00:00-05:00" } }] : []; };
    k.hass = { ...k._hass, locale, config: { time_zone: "America/New_York" }, callApi: api };
  }, locale);
  const header = () => pg.evaluate(() => { const r = window.card.shadowRoot; return r.querySelector(".clock").textContent + " | " + r.querySelector(".when .date").textContent; });

  await setLocale({ language: "en-US", time_format: "24", time_zone: "server" }); await pg.waitForTimeout(500);
  const h = await header();
  ok(h === "22:30 | Thursday, December 17", "server zone + 24h header: " + h);
  const paths = await pg.evaluate(() => window.paths);
  ok(paths.length && paths.every((p) => p.includes("start=2026-12-17T05%3A00%3A00.000Z")), "calendar fetch starts at New York midnight: " + paths[0]);
  const ev = await pg.evaluate(() => { const e = Object.values(window.card._events).flatMap((x) => x.events || []).find((e) => e.uid === "ny"); return e && [e.start.getDate(), e.start.getHours()]; });
  ok(ev && ev[0] === 17 && ev[1] === 18, "event at 18:00 New York stays on Dec 17 at 18:00: " + ev);
  ok((await c().locator(".app").textContent()).includes("18:00"), "event time shows in 24h");

  await c().locator(".fab[data-act=add-event]").click(); await pg.waitForTimeout(200);
  ok((await modal().locator("[name=date]").inputValue()) === "2026-12-17", "new event defaults to New York's today");
  await modal().locator("[name=title]").fill("Swim");
  await modal().locator("[name=start]").fill("16:30"); await modal().locator("[name=end]").fill("17:30");
  await modal().locator("[name=repeat]").selectOption("DAILY");
  await modal().locator("[name=until]").fill("2026-12-31");
  await modal().locator("[data-act=save-event]").click(); await pg.waitForTimeout(400);
  const cr = logs.filter((l) => l.startsWith("WS ")).map((l) => JSON.parse(l.slice(3))).filter((m) => m.type === "calendar/event/create").pop();
  ok(cr && cr.event.dtstart === "2026-12-17T16:30:00-05:00", "new event carries New York's offset: " + (cr && cr.event.dtstart));
  ok(cr && /UNTIL=20270101T045959Z/.test(cr.event.rrule), "repeat until ends at New York midnight in UTC: " + (cr && cr.event.rrule));
  // spring-forward day: 03:30 is already daylight time (-04:00), which needs fromWall's second pass
  await c().locator(".fab[data-act=add-event]").click(); await pg.waitForTimeout(200);
  await modal().locator("[name=title]").fill("Early"); await modal().locator("[name=date]").fill("2026-03-08");
  await modal().locator("[name=start]").fill("03:30"); await modal().locator("[name=end]").fill("04:30");
  await modal().locator("[data-act=save-event]").click(); await pg.waitForTimeout(400);
  const dst = logs.filter((l) => l.startsWith("WS ")).map((l) => JSON.parse(l.slice(3))).filter((m) => m.type === "calendar/event/create").pop();
  ok(dst && dst.event.dtstart === "2026-03-08T03:30:00-04:00", "clock-change day gets the daylight offset: " + (dst && dst.event.dtstart));

  await setLocale({ language: "de-DE", time_format: "language", time_zone: "local" }); await pg.waitForTimeout(500);
  const h2 = await header();
  ok(h2 === "3:30 | Freitag, 18. Dezember", "local zone (UTC) + German header: " + h2);

  await setLocale({ language: "en-US", time_format: "12", time_zone: "server" }); await pg.waitForTimeout(500);
  const h3 = await header();
  ok(h3 === "10:30PM | Thursday, December 17", "12h header: " + h3);
  ok(!logs.some((l) => l.startsWith("PAGEERROR")), "no page errors " + logs.filter((l) => l.startsWith("PAGEERROR")).join(" "));
  await b.close(); srv.close();
});
