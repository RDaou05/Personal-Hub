# Dayline for iPhone

A native SwiftUI app for iOS 17 or later. The phone app runs independently of the Mac server. It uses no third-party packages. Optional [account sync](../SYNC.md) works through AWS. Choose **Remember me** to store the session in this iPhone’s Keychain.

| Today | Calendar | Tasks | Library |
| --- | --- | --- | --- |
| ![Today](Previews/today.png) | ![Calendar](Previews/calendar.png) | ![Tasks](Previews/tasks.png) | ![Library](Previews/library.png) |

These screenshots show the included examples on an iPhone 17 simulator. Examples are labeled at the bottom of Today. Remove them in **Library → Settings & transfer → Remove examples**. Example alerts never fire. Saving an edited example makes it personal.

For shared Teams meetings, multiple alerts and automation recipes, see [Work calendars, alerts and workflows](../WORKFLOWS.md).

## Run locally

1. Open [Dayline.xcodeproj](Dayline.xcodeproj) in Xcode. Select the **Dayline** scheme.
2. Choose an existing iPhone simulator as the destination. Press **⌘R**. The first run opens the sign-in screen. A saved login requires a successful session check before the workspace opens.
3. For a physical iPhone, use a paired, development-ready iPhone with iOS 17 or newer. In the app target's **Signing & Capabilities**, choose your own development team and a unique bundle identifier if needed. Select the iPhone and run from Xcode when you want to install the app. Use your local signing identity for physical device builds.

## Automatic sync

Sign in with the same Dayline account as on your desktop. Account controls are in **Library → Settings & transfer → Account & security**. Use **Import local workspace** on the device with your latest local data. See the [setup guide](../SYNC.md) and [account screen](Previews/sync.png).

## Siri and pull-to-refresh

Pull down from the top of any main tab to check for changes. Keep both apps open for immediate updates. Enable sync in Account & security if previously paused.

For notes, say **“Siri, Dayline note”**, pause for the question, then say **“Wash the dishes.”** If Siri does not recognize the phrase, open Shortcuts and find **Dayline → Take a note** to test the action directly.

For tasks, say **“Siri, Dayline task”**, pause for the question, then say **“Clean dishes at 5 PM.”** You can also start with “On Dayline, set a task” and pause. Siri decides whether to launch the shortcut before Dayline receives any text. A full request in the initial sentence may route to another app or fail to match. If the trigger is missing, open Dayline once, then open Shortcuts and look under App Shortcuts → Dayline. Try running Add task there.

Say **“Siri, Ask Dayline”**, wait for the prompt, then say something like “Schedule lunch tomorrow at noon for 45 minutes” or “Give me 20 minutes to focus.” Check the confirmation before saving. Supported devices can interpret flexible wording using the on-device language model. Other devices use local English patterns. Siri controls the first invocation. For a personal trigger, save a custom shortcut with Dictate Text feeding Ask Dayline and name it with your preferred phrase.

The seven App Shortcuts open Dayline and require device authentication and an unlocked Dayline session. Find spoken examples in **Library → Settings & transfer → Siri & Shortcuts**. Use the Shortcuts app to save specific inputs or a shorter custom phrase.

| Ask Siri | What happens |
| --- | --- |
| Take a note in Dayline | Dictate the note when prompted. |
| Remind me in Dayline | Include the date and time in your response. Without a recognized date it saves a task for today without an alert. |
| Schedule in Dayline | Provide the event name and start. The default is one hour within one day. This creates a Dayline event only. |
| New goal in Dayline | Provide the name and target. |
| Log progress in Dayline | Name one manual goal and give its new total. A Shortcuts action can also change its target. |
| Focus with Dayline | Starts a 25-minute session, replacing any current timer. Customize duration in Shortcuts. |

## Manual file transfer

1. In the same browser and profile that hold your data, open the existing desktop app. If the page was open before the update, reload it to see **Settings → Transfer to iPhone → Export JSON**. Reloading ends the browser's in-memory calendar session.
2. Put the downloaded JSON file in Files on the iPhone using your preferred private transfer method. In Simulator, drag the JSON onto the simulated phone and save it to Files if prompted.
3. Open **Library → Settings & transfer → Import Dayline file**. Review the number of new and duplicate records before confirming. With an empty personal workspace this also copies the name, hidden Today sections, motion and notes layout choices.
4. Check a linked reminder and its goal. Imported alarms may be enabled, so review the Alarms screen. **Export personal items** saves a phone backup in the same format.

