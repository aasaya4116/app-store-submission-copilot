#!/usr/bin/env node
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { parse, audit, sections } = require('../src/review.js')
const { inspect } = require('../src/inspect.cjs')

const usage = `App Review Kit  •  offline iOS preflight

  node bin/review.cjs inspect <expo-folder> [--json]
  node bin/review.cjs check <answers.json> [--json] [--strict]
  node bin/review.cjs template

inspect         Read static Expo hints. --json emits an importable starter profile.
template        Print all possible fields with blank answers as JSON.
check           Print findings, device tests and drafts. --json emits a report.
--strict        Exit 1 if any checks are blocked or still need verification.

Use a local file, never credentials. Use the standalone HTML to edit answers.
No network calls or changes to the target project.`

function readProfile(input) {
  let raw
  try {
    const file = path.resolve(input)
    if (process.platform === 'win32' && file.startsWith('\\\\')) throw new Error()
    const stat = fs.lstatSync(file)
    if (!stat.isFile() || stat.size > 128 * 1024) throw new Error()
    raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('Expected a local JSON profile of at most 128 KiB. Check the path and file format.')
  }
  return parse(raw)
}

function formatReport(report) {
  const lines = ['App Review Kit  /  iOS preflight']
  for (const [key, name] of [['block', 'Blockers'], ['verify', 'To verify'], ['pass', 'Passed']]) {
    const matches = report.checks.filter(c => c.status === key)
    lines.push('', name + ' (' + matches.length + ')')
    for (const check of matches) {
      if (key === 'pass') continue
      lines.push('  - ' + check.title + ' [' + check.field + ']', '    ' + check.detail, '    ' + check.source)
    }
  }
  lines.push('', 'Results rely on your answers. Verify drafts before sharing.',
    '', 'DEVICE TESTS', report.testPlan, '', 'REVIEWER NOTES', report.notes)
  if (report.reply) lines.push('', 'REPLY TO APP REVIEW', report.reply)
  return lines.join('\n')
}

const json = value => console.log(JSON.stringify(value, null, 2))
function main([cmd, target, ...flags]) {
  if (!cmd || cmd === '--help' || cmd === '-h') return console.log(usage)
  if (cmd === 'template' && !target) {
    return json(Object.fromEntries(sections({}, true).flatMap(s => s.fields.map(f => [f.id, '']))))
  }
  if (!['inspect', 'check'].includes(cmd) || !target || target.startsWith('-') ||
      flags.some(f => f !== '--json' && !(cmd === 'check' && f === '--strict'))) throw new Error(usage)
  if (cmd === 'inspect') {
    const { answers, observations } = inspect(target)
    const hints = parse(answers)
    if (flags.includes('--json')) return json(hints)
    console.log('Static hints only. Confirm the App Store name, version and build in App Store Connect.')
    json(hints)
    for (const item of observations) console.log('\n' + item.title + '\n' + item.detail)
    return
  }
  const profile = readProfile(target)
  const report = audit(profile)
  if (flags.includes('--json')) json(report)
  else console.log(formatReport(report))
  if (flags.includes('--strict') && report.checks.some(c => c.status !== 'pass')) process.exitCode = 1
}

try {
  main(process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 2
}
