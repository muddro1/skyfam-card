const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

async function run() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("http://skyfam.test/", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
    await page.goto("http://skyfam.test/");
    await page.addScriptTag({ path: path.join(__dirname, "../dist/skyfam-card.js") });
    await page.evaluate(() => {
      window.lifecycle = [];
      customElements.define("test-ha-card", class extends HTMLElement {
        set hass(hass) { this.dataset.light = hass.states["light.test"].state; }
        connectedCallback() {
          this.innerHTML = '<button data-act="view" data-v="week">Embedded action</button>';
          window.lifecycle.push(["mount", this.dataset.entity]);
        }
        disconnectedCallback() { window.lifecycle.push(["unmount", this.dataset.entity]); }
      });
      window.loadCardHelpers = async () => ({
        async createCardElement(config) {
          if (config.entity === "camera.slow") await new Promise((resolve) => { window.finishLoading = resolve; });
          if (config.entity === "camera.broken") throw new Error("broken card");
          const card = document.createElement("test-ha-card");
          card.dataset.entity = config.entity;
          return card;
        },
      });
      window.tabs = [
        { id: "cameras", label: "Cameras", icon: "mdi:cctv", card: { type: "picture-entity", entity: "camera.front" } },
        { id: "devices", label: "Home & lights", card: { type: "tile", entity: "light.test" } },
        { id: "slow", label: "Slow", card: { type: "picture-entity", entity: "camera.slow" } },
        { id: "broken", label: "Broken", card: { type: "picture-entity", entity: "camera.broken" } },
      ];
      window.config = { type: "custom:skyfam-card", people: [], default_view: "week", custom_tabs: window.tabs };
      window.card = document.createElement("skyfam-card");
      window.ha = { states: { "light.test": { state: "off" } } };
      window.card.setConfig(window.config);
      document.body.append(window.card);
      window.card.hass = window.ha;
    });
    const rail = page.locator("skyfam-card .rail");
    const nav = (id) => rail.locator(`[data-v="${id}"]`);
    const embedded = page.locator("skyfam-card test-ha-card");
    assert.deepEqual(await rail.getByRole("button").allTextContents(), [
      "🏠Today", "🧭Planner", "🗓️Week", "📅Month", "⭐Chores", "📝Lists", "▦Cameras", "▦Home & lights", "▦Slow", "▦Broken",
    ]);
    await page.evaluate(() => window.card.setConfig({ ...window.config, tabs: ["cameras", "week", "devices", "slow", "broken"] }));
    assert.deepEqual(await rail.getByRole("button").allTextContents(), ["▦Cameras", "🗓️Week", "▦Home & lights", "▦Slow", "▦Broken"]);
    await nav("cameras").click();
    await embedded.waitFor();
    assert.equal(await nav("cameras").getAttribute("aria-current"), "true");
    const colors = () => embedded.evaluate((el) => {
      const style = getComputedStyle(el);
      return [style.colorScheme, style.getPropertyValue("--ha-card-background").trim()];
    });
    assert.deepEqual(await colors(), ["light", "#fff"]);
    await page.locator("skyfam-card .themebtn").click();
    assert.deepEqual(await colors(), ["dark", "#232120"]);
    await page.evaluate(() => {
      window.card.hass = { ...window.ha, states: { "light.test": { state: "on" } } };
      window.card.setConfig({ ...window.config, title: "Updated" });
    });
    await embedded.getByRole("button").click();
    assert.equal(await embedded.getAttribute("data-light"), "on");
    assert.deepEqual(await page.evaluate(() => window.lifecycle), [["mount", "camera.front"]]);
    await nav("slow").click();
    await page.waitForFunction(() => window.finishLoading);
    await nav("devices").click();
    await page.evaluate(() => window.finishLoading());
    await embedded.waitFor();
    assert.equal(await embedded.getAttribute("data-entity"), "light.test");
    assert.deepEqual(await page.evaluate(() => window.lifecycle), [
      ["mount", "camera.front"], ["unmount", "camera.front"], ["mount", "light.test"],
    ]);
    await nav("broken").click();
    await page.getByRole("status").getByText("Could not load Broken: broken card").waitFor();
    await page.evaluate(() => window.card.setConfig({ ...window.config, default_view: "devices" }));
    await embedded.waitFor();
    await page.evaluate(() => { window.card.remove(); document.body.append(window.card); });
    await embedded.waitFor();
    assert.equal(await embedded.getAttribute("data-entity"), "light.test");
    await page.evaluate(() => window.card.setConfig({ ...window.config, custom_tabs: [] }));
    assert.equal(await nav("week").getAttribute("aria-current"), "true");
    assert.equal(await embedded.count(), 0);
    await assert.rejects(page.evaluate(() => window.card.setConfig({
      ...window.config, custom_tabs: [{ ...window.tabs[0], id: "challenges" }],
    })), /reserved or duplicate ID/);
    await assert.rejects(page.evaluate(() => window.card.setConfig({
      ...window.config, custom_tabs: [window.tabs[0], window.tabs[0]],
    })), /reserved or duplicate ID/);

    const editor = await page.evaluate(() => {
      if (!customElements.get("ha-form")) customElements.define("ha-form", class extends HTMLElement {});
      if (!customElements.get("ha-entity-picker")) customElements.define("ha-entity-picker", class extends HTMLElement {});
      const editor = document.createElement("skyfam-card-editor");
      editor.setConfig(window.config);
      document.body.append(editor);
      const form = editor.shadowRoot.querySelector('[data-slot="general"] ha-form');
      let updated;
      editor.addEventListener("config-changed", (event) => { updated = event.detail.config; });
      form.dispatchEvent(new CustomEvent("value-changed", {
        detail: { value: { ...form.data, default_view: "devices", tabs: ["devices", "week"] } },
      }));
      return { options: form.schema.find((item) => item.name === "tabs").selector.select.options, updated };
    });
    assert.ok(editor.options.some((option) => option.value === "devices" && option.label === "Home & lights"));
    assert.deepEqual(editor.updated.tabs, ["devices", "week"]);
    assert.equal(editor.updated.default_view, "devices");
    assert.deepEqual(editor.updated.custom_tabs, await page.evaluate(() => window.tabs));
    assert.deepEqual(errors, []);
    console.log("PASS custom tabs order, state, theme, lifecycle, errors and visual editor");
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
