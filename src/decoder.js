'use strict'

// Match common English review messages locally. Only the fixed advice below
// can enter a report, even when the message contains private correspondence.
const Decoder = (() => {
  const guidelines = 'https://developer.apple.com/app-store/review/guidelines/'
  const reply = 'https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/reply-to-app-review-messages/'
  const deletion = 'https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion'
  const plan = (reference, link, reason, title, path, steps, retest) => ({
    title, reference, source: link.startsWith('#') ? guidelines + link : link, reason, path, steps, retest
  })

  const plans = {
    access: plan('5.1.1(v)', '#privacy', 'access', 'Check what really needs a login', 'Account access or app change', [
      'List the tasks available to a new user. If the app lacks significant account features, let people use it without registering. Check that public requests also work signed out.',
      'Ask for sign-in at the first private action. If identity is essential from launch, explain which account data makes that necessary and provide reviewer access.'
    ], 'Start signed out on a clean install. Describe the taps to complete a public task and cancel a sign-in prompt, or demonstrate why the task needs a specific account.'),

    deletion: plan('5.1.1(v)', deletion, 'deletion', 'Make permanent account deletion discoverable', 'App or service change', [
      'Check every signup route, including guest accounts created automatically. Let users start deletion in the app. If completion happens online, link straight to the deletion page.',
      'Verify the service deletes the account and associated data subject to retention obligations. Sign-out and deactivation leave the account intact. Check Apple’s limited exception before relying on support.'
    ], 'Use a disposable account and keep Apple’s demo account intact. Document the exact taps, confirmation, expected delay and loss of access once deletion completes.'),

    account: plan('5.1.1(v)', '#privacy', 'other', 'Clarify the account issue', 'Investigate first', [
      'Check whether Apple flags forced sign-in, required personal details or missing account deletion. The guideline number alone covers several situations.',
      'Compare the first launch and account settings with the issue description. Ask Apple which action failed if the message gives no steps.'
    ], 'Record the affected path with test data and identify the first step that blocks the user.'),

    demo: plan('2.1', '#app-completeness', 'demo', 'Restore reviewer access', 'Reviewer access or service', [
      'Check the active demo account, sample data and backend. Enter working credentials only in the dedicated App Review sign-in fields. Make every verification step accessible to Apple.',
      'Give exact steps to reach restricted features. If legal or security constraints prevent a demo account, seek Apple’s approval for a fully functional demo mode.'
    ], 'Use a fresh session on the selected build. Verify the review login reaches meaningful data and all features without help from your personal device.'),

    bug: plan('2.1', '#app-completeness', 'demo', 'Reproduce the reported failure', 'Investigate app and service', [
      'Match the reviewed build, device, OS and account state. Repeat Apple’s taps with release services. Check crash reports and service logs around the failure.',
      'Isolate the failing step. Upload and select a replacement build if app code changes. For a service correction, test the selected build against the corrected service.'
    ], 'Repeat the exact failing sequence on a clean install and after relaunch. Note the version, build, device, OS, taps and observed result.'),

    products: plan('2.1(b)', '#app-completeness', 'demo', 'Make purchases available for review', 'Product setup or app change', [
      'Check that the affected products are configured, submitted for review as needed and visible on the intended storefront.',
      'Describe how to reach each purchase in review notes. Explain any configured products that are intentionally unavailable.'
    ], 'In the sandbox, navigate to each affected offer, complete a test purchase and verify delivery. Include the route to the offer in your reply.'),

    complete: plan('2.1', '#app-completeness', 'demo', 'Identify what blocked review', 'Investigate first', [
      'Look for the failing step, device, missing information or inaccessible content in the full message. Check the submitted build, reviewer access, backend and public links.',
      'Answer any direct questions in App Store Connect. Ask Apple for the failing steps if you cannot tell what stopped the review.'
    ], 'From a clean install, demonstrate the affected task on the selected build. Report the actual result and attach any evidence Apple requested.'),

    screenshots: plan('2.3.3', '#accurate-metadata', 'metadata', 'Replace misleading screenshots', 'Store metadata', [
      'Recapture the current app on the affected device size with fictional data. Lead with a real task and show its result beyond the launch and login screens.',
      'Check every affected language and device set in App Store Connect. If the only change is metadata, Apple allows resubmission of the same build.'
    ], 'Compare each saved screenshot with that screen in the selected build. Name the corrected device sets and languages.'),

    rating: plan('2.3.6', '#accurate-metadata', 'metadata', 'Recheck the age rating', 'Store metadata', [
      'Map the content and capabilities Apple mentions to the questions under App Information. Include any content available after sign-in.',
      'Correct the affected answers based on the current app. Review the resulting ratings before saving.'
    ], 'Compare the saved answers to the screens where the flagged content can be reached. Explain any access controls.'),

    listing: plan('2.3', '#accurate-metadata', 'metadata', 'Match the listing to the build', 'Store metadata or app change', [
      'Find the exact claim or asset Apple mentions. Compare it with the selected build, including paid features and third-party branding.',
      'Correct each affected localization. A metadata-only correction can reuse the build. If you change shipped functionality, test and select a new build.'
    ], 'Open the saved product page fields for each affected language. Give Apple the path to verify each feature in question.'),

    support: plan('1.5', '#developer-information', 'other', 'Fix the support destination', 'Store metadata or website', [
      'Open the Support URL in each affected localization. Fix broken redirects and provide an accessible way to reach support.',
      'Update the saved URL and check that the app also provides working contact information.'
    ], 'Open the saved link signed out on a device. Verify the contact method works and describe where to find it.'),

    policy: plan('5.1.1(i)', '#privacy', 'other', 'Correct privacy policy access and content', 'Policy, metadata or app change', [
      'Open the public privacy policy from App Privacy and inside the app. Repair missing or inaccessible links.',
      'Compare the policy with actual collection, use, third-party sharing, retention and deletion. Check the published privacy answers against the same data flows.'
    ], 'Verify both links signed out. Point Apple to the policy sections and in-app route relevant to the concern.'),

    permission: plan('5.1.1', '#privacy', 'other', 'Explain and limit permission requests', 'App binary or configuration', [
      'Find the permission and feature Apple mentions. Remove unnecessary access. For required prompts, write a localized purpose string with a concrete example of how the data is used.',
      'Prompt at the relevant action. Respect denial and keep unrelated features usable. Inspect the purpose string in the built app.'
    ], 'Reset permissions on a test device. Trigger the prompt, verify the displayed copy and test both denial and approval.'),

    privacy: plan('5.1.1', '#privacy', 'other', 'Trace the data Apple flagged', 'Investigate collection and disclosures', [
      'Identify the data requested, where it goes and why the feature needs it. Check optionality, consent, retention and collection by embedded SDKs.',
      'Remove unnecessary collection. Align the app’s behavior, privacy policy and App Privacy answers. Ask which field or action is at issue if it remains unclear.'
    ], 'Follow the affected action with a new test account. Check what data leaves the device and what still works after declining optional access.'),

    tracking: plan('5.1.2(i)', '#privacy', 'other', 'Verify tracking and permission timing', 'Privacy disclosures or app change', [
      'Check third-party SDKs and compare actual behavior with App Privacy. If the app tracks users, request permission through App Tracking Transparency before tracking starts.',
      'If the app does not track, correct any inaccurate disclosures and explain the data flows. Do not add a prompt just to match a mistaken label.'
    ], 'Check outgoing requests before a decision, after denial and after approval on a test device. Describe the prompt path when applicable.'),

    sharing: plan('5.1.2', '#privacy', 'other', 'Check consent before sharing data', 'Privacy disclosures or app change', [
      'Identify recipients, including third-party AI services, and which personal data they receive. Compare this with disclosures in the app.',
      'Explain the recipient and purpose before transfer. Obtain explicit permission before sharing personal data with third-party AI and honor refusal.'
    ], 'Exercise the relevant action before consent and after refusal. Verify no unauthorized transfer occurs and show Apple the consent path.'),

    payments: plan('3.1.1', '#in-app-purchase', 'other', 'Check how paid features unlock', 'Business model and purchase flow', [
      'Separate digital unlocks from physical purchases. Map the checkout and external links by storefront. Review applicable exceptions and entitlements before choosing a fix.',
      'Use In-App Purchase for digital unlocks where required. Explain any applicable exception and provide the reviewer’s path to the offer.'
    ], 'On the affected storefront, verify the offer, purchase and resulting access using a test account. Check restoration for restorable purchases.'),

    subscriptions: plan('3.1.2', '#subscriptions', 'other', 'Clarify the subscription offer', 'Purchase screen or listing', [
      'Compare the offer, duration, price, renewal terms and ongoing value with the configured subscription. Check the privacy and terms links Apple mentions.',
      'Correct the paywall or listing where the mismatch occurs. Tell Apple how to reach the subscription screen.'
    ], 'Check the localized offer before purchase. Test subscription access and restoration in the sandbox.'),

    login: plan('4.8', '#login-services', 'other', 'Evaluate equivalent sign-in options', 'Login design or explanation', [
      'Check whether a third-party login establishes the primary account and whether a listed exception applies.',
      'Where required, offer an equivalent option that limits collection to name and email, supports private email and avoids advertising tracking without consent. Consider Sign in with Apple.'
    ], 'From a signed-out launch, create an account with the equivalent option and private email. Verify the same features are available or document the applicable exception.'),

    functionality: plan('4.2', '#minimum-functionality', 'other', 'Demonstrate lasting utility', 'Product change or walkthrough', [
      'Identify a repeatable task people can complete beyond reading static pages or opening a website. Check whether a reviewer can discover and finish it.',
      'Show the existing workflow if Apple missed it. If the app lacks meaningful utility, improve the product before submitting a replacement build.'
    ], 'Demonstrate the task from launch to a useful outcome, then show how someone benefits on a return visit.'),

    spam: plan('4.3', '#spam', 'other', 'Investigate similarity to other apps', 'Product and distribution strategy', [
      'Determine whether Apple cites duplicate submissions or a saturated category. Compare workflows and content with related apps.',
      'Consider combining variants into one app. Show distinctive, substantive functionality and address any duplication before resubmitting.'
    ], 'Prepare a side-by-side feature comparison and reproducible steps showing the distinct user benefit.'),

    moderation: plan('1.2', '#user-generated-content', 'other', 'Check content moderation', 'App and moderation process', [
      'Verify filtering, reporting and user blocking across every surface where people can contribute content.',
      'Provide public contact information and a process for timely responses to reports. Document where Apple can find the controls.'
    ], 'With two test accounts, exercise filtering, submit a report, verify it reaches moderation and confirm blocking works.'),

    evidence: plan('App Review reply', reply, 'other', 'Prepare the requested demonstration', 'Reviewer evidence', [
      'Identify the requested features, hardware and account state. Record the selected build with test data. Keep passwords and personal information out of view.',
      'Review the recording, follow Apple’s delivery instructions and provide exact steps in your reply before resubmitting.'
    ], 'Play back the full recording and check that the requested actions and outcomes are visible. Verify that the reviewer can access the evidence.'),

    unknown: plan('App Review reply', reply, 'other', 'Clarify the unresolved request', 'Manual review', [
      'Open the full review thread and compare the guideline, requested changes and affected build. This tool could not identify a specific fix for this issue.',
      'Answer each question in App Store Connect. If the issue is unclear, ask Apple for the failing action or expected behavior before changing the app.'
    ], 'Verify the reported behavior on the selected build and collect the evidence Apple requests. Describe only changes you confirmed.')
  }

  // Numbers alone can be ambiguous. For example, Apple uses 5.1.1(v) for
  // both login walls and deletion. Prefer the reviewer's concrete complaint.
  const numbers = new Map([
    ['1.2', 'moderation'], ['1.5', 'support'],
    ['2.1', 'complete'], ['2.1(a)', 'complete'], ['2.1(b)', 'products'],
    ['2.3', 'listing'], ['2.3.3', 'screenshots'], ['2.3.6', 'rating'],
    ['3.1.1', 'payments'], ['3.1.1(a)', 'payments'], ['3.1.2', 'subscriptions'],
    ['4.2', 'functionality'], ['4.3', 'spam'], ['4.3(a)', 'spam'], ['4.3(b)', 'spam'], ['4.8', 'login'],
    ['5.1.1', 'privacy'], ['5.1.1(i)', 'policy'], ['5.1.1(ii)', 'permission'],
    ['5.1.1(iii)', 'privacy'], ['5.1.1(iv)', 'permission'], ['5.1.1(v)', 'account'],
    ['5.1.2', 'sharing'], ['5.1.2(i)', 'sharing']
  ])
  const cues = {
    deletion: /\b(?:account deletion|delet(?:e|ing) (?:an? |the |their |your |user |users?['’]s? )?accounts?|deletion of (?:an? |the |their |your )?accounts?)\b/,
    access: /\b(?:mandatory|requir(?:es?|ing|ed)|must|forc(?:es?|ing|ed))\b.{0,40}\b(?:register|registration|account creation|creat(?:e|ing) an account|sign[ -]?(?:in|up)|log[ -]?in)\b|\b(?:log[ -]?in|sign[ -]?(?:in|up)|registration|account creation) (?:is )?(?:mandatory|required)\b|\b(?:without (?:a )?(?:log[ -]?in|sign[ -]?in|registration)|not account[ -]based|significant account[ -]based features|login wall)\b/,
    account: /\baccount sign[ -]?in\b/,
    demo: /\b(?:demo (?:account|login|credentials|user)|test account credentials|(?:invalid|expired|incorrect) (?:username|password|credentials)|(?:unable to|could not|couldn['’]t) (?:log[ -]?in|sign[ -]?in|access (?:all or part|all of the features)))\b/,
    bug: /\b(?:crash(?:ed|es|ing)?|freez(?:e|es|ing)|froze|unresponsive|blank screen|infinite loading|failed to (?:launch|load)|one or more bugs|bug description|unexpected error|displayed an error)\b/,
    products: /\b(?:unable to (?:locate|find|review)|could not (?:locate|find|review))\b.{0,50}\bin[ -]app purchases?\b/,
    complete: /\bapp completeness\b/,
    screenshots: /\bscreenshots?\b.{0,55}\b(?:do(?:es)? not|don['’]t|only|should|misleading|show|reflect|incorrect|inaccurate|display)\b|\b(?:replace|update|misleading|inaccurate|incorrect)\b.{0,32}\bscreenshots?\b/,
    rating: /\bage rat(?:ing|ings|ed)\b/,
    listing: /\b(?:accurate metadata|inaccurate metadata|misleading (?:metadata|description)|irrelevant keywords)\b/,
    support: /\bsupport (?:url|link|page)\b/,
    policy: /\bprivacy policy (?:url|link|page|is missing)|\b(?:missing|include|provide|access|find|locate)\b.{0,24}\bprivacy policy\b/,
    permission: /\b(?:purpose strings?|usage descriptions?|ns\w+usagedescription|permission prompts?)\b/,
    privacy: /\b(?:app privacy details|data collection and storage|unnecessary personal information)\b/,
    tracking: /\b(?:app ?tracking ?transparency|att prompt|track(?:ing)? users|permission to track|tracking permission)\b/,
    sharing: /\b(?:data use and sharing|third[ -]party (?:ai|artificial intelligence))\b/,
    payments: /\b(?:must use|use of|without using) (?:apple['’]s )?in[ -]app purchase\b/,
    subscriptions: /\bauto[ -]renewable subscriptions?\b/,
    login: /\b(?:login services|equivalent login|equivalent (?:sign[ -]?in|log[ -]?in) option)\b/,
    functionality: /\b(?:minimum functionality|repackaged website|limited functionality)\b/,
    moderation: /\b(?:user[ -]generated content|block abusive users|report offensive content)\b/,
    evidence: /\b(?:demo(?:nstration)? video|video demonstration|screen recording|video (?:that )?(?:demonstrat|show)(?:es|s|ing))\b/
  }

  const prefer = {
    account: ['access', 'deletion'],
    privacy: ['account', 'access', 'deletion', 'permission', 'policy', 'tracking', 'sharing'],
    complete: ['demo', 'bug', 'products', 'support', 'evidence'],
    listing: ['screenshots', 'rating'],
    sharing: ['tracking']
  }

  // A more specific match can replace a broad one inside a single issue.
  // A separate metadata complaint must survive a later screenshot complaint.
  function topics(number, text) {
    const found = new Set()
    if (number) {
      const topic = numbers.get(number) ||
        (/^2\.3\.\d+$/.test(number) && 'listing') ||
        (/^3\.1\.2\([abc]\)$/.test(number) && 'subscriptions')
      found.add(topic || 'unknown')
    }
    const prose = text.replace(/\s+/g, ' ')
    for (const [key, pattern] of Object.entries(cues)) {
      if (pattern.test(prose)) found.add(key)
    }
    return [...found].filter(key => !prefer[key]?.some(other => found.has(other)))
  }

  function decode(text) {
    if (typeof text !== 'string' || text.length > 50000) {
      throw new Error('Use a review message of up to 50,000 characters.')
    }
    if (!text.trim()) return []
    const message = text.normalize('NFKC').toLowerCase().replace(/\p{Dash_Punctuation}/gu, '-')
    const matches = new Set()
    // Avoid treating inline version or build numbers as guideline references.
    const heading = /(?:\bguidelines?[ \t]*(?:[:#][ \t]*)?|^[ \t]*(?:[#*•-]+[ \t]*)?)([1-5]\.\d{1,2}(?:\.\d{1,2})?)(?!\.\d|\w)(?:[ \t]*(\([a-z]{1,4}\)))?/gm
    let start = 0
    let number = ''
    for (const match of message.matchAll(heading)) {
      for (const key of topics(number, message.slice(start, match.index))) matches.add(key)
      start = match.index + match[0].length
      number = match[1] + (match[2] || '')
    }
    for (const key of topics(number, message.slice(start))) matches.add(key)
    if (!matches.size) matches.add('unknown')
    return [...matches].map(key => {
      const result = { ...plans[key], steps: [...plans[key].steps] }
      if (key === 'bug' && /\bipad(?:os)?\b/.test(message)) {
        result.steps.push('Recheck on iPad, including rotation and controls that may be hidden by the keyboard.')
      }
      if (key === 'demo' && /\b(?:two[ -]factor|2fa|otp|verification code|one[ -]time (?:passcode|password))\b/.test(message)) {
        result.steps.push('Check whether a verification code goes to a developer’s phone or inbox. Provide an independent way to complete the demo sign-in without weakening authentication for real users.')
      }
      if (key === 'deletion' && /\b(?:contact support|customer (?:service|support)|send an email|support request)\b/.test(message)) {
        result.steps.push('Check the last confirmation step. A button that just opens a support conversation usually needs to lead to a deletion request the user can complete directly.')
      }
      return result
    })
  }

  return { decode }
})()

if (typeof module !== 'undefined' && module.exports) module.exports = Decoder
