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
