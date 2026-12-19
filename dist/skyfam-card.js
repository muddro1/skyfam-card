/* SkyFam: a Skylight-style family hub card for Home Assistant.
 * Calendar, chores, lists. Uses only native HA entities:
 *   calendar.*  (events via REST), todo.* (subscribe), counter.* (stars), weather.*, person.*
 * One file, no build step.
 */
const SKYFAM_VERSION = "0.14.0-beta.7";

const DAY_MS = 86400000;
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const CHORE_EMOJI = ["🛏️", "🪥", "👕", "🧺", "🍽️", "🥄", "🧸", "🧹", "🗑️", "🐶", "🌱", "📚", "🎒", "🚿", "🧼", "🎹", "🏀", "💧"];
const REWARD_EMOJI = ["📱", "🎮", "🎬", "🍕", "🍦", "🍪", "🧁", "🎁", "💵", "🛝", "🏊", "🎨", "📖", "🌙", "🚲", "🧸"];
const parseLocalDate = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
// Time zone, language and 12/24h from the user's HA profile (set by applyLocale). With "Use server time zone" the card's
// Dates are wall clocks: their local fields hold the time in TZ, so the date math needs no zone. Instants coming
// from HA go through toWall, instants sent to HA through fromWall.
// shortcut: a wall time that falls in the browser's own DST gap shifts an hour; kiosks run in UTC, which has none.
let TZ = null, LOCALE = [], HC; // HC: hourCycle, not hour12, which makes 24-hour en-US read 24:30 in older browsers
const tzFmts = {};
const toWall = (x) => {
  const d = new Date(x);
  if (!TZ || isNaN(d)) return d;
  const f = tzFmts[TZ] || (tzFmts[TZ] = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }));
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, +x.value]));
  return new Date(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, d.getUTCMilliseconds());
};
const wallNow = () => toWall(Date.now());
const utcFields = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
const fromWall = (d) => {
  if (!TZ) return d;
  const u = utcFields(d), off = (t) => utcFields(toWall(t)) - t;
  let t = u - off(u);
  t = u - off(t); // second pass: the offset can differ across a DST change
  return new Date(t);
};
const applyLocale = (hass) => {
  const l = hass.locale || {};
  let tz = (l.time_zone === "server" && hass.config && hass.config.time_zone) || null, lang = l.language || [];
  try { new Intl.DateTimeFormat(lang, { timeZone: tz || undefined }); } catch (e) { tz = null; lang = []; }
  TZ = tz; LOCALE = lang;
  HC = { 12: "h12", 24: "h23" }[l.time_format];
  if (l.time_format === "system") HC = new Intl.DateTimeFormat([], { hour: "numeric" }).resolvedOptions().hourCycle;
  return `${TZ}|${LOCALE}|${HC}`;
};

