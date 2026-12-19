'use strict'

const Guide = (() => {
  const kit = typeof module !== 'undefined' && module.exports ? require('./review.js') : ReviewKit
  const help = 'https://developer.apple.com/help/app-store-connect/'
  const statusPage = help + 'reference/app-information/app-and-submission-statuses/'
  const submitPage = help + 'manage-submissions-to-app-review/submit-an-app/'
  const retryPage = help + 'manage-submissions-to-app-review/manage-a-submission-with-unresolved-issues/'
  const rejectStates = ['REJECTED', 'METADATA_REJECTED', 'UNRESOLVED_ISSUES']
  const versionPage = 'App Store Connect → Apps → Your app → iOS version'
  const info = 'App Store Connect → Apps → Your app → App Information'
  const locations = {
    name: info, version: versionPage, build: 'App Store Connect → Your app → TestFlight → iOS Builds',
    reviewer: versionPage + ' → App Review Information',
    privacyUrl: 'App Store Connect → Your app → App Privacy',
    disclosures: 'App Store Connect → Your app → App Privacy',
    keywords: versionPage, description: versionPage, supportUrl: versionPage,
    ageRating: info + ' → Age Ratings', screenshots: versionPage + ' → App Previews and Screenshots',
    contact: versionPage + ' → App Review Information',
    reason: 'App Store Connect → Your app → App Review → Latest message',
    priorBuild: 'App Store Connect → Your app → App Review → Review Environment',
    selectedBuild: versionPage + ' → Build', release: versionPage + ' → App Store Version Release'
  }
  const followUp = {
    ACCEPTED: ['Check the other submission items', 'This item passed. Open App Review and resolve or remove the rejected items in the same submission before expecting a release.'],
    INVALID_BINARY: ['Select a compliant build', 'Review Apple’s binary requirements. Select or upload a compliant build, repeat device tests, then confirm the new status.'],
    WAITING_FOR_EXPORT_COMPLIANCE: ['Wait for export review', 'Check whether Apple requested more information about the submitted export documentation.'],
    DEVELOPER_REJECTED: ['Review the withdrawal', 'This version was removed from review. Confirm which build to use, then return to preparation when ready.'],
    REPLACED_WITH_NEW_VERSION: ['Find the current version', 'This version was replaced. Start a new profile or import the answers for the active version.'],
    WAITING_FOR_REVIEW: ['Apple received the submission', 'Keep live services and reviewer access available. Check App Review for messages and record the next status here.'],
    IN_REVIEW: ['Review is underway', 'Check for questions in App Review. Respond with the requested evidence and keep the selected build accessible.'],
    PENDING_DEVELOPER_RELEASE: ['Choose when to release', 'Apple accepted this version. Confirm the release plan, agreements and availability before using Release This Version in App Store Connect.'],
    PENDING_APPLE_RELEASE: ['Waiting for Apple to release', 'Check the target operating system and planned availability. Apple is holding this version for the OS release.'],
    PROCESSING_FOR_DISTRIBUTION: ['Distribution is processing', 'Wait for processing to finish, then check availability in each intended storefront.'],
    READY_FOR_DISTRIBUTION: ['Verify storefront availability', 'Apple accepted this version. Confirm agreements, regions and release timing, then check the public listing and install the released version.']
  }
  const aliases = new Map([
    ['READY_FOR_SALE', 'READY_FOR_DISTRIBUTION'],
    ['PROCESSING_FOR_APP_STORE', 'PROCESSING_FOR_DISTRIBUTION']
  ])
  const statusKey = state => aliases.get(state) || (Object.hasOwn(kit.states, state) ? state : '')

  // A snapshot supplies evidence only. Never import it as user answers or
  // follow URLs, commands or HTML from the report.
  function parseSnapshot(input) {
    const invalid = () => { throw new Error('Use a JSON report from the connect command. Do not select an API key or an answers file.') }
    const clean = (s, max) => typeof s === 'string' && s.length <= max &&
      !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(s)
    if (input?.kind !== 'app-review-kit/connect-v1' || !Array.isArray(input.checks) ||
        !input.checks.length || input.checks.length > 100) invalid()
    const { kind, version, build, locale, state } = input
    if (![version, build, locale, state].every(s => clean(s, 100)) ||
        !version || !/^[A-Za-z0-9-]+$/.test(locale) || !/^[A-Z_0-9]*$/.test(state)) invalid()
    const checks = input.checks.map(c => {
      if (!c || !['pass', 'verify', 'block'].includes(c.status) ||
          !clean(c.field, 60) || !clean(c.title, 250) || !clean(c.detail, 1500)) invalid()
      return { field: c.field, title: c.title, detail: c.detail, status: c.status }
    })
    return { kind, version, build, locale, state, checks }
  }

  function mismatch(d, snapshot) {
    if (d.version && d.version.trim() !== snapshot.version) return 'The report is for another version. Check the candidate and import the correct version.'
    if (d.build && snapshot.build && d.build.trim() !== snapshot.build) return 'The selected build in the report differs from your candidate. Confirm the version and build on Apple’s version page.'
    return ''
  }

  function plan(data, { report = kit.audit(data), snapshot, batch } = {}) {
    const { checks } = report
    const pending = checks.filter(c => c.status !== 'pass')
    const state = statusKey(data.reviewState)
    const next = (action, title, detail, source = statusPage, field = '') =>
      ({ action, title, detail, field, source, state, location: locations[field] || '', open: pending.length, total: checks.length })
    if (snapshot) {
      const conflict = mismatch(data, snapshot)
      if (conflict) return next('connect', 'Check the imported report', conflict)
      const suggested = statusKey(snapshot.state)
      if (!suggested || (suggested !== state && (state || suggested !== 'PREPARE_FOR_SUBMISSION'))) {
        return next('connect', 'Confirm the review status', 'The report shows ' +
          (kit.states[suggested] || 'an unfamiliar status') +
          '. Confirm this app and version before recording the status, or remove an outdated report.')
      }
    }
    if (Object.hasOwn(followUp, state)) return next('status', ...followUp[state])
    if (rejectStates.includes(state) && data.stage !== 'retry') {
      return next('decoder', 'Work through Apple’s feedback', 'Read the latest message for this version. Decode each issue, then start a resubmission to prepare a reply.', retryPage)
    }
    if (snapshot) {
      const blocker = snapshot.checks.find(c => c.status === 'block')
      if (blocker) return next('connect', blocker.title, blocker.detail)
    }
    if (batch && batch.status !== 'pass') return next('screenshots', 'Finish checking your screenshots', batch.detail, help + 'reference/app-information/screenshot-specifications/')
    if (state === 'READY_FOR_REVIEW' && pending.length && !pending.some(c => c.status === 'block')) {
      return next('checklist', 'Your submission is still a draft', 'Open App Review in App Store Connect and confirm the items and build. Review the remaining checks here before choosing Submit for Review. Waiting for Review or In Review confirms receipt.', submitPage)
    }
    // Resolve known problems before missing answers. After a rejection, anchor
    // the correction to the affected guideline before the general checklist.
    const issue = pending.find(c => c.status === 'block') ||
      (data.stage === 'retry' && pending.find(c => ['reason', 'otherIssue', 'fix'].includes(c.field))) || pending[0]
    if (issue) return next('question', issue.title, issue.detail, issue.source, issue.field)
    const unknown = snapshot?.checks.find(c => c.status === 'verify')
    if (unknown) return next('connect', 'Verify ' + unknown.title, unknown.detail + ' Confirm it in App Store Connect, then refresh or remove this report.')
    if (state === 'READY_FOR_REVIEW') {
      return next('drafts', 'Finish the draft submission', 'Ready for Review means the draft still needs to be sent. Review the items, choose Submit for Review in App Store Connect and verify the status changes to Waiting for Review or In Review.', submitPage)
    }
    if (data.stage === 'retry') {
      return next('drafts', 'Review the correction and reply', 'Check every reported issue, evidence and build selection. In App Review, address the affected items and resubmit the corrected submission. Confirm its status afterward.', retryPage)
    }
    return next('drafts', 'Check your draft in App Store Connect', 'Read your notes and verify every required field and release choice. Choose Add for Review to create or join a draft. Confirm Ready for Review here for the next step.', submitPage)
  }

  return { plan, parseSnapshot, mismatch, statusKey, locations }
})()

if (typeof module !== 'undefined' && module.exports) module.exports = Guide
