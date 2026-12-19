'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { parse, audit } = require('../src/review.js')
const fixture = require('../examples/fieldnote.json')
const run = (...args) => spawnSync(process.execPath, ['bin/review.cjs', ...args], {
  cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 10000
})

test('CLI identifies the copilot and preserves the original command', () => {
  const pkg = require('../package.json')
  assert.equal(pkg.name, 'app-store-submission-copilot')
  assert.equal(pkg.bin[pkg.name], 'bin/review.cjs')
  assert.equal(pkg.bin['app-review-kit'], pkg.bin[pkg.name])
  assert.match(run('--help').stdout, /^App Store Submission Copilot/)
})

test('the CLI and browser rules produce identical findings and drafts', () => {
  const result = run('check', 'examples/fieldnote.json', '--json')
  assert.equal(result.status, 0)
  assert.deepEqual(JSON.parse(result.stdout), audit(fixture))
  const strict = run('check', 'examples/fieldnote.json', '--strict')
  assert.equal(strict.status, 1)
  assert.match(strict.stdout, /Blockers \(3\)/)
})

test('CLI invalid input is distinct from an unfinished checklist', () => {
  const result = run('check', 'examples/no-private-filename.json')
  assert.equal(result.status, 2)
  assert.equal(result.stdout, '')
  assert.doesNotMatch(result.stderr, /private-filename/)
  assert.equal(run('check', 'examples/fieldnote.json', '--unknown').status, 2)
})

test('CLI templates and static inspector hints can be imported', () => {
  const template = JSON.parse(run('template').stdout)
  assert.deepEqual(parse(template), {})
  assert.equal(template.priorBuild, '')
  assert.deepEqual(parse(JSON.parse(run('inspect', 'examples', '--json').stdout)), {})
})

test('CLI shares guide, listing, report import and decoder behavior with the browser', () => {
  const data = 'examples/fieldnote.json'
  const read = (...args) => {
    const result = run(...args, '--json')
    assert.equal(result.status, 0, result.stderr)
    return JSON.parse(result.stdout)
  }
  assert.equal(read('guide', data).field, 'privacyUrl')
  assert.match(read('guide', data, '--report', 'examples/fieldnote-report.json').detail, /differs/)
  assert.deepEqual(read('listing', data), require('../src/listing.js').generate(fixture))
  assert.equal(read('decode', 'examples/feedback.txt')[0].reason, 'access')
  assert.equal(run('guide', data, '--report', data).status, 2)
  assert.equal(run('decode', 'examples/missing-feedback.txt').status, 2)
  assert.equal(run('listing', data, '--strict').status, 2)
})

test('CLI rejects ambiguous or incomplete Apple selectors before invoking a client', () => {
  for (const args of [[], ['--app-id', '123'], ['--version-id', 'id', '--version', '1.2'],
    ['--version-id', 'id', '--version-id', 'two'], ['--version-id', 'id', '--locale']]) {
    const result = run('connect', ...args)
    assert.equal(result.status, 2)
    assert.match(result.stderr, /App Store Submission Copilot/)
    assert.equal(result.stdout, '')
  }
})
