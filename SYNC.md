# Dayline account sync

## Sign in on both devices

1. Save drafts and refresh [Dayline on the Mac](http://127.0.0.1:4173/) in the browser profile that holds your data. Choose **Create account**. Verify your email with the code from Cognito. For an existing login choose **Email or passkey**, **Sign in with Google** or **Sign in with Apple**. Social sign-in opens a separate account on first use.
2. Wait for **Live**. Check the displayed email. On the device with your most complete local copy, open **Settings** on desktop or **Library → Settings & transfer → Account & security** on iPhone. Select **Import local workspace** and confirm. This copies your personal items, workflows and selected preferences. The original local workspace stays on the device for migration. The signed-out screen does not load it.
3. On iPhone, open Dayline and sign in with the same account. If the phone holds your most complete copy, do the import here instead. If it has additional local records, wait for sync before importing those too. Matching IDs keep the account copy. Imports can change your calendar choices.
4. Save a test note on the Mac, edit it on the phone and check the edit on the Mac. Delete the test note and check both lists. Try **Calendar → Month / Agenda** for a settings check.

Dayline no longer accepts pairing codes. The former shared AWS workspace remains unassigned. No new account automatically receives it. If a device has unsynced data, keep its app or browser profile intact until you verify the import.

Use a single Dayline tab for editing. Run `node server.mjs --calendar --cloud` from the project root to restart the Mac server. It listens on loopback. Use a trusted Mac and browser profile. Other processes on the Mac can access the local server. The iPhone can sync while the Mac is off.

## Sign-in security

- New passwords require at least 12 characters including uppercase, lowercase, a number and a symbol. Use **Forgot password** at sign-in to recover through your verified email.
- **Remember me** keeps a refresh token for up to 30 days in an HttpOnly browser cookie or the iPhone’s device-only Keychain. With it off, the cookie lasts for the browser session and iPhone keeps the session in memory until the app exits. Explicitly sign out on a shared device. Cached records remain in the browser profile or app storage.
- On the Mac, use **Settings → Passkeys & authenticator**. On iPhone use **Account & security**. Add the private setup key to a time-based authenticator and enter a six-digit code to enable MFA. Keep the setup key private.
- Choose **Add passkey** and follow Cognito’s prompts on a compatible device. Use your account email to start your next sign-in. A passkey requires device verification. Use the same sign-in method on each device. Social identities are separate unless deliberately linked.
- **Lock Dayline with Face ID** locks the signed-in workspace when the iPhone app enters the background. Enable **Remember me** for the lock to carry over with the session after a restart. Face ID is a local lock. Notification previews follow iOS settings.

## What travels

- Registered installations, alarm destinations, and short-lived ring and dismissal signals. Ring signals expire after two minutes and dismissals after two days on the next sync. Device registrations persist across sign-outs.
- Work status colors, availability labels in selected calendar feeds and status-specific alarm rules. The iPhone system alarm switch and permissions stay on each device.
- Personal events, tasks and reminders, completion, deadlines, goals, notes, pins, colors, alarms, repeat rules, workflows, enabled states, focus time and deletions.
- Profile name, visible sections, animation preference, notes layout, task grouping, desktop overlay shortcut, selected work calendar, calendar filters for workflows, Work only and Month / Agenda.
- Calendar feeds are optional. Dayline skips examples, drafts, unselected external calendars and permission grants. A title copied into a personal note or reminder remains there after its calendar is disconnected.
- Workflow configurations travel together. Apple Shortcuts run on iPhone. Scheduled note and task creation use a shared ID to avoid two copies of the same run. Alerts can sound on both devices.

## Sync an external calendar

Use the device that already sees the calendar in Apple Calendar. On Mac, open your profile → Connections → Read calendars. On iPhone, open Library → Settings & transfer → Calendar sync & work calendar → Read iPhone calendars. Choose **Sync calendar** beside each source you want to send. Check your organization’s sharing rules before enabling work calendars. Sign in with the same Dayline account on the receiving device. Calendar permission is only needed where Dayline reads Apple Calendar.

Dayline copies the calendar name and provider, hashed calendar and occurrence identifiers, event titles, display dates and times, and original start and end timestamps. It excludes event descriptions, URLs, locations and attendees as separate fields. Data in the title itself is included. These copies are read-only, excluded from JSON exports and stored in your account cache and encrypted AWS storage. Notifications still require permission on each receiving device.

The device that enabled a calendar publishes the latest successful read, covering two months back through one year ahead. The Mac polls every five minutes while running. Open the iPhone app for updates if it is the source. Pulling to refresh on another device retrieves the latest published version. Matching local calendars take precedence on that device. Matching uses provider, type and calendar name. Differences in provider labels or duplicate names can prevent matching.

Use **Stop local reads** to pause the local calendar connection. The last published copy remains. **Remove cloud copy** removes that feed from the live account after sync, leaving the original and any independent local reads intact. Offline devices update when they reconnect. To switch publishers, remove the feed, wait for the removal to sync and enable it again on the new publisher. Keep feeds under 1.6 MB combined on the publishing client.

## Delivery and recovery

Pull down on Today, Calendar, Tasks, Library, Goals, Alarms, Workflows or Settings on the phone to request a full snapshot. Desktop **Settings → Sync now** also requests a full snapshot. Both preserve pending edits. A new device takes existing account preferences on its first sync.

The apps send saved changes over HTTPS and use WebSockets to signal new revisions. They retry if the network drops, reconcile on reconnect and check every 15 seconds for missed signals while live and every four seconds during successful catch-up polling. On iPhone, [iOS can suspend background apps](https://developer.apple.com/documentation/uikit/extending-your-app-s-background-execution-time). Reopen Dayline to refresh pending notifications after changes made elsewhere. A previously scheduled alarm can still fire until the phone has received a cancellation.

An initial merge combines personal records by ID. If two previously independent devices have different IDs for the same content, both are retained. The server keeps each record’s revision. Stale deletions cannot erase newer edits. Competing offline versions of the same item or rule produce a separate conflict copy. Review these before removing either version. Recovered workflow copies are paused and recovered alarms are disabled. Shared preference conflicts use the latest received change. JSON export remains a manual backup of personal items only.

The sync service accepts a serialized live snapshot up to 4,000,000 bytes. Browser storage limits also apply. A limit or a rejected record stops synchronization and leaves edits on the device. Keep a backup before deleting a browser profile or app. **Pause sync** stops updates on the current device. Signing out returns to the sign-in screen. Both actions preserve the cloud copy.

## AWS operation

The `dayline-accounts` and `dayline-personal-sync` CloudFormation stacks use profile `n8n` in `us-east-1`. The app uses Cognito managed login, authorization codes with PKCE, and 15-minute access tokens. The desktop callback is `http://127.0.0.1:4173/auth/callback`. The iPhone callback is `daylinehub://auth/callback`. The pool permits self-service registration with email verification.

API Gateway routes HTTPS exchanges and WebSocket registration to Lambda. Lambda checks each token with Cognito, derives the workspace from its verified subject, and reads or writes only the corresponding `accounts/<subject>.json` object. DynamoDB tracks temporary connections. WebSocket messages signal readiness or a new revision for the same account. The private S3 bucket uses encryption at rest and versioning with seven-day expiration for noncurrent versions. Lambda processes plaintext. AWS administrators with sufficient access can read the records.

The old pairing secret no longer authorizes requests. Lambda cannot read that secret or the previous shared object. `node cloud/configure.mjs` reads stack outputs to generate `cloud/public.json` and `iPhone/Dayline/Backend.swift` with public identifiers only.

## Google and Apple registration

The deployed configuration includes Google and Apple alongside email and passkeys. Keep both providers enabled when updating the account stack. Use the same sign-in method across devices. Both external providers need this exact redirect URI registered in their developer consoles.

```text
https://dayline-hub-6c4146e7.auth.us-east-1.amazoncognito.com/oauth2/idpresponse
```

1. For [Google](https://developers.google.com/workspace/guides/create-credentials), configure a web OAuth client and consent screen in the [Dayline project](https://console.cloud.google.com/auth/overview?project=dayline-hub-6c4146e7). Store a JSON object with `client_id` and `client_secret` in Secrets Manager as `dayline/oauth/google`.
2. For [Apple](https://developer.apple.com/documentation/signinwithapple/configuring-your-environment-for-sign-in-with-apple), associate a Services ID with an App ID enabled for Sign in with Apple. Dayline uses Services ID `local.dayline.personalhub.signin` and primary app `local.dayline.personalhub`. Configure `dayline-hub-6c4146e7.auth.us-east-1.amazoncognito.com` as the domain and the URI above as the return URL. Store `client_id` (the Services ID), `team_id`, `key_id` and `private_key` (the Sign in with Apple key) as JSON fields in `dayline/oauth/apple`. The iPhone development signing certificate is separate.
3. Keep both secrets in `us-east-1` and out of source, chat and command history. See [Cognito’s provider setup guide](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-identity-provider.html). Include every provider you intend to keep active when generating the template. To deploy both from the repository root, run the following commands.

```sh
export AWS_PROFILE=n8n AWS_REGION=us-east-1
template=$(mktemp)
DAYLINE_PROVIDERS=Google,SignInWithApple node cloud/accounts.mjs > "$template" &&
aws cloudformation deploy --stack-name dayline-accounts --template-file "$template" --no-fail-on-empty-changeset &&
node cloud/configure.mjs
```

Restart the Mac server and rebuild the iPhone app to update their dedicated provider buttons. Verify the same provider login opens the same workspace on both devices. Never match accounts by an unverified email address.

For local verification run `node --test`, `sh iPhone/Tests/run.sh` and `swiftc -typecheck Calendar.swift`. These checks use synthetic records and require no personal calendar access.
