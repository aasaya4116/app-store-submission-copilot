'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { parse, sections, audit } = require('../src/review.js')
const fieldnote = require('../examples/fieldnote.json')

// Address checks are local. No requests are made to the fictional app's URLs.
const complete = {
  ...fieldnote,
  supportUrl: 'https://fieldnote-fixture.org/help',
  privacyUrl: 'https://fieldnote-fixture.org/privacy',
  linksLive: 'yes',
  selectedBuild: fieldnote.build,
  release: 'yes',
}
const report = changes => audit({ ...complete, ...changes })
const statuses = result => Object.fromEntries(result.checks.map(c => [c.id, c.status]))

test('automatically created accounts still need deletion without a separate login', () => {
  const result = report({ access: 'automatic', signup: 'no', deletion: 'missing' })
  assert.equal(statuses(result).deletion, 'block')
  assert.equal(statuses(result).reviewer, undefined)
  assert.match(result.notes, /created automatically/)
})

test('custom review issues require a summary and never leak into a first submission', () => {
  const issue = { reason: 'other', otherIssue: 'Custom issue from reviewer' }
  assert.equal(statuses(report({ reason: 'other' })).otherIssue, 'verify')
  assert.ok(report(issue).reply.includes(issue.otherIssue))
  assert.ok(!report({ ...issue, stage: 'first' }).notes.includes(issue.otherIssue))
})

test('the sample shows a rejected build still selected and unconfirmed release settings', () => {
  const result = audit(parse(fieldnote))
  const status = statuses(result)
  assert.equal(status.testedBuild, 'pass')
  assert.equal(status.selectedBuild, 'block')
  assert.equal(status.privacyUrl, 'block')
  assert.equal(status.supportUrl, 'block')
  assert.equal(status.linksLive, 'verify')
  assert.equal(status.release, 'verify')
  for (const draft of [result.notes, result.reply]) {
    assert.match(draft, /\[Draft\]/)
    assert.ok(draft.includes(fieldnote.change))
    assert.ok(draft.includes(fieldnote.retest))
  }
  const fixed = report()
  assert.deepEqual(fixed.checks.filter(c => c.status !== 'pass'), [])
  assert.doesNotMatch(fixed.reply, /\[Draft\]/)
  assert.ok(fixed.notes.includes(fieldnote.guestPath))
  assert.ok(fixed.testPlan.includes(fieldnote.deletePath))
})

test('every visible question maps to one sourced check and blank answers stay unverified', () => {
  assert.ok(audit().checks.every(c => c.status === 'verify'))
  for (const data of [{}, complete, { access: 'none' }, { access: 'private', reviewer: 'demo' }]) {
    const visible = sections(data).flatMap(s => s.fields.map(f => [s.id, f.id]))
    const { checks } = audit(data)
    assert.deepEqual(checks.map(c => [c.section, c.field]), visible)
    assert.equal(new Set(checks.map(c => c.id)).size, visible.length)
    for (const check of checks) {
      assert.equal(new URL(check.source).origin, 'https://developer.apple.com')
      assert.ok(check.detail && check.reference && check.title)
    }
  }
})

test('an app without accounts ignores stale login, demo and deletion answers', () => {
  const result = report({
    access: 'none', stage: 'first', reviewer: 'missing', deletion: 'disabled',
    steps: 'Open the field guide.', guestTest: 'no', demoTest: 'no', deleteTest: 'no',
  })
  const status = statuses(result)
  for (const id of ['guestPath', 'accountReason', 'reviewer', 'signup', 'deletion', 'deletePath',
    'guestTest', 'demoTest', 'deleteTest', 'priorBuild', 'resolved']) {
    assert.equal(status[id], undefined, id)
  }
  assert.equal(result.reply, '')
  assert.match(result.notes, /No account is required/)
  for (const previous of [fieldnote.guestPath, fieldnote.accountReason, fieldnote.deletePath, fieldnote.retest]) {
    assert.ok(!result.notes.includes(previous))
    assert.ok(!result.testPlan.includes(previous))
  }
})

test('identity-dependent apps and unnecessary login walls get different outcomes', () => {
  const gated = report({ access: 'gated' })
  assert.equal(statuses(gated).access, 'block')
  assert.ok(!gated.notes.includes(fieldnote.guestPath))
  const privateApp = report({ stage: 'update', access: 'private', signup: 'no', accountReason: '' })
  const status = statuses(privateApp)
  assert.equal(status.access, 'pass')
  assert.equal(status.accountReason, 'verify')
  assert.equal(status.guestTest, undefined)
  assert.equal(status.deletion, undefined)
  assert.equal(status.demoTest, 'pass')
  assert.equal(privateApp.reply, '')
  assert.equal(statuses(report({ reviewer: 'missing' })).reviewer, 'block')
  assert.equal(statuses(report({ reviewer: 'demo' })).demoPath, 'verify')
  const demo = report({ reviewer: 'demo', demoPath: 'Tap Try the demo.', demoTest: 'no' })
  assert.equal(statuses(demo).demoTest, 'block')
  assert.match(demo.notes, /Tap Try the demo/)
})

