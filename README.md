# App Review Kit

**An open-source App Store submission copilot for first-time founders and AI-assisted developers.**

You have a working iOS app. What do you put in App Store Connect? Which build did you test? Did Apple receive the submission? If it came back, what should you fix first?

App Review Kit walks you through one requirement at a time, drafts your store listing, checks screenshot files and helps you respond to App Review. Use it in a browser, in a terminal or with your coding agent.

**[Download the standalone HTML](app-review-kit.html)** · [Use the agent](skills/app-review-preflight/SKILL.md) · [Connect to Apple](docs/connect.md)

## Try it in a minute

1. On GitHub, open [app-review-kit.html](app-review-kit.html), choose **Download raw file** and open the saved file in a browser. No install, account, API key or server required.
2. Choose **Try an example**. Fieldnote, a fictional birding app, fixed a sign-in barrier in build 12. Build 11 is still selected for review and two URLs point to example pages.
3. In **Submission plan**, choose **App Review**. Change the selected build to `12` to see the mismatch clear in the demo. Open **Checklist & drafts → Drafts → Reply to App Review** to see how a reviewer can retest the fix.
4. Choose **New** for your app. **Export JSON** saves an unencrypted answers file. **Import** resumes it. Closing or refreshing the page clears the tab.

## Start where you’re stuck

| You need to… | Open | What you get |
| --- | --- | --- |
| Submit for the first time | **Guide** | One next action based on your answers and the last status you confirmed. Track a draft, receipt, a rejection or a pending release. |
| Explain the app | **Store listing** | Subtitle, description, keywords, promotional text, reviewer notes and update text from your own feature details. Character and UTF-8 byte counts are shown beside the drafts. |
| Pick the right images | **Screenshots** | Local PNG and JPEG checks, device-size matching, ordering controls and a visual checklist for each image. |
| Work out what Apple flagged | **Rejection decoder** | Paste redacted feedback for likely issues, suggested corrections and retests. Choose the primary issue to start a resubmission. |
| Check Apple’s records | **App Store Connect** | Import a read-only report for one iOS version and language. See build, contact, copyright, listing and screenshot gaps. |
| Prepare reviewer access and evidence | **Checklist & drafts** | Check account boundaries, deletion, privacy, device tests and build selection. Copy or download a test plan, notes and a reply. |

**Ready for Review** means the version is in a draft. **Waiting for Review** or **In Review** confirms Apple received it. The guide explains the next step for each [Apple status](https://developer.apple.com/help/app-store-connect/reference/app-information/app-and-submission-statuses/). It never submits, sends replies or releases an app.

### How the checks work

- The checklist adapts to the app. An app that creates guest accounts automatically has different deletion checks from one that never creates an account. A resubmission compares the prior build to the candidate and asks you to verify each correction.
- **Blockers** need a fix. **To verify** means evidence is missing or a manual check is needed. **Passed** applies only to the stated check. Reports stay separate from your answers.
- The browser uses local rules and templates. The decoder recognizes English phrases and guideline numbers. Ambiguous feedback needs human review. Confirm every claim, keyword, fix and placeholder before sending a draft.
- Check **one display size and language at a time**, up to ten original iPhone or iPad captures. The browser tool limits files to 32 MiB each. You confirm what each screenshot shows, including personal data and paid features. Match the order in App Store Connect and verify the required devices there.
- For optional live checks, [configure a local team key](docs/connect.md) and run the `connect` command. Import its JSON in **App Store Connect**, then confirm the status for the right app and version. Run again after changes. To try this without credentials, load Fieldnote and import the [fictional report](examples/fieldnote-report.json). Its selected build conflicts with the candidate.

## Use with a coding agent

Give a compatible agent the [skill file](skills/app-review-preflight/SKILL.md) or copy the `skills/app-review-preflight` folder into its skills directory. The skill works independently of the CLI, including on native iOS projects.

> Use $app-review-preflight to guide my first submission. Start with what you can verify from the project. Ask for one device check at a time.

> Apple flagged 5.1.1(v). Trace the guest path and public data requests. Help me prove what changed and draft a reply using only confirmed facts.

Your agent provider’s data handling policies apply to anything you share with it.

## Use from a terminal

Run from the repository root with Node.js 20 or newer. No package install is needed.

```sh
node bin/review.cjs guide examples/fieldnote.json
node bin/review.cjs listing examples/fieldnote.json
node bin/review.cjs decode examples/feedback.txt
node bin/review.cjs guide examples/fieldnote.json --report examples/fieldnote-report.json
node bin/review.cjs check examples/fieldnote.json --json --strict
```

- `guide` gives the next action. `listing` drafts copy from the same answers. Add one real action per line in `features`, comma-separated `searchTerms` and customer-facing `whatsNew` for updates. `reviewState` records the last status you confirmed. See the [supported values](src/review.js).
- `decode` reads a redacted UTF-8 text file with up to 50,000 characters. `check` prints findings and drafts. Use `--json` for machine-readable results. Reports are separate from profiles. Input files are limited to 128 KiB. `check --strict` exits 1 for any blocker or unverified answer. Success exits 0 and invalid input or usage exits 2.
- `node bin/review.cjs template` prints a blank answers profile. `node bin/review.cjs inspect ./path/to/expo-app --json` prepares importable hints from static `app.json`, `eas.json` and `package.json` files up to 1 MiB each. It never runs dynamic project configuration. Confirm the latest build, especially with remote versioning.
- `node bin/review.cjs connect --app-id 1234567890 --version 1.2.3 --locale en-US --json` reads Apple’s API. Use your own ID and version. See [setup and troubleshooting](docs/connect.md).

## Privacy and limits

The standalone HTML has no analytics, external assets, background requests or persistent storage. Apple guidance links open when you follow them. Exports exclude pasted feedback, screenshot files and imported reports. **Keep passwords, keys and personal records out of every profile.** Use App Store Connect’s dedicated fields for demo credentials. Keep exports and logs private.

Only the optional `connect` command contacts Apple. It uses GET requests and leaves contact and listing values out of reports. The kit cannot establish that public pages work, certify compliance or guarantee approval. Check the current rules for your app, particularly purchases, user-generated content and children’s data.

## Apple references

- [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) and [account deletion](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion)
- [App privacy](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/), [app name and subtitle](https://developer.apple.com/help/app-store-connect/reference/app-information/app-and-compliance-information/), [version metadata](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/) and [screenshot sizes](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/)
- [Select a build](https://developer.apple.com/help/app-store-connect/manage-builds/choose-a-build-to-submit/), [submit for review](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-app/), [reply to App Review](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/reply-to-app-review-messages/) and [resolve a rejection](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/manage-a-submission-with-unresolved-issues/)

## Contributing

Use fictional examples and link to Apple’s guidance when changing a rule. Add a matching case and a counterexample. Edit `src/` and `web/`, then run `npm run build` and `npm run check`. Include the regenerated standalone HTML in your pull request. To test the browser flows, run `node scripts/browser-check.cjs "/path/to/chrome"` with a local Chrome or Chromium executable. The test uses temporary profiles and synthetic data.

Independent project, unaffiliated with Apple. [MIT license](LICENSE)
