# Work calendars, alerts and workflows

## Use meetings shared to your personal address

1. If your employer allows external sharing, [share your Outlook work calendar](https://support.microsoft.com/en-us/outlook/share-your-calendar-in-outlook-on-the-web) with your personal address. Accept the invitation in your personal inbox. Choose the least detail you need. A free/busy share may show only “Busy”, so title filters can miss meetings.
2. Check for the shared calendar **in Apple Calendar on the device**. If it only appears in Outlook and your employer allows a private ICS subscription, [subscribe in Apple Calendar](https://support.apple.com/en-ie/102301). On Mac use **File → New Calendar Subscription**. Keep the address private. An imported file is a one-time snapshot. A subscription can take time to update.
3. Select that calendar in Dayline. Choose **Sync calendar** to make that calendar available through [account sync](SYNC.md#sync-an-external-calendar) without connecting it separately on each device. Check the event count, open **Calendar → Work only**, then compare the time of a known meeting with Outlook. Work only filters the calendar view. It does not limit what Dayline reads or change existing workflows.

Dayline reads system calendars through Apple’s EventKit. It never signs into Outlook, scans your inbox or writes back to Teams. A share that stays inside Outlook and has no supported subscription cannot be read through this bridge. If it disappears from Apple Calendar or you add it again, check your selection in Dayline.

| Device | Select the source | Receive alerts |
| --- | --- | --- |
| Mac desktop | Start the [optional local bridge](README.md#optional-calendar-access-on-macos). Open **Workflows → Teams & Outlook → Read calendars**. Choose the shared source under **Work calendar**. | Open **Workflows → Enable notifications** for browser notifications. Use **Test sound**. Keep one tab open and the Mac awake. |
| iPhone | Open **Library → Workflows → Set up work calendar → Read iPhone calendars**. Choose the shared source under **Work calendar**. | In **Workflows**, tap **Enable notifications** for delivery outside the app. **Library → Settings & transfer** shows the scheduling status and lets you stop notifications. |

Both devices request access only when you choose to read calendars or enable notifications. Apple requires full event access to read calendars. Dayline reads events on all available calendars, including hidden ones, from two months back to a year ahead. Choose **Stop local reads** to end local monitoring, and **Remove cloud copy** to remove a previously shared feed.

## Choose where alarms ring

1. Sign in and enable sync on each installation. Open **Alarms → My devices** on desktop or **Library → Alarms → My devices** on iPhone. The short code identifies each installation. A browser profile and the desktop app register separately. The list records installations, not their current online status.
2. Create an alarm or choose **Alarm** as a workflow action. **Ring on** starts with the current device selected. Select one or more devices. Editing a saved alarm keeps its selection. Earlier alarms without a device list remain eligible everywhere until you save a selection. Use updated clients on all devices.
3. On iPhone, turn on **Ring with iPhone alarms** in **Library → Alarms** to allow system alarms. Without it, keep Dayline active. Check that the schedule has synced before locking the phone. On desktop, leave Dayline running and the computer awake.
4. To test, schedule an alarm three minutes ahead on both devices. Keep both signed in and active. Swipe Home while Dayline is ringing. The desktop should keep ringing. Tap **Dismiss everywhere** in Dayline or use either **Stop** or **Dismiss everywhere** on the iOS system alarm. This stops the current occurrence and its repeated sounds. A second alarm or tomorrow’s occurrence stays scheduled.

Dayline uses local clocks and shares ring and dismissal signals with the signed-in account. Simultaneous ringing is approximate. A disconnected device or a suspended or locked iPhone can miss a change until Dayline reconnects. While online, Dayline registers a separate stop ticket for each of the next 30 scheduled alarms. After the first unlock following a reboot, the phone can use a ticket while locked without opening your account. If delivery fails, Dayline retries through account sync when available. Manual and task-completion alarms require a live connection for remote delivery. Only previously scheduled alarms can sound on a suspended iPhone. Dayline keeps its own playing ringtone active when you swipe Home. Apple controls alarms outside Dayline and can silence the phone locally. Swiping Home does not send a dismissal. If iOS treats a gesture on its own alarm as Stop, Dayline receives the same action as a button tap. Open Dayline online after updating to refresh system alarms and register tickets.

## Set colors and alarms by availability

On desktop, open **Connections** and choose your **Work calendar**. On iPhone, go to **Library → Settings & transfer → Calendar sync & work calendar** and select the same calendar if it has not synced. Open **Colors & alarms**. Choose swatches for Busy, Tentative, Away, Free, Working elsewhere and Other. Dayline checks availability and exact shared labels such as “Out of Office”. If Outlook exposes every block as Busy with no other information, there is no way to distinguish them.

For two alarms on Busy events, add a Busy alarm, choose **30 minutes before**, tap **Add interval**, choose **5 minutes before** and save. Tap a saved rule to change its timing, weekdays, text, filter, all-day behavior or repeats. The rules follow the selected work calendar. Other existing workflows can still alert on any matching meeting, so review calendar-wide rules for duplicates.

On iOS 26 or later, enable **Ring with iPhone alarms** and allow alarm access to schedule up to 30 upcoming alarm occurrences. Each repeat takes one slot. Scheduled alarms can ring while Dayline is closed. Open Dayline to pick up changes, cancellations and later events. Later occurrences need the queue to refresh. Alarm access and the ringing switch stay local to the phone. On desktop keep Dayline running and the computer awake. Alarms sound until dismissed.

## Set two alerts for each meeting

1. Open **Workflows → Templates → Meeting heads-up**. Keep **Work calendar** selected. Choose **1 hour before**, select your weekdays and save. Keep the matching title off to use a generic message.
2. Open **Join on time**. Set **2 minutes before** and **3** attempts. For a 10 AM meeting, expect the first reminder at 9 AM and sounds at 9:58, 9:59 and 10 AM.
3. Check **Upcoming**. If the list is empty, check the selected source, event time, matching days and any title filter. Each saved workflow runs independently. Pause or delete either one without affecting the other.

For a one-off alert, open a saved event in **Calendar** and choose **Add reminder or alarm**. Leave **This occurrence** selected. Opening a calendar-wide rule from an event edits it for all its matches. Example events and tasks never run workflows.

### Test without a work account

Create a local Dayline event starting five minutes from now. Save it, reopen it and set a notification for three minutes before it starts. The run should appear in **Upcoming** about two minutes from now. Keep Dayline open to see the in-app alert. Move the start by ten minutes and check that the run moves with it. Deleting the test event removes its one-off rule.

## Customize a workflow

The 30 templates are starting points. Selecting one opens a draft. It only runs after you save it enabled.

- **Calendar** can match event start or end, a single occurrence, one or more calendars using **Choose multiple calendars** directly below Calendar, Work, all calendars or a local Dayline category. **Dayline · Work** refers to manually created local work events. **Work calendar** follows your shared calendar selection. Select **Work · Busy** and **Work · Tentative** together with other calendars. Selecting **Work · All statuses** clears individual status filters.
- **Timing** supports whole minutes or hours up to 30 days before or after the event or task deadline. Zero means on time. Use **Add interval** for additional times. Clearing all seven days stops automatic runs. Weekday filters apply to the underlying date before the offset. All-day events are excluded unless enabled. For those, both start and end rules use the chosen time on the first day.
- **Tasks and focus** can match a timed task deadline, a task completion or a focus session ending. Filter tasks by priority or title. A deadline workflow adds an alert to the task’s own timed reminder.
- **Daily and weekly** routines run at a chosen local time on selected days. Try a morning focus session, a lunch alarm, a weekly review task or a journal note.
- **Actions** can show a notification, sound an alarm, create a task, write a note or start focus. Each interval has one to five attempts including the first, one minute apart. Dismissing an interval cancels its retries, leaving later intervals intact. Retries end when the next interval begins. Pausing a rule cancels remaining runs after rescheduling. Starting focus preserves an active or paused session.
- **On demand** routines run with Play. The desktop browser can open an HTTPS site. The iPhone can [run a named Apple Shortcut](https://support.apple.com/en-is/guide/shortcuts/apd624386f42/10.0/ios/27). Both require confirmation. Use public site URLs without secrets and only shortcuts you trust.

## Delivery and privacy

**On iPhone**, Dayline schedules up to 60 upcoming notification requests across notification workflows, reminders and focus. Reopen the app to refill the queue or pick up changed and cancelled meetings. It refreshes on return, when iOS reports calendar changes while active and every five minutes while open. Changes that arrive while Dayline is closed can leave previously scheduled alerts in place until it refreshes. Standard notifications can be silenced by Focus, Silent mode or system settings. They are unsuitable for critical wake-ups.

**On desktop**, the installed app plays one chime and requests a silent system banner for a timed reminder. Allow Dayline notifications in system settings. Alarms open a ringing screen. In the web version, the browser checks calendars every five minutes after a successful read. Local-only reads end on reload. A device publishing calendars resumes reads if permission is still available and local reads have not been stopped. Browser throttling, audio restrictions and sleep can delay or prevent alerts. The calendar bridge requires macOS. Local browser workflows can operate without the bridge.

**On both devices**, creating notes and tasks and starting focus require Dayline to be active. Missed actions are not reliably replayed. With [Device sync](SYNC.md), saved rules and calendar choices travel between devices. Enable notifications on each device where you want to receive alerts. A rule can sound on both.

The calendar selection and occurrence rules use hashed identifiers. Imported events stay out of personal JSON exports, as do the rules themselves. A workflow can put its message in a notification, a task or a note. Matching titles are excluded by default. If enabled, meeting titles can appear on your lock screen and in exported tasks or notes. Keep sensitive information out of names, filters and messages.

## Alarm sounds

Open a regular alarm or an alarm workflow and choose **Ringtone**. Use Preview on desktop or the play button beside a sound on iPhone. Selecting a sound and saving changes that alarm on its selected devices. Leave the reminder action selected for a simple notification. The sunrise animation follows the amplitude of the chosen sound. Reduce Motion keeps the scene still.

Choose **Normal**, **Loud** or **Max** per alarm. Loud and Max increase average signal level using compression. Previews are quieter and playback still depends on device settings. Dayline includes 49 original nonmusical signals and the original Signal Fire. Existing selections keep their slot in the updated library. Run `python3 iPhone/generate-tones.py` to regenerate the variants using the bundled Signal Fire recording.

## Calendar change notifications

Open **Connections → Calendar notifications** on Mac or Windows, or **Calendar → Calendar notifications** on iPhone. Turn on notifications for this device and select Added, Changed or Removed for each calendar. These filters sync with your account. The controls for reminder sounds and alarms are independent. The first read is silent. Multi-day events count once and batches are summarized.

Desktop banners use the operating system while Dayline is running, including in the background. Windows receives shared calendars through sync. To include titles on desktop, turn on **Show calendar and event titles on this device**. On iPhone, **Push connected** indicates registration with the relay. Apple pushes omit event names. If registration fails, retry with **Check notification access**. Without push, calendar changes can still produce local banners while the app is active.

Use **Sync calendar** for closed-app iPhone alerts. Dayline can send a push only after a device reads and syncs the change. Keep the calendar publisher awake and running. The Mac checks watched calendars every minute after the next refresh. Provider refresh delays still apply. Changes include titles, times and shared availability. Fields hidden by your provider cannot be compared. Removing a calendar from sync does not count as deleting its events.