Files are plain text and can include private notes. Both apps exclude examples, OS calendar events, workflow settings, active focus sessions, permissions and account information. Notes and tasks created by workflows are personal records and can include calendar titles if you choose to copy them. Imports replace examples, add new IDs and keep existing phone records if the same ID appears again. A file import is a one-time copy. Use Device sync for subsequent changes. The phone importer accepts version 1 files up to 20 MB and 25,000 items. Keep a backup before deleting the phone app or resetting a simulator.

## Try the interactions

- **Today** — Swipe across the week and tap a day to see its schedule. Tap the large date to return to today. Use the play button for focus, the timer digits for the full-screen clock and the task dial for your list. The stacked layers at the top open Workflows. Tap your initial to customize Today.
- **Calendar** — Swipe a month, select a day, then tap the center **+** and choose **Event**. Confirm the date, save, reopen and edit. The Today week strip and calendar share a selection. Once you choose a work calendar, try **Work only** to see just that schedule.
- **Tasks** — Use the quick entry field to add a task for today. Tap its title to change its date, alert, priority or goal. Use the sliders menu to group by due date or priority. Tap a group heading to fold it. Complete a task with the circle and check the dial and Done filter.
- **Library** — Create a goal tracked by Reminders. Link a new reminder from its detail card and complete it in Tasks. Manual goals use a stepper. Use Library to create and toggle once, daily or weekday alarms. Try a pinned note in grid and list view, then relaunch and search for its text.
- **Workflows** — Open **Library → Workflows → Templates**. Preview a meeting notification, add a rule and check **Upcoming**. The Play button runs an on-demand workflow after confirmation.
- **Offline** — Launch without the desktop server. Launch and session restoration require a connection to AWS. After sign-in, local actions, search and the focus timer can work during connection interruptions. Workspace and timer state live in the app's Application Support directory. The timer uses an end date so it can catch up after suspension.

## Optional device features

Both switches start off. Use **Library → Settings & transfer** when you want to enable them.

- **Read iPhone calendars** requests EventKit access to events already available in the phone Calendar app, including configured iCloud and Google calendars. The iOS permission is full access. Dayline only reads. The view includes hidden calendars, from two months back through the coming year. It refreshes when the app becomes active, when iOS reports calendar changes while active and every five minutes of active use. Choose **Sync calendar** under **Calendar sync & work calendar** to publish a selected source to your Dayline account. Stopping local reads leaves synced feeds visible. Choose **Remove cloud copy** to remove the selected feed across devices. New Dayline events sync within your Dayline account and never write back to Calendar.
- **[Work calendar colors and alarms](../WORKFLOWS.md#set-colors-and-alarms-by-availability)** lets you stack alarms by availability. On iOS 26 or later, enable **Ring with iPhone alarms** in **Library → Alarms** for regular and workflow alarms. Choose destinations in **Ring on**. See [device selection and dismissal](../WORKFLOWS.md#choose-where-alarms-ring).
- **Enable notifications** lets iOS deliver workflow notifications, timed reminders and focus completion outside the app. These are standard local notifications. They cannot guarantee a wake-up through Silent mode, Focus, or system delivery restrictions. Dayline schedules up to 60 notification triggers separately from the next 30 system alarm occurrences. Return to the app to refresh the queue. Turning off notifications in Dayline cancels pending requests.

## Verification

From the repository root, run `node --test` and `sh iPhone/Tests/run.sh`. The latter passes a synthetic export from the actual browser module through Swift decoding, merge and persistence tests. It exercises daylight saving, focus, linked progress, shared-calendar matching, stacked workflow alerts and notification plans without reading personal data or asking for access.

Built with Xcode 26.6 and checked on the iPhone 17 simulator running iOS 26.5. Build 5 was signed, installed and launched on an iPhone 17 Pro Max. Personal sign-in, Face ID, hardware passkeys, live calendars, notification delivery and the Files picker still need on-device checks.
