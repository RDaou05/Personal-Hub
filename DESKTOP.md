# Dayline desktop

Download a build from [Releases](https://github.com/RDaou05/Personal-Hub/releases). Use the x64 installer on Windows or the DMG for Apple silicon (arm64) or Intel (x64) on macOS 14+. Put Dayline.app in your user Applications folder. These personal builds lack commercial code signing and macOS notarization. Your operating system can block them. The development build below is an alternative.

Dayline starts its own loopback service on 127.0.0.1 port 4173. If a compatible Dayline development server is already there, the desktop app shares its UI and overlay. Keep that server running for the session. Quit and reopen Dayline with no development server running to use the packaged UI. Only one desktop instance runs at a time.

Sign in through your system browser using the same account and provider as your iPhone. Return to Dayline after authorization. The browser and app have independent sessions and local storage. Synced data comes from your account. Import any browser-only data from the original browser first. Avoid keeping both clients active for alerts or different accounts on the same helper.

Closing the window keeps the app, reminders and shortcut running while awake. Reopen from the Dock or tray menu. Use Quit Dayline to fully exit. Toggle the overlay with Command Shift 1 or Control Shift 1. Change the binding in Settings. The panel uses the work area of the foreground window’s display, then the pointer display if unavailable. Windows requires Windows PowerShell and a policy allowing local scripts. Dayline does not change that policy.

## Builds and updates

Use Node 24 and npm ci. Run npm test and npm start. On Mac run bash desktop/native.sh with Xcode installed and then bash desktop/package-mac.sh arm64 or x64. On Windows run npm run release -- --win nsis --x64.

[GitHub Actions](.github/workflows/release.yml) builds both desktop targets on main. Both desktop builds and the iPhone build must pass before a release is published. Pushes that arrive during an active run may be combined into the latest pending run. The clients check on startup and hourly, then apply downloads on Quit or via Restart and update in the tray. Closing the window alone keeps the current version running.

- Windows uses electron-updater and the release's latest.yml. The unsigned NSIS installer relies on GitHub release integrity. Protect main and restrict repository write access.
- Personal Mac builds require an authenticated GitHub CLI in /opt/homebrew/bin or /usr/local/bin and a writable installation directory. The app verifies a GitHub-hosted build attestation tied to the repository, release commit, main branch and workflow before extraction. It verifies bundle identity, version and ad hoc signature before swapping on quit. On verification failure, it keeps the current version.
- iPhone builds run model checks, compile for Simulator and publish an unsigned device ZIP. It requires local development signing. The ZIP cannot be installed directly on a phone.

## Paired iPhone updates

Run `bash iPhone/configure-paired.sh /path/to/development-signed/Dayline.app DEVICE_IDENTIFIER` once on a Mac with Xcode, GitHub CLI authentication and an existing Apple Development signing identity and provisioning profile for that iPhone. Obtain the device identifier from `xcrun devicectl list devices`. The Mac stores the device identifier, profile, identity reference and entitlements in the user's private `~/Library/Application Support/DaylinePhone` folder. It does not export the private key.

The per-user launch agent checks the latest release every five minutes while the Mac is awake and signed in. It verifies GitHub Actions provenance for this workflow on main, checks the bundle ID and build number, signs locally, then installs on the paired device over USB or a working Xcode wireless connection. It retries unavailable devices. Check `update.log` and `error.log` in the private folder. Refresh the configuration after renewing a profile. To disable, run `launchctl bootout "gui/$UID/local.dayline.phone-update"` and remove `~/Library/LaunchAgents/local.dayline.phone-update.plist`. Only use one iPhone delivery method per device.

## Optional TestFlight distribution

For TestFlight, set up the app record for local.dayline.personalhub, automatic signing and an internal testing group with automatic distribution. Provide GitHub Actions secrets ASC_KEY (raw App Store Connect API .p8 contents), ASC_KEY_ID, ASC_ISSUER_ID and APPLE_TEAM_ID with sufficient distribution access. The upload step stays inactive without ASC_KEY. Enroll the phone in TestFlight and enable Automatic Updates. Apple controls processing and delivery. A development install does not follow TestFlight releases.
