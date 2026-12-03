// Day-based chores and atomic star changes. Run: node days-stars-test.js shots-ds
const { chromium } = require("playwright"); const http=require("http"),fs=require("fs"),path=require("path"),assert=require("assert");
const root=path.resolve(__dirname,".."); const out=process.argv[2] || "shots-ds"; fs.mkdirSync(out,{recursive:true});
const srv=http.createServer((q,r)=>{const p=path.join(root,decodeURIComponent(q.url.split("?")[0]));r.writeHead(200,{"Content-Type":(p.endsWith(".js")?"text/javascript":p.endsWith(".svg")?"image/svg+xml":"text/html")+"; charset=utf-8"});fs.createReadStream(p).pipe(r);}).listen(8768,async()=>{
 const b=await chromium.launch(); const pg=await b.newPage({viewport:{width:1280,height:800}});
 const logs=[]; pg.on("console",m=>logs.push(m.text())); pg.on("pageerror",e=>logs.push("PAGEERROR "+e.message));
 const c=()=>pg.locator("skyfam-card"); const shot=async(n)=>{await pg.waitForTimeout(250); await pg.screenshot({path:`${out}/${n}.png`});};
 try {
  await pg.goto("http://localhost:8768/test/harness.html?view=chores"); await pg.waitForTimeout(500);
  // "Trash out" is set for two days that aren't today: hidden normally, shown dimmed in edit mode
  assert.equal(await c().locator(".chore:has-text('Trash out')").count(), 0, "off-day chore hidden");
  await c().locator("[data-act=chore-edit]").click(); await shot("1-edit-offday");
  assert.equal(await c().locator(".chore.offday:has-text('Trash out')").count(), 1, "off-day chore shown dimmed in edit mode");
  // edit it to run today too and check the saved description
  await c().locator(".chore:has-text('Trash out')").click(); await shot("2-form-days");
  const today = await pg.evaluate(() => new Date().getDay());
  await c().locator(`.modal label:has(input[name=day][value="${today}"]) span`).click();
  await c().locator("[data-act=chore-save]").click(); await pg.waitForTimeout(200);
  await c().locator("[data-act=chore-edit]").click(); await pg.waitForTimeout(200);
  assert.equal(await c().locator(".chore:not(.offday):has-text('Trash out')").count(), 1, "chore shows after adding today");
  const desc = logs.filter(l => l.startsWith("SERVICE todo update_item")).pop();
  assert.match(desc, /evening 3⭐ (sun|mon|tue|wed|thu|fri|sat)(,(sun|mon|tue|wed|thu|fri|sat)){2}"/, desc);
  // one-off chores: yesterday's is hidden, and shown dimmed with its date in edit mode
  assert.equal(await c().locator(".chore:has-text('Card for Grandma')").count(), 0, "past one-off hidden");
  await c().locator("[data-act=chore-edit]").click(); await pg.waitForTimeout(200);
  assert.equal(await c().locator(".chore.offday:has-text('Card for Grandma') .cd").count(), 1, "past one-off dimmed with date in edit mode");
  await c().locator("[data-act=chore-edit]").click(); await pg.waitForTimeout(200);
  // add a one-off for today: days picked first are dropped once One day is chosen
  await c().locator("[data-act=chore-add]").first().click();
  await c().locator('.modal [name=name]').fill("Water the plants");
  await c().locator(".modal [name=unit]").selectOption("w");
  await c().locator(`.modal label:has(input[name=day][value="${(today + 1) % 7}"]) span`).click();
  await c().locator(".modal label:has(input[name=kind][value=once]) span").click();
  await c().locator("[data-act=date-today]").click(); await shot("4-form-oneoff");
  await c().locator("[data-act=chore-save]").click(); await pg.waitForTimeout(200);
  const ymdToday = await pg.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; });
  const add = logs.filter(l => l.startsWith("SERVICE todo add_item")).pop();
  assert.ok(add.includes(`anytime 1⭐ ${ymdToday}"`), add);
  assert.ok(await c().locator(".chore:has-text('Water the plants')").count() >= 1, "today's one-off shows"); await shot("5-oneoff-today");
  // ticking a 3-star chore sends three increments, no set_value
  logs.length = 0;
  await c().locator(".chore:has-text('Trash out')").click(); await pg.waitForTimeout(300);
  assert.equal(logs.filter(l => l.startsWith("SERVICE counter increment")).length, 3, "3 increments");
  assert.equal(logs.filter(l => l.includes("set_value")).length, 0, "no set_value");
  // untick takes them back
  logs.length = 0;
  await c().locator(".chore:has-text('Trash out')").click(); await pg.waitForTimeout(300);
  assert.equal(logs.filter(l => l.startsWith("SERVICE counter decrement")).length, 3, "3 decrements");
  // redeeming a 5-star reward for Mia (12 stars) leaves 7
  await c().locator(".bank").first().click(); await c().locator("[data-act=redeem]").first().click();
  await c().locator("[data-act=confirm-yes]").click(); await pg.waitForTimeout(400);
  assert.match(await c().locator(".bank").first().innerText(), /⭐ 7/); await shot("3-after-redeem");
  // reassign Mia's "Unload silverware" to Leo: added to Leo first, then removed from Mia
  logs.length = 0;
  await c().locator("[data-act=chore-edit]").click(); await pg.waitForTimeout(200);
  await c().locator(".kid:has-text('Mia') .chore:has-text('Unload silverware')").click();
  await c().locator(".modal label:has(input[name=kid][value=Mia]) span").click();
  await c().locator(".modal label:has(input[name=kid][value=Leo]) span").click(); await shot("6-reassign");
  await c().locator("[data-act=chore-save]").click(); await pg.waitForTimeout(300);
  const svc = logs.filter(l => l.startsWith("SERVICE todo"));
  assert.ok(svc[0].startsWith("SERVICE todo add_item") && svc[0].includes("todo.leo_chores"), svc.join("\n"));
  assert.ok(svc[1].startsWith("SERVICE todo remove_item") && svc[1].includes("todo.mia_chores"), svc.join("\n"));
  assert.equal(await c().locator(".kid:has-text('Leo') .chore:has-text('Unload silverware')").count(), 1, "now Leo's");
  assert.equal(await c().locator(".kid:has-text('Mia') .chore:has-text('Unload silverware')").count(), 0, "gone from Mia");
  assert.ok(await c().locator(".toast").innerText().then(t => t.includes("moved to Leo")), "moved toast");
  await shot("7-reassigned");
  console.log("PASS");
 } catch (e) { console.log("FAIL", e.message); process.exitCode = 1; }
 const errs = logs.filter(l => l.startsWith("PAGEERROR")); if (errs.length) { console.log(errs.join("\n")); process.exitCode = 1; }
 await b.close(); srv.close();});
