# Dayline

Install [Dayline for macOS or Windows](DESKTOP.md) or run the browser version below. Closing the desktop window keeps the global overlay and reminders available.

The [native iPhone app](iPhone/README.md) has its own SwiftUI project, screenshots and test instructions. To transfer personal items, use **Settings → Export JSON** in the desktop app and **Library → Settings & transfer → Import Dayline file** on the phone. This is a manual copy that leaves desktop data in place.

See [Work calendars, alerts and workflows](WORKFLOWS.md) to set up an Outlook calendar shared to a personal address, stack meeting reminders, and test a rule without connecting an account.

For automatic two-way updates, see [Device sync](SYNC.md). The configured Mac runs `node server.mjs --calendar --cloud`. Create a Dayline account on the sign-in screen and sign in with the same account on your iPhone. Use **Import local workspace** once to copy existing items into the account. JSON transfer remains available for manual copies.

## Browser version

Run `node server.mjs` from this directory with Node 22 or newer. Open http://127.0.0.1:4173 in the same browser profile each time. No installation or build is needed.

- Use **Settings** to change the display name or remove examples. Edited examples become personal items when saved. Checking a sample reminder leaves it an example.
- Use **Create** or press **C** to make an item. Select a row to edit it. Search with Command-K or Control-K. Use the arrow keys to select a result and Enter to open it. Press **?** for the shortcuts.
- **Customize** controls the five overview widgets. The profile menu provides access to Settings and Connections. On narrow screens the main navigation moves to the bottom.
- The focus timer defaults to 25 minutes. Use its sliders to change the duration, **F** to enter or exit focus mode, and Settings to disable the animated artwork. The timer survives reloads in this tab. Keep the tab open for the chime.
- In Notes, switch between the grid and list, pin items and assign colors. The overview displays the first three notes, with pinned notes first.
- The Goals widget averages the three goals shown. Hover over a label or focus it with the keyboard to isolate one ring. The full Goals view shows all goals and offers increment and decrement buttons for manual targets.
- To automate progress, create a goal tracked by **Reminders**, then select it in each reminder’s **Update goal** field. Manual goals use completed and target amounts.
- Timed reminders and alarms display in-page alerts. Keep the tab open and the device awake. Background throttling, sleep, and browser audio policies can delay or silence alerts. Use **Test sound** after reopening. Missed alarms may appear on return.
- Browser local storage holds personal items as plain JSON. With Device sync enabled, saved records also go to your private AWS workspace. Clearing site data removes local copies and any unsynced edits. Use a single tab for edits and alerts.

## Quick overlay

Start the desktop server and keep one signed-in Dayline tab open. On macOS press **Command Shift 1**. On Windows press **Control Shift 1**. Press the shortcut again to dismiss the panel. Under **Settings → Quick overlay**, press a new shortcut using Command or Control, Shift or Alt, and a letter or number. Press Escape while recording to disable the shortcut. Restore default resets it.

The Node server launches the Swift helper on macOS or the Windows PowerShell helper on Windows. The native helper registers a single global shortcut without monitoring typing. It receives the next event title, task counts, up to three outstanding task titles, one goal and the focus deadline through a local pipe. Anyone viewing your screen can see the panel. Signing out clears it. If the browser stops reporting, its summary expires after 95 seconds. A system shortcut conflict may require a different combination. Windows needs Windows PowerShell with local scripts permitted and has not been tested on this Mac.

## Optional calendar access on macOS

The default server disables calendar access. Calendar reads use existing system accounts. For calendars already configured in macOS Calendar, the optional bridge needs Swift and macOS Calendar permission. Only enable this on a trusted single-user machine.

1. Stop the default server with Control-C. Run `node server.mjs --calendar --cloud` for both calendar and accounts, or omit `--cloud` for the same default account configuration.
2. Choose **Connections → Read calendars** and respond to the macOS permission prompt. EventKit requires full calendar permission for reads. The code only reads.
3. Dayline displays events from all system event calendars, including hidden calendars, spanning two months back to one year ahead. The tab holds event titles, calendar and provider names, dates, times, timestamps and hashed calendar and occurrence identifiers in memory. Workflow settings store the selected identifiers locally. The tab checks for calendar changes every five minutes after a successful read. Local events never write back.
4. **Stop and clear imported events** ends polling. Reloading also clears imported events. Restart without the flag to disable the endpoint. The bridge checks your Dayline session and current account before reading calendars.

## Extending and testing

- `public/model.mjs` contains workflow templates and pure date, scheduling and goal calculations. Run `node --test` for regression tests.
- `public/ui.mjs` holds shared controls, navigation metadata and icons. Add a form in `public/app.js` and a view in `public/views.mjs`. The editor, search and local storage use the same item collection.
- `public/focus.mjs` draws the timer artwork with Canvas 2D. The animation pauses offscreen and respects reduced motion.
- For an isolated check of the unavailable-account screen, `node server.mjs --preview` serves http://127.0.0.1:4174 with separate browser storage and the calendar bridge disabled.
- `Calendar.swift` is isolated from the UI. Run `swiftc -typecheck Calendar.swift` to check it without requesting data. Future read-only sources can normalize to the same event fields (kind, title, date, time, end, source) with calendarID, eventKey and original starts/ends in epoch milliseconds for scheduling. Keep external data separate from local items.
- `server.mjs` serves an explicit asset list on loopback. Register new browser modules there.
