'use strict'

// Optional end-to-end check with a disposable Chromium profile. The injected
// checks run only in a temporary copy of the generated page, never in the kit.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { spawnSync } = require('node:child_process')

async function smoke() {
  const byId = id => document.getElementById(id)
  const verify = (value, task) => { if (!value) throw new Error(task) }
  const click = id => byId(id).click()
  const tab = name => {
    document.querySelector('#tools [aria-controls="' + name + '"]').click()
    verify(!byId(name).hidden, 'Navigation to ' + name)
    verify(document.documentElement.scrollWidth <= innerWidth, 'Overflow on ' + name)
  }
  function input(id, value) {
    const node = byId(id)
    node.value = value
    node.dispatchEvent(new Event(node.tagName === 'SELECT' ? 'change' : 'input'))
  }
  async function until(predicate, label) {
    for (let i = 0; i < 1500; i++) {
      if (predicate()) return
      await new Promise(resolve => setTimeout(resolve, 10))
    }
    throw new Error('Timed out waiting for ' + label)
  }
  function upload(node, files) {
    const dt = new DataTransfer()
    files.forEach(f => dt.items.add(f))
    node.files = dt.files
    node.dispatchEvent(new Event('change'))
  }
  tab('guide')
  verify(document.title === 'App Store Submission Copilot' &&
    document.querySelector('.brand').textContent.trim() === document.title, 'Product name in header and browser tab')
  input('guide-answer-name', 'Birdwatch')
  document.querySelector('#guide-actions .primary').click()
  verify(byId('guide-answer-stage'), 'Next guide question')
  click('example')
  verify(document.querySelector('dialog').open, 'Protect unsaved answers')
  document.querySelector('dialog').close('replace')
  await until(() => byId('sample-badge').hidden === false, 'example')
  tab('checklist')
  verify(byId('answer-name').value === 'Fieldnote', 'Example profile')
  tab('listing')
  input('listing-answer-features', 'Identify birds near you')
  verify(byId('listing-output').textContent.includes('Identify birds near you'), 'Live listing')
  click('apply-keywords')
  verify(byId('answer-keywords').value, 'Keyword handoff')
  tab('decoder')
  click('try-feedback')
  verify(byId('remedies').querySelectorAll('article').length >= 2, 'Decode two issues')
  byId('remedies').querySelector('button').click()
  verify(byId('answer-stage') === null && byId('answer-reason').value, 'Rejection handoff')
  tab('screens')
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 960
  const image = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg'))
  const picker = byId('screenshots-tool').querySelector('input[type=file]')
  upload(picker, [new File([image], 'a.jpg'), new File([image], 'b.jpg')])
  await until(() => document.querySelector('.shots-list li'), 'JPEG decoding')
  const shots = [...document.querySelectorAll('.shots-list li')]
  verify(shots.length === 2, 'Loading local JPEGs')
  shots[0].querySelector('.shots-bar button:nth-child(2)').click()
  verify(document.querySelector('.shots-list bdi').textContent === 'b.jpg', 'Image order')
  for (const select of document.querySelectorAll('.shots-list select')) {
    select.value = 'main'
    select.dispatchEvent(new Event('change'))
  }
  document.querySelectorAll('.shots-list input[type=checkbox]').forEach(el => el.click())
  verify(document.querySelector('.shots-summary').dataset.status === 'pass', 'Content review')
  tab('connect')
  const report = { kind: 'app-review-kit/connect-v1', locale: 'en-US', state: 'IN_REVIEW', version: '1.2.0', build: '12',
    checks: [{ field: 'build', status: 'pass', title: 'Test build', detail: 'OK' }] }
  upload(byId('report-file'), [new File([JSON.stringify(report)], 'report.json')])
  await until(() => !byId('clear-report').hidden, 'import report')
  verify(byId('connect-output').textContent.includes('Test build'), 'Snapshot import')
  byId('connect-output').querySelector('button').click()
  verify(byId('guide-body').textContent.includes('underway'), 'Review guidance')
  tab('checklist')
  byId('jump').value = '0'
  byId('jump').dispatchEvent(new Event('change'))
  input('answer-build', '13')
  tab('guide')
  verify(!byId('review-state').value && byId('guide-body').textContent.includes('differs'), 'Stale review evidence')
  click('new')
  document.querySelector('dialog').close('replace')
  await until(() => byId('sample-badge').hidden, 'reset')
  verify(!byId('feedback').value && !byId('review-state').value && !document.querySelector('.shots-list li'), 'Clean reset')
  upload(byId('picker'), [new File(['{"name":"Sparrow","reviewState":"PENDING_DEVELOPER_RELEASE"}'], 'answers.json')])
  await until(() => byId('review-state').value, 'import answers')
  verify(byId('guide-body').textContent.includes('Choose when to release'), 'Resume from answers')
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-browser-'))
try {
  const kit = fs.readFileSync(path.join(__dirname, '..', 'app-review-kit.html'), 'utf8')
  const file = path.join(dir, 'smoke.html')
  // Desktop Chrome enforces a minimum window width. A fixed-width viewport
  // exercises phone layouts even when Chrome rounds up the outer window.
  const instrument = '<script>(' + smoke.toString() + ')().then(() => parent.document.body.textContent = "TEST_PASS " + innerWidth, ' +
    'e => parent.document.body.textContent = "TEST_FAIL " + e.message)</script>'
  const page = kit.replace('</body>', () => instrument + '</body>').replaceAll('&', '&amp;').replaceAll('"', '&quot;')
  for (const width of [390, 720, 1360]) {
    fs.writeFileSync(file, '<!doctype html><meta charset="utf-8"><body><iframe width="' + width +
      '" height="900" srcdoc="' + page + '"></iframe></body>')
    const run = spawnSync(process.argv[2] || 'google-chrome', [
      '--headless', '--no-first-run', '--disable-background-networking', '--disable-extensions',
      '--user-data-dir=' + path.join(dir, 'profile-' + width), '--window-size=' + width + ',960',
      '--virtual-time-budget=80000', '--dump-dom', pathToFileURL(file).href
    ], { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024, windowsHide: true })
    if (run.error) throw run.error
    const status = run.stdout.match(/<body[^>]*>(TEST_(?:PASS|FAIL)[^<]*)/)?.[1]
    if (!status) console.error('Chrome exit', run.status, 'Output length', run.stdout.length, run.stderr.slice(-460))
    assert.equal(status, 'TEST_PASS ' + width, status || 'Browser did not finish the test. Check the Chrome executable and console.')
    console.log('Browser flows passed at viewport width ' + width)
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
}
