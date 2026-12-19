'use strict'

// This module runs unchanged in a browser and in Node. Each visible question
// contributes a single check. Blank inputs always require verification.
const ReviewKit = (() => {
  const help = 'https://developer.apple.com/help/app-store-connect/'
  const guidelines = 'https://developer.apple.com/app-store/review/guidelines/'
  const sources = {
    access: ['5.1.1(v) · Accounts', guidelines + '#privacy'],
    deletion: ['5.1.1(v) · Deletion', 'https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion'],
    complete: ['2.1 · App completeness', guidelines + '#app-completeness'],
    metadata: ['2.3 · Accurate metadata', guidelines + '#accurate-metadata'],
    privacy: ['5.1.1 · Privacy', guidelines + '#privacy'],
    data: ['App Privacy', help + 'manage-app-information/manage-app-privacy/'],
    age: ['Age rating', help + 'manage-app-information/set-an-app-age-rating/'],
    app: ['App information', help + 'reference/app-information/app-and-compliance-information/'],
    listing: ['Version information', help + 'reference/app-information/platform-version-information/'],
    build: ['Build selection', help + 'manage-builds/choose-a-build-to-submit/'],
    submit: ['Submit an app', help + 'manage-submissions-to-app-review/submit-an-app/'],
    review: ['Unresolved issues', help + 'manage-submissions-to-app-review/manage-a-submission-with-unresolved-issues/'],
    reply: ['Reply to App Review', help + 'manage-submissions-to-app-review/reply-to-app-review-messages/'],
  }

  const options = entries => Object.entries(entries)
  const yesNo = options({ yes: 'Yes', no: 'No' })
  const hasAccount = d => ['mixed', 'private', 'gated'].includes(d.access)
  const supportsSignup = d => d.access === 'automatic' || (hasAccount(d) && d.signup === 'yes')
  const retry = d => d.stage === 'retry'
  const pathInApp = d => supportsSignup(d) && ['app', 'web'].includes(d.deletion)
  const guest = d => d.access === 'mixed'
  const realAttempt = d => ['credentials', 'demo'].includes(d.reviewer)
  const block = detail => ['block', detail]
  const verify = detail => ['verify', detail]
  const yes = detail => value => value === 'no' && block(detail)
  const question = (id, label, ref, help, extra = {}) => ({ id, label, ref, help, type: 'text', ...extra })
  const select = (id, label, ref, help, choices, extra = {}) =>
    question(id, label, ref, help, { type: 'select', options: options(choices), ...extra })
  const confirm = (id, label, ref, help, when) =>
    question(id, label, ref, help, { type: 'select', options: yesNo, test: yes(help), when })

  function checkUrl(value) {
    let url
    try { url = new URL(value) } catch { return block('Enter a complete public URL, including https://.') }
    if (!/^https?:\/\//i.test(value) || url.username || url.password || /\s/.test(value)) {
      return block('Use a public HTTP or HTTPS address without embedded credentials or spaces.')
    }
    const host = url.hostname.replace(/\.$/, '')
    if (!host.includes('.') || /(^|\.)(localhost|local|test|invalid|example|example\.(com|net|org))$/.test(host)
        || /^(0|127|10|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))\./.test(host)) {
      return block('Replace the example or internal address with your public page.')
    }
    if (url.protocol === 'http:') return verify('Confirm this address is secure and reachable. Prefer HTTPS.')
  }

  const groups = [
    {
      id: 'app', title: 'App details',
      description: 'Start with the version you intend to send to Apple.',
      fields: [
        question('name', 'App Store name', 'app', 'Use the public name from App Information (2–30 characters).', {
          placeholder: 'Fieldnote',
          test: v => ([...v].length < 2 || [...v].length > 30) && block('Use 2–30 characters for your localized app name.')
        }),
        select('stage', 'Submission type', 'submit', 'Choose the current submission. A resubmission adds a reply draft.', {
          first: 'First submission', update: 'Version update', retry: 'Resubmission after rejection'
        }),
        question('version', 'Version on the build', 'build', 'Use the version shown for the uploaded binary.', {
          placeholder: '1.2.0', test: v => !/^\d+(\.\d+){0,2}$/.test(v) && verify('Check the version number on the uploaded binary.')
        }),
        question('build', 'Candidate build number', 'build', 'Copy the build number from the upload, especially if your build service increments it.', {
          placeholder: '12', test: v => !/^\d+(\.\d+){0,2}$/.test(v) && verify('Confirm this exact build number in App Store Connect.')
        }),
        question('purpose', 'Who is it for and what can they do?', 'complete', 'Give the reviewer a one-sentence overview.', {
          type: 'textarea', placeholder: 'Birdwatchers can identify local birds and save sightings.'
        }),
      ]
    },
    {
      id: 'access', title: 'Account access',
      description: 'Trace a fresh launch. Separate actions that need an identity from those that work without one.',
      fields: [
        select('access', 'What can people do before signing in?', 'access', 'Consider the actual app, including whether public screens can load their data.', {
          none: 'Everything · no account is ever created',
          automatic: 'Everything · a guest account is created automatically',
          mixed: 'Browse first, sign in for personal features',
          private: 'Everything depends on a specific account',
          gated: 'Login blocks features that could work publicly'
        }, { test: v => v === 'gated' && block('Check the login requirement. Allow useful public actions before sign-in or document a defensible need for identity. Test the underlying requests while signed out.') }),
        question('guestPath', 'Guest walkthrough', 'access', 'Name the first button and a useful action available without signing in.', {
          when: guest, placeholder: 'Tap Explore as guest → Birds → Search for robin.'
        }),
        question('accountReason', 'What requires an identity and why?', 'access', 'Describe the private data or account feature. Explain why access is needed at that step.', {
          when: hasAccount, placeholder: 'An account keeps personal sightings in sync across devices.'
        }),
        select('reviewer', 'How will Apple access the full app?', 'complete', 'Use the dedicated sign-in fields in App Store Connect. Never enter credentials here.', {
          credentials: 'Working demo account in App Store Connect',
          demo: 'Full demo mode approved by Apple',
          missing: 'No working reviewer access'
        }, { when: hasAccount, test: v => v === 'missing' && block('Provide working demo access. If legal or security constraints require a demo mode, arrange prior approval with Apple.') }),
        question('demoPath', 'How do reviewers start demo mode?', 'complete', 'Provide exact steps to reach all features in the demo.', {
          when: d => hasAccount(d) && d.reviewer === 'demo'
        }),
        select('signup', 'Can the app create an account?', 'deletion', 'Include automatic accounts and sign-up paths that open a website.', {
          yes: 'Yes, including automatic creation', no: 'No, existing accounts only'
        }, { when: hasAccount }),
        select('deletion', 'How does someone initiate account deletion?', 'deletion', 'Look for a discoverable path to delete the entire account.', {
          app: 'Inside the app', web: 'Direct link in the app to finish on the web',
          support: 'Only through customer support', disabled: 'Deactivate or sign out only', missing: 'No deletion option'
        }, { when: supportsSignup, test: v => {
          if (v === 'support') return verify('Support-only deletion is generally insufficient. Check whether a highly regulated exception applies. Otherwise provide in-app initiation.')
          if (v === 'disabled' || v === 'missing') return block('Let people start permanent account deletion in the app. Signing out or disabling an account leaves the record intact.')
        }}),
        question('deletePath', 'Where is permanent deletion?', 'deletion', 'Give the taps, confirmation steps and any processing delay.', {
          when: pathInApp, placeholder: 'Profile → Settings → Delete account → Confirm.'
        }),
      ]
    },
    {
      id: 'privacy', title: 'Privacy',
      description: 'Check the release build and the services it uses. Only you can verify the answers in App Store Connect.',
      fields: [
        question('privacyUrl', 'Privacy policy URL', 'data', 'Use the public policy URL entered in App Privacy. This check only looks at the address.', {
          placeholder: 'https://…', test: checkUrl
        }),
        confirm('policyVisible', 'Can people open the policy inside the app?', 'privacy', 'Make the privacy policy easy to find and open in the app.'),
        confirm('disclosures', 'Are the published privacy answers accurate?', 'data', 'Compare App Privacy to actual data collection, linking and tracking across your backend and third-party SDKs, including analytics and crash reports.'),
        confirm('permissions', 'Have you checked permissions and consent?', 'privacy', 'Review purpose strings, optional access and tracking consent where applicable. Choose Yes if you verified no such access is used.'),
      ]
    },
    {
      id: 'listing', title: 'Store listing',
      description: 'Check each localization and the contact details Apple needs.',
      fields: [
        question('supportUrl', 'Support URL', 'listing', 'Use the public support page with a way to contact you. This check only looks at the address.', {
          placeholder: 'https://…', test: checkUrl
        }),
        confirm('linksLive', 'Do the public links work signed out?', 'complete', 'Open the public privacy and support pages in a private window. Confirm they show real content and working contact information.'),
        question('keywords', 'Keywords for this localization', 'listing', 'Use comma-separated terms. Apple allows up to 100 bytes. Check each localization separately.', {
          placeholder: 'birds,nature,wildlife',
          test: v => {
            if (new TextEncoder().encode(v).length > 100) return block('Shorten the keywords to 100 UTF-8 bytes or fewer, including commas.')
            if (v.split(',').some(term => [...term.trim()].length < 3)) return verify('Check for empty or very short terms. Apple asks for keywords longer than two characters.')
          }
        }),
        confirm('description', 'Is the description complete and accurate?', 'listing', 'Check the description, supported features and any required update notes for each language.'),
        confirm('screenshots', 'Do screenshots show the current app in use?', 'metadata', 'Include real screens beyond login, check the required sizes and remove personal information.'),
        confirm('ageRating', 'Is the age rating questionnaire complete?', 'age', 'Answer the age rating questions in App Information based on the actual content and capabilities.'),
        confirm('contact', 'Can the review team reach you?', 'complete', 'Verify the App Review contact name, email and phone in App Store Connect. Keep personal details out of this file.'),
      ]
    },
    {
      id: 'testing', title: 'Device tests',
      description: 'Use the exact binary you intend to submit. Run through each path with test data.',
      fields: [
        question('testedBuild', 'Build number installed for testing', 'build', 'Check the installed build, not just the latest upload.', {
          test: (v, d) => !d.build ? verify('Enter a candidate build first.') : v !== d.build && block('You tested a different build. Install the candidate and repeat the applicable tests.')
        }),
        confirm('smoke', 'Did the main flow work on a physical device?', 'complete', 'Try a clean launch, the main task and a relaunch against release services. Include a compatible iPad when relevant.'),
        confirm('guestTest', 'Did public actions work while signed out?', 'access', 'Try the guest path on a fresh install. Check live data, details, and returning from a canceled sign-in prompt.', guest),
        confirm('demoTest', 'Did full reviewer access work?', 'complete', 'Test from a fresh session with populated demo data, no expired credentials and no inaccessible verification steps.', d => hasAccount(d) && realAttempt(d)),
        confirm('deleteTest', 'Did deletion work with a disposable account?', 'deletion', 'Use a separate test account. Verify the full deletion process, expected timing and loss of access after completion. Preserve the review login.', pathInApp),
        question('steps', 'Main task walkthrough', 'complete', 'Give reviewers the taps and expected result for a core feature. Leave out passwords and personal details.', {
          type: 'textarea', placeholder: 'Open a bird → Log sighting → Save. The sighting appears in Journal.'
        }),
      ]
    },
    {
      id: 'review', title: 'App Review',
      description: 'Compare the selected build with your test results. Read the drafts before sharing them.',
      fields: [
        select('reason', 'What did Apple flag?', 'reply', 'Choose the primary issue. Address every additional issue in the change summary.', {
          access: '5.1.1(v) · Sign-in barrier', deletion: '5.1.1(v) · Account deletion', demo: '2.1 · Access or app completeness',
          metadata: '2.3 · Inaccurate metadata', other: 'Another issue'
        }, { when: retry }),
        question('otherIssue', 'Guideline and issue', 'reply', 'Summarize the relevant issue in your own words without private details.', {
          when: d => retry(d) && d.reason === 'other'
        }),
        select('fix', 'Where did the fix happen?', 'reply', 'If any code in the shipped app changed, select the binary option.', {
          binary: 'App binary changed', metadata: 'Store metadata only', server: 'Server or reviewer access only', pending: 'Still investigating'
        }, { when: retry, test: v => v === 'pending' && block('Resolve the issue and reproduce the corrected behavior before resubmitting.') }),
        question('priorBuild', 'Previously reviewed build number', 'review', 'Look in Apple’s latest review message for the affected build.', {
          when: retry, test: (v, d) => {
            if (!d.build || !d.fix || d.fix === 'pending') return verify('Compare the reviewed build to the candidate after identifying the fix.')
            if (d.fix === 'binary' && v === d.build) return block('The rejected build is still the candidate. Upload, test and select the replacement for your binary change. If the version changed, verify the full version/build pair.')
            if (d.fix === 'metadata') return ['pass', 'Apple allows the same build for a metadata correction. Save changes and verify the intended build.']
            if (d.fix === 'server') return ['pass', 'Retest the selected build against the corrected live service. Confirm Apple has the access it needs.']
          }
        }),
        question('change', 'What changed?', 'reply', 'State the change you actually made. Omit private correspondence and login details.', { type: 'textarea', when: retry }),
        question('retest', 'How can Apple verify the change?', 'review', 'Start at launch, name controls, and give the expected result. Include any evidence Apple requested in App Store Connect.', { type: 'textarea', when: retry }),
        confirm('resolved', 'Have you verified every reported issue?', 'review', 'Repeat Apple’s steps on the relevant device and build. Check every reported issue and any requested attachments.', retry),
        question('selectedBuild', 'Build selected for App Review', 'build', 'Check the Build section on the App Store version page. Uploading to TestFlight alone does not select a build.', {
          test: (v, d) => !d.build ? verify('Enter the candidate build to compare.') : v !== d.build && block('Select the tested candidate on the app version page. Check its version and build before saving.')
        }),
        confirm('release', 'Have you checked the release setting?', 'submit', 'Decide whether you want a manual, automatic or scheduled release after approval.'),
      ]
    }
  ]

  // Optional working material belongs to a profile but is never counted as
  // evidence for the checklist. Keep the original flat JSON format.
  const states = {
    PREPARE_FOR_SUBMISSION: 'Prepare for Submission',
    READY_FOR_REVIEW: 'Ready for Review',
    WAITING_FOR_REVIEW: 'Waiting for Review',
    IN_REVIEW: 'In Review',
    ACCEPTED: 'Accepted',
    INVALID_BINARY: 'Invalid Binary',
    WAITING_FOR_EXPORT_COMPLIANCE: 'Waiting for Export Compliance',
    DEVELOPER_REJECTED: 'Developer Rejected',
    REPLACED_WITH_NEW_VERSION: 'Replaced with New Version',
    REJECTED: 'Rejected',
    METADATA_REJECTED: 'Metadata Rejected',
    UNRESOLVED_ISSUES: 'Unresolved Issues',
    PENDING_DEVELOPER_RELEASE: 'Pending Developer Release',
    PENDING_APPLE_RELEASE: 'Pending Apple Release',
    PROCESSING_FOR_DISTRIBUTION: 'Processing for Distribution',
    READY_FOR_DISTRIBUTION: 'Ready for Distribution'
  }
  const extras = [
    question('features', 'What can people do?', 'listing', 'One real feature per line. Start with an action, such as “Log a sighting”.', {
      type: 'textarea', placeholder: 'Find birds by name\nListen to their calls\nSave sightings to a private journal'
    }),
    question('searchTerms', 'Extra search terms', 'listing', 'Optional. Separate phrases with commas and leave out other brands.', { placeholder: 'wildlife,birding,nature' }),
    question('whatsNew', 'What changed for customers?', 'listing', 'For updates only. Describe changes people can use in this version.', { type: 'textarea' }),
    select('reviewState', 'Last status you confirmed', 'submit', 'Use the status of this version in App Store Connect.', states)
  ]
  const fields = new Map([...groups.flatMap(group => group.fields), ...extras].map(item => [item.id, item]))
  const sections = (d = {}, all = false) => groups.map(group => ({
    ...group, fields: group.fields.filter(f => all || !f.when || f.when(d))
  }))

  // Defense in depth. No pattern can detect every secret. Never request them.
  const looksPrivate = value =>
    /(?:password|passcode|token|api[_ -]?key|secret)\s*[:=]\s*\S|-----BEGIN [\w ]*PRIVATE KEY-----|(?:^|\s)Bearer\s+\S+|(?:https?:\/\/)[^/\s]+@|(?:^|\s)sk-[A-Za-z0-9_-]{16,}|eyJ[\w-]{8,}\.[\w-]+\.[\w-]+/i.test(value)
  const invalidChars = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/
  function problem(f, v) {
    if (!f || typeof v !== 'string') return 'Use a flat App Review Kit profile with known fields and string values.'
    if (v.length > (f.type === 'textarea' ? 1500 : 500)) return 'Shorten the answer for “' + f.label + '”.'
    if (invalidChars.test(v) || (f.type !== 'textarea' && /[\r\n\t]/.test(v))) return 'Remove control characters or extra lines from “' + f.label + '”.'
    if (looksPrivate(v)) return 'Remove possible credentials from “' + f.label + '”. Use the dedicated fields in App Store Connect.'
    if (f.options && v && !f.options.some(([key]) => key === v)) return 'Choose a supported option for “' + f.label + '”.'
  }

  function parse(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected a JSON object.')
    const data = {}
    for (const [key, value] of Object.entries(input)) {
      const issue = problem(fields.get(key), value)
      if (issue) throw new Error(issue)
      if (value.trim()) data[key] = value.trim()
    }
    return data
  }

  function audit(raw = {}) {
    const data = {}
    const invalid = new Map()
    for (const [key, f] of fields) {
      if (!Object.hasOwn(raw, key)) continue
      const issue = problem(f, raw[key])
      if (issue) invalid.set(key, issue)
      else if (raw[key].trim()) data[key] = raw[key].trim()
    }

    const checks = []
    for (const group of sections(data)) {
      for (const f of group.fields) {
        const value = data[f.id]
        const [reference, source] = sources[f.ref]
        let outcome
        if (invalid.has(f.id)) outcome = block(invalid.get(f.id))
        else if (!value) outcome = verify(f.help)
        else outcome = f.test?.(value, data)
        const [status, detail] = outcome || ['pass', f.test === checkUrl
          ? 'Address format checked locally. Confirm the page works on a device.'
          : 'Recorded from your answers.']
        checks.push({ id: f.id, field: f.id, section: group.id, title: f.label, status, detail, reference, source })
      }
    }

    return { checks, ...drafts(data, checks) }
  }

  function drafts(d, checks) {
    const id = [d.name || '[App name]', 'version ' + (d.version || '[version]'), 'build ' + (d.build || '[build]')].join(' · ')
    const notes = [id, d.purpose || '[Describe the audience and purpose.]']
    const tests = [
      'Confirm the installed version and build match the intended upload. Use test data and live release services.',
      'Launch after a fresh install. Check small screens, permission prompts and relaunch. Include the review device if available.'
    ]

    if (guest(d)) {
      notes.push('Without signing in\n' + (d.guestPath || '[Describe the guest path.]'))
      tests.push('Signed out — ' + (d.guestPath || 'Try a useful public action.') + ' Check live content. Cancel a gated action and resume browsing.')
    } else if (d.access === 'none') {
      notes.push('No account is required.')
    } else if (d.access === 'automatic') {
      notes.push('A guest account is created automatically. No manual sign-in is required.')
    } else if (d.access === 'gated') {
      notes.push('[Check the sign-in requirement before submission.]')
      tests.push('Find which actions really require identity. Recheck the signed-out launch and public data requests after any fix.')
    } else if (!d.access) {
      notes.push('[Describe how to start and when sign-in is needed.]')
    }

    if (hasAccount(d)) {
      notes.push('Account features\n' + (d.accountReason || '[Explain why an account is needed.]'))
      if (d.reviewer === 'credentials') notes.push('Use the demo account in App Review Information under Sign-In Information.')
      else if (d.reviewer === 'demo') notes.push('Demo mode\n' + (d.demoPath || '[Explain how to activate the demo.]'))
      else notes.push('[Provide reviewer access to all account features.]')
      tests.push('Try the full reviewer flow from a signed-out device, including any second factor and dependencies. Check that sample data and services are available.')
    }

    notes.push('Main walkthrough\n' + (d.steps || '[List steps and the expected result.]'))
    tests.push(d.steps || 'Complete the main task and check the result after relaunch.')
    if (supportsSignup(d)) {
      notes.push('Account deletion\n' + (pathInApp(d) && d.deletePath || '[Verify the path to initiate permanent deletion.]'))
      tests.push('With a disposable account only, initiate permanent deletion. ' +
        (pathInApp(d) && d.deletePath ? d.deletePath + ' ' : '') +
        'Check cancellation, confirmation, timing, data handling and loss of access after completion. Preserve the reviewer account.')
    }
    tests.push('Open support and privacy pages without a session. Check disclosure accuracy and contact options.')

    let reply = ''
    if (retry(d)) {
      const issue = fields.get('reason').options.find(([v]) => v === d.reason)?.[1]
      const subject = (d.reason === 'other' ? d.otherIssue : issue) || '[Guideline and issue]'
      const change = d.fix && d.fix !== 'pending' && d.change ? d.change : '[Describe the completed correction.]'
      const retest = d.retest || '[Add exact steps and expected behavior.]'
      const response = [subject, change, 'How to verify\n' + retest]
      notes.splice(1, 0, ...response)
      reply = ['Hello App Review,', 'Thank you for reviewing ' + id + '.', ...response, 'Thank you.'].join('\n\n')
      tests.push('Repeat each issue from the review message. ' + retest + ' Prepare redacted evidence if Apple requested it.')
    }
    tests.push('Compare the processed build with the selected version and build. Check the release choice. After submission, confirm the new review status in App Store Connect.')
    function draft(parts) {
      const text = parts.join('\n\n')
      const warnings = []
      if (checks.some(c => c.status !== 'pass')) warnings.push('Open checks remain. Verify all claims before sending.')
      if (text.length > 3900) warnings.push('Long draft. Shorten it and check the live field limit.')
      return warnings.length ? '[Draft] ' + warnings.join(' ') + '\n\n' + text : text
    }
    return {
      notes: draft(notes), reply: reply ? draft([reply]) : '',
      testPlan: [id, ...tests.map((step, i) => (i + 1) + '. ' + step)].join('\n\n')
    }
  }

  return { sections, parse, audit, states, extras }
})()

if (typeof module !== 'undefined' && module.exports) module.exports = ReviewKit
