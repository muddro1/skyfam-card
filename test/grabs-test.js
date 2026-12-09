// Up-for-grabs pool and every-N-days/weeks chores. Run: node grabs-test.js shots-gr
const { chromium } = require("playwright"); const http = require("http"), fs = require("fs"), path = require("path");
const root = path.resolve(__dirname, ".."); const out = process.argv[2] || "shots-gr"; fs.mkdirSync(out, { recursive: true });
const srv = http.createServer((q, r) => { const p = path.join(root, decodeURIComponent(q.url.split("?")[0])); r.writeHead(200, { "Content-Type": (p.endsWith(".js") ? "text/javascript" : p.endsWith(".svg") ? "image/svg+xml" : "text/html") + "; charset=utf-8" }); fs.createReadStream(p).pipe(r); }).listen(8781, async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const logs = []; pg.on("console", (m) => logs.push(m.text())); pg.on("pageerror", (e) => logs.push("PAGEERROR " + e.message));
  const c = () => pg.locator("skyfam-card"); const modal = () => c().locator(".modal");
  const ok = (cond, msg) => { console.log((cond ? "PASS " : "FAIL ") + msg); if (!cond) process.exitCode = 1; };
  const svc = (s) => logs.filter((l) => l.startsWith("SERVICE todo " + s))
    .map((l) => ({ data: JSON.parse(l.slice(l.indexOf("{"), l.lastIndexOf(" {"))), target: JSON.parse(l.slice(l.lastIndexOf(" {") + 1)) }));
  const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const shot = async (n) => { await pg.waitForTimeout(250); await pg.screenshot({ path: `${out}/${n}.png` }); };
  await pg.goto("http://localhost:8781/test/harness.html?grabs=1&view=chores"); await pg.waitForTimeout(600);

  // every-N schedules: which days count as "today"
  const t = await pg.evaluate(() => {
    const k = window.card, now = new Date(), f = (n) => { const x = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n); return `${x.getFullYear()}${String(x.getMonth() + 1).padStart(2, "0")}${String(x.getDate()).padStart(2, "0")}`; };
    const on = (desc) => k._parseChore({ uid: "x", summary: "x", description: desc, status: "needs_action" }).today;
    const dn = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"], other = dn[(now.getDay() + 1) % 7];
    return {
      d0: on(`anytime every 2d ${f(0)}`), d2: on(`anytime every 2d ${f(-2)}`), d1: on(`anytime every 2d ${f(-1)}`), dFuture: on(`anytime every 2d ${f(2)}`),
      w0: on(`anytime every 2w ${f(-14)}`), w1: on(`anytime every 2w ${f(-7)}`), wFuture: on(`anytime every 2w ${f(14)}`),
      wDays: on(`anytime ${dn[now.getDay()]} every 2w ${f(-14)}`), wOtherDay: on(`anytime ${other} every 2w ${f(-14)}`),
      dashedDateWins: on(`anytime every 2d ${f(0)} 1999-01-01`),
      upper: on(`anytime Every  2W ${f(-14)}`), upperOff: on(`anytime EVERY 2w ${f(-7)}`),
      futureStart: on(`anytime every 1d ${f(1)}`),
      for3: on(`anytime every 1d ${f(-2)} for 3`), for2: on(`anytime every 1d ${f(-2)} for 2`),
      untilPast: on(`anytime every 1d ${f(-5)} until ${f(-1)}`), untilToday: on(`anytime every 1d ${f(-5)} until ${f(0)}`),
      all7: on(`anytime sun,mon,tue,wed,thu,fri,sat every 2w ${f(-14 - now.getDay())}`), // starts on a Sunday; before the fix only Sundays showed
    };
  });
  ok(t.d0 && t.d2 && !t.d1 && !t.dFuture, "every 2 days: start day and 2 days on, not in between or before the start " + JSON.stringify(t));
  ok(t.w0 && !t.w1 && !t.wFuture, "every 2 weeks: on-weeks only, nothing before the start");
  ok(t.wDays && !t.wOtherDay, "every 2 weeks with picked days uses those days");
  ok(!t.dashedDateWins, "a one-off date still wins over a repeat");
  ok(t.upper && !t.upperOff, "repeat is read in any case and with extra spaces");
  ok(!t.futureStart, "a repeat starting tomorrow doesn't show today");
  ok(t.for3 && !t.for2, "ends after N times: the 3rd day shows for 3, not for 2");
  ok(!t.untilPast && t.untilToday, "ends on a date: shows through that date, not after");
  ok(t.all7, "every 2 weeks with all 7 days ticked runs every day of the on-week");

  // weeks follow first_day: Monday-first, start Mon Dec 7 2026, every 2 weeks on Sun and Mon
  const wk = await b.newPage(); await wk.clock.install({ time: new Date(2026, 11, 1, 10) });
  await wk.goto("http://localhost:8781/test/harness.html"); await wk.waitForTimeout(600);
  const fdDays = [];
  for (let d = 6; d <= 28; d++) {
    await wk.clock.setFixedTime(new Date(2026, 11, d, 10));
    const on = await wk.evaluate(() => { const k = window.card; k._config = { ...k._config, first_day: 1 }; return k._parseChore({ uid: "x", summary: "x", description: "anytime sun,mon every 2w 20261207", status: "needs_action" }).today; });
    if (on) fdDays.push(d);
  }
  ok(fdDays.join() === "7,13,21,27", "Monday-first weeks: Dec 7, 13, 21, 27: " + fdDays.join());
  // monthly on the 31st skips months without one
  const mDays = [];
  for (const [y, mo, d] of [[2027, 0, 31], [2027, 1, 28], [2027, 2, 31], [2027, 3, 30], [2027, 4, 31], [2027, 4, 30]]) {
    await wk.clock.setFixedTime(new Date(y, mo, d, 10));
    if (await wk.evaluate(() => window.card._parseChore({ uid: "x", summary: "x", description: "anytime every 1m 20270131", status: "needs_action" }).today)) mDays.push(`${mo + 1}/${d}`);
  }
  ok(mDays.join() === "1/31,3/31,5/31", "monthly on the 31st: Jan, Mar, May only: " + mDays.join());
  await wk.close();

  // the pool column
  const pool = c().locator(".kid:has-text('Up for grabs')");
  ok((await pool.count()) === 1, "Up for grabs column shows when grabs_list is set");
  ok((await c().locator(".chores > .side > .kid:has-text('Up for grabs') + .owed").count()) === 1, "pool and Owed stack in one column, pool on top");
  ok((await pool.locator(".chore").count()) === 3 && (await pool.locator(".chore.done").count()) === 1, "pool shows open and taken chores");
  await shot("1-pool");

  await pool.locator(".chore:has-text('Walk the dog')").click(); await pg.waitForTimeout(200);
  ok((await modal().innerText()).includes("Who's doing"), "tapping a pool chore asks who");
  ok((await modal().locator("[data-act=grab-kid]").count()) === 2, "only kids with a chart are offered");
  await shot("2-who");
  await modal().locator("[data-act=grab-kid][data-p=Leo]").click(); await pg.waitForTimeout(400);
  const adds = svc("add_item").filter((x) => x.target.entity_id === "todo.leo_chores");
  ok(adds.length === 1 && adds[0].data.item === "🐶 Walk the dog" && adds[0].data.description === `afternoon 3⭐ ${today}`, "copy goes on Leo's chart as a one-off for today: " + JSON.stringify(adds[0] && adds[0].data));
  const ups = svc("update_item").filter((x) => x.target.entity_id === "todo.skyfam_grabs");
  ok(ups.length === 1 && ups[0].data.status === "completed", "pool chore marked taken");
  ok(logs.findIndex((l) => l.includes("todo.skyfam_grabs")) < logs.findIndex((l) => l.includes("add_item")), "pool is ticked before the kid's copy is added");
  ok((await c().locator(".kid:has-text('Leo') .chore:has-text('Walk the dog')").count()) === 1, "Leo sees it on his chart");
  await shot("3-grabbed");

  // un-claim: a done copy is refused, an open one comes off the kid's chart and the pool reopens
  const leoWalk = () => c().locator(".kid:has-text('Leo') .chore:has-text('Walk the dog')");
  await leoWalk().click(); await pg.waitForTimeout(300);
  await pool.locator(".chore:has-text('Walk the dog')").click(); await pg.waitForTimeout(200);
  ok((await modal().count()) === 0 && (await c().locator(".toast").innerText()).includes("Untick it"), "a taken chore that's already done can't be put back");
  await leoWalk().click(); await pg.waitForTimeout(300);
  await pool.locator(".chore:has-text('Walk the dog')").click(); await pg.waitForTimeout(200);
  ok((await modal().innerText()).includes("off Leo's chart"), "tapping a taken chore offers to put it back");
  // another tablet ticks Leo's copy while the question is open: Yes must keep it
  const tickLeo = (status) => pg.evaluate((status) => { const k = window.card, i = k._todos["todo.leo_chores"].find((x) => x.summary === "🐶 Walk the dog"); return k._hass.callService("todo", "update_item", { item: i.uid, status }, { entity_id: "todo.leo_chores" }); }, status);
  await tickLeo("completed"); await pg.waitForTimeout(200);
  await modal().locator("[data-act=confirm-yes]").click(); await pg.waitForTimeout(400);
  ok(!svc("remove_item").some((x) => x.target.entity_id === "todo.leo_chores") && (await leoWalk().count()) === 1 && (await c().locator(".toast").innerText()).includes("already did"), "a copy ticked while the question was open is kept");
  await tickLeo("needs_action"); await pg.waitForTimeout(200);
  // another tablet hands it from Leo to Mia while the question is open: Yes must not remove Mia's copy
  await pool.locator(".chore:has-text('Walk the dog')").click(); await pg.waitForTimeout(200);
  await pg.evaluate(async () => { const k = window.card, h = k._hass, i = k._todos["todo.leo_chores"].find((x) => x.summary === "🐶 Walk the dog");
    await h.callService("todo", "remove_item", { item: i.uid }, { entity_id: "todo.leo_chores" });
    await h.callService("todo", "add_item", { item: i.summary, description: i.description }, { entity_id: "todo.mia_chores" }); });
  await pg.waitForTimeout(200);
  await modal().locator("[data-act=confirm-yes]").click(); await pg.waitForTimeout(400);
  ok(!svc("remove_item").some((x) => x.target.entity_id === "todo.mia_chores") && (await c().locator(".toast").innerText()).includes("just changed"), "a copy that changed hands while the question was open is kept");
  await pool.locator(".chore:has-text('Walk the dog')").click(); await pg.waitForTimeout(200);
  ok((await modal().innerText()).includes("off Mia's chart"), "asking again names the new kid");
  await modal().locator("[data-act=confirm-yes]").click(); await pg.waitForTimeout(400);
  ok(svc("remove_item").some((x) => x.target.entity_id === "todo.mia_chores"), "Mia's copy is removed");
  ok(svc("update_item").filter((x) => x.data.item === "g1").pop().data.status === "needs_action", "pool chore reopened");
  ok((await c().locator(".kid:has-text('Leo') .chore:has-text('Walk the dog'), .kid:has-text('Mia') .chore:has-text('Walk the dog')").count()) === 0 && !(await pool.locator(".chore:has-text('Walk the dog')").getAttribute("class")).includes("done"), "back in the pool, on no kid's chart");
  // another tablet takes it while "Who's doing" is open: picking a kid says so and adds nothing
  const addsBefore = svc("add_item").length;
  await pool.locator(".chore:has-text('Walk the dog')").click(); await pg.waitForTimeout(200);
  await pg.evaluate(() => window.card._hass.callService("todo", "update_item", { item: "g1", status: "completed" }, { entity_id: "todo.skyfam_grabs" }));
  await pg.waitForTimeout(200);
  await modal().locator("[data-act=grab-kid][data-p=Leo]").click(); await pg.waitForTimeout(300);
  ok(svc("add_item").length === addsBefore && (await c().locator(".toast").innerText()).includes("was just taken"), "a chore taken on another tablet while picking says so");
  await pool.locator(".chore:has-text('Sweep the porch')").click(); await pg.waitForTimeout(200);
  ok(!(await modal().innerText()).includes("chart"), "a taken chore with no copy just reopens");
  await modal().locator("[data-act=close]").click(); await pg.waitForTimeout(200);

  // a failed add reopens the pool chore, so nobody holds it
  await pg.evaluate(() => {
    const k = window.card, h = window.__h = k._hass;
    k._hass = { ...h, callService: (d, s, data, t) => (s === "add_item" && t.entity_id === "todo.mia_chores" ? Promise.reject(new Error("offline")) : h.callService(d, s, data, t)) };
  });
  await pool.locator(".chore:has-text('Water plants')").click(); await pg.waitForTimeout(200);
  await modal().locator("[data-act=grab-kid][data-p=Mia]").click(); await pg.waitForTimeout(400);
  const g3 = svc("update_item").filter((x) => x.data.item === "g3").map((x) => x.data.status);
  ok(g3.join() === "completed,needs_action", "failed add puts the chore back in the pool: " + g3.join());
  ok((await pool.locator(".chore:has-text('Water plants')").getAttribute("class")).split(" ").indexOf("done") < 0, "pool shows it open again");
  await pg.evaluate(() => { const k = window.card; k._hass = window.__h; });

  // edit a pool chore through the calendar-style repeat form
  const saved = () => (svc("update_item").filter((x) => x.data.item === "g2" && x.data.description).pop() || { data: {} }).data.description;
  const open = async () => { await pool.locator(".chore:has-text('Sweep the porch')").click(); await pg.waitForTimeout(200); };
  await c().locator("[data-act=chore-edit]").click(); await pg.waitForTimeout(200);
  await open();
  ok((await modal().locator("[name=kid][value='Up for grabs']").isChecked()), "edit form has the pool as owner");
  ok(!(await modal().locator(".ev-days").isVisible()) && !(await modal().locator(".ev-once").isVisible()), "every day: no day picker, no one-off date");
  await modal().locator("[name=n]").fill("2"); await modal().locator("[name=unit]").selectOption("w");
  ok(await modal().locator(".ev-days").isVisible(), "weeks show Repeat on");
  await shot("4-form");
  await modal().locator("[data-act=chore-save]").click(); await pg.waitForTimeout(300);
  ok(saved() === `anytime 2⭐ every 2w ${today.replace(/-/g, "")}`, "saved every 2 weeks from today: " + saved());
  ok((await pool.locator(".cd").first().innerText()).startsWith("Every 2 weeks"), "edit mode shows the schedule");

  await open();
  ok((await modal().locator("[name=n]").inputValue()) === "2" && (await modal().locator("[name=unit]").inputValue()) === "w", "form reopens with the saved repeat");
  await modal().locator("[name=unit]").selectOption("d");
  ok(!(await modal().locator(".ev-days").isVisible()), "day picker hides for days");
  await modal().locator("label:has([name=end][value=after])").click(); await modal().locator("[name=count]").fill("5");
  await modal().locator("[data-act=chore-save]").click(); await pg.waitForTimeout(300);
  ok(saved() === `anytime 2⭐ every 2d ${today.replace(/-/g, "")} for 5`, "ends after 5 times: " + saved());

  await open();
  ok(await modal().locator("[name=end][value=after]").isChecked() && (await modal().locator("[name=count]").inputValue()) === "5", "end reopens as After 5");
  await modal().locator("label:has([name=end][value=on])").click(); await modal().locator("[name=until]").fill("2000-01-01");
  await modal().locator("[data-act=chore-save]").click(); await pg.waitForTimeout(300);
  ok((await modal().count()) === 1, "an end date before the start is refused");
  await modal().locator("label:has([name=kind][value=once])").click();
  ok(!(await modal().locator(".ev-rep").isVisible()) && (await modal().locator(".ev-once").isVisible()), "One day swaps the repeat for a date");
  await modal().locator("[data-act=date-today]").click();
  await modal().locator("[data-act=chore-save]").click(); await pg.waitForTimeout(300);
  ok(saved() === `anytime 2⭐ ${today}`, "one day saves just the date: " + saved());

  // every day starting tomorrow keeps its start (the short form would show it today)
  await open();
  await modal().locator("label:has([name=kind][value=repeat])").click();
  const tmr = await pg.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
  await modal().locator("[name=start]").fill(tmr);
  await modal().locator("[data-act=chore-save]").click(); await pg.waitForTimeout(300);
  ok(saved() === `anytime 2⭐ every 1d ${tmr.replace(/-/g, "")}`, "every day from tomorrow keeps the start: " + saved());

  ok(!logs.some((l) => l.startsWith("PAGEERROR")), "no page errors: " + logs.filter((l) => l.startsWith("PAGEERROR")).join(" | "));
  await b.close(); srv.close();
});
