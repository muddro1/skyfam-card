# SkyFam Card

A Skylight-style family hub for Home Assistant, built as one custom Lovelace card. It shows the family calendar, kids' chores with stars and rewards, and shared to-do lists, and it works on a wall tablet and a phone from the same dashboard.

It uses only native Home Assistant entities, so everything also works with voice, automations and the HA mobile app:

| What | Entity |
|---|---|
| Calendars | any `calendar.*` (Google, CalDAV, Local Calendar...) |
| Lists | any `todo.*` (Todoist, Local To-do, Shopping List...) |
| Chores | one `todo.*` list per kid (Local To-do recommended) |
| Stars | one `counter.*` per kid |
| Rewards | one `todo.*` list (optional) |
| Weather | any `weather.*` |
| Home / away dots | `person.*` |

![Today view](docs/today.png)

## Views

- **Today**: schedule for today and the next two days, each kid's chore progress, and your first list. Events that have ended are greyed out, or hidden with `today_past_events: hide`. With `event_weather: true` each event shows the forecast for its time.
- **Planner**: today as an hourly timeline with a column for each person (plus one for shared calendars), an all-day row, and a red line at the current time. Tap an empty slot to add an event for that person at that hour. Opens scrolled to now.
- **Week** and **Month**: events colored by person. Tap a person chip to hide or show their events. Tap an event for details, or **＋** to add one.
- **Events**: tap one for details, then **Edit** or **Delete**. For a repeating event you choose this one or this one and every later one. New events can be for more than one person (tick several; each gets a copy on their calendar, shown as one event) and can repeat (every day, week, 2 weeks, month or year, on chosen weekdays, until a date) and take notes. Edit and Delete only show when the calendar supports them (Local Calendar and Google do; CalDAV may not).
- **Same event, two calendars**: an event with the same title, times and location on two people's calendars shows once, in both colors and in both Planner columns. Edits and deletes apply to every copy.
- **Chores**: big tap targets grouped by Morning / Afternoon / Evening / Anytime, stars per chore, a progress ring, and confetti when a kid finishes everything. Add, edit and delete chores from the card. To move a chore to another kid, edit it and change who it's for; tick more than one kid to copy it. Repeats work like a calendar's custom recurrence: every N days, weeks (on chosen days) or months, ending never, on a date, or after a number of times.
- **Up for grabs**: a shared pool of chores on the Chores tab that any kid can take. Tap one, pick who's doing it, and it goes on that kid's chart for today (stars as usual). Tap a taken one to put it back (it comes off the kid's chart, unless they already ticked it). Overnight it leaves their chart and goes back to the pool. Shows once `grabs_list` is set.
- **Lists**: every configured to-do list side by side, with add, check off, and show completed.
- **Challenges**: one thing to do every day for a prize, like "🛏️ Sleep in your bed" 15 times for a Lego set. The kid taps **I did it today!** and gets a sticker (one a day). Missed days cost nothing; stickers just add up. At the goal: confetti, the prize goes on the Owed list, and the challenge starts over the next day. A parent (behind the PIN) can add, edit or delete a challenge and take a wrong sticker off. The tab shows once `challenges_list` is set.
- **Rewards**: kids tap their star badge to trade stars for rewards. Rewards are edited from the card. **⭐ Adjust stars** on that screen lets a parent add or take a star, tap a demerit (like "Hitting −3") or set an exact total (behind the parent PIN when one is set).
- **Owed rewards**: every redeemed reward goes on an Owed list on the Chores tab until a parent taps **Given**. **↩** cancels it and gives the stars back. The kid's rewards screen shows what they're waiting on.
- **Photos**: a person's Home Assistant photo replaces their initials on chips, Planner columns and chore rings.

On screens under 760px wide the side rail becomes a bottom tab bar and the views stack.

**Dark mode**: the button next to the weather cycles Light → Dark → Auto (follows Home Assistant's theme) → Sunset (dark while `sun.sun` is below the horizon). The choice is saved per device, so a kiosk can use Sunset while phones stay on Auto.

![Planner](docs/planner.png)

| Week | Month |
|---|---|
| ![Week](docs/week.png) | ![Month](docs/month.png) |

| Chores | Lists |
|---|---|
| ![Chores](docs/chores.png) | ![Lists](docs/lists.png) |

![Challenges](docs/challenges.png)

![Phone](docs/phone.png)

![Editing chores and rewards](docs/editing.png)

![Dark mode](docs/dark.png)

## Install

### HACS (custom repository)

1. HACS → ⋮ → **Custom repositories** → add this repo's URL, category **Dashboard**.
2. Download **SkyFam Card**, then hard refresh the browser.

### Manual

1. Copy `dist/skyfam-card.js` to `/config/www/skyfam-card.js`.
2. Settings → Dashboards → ⋮ → **Resources** → add `/local/skyfam-card.js?v=0.10.1` as a **JavaScript module**. When you replace the file, change `?v=` to the new version so browsers don't keep the old copy.

## Setup

**Quick way:** add the card (step 5 below) first, then open its **Edit** screen as an admin. Each person without a chore list or star counter gets a **✨ Create a chore list and star counter** button. **Chores and rewards** has **✨ Create rewards lists**, **🙌 Create an up-for-grabs list** and **🌙 Create the nightly chore reset** buttons. The buttons create the Local To-do lists, counters (step 1, minimum 0) and the reset automation, then fill them in for you. After you add another kid, press the reset button again so the automation includes their list.

To do it by hand instead:

1. **Chore lists**: Settings → Devices & services → Add integration → **Local To-do**. Create one list per kid (for example "Mia's Chore Chart").
2. **Stars**: Settings → Devices & services → Helpers → Create helper → **Counter**, one per kid, minimum 0.
3. **Rewards** (optional): one more Local To-do list, for example "SkyFam Rewards", and a second one, for example "SkyFam Rewards Owed", to track redeemed rewards until they're given.
4. **Nightly reset**: add the automation in [`examples/reset-chores-automation.yaml`](examples/reset-chores-automation.yaml) so chores reopen every night and past one-off chores are deleted. Earned stars stay.
5. Add a dashboard with a single **Panel** view, then add the **SkyFam family hub** card from the card picker. It starts pre-filled with the people, calendars and weather Home Assistant already has.

### Visual editor

Everything below can be set from the card's **Edit** screen instead of YAML:

- **General**: title, weather, which view to start on, default theme, first day of the week, idle timeout, tab order (drag to reorder, untick to hide), past events and event weather on Today, and header buttons.
- **People**: one row per person with a color picker, calendars, the calendar new events go to, home/away person, chore list, star counter and the "[Name] - Event" title option. Reorder with the arrows; the remove button asks once before deleting.
- **Shared calendars**: family, birthdays, trash day and so on, with a read-only switch.
- **Lists**, **Chores, rewards and challenges** (rewards list, challenges list, parent PIN), **Planner** hours and **Advanced** layout.

The preview updates as you type. Defaults are left out of the saved YAML so it stays short.

**Time zone and language** come from your Home Assistant profile: the language, the 12/24-hour time format, and the time zone setting. A kiosk browser stuck in UTC shows the wrong times until you set the kiosk user's **Profile → Time zone → Use server time zone**.

## Configuration

```yaml
type: custom:skyfam-card
title: The Parkers
weather_entity: weather.forecast_home
idle_return_minutes: 3      # kiosk: go back to Today after 3 idle minutes (0 = off)
first_day: 0                # 0 = Sunday, 1 = Monday
# parent_pin: "1234"        # optional: PIN pad before editing chores or rewards
people:
  - name: Alex
    color: "#f6bf26"
    calendars: [calendar.alex]
    person: person.alex     # optional: green dot when home
  - name: Jordan
    color: "#e67c73"
    calendars: [calendar.jordan]
    person: person.jordan
  - name: Mia
    color: "#4fc3f7"
    calendars: [calendar.mia]
    chores: todo.mia_chore_chart
    stars: counter.mia_stars
    prefix_titles: true     # new events get "[Mia] - " in front of the title
  - name: Leo
    color: "#66bb6a"
    calendars: [calendar.leo]
    chores: todo.leo_chore_chart
    stars: counter.leo_stars
    prefix_titles: true
shared:
  - name: Family
    color: "#ab47bc"
    entity: calendar.family
  - name: Birthdays
    color: "#f48fb1"
    entity: calendar.birthdays
    read_only: true         # not offered when adding events
lists:
  - entity: todo.home
    name: Home
    today: true             # stack on the Today screen
  - entity: todo.shopping_list
    name: Groceries
    today: true
rewards_list: todo.skyfam_rewards
rewards_owed_list: todo.skyfam_rewards_owed
```

### Options

| Option | Default | Description |
|---|---|---|
| `people` | required | Family members. Each takes `name`, `color`, `calendars`, and optionally `person` (photo and home/away dot), `picture` (image URL, overrides the person's photo), `chores`, `stars`, `prefix_titles`, `initials`, `add_calendar` (which calendar new events go to; defaults to the first). |
| `shared` | `[]` | Shared calendars, as `entity`, `name`, `color`, `read_only`. |
| `lists` | `[]` | To-do lists, as `entity`, `name` and `today`. Lists with `today: true` stack on the Today screen in order; with none set, the first list shows there. |
| `today_list_items` | `5` | When more than one list is on Today, items shown per list before a "+ N more" link. |
| `rewards_list` | none | A to-do list holding the rewards. Without it, `rewards:` from the config is used and can't be edited from the card. |
| `rewards_owed_list` | none | A to-do list where redeemed rewards wait until a parent marks them given. Each item's description reads "Mia · 10⭐ · redeemed Nov 3". |
| `challenges_list` | none | A to-do list for the **Challenges** tab, one item per challenge. The item is the challenge ("🛏️ Sleep in your bed") and its description holds the rest: "Leo · goal 15 · prize 🧸 Lego set · stickers 2026-11-20 2026-11-21". The editor can create it for you. |
| `grabs_list` | none | A to-do list of chores up for grabs, written like a chore chart. A grabbed chore is added to the kid's chart for today and ticked off in the pool; the nightly reset reopens it, so add this list to the reset (the editor's reset button does). The editor can create it for you. |
| `hide_pictures` | `false` | Show initials instead of photos. |
| `icons` | `emoji` | `mdi` shows the card's emoji as Material Design Icons, for browsers with no emoji font (they show empty squares), like HAOS kiosk. Picking a new icon for a chore, reward or challenge then saves its `mdi:` name. The forms also have a "Search all icons" box, or you can type any `mdi:` name as an icon, like `mdi:dog`. An `mdi:` icon shows in either mode. |
| `rewards` | `[]` | Static rewards, as `name`, `cost`, `icon`. Only used when `rewards_list` is not set. |
| `weather_entity` | none | Current temperature, today's high/low, and a forecast in each week column. |
| `title` | none | Shown next to the clock on wide screens. |
| `tabs` | all, in the default order | Tabs to show, in order, e.g. `[today, chores, week, month, planner, lists]`. Tabs left out are hidden. If the start view's tab is hidden, the card starts on the first tab. |
| `today_past_events` | `dim` | `dim` greys out today's events once they end; `hide` removes them. |
| `event_weather` | `false` | Show the forecast (icon and temperature) on each event on Today. Uses the weather entity's hourly forecast near the event's start, or the day's forecast for all-day events and when there's no hourly one. |
| `header_buttons` | none | Your own shortcut buttons next to the theme button, as `name`, `icon` (an emoji or `mdi:` icon) and either a `url` or a `tap_action`. A `url` opens when tapped, so it can be a web page or an app link, e.g. `ks://camera` opens [Kiosk Satellite](https://kiosksatellite.com/docs/dashboard-links/)'s camera view (`ks://camera/front-door` for a named view). A `tap_action` is a normal Home Assistant action, e.g. a [browser_mod](https://github.com/thomasloven/hass-browser_mod) popup. `show_on: not_phone` or `show_on: phone` shows the button only on bigger screens or only on phones. |
| `default_view` | `today` | `today`, `planner`, `week`, `month`, `chores` or `lists`. |
| `planner_start_hour` | `6` | First hour shown in Planner. |
| `planner_end_hour` | `22` | Last hour shown in Planner. |
| `planner_hour_height` | `64` | Pixels per hour in Planner. |
| `planner_shared_name` | first shared calendar's name | Title of the Planner column for shared calendars. |
| `idle_return_minutes` | `3` | Return to the default view after this many idle minutes. `0` turns it off. |
| `first_day` | `0` | First day of the week. |
| `demerits` | none | Buttons on the **⭐ Adjust stars** screen that take stars away. Each takes `name`, `stars` and an optional `icon`, like `{ name: Hitting, icon: ✋, stars: 3 }`. |
| `parent_pin` | none | Asks for this PIN before editing chores or rewards. Unlocks for 5 minutes. A soft lock for kids, not real security: anyone who can edit the dashboard can read it. |
| `theme` | `light` | Starting theme: `light`, `dark`, `auto` (follows Home Assistant) or `sun` (dark after sunset). The header button overrides it per device. |
| `height_offset` | auto | Pixels to subtract from the screen height. The card measures this itself; set it only if it sizes wrong. |

### How chores and rewards are stored

Chores are plain to-do items, so they can also be added from the HA to-do screen or by voice. The card reads two things from each chore's **description**:

- a time of day: `morning`, `afternoon`, `evening` (or `night`), or `anytime` (the default)
- a star value written as `2⭐`
- optional days: `mon,thu`, `weekdays`, `weekends` or full names like `saturday`. On other days the chore is hidden (edit mode still shows it, dimmed). No days means every day.
- or a repeat: `every 2d 20261203` (every 2 days from Dec 3, 2026), `every 2w 20261203` (every other week) or `every 1m 20261203` (monthly on the 3rd; months without that day are skipped). Add `until 20270304` or `for 13` to end it on a date or after 13 times. A weekly repeat uses the picked days, or the start date's weekday if none. The dates have no dashes so the nightly reset never deletes the chore. An ended repeat stays on the list, hidden (dimmed in edit mode); delete it when you no longer need it.
- or a date, like `2026-11-04`, for a one-off chore. It shows only on that date (several dates work too) and the nightly reset deletes it once every date has passed. In the chore form, pick the date or tap **Today**.

So `🛏️ Make your bed` with the description `morning 1⭐` shows under Morning and is worth 1 star. `🗑️ Trash out` with `evening 3⭐ tue,fri` shows only on Tuesdays and Fridays. `💌 Card for Grandma` with `anytime 2⭐ 2026-11-04` shows on November 4 only.

Stars are added and taken with `counter.increment` / `counter.decrement`, one step per star, so two screens changing stars at once can't overwrite each other. Leave the counter's step at 1. A leading emoji in the name is shown as the chore's icon.

Rewards work the same way: the item name is the reward (with an optional leading emoji) and the description is its cost, for example `10⭐`.

Calendar events titled `[Name] - Event` are shown in that person's color with the prefix removed, whichever calendar they are on.

## Development

The card is one file with no build step: `dist/skyfam-card.js`.

`test/harness.html` renders the card. `test/editor.html` shows the visual editor beside a live preview, with a small stand-in for Home Assistant's `ha-form`.

The harness renders the card with a mock `hass` object and sample data. The tests drive it with Playwright:

```sh
npm install
npx playwright install chromium   # first time only
npm test                          # runs every test below; exits non-zero on a failure
npm run shots                     # screenshots of every view into test/shots
```

To run one test or take other screenshots, run it from `test/`:

```sh
cd test
node shoot.js shots 1280 800          # every view at tablet size
FAKE_TIME=2026-11-03T15:30:00 DARK=1 node shoot.js shots-dark 1280 800   # pinned clock, dark mode
node shoot.js shots-phone 390 844     # phone size
node edit-test.js shots-edit          # clicks through adding/editing chores and rewards
node editor-test.js shots-editor      # drives the visual editor and checks the YAML it saves
node owed-test.js shots-owed          # photos, redeeming a reward, marking it given, refunding
node today-lists-test.js shots-tl     # several lists stacked on Today
node days-stars-test.js shots-ds      # day-based and one-off chores, star changes via counter increment/decrement
node stars-adjust-test.js shots-sa    # parent star adjuster: PIN, +1/-1, set an exact total
node today-options-test.js shots-to   # hiding past events, event weather, tab order
node grabs-test.js shots-gr           # up-for-grabs pool and every-2-days / every-2-weeks chores
```

Calendar events are read through `GET /api/calendars/<entity>`; to-do lists and the forecast through websocket subscriptions (`todo/item/subscribe`, `weather/subscribe_forecast`).

## License

MIT. See [LICENSE](LICENSE).
