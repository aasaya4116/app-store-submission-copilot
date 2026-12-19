# Read your App Store Connect submission

This optional command takes a read-only snapshot of one iOS version and one language. It runs on your computer with Node.js 20 or newer. You can use the offline tools without an Apple account.

## 1. Set up a team key

In App Store Connect, go to **Users and Access → Integrations → App Store Connect API → Team Keys**. The Account Holder can request API access if needed. An Account Holder or Admin can generate a team key. Choose the least privileged role that can read the version and review details you need. Team keys apply across the account's apps. This command supports team keys only. [Apple's key setup instructions](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api/)

Keep the downloaded `.p8` file in a private folder outside this repository. Apple offers one download. Never paste the key into the browser, a chat, or a command. Set the **path** and the two IDs in your current terminal session. The CLI reads the environment directly.

**macOS or Linux**

```sh
export ASC_KEY_ID="YOUR_KEY_ID"
export ASC_ISSUER_ID="YOUR_ISSUER_ID"
export ASC_PRIVATE_KEY_PATH="$HOME/.private/AuthKey_YOUR_KEY_ID.p8"
```

**PowerShell**

```powershell
$env:ASC_KEY_ID = "YOUR_KEY_ID"
$env:ASC_ISSUER_ID = "YOUR_ISSUER_ID"
$env:ASC_PRIVATE_KEY_PATH = "$HOME\.private\AuthKey_YOUR_KEY_ID.p8"
```

## 2. Choose the exact version

Find the numeric **Apple ID** under [App Information](https://developer.apple.com/help/app-store-connect/reference/app-information/app-and-compliance-information/). Use the version displayed on the iOS version page. Replace the example values below and run the command from the repository root.

```sh
node bin/review.cjs connect --app-id 1234567890 --version 1.2.3 --locale en-US
```

If you already have the API's [App Store version resource ID](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-apps-_id_-appstoreversions), use that ID instead. The build number and review submission ID identify different resources.

```sh
node bin/review.cjs connect --version-id 00000000-0000-0000-0000-000000000000
```

## 3. Import the report

Add `--json` to either command. Save the output as UTF-8, open the standalone HTML and choose **App Store Connect** to import the report. The locale defaults to `en-US`. Repeat with each exact locale you use.

```sh
node bin/review.cjs connect --app-id 1234567890 --version 1.2.3 --locale en-US --json > connect.json
```

For Windows PowerShell 5.1, use `--json | Set-Content -Encoding UTF8 connect.json` in place of `--json > connect.json`.

The report contains the version, selected build number when available, current version state, locale and findings. A **block** flags a definite missing value or processing failure. **Verify** means you need to inspect something in App Store Connect, including unavailable data. **Pass** applies only to the narrow check described. Run the command again after changes.

## What's covered

- [Version and related records](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-appstoreversions-_id_) show the review state, build and processing status, copyright, and whether the review contact fields are populated.
- [Localized listing fields](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-appstoreversions-_id_-appstoreversionlocalizations) cover the presence of a description, keywords and support URL. Check their accuracy, link availability and any required update notes yourself.
- [Screenshot sets](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-appstoreversionlocalizations-_id_-appscreenshotsets) show upload processing. Empty results need a manual check because [localizations can inherit images](https://developer.apple.com/help/app-store-connect/manage-app-information/localize-app-information/). Confirm all required displays, image order and content.

Verify privacy disclosures, age ratings, reviewer access, device behavior and any further requirements in App Store Connect. The snapshot cannot submit, edit, release or determine approval eligibility.

## Data handling and errors

The CLI sends only GET requests to Apple's API. Each request uses a [scoped, two-minute token](https://developer.apple.com/documentation/appstoreconnectapi/generating-tokens-for-api-requests). It refuses redirects. It reads review contact and listing fields into memory and excludes their values from output. It never requests demo credentials, notes or image files. Keep the report private if the version or release status is sensitive.

For HTTP 401, check the issuer ID, matching key and system clock. For 403, confirm the key has the required role. For 404 or no exact match, check the team, app and version. For 429, wait before trying again. If Apple omits a field or a localization is inaccessible, verify it in App Store Connect before continuing.