test('a guest path does not exempt an app that also creates accounts from deletion checks', () => {
  assert.equal(statuses(report({ guestTest: 'no' })).guestTest, 'block')
  assert.equal(statuses(report({ guestPath: '' })).guestPath, 'verify')
  for (const deletion of ['disabled', 'missing']) {
    const result = report({ deletion })
    assert.equal(statuses(result).deletion, 'block')
    assert.equal(statuses(result).deleteTest, undefined)
    assert.ok(!result.notes.includes(fieldnote.deletePath))
  }
  assert.equal(statuses(report({ deletion: 'support' })).deletion, 'verify')
  for (const deletion of ['web', 'app']) {
    const result = report({ deletion, deleteTest: 'no', deletePath: '' })
    assert.equal(statuses(result).deletePath, 'verify')
    assert.equal(statuses(result).deleteTest, 'block')
    assert.match(result.testPlan, /disposable account/i)
  }
})

test('only a binary correction requires a replacement build, pending fixes never claim completion', () => {
  const same = { priorBuild: complete.build }
  assert.equal(statuses(report({ ...same, fix: 'binary' })).priorBuild, 'block')
  for (const fix of ['metadata', 'server']) {
    assert.equal(statuses(report({ ...same, fix })).priorBuild, 'pass')
  }
  const pending = report({ fix: 'pending' })
  assert.equal(statuses(pending).fix, 'block')
  assert.ok(!pending.notes.includes(fieldnote.change))
  assert.ok(!pending.reply.includes(fieldnote.change))
  assert.equal(statuses(report({ resolved: 'no' })).resolved, 'block')
})

test('tested and selected builds must independently match the candidate', () => {
  for (const field of ['selectedBuild', 'testedBuild']) {
    assert.equal(statuses(report({ [field]: '13' }))[field], 'block')
    assert.equal(statuses(report({ [field]: '' }))[field], 'verify')
    assert.equal(statuses(report({ build: '' }))[field], 'verify')
  }
  assert.equal(statuses(report({ build: 'latest' })).build, 'verify')
})

test('URL shape, live reachability and UTF-8 keyword length are separate checks', () => {
  for (const address of ['http://127.0.0.1', 'https://10.0.0.1', 'https://app.local', 'file:///help', 'bad url']) {
    assert.equal(statuses(report({ supportUrl: address })).supportUrl, 'block')
  }
  assert.equal(statuses(report({ privacyUrl: 'http://fieldnote-fixture.org/privacy' })).privacyUrl, 'verify')
  assert.equal(statuses(report({ linksLive: 'no' })).linksLive, 'block')
  assert.equal(statuses(report({ keywords: 'é'.repeat(50) })).keywords, 'pass')
  assert.equal(statuses(report({ keywords: 'é'.repeat(51) })).keywords, 'block')
})

test('parse trims strings and rejects unrecognized, nested, malformed and oversized input', () => {
  assert.deepEqual(parse({ name: '  Fieldnote  ', steps: '  ', stage: '' }), { name: 'Fieldnote' })
  for (const input of [null, [], 'json', { test: 'unknown' }, { name: {} }, { build: 12 },
    { access: 'unsupported' }, { name: 'abc\nxyz' }, { steps: 'a\u202eb' },
    { name: 'n'.repeat(501) }, { steps: 'n'.repeat(1501) }, JSON.parse('{"__proto__":"bad"}')]) {
    assert.throws(() => parse(input))
  }
  assert.equal(parse({ steps: 'First\nSecond' }).steps, 'First\nSecond')
})

test('suspicious input is rejected on import and withheld from all drafts, errors and findings', () => {
  for (const value of ['password: private-canary', 'Bearer private-canary', 'api_key=private-canary',
    'https://demo:private-canary@fieldnote-fixture.org', '-----BEGIN PRIVATE KEY----- private-canary']) {
    const input = { ...complete, change: value, steps: value, deletePath: value }
    assert.throws(() => parse(input), error => {
      assert.doesNotMatch(error.message, /private-canary/)
      return true
    })
    const result = audit(input)
    for (const id of ['change', 'steps', 'deletePath']) assert.equal(statuses(result)[id], 'block')
    assert.doesNotMatch(JSON.stringify(result), /private-canary/)
  }
})