const WEATHER_ICON = {
  "clear-night": "🌙", cloudy: "☁️", exceptional: "⚠️", fog: "🌫️", hail: "🌨️", lightning: "🌩️",
  "lightning-rainy": "⛈️", partlycloudy: "⛅", pouring: "🌧️", rainy: "🌦️", snowy: "❄️",
  "snowy-rainy": "🌨️", sunny: "☀️", windy: "💨", "windy-variant": "💨",
};
const NAV = [
  { id: "today", label: "Today", mdi: "mdi:home-heart", emoji: "🏠" },
  { id: "planner", label: "Planner", mdi: "mdi:calendar-account", emoji: "🧭" },
  { id: "week", label: "Week", mdi: "mdi:calendar-week", emoji: "🗓️" },
  { id: "month", label: "Month", mdi: "mdi:calendar-month", emoji: "📅" },
  { id: "chores", label: "Chores", mdi: "mdi:star-circle", emoji: "⭐" },
  { id: "lists", label: "Lists", mdi: "mdi:format-list-checks", emoji: "📝" },
  { id: "challenges", label: "Challenges", mdi: "mdi:trophy", emoji: "🏆" },
];
const CHALLENGE_EMOJI = ["🛏️", "🌙", "🪥", "🥦", "📚", "🚽", "🧘", "🎹", "🏃", "🤫", "🙏", "💧"];
// icons: mdi shows these as Material Design Icons, for browsers with no emoji font (e.g. HAOS kiosk). Unlisted emoji stay as they are.
const ICON_RE = /mdi:[a-z0-9-]+|(?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*/gu;
const emoKey = (e) => e.replace(/[\uFE0F\u{1F3FB}-\u{1F3FF}]/gu, "");
const EMOJI_MDI = Object.fromEntries(Object.entries({
  "⭐": "star", "🌟": "star-shooting", "✨": "creation", "🎁": "gift", "🏆": "trophy", "✏️": "pencil", "🎉": "party-popper", "🎊": "party-popper", "↩": "undo",
  "🙌": "human-handsup", "🔗": "link", "📍": "map-marker", "🔁": "repeat", "📅": "calendar", "🗓️": "calendar-week", "🏠": "home", "🧭": "compass",
  "📝": "note-edit", "📌": "pin", "🔒": "lock", "🙂": "emoticon-happy-outline", "👎": "thumb-down", "⚠️": "alert", "🌡️": "thermometer",
  "☀️": "weather-sunny", "🌙": "weather-night", "🌓": "theme-light-dark", "🌇": "weather-sunset", "🌅": "weather-sunset-up", "☁️": "weather-cloudy",
  "🌫️": "weather-fog", "🌨️": "weather-snowy-rainy", "🌩️": "weather-lightning", "⛈️": "weather-lightning-rainy", "⛅": "weather-partly-cloudy",
  "🌧️": "weather-pouring", "🌦️": "weather-rainy", "❄️": "snowflake", "💨": "weather-windy",
  "🛏️": "bed", "🪥": "toothbrush", "👕": "tshirt-crew", "🧺": "basket", "🍽️": "silverware-fork-knife", "🥄": "silverware-spoon", "🧸": "teddy-bear",
  "🧹": "broom", "🗑️": "trash-can", "🐶": "dog", "🌱": "sprout", "📚": "bookshelf", "🎒": "bag-personal", "🚿": "shower-head", "🧼": "hand-wash",
  "🎹": "piano", "🏀": "basketball", "💧": "water", "🥦": "carrot", "🚽": "toilet", "🧘": "yoga", "🏃": "run", "🤫": "volume-off", "🙏": "hands-pray",
  "📱": "cellphone", "🎮": "gamepad-variant", "🎬": "movie-open", "🍕": "pizza", "🍦": "ice-cream", "🍪": "cookie", "🧁": "cupcake", "💵": "cash",
  "🛝": "slide", "🏊": "swim", "🎨": "palette", "📖": "book-open-page-variant", "🚲": "bicycle",
  "🦄": "unicorn", "🚀": "rocket-launch", "🦖": "google-downasaur", "🌈": "looks", "🍭": "candy", "🐱": "cat", "⚽": "soccer", "🎈": "balloon",
  "🐠": "fish", "🦋": "butterfly", "🍩": "cookie", "🐼": "panda", "🏎️": "car-sports",
}).map(([e, n]) => [emoKey(e), "mdi:" + n]));
// A to-do item's leading emoji or mdi: name is its icon
const EMOJI_RE = new RegExp(`^(${ICON_RE.source})\\s*`, "u");
const splitEmoji = (s) => { s = String(s || ""); const m = s.match(EMOJI_RE); return m ? [m[1], s.slice(m[0].length)] : ["", s]; };
// The sticker a day gets: picked from the date, so every screen shows the same one.
const STICKERS = ["⭐", "🌟", "🦄", "🚀", "🐶", "🦖", "🌈", "🍭", "🐱", "⚽", "🎈", "🐠", "🦋", "🍩", "🐼", "🏎️"];
const stickerFor = (date) => STICKERS[[...date].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 9973, 7) % STICKERS.length];
const THEMES = [
  { id: "light", label: "Light", icon: "☀️" },
  { id: "dark", label: "Dark", icon: "🌙" },
  { id: "auto", label: "Auto", icon: "🌓" },
  { id: "sun", label: "Sunset", icon: "🌇" },
];
const PERIODS = [
  { id: "morning", label: "Morning", icon: "🌅" },
  { id: "afternoon", label: "Afternoon", icon: "☀️" },
  { id: "evening", label: "Evening", icon: "🌙" },
  { id: "anytime", label: "Anytime", icon: "✨" },
];
// Day words a chore description can use ("mon,thu", "weekdays", "saturday"). None means every day.
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_WORDS = { weekdays: [1, 2, 3, 4, 5], weekday: [1, 2, 3, 4, 5], weekends: [0, 6], weekend: [0, 6], tues: [2], thur: [4], thurs: [4] };
["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].forEach((n, i) => { DAY_WORDS[n] = DAY_WORDS[DAYS[i]] = [i]; });
const parseDays = (text) => {
  const set = new Set((String(text || "").toLowerCase().match(/[a-z]+/g) || []).flatMap((w) => DAY_WORDS[w] || []));
  return set.size ? [...set].sort() : null;
};
// "every 2w 20261203", optionally ending "until 20270304" or "for 13" (times): every n days, weeks or months
// from a start date. No dashes in the dates, so the overnight reset (which deletes chores whose dashed dates
// are past) leaves them alone.
const ymd8 = (y, m, d) => new Date(+y, +m - 1, +d);
const parseEvery = (text) => {
  const m = String(text || "").match(/every\s+(\d+)\s*([dwm])\s+(\d{4})(\d{2})(\d{2})(?:\s+until\s+(\d{4})(\d{2})(\d{2})|\s+for\s+(\d+))?/i);
  if (!m || !(Number(m[1]) > 0)) return null;
  return { n: Number(m[1]), unit: m[2].toLowerCase(), start: ymd8(m[3], m[4], m[5]), until: m[6] ? ymd8(m[6], m[7], m[8]) : null, count: Number(m[9]) || 0 };
};
const to8 = (ds) => ds.replace(/-/g, "");
const dayDiff = (a, b) => Math.round((startOfDay(a) - startOfDay(b)) / DAY_MS);
// days: picked weekdays (weekly only); none picked means the start's weekday. fd: the card's first day of the week.
// Months repeat on the start's day of the month, skipping months without it (like calendars do).
const everyOn = (ev, days, day, fd) => {
  const n = dayDiff(day, ev.start);
  if (n < 0) return false;
  if (ev.unit === "d") return n % ev.n === 0;
  if (ev.unit === "m") return day.getDate() === ev.start.getDate() && ((day.getFullYear() - ev.start.getFullYear()) * 12 + day.getMonth() - ev.start.getMonth()) % ev.n === 0;
  const wk = (d) => addDays(d, -((d.getDay() - fd + 7) % 7));
  return (dayDiff(wk(day), wk(ev.start)) / 7) % ev.n === 0 && (days || [ev.start.getDay()]).includes(day.getDay());
};
const everyToday = (ev, days, now, fd = 0) => {
  if (!everyOn(ev, days, now, fd) || (ev.until && dayDiff(now, ev.until) > 0)) return false;
  if (!ev.count) return true;
  let k = 0; // shortcut: counts day by day from the start; fine for chores, slow only after decades
  for (let d = startOfDay(ev.start); dayDiff(now, d) >= 0 && k <= ev.count; d = addDays(d, 1)) if (everyOn(ev, days, d, fd)) k++;
  return k <= ev.count;
};
const UNITS = [{ v: "d", label: "day" }, { v: "w", label: "week" }, { v: "m", label: "month" }];
// Repeat rules (RFC 5545 RRULE) for new events, and a plain-words version for the event details
const RR_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const REPEATS = [{ v: "", label: "Doesn't repeat" }, { v: "DAILY", label: "Every day" }, { v: "WEEKLY", label: "Every week" }, { v: "WEEKLY2", label: "Every 2 weeks" }, { v: "MONTHLY", label: "Every month" }, { v: "YEARLY", label: "Every year" }];
const buildRrule = (f) => {
  if (!f.repeat) return "";
  const freq = f.repeat === "WEEKLY2" ? "WEEKLY" : f.repeat;
  let r = `FREQ=${freq}${f.repeat === "WEEKLY2" ? ";INTERVAL=2" : ""}`;
  if (freq === "WEEKLY" && f.days.length) r += `;BYDAY=${f.days.map((d) => RR_DAYS[d]).join(",")}`;
  // UNTIL is a date for all-day events, else UTC (RFC 5545 when DTSTART has a time zone)
  if (f.until) r += `;UNTIL=${f.allDay ? f.until.replace(/-/g, "") : fromWall(new Date(+parseLocalDate(f.until) + DAY_MS - 1000)).toISOString().replace(/[-:]|\.\d{3}/g, "")}`;
  return r;
};
const rruleText = (rr) => {
  const p = Object.fromEntries(String(rr).split(";").map((x) => x.split("=")));
  const unit = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" }[p.FREQ];
  if (!unit) return "Repeats";
  const n = Number(p.INTERVAL) || 1;
  let t = n > 1 ? `Every ${n} ${unit}s` : `Every ${unit}`;
  if (p.BYDAY) t += " on " + dayLabel(p.BYDAY.split(",").map((d) => RR_DAYS.indexOf(d.slice(-2))).filter((d) => d >= 0));
  if (p.UNTIL) {
    const u = p.UNTIL, d = u.endsWith("Z") ? toWall(Date.UTC(+u.slice(0, 4), +u.slice(4, 6) - 1, +u.slice(6, 8), +u.slice(9, 11), +u.slice(11, 13))) : new Date(+u.slice(0, 4), +u.slice(4, 6) - 1, +u.slice(6, 8));
    t += ` until ${d.toLocaleDateString(LOCALE, { month: "short", day: "numeric", year: "numeric" })}`;
  }
  return t;
};
// "2026-11-05", "16:30" -> "2026-11-05T16:30:00-05:00" in the time zone the card shows times in
const isoLocal = (ds, hm) => {
  const [h, m] = hm.split(":").map(Number), d = parseLocalDate(ds); d.setHours(h, m);
  const o = Math.round((utcFields(d) - fromWall(d)) / 60000);
  return `${ds}T${pad(h)}:${pad(m)}:00${o < 0 ? "-" : "+"}${pad(Math.floor(Math.abs(o) / 60))}:${pad(Math.abs(o) % 60)}`;
};
const CAL_DELETE = 2, CAL_UPDATE = 4; // calendar entity supported_features bits
const dayLabel = (days) => days.map((d) => DAYS[d][0].toUpperCase() + DAYS[d].slice(1)).join(", ");
// One-off chores carry dates ("2026-11-04") in the description and show only on those dates.
const parseDates = (text) => String(text || "").match(/\d{4}-\d{2}-\d{2}/g);
// "Every 2 weeks · Mon, Thu", or just the days for a plain weekly chore
const everyLabel = (c) => {
  const e = c.every, days = c.days ? dayLabel(c.days) : "";
  if (!e) return days;
  const u = UNITS.find((x) => x.v === e.unit).label;
  return `Every ${e.n > 1 ? `${e.n} ${u}s` : u}${e.unit === "w" ? ` · ${days || dayLabel([e.start.getDay()])}` : e.unit === "m" ? ` · day ${e.start.getDate()}` : ""}`
    + (e.until ? ` · until ${e.until.toLocaleDateString(LOCALE, { month: "short", day: "numeric", ...(e.until.getFullYear() !== wallNow().getFullYear() && { year: "numeric" }) })}` : e.count ? ` · ${e.count} times` : "");
};
const dateLabel = (dates) => dates.map((d) => parseLocalDate(d).toLocaleDateString(LOCALE, { month: "short", day: "numeric" })).join(", ");

// ha-form and ha-selector are lazy loaded by the frontend; asking a built-in card for its editor loads them
const loadHaForm = async () => {
  try { const c = await (await window.loadCardHelpers()).createCardElement({ type: "entities", entities: [] }); await c.constructor.getConfigElement(); }
  catch (e) { /* not inside Home Assistant */ }
};

class SkyFamCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._view = "today";
    this._anchor = startOfDay(wallNow()); // week/month anchor
    this._events = {}; // rangeKey -> {ts, events, loading}
    this._todos = {}; // entity -> items
    this._forecast = [];
    this._unsubs = [];
    this._hidden = new Set(this._load("hidden", []));
    this._showDone = new Set();
    this._modal = null;
    this._lastTouch = Date.now();
    this._sig = "";
    this._editChores = false;
    this._unlockedUntil = 0;
  }

  /* ---------- config ---------- */
  setConfig(config) {
    if (!config || !Array.isArray(config.people)) throw new Error("skyfam-card: 'people' list is required");
    const norm = (c, i, shared) => {
      const o = typeof c === "string" ? { entity: c } : { ...c };
      o.calendars = o.calendars || (o.entity ? [o.entity] : []);
      o.name = o.name || (o.entity || o.calendars[0] || `Calendar ${i + 1}`).split(".").pop().replace(/_/g, " ");
      o.color = o.color || ["#7c9cbf", "#c99a6b", "#9d7cbf", "#6bb3a0", "#bf7c8f", "#a0a86b"][i % 6];
      o.key = (shared ? "s:" : "p:") + o.name;
      o.shared = !!shared;
      return o;
    };
    this._config = {
      title: "",
      first_day: 0,
      idle_return_minutes: 3,
      theme: "light",
      rewards: [],
      lists: [],
      ...config,
    };
    this._people = config.people.map((p, i) => norm(p, i, false));
    // a shared entry with no calendar (left over from "Add shared calendar") has nothing to show or save to
    this._shared = (config.shared || []).map((p, i) => norm(p, i + this._people.length, true)).filter((o) => o.calendars.length);
    this._lists = (config.lists || []).map((l) => (typeof l === "string" ? { entity: l } : l));
    this._calOwners = {};
    [...this._people, ...this._shared].forEach((o) => o.calendars.forEach((c) => (this._calOwners[c] = o)));
    const home = this._home();
    if (home !== this._prevDefault) this._view = home;
    this._prevDefault = home;
    this._scrollNow = this._view === "planner";
    // live reconfigure (the visual editor calls setConfig on every change)
    const calSig = JSON.stringify(Object.keys(this._calOwners).sort());
    if (calSig !== this._calSig) { this._events = {}; this._calSig = calSig; }
    const subSig = JSON.stringify([this._todoEntities(), this._config.weather_entity || "", !!this._config.event_weather]);
    if (this._subSig && subSig !== this._subSig) this._teardown();
    this._subSig = subSig;
    this._sig = "";
    // the offset lives on the host element, so it can be set before the card is built; blank goes back to auto sizing
    const off = this._config.height_offset;
    if (off != null && off !== "") this.style.setProperty("--skyfam-offset", typeof off === "number" ? off + "px" : off);
    else if (this.isConnected) this._fit();
    if (this._hass) {
      if (!this._built) this._build();
      if (!this._subscribed) this._subscribe();
      this._render();
    }
  }

  _todoEntities() {
    return [...new Set([...this._lists.map((l) => l.entity), ...this._people.map((p) => p.chores), this._config.rewards_list, this._config.rewards_owed_list, this._config.challenges_list, this._config.grabs_list].filter(Boolean))];
  }
  _teardown() {
    this._unsubs.forEach((u) => { try { Promise.resolve(u).then((f) => f && f()).catch(() => {}); } catch (e) {} });
    this._unsubs = [];
    this._subscribed = false;
    clearTimeout(this._retryT);
    if (this._conn && this._conn.removeEventListener) this._conn.removeEventListener("ready", this._onReady);
    this._conn = null;
  }
  _resubscribe() { this._teardown(); this._subscribe(); }
  // a subscribe that fails (connection dropped or HA not ready) is never retried by HA, so retry it ourselves
  _retrySoon() { clearTimeout(this._retryT); this._retryT = setTimeout(() => this.isConnected && this._resubscribe(), 15000); }

  // HA sets this on cards shown in the card editor preview and in dashboard edit mode
  set preview(v) { this._preview = !!v; this.toggleAttribute("preview", this._preview); }
  get preview() { return !!this._preview; }

  static getConfigElement() { return document.createElement("skyfam-card-editor"); }

  getCardSize() { return 12; }
  getGridOptions() { return { columns: "full", rows: "auto" }; }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    const loc = applyLocale(hass);
    if (loc !== this._loc) { // the profile's zone or language changed: Dates made under the old one are stale
      this._loc = loc;
      this._anchor = startOfDay(wallNow());
      this._events = {};
      this._modal = null; // an open event holds old-zone times that Edit would save in the new zone
      this._sig = "";
    }
    if (!this._built) this._build();
    this._applyTheme();
    if (first || !this._subscribed) this._subscribe();
    const sig = this._stateSig();
    if (sig !== this._sig) {
      this._sig = sig;
      this._render();
    }
  }

  _themeMode() { return this._load("theme", null) || this._config.theme || "light"; }
  _isDark() {
    const m = this._themeMode();
    if (m === "dark") return true;
    if (m === "auto") return !!(this._hass && this._hass.themes && this._hass.themes.darkMode);
    if (m === "sun") { const s = this._hass && this._hass.states["sun.sun"]; return !!s && s.state === "below_horizon"; }
    return false;
  }
  _applyTheme() {
    const app = this.shadowRoot && this.shadowRoot.querySelector(".app");
    if (app) app.classList.toggle("dark", this._isDark());
  }

  _fit() {
    if (this._config && this._config.height_offset != null && this._config.height_offset !== "") return;
    const top = Math.max(0, Math.round(this.getBoundingClientRect().top + (window.scrollY || 0)));
    this.style.setProperty("--skyfam-offset", top + "px");
  }

  connectedCallback() {
    this._tick = setInterval(() => this._onTick(), 15000);
    this._onResize = () => requestAnimationFrame(() => this._fit());
    window.addEventListener("resize", this._onResize);
    setTimeout(this._onResize, 50); setTimeout(this._onResize, 800);
    if (this._hass && !this._subscribed) this._subscribe();
  }
  disconnectedCallback() {
    clearInterval(this._tick);
    window.removeEventListener("resize", this._onResize);
    this._teardown();
  }

  _stateSig() {
    const h = this._hass;
    const ids = [this._config.weather_entity, "sun.sun", ...this._people.map((p) => p.person), ...this._people.map((p) => p.stars)].filter(Boolean);
    return ids.map((id) => { const s = h.states[id]; return s ? s.state + (s.attributes.temperature ?? "") + (s.attributes.entity_picture || "") : "-"; }).join("|");
  }

  _load(k, d) { try { const v = localStorage.getItem("skyfam:" + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  _save(k, v) { try { localStorage.setItem("skyfam:" + k, JSON.stringify(v)); } catch (e) {} }

  /* ---------- data ---------- */
  _subscribe() {
    if (!this._hass || !this._hass.connection || !this.isConnected) return;
    this._subscribed = true;
    const conn = this._hass.connection;
    this._onReady = this._onReady || (() => this._resubscribe());
    if (conn.addEventListener) conn.addEventListener("ready", this._onReady); // fired on every websocket reconnect
    this._conn = conn;
    this._todos = {};
    this._forecast = [];
    this._hourly = [];
    this._todoEntities().forEach((entity) => {
      const u = conn.subscribeMessage((msg) => { this._todos[entity] = msg.items || []; this._render(); },
        { type: "todo/item/subscribe", entity_id: entity }).catch((e) => { console.warn("skyfam todo", entity, e); this._retrySoon(); });
      this._unsubs.push(u);
    });
    if (this._config.weather_entity) {
      const u = conn.subscribeMessage((msg) => { this._forecast = msg.forecast || []; this._render(); },
        { type: "weather/subscribe_forecast", forecast_type: "daily", entity_id: this._config.weather_entity }).catch(() => this._retrySoon());
      this._unsubs.push(u);
      if (this._config.event_weather) {
        const h = conn.subscribeMessage((msg) => { this._hourly = msg.forecast || []; this._render(); },
          { type: "weather/subscribe_forecast", forecast_type: "hourly", entity_id: this._config.weather_entity }).catch(() => this._retrySoon());
        this._unsubs.push(h);
      }
    }
  }

  // Forecast for an event: the hourly entry nearest its start (within 90 min), else that day's forecast.
  _evWeather(ev) {
    if (!this._config.event_weather) return null;
    const t = +fromWall(ev.start); // compare real instants: one conversion, not one per hourly entry
    let best = null;
    if (!ev.allDay) (this._hourly || []).forEach((f) => { const d = Math.abs(new Date(f.datetime) - t); if (d <= 5400000 && (!best || d < best.d)) best = { d, f }; });
    return best ? best.f : this._forecast.find((f) => sameDay(toWall(f.datetime), ev.start)) || null;
  }

  _range() {
    const today = startOfDay(wallNow());
    if (this._view === "planner") {
      const d = startOfDay(this._anchor);
      return [d, addDays(d, 1)];
    }
    if (this._view === "week") {
      const s = this._weekStart(this._anchor);
      return [s, addDays(s, 7)];
    }
    if (this._view === "month") {
      const first = new Date(this._anchor.getFullYear(), this._anchor.getMonth(), 1);
      const s = this._weekStart(first);
      const dim = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
      this._weeks = Math.ceil((Math.round((first - s) / DAY_MS) + dim) / 7);
      return [s, addDays(s, this._weeks * 7)];
    }
    return [today, addDays(today, 3)];
  }
  _weekStart(d) {
    const fd = Number(this._config.first_day) || 0;
    const diff = (d.getDay() - fd + 7) % 7;
    return addDays(startOfDay(d), -diff);
  }

  _eventsFor(start, end) {
    const key = ymd(start) + "_" + ymd(end);
    const c = this._events[key];
    const fresh = c && Date.now() - c.ts < 5 * 60000;
    if (!fresh && !(c && c.loading)) this._fetch(key, start, end);
    return c ? c.events : null;
  }

  async _fetch(key, start, end) {
    const prev = this._events[key], loc = this._loc;
    this._events[key] = { ts: prev ? prev.ts : 0, events: prev ? prev.events : null, loading: true };
    const cals = [...new Set([...this._people, ...this._shared].flatMap((o) => o.calendars))];
    const results = await Promise.all(cals.map((cal) =>
      this._hass.callApi("GET", `calendars/${cal}?start=${encodeURIComponent(fromWall(start).toISOString())}&end=${encodeURIComponent(fromWall(end).toISOString())}`)
        .then((evs) => evs.map((e) => this._normEvent(e, cal)))
        .catch((e) => { console.warn("skyfam calendar", cal, e); return []; })));
    if (loc !== this._loc) return; // the zone changed mid-fetch: this range and these Dates are stale
    const seen = new Set();
    const events = this._combine(results.flat().filter((e) => { const k = e.calendar + e.uid + e.start.getTime(); if (seen.has(k)) return false; seen.add(k); return true; }))
      .sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start));
    this._events[key] = { ts: Date.now(), events, loading: false };
    this._render();
  }

  _normEvent(e, cal) {
    const allDay = !!(e.start && e.start.date);
    const start = allDay ? parseLocalDate(e.start.date) : toWall(e.start.dateTime);
    const end = allDay ? parseLocalDate(e.end.date) : toWall(e.end.dateTime);
    let owner = this._calOwners[cal];
    let title = e.summary || "(no title)";
    // "[Ethan] - Wrestling" -> owner Ethan, title "Wrestling"
    const m = title.match(/^\s*\[([^\]]+)\]\s*[-–:]?\s*(.*)$/);
    if (m) {
      const p = this._people.find((x) => x.name.toLowerCase() === m[1].trim().toLowerCase());
      if (p) { owner = p; title = m[2] || title; }
    }
    return {
      uid: e.uid || e.summary, title, rawTitle: e.summary, start, end, allDay,
      location: e.location || "", description: e.description || "", recurrenceId: e.recurrence_id || "", rrule: e.rrule || "",
      calendar: cal, owner, owners: owner ? [owner] : [], color: owner ? owner.color : "#999",
    };
  }

  // The same event on two people's calendars (same title, times and location) shows once, in both colors.
  _combine(events) {
    const out = new Map();
    events.forEach((e) => {
      const k = [e.title.trim().toLowerCase(), +e.start, +e.end, e.allDay, e.location.trim().toLowerCase()].join("|");
      const m = out.get(k);
      if (m && !m.sources.some((x) => x.calendar === e.calendar)) {
        m.sources.push(e);
        if (e.owner && !m.owners.includes(e.owner)) m.owners.push(e.owner);
        if (!m.description) m.description = e.description;
      } else out.set(m ? k + "|" + e.calendar + e.uid : k, Object.assign(e, { sources: [e], owners: [...e.owners] }));
    });
    return [...out.values()];
  }

  _visible(events) {
    return (events || []).filter((e) => !e.owners.length || e.owners.some((o) => !this._hidden.has(o.key)));
  }
  _onDay(events, day) {
    const ds = startOfDay(day), de = addDays(ds, 1);
    return events.filter((e) => e.start < de && (e.end > ds || (+e.end === +e.start && e.start >= ds)));
  }

  /* ---------- actions ---------- */
  // Shows the error and passes it on, so callers can still undo or stop.
  _guard(p) { return p.catch((e) => { this._toast(`Couldn't save: ${e.message || e}`); throw e; }); }
  _svc(domain, service, data, target) { return this._guard(this._hass.callService(domain, service, data, target)); }

  _parseChore(item) {
    const d = `${item.description || ""} ${item.summary || ""}`;
    const sm = d.match(/(\d+)\s*⭐|⭐\s*(\d+)/);
    const stars = sm ? Number(sm[1] || sm[2]) : 0;
    const pm = (item.description || "").toLowerCase().match(/morning|afternoon|evening|night|anytime/);
    let period = pm ? pm[0] : "anytime";
    if (period === "night") period = "evening";
    let days = parseDays(item.description);
    const dates = parseDates(item.description);
    const every = dates ? null : parseEvery(item.description);
    if (days && days.length === 7 && !every) days = null; // all 7 days is every day
    const now = wallNow();
    const today = dates ? dates.includes(ymd(now)) : every ? everyToday(every, days, now, Number(this._config.first_day) || 0) : !days || days.includes(now.getDay());
    return { ...item, stars, period, days, dates, every, today, done: item.status === "completed" };
  }

  // A kid's chores, only today's unless all is true.
  _chores(p, all) {
    const items = (this._todos[p.chores] || []).map((i) => this._parseChore(i));
    return all ? items : items.filter((i) => i.today);
  }

  // Kids with a chore chart, plus the up-for-grabs pool as one more "owner" so the chore form can add to it.
  _choreOwners() {
    const kids = this._people.filter((x) => x.chores);
    const g = this._config.grabs_list;
    return g ? [...kids, { name: "Up for grabs", initials: "🙌", color: "#d9a400", chores: g, pool: true }] : kids;
  }

  // Puts a pool chore on a kid's chart for today only (a dated one-off, so the overnight reset removes it)
  // and ticks it off in the pool; the same reset reopens it there.
  async _grabChore(kid, uid) {
    const pool = this._config.grabs_list;
    const raw = (this._todos[pool] || []).find((i) => i.uid === uid);
    if (!raw || !kid.chores) return;
    if (raw.status === "completed") return this._toast(`${raw.summary} was just taken`);
    // taken before the first await so a second tap can't grab it too; the pool is ticked before the kid's
    // copy is added, and reopened if the add fails.
    // shortcut: best effort. Two tablets tapping in the same instant, a lost reply to the add, or a failed reopen
    // can still leave it wrong until the nightly reset; HA has no compare-and-set for to-do items.
    raw.status = "completed";
    this._render();
    try {
      await this._svc("todo", "update_item", { item: uid, status: "completed" }, { entity_id: pool });
      try { await this._svc("todo", "add_item", { item: raw.summary, description: this._grabDesc(raw) }, { entity_id: kid.chores }); }
      catch (e) { await this._hass.callService("todo", "update_item", { item: uid, status: "needs_action" }, { entity_id: pool }).catch(() => this._toast(`${raw.summary} is stuck as taken until tonight`)); throw e; }
    } catch (e) { raw.status = "needs_action"; this._render(); throw e; }
    this._toast(`${raw.summary} is ${kid.name}'s today ✓`);
  }

  // What a grabbed copy's description says: the pool chore's period and stars, dated today.
  _grabDesc(raw) { const c = this._parseChore(raw); return `${c.period}${c.stars ? ` ${c.stars}⭐` : ""} ${ymd(wallNow())}`; }

  // The kid who took a pool chore today and their copy of it, an open copy first.
  // shortcut: a parent-made one-off with the same name, period and stars today looks like a copy; rare.
  _grabCopy(raw) {
    const d = this._grabDesc(raw);
    const all = this._people.filter((x) => x.chores).flatMap((k) => (this._todos[k.chores] || []).filter((i) => i.summary === raw.summary && i.description === d).map((copy) => ({ kid: k, copy })));
    return all.find((g) => g.copy.status !== "completed") || all[0] || null;
  }

  // Undoes a grab: takes the copy off the kid's chart, then reopens the chore in the pool. No PIN, like grabbing.
  // shortcut: a failed reopen leaves it taken with no copy (tap again to reopen); two tablets un-grabbing at once,
  // or a pool chore renamed or given other stars or time of day after the grab, can still go wrong until the nightly reset.
  // was: the copy's uid when the question opened; if another tablet changed hands since, stop.
  async _ungrabChore(uid, was) {
    const pool = this._config.grabs_list;
    const raw = (this._todos[pool] || []).find((i) => i.uid === uid);
    if (!raw || raw.status !== "completed") return;
    const g = this._grabCopy(raw);
    // ticked on another screen while the confirm was open: its stars are paid, keep it
    if (g && g.copy.status === "completed") return this._toast(`${g.kid.name} already did ${raw.summary}. Untick it on ${g.kid.name}'s chart first`);
    if (was !== undefined && (g ? g.copy.uid : null) !== was) return this._toast(`${raw.summary} just changed. Have another look`);
    if (g) await this._svc("todo", "remove_item", { item: g.copy.uid }, { entity_id: g.kid.chores });
    await this._svc("todo", "update_item", { item: uid, status: "needs_action" }, { entity_id: pool });
    this._toast(`${raw.summary} is up for grabs again`);
  }

  // Adds delta stars with counter.increment/decrement, one step per call. Each step is atomic in HA,
  // so two screens changing stars at once can't overwrite each other (read-then-set_value could).
  // Decrement stops at the counter's minimum.
  async _addStars(entity, delta) {
    const st = this._hass.states[entity];
    if (!st || !delta) return;
    const step = Number(st.attributes.step) || 1;
    const n = Math.abs(delta) / step;
    // shortcut: odd step sizes or huge amounts fall back to the racy set_value; fine for a family card.
    if (!Number.isInteger(n) || n > 100) {
      return this._svc("counter", "set_value", { value: Math.max(0, (Number(st.state) || 0) + delta) }, { entity_id: entity });
    }
    const svc = delta > 0 ? "increment" : "decrement";
    await this._guard(Promise.all(Array.from({ length: n }, () => this._hass.callService("counter", svc, {}, { entity_id: entity }))));
  }

  async _toggleChore(person, uid) {
    const items = this._chores(person);
    const it = items.find((i) => i.uid === uid);
    if (!it) return;
    const toDone = !it.done;
    // optimistic
    const raw = this._todos[person.chores].find((i) => i.uid === uid);
    raw.status = toDone ? "completed" : "needs_action";
    this._render();
    // a failed save puts the tick back, so the next tap can't take away stars that were never given
    try { await this._svc("todo", "update_item", { item: uid, status: raw.status }, { entity_id: person.chores }); }
    catch (e) { raw.status = it.status; this._render(); throw e; }
    if (it.stars && person.stars) await this._addStars(person.stars, toDone ? it.stars : -it.stars);
    if (toDone) {
      const left = items.filter((i) => i.uid !== uid && !i.done).length;
      this._celebrate(left === 0 ? `🎉 ${person.name} finished everything!` : it.stars ? `Nice job! +${it.stars} ⭐` : "Nice job! ✓", left === 0);
    }
  }

  async _toggleTodo(entity, uid) {
    const raw = (this._todos[entity] || []).find((i) => i.uid === uid);
    if (!raw) return;
    const old = raw.status;
    raw.status = old === "completed" ? "needs_action" : "completed";
    this._render();
    try { await this._svc("todo", "update_item", { item: uid, status: raw.status }, { entity_id: entity }); }
    catch (e) { raw.status = old; this._render(); throw e; }
  }

  async _addTodo(entity, text) {
    if (!text.trim()) return;
    await this._svc("todo", "add_item", { item: text.trim() }, { entity_id: entity });
  }

  _ws(msg) { return this._guard(this._hass.callWS(msg)); }
  _addCal(o) { return o.add_calendar || o.calendars[0]; }
  _calFeatures(cal) { const st = this._hass.states[cal]; return st ? Number(st.attributes.supported_features) || 0 : 0; }
  // Edit / delete only when every calendar the event is on allows it, and none is marked read only
  _canChange(e) {
    const ok = (bit) => e.sources.every((x) => (this._calFeatures(x.calendar) & bit) && !(x.owner && x.owner.read_only));
    return { edit: ok(CAL_UPDATE), del: ok(CAL_DELETE) };
  }
  // Who a new event can be for. When editing, only owners whose new events go to the same calendar (moving between calendars isn't supported)
  _whoChoices(e) {
    const all = [...this._people, ...this._shared].filter((o) => !o.read_only);
    if (!e) return all;
    if (e.sources.length > 1) return e.owners;
    const same = all.filter((o) => this._addCal(o) === e.calendar);
    return e.owner && !same.includes(e.owner) ? [e.owner, ...same] : same;
  }
  // keepTag: the event already had a "[Name] - " tag, so saving keeps one even without prefix_titles
  _evData(f, owner, rrule, keepTag) {
    let summary = f.title.trim();
    if (owner && (owner.prefix_titles || keepTag) && !summary.startsWith("[")) summary = `[${owner.name}] - ${summary}`;
    const endDate = ymd(addDays(parseLocalDate(f.date), f.allDay ? Math.max(1, f.span + 1) : f.span));
    const ev = f.allDay ? { summary, dtstart: f.date, dtend: endDate } : { summary, dtstart: isoLocal(f.date, f.start), dtend: isoLocal(endDate, f.end) };
    if (f.location) ev.location = f.location;
    if (f.description) ev.description = f.description;
    if (rrule) ev.rrule = rrule;
    return ev;
  }
  _calChanged() { this._events = {}; this._render(); }

  // One event per calendar the chosen people add to; copies on different calendars then show as one event.
  // made: calendars already saved to, so a retry after a failure doesn't add them twice
  async _createEvent(f, made) {
    const owners = [...this._people, ...this._shared].filter((o) => f.who.includes(o.key));
    if (!owners.length || !f.title.trim()) { this._toast("Add a title and pick who it's for"); return false; }
    try {
      for (const owner of owners) {
        const cal = this._addCal(owner);
        if (made.has(cal)) continue;
        // the websocket API, unlike the calendar.create_event action, takes a repeat rule
        await this._ws({ type: "calendar/event/create", entity_id: cal, event: this._evData(f, owner, buildRrule(f)) });
        made.add(cal);
      }
    } finally { this._calChanged(); }
    return true;
  }

  // scope: undefined for a one-time event, "one" or "future" for a repeating one
  async _updateEvent(e, f, scope) {
    if (!f.title.trim()) { this._toast("Add a title"); return false; }
    const chosen = [...this._people, ...this._shared].find((o) => o.key === f.who[0]);
    try {
      for (const x of e.sources) {
        const owner = e.sources.length > 1 ? x.owner : chosen || x.owner;
        const rrule = scope === "one" ? "" : scope === "future" ? x.rrule : buildRrule(f);
        const msg = { type: "calendar/event/update", entity_id: x.calendar, uid: x.uid, event: this._evData(f, owner, rrule, x.rawTitle !== x.title) };
        if (scope) msg.recurrence_id = x.recurrenceId;
        if (scope === "future") msg.recurrence_range = "THISANDFUTURE";
        await this._ws(msg);
      }
    } finally { this._calChanged(); }
    return true;
  }

  async _deleteEvent(e, scope) {
    try {
      for (const x of e.sources) {
        const msg = { type: "calendar/event/delete", entity_id: x.calendar, uid: x.uid };
        if (scope) msg.recurrence_id = x.recurrenceId;
        if (scope === "future") msg.recurrence_range = "THISANDFUTURE";
        await this._ws(msg);
      }
    } finally { this._calChanged(); }
  }

  _rewards() {
    const ent = this._config.rewards_list;
    if (ent) {
      return (this._todos[ent] || []).map((i) => {
        const [icon, name] = splitEmoji(i.summary);
        const m = `${i.description || ""}`.match(/(\d+)/);
        return { uid: i.uid, icon: icon || "🎁", name: name || i.summary, cost: m ? Number(m[1]) : 0 };
      }).sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
    }
    return (this._config.rewards || []).map((r) => ({ ...r }));
  }

  // Redeemed rewards waiting to be given: "🍕 Pick dinner" / "Ethan · 10⭐ · redeemed Nov 3"
  _owed() {
    const ent = this._config.rewards_owed_list;
    if (!ent) return null;
    return (this._todos[ent] || []).map((i) => {
      const [icon, name] = splitEmoji(i.summary);
      const d = i.description || "";
      const kid = d.split("·")[0].trim();
      const m = d.match(/(\d+)\s*⭐/);
      const w = d.match(/redeemed\s+(.+)$/i);
      const person = this._people.find((x) => x.name.toLowerCase() === kid.toLowerCase());
      return { uid: i.uid, icon: icon || "🎁", name: name || i.summary, kid, person, cost: m ? Number(m[1]) : 0, when: w ? w[1].trim() : "", done: i.status === "completed" };
    });
  }

  _owedPanel() {
    const owed = this._owed();
    if (!owed) return "";
    const ent = this._config.rewards_owed_list;
    const open = owed.filter((o) => !o.done), given = owed.filter((o) => o.done);
    const row = (o) => `<div class="owed-row ${o.done ? "done" : ""}" style="--c:${o.person ? o.person.color : "var(--accent)"}">
      <span class="ri">${esc(o.icon)}</span><span class="on"><b>${esc(o.name)}</b><small><span class="kidtag">${esc(o.kid || "?")}</span>${o.cost ? ` · ${o.cost}⭐` : ""}${o.when ? ` · ${esc(o.when)}` : ""}</small></span>
      ${o.done ? `<button class="btn sm" data-act="owed-undo" data-uid="${esc(o.uid)}">Undo</button>`
        : `<button class="btn sm" data-act="owed-refund" data-uid="${esc(o.uid)}" title="Cancel and give the stars back">↩</button><button class="btn primary sm" data-act="owed-give" data-uid="${esc(o.uid)}">✓ Given</button>`}</div>`;
    const show = this._showDone.has(ent);
    return `<div class="owed card"><h2>🎁 Owed <span class="cnt">${open.length}</span></h2>
      <div class="owed-list">${open.map(row).join("") || `<div class="empty small">Nothing owed right now</div>`}</div>
      ${given.length ? `<button class="showdone" data-act="showdone" data-e="${esc(ent)}">${show ? "Hide" : "Show"} given (${given.length})</button>${show ? `<div class="owed-list">${given.map(row).join("")}</div>` : ""}` : ""}</div>`;
  }

  // Challenges: one item each on challenges_list. "🛏️ Sleep in your bed" / "Leo · goal 15 · prize 🧸 Lego set · stickers 2026-11-20 2026-11-21"
  // Stickers add up (a missed day costs nothing); at most one a day.
  _challenges() {
    return (this._todos[this._config.challenges_list] || []).map((i) => {
      const [icon, name] = splitEmoji(i.summary);
      const d = i.description || "";
      // read part by part, so a prize like "Unicorn stickers" can't be taken for the stickers part
      const parts = d.split("·").map((s) => s.trim());
      const seg = (k) => { const s = parts.find((x) => x.toLowerCase().startsWith(k + " ")); return s ? s.slice(k.length + 1).trim() : ""; };
      const kid = parts[0];
      const goal = Math.min(100, Math.max(1, Math.round(Number(seg("goal")) || 15))); // a hand-edited "goal 14.5" must not break the tab
      const person = this._people.find((x) => x.name.toLowerCase() === kid.toLowerCase());
      const stickers = [...new Set(parseDates(seg("stickers")) || [])].sort();
      const won = (parseDates(seg("won")) || [""])[0];
      return { uid: i.uid, raw: i, icon: icon || "⭐", name: name || i.summary, kid, person, goal, prize: seg("prize"), stickers, won };
    });
  }
  _chDesc(c, stickers) { return `${c.kid} · goal ${c.goal}${c.prize ? ` · prize ${c.prize}` : ""}${c.won ? ` · won ${c.won}` : ""}${stickers.length ? ` · stickers ${stickers.join(" ")}` : ""}`; }

  async _setStickers(c, stickers) {
    const old = c.raw.description;
    c.raw.description = this._chDesc(c, stickers); // optimistic, undone if the save fails
    this._render();
    try { await this._svc("todo", "update_item", { item: c.uid, description: c.raw.description }, { entity_id: this._config.challenges_list }); }
    catch (e) { c.raw.description = old; this._render(); throw e; }
  }

  async _addSticker(uid) {
    const c = this._challenges().find((x) => x.uid === uid);
    const today = ymd(wallNow());
    if (!c || c.stickers.includes(today) || c.won === today || c.stickers.length >= c.goal) return; // the day a prize is won doesn't also start the next round
    const stickers = [...c.stickers, today];
    await this._setStickers(c, stickers);
    if (stickers.length >= c.goal) return this._claim(c.uid);
    const left = c.goal - stickers.length;
    this._celebrate(`${stickerFor(today)} Sticker ${stickers.length} of ${c.goal}! ${left} to go`, false);
  }

  // Goal reached: the prize goes on the owed list (when there is one), then the challenge starts over.
  // Kept separate from the last sticker so a failed save can be retried with the Claim button.
  async _claim(uid) {
    if (this._claiming) return;
    const c = this._challenges().find((x) => x.uid === uid);
    if (!c || c.stickers.length < c.goal) return;
    this._claiming = true;
    try {
      const owed = this._config.rewards_owed_list, prize = c.prize || `${c.icon} ${c.name}`;
      // the name tells two challenges with the same prize apart; ⭐ and · are dropped so the owed list can't read it as a star cost or a new part
      const description = `${c.kid} · ${c.name.replace(/[⭐·]/g, "").replace(/\s+/g, " ").trim()} · redeemed ${wallNow().toLocaleDateString(LOCALE, { month: "short", day: "numeric" })}`;
      // a retry after the reset failed finds the prize already owed and doesn't add it twice
      const already = (this._todos[owed] || []).some((i) => i.status !== "completed" && i.summary === prize && i.description === description);
      if (owed && !already) await this._svc("todo", "add_item", { item: prize, description }, { entity_id: owed });
      c.won = ymd(wallNow());
      await this._setStickers(c, []);
      this._celebrate(`🏆 ${c.kid || "You"} did it! ${c.goal} stickers${c.prize ? `: ${c.prize}` : ""}${owed ? " is on the owed list" : ""}`, true);
    } finally { this._claiming = false; }
  }

  async _saveChallenge(f) {
    const name = f.name.trim(), kid = f.kid;
    if (!name) { this._toast("Give the challenge a name"); return false; }
    if (!kid) { this._toast("Pick who the challenge is for"); return false; }
    const old = f.uid && this._challenges().find((x) => x.uid === f.uid);
    const c = { kid, won: old && old.won, goal: Math.min(100, Math.max(1, Math.round(Number(f.goal) || 15))), prize: f.prize.trim().replace(/·/g, "-") };
    const summary = (f.emoji.trim() ? f.emoji.trim() + " " : "") + name;
    const ent = this._config.challenges_list;
    const description = this._chDesc(c, old ? old.stickers : []); // editing keeps the stickers earned so far
    if (old) await this._svc("todo", "update_item", { item: f.uid, rename: summary, description }, { entity_id: ent });
    else await this._svc("todo", "add_item", { item: summary, description }, { entity_id: ent });
    return true;
  }

  // Optional parent PIN (config parent_pin) guards editing; stays unlocked for 5 minutes.
  _gate(fn) {
    const pin = this._config.parent_pin;
    if (!pin || Date.now() < this._unlockedUntil) return fn();
    this._openModal({ type: "pin", then: fn, entered: "" });
  }

  async _saveChore(f) {
    const name = f.name.trim();
    if (!name) { this._toast("Give the chore a name"); return false; }
    const summary = (f.emoji.trim() ? f.emoji.trim() + " " : "") + name;
    // One day: just the date. Repeating: every 1 day / every 1 week on days with no end keep the plain
    // short form ("" / "mon,thu"); anything else gets an "every" rule.
    let rule = "";
    if (f.kind === "once") {
      if (!f.date) { this._toast("Pick the day"); return false; }
      rule = f.date;
    } else {
      const n = Math.max(1, parseInt(f.n) || 1), unit = ["d", "w", "m"].includes(f.unit) ? f.unit : "d", start = f.start || ymd(wallNow());
      const end = f.end === "on" ? f.until : f.end === "after" ? Math.max(1, parseInt(f.count) || 0) : "";
      if (f.end === "on" && (!f.until || f.until < start)) { this._toast("The end date can't be before the start"); return false; }
      const days = unit === "w" && f.days.length ? f.days : [];
      // the short form has no start date, so a future start needs the full rule
      if (n === 1 && !end && unit !== "m" && start <= ymd(wallNow())) rule = unit === "d" || days.length === 7 ? "" : (days.length ? days : [parseLocalDate(start).getDay()]).map((d) => DAYS[d]).join(",");
      else rule = [days.map((d) => DAYS[d]).join(","), `every ${n}${unit} ${to8(start)}`, f.end === "on" ? `until ${to8(f.until)}` : end ? `for ${end}` : ""].filter(Boolean).join(" ");
    }
    const description = f.period + (f.stars > 0 ? ` ${f.stars}⭐` : "") + (rule ? ` ${rule}` : "");
    const owners = this._choreOwners(), kids = owners.filter((x) => f.kids.includes(x.name));
    if (!kids.length) { this._toast("Pick who the chore is for"); return false; }
    // Editing keeps the item for its kid if still picked; other picked kids get a copy.
    // Reassigning adds the copies first, then removes the original, so a failed add loses nothing.
    const owner = f.uid && owners.find((x) => x.name === f.person);
    for (const p of kids) {
      if (p === owner) await this._svc("todo", "update_item", { item: f.uid, rename: summary, description }, { entity_id: p.chores });
      else await this._svc("todo", "add_item", { item: summary, description }, { entity_id: p.chores });
    }
    if (owner && !kids.includes(owner)) await this._svc("todo", "remove_item", { item: f.uid }, { entity_id: owner.chores });
    return true;
  }

  async _saveReward(f) {
    const ent = this._config.rewards_list;
    const name = f.name.trim();
    const cost = Math.max(1, Math.round(Number(f.cost) || 0));
    if (!name) { this._toast("Give the reward a name"); return false; }
    const summary = (f.emoji.trim() ? f.emoji.trim() + " " : "") + name;
    if (f.uid) await this._svc("todo", "update_item", { item: f.uid, rename: summary, description: `${cost}⭐` }, { entity_id: ent });
    else await this._svc("todo", "add_item", { item: summary, description: `${cost}⭐` }, { entity_id: ent });
    return true;
  }

  /* ---------- shell ---------- */
  _build() {
    this._built = true;
    this.shadowRoot.innerHTML = `<style>${SKYFAM_CSS}</style>
      <div class="app">
        <nav class="rail"></nav>
        <main class="main"><header class="top"></header><section class="body"></section></main>
        <button class="fab" data-act="add-event" title="Add event">＋</button>
        <div class="modal-host"></div><div class="toast"></div><div class="confetti"></div>
      </div>`;
    const root = this.shadowRoot;
    if (this._listening) return;
    this._listening = true;
    root.addEventListener("click", (e) => this._onClick(e));
    root.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target.dataset && e.target.dataset.add) {
        const t = e.target, v = t.value; t.value = "";
        this._addTodo(t.dataset.add, v).catch(() => { if (!t.value) t.value = v; });
      }
    });
    root.addEventListener("pointerdown", () => (this._lastTouch = Date.now()), { passive: true });
    root.addEventListener("input", () => (this._lastTouch = Date.now())); // on-screen keyboards send no pointer events
    root.addEventListener("pointerdown", (e) => this._dragStart(e));
    new MutationObserver((ms) => this._iconify(ms.flatMap((m) => [...m.addedNodes]))).observe(root, { childList: true, subtree: true });
  }

  // Swaps mdi:names in the card's text for icons, and with icons: mdi known emoji too. The data keeps what was typed.
  _iconify(nodes) {
    if (!customElements.get("ha-icon")) return;
    const mdi = this._config.icons === "mdi", texts = [];
    for (const n of nodes) {
      if (n.nodeType === 3) { texts.push(n); continue; }
      const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) texts.push(w.currentNode);
    }
    for (const t of texts) {
      const p = t.parentNode, s = t.data;
      if (!p || /^(STYLE|OPTION|TEXTAREA)$/.test(p.nodeName)) continue;
      const out = []; let last = 0;
      for (const m of s.matchAll(ICON_RE)) {
        const ic = m[0].startsWith("mdi:") ? m[0] : mdi && EMOJI_MDI[emoKey(m[0])];
        if (!ic) continue;
        const h = document.createElement("ha-icon"); h.className = "ei"; h.setAttribute("icon", ic);
        out.push(s.slice(last, m.index), h); last = m.index + m[0].length;
      }
      if (last) t.replaceWith(...out, s.slice(last));
    }
  }
  // What an emoji picker puts in the box: the mdi: name with icons: mdi, so the box shows text instead of an empty square
  _pick(e) { return (this._config.icons === "mdi" && EMOJI_MDI[emoKey(e)]) || e; }
  // The icon box's value to save: an untouched box keeps the stored emoji (grabbed chores are matched by their exact text)
  _unpick(v) { const o = (this._modal && this._modal.emoji) || ""; return v === this._pick(o) ? o : v; }

  // Edit mode: drag a chore by its grip to reorder it within its time-of-day group.
  _dragStart(e) {
    const grip = e.target.closest && e.target.closest("[data-grip]");
    if (!grip) return;
    e.preventDefault();
    const row = grip.closest(".chore"), group = row.parentElement;
    row.classList.add("dragging");
    this._drag = true;
    const move = (ev) => {
      const over = [...group.querySelectorAll(".chore")].find((r) => r !== row && (() => { const b = r.getBoundingClientRect(); return ev.clientY > b.top && ev.clientY < b.bottom; })());
      if (over) over.getBoundingClientRect().top < row.getBoundingClientRect().top ? over.before(row) : over.after(row);
    };
    const end = () => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end);
      row.classList.remove("dragging");
      // the click that follows pointerup would open the chore form
      const stop = (ev) => ev.stopPropagation(); this.shadowRoot.addEventListener("click", stop, { capture: true, once: true }); setTimeout(() => this.shadowRoot.removeEventListener("click", stop, { capture: true }), 0);
      this._drag = false;
      this._moveChore(row.dataset.p, row.dataset.uid, row.nextElementSibling && row.nextElementSibling.dataset.uid, row.previousElementSibling && row.previousElementSibling.dataset.uid).catch(() => {}).finally(() => { if (this._dirty) { this._dirty = false; this._render(); } });
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
  }

  // Puts uid right after prevUid, or right before nextUid when it's first in its group. Only the list order changes.
  async _moveChore(name, uid, nextUid, prevUid) {
    const p = this._choreOwners().find((x) => x.name === name);
    const raw = p && this._todos[p.chores];
    if (!raw) return;
    const old = raw.findIndex((i) => i.uid === uid);
    if (old < 0) return;
    const [it] = raw.splice(old, 1);
    const at = prevUid ? raw.findIndex((i) => i.uid === prevUid) + 1 : nextUid ? raw.findIndex((i) => i.uid === nextUid) : old;
    raw.splice(at, 0, it);
    if (at === old) return;
    this._dirty = true;
    try { await this._ws({ type: "todo/item/move", entity_id: p.chores, uid, ...(at > 0 ? { previous_uid: raw[at - 1].uid } : {}) }); }
    catch (e) { raw.splice(at, 1); raw.splice(old, 0, it); throw e; }
  }

  // Your own header shortcuts: header_buttons: [{ name, icon, url | tap_action, show_on }]. url can be any link, e.g. ks://camera for Kiosk Satellite;
  // tap_action is a normal HA action (e.g. fire-dom-event for a browser_mod popup). show_on: phone | not_phone hides it on the other size.
  _headerButtons() {
    return (this._config.header_buttons || []).map((b, i) => {
      // the editor saves tap_action { action: "none" } by default; that must not hide the link
      const act = b && b.tap_action && b.tap_action.action && b.tap_action.action !== "none";
      if (!b || !(act || (b.url && !/^\s*javascript:/i.test(b.url)))) return "";
      const ic = b.icon || "🔗";
      const icon = ic.startsWith("mdi:") ? (customElements.get("ha-icon") ? `<ha-icon icon="${esc(ic)}"></ha-icon>` : "🔗") : esc(ic);
      const cls = `themebtn hbtn${b.show_on === "phone" ? " phoneonly" : b.show_on === "not_phone" ? " nophone" : ""}`;
      const inner = `${icon}${b.name ? `<span>${esc(b.name)}</span>` : ""}`;
      return act ? `<button class="${cls}" data-act="hbtn" data-i="${i}" title="${esc(b.name || "")}">${inner}</button>`
        : `<a class="${cls}" href="${esc(b.url)}" title="${esc(b.name || b.url)}">${inner}</a>`;
    }).join("");
  }

  _icon(n) {
    return customElements.get("ha-icon") ? `<ha-icon icon="${n.mdi}"></ha-icon>` : `<span class="emo">${n.emoji}</span>`;
  }

  _onTick() {
    const t = this.shadowRoot.querySelector(".clock");
    if (t) t.innerHTML = this._timeStr(wallNow());
    const idle = (Number(this._config.idle_return_minutes) || 0) * 60000;
    if (idle && Date.now() - this._lastTouch > idle && (this._view !== this._home() || this._modal || this._editChores)) {
      this._view = this._home();
      this._anchor = startOfDay(wallNow());
      this._modal = null;
      this._editChores = false; // edit mode sits behind the parent PIN, so it locks again when the screen is left alone
      this._scrollNow = this._view === "planner";
      this._render();
    }
    // day rollover / periodic refresh
    if (this._dayKey !== ymd(wallNow())) { this._dayKey = ymd(wallNow()); this._events = {}; this._render(); }
    // calendars aren't in _stateSig, so an untouched screen never re-fetched; re-render once the cache goes stale
    else if (Object.values(this._events).some((c) => !c.loading && Date.now() - c.ts >= 5 * 60000)) {
      this._render(); // visible ranges re-fetch here (and are now loading); drop stale ranges nobody asked for
      for (const [k, c] of Object.entries(this._events)) if (!c.loading && Date.now() - c.ts >= 5 * 60000) delete this._events[k];
    }
  }

  // Tabs in the order of config tabs (unlisted ones hidden); all of NAV when tabs isn't set.
  _tabs() {
    const ids = Array.isArray(this._config.tabs) ? this._config.tabs : [];
    // the Challenges tab needs its list, so it stays hidden until one is set up
    const nav = NAV.filter((n) => n.id !== "challenges" || this._config.challenges_list);
    const tabs = ids.map((id) => nav.find((n) => n.id === id)).filter(Boolean);
    return tabs.length ? tabs : nav;
  }
  // The start view, or the first tab when the start view's tab is hidden.
  _home() {
    const tabs = this._tabs();
    const v = this._config.default_view || "today";
    return tabs.some((n) => n.id === v) ? v : tabs[0].id;
  }
  _timeStr(d) { return esc(d.toLocaleTimeString(LOCALE, { hour: "numeric", minute: "2-digit", hourCycle: HC })).replace(/\s?([AP]M)/i, "<small>$1</small>"); }

  _render() {
    if (!this._built || !this._hass) return;
    if (this._drag) { this._dirty = true; return; } // re-rendering mid-drag would drop the dragged row
    const root = this.shadowRoot;
    // keep focused input across re-render
    const act = root.activeElement;
    const keep = act && act.dataset && act.dataset.keep ? { k: act.dataset.keep, v: act.value, s: act.selectionStart } : null;
    const body = root.querySelector(".body");
    const scroll = body ? body.scrollTop : 0;
    const inner = [...root.querySelectorAll(".chores .side > *")].map((e) => e.scrollTop); // the stacked cards scroll on their own

    root.querySelector(".rail").innerHTML = this._tabs().map((n) =>
      `<button class="nav ${this._view === n.id ? "on" : ""}" data-act="view" data-v="${n.id}">${this._icon(n)}<span>${n.label}</span></button>`).join("");
    root.querySelector(".top").innerHTML = this._renderTop();
    let html = "";
    try {
      html = this[`_view_${this._view}`] ? this[`_view_${this._view}`]() : "";
    } catch (e) { console.error(e); html = `<div class="empty">Something went wrong: ${esc(e.message)}</div>`; }
    body.innerHTML = html;
    body.className = `body v-${this._view}`;
    if (this._prevView === this._view) { body.scrollTop = scroll; root.querySelectorAll(".chores .side > *").forEach((e, i) => (e.scrollTop = inner[i] || 0)); }
    this._prevView = this._view;
    root.querySelector(".fab").style.display = ["today", "planner", "week", "month"].includes(this._view) ? "" : "none";
    this._applyTheme();
    if (this._view === "planner" && this._scrollNow && root.querySelector(".pl-scroll")) { this._scrollNow = false; requestAnimationFrame(() => this._scrollPlannerToNow()); }
    this._renderModal();
    if (keep) {
      const el = root.querySelector(`[data-keep="${keep.k}"]`);
      if (el) { el.value = keep.v; el.focus(); try { el.setSelectionRange(keep.s, keep.s); } catch (e) {} }
    }
    // inline clock text uses html
    const c = root.querySelector(".clock"); if (c) c.innerHTML = this._timeStr(wallNow());
  }

  _renderTop() {
    const now = wallNow();
    const w = this._config.weather_entity && this._hass.states[this._config.weather_entity];
    const today = this._forecast[0];
    // the next days after today; CSS hides some on narrower screens
    const next = this._forecast.filter((f) => { const d = toWall(f.datetime); return d > now && !sameDay(d, now); }).slice(0, 5);
    const weather = w ? `<div class="wx"><span class="wx-i">${WEATHER_ICON[w.state] || "🌡️"}</span><span class="wx-t">${Math.round(w.attributes.temperature)}°</span>${today ? `<span class="wx-hl">${Math.round(today.temperature)}° / ${Math.round(today.templow)}°</span>` : ""}${next.length ? `<span class="wx-days">${next.map((f) =>
      `<span class="wx-d"><small>${toWall(f.datetime).toLocaleDateString(LOCALE, { weekday: "short" })}</small>${WEATHER_ICON[f.condition] || "🌡️"} ${Math.round(f.temperature)}°</span>`).join("")}</span>` : ""}</div>` : "";
    const chips = [...this._people, ...this._shared].map((p) => {
      return `<button class="chip ${this._hidden.has(p.key) ? "off" : ""}" data-act="filter" data-k="${esc(p.key)}" style="--c:${p.color}">
        ${this._avatar(p)}${esc(p.name)}</button>`;
    }).join("");
    const tm = THEMES.find((t) => t.id === this._themeMode()) || THEMES[0];
    const themeBtn = `<button class="themebtn" data-act="theme" title="Theme: ${tm.label}">${tm.icon}<span>${tm.label}</span></button>`;
    return `<div class="when"><div class="clock"></div><div class="date">${now.toLocaleDateString(LOCALE, { weekday: "long", month: "long", day: "numeric" })}</div></div>
      ${this._config.title ? `<div class="title">${esc(this._config.title)}</div>` : ""}
      ${weather}${themeBtn}${this._headerButtons()}
      <div class="chips">${["today", "planner", "week", "month"].includes(this._view) ? chips : ""}</div>`;
  }

  /* ---------- views ---------- */
  _evPill(e, opts = {}) {
    const time = e.allDay ? "" : `<b>${this._fmtTime(e.start)}</b> `;
    return `<button class="pill ${e.allDay ? "allday" : ""} ${opts.past ? "past" : ""} ${e.owners.length > 1 ? "multi" : ""}" style="${this._evStyle(e)}" data-act="event" data-id="${esc(this._evId(e))}">${time}${esc(e.title)}</button>`;
  }
  // --c is the first owner's color, --c2 the second's when the event is on two people's calendars
  _evStyle(e) { return `--c:${e.color}${e.owners.length > 1 ? `;--c2:${e.owners[1].color}` : ""}`; }
  _evId(e) { return e.calendar + "|" + e.uid + "|" + e.start.getTime(); }
  // "4pm", "4:30pm"; 24-hour times keep their ":00" ("16:00")
  _fmtTime(d) { const s = d.toLocaleTimeString(LOCALE, { hour: "numeric", minute: "2-digit", hourCycle: HC }); return /[AP]M/i.test(s) ? s.replace(":00", "").replace(/\s?([AP])M/i, (m, a) => a.toLowerCase()) : s; }

  _view_today() {
    const [s, e] = this._range();
    const events = this._eventsFor(s, e);
    const now = wallNow();
    const vis = this._visible(events);
    const dayBlock = (day, label) => {
      const all = this._onDay(vis, day);
      const list = this._config.today_past_events === "hide" ? all.filter((ev) => ev.allDay || ev.end >= now) : all;
      const rows = list.length ? list.map((ev) => {
        const wx = this._evWeather(ev);
        const past = !ev.allDay && ev.end < now;
        const nowOn = !ev.allDay && ev.start <= now && ev.end > now;
        return `<button class="agenda ${past ? "past" : ""} ${nowOn ? "now" : ""} ${ev.owners.length > 1 ? "multi" : ""}" style="${this._evStyle(ev)}" data-act="event" data-id="${esc(this._evId(ev))}">
          <span class="a-time">${ev.allDay ? "All day" : `${this._fmtTime(ev.start)}<small>${this._fmtTime(ev.end)}</small>`}</span>
          <span class="a-bar"></span>
          <span class="a-main"><span class="a-title">${esc(ev.title)}</span>${ev.location || wx ? `<span class="a-loc">${wx ? `<span class="a-wx">${WEATHER_ICON[wx.condition] || "🌡️"} ${Math.round(wx.temperature)}°</span>` : ""}${ev.location ? `📍 ${esc(ev.location.split(",")[0])}` : ""}</span>` : ""}</span>
          ${ev.owners.length ? `<span class="a-whos">${ev.owners.map((o) => `<span class="a-who" style="--c:${o.color}">${esc(o.name)}</span>`).join("")}</span>` : ""}
        </button>`;
      }).join("") : `<div class="empty small">${all.length ? "Nothing left today" : "Nothing planned"}</div>`;
      return `<div class="day-block"><h3>${label}</h3>${rows}</div>`;
    };
    const sched = events === null ? `<div class="empty">Loading calendar…</div>` :
      dayBlock(now, "Today") + dayBlock(addDays(now, 1), "Tomorrow") + dayBlock(addDays(now, 2), addDays(now, 2).toLocaleDateString(LOCALE, { weekday: "long" }));
    const kids = this._people.filter((p) => p.chores);
    const chores = kids.map((p) => {
      const items = this._chores(p);
      const done = items.filter((i) => i.done).length;
      const next = items.filter((i) => !i.done).slice(0, 4);
      return `<div class="kid-mini" style="--c:${p.color}">
        <div class="km-head">${this._ring(done, items.length, p)}<div><b>${esc(p.name)}</b><span>${done} of ${items.length} done${this._starsBadge(p)}</span></div></div>
        ${next.map((i) => `<button class="chore-row" data-act="chore" data-p="${esc(p.name)}" data-uid="${esc(i.uid)}"><span class="chk"></span>${esc(i.summary)}</button>`).join("") || `<div class="empty small">All done! 🎉</div>`}
      </div>`;
    }).join("");
    // lists marked "today: true" stack in the third column; without any, the first list shows
    const flagged = this._lists.filter((l) => l.today);
    const todayLists = flagged.length ? flagged : this._lists.slice(0, 1);
    const limit = todayLists.length > 1 ? Number(this._config.today_list_items) || 5 : 0;
    return `<div class="col sched card"><h2>Schedule</h2>${sched}</div>
      <div class="col card"><h2 data-act="view" data-v="chores" class="link">Chores ›</h2>${chores || `<div class="empty small">No chore lists set up</div>`}</div>
      <div class="col lists-col">${todayLists.map((l) => `<div class="card ${limit ? "stacked" : ""}">${this._listPanel(l, true, limit)}</div>`).join("")}</div>`;
  }

  _ring(done, total, p) {
    const pct = total ? done / total : 0;
    const r = 22, c = 2 * Math.PI * r;
    const pic = this._pic(p);
    return `<span class="ringw"><svg class="ring" viewBox="0 0 54 54"><circle cx="27" cy="27" r="${r}" class="ring-bg"/><circle cx="27" cy="27" r="${r}" class="ring-fg" stroke="${p.color}" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct)}"/></svg>${pic ? `<img src="${esc(pic)}" alt="">` : `<span class="ini">${esc(this._initials(p))}</span>`}</span>`;
  }

  _initials(p) { return (p.initials || p.name[0] || "?").toUpperCase(); }
  // Photo: per-person "picture" URL, else the person entity's own picture
  _pic(p) {
    if (!p || this._config.hide_pictures) return null;
    if (p.picture) return p.picture;
    const ps = p.person && this._hass.states[p.person];
    return (ps && ps.attributes.entity_picture) || null;
  }
  _avatar(p) {
    const pic = this._pic(p);
    const ps = p.person && this._hass.states[p.person];
    // no dot for people without a tracker (state unknown)
    const dot = ps && !["unknown", "unavailable"].includes(ps.state) ? `<i class="dot ${ps.state === "home" ? "home" : "away"}"></i>` : "";
    return `<span class="av ${pic ? "pic" : ""}" ${pic ? `style="background-image:url('${esc(pic)}')"` : ""}>${pic ? "" : esc(this._initials(p))}${dot}</span>`;
  }
  _starsBadge(p) {
    const s = p.stars && this._hass.states[p.stars];
    const n = (this._owed() || []).filter((o) => !o.done && o.person === p).length;
    return (s ? ` · <span class="stars">⭐ ${esc(s.state)}</span>` : "") + (n ? ` · 🎁 ${n} owed` : "");
  }

  _dayHead(d) {
    const fc = this._forecast.find((f) => sameDay(toWall(f.datetime), d));
    const isToday = sameDay(d, wallNow());
    return `<div class="dh ${isToday ? "today" : ""}"><span class="dn">${d.toLocaleDateString(LOCALE, { weekday: "short" })}</span><span class="dd">${d.getDate()}</span>${fc ? `<span class="df">${WEATHER_ICON[fc.condition] || ""} ${Math.round(fc.temperature)}°</span>` : ""}</div>`;
  }

  _navBar(label) {
    return `<div class="navbar"><button class="nb" data-act="prev">‹</button><button class="nb today-btn" data-act="today">Today</button><button class="nb" data-act="next">›</button><h2>${label}</h2></div>`;
  }

  _plannerCols() {
    const cols = this._people.filter((p) => !this._hidden.has(p.key)).map((p) => ({ key: p.key, name: p.name, color: p.color, owner: p, initials: p.initials }));
    const shared = this._shared.filter((s) => !this._hidden.has(s.key));
    if (shared.length) cols.push({ key: "shared", name: this._config.planner_shared_name || shared[0].name, color: shared[0].color, shared: true });
    return cols;
  }

  _view_planner() {
    const day = startOfDay(this._anchor);
    const events = this._eventsFor(...this._range());
    const now = wallNow();
    const H = Number(this._config.planner_hour_height) || 64;
    const h0 = Math.max(0, Math.min(23, Number(this._config.planner_start_hour ?? 6)));
    const h1 = Math.max(h0 + 1, Math.min(24, Number(this._config.planner_end_hour ?? 22)));
    const cols = this._plannerCols();
    const label = day.toLocaleDateString(LOCALE, { weekday: "long", month: "long", day: "numeric" });
    if (events === null) return this._navBar(label) + `<div class="empty">Loading…</div>`;
    const list = this._onDay(this._visible(events), day);
    const colsOf = (e) => (e.owners.length ? e.owners.map((o) => (o.shared ? "shared" : o.key)) : ["shared"]);
    // clock hours, not hours since midnight: a clock-change day has 23 or 25 hours
    const next = addDays(day, 1);
    const hr = (t) => (t < day ? -1 : t >= next ? 24 : t.getHours() + t.getMinutes() / 60);
    const hourRows = [...Array(h1 - h0)].map((_, i) => `<div class="pl-hr" style="top:${i * H}px"><span>${new Date(day.getFullYear(), day.getMonth(), day.getDate(), h0 + i).toLocaleTimeString(LOCALE, { hour: "numeric", hourCycle: HC }).replace(/\s?([AP])M/i, (m, a) => a.toLowerCase())}</span></div>`).join("");
    const allCells = [];
    const body = cols.map((c) => {
      const mine = list.filter((e) => colsOf(e).includes(c.key));
      const allDay = mine.filter((e) => e.allDay);
      const timed = mine.filter((e) => !e.allDay).map((e) => {
        const st = Math.max(hr(e.start), h0), en = Math.min(hr(e.end), h1);
        return { e, st, en: Math.max(en, st + 0.4) };
      }).filter((x) => x.st < h1 && x.en > h0).sort((a, b) => a.st - b.st || b.en - a.en);
      // lay out overlapping events side by side
      let cluster = [], clusterEnd = -1;
      const flush = () => { const lanes = Math.max(...cluster.map((x) => x.lane)) + 1; cluster.forEach((x) => (x.lanes = lanes)); cluster = []; };
      timed.forEach((x) => {
        if (x.st >= clusterEnd && cluster.length) flush();
        const used = new Set(cluster.filter((y) => y.en > x.st).map((y) => y.lane));
        let lane = 0; while (used.has(lane)) lane++;
        x.lane = lane; cluster.push(x); clusterEnd = Math.max(clusterEnd, x.en);
      });
      if (cluster.length) flush();
      const blocks = timed.map(({ e, st, en, lane, lanes }) => {
        const top = (st - h0) * H, height = Math.max((en - st) * H - 3, 24);
        const past = e.end < now;
        return `<button class="pl-ev ${past ? "past" : ""} ${height < 44 ? "short" : ""} ${e.owners.length > 1 ? "multi" : ""}" style="${this._evStyle(e)};top:${top}px;height:${height}px;left:calc(${(lane / lanes) * 100}% + 3px);width:calc(${100 / lanes}% - 6px)" data-act="event" data-id="${esc(this._evId(e))}">
          <b>${esc(e.title)}</b><span>${this._fmtTime(e.start)} – ${this._fmtTime(e.end)}${e.location ? ` · ${esc(e.location.split(",")[0])}` : ""}</span></button>`;
      }).join("");
      const slots = [...Array(h1 - h0)].map((_, i) => `<div class="pl-slot" style="top:${i * H}px;height:${H}px" data-act="slot" data-h="${h0 + i}" data-who="${esc(c.shared ? (this._shared[0] || {}).key || "" : c.key)}"></div>`).join("");
      allCells.push(`<div class="pl-all" style="--c:${c.color}">${allDay.map((e) => this._evPill(e)).join("")}</div>`);
      return `<div class="pl-col" style="--c:${c.color}"><div class="pl-grid" style="height:${(h1 - h0) * H}px">${slots}${blocks}</div></div>`;
    }).join("");
    const heads = cols.map((c) => {
      return `<div class="pl-head" style="--c:${c.color}">${this._avatar(c.owner || { name: c.name, color: c.color })}<b>${esc(c.name)}</b></div>`;
    }).join("");
    const nowLine = sameDay(day, now) && now.getHours() + now.getMinutes() / 60 >= h0 && now.getHours() < h1
      ? `<div class="pl-now" style="top:${(now.getHours() + now.getMinutes() / 60 - h0) * H}px"></div>` : "";
    const tmpl = `var(--plt, 64px) repeat(${cols.length}, minmax(var(--plc, 150px), 1fr))`;
    return this._navBar(label) + `<div class="planner"><div class="pl-scroll">
      <div class="pl-top">
        <div class="pl-heads" style="grid-template-columns:${tmpl}"><div></div>${heads}</div>
        <div class="pl-allrow" style="grid-template-columns:${tmpl}"><div class="pl-all-label">All day</div>${allCells.join("")}</div>
      </div>
      <div class="pl-body" style="grid-template-columns:${tmpl}">
        <div class="pl-times"><div class="pl-grid" style="height:${(h1 - h0) * H}px">${hourRows}</div></div>
        ${body}${nowLine}</div></div></div>`;
  }

  _scrollPlannerToNow() {
    const sc = this.shadowRoot.querySelector(".pl-scroll");
    if (!sc) return;
    const top = this.shadowRoot.querySelector(".pl-top");
    const head = top ? top.offsetHeight : 0;
    const line = this.shadowRoot.querySelector(".pl-now");
    const evs = [...this.shadowRoot.querySelectorAll(".pl-ev")].map((e) => e.offsetTop);
    const target = line ? line.offsetTop : evs.length ? Math.min(...evs) : 0;
    sc.scrollTop = Math.max(0, target + head - 140);
  }

  _view_week() {
    const [s, e] = this._range();
    const events = this._eventsFor(s, e);
    const vis = this._visible(events);
    const now = wallNow();
    const days = [...Array(7)].map((_, i) => addDays(s, i));
    const label = `${s.toLocaleDateString(LOCALE, { month: "short", day: "numeric" })} – ${addDays(s, 6).toLocaleDateString(LOCALE, { month: "short", day: "numeric", year: "numeric" })}`;
    const cols = days.map((d) => {
      const list = this._onDay(vis, d);
      const isPast = startOfDay(d) < startOfDay(now);
      return `<div class="wcol ${sameDay(d, now) ? "today" : ""} ${isPast ? "pastday" : ""}">${this._dayHead(d)}
        <div class="wlist">${list.map((ev) => this._evPill(ev, { past: !ev.allDay && ev.end < now })).join("")}</div>
        <button class="wadd" data-act="add-event" data-date="${ymd(d)}">＋</button></div>`;
    }).join("");
    return this._navBar(label) + (events === null ? `<div class="empty">Loading…</div>` : `<div class="week">${cols}</div>`);
  }

  _view_month() {
    const [s] = this._range();
    const events = this._eventsFor(...this._range());
    const vis = this._visible(events);
    const now = wallNow();
    const m = this._anchor.getMonth();
    const heads = [...Array(7)].map((_, i) => `<div class="mh">${addDays(s, i).toLocaleDateString(LOCALE, { weekday: "short" })}</div>`).join("");
    const cells = [...Array(this._weeks * 7)].map((_, i) => {
      const d = addDays(s, i);
      const list = this._onDay(vis, d);
      const more = list.length > 3 ? `<span class="more">+${list.length - 3} more</span>` : "";
      return `<div class="mc ${d.getMonth() !== m ? "out" : ""} ${sameDay(d, now) ? "today" : ""}" data-act="day" data-date="${ymd(d)}">
        <span class="mcd">${d.getDate()}</span>${list.slice(0, 3).map((ev) => `<span class="mp ${ev.owners.length > 1 ? "multi" : ""}" style="${this._evStyle(ev)}">${ev.allDay ? "" : `<b>${this._fmtTime(ev.start)}</b> `}${esc(ev.title)}</span>`).join("")}${more}</div>`;
    }).join("");
    const label = this._anchor.toLocaleDateString(LOCALE, { month: "long", year: "numeric" });
    return this._navBar(label) + (events === null ? `<div class="empty">Loading…</div>` : `<div class="month" style="grid-template-rows:auto repeat(${this._weeks}, minmax(78px, 1fr))">${heads}${cells}</div>`);
  }

  _view_chores() {
    const kids = this._people.filter((p) => p.chores);
    if (!kids.length) return `<div class="empty">Add <code>chores: todo.xxx</code> to a person to show chores here.</div>`;
    const ed = this._editChores;
    const bar = `<div class="chorebar"><button class="btn primary" data-act="chore-add">＋ Add chore</button>
      <button class="btn ${ed ? "on" : ""}" data-act="chore-edit">${ed ? "✓ Done editing" : "✏️ Edit chores"}</button>
      ${this._config.rewards_list ? `<button class="btn" data-act="rewards-edit">🎁 Edit rewards</button>` : ""}</div>`;
    const col = (p) => {
      const all = this._chores(p, true);
      const items = all.filter((i) => i.today);
      const done = items.filter((i) => i.done).length;
      const groups = PERIODS.map((per) => {
        const g = (ed ? all : items).filter((i) => i.period === per.id);
        if (!g.length) return "";
        return `<div class="per"><h4>${per.icon} ${per.label}</h4>${g.map((i) => `
          <button class="chore ${i.done ? "done" : ""} ${i.today ? "" : "offday"}" data-act="${ed ? "chore-open" : p.pool ? "grab" : "chore"}" data-p="${esc(p.name)}" data-uid="${esc(i.uid)}">
            ${ed ? `<span class="grip" data-grip title="Drag to reorder">⠿</span>` : ""}<span class="chk">${i.done ? "✓" : ""}</span><span class="ct">${esc(i.summary)}</span>${ed && (i.dates || i.days || i.every) ? `<span class="cd">${i.dates ? dateLabel(i.dates) : everyLabel(i)}</span>` : ""}${i.stars ? `<span class="cs">${i.stars}⭐</span>` : ""}${ed ? `<span class="pen">✏️</span>` : ""}</button>`).join("")}</div>`;
      }).join("");
      const stars = p.stars && this._hass.states[p.stars];
      return `<div class="kid card" style="--c:${p.color}">
        <div class="kid-head">${this._ring(done, items.length, p)}<div class="kh-txt"><b>${esc(p.name)}</b><span>${done} of ${items.length} ${p.pool ? "taken" : "done"} today</span></div>
        ${stars ? `<button class="bank" data-act="rewards" data-p="${esc(p.name)}">⭐ ${esc(stars.state)}<small>Rewards</small></button>` : ""}</div>
        <div class="kid-body">${groups || `<div class="empty small">${all.length ? "No chores today 🎉" : "No chores yet"}</div>`}
        ${ed || !groups ? `<button class="addrow" data-act="chore-add" data-p="${esc(p.name)}">＋ Add a chore ${p.pool ? "up for grabs" : `for ${esc(p.name)}`}</button>` : ""}</div></div>`;
    };
    const pool = this._choreOwners().find((p) => p.pool);
    // the pool and the Owed list share one column, stacked
    const side = (pool ? col(pool) : "") + this._owedPanel();
    return bar + `<div class="chores ${ed ? "editing" : ""}">${kids.map(col).join("")}${side ? `<div class="side">${side}</div>` : ""}</div>`;
  }

  _listPanel(l, compact, limit = 0) {
    const items = this._todos[l.entity];
    const name = l.name || (this._hass.states[l.entity] && this._hass.states[l.entity].attributes.friendly_name) || l.entity;
    if (!items) return `<h2>${esc(name)}</h2><div class="empty small">Loading…</div>`;
    const open = items.filter((i) => i.status !== "completed");
    const done = items.filter((i) => i.status === "completed");
    const row = (i) => `<button class="todo ${i.status === "completed" ? "done" : ""}" data-act="todo" data-e="${esc(l.entity)}" data-uid="${esc(i.uid)}">
      <span class="chk">${i.status === "completed" ? "✓" : ""}</span><span class="tt">${esc(i.summary)}${i.due ? `<small>${esc(this._fmtDue(i.due))}</small>` : ""}</span></button>`;
    return `${compact ? `<h2 class="link" data-act="view" data-v="lists">${esc(name)} ›</h2>` : `<h2>${esc(name)} <span class="cnt">${open.length}</span></h2>`}
      <input class="add" data-add="${esc(l.entity)}" data-keep="add-${esc(l.entity)}" placeholder="Add to ${esc(name)}…" enterkeyhint="done">
      <div class="todos">${(limit ? open.slice(0, limit) : open).map(row).join("") || `<div class="empty small">All clear ✨</div>`}
      ${limit && open.length > limit ? `<button class="showdone" data-act="view" data-v="lists">+ ${open.length - limit} more ›</button>` : ""}
      ${!compact && done.length ? `<button class="showdone" data-act="showdone" data-e="${esc(l.entity)}">${this._showDone.has(l.entity) ? "Hide" : "Show"} completed (${done.length})</button>${this._showDone.has(l.entity) ? done.map(row).join("") : ""}` : ""}</div>`;
  }
  _fmtDue(due) {
    const d = due.length === 10 ? parseLocalDate(due) : toWall(due);
    const t = startOfDay(wallNow());
    const diff = Math.round((startOfDay(d) - t) / DAY_MS);
    if (diff === 0) return "Today";
    if (diff === 1) return "Tomorrow";
    if (diff < 0) return `Overdue · ${d.toLocaleDateString(LOCALE, { month: "short", day: "numeric" })}`;
    return d.toLocaleDateString(LOCALE, { weekday: "short", month: "short", day: "numeric" });
  }

  _view_lists() {
    if (!this._lists.length) return `<div class="empty">Add <code>lists:</code> to the card config.</div>`;
    return `<div class="lists">${this._lists.map((l) => `<div class="card">${this._listPanel(l, false)}</div>`).join("")}</div>`;
  }

  _view_challenges() {
    const bar = `<div class="chorebar"><button class="btn primary" data-act="ch-add">＋ New challenge</button></div>`;
    if (!this._todos[this._config.challenges_list]) return bar + `<div class="empty">Loading…</div>`;
    const today = ymd(wallNow());
    const cards = this._challenges().map((c) => {
      const n = c.stickers.length, won = n >= c.goal, mine = c.stickers.includes(today) || c.won === today;
      const slots = [...Array(c.goal)].map((_, i) => i < n
        ? `<span class="stk on" title="${esc(dateLabel([c.stickers[i]]))}">${stickerFor(c.stickers[i])}</span>`
        : i === c.goal - 1 ? `<span class="stk prize">🏆</span>` : `<span class="stk">${i + 1}</span>`).join("");
      const btn = won ? `<button class="btn primary big" data-act="ch-claim" data-uid="${esc(c.uid)}">🏆 Get the prize!</button>`
        : mine ? `<button class="btn big" disabled>${c.won === today && !n ? "🏆 Won today! New stickers start tomorrow" : "✓ Today's sticker is in. See you tomorrow!"}</button>`
        : `<button class="btn primary big" data-act="ch-sticker" data-uid="${esc(c.uid)}">${esc(c.icon)} I did it today!</button>`;
      const left = c.goal - n;
      return `<div class="card chal" style="--c:${c.person ? c.person.color : "var(--accent)"}">
        <div class="ch-head"><span class="ch-i">${esc(c.icon)}</span><div class="ch-t"><b>${esc(c.name)}</b>
          <span><span class="kidtag">${esc(c.kid || "?")}</span> · ${n} of ${c.goal}${won ? "" : ` · ${left} to go`}${c.prize ? ` for ${esc(c.prize)}` : ""}</span></div>
          <button class="ch-pen" data-act="ch-open" data-uid="${esc(c.uid)}" title="Edit challenge">✏️</button></div>
        <div class="stks">${slots}</div>${btn}</div>`;
    }).join("");
    return bar + `<div class="chals">${cards || `<div class="empty">No challenges yet. Make one, like 🛏️ Sleep in your bed for 15 days to win a prize.</div>`}</div>`;
  }

  /* ---------- modal ---------- */
  // The icon box and name, the preset icons, and HA's own icon search (wired up at the end of _renderModal)
  _iconRow(m, ph, presets, namePh) {
    const v = this._pick(m.emoji || "");
    return `<div class="row"><input class="in emoji${this._wideIcon(v) ? " mdi" : ""}" name="emoji" value="${esc(v)}" placeholder="${this._pick(ph)}"><input class="in" name="name" value="${esc(m.name || "")}" placeholder="${namePh}"></div>
        <div class="emojis">${presets.map((e) => `<button data-act="emoji-pick" data-e="${this._pick(e)}">${e}</button>`).join("")}</div><ha-selector class="ipick"></ha-selector>`;
  }
  // an mdi: name needs a wider box than one emoji
  _wideIcon(v) { return this._config.icons === "mdi" || v.startsWith("mdi:"); }
  // Fills the icon box from a preset or the search, and keeps the search showing the same icon
  _setIcon(v) {
    const i = this.shadowRoot.querySelector('.modal [name="emoji"]'), p = this.shadowRoot.querySelector(".modal .ipick");
    if (i) { i.value = v; i.classList.toggle("mdi", this._wideIcon(v)); }
    if (p) p.value = v.startsWith("mdi:") ? v : "";
  }

  _renderModal() {
    const host = this.shadowRoot.querySelector(".modal-host");
    const m = this._modal;
    if (!m) { host.innerHTML = ""; return; }
    if (host.dataset.sig === m.sig && !m.live) return; // don't clobber inputs
    host.dataset.sig = m.sig;
    let inner = "";
    if (m.type === "event") {
      const e = m.ev;
      const when = e.allDay ? `${e.start.toLocaleDateString(LOCALE, { weekday: "long", month: "long", day: "numeric" })} · All day`
        : `${e.start.toLocaleDateString(LOCALE, { weekday: "long", month: "long", day: "numeric" })} · ${this._fmtTime(e.start)} – ${this._fmtTime(e.end)}`;
      const can = this._canChange(e), rec = !!e.recurrenceId;
      const del = can.del ? (rec ? `<button class="btn danger" data-act="event-del" data-scope="one">Delete this one</button><button class="btn danger" data-act="event-del" data-scope="future">Delete this and later</button>`
        : `<button class="btn danger" data-act="event-del">Delete</button>`) : "";
      inner = `<div class="m-bar ${e.owners.length > 1 ? "multi" : ""}" style="${this._evStyle(e)}"></div><h2>${esc(e.title)}</h2><p class="m-when">${when}</p>
        ${e.rrule || rec ? `<p class="m-when">🔁 ${esc(e.rrule ? rruleText(e.rrule) : "Repeats")}</p>` : ""}
        ${e.owners.length ? `<p class="a-whos">${e.owners.map((o) => `<span class="a-who" style="--c:${o.color}">${esc(o.name)}</span>`).join("")}</p>` : ""}
        ${e.location ? `<p>📍 ${esc(e.location)}</p>` : ""}${e.description ? `<p class="m-desc">${esc(e.description)}</p>` : ""}
        ${e.sources.length > 1 && (can.edit || can.del) ? `<p class="m-when"><small>Changes apply to all ${e.sources.length} calendars it's on.</small></p>` : ""}
        ${can.edit || can.del ? `<div class="row end wrap">${del}<span class="grow"></span>${can.edit ? `<button class="btn primary" data-act="event-edit">✏️ Edit</button>` : ""}</div>` : ""}`;
    } else if (m.type === "day") {
      const d = parseLocalDate(m.date);
      const evs = this._onDay(this._visible(this._eventsFor(...this._range())), d);
      inner = `<h2>${d.toLocaleDateString(LOCALE, { weekday: "long", month: "long", day: "numeric" })}</h2>
        ${evs.map((ev) => this._evPill(ev)).join("") || `<div class="empty small">Nothing planned</div>`}
        <button class="btn primary" data-act="add-event" data-date="${m.date}">＋ Add event</button>`;
    } else if (m.type === "add") {
      const e = m.edit;
      const who = this._whoChoices(e);
      const rec = e && !!e.recurrenceId;
      const wd = parseLocalDate(m.date).getDay();
      const save = rec ? `<button class="btn primary" data-act="save-event" data-scope="one">Save this one</button><button class="btn primary" data-act="save-event" data-scope="future">Save this and later</button>`
        : `<button class="btn primary" data-act="save-event">Save</button>`;
      inner = `<h2>${e ? "Edit event" : "New event"}</h2>
        <input class="in" name="title" placeholder="What's happening?" data-keep="m-title" value="${esc(e ? e.title : "")}">
        <div class="who">${who.map((o) => `<label class="whochip" style="--c:${o.color}"><input type="${e ? "radio" : "checkbox"}" name="who" value="${esc(o.key)}" ${o.key === m.who ? "checked" : ""}><span>${esc(o.name)}</span></label>`).join("")}</div>
        <div class="row"><input class="in" type="date" name="date" value="${m.date}"><label class="cb"><input type="checkbox" name="allDay" ${m.allDay ? "checked" : ""}> All day</label></div>
        <div class="row times"><input class="in" type="time" name="start" value="${m.start}"><span>to</span><input class="in" type="time" name="end" value="${m.end}"></div>
        ${rec ? "" : `<select class="in" name="repeat">${REPEATS.map((r) => `<option value="${r.v}">${r.label}</option>`).join("")}</select>
        <div class="rr-more"><div class="who rr-days">${[0, 1, 2, 3, 4, 5, 6].map((i) => (i + (Number(this._config.first_day) || 0)) % 7).map((d) => `<label class="whochip" style="--c:var(--accent)"><input type="checkbox" name="rday" value="${d}" ${d === wd ? "checked" : ""}><span>${dayLabel([d])}</span></label>`).join("")}</div>
        <label class="row rr-until"><span>Until <small>(optional)</small></span><input class="in" type="date" name="until"></label></div>`}
        <input class="in" name="location" placeholder="Location (optional)" value="${esc(e ? e.location : "")}">
        <textarea class="in" name="description" rows="2" placeholder="Notes (optional)">${esc(e ? e.description : "")}</textarea>
        <div class="row end wrap"><button class="btn" data-act="close">Cancel</button>${save}</div>`;
    } else if (m.type === "rewards") {
      const rw = this._rewards();
      const p = m.person && this._people.find((x) => x.name === m.person);
      const bal = p && p.stars && this._hass.states[p.stars] ? Number(this._hass.states[p.stars].state) || 0 : 0;
      const canEdit = !!this._config.rewards_list;
      if (m.edit) {
        inner = `<h2>Rewards</h2><p class="m-when">What stars can be traded in for. Tap one to change it.</p>
          <div class="rw-list">${rw.map((r) => `<button class="rw-row" data-act="reward-open" data-uid="${esc(r.uid)}"><span class="ri">${esc(r.icon)}</span><span class="rn">${esc(r.name)}</span><span class="rc">${r.cost} ⭐</span><span class="pen">✏️</span></button>`).join("") || `<div class="empty small">No rewards yet</div>`}</div>
          <div class="row end"><button class="btn" data-act="close">Done</button><button class="btn primary" data-act="reward-new">＋ New reward</button></div>`;
      } else {
        const waiting = (this._owed() || []).filter((o) => !o.done && p && o.person === p);
        inner = `<h2>${esc(p ? p.name + "'s rewards" : "Rewards")}</h2>${p ? `<p class="m-when">⭐ ${bal} stars saved</p>` : ""}
          ${waiting.length ? `<p class="waiting">Waiting on: ${waiting.map((o) => `${esc(o.icon)} ${esc(o.name)}`).join(", ")}</p>` : ""}
          <div class="rewards">${rw.map((r, i) => `<button class="reward ${bal < r.cost ? "locked" : ""}" data-act="redeem" data-p="${esc(m.person || "")}" data-i="${i}">
            <span class="ri">${esc(r.icon || "🎁")}</span><span class="rn">${esc(r.name)}</span><span class="rc">${r.cost} ⭐</span></button>`).join("") || `<div class="empty small">No rewards set up yet</div>`}</div>
          <div class="row end">${p && p.stars ? `<button class="btn" data-act="stars-adjust" data-p="${esc(p.name)}">⭐ Adjust stars</button>` : ""}${canEdit ? `<button class="btn" data-act="rewards-edit">✏️ Edit rewards</button>` : ""}<button class="btn primary" data-act="close">Done</button></div>`;
      }
    } else if (m.type === "reward-form") {
      inner = `<h2>${m.uid ? "Edit reward" : "New reward"}</h2>
        ${this._iconRow(m, "🎁", REWARD_EMOJI, "Reward name, like Pizza night")}
        <div class="lbl">Costs</div>
        <div class="row"><button class="btn step" data-act="step" data-d="-1">−</button><input class="in cost" type="number" min="1" name="cost" value="${m.cost || 5}"><span class="star-lbl">⭐ stars</span><button class="btn step" data-act="step" data-d="1">＋</button></div>
        <div class="row end">${m.uid ? `<button class="btn danger" data-act="reward-del">Delete</button><span class="grow"></span>` : ""}<button class="btn" data-act="rewards-back">Cancel</button><button class="btn primary" data-act="reward-save">Save</button></div>`;
    } else if (m.type === "chore-form") {
      const kids = this._choreOwners();
      const radio = (name, v, label, on) => `<label class="whochip" style="--c:var(--accent)"><input type="radio" name="${name}" value="${v}" ${on ? "checked" : ""}><span>${label}</span></label>`;
      inner = `<h2>${m.uid ? "Edit chore" : "New chore"}</h2>
        ${this._iconRow(m, "🙂", CHORE_EMOJI, "Chore name, like Feed the dog")}
        <div class="lbl">For</div>
        <div class="who">${kids.map((k) => `<label class="whochip" style="--c:${k.color}"><input type="checkbox" name="kid" value="${esc(k.name)}" ${m.kids.includes(k.name) ? "checked" : ""}><span>${esc(k.name)}</span></label>`).join("")}</div>
        <div class="lbl">When</div>
        <div class="who">${PERIODS.map((per) => `<label class="whochip" style="--c:var(--accent)"><input type="radio" name="period" value="${per.id}" ${m.period === per.id ? "checked" : ""}><span>${per.icon} ${per.label}</span></label>`).join("")}</div>
        <div class="lbl">Schedule</div>
        <div class="who">${radio("kind", "repeat", "🔁 Repeats", m.kind !== "once")}${radio("kind", "once", "📅 One day", m.kind === "once")}</div>
        <div class="ev-rep">
        <div class="row ev-line"><span>Repeat every</span><input class="in num" type="number" min="1" max="99" name="n" value="${esc(m.n || 1)}">
          <select class="in" name="unit">${UNITS.map((u) => `<option value="${u.v}" ${u.v === (m.unit || "d") ? "selected" : ""}>${u.label}</option>`).join("")}</select>
          <span class="ev-from"><span>from</span><input class="in" type="date" name="start" value="${esc(m.start || ymd(wallNow()))}"></span></div>
        <div class="ev-days"><div class="lbl">Repeat on <small>(none picked = the start day)</small></div>
        <div class="who">${[0, 1, 2, 3, 4, 5, 6].map((i) => (i + (Number(this._config.first_day) || 0)) % 7).map((d) => `<label class="whochip" style="--c:var(--accent)"><input type="checkbox" name="day" value="${d}" ${(m.days || []).includes(d) ? "checked" : ""}><span>${dayLabel([d])}</span></label>`).join("")}</div></div>
        <div class="lbl">Ends</div>
        <div class="ev-ends">
          <div class="row">${radio("end", "never", "Never", !m.end || m.end === "never")}</div>
          <div class="row">${radio("end", "on", "On", m.end === "on")}<input class="in ev-until" type="date" name="until" value="${esc(m.until || "")}"></div>
          <div class="row">${radio("end", "after", "After", m.end === "after")}<span class="ev-count"><input class="in num" type="number" min="1" max="999" name="count" value="${esc(m.count || 10)}"> times</span></div>
        </div></div>
        <div class="ev-once"><div class="row"><input class="in" type="date" name="date" value="${esc(m.date || "")}"><button class="btn" data-act="date-today">Today</button></div></div>
        <div class="lbl">Stars earned</div>
        <div class="who">${[0, 1, 2, 3, 4, 5].map((n) => `<label class="whochip" style="--c:#d9a400"><input type="radio" name="stars" value="${n}" ${Number(m.stars) === n ? "checked" : ""}><span>${n ? n + " ⭐" : "None"}</span></label>`).join("")}</div>
        <div class="row end">${m.uid ? `<button class="btn danger" data-act="chore-del">Delete</button><span class="grow"></span>` : ""}<button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="chore-save">Save</button></div>`;
    } else if (m.type === "challenge-form") {
      const c = m.uid && this._challenges().find((x) => x.uid === m.uid);
      inner = `<h2>${m.uid ? "Edit challenge" : "New challenge"}</h2>
        ${this._iconRow(m, "⭐", CHALLENGE_EMOJI, "What to do, like Sleep in your bed")}
        <div class="lbl">For</div>
        <div class="who">${this._people.map((k) => `<label class="whochip" style="--c:${k.color}"><input type="radio" name="kid" value="${esc(k.name)}" ${m.kid === k.name ? "checked" : ""}><span>${esc(k.name)}</span></label>`).join("")}</div>
        <div class="lbl">Days to win <small>(one sticker a day; missed days don't count against them)</small></div>
        <div class="row"><button class="btn step" data-act="step" data-n="goal" data-d="-1">−</button><input class="in cost" type="number" min="1" max="100" name="goal" value="${m.goal || 15}"><span class="star-lbl">stickers</span><button class="btn step" data-act="step" data-n="goal" data-d="1">＋</button></div>
        <div class="lbl">Prize</div>
        <input class="in" name="prize" value="${esc(m.prize || "")}" placeholder="Like 🧸 A new Lego set">
        ${c ? `<div class="lbl">Stickers so far</div><div class="row"><span class="star-lbl ch-count">${c.stickers.length} of ${c.goal}</span>${c.stickers.length ? `<button class="btn" data-act="ch-unsticker">− Take the last one off</button>` : ""}</div>` : ""}
        <div class="row end">${m.uid ? `<button class="btn danger" data-act="ch-del">Delete</button><span class="grow"></span>` : ""}<button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="ch-save">Save</button></div>`;
    } else if (m.type === "stars") {
      const p = this._people.find((x) => x.name === m.person);
      const st = p && this._hass.states[p.stars];
      inner = `<h2>Adjust ${esc(m.person)}'s stars</h2><p class="m-when">⭐ ${st ? esc(st.state) : "?"} stars now</p>
        <div class="row"><button class="btn step" data-act="star-adj" data-d="-1">−1</button><button class="btn step" data-act="star-adj" data-d="1">＋1</button></div>
        ${(this._config.demerits || []).length ? `<div class="lbl">Demerits</div><div class="row wrap">${this._config.demerits.map((d, i) => `<button class="btn" data-act="demerit" data-i="${i}">${esc(d.icon || "👎")} ${esc(d.name || "")} −${Math.abs(Number(d.stars) || 1)}</button>`).join("")}</div>` : ""}
        <div class="lbl">Set to</div>
        <div class="row"><input class="in cost" type="number" min="0" name="stars-to" data-keep="stars-to" placeholder="${st ? esc(st.state) : ""}"><span class="star-lbl">⭐ stars</span><button class="btn primary" data-act="star-set">Set</button></div>
        <div class="row end"><button class="btn" data-act="close">Done</button></div>`;
    } else if (m.type === "pin") {
      inner = `<h2>Parent PIN</h2><div class="pin-dots">${"•".repeat(m.entered.length) || "&nbsp;"}</div>
        <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, "", 0, "⌫"].map((d) => d === "" ? "<span></span>" : `<button data-act="pin" data-d="${d}">${d}</button>`).join("")}</div>
        <div class="row end"><button class="btn" data-act="close">Cancel</button></div>`;
    } else if (m.type === "grab") {
      inner = `<h2>Who's doing ${esc(m.name)}?</h2>
        <div class="who">${this._people.filter((x) => x.chores).map((k) => `<button class="btn" style="--c:${k.color}" data-act="grab-kid" data-p="${esc(k.name)}">${esc(k.name)}</button>`).join("")}</div>
        <div class="row end"><button class="btn" data-act="close">Cancel</button></div>`;
    } else if (m.type === "confirm") {
      inner = `<h2>${esc(m.text)}</h2><div class="row end"><button class="btn" data-act="close">No</button><button class="btn primary" data-act="confirm-yes">Yes</button></div>`;
    }
    host.innerHTML = `<div class="scrim" data-act="close-scrim"><div class="modal" role="dialog">${inner}</div></div>`;
    const ip = host.querySelector(".ipick");
    if (ip) {
      const v = this._pick(m.emoji || "");
      Object.assign(ip, { hass: this._hass, selector: { icon: {} }, label: "Search all icons", required: false, value: v.startsWith("mdi:") ? v : "" });
      // only mdi: names: icons from add-on sets (si:, hue:) wouldn't be read back as the item's icon
      ip.addEventListener("value-changed", (e) => { const n = e.detail.value || ""; if (!n || n.startsWith("mdi:")) this._setIcon(n); });
      if (!customElements.get("ha-selector")) loadHaForm();
    }
  }

  _openModal(m) { m.sig = Math.random().toString(36); this._modal = m; this._renderModal(); }
  _closeModal() { this._modal = null; this._renderModal(); }

  /* ---------- events ---------- */
  _onClick(ev) {
    this._lastTouch = Date.now();
    const el = ev.composedPath().find((n) => n.dataset && n.dataset.act);
    if (!el) return;
    const a = el.dataset.act;
    const all = () => this._eventsFor(...this._range()) || [];
    switch (a) {
      case "view": this._view = el.dataset.v; this._anchor = startOfDay(wallNow()); this._scrollNow = this._view === "planner"; this._render(); break;
      case "filter": {
        const k = el.dataset.k;
        this._hidden.has(k) ? this._hidden.delete(k) : this._hidden.add(k);
        this._save("hidden", [...this._hidden]); this._render(); break;
      }
      case "prev": case "next": {
        const dir = a === "next" ? 1 : -1;
        this._anchor = this._view === "month" ? new Date(this._anchor.getFullYear(), this._anchor.getMonth() + dir, 1) : addDays(this._anchor, (this._view === "planner" ? 1 : 7) * dir);
        this._render(); break;
      }
      case "today": this._anchor = startOfDay(wallNow()); this._scrollNow = this._view === "planner"; this._render(); break;
      case "hbtn": {
        const b = this._config.header_buttons[el.dataset.i];
        this.dispatchEvent(new CustomEvent("hass-action", { bubbles: true, composed: true, detail: { config: { tap_action: b.tap_action }, action: "tap" } }));
        break;
      }
      case "theme": {
        const i = THEMES.findIndex((t) => t.id === this._themeMode());
        const next = THEMES[(i + 1) % THEMES.length];
        this._save("theme", next.id); this._render(); this._toast(`${next.icon} ${next.label} mode${next.id === "sun" ? ": dark after sunset" : next.id === "auto" ? ": follows Home Assistant" : ""}`);
        break;
      }
      case "slot": {
        const h = Number(el.dataset.h);
        this._openModal({ type: "add", date: ymd(this._anchor), start: `${pad(h)}:00`, end: `${pad(Math.min(23, h + 1))}:${h + 1 > 23 ? "59" : "00"}`, who: el.dataset.who || (this._shared[0] || this._people[0]).key });
        break;
      }
      case "event": {
        const e = all().find((x) => this._evId(x) === el.dataset.id);
        if (e) this._openModal({ type: "event", ev: e });
        break;
      }
      case "day": this._openModal({ type: "day", date: el.dataset.date }); break;
      case "add-event": {
        const now = wallNow();
        const h = Math.min(22, now.getHours() + 1);
        const first = this._people[0];
        this._openModal({ type: "add", date: el.dataset.date || ymd(now), start: `${pad(h)}:00`, end: `${pad(h + 1)}:00`, who: (this._shared[0] || first).key });
        break;
      }
      case "save-event": {
        const mod = this.shadowRoot.querySelector(".modal");
        const q = (n) => mod.querySelector(`[name="${n}"]`);
        const m = this._modal;
        const f = { title: q("title").value, who: [...mod.querySelectorAll('[name="who"]:checked')].map((x) => x.value), date: q("date").value, allDay: q("allDay").checked, start: q("start").value, end: q("end").value,
          location: q("location").value.trim(), description: q("description").value.trim(), span: m.span || 0,
          repeat: q("repeat") ? q("repeat").value : "", days: [...mod.querySelectorAll('[name="rday"]:checked')].map((x) => Number(x.value)), until: q("until") ? q("until").value : "" };
        if (!f.allDay && !f.span && f.end <= f.start) { this._toast("End time must be after start"); break; }
        if (f.until && f.until < f.date) { this._toast("Repeat until must be after the start"); break; }
        mod.querySelectorAll("[data-act=save-event]").forEach((b) => (b.disabled = true));
        const done = m.edit ? this._updateEvent(m.edit, f, el.dataset.scope) : this._createEvent(f, m.made = m.made || new Set());
        done.then((ok) => { if (ok) { this._closeModal(); this._toast(m.edit ? "Event saved ✓" : "Event added ✓"); } else throw 0; })
          .catch(() => mod.querySelectorAll("[data-act=save-event]").forEach((b) => (b.disabled = false)));
        break;
      }
      case "event-edit": {
        const e = this._modal.ev;
        const endDay = e.allDay ? addDays(e.end, -1) : e.end;
        const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
        this._openModal({ type: "add", edit: e, who: (e.owner || {}).key, date: ymd(e.start), allDay: e.allDay, start: e.allDay ? "09:00" : hm(e.start), end: e.allDay ? "10:00" : hm(e.end),
          span: Math.max(0, Math.round((startOfDay(endDay) - startOfDay(e.start)) / DAY_MS)) }); // keeps multi-day events multi-day
        break;
      }
      case "event-del": {
        const e = this._modal.ev, scope = el.dataset.scope;
        this._openModal({ type: "confirm", text: scope === "future" ? `Delete “${e.title}” on this day and every time after?` : scope ? `Delete only this “${e.title}”?` : `Delete “${e.title}”?`,
          onYes: () => this._deleteEvent(e, scope).then(() => this._toast("Event deleted")) });
        break;
      }
      case "close": this._closeModal(); break;
      case "close-scrim": if (ev.target === el) this._closeModal(); break;
      case "chore": {
        const p = this._people.find((x) => x.name === el.dataset.p);
        if (p) this._toggleChore(p, el.dataset.uid).catch(() => {});
        break;
      }
      case "todo": this._toggleTodo(el.dataset.e, el.dataset.uid).catch(() => {}); break;
      case "showdone": { const k = el.dataset.e; this._showDone.has(k) ? this._showDone.delete(k) : this._showDone.add(k); this._render(); break; }
      case "rewards": this._openModal({ type: "rewards", person: el.dataset.p }); break;
      case "redeem": {
        const p = this._people.find((x) => x.name === el.dataset.p);
        if (!p || !p.stars) { this._toast("Open rewards from a kid's star badge to spend stars"); break; }
        const r = this._rewards()[Number(el.dataset.i)];
        if (!r) break;
        const bal = Number(this._hass.states[p.stars].state) || 0;
        if (bal < r.cost) { this._toast(`Need ${r.cost - bal} more ⭐`); break; }
        this._openModal({ type: "confirm", text: `Spend ${r.cost} ⭐ on “${r.name}” for ${p.name}?`, onYes: async () => {
          // balance may have changed while the confirm was open (another screen, a chore unticked)
          const now = Number(this._hass.states[p.stars].state) || 0;
          if (now < r.cost) { this._toast(`Need ${r.cost - now} more ⭐`); return; }
          await this._addStars(p.stars, -r.cost);
          const owedList = this._config.rewards_owed_list;
          if (owedList) await this._svc("todo", "add_item", { item: `${r.icon || "🎁"} ${r.name}`,
            description: `${p.name} · ${r.cost}⭐ · redeemed ${wallNow().toLocaleDateString(LOCALE, { month: "short", day: "numeric" })}` }, { entity_id: owedList });
          this._celebrate(`${r.icon || "🎁"} ${r.name}!${owedList ? " Added to the owed list" : ""}`, true);
        } });
        break;
      }
      case "owed-give": case "owed-undo": {
        const uid = el.dataset.uid, status = a === "owed-give" ? "completed" : "needs_action";
        this._gate(() => this._svc("todo", "update_item", { item: uid, status }, { entity_id: this._config.rewards_owed_list })
          .then(() => this._toast(status === "completed" ? "Marked as given ✓" : "Back on the owed list")).catch(() => {}));
        break;
      }
      case "owed-refund": {
        const o = (this._owed() || []).find((x) => x.uid === el.dataset.uid);
        if (!o) break;
        this._gate(() => this._openModal({ type: "confirm", text: o.person && o.person.stars && o.cost ? `Cancel “${o.name}” and give ${o.cost} ⭐ back to ${o.person.name}?` : `Remove “${o.name}” from the owed list?`, onYes: async () => {
          if (o.person && o.person.stars && o.cost) await this._addStars(o.person.stars, o.cost);
          await this._svc("todo", "remove_item", { item: o.uid }, { entity_id: this._config.rewards_owed_list });
          this._toast(o.cost ? `Refunded ${o.cost} ⭐` : "Removed");
        } }));
        break;
      }
      case "chore-edit": this._gate(() => { this._editChores = !this._editChores; this._render(); }); break;
      case "grab": {
        const raw = (this._todos[this._config.grabs_list] || []).find((i) => i.uid === el.dataset.uid);
        if (!raw) break;
        if (raw.status !== "completed") { this._openModal({ type: "grab", uid: raw.uid, name: raw.summary }); break; }
        const g = this._grabCopy(raw);
        // a done copy already earned its stars: _ungrabChore just says so, no question needed
        if (g && g.copy.status === "completed") { this._ungrabChore(raw.uid).catch(() => {}); break; }
        this._openModal({ type: "confirm", text: `Put “${raw.summary}” back up for grabs?${g ? ` It comes off ${g.kid.name}'s chart.` : ""}`, onYes: () => this._ungrabChore(raw.uid, g ? g.copy.uid : null) });
        break;
      }
      case "grab-kid": {
        const p = this._people.find((x) => x.name === el.dataset.p), uid = this._modal.uid;
        this._closeModal();
        if (p) this._grabChore(p, uid).catch(() => {});
        break;
      }
      case "chore-add": {
        const kids = this._people.filter((x) => x.chores).map((x) => x.name);
        const preset = el.dataset.p ? [el.dataset.p] : kids;
        this._gate(() => this._openModal({ type: "chore-form", kids: preset, period: "anytime", stars: 1, days: [], emoji: "", name: "", n: 1, unit: "d" }));
        break;
      }
      case "chore-open": {
        const p = this._choreOwners().find((x) => x.name === el.dataset.p);
        const raw = p && (this._todos[p.chores] || []).find((i) => i.uid === el.dataset.uid);
        if (!raw) break;
        const c = this._parseChore(raw);
        const [emoji, name] = splitEmoji(raw.summary);
        const e = c.every;
        this._openModal({ type: "chore-form", uid: raw.uid, person: p.name, emoji, name, period: c.period, stars: c.stars, days: c.days || [], kids: [p.name],
          kind: c.dates ? "once" : "repeat", date: (c.dates || [])[0] || "", n: e ? e.n : 1, unit: e ? e.unit : c.days ? "w" : "d", start: e ? ymd(e.start) : "",
          end: e && e.until ? "on" : e && e.count ? "after" : "never", until: e && e.until ? ymd(e.until) : "", count: e && e.count });
        break;
      }
      case "chore-save": {
        const mod = this.shadowRoot.querySelector(".modal");
        const val = (n) => { const x = mod.querySelector(`[name="${n}"]:checked`) || mod.querySelector(`[name="${n}"]`); return x ? x.value : ""; };
        const f = { uid: this._modal.uid, person: this._modal.person, emoji: this._unpick(val("emoji")), name: val("name"), period: val("period") || "anytime",
          stars: Number(val("stars")) || 0, date: val("date"), kind: val("kind"), n: val("n"), unit: val("unit"), start: val("start"), end: val("end"), until: val("until"), count: val("count"), days: [...mod.querySelectorAll('[name="day"]:checked')].map((x) => Number(x.value)), kids: [...mod.querySelectorAll('[name="kid"]:checked')].map((x) => x.value) };
        el.disabled = true;
        this._saveChore(f).then((ok) => { if (ok) { this._closeModal(); this._toast(!f.uid ? "Chore added ✓" : f.kids.includes(f.person) ? "Chore updated ✓" : `Chore moved to ${f.kids.join(" and ")} ✓`); } else el.disabled = false; }).catch(() => (el.disabled = false));
        break;
      }
      case "chore-del": {
        const m = this._modal;
        const p = this._choreOwners().find((x) => x.name === m.person);
        if (!p) break;
        this._openModal({ type: "confirm", text: `Delete “${m.name}” from ${p.pool ? "the up-for-grabs pool" : `${m.person}'s chores`}?`, onYes: async () => {
          await this._svc("todo", "remove_item", { item: m.uid }, { entity_id: p.chores });
          this._toast("Chore deleted");
        } });
        break;
      }
      case "date-today": { const i = this.shadowRoot.querySelector('.modal [name="date"]'); if (i) i.value = ymd(wallNow()); break; }
      case "emoji-pick": this._setIcon(el.dataset.e); break;
      case "step": { const i = this.shadowRoot.querySelector(`.modal [name="${el.dataset.n || "cost"}"]`); if (i) i.value = Math.max(1, (Number(i.value) || 0) + Number(el.dataset.d)); break; }
      case "ch-sticker": el.disabled = true; this._addSticker(el.dataset.uid).catch(() => this._render()); break;
      case "ch-claim": el.disabled = true; this._claim(el.dataset.uid).catch(() => this._render()); break;
      case "ch-add": this._gate(() => this._openModal({ type: "challenge-form", kid: (this._people.find((x) => x.chores) || this._people[0] || {}).name, goal: 15, emoji: "", name: "", prize: "" })); break;
      case "ch-open": {
        const c = this._challenges().find((x) => x.uid === el.dataset.uid);
        if (c) this._gate(() => this._openModal({ type: "challenge-form", uid: c.uid, kid: c.person ? c.person.name : c.kid, goal: c.goal, emoji: splitEmoji(c.raw.summary)[0], name: c.name, prize: c.prize }));
        break;
      }
      case "ch-save": {
        const mod = this.shadowRoot.querySelector(".modal");
        const val = (n) => { const x = mod.querySelector(`[name="${n}"]:checked`) || mod.querySelector(`[name="${n}"]:not([type=radio])`); return x ? x.value : ""; };
        const f = { uid: this._modal.uid, emoji: this._unpick(val("emoji")), name: val("name"), kid: val("kid"), goal: val("goal"), prize: val("prize") };
        el.disabled = true;
        this._saveChallenge(f).then((ok) => { if (ok) { this._closeModal(); this._toast(f.uid ? "Challenge saved ✓" : "Challenge added ✓"); } else el.disabled = false; }).catch(() => (el.disabled = false));
        break;
      }
      case "ch-unsticker": {
        const c = this._challenges().find((x) => x.uid === (this._modal || {}).uid);
        if (!c || !c.stickers.length) break;
        const rest = c.stickers.slice(0, -1);
        this._setStickers(c, rest).then(() => {
          const n = this.shadowRoot.querySelector(".modal .ch-count"); if (n) n.textContent = `${rest.length} of ${c.goal}`;
          if (!rest.length) el.remove();
          this._toast("Sticker taken off");
        }).catch(() => {});
        break;
      }
      case "ch-del": {
        const m = this._modal;
        this._openModal({ type: "confirm", text: `Delete the “${m.name}” challenge and its stickers?`, onYes: async () => {
          await this._svc("todo", "remove_item", { item: m.uid }, { entity_id: this._config.challenges_list });
          this._toast("Challenge deleted");
        } });
        break;
      }
      case "stars-adjust": { const n = el.dataset.p; this._gate(() => this._openModal({ type: "stars", person: n, live: true })); break; }
      case "star-adj": case "star-set": case "demerit": {
        const p = this._people.find((x) => x.name === (this._modal || {}).person);
        if (!p || !p.stars) break;
        if (a === "star-adj") { this._addStars(p.stars, Number(el.dataset.d)).catch(() => {}); break; }
        if (a === "demerit") {
          const d = (this._config.demerits || [])[Number(el.dataset.i)];
          const n = d && Math.abs(Number(d.stars) || 1);
          if (n) this._addStars(p.stars, -n).then(() => this._toast(`${d.name || "Demerit"}: −${n} ⭐ for ${p.name}`)).catch(() => {});
          break;
        }
        const i = this.shadowRoot.querySelector('.modal [name="stars-to"]');
        const v = Number(i && i.value);
        if (!i || i.value === "" || !Number.isInteger(v) || v < 0) { this._toast("Enter a whole number, 0 or more"); break; }
        // an exact total is meant to overwrite, so set_value is right here
        this._svc("counter", "set_value", { value: v }, { entity_id: p.stars }).then(() => { i.value = ""; this._toast(`${p.name} now has ${v} ⭐`); }).catch(() => {});
        break;
      }
      case "rewards-edit": this._gate(() => this._openModal({ type: "rewards", edit: true, live: true })); break;
      case "rewards-back": this._openModal({ type: "rewards", edit: true, live: true }); break;
      case "reward-new": this._openModal({ type: "reward-form", emoji: "", name: "", cost: 5 }); break;
      case "reward-open": {
        const r = this._rewards().find((x) => x.uid === el.dataset.uid);
        if (r) this._openModal({ type: "reward-form", uid: r.uid, emoji: r.icon, name: r.name, cost: r.cost });
        break;
      }
      case "reward-save": {
        const mod = this.shadowRoot.querySelector(".modal");
        const q = (n) => mod.querySelector(`[name="${n}"]`).value;
        const f = { uid: this._modal.uid, emoji: this._unpick(q("emoji")), name: q("name"), cost: q("cost") };
        el.disabled = true;
        this._saveReward(f).then((ok) => { if (ok) { this._openModal({ type: "rewards", edit: true, live: true }); this._toast("Reward saved ✓"); } else el.disabled = false; }).catch(() => (el.disabled = false));
        break;
      }
      case "reward-del": {
        const m = this._modal;
        this._openModal({ type: "confirm", text: `Delete the “${m.name}” reward?`, onYes: async () => {
          await this._svc("todo", "remove_item", { item: m.uid }, { entity_id: this._config.rewards_list });
          this._openModal({ type: "rewards", edit: true, live: true });
        } });
        break;
      }
      case "pin": {
        const m = this._modal;
        if (el.dataset.d === "⌫") m.entered = m.entered.slice(0, -1); else m.entered += el.dataset.d;
        const pin = String(this._config.parent_pin);
        const dots = this.shadowRoot.querySelector(".pin-dots");
        if (m.entered.length >= pin.length) {
          if (m.entered === pin) { this._unlockedUntil = Date.now() + 5 * 60000; this._closeModal(); m.then(); break; }
          m.entered = ""; this._toast("Wrong PIN");
        }
        if (dots) dots.innerHTML = "•".repeat(m.entered.length) || "&nbsp;";
        break;
      }
      case "confirm-yes": { const m = this._modal; this._closeModal(); if (m && m.onYes) m.onYes().catch(() => {}); break; }
    }
  }

  _toast(msg) {
    const t = this.shadowRoot.querySelector(".toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(this._toastT); this._toastT = setTimeout(() => t.classList.remove("show"), 2600);
  }
  _celebrate(msg, big) {
    this._toast(msg);
    if (!big) return;
    const host = this.shadowRoot.querySelector(".confetti");
    const bits = ["🎉", "⭐", "✨", "🎊", "🌟"];
    host.innerHTML = [...Array(36)].map((_, i) => `<span style="left:${Math.random() * 100}%;animation-delay:${Math.random() * 0.6}s;font-size:${18 + Math.random() * 22}px">${bits[i % bits.length]}</span>`).join("");
    clearTimeout(this._confT); this._confT = setTimeout(() => (host.innerHTML = ""), 3200);
  }

  // Pre-fills a new card from the people, calendars and weather already in Home Assistant
  static getStubConfig(hass) {
    const ids = hass ? Object.keys(hass.states) : [];
    const cals = ids.filter((e) => e.startsWith("calendar."));
    const used = new Set();
    const people = ids.filter((e) => e.startsWith("person.")).slice(0, 6).map((pid, i) => {
      const raw = (hass.states[pid].attributes.friendly_name || pid.split(".")[1]).split(/[ _]/)[0];
      const name = raw.charAt(0).toUpperCase() + raw.slice(1);
      const first = name.toLowerCase();
      const mine = cals.filter((c) => c.split(".")[1].startsWith(first));
      mine.forEach((c) => used.add(c));
      return { name, color: ED_PALETTE[i % ED_PALETTE.length], person: pid, calendars: mine };
    });
    const family = cals.find((c) => !used.has(c) && /family|home|house/.test(c));
    const weather = ids.find((e) => e.startsWith("weather."));
    const lists = ids.filter((e) => e.startsWith("todo.") && /shopping|home|grocer/.test(e)).slice(0, 2);
    return {
      ...(weather ? { weather_entity: weather } : {}),
      people: people.length ? people : [{ name: "Me", color: ED_PALETTE[0], calendars: cals.slice(0, 1) }],
      ...(family ? { shared: [{ name: "Family", color: ED_PALETTE[4], calendars: [family] }] } : {}),
      ...(lists.length ? { lists } : {}),
    };
  }
}

const SKYFAM_CSS = `
:host([preview]) .app { height:640px; }
:host { display:block; height:100%; --bg:#f6f3ee; --card:#fff; --ink:#2e2a26; --mute:#8b8378; --line:#ece6dc; --accent:#3d6b8a; --r:22px;
  font-family: "Nunito","Quicksand","Segoe UI Rounded","SF Pro Rounded",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
* { box-sizing:border-box; }
button { font:inherit; color:inherit; background:none; border:0; cursor:pointer; text-align:left; -webkit-tap-highlight-color:transparent; }
.modal-host { display:contents; }
.app { position:relative; display:grid; grid-template-columns: 92px 1fr; grid-template-rows: minmax(0,1fr); height: calc(100dvh - var(--skyfam-offset, 56px)); background:var(--bg); color:var(--ink); overflow:hidden; }
.app.dark { --bg:#141413; --card:#232120; --ink:#f3eee6; --mute:#a59c90; --line:#363230; --accent:#7fb2d6; color-scheme:dark; }
.app.dark .card, .app.dark .wx, .app.dark .nb, .app.dark .planner { box-shadow:none; }
.app.dark .pill.allday, .app.dark .av, .app.dark .whochip input:checked + span, .app.dark .btn.primary, .app.dark .fab, .app.dark .tab.on, .app.dark .dh.today .dd { color:#141413; }
.app.dark .btn.danger { background:#4a2422; color:#ffb4ab; }
.app.dark .stars, .app.dark .bank, .app.dark .cs, .app.dark .rc, .app.dark .star-lbl { color:#f2c14e; }
.app.dark .chore.done .chk, .app.dark .todo.done .chk { color:#141413; }
.rail { display:flex; flex-direction:column; gap:6px; padding:18px 10px; background:var(--card); border-right:1px solid var(--line); }
.nav { display:flex; flex-direction:column; align-items:center; gap:4px; padding:12px 4px; border-radius:18px; color:var(--mute); font-size:12px; font-weight:700; }
.nav ha-icon { --mdc-icon-size:28px; } .nav .emo { font-size:24px; }
.nav.on { background:color-mix(in srgb, var(--accent) 14%, transparent); color:var(--accent); }
.main { display:flex; flex-direction:column; min-width:0; min-height:0; }
.top { display:flex; align-items:center; gap:22px; padding:16px 26px 10px; flex-wrap:wrap; }
.when { display:flex; flex-direction:column; }
.clock { font-size:44px; font-weight:800; letter-spacing:-1px; line-height:1; } .clock small { font-size:18px; font-weight:700; margin-left:4px; color:var(--mute); }
.date { font-size:17px; color:var(--mute); font-weight:700; margin-top:2px; }
.title { font-size:22px; font-weight:800; }
.wx { display:flex; align-items:center; gap:8px; background:var(--card); border-radius:18px; padding:8px 14px; box-shadow:0 1px 3px rgba(0,0,0,.05); }
.wx-i { font-size:28px; } .wx-t { font-size:26px; font-weight:800; } .wx-hl { color:var(--mute); font-weight:700; font-size:14px; }
.wx-days { display:flex; gap:14px; margin-left:6px; padding-left:14px; border-left:1px solid var(--line); }
.wx-d { display:flex; flex-direction:column; align-items:center; font-weight:800; font-size:15px; white-space:nowrap; line-height:1.15; }
.wx-d small { font-size:11px; color:var(--mute); text-transform:uppercase; letter-spacing:.04em; }
.chips { display:flex; gap:8px; flex-wrap:wrap; margin-left:auto; }
.chip { display:flex; align-items:center; gap:8px; padding:6px 14px 6px 6px; border-radius:999px; background:color-mix(in srgb, var(--c) 22%, var(--card)); font-weight:800; font-size:15px; transition:opacity .2s; }
.chip.off { opacity:.35; filter:grayscale(.7); }
.av { position:relative; width:32px; height:32px; border-radius:50%; background:var(--c); color:#fff; display:grid; place-items:center; font-weight:900; font-size:15px; }
.dot { position:absolute; right:-2px; bottom:-2px; width:12px; height:12px; border-radius:50%; border:2px solid var(--card); }
.av.pic { background-color:var(--c); background-size:cover; background-position:center; box-shadow:0 0 0 2px var(--c); }
.dot.home { background:#3cb371; } .dot.away { background:#c9c2b8; }
.body { flex:1; min-height:0; overflow:auto; padding:6px 22px 96px; }
.card { background:var(--card); border-radius:var(--r); padding:18px; box-shadow:0 1px 4px rgba(60,40,10,.06); }
h2 { font-size:22px; margin:0 0 12px; font-weight:900; } h3 { font-size:14px; text-transform:uppercase; letter-spacing:.08em; color:var(--mute); margin:16px 0 8px; } h3:first-of-type { margin-top:0; }
h4 { margin:14px 0 8px; font-size:15px; color:var(--mute); font-weight:800; }
.link { cursor:pointer; }
.empty { color:var(--mute); padding:30px; text-align:center; font-weight:700; } .empty.small { padding:10px 4px; text-align:left; font-size:15px; }

/* today */
.v-today { display:grid; grid-template-columns: 1.35fr 1fr 1fr; gap:18px; align-items:start; }
.col { min-width:0; }
.agenda { display:grid; grid-template-columns:74px 6px 1fr auto; align-items:center; gap:12px; width:100%; padding:10px 8px; border-radius:16px; }
.agenda:hover { background:color-mix(in srgb, var(--c) 8%, transparent); }
.agenda.past { opacity:.45; } .agenda.now { background:color-mix(in srgb, var(--c) 14%, transparent); }
.a-time { font-weight:800; font-size:15px; display:flex; flex-direction:column; } .a-time small { color:var(--mute); font-weight:700; }
.a-bar { width:6px; align-self:stretch; border-radius:6px; background:var(--c); }
.a-main { display:flex; flex-direction:column; min-width:0; } .a-title { font-weight:800; font-size:17px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.a-wx { margin-right:8px; } .a-loc { color:var(--mute); font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.a-who { background:color-mix(in srgb, var(--c) 25%, var(--card)); padding:4px 10px; border-radius:999px; font-size:13px; font-weight:800; }
.kid-mini { padding:12px; border-radius:18px; background:color-mix(in srgb, var(--c) 10%, var(--card)); margin-bottom:12px; }
.km-head { display:flex; align-items:center; gap:12px; margin-bottom:6px; } .km-head b { font-size:18px; display:block; } .km-head span { color:var(--mute); font-weight:700; font-size:14px; }
.ringw { position:relative; display:block; width:54px; height:54px; flex:none; } .ring { width:100%; height:100%; display:block; }
.ringw img { position:absolute; left:18%; top:18%; width:64%; height:64%; border-radius:50%; object-fit:cover; } .ring-bg { fill:none; stroke:color-mix(in srgb, var(--ink) 8%, transparent); stroke-width:6; }
.ring-fg { fill:none; stroke-width:6; stroke-linecap:round; transform:rotate(-90deg); transform-origin:center; transition:stroke-dashoffset .5s; } .ringw .ini { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-weight:900; font-size:17px; color:var(--ink); }
.stars { color:#b88400; font-weight:900; }
.chore-row { display:flex; align-items:center; gap:10px; width:100%; padding:9px 6px; font-weight:700; font-size:16px; border-radius:12px; }
.chk { width:28px; height:28px; border-radius:50%; border:3px solid color-mix(in srgb, var(--c, var(--accent)) 60%, transparent); flex:none; display:grid; place-items:center; font-weight:900; color:#fff; }

/* week */
.navbar { display:flex; align-items:center; gap:8px; margin:4px 0 14px; } .navbar h2 { margin:0 0 0 10px; }
.nb { background:var(--card); border-radius:14px; padding:8px 16px; font-size:22px; font-weight:900; box-shadow:0 1px 3px rgba(0,0,0,.05); } .today-btn { font-size:16px; }
.v-week { display:flex; flex-direction:column; padding-bottom:16px; }
.week { flex:1; min-height:0; display:grid; grid-template-columns:repeat(7, minmax(0,1fr)); gap:10px; }
.wcol { background:var(--card); border-radius:20px; padding:10px; display:flex; flex-direction:column; gap:6px; min-height:0; overflow:auto; }
.wcol.today { box-shadow: inset 0 0 0 3px var(--accent); } .wcol.pastday { opacity:.7; }
.dh { display:flex; align-items:baseline; gap:6px; padding:2px 4px 6px; border-bottom:1px solid var(--line); flex-wrap:wrap; }
.dn { font-weight:800; color:var(--mute); text-transform:uppercase; font-size:13px; } .dd { font-size:24px; font-weight:900; }
.dh.today .dd { background:var(--accent); color:#fff; border-radius:12px; padding:0 8px; }
.df { margin-left:auto; font-size:13px; font-weight:800; color:var(--mute); }
.wlist { display:flex; flex-direction:column; gap:6px; flex:1; }
.pill { display:block; width:100%; padding:7px 9px; border-radius:12px; background:color-mix(in srgb, var(--c) 22%, var(--card)); border-left:5px solid var(--c); font-size:14px; font-weight:700; line-height:1.25; overflow:hidden; text-overflow:ellipsis; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; }
.pill.allday { background:var(--c); color:#fff; border-left:0; } .pill.past { opacity:.5; }
.wadd { color:var(--mute); font-size:22px; text-align:center; border-radius:12px; padding:4px; } .wadd:hover { background:var(--line); }

/* month */
.v-month { display:flex; flex-direction:column; padding-bottom:16px; }
.month { flex:1; min-height:0; display:grid; grid-template-columns:repeat(7, minmax(0,1fr)); grid-template-rows:auto repeat(6, minmax(78px, 1fr)); gap:6px; }
.mh { text-align:center; font-weight:800; color:var(--mute); text-transform:uppercase; font-size:13px; padding:4px; }
.mc { background:var(--card); border-radius:14px; min-height:0; padding:6px; display:flex; flex-direction:column; gap:3px; cursor:pointer; overflow:hidden; }
.mc.out { opacity:.45; } .mc.today { box-shadow: inset 0 0 0 3px var(--accent); }
.mcd { font-weight:900; font-size:15px; }
.mp { flex:none; font-size:12px; font-weight:700; padding:2px 6px; border-radius:7px; background:color-mix(in srgb, var(--c) 25%, var(--card)); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.more { flex:none; font-size:12px; color:var(--mute); font-weight:800; }

/* chores */
.chores { display:grid; grid-template-columns:repeat(auto-fit, minmax(300px, 1fr)); gap:18px; }
.kid { background:color-mix(in srgb, var(--c) 9%, var(--card)); }
.chores .side { display:flex; flex-direction:column; gap:18px; min-width:0; }
.chores .side > * { flex:1 1 0; min-height:220px; overflow-y:auto; } /* equal halves of the column; a long list scrolls inside its card */
.chores.editing .side > * { flex:none; overflow:visible; } /* full height while editing, so drag-to-reorder reaches every row */
.kid-head { display:flex; align-items:center; gap:14px; } .kh-txt { flex:1; } .kh-txt b { font-size:24px; display:block; } .kh-txt span { color:var(--mute); font-weight:700; }
.kid-head .ringw { width:68px; height:68px; } .kid-head .ringw .ini { font-size:21px; }
.bank { display:flex; flex-direction:column; align-items:center; background:var(--card); border-radius:18px; padding:8px 14px; font-size:22px; font-weight:900; color:#b88400; } .bank small { font-size:12px; color:var(--mute); }
.chore { display:flex; align-items:center; gap:14px; width:100%; background:var(--card); border-radius:18px; padding:14px; margin-bottom:8px; font-size:19px; font-weight:800; transition:transform .1s; }
.chore:active { transform:scale(.98); }
.chore .chk { width:38px; height:38px; font-size:20px; }
.chore.done .chk, .todo.done .chk { background:var(--c, var(--accent)); border-color:var(--c, var(--accent)); }
.chore.done .ct { text-decoration:line-through; color:var(--mute); }
.ct { flex:1; } .cs { font-size:15px; color:#b88400; } .cd { font-size:13px; font-weight:700; opacity:.7; }
.chore.offday { opacity:.5; }

/* lists */
.lists { display:grid; grid-template-columns:repeat(auto-fit, minmax(340px, 1fr)); gap:18px; align-items:start; }
.tabs { display:flex; gap:8px; margin:4px 0 14px; flex-wrap:wrap; }
.tab { background:var(--card); padding:10px 18px; border-radius:999px; font-weight:800; font-size:16px; display:flex; gap:8px; align-items:center; }
.tab span { background:var(--line); border-radius:999px; padding:0 8px; font-size:13px; } .tab.on { background:var(--accent); color:#fff; } .tab.on span { background:rgba(255,255,255,.25); }
.add { width:100%; border:2px solid var(--line); background:var(--bg); border-radius:16px; padding:12px 14px; font:inherit; font-size:16px; font-weight:700; color:var(--ink); margin-bottom:8px; outline:none; }
.add:focus { border-color:var(--accent); }
.todo { display:flex; align-items:center; gap:12px; width:100%; padding:10px 4px; border-bottom:1px solid var(--line); font-weight:700; font-size:16px; }
.todo .chk { --c:var(--accent); width:26px; height:26px; }
.tt { display:flex; flex-direction:column; } .tt small { color:var(--mute); font-size:13px; }
.todo.done .tt { text-decoration:line-through; color:var(--mute); }
.showdone { color:var(--accent); font-weight:800; padding:12px 4px; }
.cnt { background:var(--line); border-radius:999px; padding:0 10px; font-size:15px; vertical-align:middle; }
.v-today .todos { max-height:60vh; overflow:auto; }
.lists-col { display:flex; flex-direction:column; gap:18px; }
.v-today .stacked .todos { max-height:none; overflow:visible; }
.stacked h2 { font-size:19px; margin-bottom:8px; } .stacked .add { padding:9px 12px; font-size:15px; } .stacked .todo { padding:8px 4px; }

/* modal, fab, toast */
.fab { position:absolute; right:28px; bottom:28px; width:66px; height:66px; border-radius:50%; background:var(--accent); color:#fff; font-size:34px; font-weight:400; text-align:center; box-shadow:0 6px 18px rgba(0,0,0,.2); z-index:3; }
.scrim { position:absolute; inset:0; background:rgba(30,25,20,.35); display:grid; place-items:center; z-index:10; padding:16px; }
.modal { position:relative; background:var(--card); border-radius:26px; padding:24px; width:min(520px, 100%); max-height:90%; overflow:auto; box-shadow:0 20px 60px rgba(0,0,0,.25); display:flex; flex-direction:column; gap:12px; }
.modal h2 { margin:0; } .modal p { margin:0; font-weight:600; } .m-when { color:var(--mute); font-weight:800 !important; }
.m-bar { height:8px; border-radius:8px; background:var(--c); } .m-desc { white-space:pre-wrap; color:var(--mute); }
.in { border:2px solid var(--line); background:var(--bg); border-radius:14px; padding:12px; font:inherit; font-size:16px; font-weight:700; color:var(--ink); width:100%; }
.row { display:flex; gap:10px; align-items:center; } .row.end { justify-content:flex-end; } .times span { font-weight:800; color:var(--mute); }
.cb { display:flex; gap:6px; align-items:center; font-weight:800; white-space:nowrap; }
.who { display:flex; flex-wrap:wrap; gap:8px; }
.whochip input { display:none; } .whochip span { display:block; padding:8px 14px; border-radius:999px; border:2px solid var(--c); font-weight:800; cursor:pointer; }
.whochip input:checked + span { background:var(--c); color:#fff; }
.btn { padding:12px 20px; border-radius:14px; background:var(--line); font-weight:800; } .btn.primary { background:var(--accent); color:#fff; }
.btn:disabled { opacity:.5; }
.modal:has(input[name="allDay"]:checked) .times { display:none; }
.rr-more { display:none; flex-direction:column; gap:10px; } .modal:has(select[name="repeat"] option:checked:not([value=""])) .rr-more { display:flex; }
.rr-days { display:none; }
.ev-line { align-items:center; gap:8px; flex-wrap:wrap; font-weight:700; color:var(--mute); } .in.num { width:76px; flex:none; } .ev-line select { flex:none; width:auto; min-width:110px; } .ev-from { display:flex; align-items:center; gap:8px; flex:1; min-width:200px; }
.ev-once, .ev-days, .ev-until, .ev-count { display:none; }
.modal:has([name="kind"][value="once"]:checked) .ev-once { display:block; } .modal:has([name="kind"][value="once"]:checked) .ev-rep { display:none; }
.modal:has(select[name="unit"] option:checked[value="w"]) .ev-days { display:block; }
.modal:has([name="end"][value="on"]:checked) .ev-until { display:block; } .modal:has([name="end"][value="after"]:checked) .ev-count { display:flex; align-items:center; gap:8px; font-weight:700; color:var(--mute); }
.ev-ends { display:flex; flex-wrap:wrap; align-items:center; gap:8px; } .ev-ends .row { align-items:center; gap:8px; min-height:48px; } .ev-line span { white-space:nowrap; } .modal:has(select[name="repeat"] option:checked[value^="WEEKLY"]) .rr-days { display:flex; }
.rr-until { align-items:center; gap:10px; font-weight:700; color:var(--mute); } .rr-until span { white-space:nowrap; }
textarea.in { resize:vertical; font-weight:500; } .row.wrap { flex-wrap:wrap; }
.a-whos { display:flex; flex-wrap:wrap; gap:4px; justify-content:flex-end; } p.a-whos { justify-content:flex-start; }
.pill.multi, .pl-ev.multi { border-image:linear-gradient(var(--c) 50%, var(--c2) 50%) 1; }
.pill.allday.multi, .m-bar.multi { background:linear-gradient(90deg, var(--c) 50%, var(--c2) 50%); }
.agenda.multi .a-bar { background:linear-gradient(var(--c) 50%, var(--c2) 50%); }
.mp.multi { background:linear-gradient(90deg, color-mix(in srgb, var(--c) 25%, var(--card)) 50%, color-mix(in srgb, var(--c2) 25%, var(--card)) 50%); }
.rewards { display:grid; grid-template-columns:repeat(auto-fill, minmax(140px,1fr)); gap:10px; }
.reward { display:flex; flex-direction:column; align-items:center; gap:4px; background:var(--bg); border-radius:18px; padding:14px; font-weight:800; text-align:center; }
.reward .ri { font-size:34px; } .reward .rc { color:#b88400; } .reward.locked { opacity:.45; }
.toast { position:absolute; left:50%; bottom:28px; transform:translate(-50%, 40px); background:var(--ink); color:var(--card); padding:12px 22px; border-radius:999px; font-weight:800; opacity:0; transition:.25s; pointer-events:none; z-index:20; }
.toast.show { opacity:1; transform:translate(-50%, 0); }
.confetti { position:absolute; inset:0; pointer-events:none; overflow:hidden; z-index:15; }
.confetti span { position:absolute; top:-40px; animation:fall 2.6s ease-in forwards; }
@keyframes fall { to { transform: translateY(110vh) rotate(540deg); opacity:.8; } }

/* theme button */
.themebtn { display:flex; align-items:center; gap:6px; background:var(--card); border-radius:999px; padding:8px 14px; font-weight:800; font-size:14px; color:var(--mute); box-shadow:0 1px 3px rgba(0,0,0,.05); }
ha-icon.ei { --mdc-icon-size:1.15em; vertical-align:-.2em; } ha-icon.ei[icon="mdi:star"] { color:#f5b400; }
.themebtn { font-size:18px; } .themebtn span { font-size:13px; }
.hbtn { text-decoration:none; } .hbtn ha-icon { --mdc-icon-size:20px; }

/* planner */
.v-planner { display:flex; flex-direction:column; padding-bottom:16px; }
.planner { flex:1; min-height:0; display:flex; flex-direction:column; background:var(--card); border-radius:22px; overflow:hidden; box-shadow:0 1px 4px rgba(60,40,10,.06); }
.pl-top { position:sticky; top:0; z-index:4; background:var(--card); border-bottom:1px solid var(--line); min-width:fit-content; }
.pl-heads { display:grid; padding:10px 0 6px; }
.pl-allrow { display:grid; }
.pl-head { display:flex; align-items:center; gap:8px; padding:0 10px; font-size:17px; min-width:0; }
.pl-head b { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.pl-scroll { flex:1; min-height:0; overflow:auto; }
.pl-body { display:grid; position:relative; min-width:fit-content; padding-top:10px; }
.pl-col { border-left:1px solid var(--line); min-width:0; }
.pl-all { min-height:34px; padding:4px; display:flex; flex-direction:column; gap:4px; border-left:1px solid var(--line); min-width:0; }
.pl-all .pill { -webkit-line-clamp:1; padding:4px 8px; font-size:13px; }
.pl-all-label { font-size:11px; font-weight:800; color:var(--mute); text-transform:uppercase; align-self:center; text-align:center; }
.pl-grid { position:relative; }
.pl-hr { position:absolute; left:0; right:0; border-top:1px solid var(--line); }
.pl-hr span { position:absolute; top:-9px; right:8px; font-size:12px; font-weight:800; color:var(--mute); background:var(--card); padding:0 2px; }
.pl-times .pl-grid { border-right:0; }
.pl-slot { position:absolute; left:0; right:0; border-top:1px solid var(--line); cursor:pointer; }
.pl-slot:hover { background:color-mix(in srgb, var(--c) 7%, transparent); }
.pl-ev { position:absolute; z-index:1; display:flex; flex-direction:column; gap:1px; padding:5px 8px; border-radius:10px; background:color-mix(in srgb, var(--c) 24%, var(--card)); border-left:5px solid var(--c); overflow:hidden; text-align:left; }
.pl-ev b { font-size:14px; line-height:1.2; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.pl-ev span { font-size:12px; color:var(--mute); font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.pl-ev.short { flex-direction:row; align-items:center; gap:6px; padding:2px 8px; } .pl-ev.past { opacity:.5; }
.pl-now { position:absolute; left:var(--plt, 64px); right:0; height:2px; background:#e0453a; z-index:2; pointer-events:none; margin-top:10px; }
.pl-now::before { content:""; position:absolute; left:-6px; top:-5px; width:12px; height:12px; border-radius:50%; background:#e0453a; }

/* editing */
.chorebar { display:flex; gap:10px; margin:4px 0 14px; flex-wrap:wrap; }
.btn.on { background:var(--accent); color:#fff; } .btn.danger { background:#f8dcd8; color:#a3271b; } .grow { flex:1; }
.chores.editing .chore { box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--c) 45%, transparent); }
.pen { font-size:18px; opacity:.7; }
.grip { font-size:22px; color:var(--mute); cursor:grab; touch-action:none; padding:4px 2px; margin:-4px 0; }
.chore.dragging { opacity:.85; transform:scale(1.03); box-shadow:0 6px 18px rgba(0,0,0,.18); z-index:1; position:relative; }
.addrow { width:100%; text-align:center; padding:14px; border-radius:18px; border:2px dashed color-mix(in srgb, var(--c) 55%, transparent); color:var(--mute); font-weight:800; font-size:16px; margin-top:4px; }
.lbl { font-weight:800; color:var(--mute); font-size:13px; text-transform:uppercase; letter-spacing:.06em; margin-top:4px; }
.in.emoji { width:72px; flex:none; text-align:center; font-size:24px; padding:8px; } .in.emoji.mdi { width:200px; font-size:15px; text-align:left; }
.emojis { display:flex; flex-wrap:wrap; gap:2px; } .emojis button { font-size:24px; padding:4px 6px; border-radius:10px; } .emojis button:hover { background:var(--line); } .ipick { display:block; margin-top:8px; }
.in.cost { width:90px; text-align:center; font-size:20px; } .star-lbl { font-weight:800; color:#b88400; } .btn.step { font-size:22px; padding:8px 18px; }
.rw-list { display:flex; flex-direction:column; gap:8px; }
.rw-row { display:flex; align-items:center; gap:12px; padding:12px 14px; background:var(--bg); border-radius:16px; font-weight:800; font-size:17px; }
.rw-row .ri { font-size:28px; } .rw-row .rn { flex:1; } .rw-row .rc { color:#b88400; }
.pin-dots { font-size:40px; letter-spacing:12px; text-align:center; min-height:52px; }
.pad { display:grid; grid-template-columns:repeat(3, 1fr); gap:10px; } .pad button { background:var(--bg); border-radius:16px; padding:16px; font-size:26px; font-weight:900; text-align:center; }

/* owed rewards */
.owed { background:color-mix(in srgb, #d9a400 9%, var(--card)); }
.owed-list { display:flex; flex-direction:column; gap:8px; }
.owed-row { display:flex; align-items:center; gap:10px; background:var(--card); border-radius:16px; padding:10px 12px; border-left:5px solid var(--c); }
.owed-row .ri { font-size:28px; } .owed-row .on { flex:1; display:flex; flex-direction:column; min-width:0; }
.owed-row .on b { font-size:17px; } .owed-row small { color:var(--mute); font-weight:700; font-size:13px; }
.kidtag { color:var(--c); font-weight:900; }
.chals { display:grid; grid-template-columns:repeat(auto-fit, minmax(340px, 1fr)); gap:18px; align-items:start; }
.chal { background:color-mix(in srgb, var(--c) 9%, var(--card)); display:flex; flex-direction:column; gap:14px; }
.ch-head { display:flex; align-items:center; gap:12px; } .ch-i { font-size:44px; line-height:1; }
.ch-t { flex:1; min-width:0; display:flex; flex-direction:column; } .ch-t b { font-size:22px; } .ch-t > span { color:var(--mute); font-weight:700; }
.ch-pen { font-size:18px; padding:8px; border-radius:12px; opacity:.6; }
.stks { display:grid; grid-template-columns:repeat(auto-fill, minmax(46px, 1fr)); gap:8px; }
.stk { aspect-ratio:1; display:grid; place-items:center; border-radius:50%; border:2px dashed color-mix(in srgb, var(--c) 45%, var(--line)); color:var(--mute); font-weight:800; font-size:14px; }
.stk.on { border:0; background:var(--card); font-size:28px; box-shadow:0 1px 4px rgba(0,0,0,.1); }
.stk.prize { border-style:solid; font-size:24px; }
.btn.big { padding:16px 20px; font-size:18px; border-radius:18px; text-align:center; }
.owed-row.done { opacity:.55; } .owed-row.done b { text-decoration:line-through; }
.btn.sm { padding:8px 12px; font-size:14px; border-radius:12px; }
.waiting { background:color-mix(in srgb, #d9a400 14%, var(--card)); padding:10px 14px; border-radius:14px; font-weight:700 !important; }

/* tablet portrait / small */
@media (max-width: 1100px) { .wx-d:nth-child(n+4) { display:none; } }
@media (max-width: 900px) { .wx-days { display:none; } }
@media (max-width: 1100px) { .v-today { grid-template-columns:1fr 1fr; } .v-today .sched { grid-row: span 2; } }
@media (min-width: 761px) { .phoneonly { display:none; } }
@media (max-width: 760px) { .nophone { display:none; } .chores .side > * { flex:none; min-height:0; overflow:visible; } } /* phones: one column, so no scroll box inside the page's scroll */
@media (max-width: 760px) {
  .app { grid-template-columns:1fr; grid-template-rows:minmax(0,1fr) auto; }
  .rail { order:2; flex-direction:row; justify-content:space-around; padding:6px 4px calc(6px + env(safe-area-inset-bottom)); border-right:0; border-top:1px solid var(--line); }
  .nav { padding:6px 8px; font-size:11px; }
  .title { display:none; } .wx-days { display:none; }
  .top { padding:12px 14px 6px; gap:12px; } .clock { font-size:32px; } .chips { margin-left:0; width:100%; overflow-x:auto; flex-wrap:nowrap; }
  .chip { flex:none; }
  .body { padding:4px 12px 90px; }
  .v-today { grid-template-columns:1fr; }
  .v-week { display:block; } .week { display:flex; flex-direction:column; } .wcol { overflow:visible; } .wcol.pastday { display:none; }
  .month { gap:3px; } .mc { min-height:62px; padding:4px; } .mp { font-size:10px; padding:1px 4px; } .mp b { display:none; } .more { font-size:10px; }
  .fab { right:16px; bottom:84px; width:58px; height:58px; }
  .toast { bottom:90px; }
  .agenda { grid-template-columns:62px 5px 1fr; } .agenda .a-who { display:none; }
  .themebtn span { display:none; }
  .v-planner { padding-bottom:84px; }
  .planner { --plt:46px; --plc:118px; }
  .nav { padding:6px 4px; }
}
`;

/* ---------- visual editor ---------- */
const ED_PALETTE = ["#f6bf26", "#e67c73", "#4fc3f7", "#66bb6a", "#ab47bc", "#f48fb1", "#90a4ae", "#ff8a65", "#7986cb", "#4db6ac"];
const edEnt = (domain, multiple) => ({ entity: { filter: { domain }, ...(multiple ? { multiple: true } : {}) } });
const edSelect = (options) => ({ select: { mode: "dropdown", options } });
const edNum = (min, max, unit) => ({ number: { min, max, mode: "box", ...(unit ? { unit_of_measurement: unit } : {}) } });

const ED_LABELS = {
  title: "Title", weather_entity: "Weather", default_view: "Start on", theme: "Default theme",
  first_day: "Week starts on", idle_return_minutes: "Return to start view when idle",
  name: "Name", initials: "Initials", calendars: "Calendars", add_calendar: "New events go to",
  person: "Person (photo and home / away dot)", picture: "Picture URL", hide_pictures: "Use initials instead of photos", icons: "Icons", chores: "Chore list", stars: "Star counter",
  prefix_titles: "Title new events \"[Name] - Event\"", read_only: "Read only",
  entity: "To-do list", today: "Show on Today", today_list_items: "Items per list on Today", rewards_list: "Rewards list", rewards_owed_list: "Owed rewards list", challenges_list: "Challenges list", grabs_list: "Up for grabs list", demerits: "Demerits", parent_pin: "Parent PIN",
  planner_start_hour: "Day starts at (hour)", planner_end_hour: "Day ends at (hour)",
  planner_hour_height: "Hour height", planner_shared_name: "Shared column name",
  height_offset: "Height offset", tabs: "Tabs", header_buttons: "Header buttons", today_past_events: "Past events on Today", event_weather: "Show the forecast on Today's events",
};
const ED_HELP = {
  idle_return_minutes: "0 turns this off",
  today: "Turn on for each list you want on the Today screen. They stack in order. With none on, the first list shows",
  picture: "Optional. Leave blank to use the person's photo from Home Assistant. Files in /config/www are /local/name.jpg",
  add_calendar: "Leave blank to use the first calendar",
  chores: "A Local To-do list. Each chore's description holds its time of day, stars and optional days or a date, like \"morning 2⭐ mon,thu\" or \"anytime 1⭐ 2026-11-04\"",
  stars: "A counter helper that holds this person's star balance",
  read_only: "Hidden from the New event picker",
  rewards_list: "A Local To-do list. Each item is a reward and its description is the cost, like \"10⭐\"",
  today_list_items: "When more than one list shows on Today, each shows this many items, then a \"+ more\" link",
  rewards_owed_list: "A Local To-do list. Each redeemed reward is added here until a parent marks it given",
  grabs_list: "A Local To-do list of chores any kid can grab for the day. Same format as a chore chart. A grabbed chore goes to that kid's chart for today and back to the pool overnight",
  challenges_list: "A Local To-do list for the Challenges tab: do one thing every day, get a sticker, win a prize. The tab shows once this is set",
  demerits: "Quick buttons on the Adjust stars screen that take stars away, like \"Hitting\" for 3",
  parent_pin: "Asked before editing chores or rewards. Leave blank for no PIN",
  planner_shared_name: "Defaults to the first shared calendar's name",
  height_offset: "Leave blank to size automatically",
  theme: "Each screen can still switch with the header button",
  icons: "Material Design icons are for screens that show emoji as empty squares, like HAOS kiosk browsers. Chores, rewards and challenges can also use an mdi: name as their icon",
  tabs: "Drag to reorder. Untick a tab to hide it",
  header_buttons: "Your own shortcuts next to the theme button: a name, an icon (emoji or mdi:), and a link (e.g. ks://camera for Kiosk Satellite) or a tap action (e.g. a browser_mod popup). Show on: hide it on phones or show it only on phones",
  event_weather: "Uses the weather entity's hourly forecast, or the daily one when there's no hourly",
};

const ED_SCHEMA = {
  general: [
    { name: "title", selector: { text: {} } },
    { name: "weather_entity", selector: edEnt("weather") },
    { type: "grid", name: "", schema: [
      { name: "default_view", selector: edSelect(NAV.map((n) => ({ value: n.id, label: n.label }))) },
      { name: "theme", selector: edSelect(THEMES.map((t) => ({ value: t.id, label: `${t.icon} ${t.label}` }))) },
      { name: "first_day", selector: edSelect([{ value: "0", label: "Sunday" }, { value: "1", label: "Monday" }]) },
      { name: "idle_return_minutes", selector: edNum(0, 240, "min") },
    ] },
    { type: "grid", name: "", schema: [
      { name: "hide_pictures", selector: { boolean: {} } },
      { name: "icons", selector: edSelect([{ value: "emoji", label: "Emoji" }, { value: "mdi", label: "Material Design" }]) },
    ] },
    { name: "tabs", selector: { select: { multiple: true, reorder: true, options: NAV.map((n) => ({ value: n.id, label: n.label })) } } },
    { type: "grid", name: "", schema: [
      { name: "today_past_events", selector: edSelect([{ value: "dim", label: "Greyed out" }, { value: "hide", label: "Hidden" }]) },
      { name: "event_weather", selector: { boolean: {} } },
    ] },
    { name: "header_buttons", selector: { object: { multiple: true, label_field: "name", fields: {
      name: { label: "Name", selector: { text: {} } },
      icon: { label: "Icon (emoji or mdi:...)", selector: { text: {} } },
      url: { label: "Link (or use a tap action)", selector: { text: {} } },
      tap_action: { label: "Tap action (instead of a link)", selector: { ui_action: {} } },
      show_on: { label: "Show on", selector: edSelect([{ value: "all", label: "All screens" }, { value: "not_phone", label: "Not on phones" }, { value: "phone", label: "Phones only" }]) },
    } } } },
  ],
  person: [
    { type: "grid", name: "", schema: [{ name: "name", required: true, selector: { text: {} } }, { name: "initials", selector: { text: {} } }] },
    { name: "calendars", selector: edEnt("calendar", true) },
    { name: "add_calendar", selector: edEnt("calendar") },
    { name: "person", selector: edEnt("person") },
    { name: "picture", selector: { text: {} } },
    { type: "grid", name: "", schema: [{ name: "chores", selector: edEnt("todo") }, { name: "stars", selector: edEnt("counter") }] },
    { name: "prefix_titles", selector: { boolean: {} } },
  ],
  shared: [
    { name: "name", required: true, selector: { text: {} } },
    { name: "calendars", selector: edEnt("calendar", true) },
    { name: "add_calendar", selector: edEnt("calendar") },
    { name: "read_only", selector: { boolean: {} } },
  ],
  list: [
    { type: "grid", name: "", schema: [{ name: "entity", required: true, selector: edEnt("todo") }, { name: "name", selector: { text: {} } }] },
    { name: "today", selector: { boolean: {} } },
  ],
  chores: [
    { name: "rewards_list", selector: edEnt("todo") },
    { name: "rewards_owed_list", selector: edEnt("todo") },
    { name: "challenges_list", selector: edEnt("todo") },
    { name: "grabs_list", selector: edEnt("todo") },
    { name: "demerits", selector: { object: { multiple: true, label_field: "name", fields: {
      name: { label: "Name", selector: { text: {} } },
      icon: { label: "Icon (emoji or mdi:...)", selector: { text: {} } },
      stars: { label: "Stars to take away", selector: edNum(1, 100) },
    } } } },
    { name: "parent_pin", selector: { text: { type: "password" } } },
  ],
  planner: [
    { type: "grid", name: "", schema: [
      { name: "planner_start_hour", selector: edNum(0, 23) },
      { name: "planner_end_hour", selector: edNum(1, 24) },
      { name: "planner_hour_height", selector: edNum(32, 160, "px") },
      { name: "planner_shared_name", selector: { text: {} } },
    ] },
  ],
  advanced: [{ name: "height_offset", selector: edNum(0, 400, "px") }],
};

const ED_ORDER = ["type", "title", "weather_entity", "default_view", "theme", "first_day", "idle_return_minutes", "hide_pictures", "icons", "tabs", "today_past_events", "event_weather", "header_buttons", "people", "shared", "lists",
  "rewards_list", "rewards_owed_list", "challenges_list", "grabs_list", "rewards", "demerits", "parent_pin", "planner_start_hour", "planner_end_hour", "planner_hour_height", "planner_shared_name", "height_offset", "today_list_items"];
const ED_ITEM_ORDER = ["name", "initials", "color", "calendars", "add_calendar", "person", "picture", "chores", "stars", "prefix_titles", "read_only", "entity", "today"];

const edClean = (o, order) => {
  const out = {};
  const keys = [...order.filter((k) => k in o), ...Object.keys(o).filter((k) => !order.includes(k))];
  keys.forEach((k) => {
    const v = o[k];
    if (v === undefined || v === null || v === "" || v === false || (Array.isArray(v) && !v.length && k !== "people")) return;
    out[k] = v;
  });
  return out;
};

/* ---------- setup: create the lists, counters and reset automation from the editor (admin only) ---------- */
const SF_RESET_ID = "skyfam_reset_chores";
const sfErr = (e) => (e && (e.message || (e.body && e.body.message) || e.error)) || String(e);
// the new entity shows up in the registry a moment after the config entry or helper is created
async function sfRegistryFind(hass, pred) {
  for (let t = 0; t < 20; t++) {
    const e = (await hass.callWS({ type: "config/entity_registry/list" })).find(pred);
    if (e) return e.entity_id;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("it was created, but its entity didn't show up yet. Pick it from the dropdown");
}
async function sfCreateTodo(hass, name) {
  const f = await hass.callApi("POST", "config/config_entries/flow", { handler: "local_todo", show_advanced_options: false });
  const r = await hass.callApi("POST", `config/config_entries/flow/${f.flow_id}`, { todo_list_name: name });
  if (r.type !== "create_entry") throw new Error(r.reason === "already_configured" ? `a list called "${name}" already exists. Pick it from the dropdown` : `Home Assistant said ${r.reason || r.type}`);
  return sfRegistryFind(hass, (e) => e.config_entry_id === r.result.entry_id);
}
async function sfCreateCounter(hass, name) {
  // step 1 matters: _addStars increments one star at a time
  const item = await hass.callWS({ type: "counter/create", name, icon: "mdi:star", initial: 0, minimum: 0, step: 1, restore: true });
  return sfRegistryFind(hass, (e) => e.platform === "counter" && e.unique_id === item.id);
}
// same as examples/reset-chores-automation.yaml
const sfResetAutomation = (charts) => ({
  alias: "Chore charts: reset overnight",
  description: "Reopens completed chores and removes past one-off chores on the kids' chore charts each night. Made by SkyFam; press the button in the card editor again after adding a kid.",
  mode: "single",
  triggers: [{ trigger: "time", at: "00:05:00" }],
  actions: [{ repeat: { for_each: charts, sequence: [
    { variables: { chart: "{{ repeat.item }}" } },
    { action: "todo.get_items", target: { entity_id: "{{ chart }}" }, data: { status: ["needs_action", "completed"] }, response_variable: "all" },
    { variables: {
      today: "{{ now().date() | string }}",
      old: "{% set ns = namespace(uids=[]) %} {% for i in all[chart]['items'] %} {% set d = (i.description or '') | regex_findall('\\d{4}-\\d{2}-\\d{2}') %} {% if d and d | max < today %}{% set ns.uids = ns.uids + [i.uid] %}{% endif %} {% endfor %} {{ ns.uids }}",
      reopen: "{{ all[chart]['items'] | selectattr('status', 'eq', 'completed') | map(attribute='uid') | reject('in', old) | list }}",
    } },
    { if: "{{ old | count > 0 }}", then: [{ action: "todo.remove_item", target: { entity_id: "{{ chart }}" }, data: { item: "{{ old }}" } }] },
    { repeat: { for_each: "{{ reopen }}", sequence: [{ action: "todo.update_item", target: { entity_id: "{{ chart }}" }, data: { item: "{{ repeat.item }}", status: "needs_action" } }] } },
  ] } }],
});

class SkyFamCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._open = new Set(["general", "people"]);
    this._forms = [];
    this._busy = new Set();
    this._setupErr = {};
    this._setupDone = new Set();
    this.shadowRoot.addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-setup]");
      if (b) this._onSetup(b.dataset.setup);
    });
  }

  _canSetup() { const h = this._hass; return !!(h && h.callWS && h.callApi); }

  _setupHtml(key) {
    const c = this._config, h = this._hass;
    if (!this._canSetup()) return "";
    if (h.user && !h.user.is_admin) return key === "chores" ? `<small>An admin can create the chore lists, star counters and rewards lists from here.</small>` : "";
    const err = this._setupErr[key] ? `<div class="err">Couldn't finish: ${esc(this._setupErr[key])}</div>` : "";
    const btn = (k, label, help) => `<div class="setup"><button data-setup="${k}" ${this._busy.has(k) ? "disabled" : ""}>${this._busy.has(k) ? "Creating…" : label}</button>${help ? `<small>${help}</small>` : ""}${this._setupErr[k] ? `<div class="err">Couldn't finish: ${esc(this._setupErr[k])}</div>` : ""}</div>`;
    if (key.startsWith("people-")) {
      const p = c.people[Number(key.split("-")[1])];
      if (!p || (p.chores && p.stars)) return err;
      const what = !p.chores && !p.stars ? "chore list and star counter" : !p.chores ? "chore list" : "star counter";
      return btn(key, `✨ Create a ${what} for ${esc(p.name || "this person")}`, "For kids. Makes a Local To-do list and a counter helper in Home Assistant and fills them in here");
    }
    const out = [];
    if (!c.rewards_list || !c.rewards_owed_list) out.push(btn("rewards", "✨ Create rewards lists", "Makes \"SkyFam Rewards\" and \"SkyFam Rewards Owed\" Local To-do lists and fills them in here"));
    if (!c.challenges_list) out.push(btn("challenges", "🏆 Create a challenges list", "Makes a \"SkyFam Challenges\" Local To-do list and turns on the Challenges tab"));
    if (!c.grabs_list) out.push(btn("grabs", "🙌 Create an up-for-grabs list", "Makes a \"SkyFam Up for Grabs\" Local To-do list: chores any kid can claim for the day. Then update the nightly reset so claimed chores come back"));
    const kids = c.people.filter((p) => p.chores);
    if (kids.length) {
      const exists = this._setupDone.has("reset") || Object.values(h.states || {}).some((s) => s.entity_id && s.entity_id.startsWith("automation.") && s.attributes && s.attributes.id === SF_RESET_ID);
      out.push(btn("reset", `🌙 ${exists ? "Update" : "Create"} the nightly chore reset`, `An automation that reopens finished chores at 00:05 and deletes past one-off chores for ${esc(kids.map((p) => p.name).join(", "))}${c.grabs_list ? " and the up-for-grabs pool" : ""}. Press again after you add a kid`));
    }
    return out.join("");
  }

  _refreshSetup() {
    if (!this.shadowRoot) return;
    // only touch the DOM when something changed, so a state update can't swallow a click mid-press
    this.shadowRoot.querySelectorAll("[data-setup-box]").forEach((b) => { const v = this._setupHtml(b.dataset.setupBox); if (b._v !== v) { b._v = v; b.innerHTML = v; } });
  }

  async _onSetup(key) {
    if (this._busy.has(key)) return;
    this._busy.add(key);
    delete this._setupErr[key];
    this._refreshSetup();
    const h = this._hass;
    // re-read this._config after each await: Home Assistant may hand the editor a fresh copy of the config meanwhile
    const put = (fn) => { fn(this._config); this._emit(); };
    try {
      if (key === "rewards") {
        if (!this._config.rewards_list) { const e = await sfCreateTodo(h, "SkyFam Rewards"); put((c) => (c.rewards_list = e)); }
        if (!this._config.rewards_owed_list) { const e = await sfCreateTodo(h, "SkyFam Rewards Owed"); put((c) => (c.rewards_owed_list = e)); }
      } else if (key === "challenges") {
        if (!this._config.challenges_list) { const e = await sfCreateTodo(h, "SkyFam Challenges"); put((c) => (c.challenges_list = e)); }
      } else if (key === "grabs") {
        if (!this._config.grabs_list) { const e = await sfCreateTodo(h, "SkyFam Up for Grabs"); put((c) => (c.grabs_list = e)); }
      } else if (key === "reset") {
        await h.callApi("POST", `config/automation/config/${SF_RESET_ID}`, sfResetAutomation([...this._config.people.map((p) => p.chores), this._config.grabs_list].filter(Boolean)));
        this._setupDone.add("reset");
      } else {
        const i = Number(key.split("-")[1]), name = this._config.people[i].name || `Person ${i + 1}`;
        if (!this._config.people[i].chores) { const e = await sfCreateTodo(h, `${name}'s Chore Chart`); put((c) => (c.people[i].chores = e)); }
        if (!this._config.people[i].stars) { const e = await sfCreateCounter(h, `${name} Stars`); put((c) => (c.people[i].stars = e)); }
      }
    } catch (e) { this._setupErr[key] = sfErr(e); }
    this._busy.delete(key);
    this._refresh();
  }

  set hass(h) {
    this._hass = h;
    this._forms.forEach((f) => (f.el.hass = h));
    if (this._config) this._refreshSetup();
  }

  setConfig(config) {
    const c = JSON.parse(JSON.stringify(config || {}));
    const item = (x) => {
      const o = typeof x === "string" ? { entity: x } : { ...x };
      if (o.entity && !o.calendars) { o.calendars = [o.entity]; delete o.entity; }
      if (typeof o.calendars === "string") o.calendars = [o.calendars];
      return o;
    };
    c.people = (c.people || []).map(item);
    c.shared = (c.shared || []).map(item);
    c.lists = (c.lists || []).map((l) => (typeof l === "string" ? { entity: l } : { ...l }));
    this._config = c;
    this._render();
  }

  connectedCallback() {
    if (customElements.get("ha-form") && customElements.get("ha-entity-picker")) return;
    loadHaForm().then(() => { this._sig = null; this._render(); });
  }

  _emit() {
    const c = this._config;
    const out = edClean({
      ...c,
      people: c.people.map((p) => edClean(p, ED_ITEM_ORDER)),
      shared: c.shared.map((p) => edClean(p, ED_ITEM_ORDER)),
      lists: c.lists.map((l) => edClean(l, ED_ITEM_ORDER)),
    }, ED_ORDER);
    if (!out.type) out.type = "custom:skyfam-card";
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: out }, bubbles: true, composed: true }));
  }

  _label(s) { return ED_LABELS[s.name] || s.name; }
  _helper(s) { return ED_HELP[s.name]; }

  _form(slot, schema, getData, onChange) {
    const el = document.createElement("ha-form");
    el.hass = this._hass;
    el.schema = schema;
    el.data = getData();
    el.computeLabel = (s) => this._label(s);
    el.computeHelper = (s) => this._helper(s);
    el.addEventListener("value-changed", (ev) => { ev.stopPropagation(); onChange(ev.detail.value || {}); this._emit(); });
    slot.appendChild(el);
    this._forms.push({ el, getData });
  }

  _structSig() {
    const c = this._config;
    return [c.people.length, c.shared.length, c.lists.length].join("|");
  }

  _render() {
    if (!this._config) return;
    const sig = this._structSig();
    if (sig === this._sig) { this._refresh(); return; }
    this._sig = sig;
    this._forms = [];
    let c = this._config;
    const section = (id, title, sub, inner) => `<details class="sec" data-sec="${id}" ${this._open.has(id) ? "open" : ""}>
      <summary><span class="st">${title}</span><span class="ss">${sub}</span></summary><div class="sb">${inner}</div></details>`;
    const itemRow = (group, i, total, label, color, badges) => `<details class="item" data-sec="${group}-${i}" ${this._open.has(`${group}-${i}`) ? "open" : ""}>
      <summary>${color !== null ? `<input type="color" class="sw" data-color="${group}-${i}" value="${esc(color)}" title="Color">` : ""}
        <span class="nm" data-name="${group}-${i}">${esc(label)}</span><span class="badges" data-badges="${group}-${i}">${badges}</span>
        <span class="tools"><button data-move="${group}-${i}-up" ${i === 0 ? "disabled" : ""} title="Move up">▲</button><button data-move="${group}-${i}-down" ${i === total - 1 ? "disabled" : ""} title="Move down">▼</button><button class="del" data-del="${group}-${i}" title="Remove">✕</button></span>
      </summary><div class="ib" data-slot="${group}-${i}"></div></details>`;
    const items = (group, arr, addLabel) => arr.map((p, i) => itemRow(group, i, arr.length, this._itemLabel(group, p, i), group === "lists" ? null : p.color || ED_PALETTE[i % ED_PALETTE.length], this._badges(group, p))).join("")
      + `<button class="add" data-add="${group}">＋ ${addLabel}</button>`;

    this.shadowRoot.innerHTML = `<style>${SKYFAM_EDITOR_CSS}</style>
      ${section("general", "General", "Title, weather, start view, theme", `<div data-slot="general"></div>`)}
      ${section("people", "People", `${c.people.length} ${c.people.length === 1 ? "person" : "people"}, each with their own color and calendars`, items("people", c.people, "Add person"))}
      ${section("shared", "Shared calendars", "Family, birthdays, trash day and other calendars that aren't one person's", items("shared", c.shared, "Add shared calendar"))}
      ${section("lists", "Lists", "To-do lists for the Lists tab. Turn on \"Show on Today\" for the ones to stack on the Today screen", items("lists", c.lists, "Add list") + `<div data-slot="listopts"></div>`)}
      ${section("chores", "Chores, rewards and challenges", "Chore lists and star counters are set per person above", `<div data-slot="chores"></div>`)}
      ${section("planner", "Planner", "Hours shown in the Planner view", `<div data-slot="planner"></div>`)}
      ${section("advanced", "Advanced", "Layout tweaks", `<div data-slot="advanced"></div>`)}`;
    const root = this.shadowRoot;
    const slot = (k) => root.querySelector(`[data-slot="${k}"]`);
    const set = (val) => { Object.assign(this._config, val); };

    this._form(slot("general"), ED_SCHEMA.general,
      () => (c = this._config, { title: c.title, weather_entity: c.weather_entity, default_view: c.default_view || "today", theme: c.theme || "light", first_day: String(c.first_day ?? 0), idle_return_minutes: c.idle_return_minutes ?? 3, hide_pictures: !!c.hide_pictures, icons: c.icons || "emoji",
        tabs: c.tabs && c.tabs.length ? c.tabs : NAV.map((n) => n.id), today_past_events: c.today_past_events || "dim", event_weather: !!c.event_weather, header_buttons: c.header_buttons || [] }),
      (v) => {
        set({ ...v, first_day: Number(v.first_day) || 0 });
        if (this._config.default_view === "today") delete this._config.default_view;
        if (this._config.theme === "light") delete this._config.theme;
        if (this._config.icons === "emoji") delete this._config.icons;
        if (!this._config.first_day) delete this._config.first_day;
        if (this._config.today_past_events === "dim") delete this._config.today_past_events;
        if (!(this._config.header_buttons || []).length) delete this._config.header_buttons;
        if (!this._config.tabs || !this._config.tabs.length || this._config.tabs.join() === NAV.map((n) => n.id).join()) delete this._config.tabs;
      });
    this._form(slot("chores"), ED_SCHEMA.chores, () => (c = this._config, { rewards_list: c.rewards_list, rewards_owed_list: c.rewards_owed_list, challenges_list: c.challenges_list, grabs_list: c.grabs_list, demerits: c.demerits || [], parent_pin: c.parent_pin == null ? "" : String(c.parent_pin) }),
      (v) => { set(v); if (!(this._config.demerits || []).length) delete this._config.demerits; });
    slot("chores").insertAdjacentHTML("beforeend", `<div data-setup-box="chores"></div>`);
    this._form(slot("planner"), ED_SCHEMA.planner,
      () => (c = this._config, { planner_start_hour: c.planner_start_hour ?? 6, planner_end_hour: c.planner_end_hour ?? 22, planner_hour_height: c.planner_hour_height ?? 64, planner_shared_name: c.planner_shared_name }),
      (v) => {
        set(v);
        [["planner_start_hour", 6], ["planner_end_hour", 22], ["planner_hour_height", 64]].forEach(([k, d]) => { if (this._config[k] === d) delete this._config[k]; });
      });
    this._form(slot("listopts"), [{ name: "today_list_items", selector: edNum(1, 20) }],
      () => (c = this._config, { today_list_items: c.today_list_items ?? 5 }),
      (v) => { set(v); if (this._config.today_list_items === 5) delete this._config.today_list_items; });
    this._form(slot("advanced"), ED_SCHEMA.advanced, () => (c = this._config, { height_offset: c.height_offset }), set);

    [["people", ED_SCHEMA.person], ["shared", ED_SCHEMA.shared], ["lists", ED_SCHEMA.list]].forEach(([group, schema]) => {
      this._config[group].forEach((_, i) => {
        const s = slot(`${group}-${i}`);
        if (!s) return;
        this._form(s, schema, () => this._config[group][i], (v) => {
          this._config[group][i] = { ...this._config[group][i], ...v };
          this._refreshHeader(group, i);
        });
        if (group === "people") s.insertAdjacentHTML("beforeend", `<div data-setup-box="people-${i}"></div>`);
      });
    });
    this._refreshSetup();

    root.querySelectorAll("details").forEach((d) => d.addEventListener("toggle", () => {
      d.open ? this._open.add(d.dataset.sec) : this._open.delete(d.dataset.sec);
    }));
    root.querySelectorAll("summary button, summary input").forEach((b) => b.addEventListener("click", (ev) => ev.stopPropagation()));
    root.querySelectorAll("summary button").forEach((b) => b.addEventListener("click", (ev) => { ev.preventDefault(); this._onTool(b); }));
    root.querySelectorAll(".add").forEach((b) => b.addEventListener("click", () => this._onAdd(b.dataset.add)));
    root.querySelectorAll("input.sw").forEach((inp) => inp.addEventListener("input", () => {
      const [group, i] = inp.dataset.color.split("-");
      this._config[group][Number(i)].color = inp.value;
      this._emit();
    }));
  }

  _itemLabel(group, p, i) {
    if (group === "lists") return p.name || (this._hass && p.entity && this._hass.states[p.entity] && this._hass.states[p.entity].attributes.friendly_name) || p.entity || `List ${i + 1}`;
    return p.name || `Untitled ${i + 1}`;
  }
  _badges(group, p) {
    if (group === "lists") return p.today ? `<span class="badge">📌 Today</span>` : "";
    const b = [];
    const n = (p.calendars || []).length;
    b.push(n ? `📅 ${n}` : `<span class="warn">No calendar</span>`);
    if (p.chores) b.push("⭐ chores");
    if (p.read_only) b.push("🔒");
    return b.map((x) => `<span class="badge">${x}</span>`).join("");
  }
  _refreshHeader(group, i) {
    const p = this._config[group][i];
    const nm = this.shadowRoot.querySelector(`[data-name="${group}-${i}"]`);
    if (nm) nm.textContent = this._itemLabel(group, p, i);
    const bd = this.shadowRoot.querySelector(`[data-badges="${group}-${i}"]`);
    if (bd) bd.innerHTML = this._badges(group, p);
    this._refreshSetup();
  }
  _refresh() {
    this._forms.forEach((f) => { f.el.hass = this._hass; f.el.data = f.getData(); });
    ["people", "shared", "lists"].forEach((g) => this._config[g].forEach((p, i) => {
      this._refreshHeader(g, i);
      const sw = this.shadowRoot.querySelector(`[data-color="${g}-${i}"]`);
      if (sw && p.color && sw.value !== p.color) sw.value = p.color;
    }));
  }

  _onTool(b) {
    if (b.dataset.move) {
      const [group, i, dir] = b.dataset.move.split("-");
      const arr = this._config[group], a = Number(i), z = a + (dir === "up" ? -1 : 1);
      if (z < 0 || z >= arr.length) return;
      [arr[a], arr[z]] = [arr[z], arr[a]];
      const oa = this._open.has(`${group}-${a}`), oz = this._open.has(`${group}-${z}`);
      this._open.delete(`${group}-${a}`); this._open.delete(`${group}-${z}`);
      if (oa) this._open.add(`${group}-${z}`); if (oz) this._open.add(`${group}-${a}`);
    } else if (b.dataset.del) {
      const [group, i] = b.dataset.del.split("-");
      if (!b.classList.contains("sure")) {
        b.classList.add("sure"); b.textContent = "Remove?";
        setTimeout(() => { b.classList.remove("sure"); b.textContent = "✕"; }, 3000);
        return;
      }
      this._config[group].splice(Number(i), 1);
      [...this._open].filter((k) => k.startsWith(group + "-")).forEach((k) => this._open.delete(k));
    }
    this._sig = null;
    this._render();
    this._emit();
  }

  _onAdd(group) {
    const arr = this._config[group];
    const used = new Set([...this._config.people, ...this._config.shared].map((p) => p.color));
    const color = ED_PALETTE.find((c) => !used.has(c)) || ED_PALETTE[arr.length % ED_PALETTE.length];
    if (group === "people") arr.push({ name: `Person ${arr.length + 1}`, color, calendars: [] });
    if (group === "shared") arr.push({ name: "Family", color, calendars: [] });
    if (group === "lists") arr.push({ entity: "" });
    this._open.add(group);
    this._open.add(`${group}-${arr.length - 1}`);
    this._sig = null;
    this._render();
    this._emit();
  }
}

const SKYFAM_EDITOR_CSS = `
:host { display:block; }
details.sec { border:1px solid var(--divider-color, #e0e0e0); border-radius:12px; margin-bottom:12px; background:var(--card-background-color, #fff); }
details.sec > summary { position:relative; cursor:pointer; padding:14px 40px 14px 16px; display:flex; flex-direction:column; gap:2px; list-style:none; }
details.sec > summary::-webkit-details-marker, details.item > summary::-webkit-details-marker { display:none; }
details.sec > summary::after { content:"▾"; position:absolute; right:16px; top:16px; color:var(--secondary-text-color); transition:transform .2s; }
details.sec:not([open]) > summary::after { transform:rotate(-90deg); }
.st { font-weight:600; font-size:16px; color:var(--primary-text-color); }
.ss { font-size:13px; color:var(--secondary-text-color); }
.sb { padding:0 16px 16px; }
details.item { border:1px solid var(--divider-color, #e0e0e0); border-radius:10px; margin-bottom:8px; }
details.item > summary { cursor:pointer; display:flex; align-items:center; gap:10px; padding:8px 10px; list-style:none; }
details.item[open] > summary { border-bottom:1px solid var(--divider-color, #e0e0e0); }
.ib { padding:12px; }
.sw { width:30px; height:30px; padding:0; border:0; border-radius:50%; background:none; cursor:pointer; flex:none; }
.sw::-webkit-color-swatch-wrapper { padding:0; } .sw::-webkit-color-swatch { border:0; border-radius:50%; } .sw::-moz-color-swatch { border:0; border-radius:50%; }
.nm { font-weight:600; color:var(--primary-text-color); flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.badges { display:flex; gap:4px; flex-wrap:wrap; }
.badge { font-size:12px; padding:2px 8px; border-radius:999px; background:var(--secondary-background-color, #f2f2f2); color:var(--secondary-text-color); white-space:nowrap; }
.warn { color:var(--warning-color, #d68000); }
.tools { display:flex; gap:2px; }
.tools button { border:0; background:none; cursor:pointer; color:var(--secondary-text-color); font-size:13px; padding:6px 8px; border-radius:8px; font:inherit; }
.tools button:hover:not(:disabled) { background:var(--secondary-background-color, #f2f2f2); }
.tools button:disabled { opacity:.3; cursor:default; }
.tools .del.sure { color:#fff; background:var(--error-color, #db4437); }
.add { border:1px dashed var(--divider-color, #ccc); background:none; border-radius:10px; width:100%; padding:10px; cursor:pointer; color:var(--primary-color, #03a9f4); font:inherit; font-weight:600; }
.add:hover { background:var(--secondary-background-color, #f5f5f5); }
.setup { margin-top:12px; display:flex; flex-direction:column; gap:4px; }
.setup button { align-self:flex-start; border:0; border-radius:10px; padding:10px 14px; cursor:pointer; font:inherit; font-weight:600; background:var(--primary-color, #03a9f4); color:var(--text-primary-color, #fff); }
.setup button:disabled { opacity:.6; cursor:default; }
.setup small, [data-setup-box] > small { color:var(--secondary-text-color); font-size:12px; }
.err { color:var(--error-color, #db4437); font-size:13px; }
`;

if (!customElements.get("skyfam-card-editor")) customElements.define("skyfam-card-editor", SkyFamCardEditor);
if (!customElements.get("skyfam-card")) {
  customElements.define("skyfam-card", SkyFamCard);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "skyfam-card", name: "SkyFam family hub", preview: false, description: "Skylight-style calendar, chores, planner and lists", documentationURL: "https://github.com/muddro1/skyfam-card" });
  console.info(`%c SKYFAM %c ${SKYFAM_VERSION} `, "background:#3d6b8a;color:#fff;font-weight:700", "background:#f6f3ee;color:#3d6b8a");
}
