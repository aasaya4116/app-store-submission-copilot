#!/usr/bin/env node
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { parse, audit, sections, extras } = require('../src/review.js')
const Guide = require('../src/guide.js')
const Listing = require('../src/listing.js')
const { inspect } = require('../src/inspect.cjs')

const usage = `App Review Kit  •  App Store submission copilot

  node bin/review.cjs guide <answers.json> [--report connect.local.json] [--json]
  node bin/review.cjs decode <feedback.txt> [--json]
  node bin/review.cjs listing <answers.json> [--json]
  node bin/review.cjs connect --app-id ID --version VERSION [--locale en-US] [--json]
  node bin/review.cjs connect --version-id ID [--locale en-US] [--json]
  node bin/review.cjs inspect <expo-folder> [--json]
  node bin/review.cjs check <answers.json> [--json] [--strict]
  node bin/review.cjs template

guide           Show the next requirement or follow-up for a confirmed review status.
decode          Turn a redacted Apple message into fixes and retests.
listing         Draft store copy and reviewer notes from your profile.
connect         Read Apple’s API using a configured team key. See docs/connect.md.
inspect         Read static Expo hints. --json emits an importable starter profile.
template        Print all possible fields with blank answers as JSON.
check           Print findings, device tests and drafts. --json emits a report.
--strict        Exit 1 if any checks are blocked or still need verification.

Use local files without credentials. Open the standalone HTML for screenshot checks.
Only connect makes network calls. No command changes your project or Apple record.`

function readLocal(input, asText = false) {
  try {
    const file = path.resolve(input)
    if (process.platform === 'win32' && file.startsWith('\\\\')) throw new Error()
    const stat = fs.lstatSync(file)
    if (!stat.isFile() || stat.size > 128 * 1024) throw new Error()
    const value = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
    return asText ? value : JSON.parse(value)
  } catch {
    throw new Error('Expected a local UTF-8 ' + (asText ? 'text' : 'JSON') + ' file of at most 128 KiB. Check the path and file format.')
  }
}

function formatReport(report) {
  const lines = ['App Review Kit  /  Submission checks']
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
function options(args, allowed) {
  const result = {}
  for (let i = 0; i < args.length; i++) {
    const key = args[i]
    if (!allowed.includes(key) || Object.hasOwn(result, key)) throw new Error(usage)
    if (['--json', '--strict'].includes(key)) result[key] = true
    else {
      const value = args[++i]
      if (!value || value.startsWith('-')) throw new Error(usage)
      result[key] = value
    }
  }
  return result
}

async function main([cmd, target, ...flags]) {
  if (!cmd || cmd === '--help' || cmd === '-h') return console.log(usage)
  if (cmd === 'template' && !target) {
    return json(Object.fromEntries([...sections({}, true).flatMap(s => s.fields), ...extras].map(f => [f.id, ''])))
  }
  if (cmd === 'connect') {
    const opts = options([target, ...flags], ['--app-id', '--version', '--version-id', '--locale', '--json'])
    const versionId = opts['--version-id'], appId = opts['--app-id'], version = opts['--version']
    if (versionId ? appId || version : !appId || !version) throw new Error(usage)
    const { getReport, formatReport } = require('../src/connect.cjs')
    const result = await getReport({ versionId, appId, version, locale: opts['--locale'] || 'en-US' })
    if (opts['--json']) return json(result)
    return console.log(formatReport(result))
  }
  if (!['inspect', 'check', 'guide', 'decode', 'listing'].includes(cmd) || !target || target.startsWith('-')) throw new Error(usage)
  const opts = options(flags, ['--json', ...({ check: ['--strict'], guide: ['--report'] }[cmd] || [])])
  if (cmd === 'decode') {
    const issues = require('../src/decoder.js').decode(readLocal(target, true))
    if (!issues.length) throw new Error('Provide a redacted review message.')
    if (opts['--json']) return json(issues)
    for (const issue of issues) console.log([issue.title, issue.reference, issue.path,
      ...issue.steps.map((step, i) => (i + 1) + '. ' + step), 'Retest — ' + issue.retest, issue.source, ''].join('\n'))
    return
  }
  if (cmd === 'inspect') {
    const { answers, observations } = inspect(target)
    const hints = parse(answers)
    if (flags.includes('--json')) return json(hints)
    console.log('Static hints only. Confirm the App Store name, version and build in App Store Connect.')
    json(hints)
    for (const item of observations) console.log('\n' + item.title + '\n' + item.detail)
    return
  }
  const profile = parse(readLocal(target))
  if (cmd === 'listing') {
    const result = Listing.generate(profile)
    return opts['--json'] ? json(result) : console.log(Listing.format(result))
  }
  if (cmd === 'guide') {
    const snapshot = opts['--report'] && Guide.parseSnapshot(readLocal(opts['--report']))
    const step = Guide.plan(profile, { snapshot })
    return opts['--json'] ? json(step) : console.log([step.title + (step.field ? ' [' + step.field + ']' : ''),
      step.location, step.detail, step.source, step.open + ' of ' + step.total + ' local checks open'].filter(Boolean).join('\n'))
  }
  const report = audit(profile)
  if (flags.includes('--json')) json(report)
  else console.log(formatReport(report))
  if (flags.includes('--strict') && report.checks.some(c => c.status !== 'pass')) process.exitCode = 1
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message)
  process.exitCode = 2
})
