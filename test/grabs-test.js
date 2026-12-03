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
      all7: on(`anytime sun,mon,tue,wed,thu,fri,sat every 2w ${f(-14 - now.getDay())}`), // starts on a Sunday; before the fix only Sundays showed
    };
  });
  ok(t.d0 && t.d2 && !t.d1 && !t.dFuture, "every 2 days: start day and 2 days on, not in between or before the start " + JSON.stringify(t));
  ok(t.w0 && !t.w1 && !t.wFuture, "every 2 weeks: on-weeks only, nothing before the start");
  ok(t.wDays && !t.wOtherDay, "every 2 weeks with picked days uses those days");
  ok(!t.dashedDateWins, "a one-off date still wins over a repeat");
  ok(t.upper && !t.upperOff, "repeat is read in any case and with extra spaces");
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
  await pool.locator(".chore:has-text('Sweep the porch')").click(); await pg.waitForTimeout(200);
  ok((await modal().count()) === 0, "a taken pool chore can't be grabbed again");
  await shot("3-grabbed");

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

  // edit a pool chore through the normal form, and save an every-2-weeks schedule
  await c().locator("[data-act=chore-edit]").click(); await pg.waitForTimeout(200);
  await pool.locator(".chore:has-text('Sweep the porch')").click(); await pg.waitForTimeout(200);
  ok((await modal().locator("[name=kid][value='Up for grabs']").isChecked()), "edit form has the pool as owner");
  await modal().locator("[name=every]").selectOption("2w");
  ok(await modal().locator("[name=start]").isVisible(), "start date shows for a repeat");
  await shot("4-form");
  await modal().locator("[data-act=chore-save]").click(); await pg.waitForTimeout(300);
  const ed = svc("update_item").filter((x) => x.target.entity_id === "todo.skyfam_grabs" && x.data.description);
  ok(ed.length === 1 && ed[0].data.description === `anytime 2⭐ every 2w ${today.replace(/-/g, "")}`, "saved every 2 weeks from today: " + (ed[0] && ed[0].data.description));
  ok((await pool.locator(".cd").first().innerText()).startsWith("Every 2 weeks"), "edit mode shows the schedule");

  // every 2 days hides the day picker
  await pool.locator(".chore:has-text('Sweep the porch')").click(); await pg.waitForTimeout(200);
  ok((await modal().locator("[name=every]").inputValue()) === "2w", "form reopens with the saved repeat");
  await modal().locator("[name=every]").selectOption("2d");
  ok(!(await modal().locator(".ev-days").isVisible()), "day picker hides for every N days");
  await modal().locator("[name=every]").selectOption("");
  await modal().locator("[name=date]").fill(today);
  await modal().locator("[name=every]").selectOption("2w");
  ok(!(await modal().locator(".ev-once").isVisible()), "one-off date hides when a repeat is picked");
  await modal().locator("[data-act=chore-save]").click(); await pg.waitForTimeout(300);
  const last = svc("update_item").filter((x) => x.data.item === "g2" && x.data.description).pop();
  ok(last && last.data.description.includes("every 2w") && !last.data.description.includes(today), "the repeat wins over a hidden date: " + (last && last.data.description));

  ok(!logs.some((l) => l.startsWith("PAGEERROR")), "no page errors: " + logs.filter((l) => l.startsWith("PAGEERROR")).join(" | "));
  await b.close(); srv.close();
});
