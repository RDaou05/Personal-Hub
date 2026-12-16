# Work calendars, alerts and workflows

## Use meetings shared to your personal address

1. If your employer allows external sharing, [share your Outlook work calendar](https://support.microsoft.com/en-us/outlook/share-your-calendar-in-outlook-on-the-web) with your personal address. Accept the invitation in your personal inbox. Choose the least detail you need. A free/busy share may show only “Busy”, so title filters can miss meetings.
2. Check for the shared calendar **in Apple Calendar on the device**. If it only appears in Outlook and your employer allows a private ICS subscription, [subscribe in Apple Calendar](https://support.apple.com/en-ie/102301). On Mac use **File → New Calendar Subscription**. Keep the address private. An imported file is a one-time snapshot. A subscription can take time to update.
3. Select that calendar in Dayline. With [Device sync](SYNC.md), the selection follows you once each device can see the same system calendar. Check the event count, open **Calendar → Work only**, then compare the time of a known meeting with Outlook. Work only filters the calendar view. It does not limit what Dayline reads or change existing workflows.

Dayline reads system calendars through Apple’s EventKit. It never signs into Outlook, scans your inbox or writes back to Teams. A share that stays inside Outlook and has no supported subscription cannot be read through this bridge. If it disappears from Apple Calendar or you add it again, check your selection in Dayline.

| Device | Select the source | Receive alerts |
| --- | --- | --- |
| Mac desktop | Start the [optional local bridge](README.md#optional-calendar-access-on-macos). Open **Workflows → Teams & Outlook → Read calendars**. Choose the shared source under **Work calendar**. | Open **Workflows → Enable notifications** for browser notifications. Use **Test sound**. Keep one tab open and the Mac awake. |
| iPhone | Open **Library → Workflows → Set up work calendar → Read iPhone calendars**. Choose the shared source under **Work calendar**. | In **Workflows**, tap **Enable notifications** for delivery outside the app. **Library → Settings & transfer** shows the scheduling status and lets you stop notifications. |

Both devices request access only when you choose to read calendars or enable notifications. Apple requires full event access to read calendars. Dayline reads events on all available calendars, including hidden ones, from two months back to a year ahead. Choose **Stop and clear** on Mac or **Stop reading and clear events** on iPhone to clear imported events and end calendar monitoring.

## Set two alerts for each meeting

1. Open **Workflows → Templates → Meeting heads-up**. Keep **Work calendar** selected. Choose **1 hour before**, select your weekdays and save. Keep the matching title off to use a generic message.
2. Open **Join on time**. Set **2 minutes before** and **3** alarm sounds. For a 10 AM meeting, expect the first reminder at 9 AM and sounds at 9:58, 9:59 and 10 AM.
3. Check **Upcoming**. If the list is empty, check the selected source, event time, matching days and any title filter. Each saved workflow runs independently. Pause or delete either one without affecting the other.

For a one-off alert, open a saved event in **Calendar** and choose **Add reminder or alarm**. Leave **This occurrence** selected. Opening a calendar-wide rule from an event edits it for all its matches. Example events and tasks never run workflows.

### Test without a work account

Create a local Dayline event starting five minutes from now. Save it, reopen it and set a notification for three minutes before it starts. The run should appear in **Upcoming** about two minutes from now. Keep Dayline open to see the in-app alert. Move the start by ten minutes and check that the run moves with it. Deleting the test event removes its one-off rule.

## Customize a workflow

The 30 templates are starting points. Selecting one opens a draft. It only runs after you save it enabled.

- **Calendar** can match event start or end, a single occurrence, a chosen system calendar, Work, all calendars or a local Dayline category. **Dayline · Work** refers to manually created local work events. **Work calendar** follows your shared calendar selection.
- **Timing** supports whole minutes or hours up to 30 days before or after the event or task deadline. Zero means on time. Weekday filters apply to the underlying date before the offset. All-day events are excluded unless enabled. For those, both start and end rules use the chosen time on the first day.
- **Tasks and focus** can match a timed task deadline, a task completion or a focus session ending. Filter tasks by priority or title. A deadline workflow adds an alert to the task’s own timed reminder.
- **Daily and weekly** routines run at a chosen local time on selected days. Try a morning focus session, a lunch alarm, a weekly review task or a journal note.
- **Actions** can show a notification, sound an alarm, create a task, write a note or start focus. Timed alarms can sound one to five times, one minute apart. Each sound is a separate run. Pausing a rule cancels remaining runs after rescheduling. Starting focus preserves an active or paused session.
- **On demand** routines run with Play. The desktop browser can open an HTTPS site. The iPhone can [run a named Apple Shortcut](https://support.apple.com/en-is/guide/shortcuts/apd624386f42/10.0/ios/27). Both require confirmation. Use public site URLs without secrets and only shortcuts you trust.

## Delivery and privacy

**On iPhone**, Dayline schedules up to 60 upcoming notification requests across workflows, reminders, alarms and focus. Reopen the app to refill the queue or pick up changed and cancelled meetings. It refreshes on return, when iOS reports calendar changes while active and every five minutes while open. Changes that arrive while Dayline is closed can leave previously scheduled alerts in place until it refreshes. Standard notifications can be silenced by Focus, Silent mode or system settings. They are unsuitable for critical wake-ups.

**On desktop**, the browser checks calendars every five minutes after a successful read. Reloading clears the in-memory calendar session. Choose **Read calendars** again after reloading. Browser throttling, audio restrictions and sleep can delay or prevent alerts. The calendar bridge requires macOS. Local browser workflows can operate without the bridge.

**On both devices**, creating notes and tasks and starting focus require Dayline to be active. Missed actions are not reliably replayed. With [Device sync](SYNC.md), saved rules and calendar choices travel between devices. Enable notifications on each device where you want to receive alerts. A rule can sound on both.

The calendar selection and occurrence rules use hashed identifiers. Imported events stay out of personal JSON exports, as do the rules themselves. A workflow can put its message in a notification, a task or a note. Matching titles are excluded by default. If enabled, meeting titles can appear on your lock screen and in exported tasks or notes. Keep sensitive information out of names, filters and messages.
