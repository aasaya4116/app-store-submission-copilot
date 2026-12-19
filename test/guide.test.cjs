'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { parse, audit } = require('../src/review.js')
const { plan, parseSnapshot, statusKey } = require('../src/guide.js')
const example = require('../examples/fieldnote.json')
const ready = {
  ...example, release: 'yes', selectedBuild: '12', linksLive: 'yes',
  supportUrl: 'https://fieldnote-fixture.org/help', privacyUrl: 'https://fieldnote-fixture.org/privacy'
}
const snapshot = {
  kind: 'app-review-kit/connect-v1', locale: 'en-US', version: '1.2.0', build: '12',
  state: 'PREPARE_FOR_SUBMISSION',
  checks: [{ status: 'pass', title: 'Description', detail: 'Present', field: 'description' }]
}

test('guide prioritizes known problems, then an applicable open question', () => {
  assert.equal(plan({}).field, 'name')
  assert.match(plan({}).location, /App Information/)
  assert.equal(plan(example).field, 'privacyUrl')
  assert.equal(plan({ ...example, ...ready, selectedBuild: '11' }).field, 'selectedBuild')
  assert.equal(plan({ ...ready, reason: '' }).field, 'reason')
  assert.equal(plan({ ...ready, access: 'none', deleteTest: 'no' }).open, 0)
  assert.match(plan(ready).detail, /resubmit/)
  assert.match(plan({ ...ready, stage: 'first' }).detail, /Add for Review/)
  assert.equal(plan(ready, { batch: { status: 'block', detail: 'Too small' } }).action, 'screenshots')
  assert.equal(plan(ready, { batch: { status: 'pass' } }).action, 'drafts')
})

test('guide distinguishes draft, receipt, rejection, partial acceptance and release', () => {
  const status = reviewState => plan(parse({ reviewState }))
  assert.match(status('READY_FOR_REVIEW').title, /still a draft/)
  assert.match(plan({ ...ready, reviewState: 'READY_FOR_REVIEW' }).detail, /Submit for Review/)
  for (const key of ['WAITING_FOR_REVIEW', 'IN_REVIEW', 'PENDING_APPLE_RELEASE', 'WAITING_FOR_EXPORT_COMPLIANCE',
    'DEVELOPER_REJECTED', 'INVALID_BINARY', 'REPLACED_WITH_NEW_VERSION', 'PROCESSING_FOR_DISTRIBUTION']) {
    assert.equal(status(key).action, 'status')
  }
  assert.match(status('ACCEPTED').title, /other submission items/)
  assert.match(status('PENDING_DEVELOPER_RELEASE').detail, /Release This Version/)
  assert.match(status('READY_FOR_DISTRIBUTION').title, /storefront/)
  for (const key of ['REJECTED', 'METADATA_REJECTED', 'UNRESOLVED_ISSUES']) {
    assert.equal(status(key).action, 'decoder')
    assert.equal(plan({ stage: 'retry', reviewState: key }).field, 'reason')
  }
  assert.equal(statusKey('READY_FOR_SALE'), 'READY_FOR_DISTRIBUTION')
  assert.equal(statusKey('constructor'), '')
  assert.throws(() => parse({ reviewState: 'APPROVED' }))
})

test('reports can surface conflicts but never silently attest answers or Apple status', () => {
  const next = (changes, data = ready) => plan(data, { snapshot: parseSnapshot({ ...snapshot, ...changes }) })
  assert.equal(next({}, { ...ready, description: '' }).field, 'description')
  assert.match(next({ build: '10' }).detail, /differs/)
  assert.match(next({ version: '1.1' }).detail, /another version/)
  assert.match(next({ state: 'IN_REVIEW' }).title, /Confirm/)
  assert.match(next({ state: 'FUTURE_STATE' }).detail, /unfamiliar/)
  assert.equal(next({ state: 'IN_REVIEW' }, { ...ready, reviewState: 'IN_REVIEW' }).action, 'status')
  for (const status of ['block', 'verify']) {
    assert.equal(next({ checks: [{ ...snapshot.checks[0], status }] }).action, 'connect')
  }
  assert.equal(audit(ready).checks.every(c => c.status === 'pass'), true)
})

test('snapshot parser rejects invalid input and drops unrelated fields', () => {
  const check = snapshot.checks[0]
  assert.deepEqual(parseSnapshot({ ...snapshot, privateText: 'omit', checks: [{ ...check, url: 'omit' }] }), snapshot)
  for (const input of [null, ready, { ...snapshot, kind: 'other' }, { ...snapshot, checks: [] },
    { ...snapshot, checks: [{ ...check, detail: 'bad\nvalue' }] }, { ...snapshot, locale: 'en-GB/other' },
    { ...snapshot, checks: [{ ...check, status: 'bad' }] }]) assert.throws(() => parseSnapshot(input))
})
