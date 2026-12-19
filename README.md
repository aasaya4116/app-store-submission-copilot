# App Review Kit

Prepare an iOS app for Apple’s App Review, or work through a rejection one issue at a time. Get a list of open checks, a device test plan, reviewer notes, and a draft reply for resubmissions.

**No account, subscription, API key or installation needed for the browser version.** The checklist and command-line tools run locally. This independent project is unaffiliated with Apple.

## Try it in a minute

1. Download [app-review-kit.html](app-review-kit.html) using the **Download raw file** button on GitHub. Open the saved file in your browser. You can also download the repository ZIP and open the file at its root.
2. Select **Try an example**. The fictional birdwatching app has three blockers. Two URLs still point to example pages, and build 11 is selected for review even though build 12 was tested.
3. Open **App Review** and change the selected build to `12`. The mismatch clears. Open **Drafts** to see how the tester can reproduce the fix.
4. Choose **New** for your own app. **Export JSON** before closing the tab and use **Import** to resume. Exporting creates an unencrypted file.

## What it checks

- **Access.** Separate useful signed-out actions from features that require an identity. An employee payroll app and a public field guide have different access needs.
- **Accounts.** Identify how users initiate permanent deletion, including automatically created accounts. Plan a test with a disposable account separate from the reviewer login.
- **Privacy and listing.** Check disclosure prompts, policy and support URL structure, keyword byte length, screenshots, age ratings and contact readiness.
- **Release.** Compare the proposed, installed, selected and previously reviewed build numbers for a single app version. Confirm the version as well if build numbers repeat across versions.
- **Resubmission.** Distinguish binary changes from corrections to metadata or server access. Record what changed and how Apple can reproduce the result.

Each finding links to Apple’s guidance. **Blockers** are issues to address before sending. **To verify** means evidence is missing or a manual check is needed. **Passed** reflects the answers and local validation only. A pass cannot establish that a service is live or predict approval.

## Use with a coding agent

The [App Review Preflight skill](skills/app-review-preflight/SKILL.md) can guide a code review, including native iOS projects. Give a compatible agent the skill file or copy the `skills/app-review-preflight` folder into its skills directory. The skill also works without the CLI.

> Use $app-review-preflight to trace the first launch, guest access and account deletion in this project. Tell me what you can prove from code, what I need to test on a phone, and what to put in App Review notes.

> Apple flagged 2.1 because the demo login expired. We fixed access on the server. Help me identify the build to retest and draft a reply using only confirmed facts.

Your agent provider’s data handling policies apply when you use an agent. Keep private material out of prompts.

## Use from a terminal

Requires Node.js 20 or newer. No package install is needed. Run from the repository root.

```sh
node bin/review.cjs check examples/fieldnote.json
node bin/review.cjs inspect ./path/to/expo-app
node bin/review.cjs inspect ./path/to/expo-app --json
node bin/review.cjs template
node bin/review.cjs check review-answers.json --json --strict
```

- `inspect` reads only static `app.json`, `eas.json` and `package.json` files in the selected Expo directory, up to 1 MiB each. Dynamic config is never run. With `--json` it prints only starter answers that can be imported into the browser. Confirm the public app name and actual build before relying on these hints.
- `template` prints a blank JSON object with every possible question key. The simplest way to prepare an input file is to export answers from the browser. Only relevant questions count. See [the example](examples/fieldnote.json) and [the field definitions](src/review.js) for accepted values.
- `check` reads one local UTF-8 JSON profile up to 128 KiB. It prints findings and drafts. `--json` returns the **report**, which differs from an answers file. `--strict` returns exit code 1 for any blocker or unverified item. Otherwise successful runs return 0. Invalid input or usage returns 2.

## Privacy and scope

The HTML and CLI use no analytics, external assets or background requests. Apple reference links open only when you follow them. Input checks catch some obvious credentials, but **never enter secrets or personal records**. Use App Store Connect’s dedicated fields for demo credentials. Keep exported answers, drafts and terminal output private and out of Git and public CI logs.

The kit does not sign in, inspect live URLs, submit builds, publish releases, or determine legal compliance. It covers common submission issues. Apps with purchases, user-generated content, children’s data or other specialized features need additional checks. Verify current requirements and remove draft warnings and placeholders before sending anything.

## Official references

- [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) and [account deletion](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion)
- [App privacy](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/) and [version metadata](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/)
- [Choose a build](https://developer.apple.com/help/app-store-connect/manage-builds/choose-a-build-to-submit/) and [submit for review](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-app/)
- [Reply to App Review](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/reply-to-app-review-messages) and [resolve a rejection](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/manage-a-submission-with-unresolved-issues)

## Contributing

Use fictional examples and link the relevant Apple source when changing a rule. Add a test for a matching case and a counterexample. Edit `src/` and `web/`, then run `npm run build` to regenerate the standalone HTML and `npm run check` to verify the tests and generated file. Include both source and regenerated output in your pull request. Please avoid real app records, rejection screenshots or private logs in issues and fixtures.

[MIT license](LICENSE)
