'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { decode } = require('../src/decoder.js')
const { parse } = require('../src/review.js')

const reasons = message => decode(message).map(result => result.reason)

test('5.1.1(v) alone is ambiguous but distinct complaints have different remedies', () => {
  const heading = 'Guideline 5.1.1 (v) – Legal – Privacy – Data Collection and Storage\n'
  assert.deepEqual(reasons(heading), ['other'])
  const gate = 'The app requires users to register before they can view public content.'
  const deletion = 'We could not locate an option to delete the account.'
  assert.deepEqual(reasons(heading + gate), ['access'])
  for (const phrase of ['mandatory registration', 'mandatory sign-in', 'registration is required']) {
    assert.deepEqual(reasons(heading + phrase + ' before seeing public content.'), ['access'])
  }
  assert.deepEqual(reasons(heading + 'Registration is optional.'), ['other'])
  assert.deepEqual(reasons(heading + deletion), ['deletion'])
  assert.deepEqual(reasons(heading + gate + '\n' + heading + deletion), ['access', 'deletion'])
  const [plan] = decode(deletion)
  assert.match(plan.retest, /disposable account/)
  assert.match(plan.steps.join(' '), /deletion page/)
})

test('a demo login failure, crash and evidence request stay actionable and distinct', () => {
  const message = [
    'Review environment: iPadOS 18.4. Version reviewed: 4.8',
    'Guideline 2.1(a) - Performance - App Completeness',
    'We were unable to sign in to the demo account.',
    'The app crashed on launch. Please provide a screen recording.',
    'Guideline 2.1 - App Completeness\nThe demo credentials were incorrect.'
  ].join('\n')
  const result = decode(message)
  assert.deepEqual(result.map(card => card.reason), ['demo', 'demo', 'other'])
  assert.match(result[0].steps.join(' '), /dedicated App Review sign-in fields/)
  assert.match(result[1].steps.join(' '), /iPad/)
  assert.match(result[2].retest, /recording/)
  assert.doesNotMatch(JSON.stringify(decode('The app crashed.')), /iPad/)
})

test('reviewer details change the suggested checks without changing unrelated plans', () => {
  const [demo, deletion] = decode([
    'Guideline 2.1 - The demo account sent a verification code to a phone.',
    'Guideline 5.1.1(v) - Account Sign-In. Deleting the account requires users to contact support.'
  ].join('\n'))
  assert.match(demo.steps.join(' '), /independent way/)
  assert.match(deletion.steps.join(' '), /support conversation/)
  assert.doesNotMatch(JSON.stringify(decode('Demo account and account deletion')), /support conversation|independent way/)
})

test('screenshot complaints keep independent listing issues and support same-build corrections', () => {
  const [listing, shots, rating] = decode([
    '2.3.7 - Accurate Metadata',
    'Guideline 2.3.3 - Accurate Metadata\nThe screenshots do not show the app in use.',
    'Guideline 2.3.6 - Accurate Metadata\nCheck the age rating.'
  ].join('\n'))
  assert.equal(listing.reference, '2.3')
  assert.equal(shots.reference, '2.3.3')
  assert.match(shots.steps.join(' '), /only change is metadata.*same build/)
  assert.equal(rating.reference, '2.3.6')
  assert.deepEqual(reasons('The app froze. See attached screenshot.'), ['demo'])
})

test('major topics include an official source, a valid reason, steps and a retest', () => {
  for (const [message, title] of [
    ['1.2', /moderation/], ['1.5', /support/],
    ['Guideline 2.1', /blocked review/], ['2.1(b)', /purchases/],
    ['3.1.1(a)', /paid features/], ['3.1.2(c)', /subscription/],
    ['4.2', /utility/], ['4.3(b)', /similarity/], ['4.8', /sign-in options/],
    ['5.1.1(i)', /privacy policy/], ['5.1.1(ii)', /permission/],
    ['5.1.1 - Data Collection and Storage', /data Apple/],
    ['5.1.1\nThe NSCameraUsageDescription purpose string is unclear.', /permission/],
    ['5.1.2(i) - Data Use and Sharing\nMissing AppTrackingTransparency prompt', /tracking/],
    ['5.1.2(i) - Data Use and Sharing\nPlease explain the transfer to third-party AI.', /consent/],
    ['Please send a demo video.', /demonstration/]
  ]) {
    const cards = decode(message)
    assert.equal(cards.length, 1, message)
    const card = cards[0]
    assert.match(card.title, title, message)
    assert.equal(new URL(card.source).origin, 'https://developer.apple.com')
    assert.ok(card.reference && card.retest && card.path && card.steps.length >= 2)
    assert.equal(parse({ reason: card.reason }).reason, card.reason)
  }
})

test('unrecognized text and mixed unknown guidelines require manual review', () => {
  for (const message of ['Build: 4.8, version: 2.3.3', 'Guideline 4.20', 'Please clarify.']) {
    assert.equal(decode(message)[0].path, 'Manual review')
  }
  assert.deepEqual(reasons('Guideline 2.3.3\nGuideline 5.1.1(ix)'), ['metadata', 'other'])
  assert.deepEqual(decode('  \n'), [])
  assert.throws(() => decode('a'.repeat(50001)), /50,000/)
  assert.throws(() => decode(null), /review message/)
})

test('never copies untrusted message content into reports or carries it between decodes', () => {
  const input = 'Guideline 2.1 - Demo credentials\nLogin: user@example.test\nPassword: test-only\n<script>bad()</script>'
  const result = decode(input)
  assert.doesNotMatch(JSON.stringify(result), /user@example|test-only|<script>|bad\(\)/)
  result[0].steps.push('changed')
  result[0].title = 'changed'
  assert.doesNotMatch(JSON.stringify(decode(input)), /changed/)
})
