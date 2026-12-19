'use strict'

function mountTools({ $, ui, icon, notify, current, makeField, drawForm, drawProblems,
  update, download, focusAt, goTo, showDrafts }) {
  const tabs = [...$('tools').querySelectorAll('button')]
  const fields = new Map([...ReviewKit.sections({}, true).flatMap(s => s.fields), ...ReviewKit.extras].map(f => [f.id, f]))
  let snapshot, batch, draft, importId = 0
  const images = ScreenshotsPanel.mount($('screenshots-tool'), result => { batch = result })
  const button = (text, action, style = 'outlined') => {
    const b = ui('button', text, style)
    b.type = 'button'
    b.addEventListener('click', action)
    return b
  }
  const source = (text, url) => {
    const a = ui('a', text, 'reference')
    a.href = url
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    a.append(icon('arrow'))
    return a
  }

  function open(id) {
    for (const tab of tabs) {
      const name = tab.getAttribute('aria-controls')
      $(name).hidden = name !== id
      tab.setAttribute('aria-pressed', String(name === id))
    }
    if (id === 'guide') guide()
    if (id === 'checklist') drawForm()
    if (id === 'listing') listing()
    if (id === 'connect') connect()
    if (id === 'decoder' && !$('remedies').childElementCount) renderIssues([])
    if ($('tools').getBoundingClientRect().top < 0) $('tools').scrollIntoView()
  }
  tabs.forEach(tab => tab.addEventListener('click', () => open(tab.getAttribute('aria-controls'))))

  function edit(field) {
    const index = current().sections.findIndex(s => s.fields.some(f => f.id === field))
    if (index < 0) return open('guide')
    open('checklist')
    goTo(index, field)
  }
  function context() {
    const { data } = current()
    // Do not display free text from the profile outside its editing context.
    const label = $('sample-badge').hidden ? 'Your submission' : 'Fieldnote · Example data'
    $('profile-label').textContent = label + (data.stage === 'retry' ? ' / Resubmission' : '')
  }
  function updatePlan() {
    const { report, data, sections } = current()
    const passed = report.checks.filter(c => c.status === 'pass').length
    $('guide-count').textContent = passed + ' / ' + report.checks.length + ' passed'
    $('guide-progress').max = report.checks.length
    $('guide-progress').value = passed
    const shown = $('guide-body').querySelector('[name]')
    const pending = shown && report.checks.find(c => c.field === shown.name)?.status !== 'pass'
    if ($('next-label')) $('next-label').textContent = pending && shown.value ? 'Revisit later' : 'Next step'
    $('review-state').value = data.reviewState || ''
    $('plan-sections').replaceChildren(...sections.map((s, index) => {
      const group = report.checks.filter(c => c.section === s.id)
      const count = group.filter(c => c.status === 'pass').length
      const target = group.find(c => c.status === 'block') || group.find(c => c.status === 'verify') || group[0]
      const b = button('', () => guide(target.field), 'plan-row')
      const marker = ui('span', '', 'plan-index')
      if (count === group.length) marker.append(icon('check'))
      else marker.textContent = String(index + 1)
      b.dataset.status = target.status
      b.append(marker, s.title, ui('span', count + ' / ' + group.length, 'plan-count'))
      return b
    }))
    drawProblems('guide-')
  }

  function guide(chosen) {
    const { report, data, sections } = current()
    const next = Guide.plan(data, { report, snapshot, batch })
    const active = report.checks.find(c => c.field === (chosen || next.field))
    const body = $('guide-body'), actions = $('guide-actions')
    body.replaceChildren()
    actions.replaceChildren()
    if (active) {
      const section = sections.find(s => s.id === active.section)
      const item = fields.get(active.field)
      $('guide-step').textContent = section.title
      const field = makeField(item, 'guide-', updatePlan)
      field.classList.remove('half')
      body.append(field)
      if (Guide.locations[item.id]) body.append(ui('p', Guide.locations[item.id], 'location'))
      if (['keywords', 'description', 'screenshots', 'reason', 'selectedBuild'].includes(active.field)) {
        const [label, view] = ({
          screenshots: ['Check image files', 'screens'],
          reason: ['Decode Apple’s message', 'decoder'],
          selectedBuild: ['Check Apple’s record', 'connect']
        })[active.field] || ['Draft my store listing', 'listing']
        body.append(button(label, () => open(view)))
      }
      body.append(source(active.reference, active.source))
      const advance = button('', () => {
        const checks = current().report.checks
        const index = checks.findIndex(c => c.field === active.field)
        const other = [...checks.slice(index + 1), ...checks.slice(0, index)].find(c => c.status !== 'pass')
        if (checks[index]?.status === 'pass' && current().data.reviewState === 'READY_FOR_REVIEW' && other) guide(other.field)
        else if (checks[index]?.status === 'pass') guide()
        else if (other) guide(other.field)
        else edit(active.field)
      }, 'primary')
      const caption = ui('span', 'Next step')
      caption.id = 'next-label'
      advance.append(caption, icon('next'))
      actions.append(button('View checklist', () => edit(active.field), 'quiet'), advance)
    } else {
      $('guide-step').textContent = ReviewKit.states[next.state] || 'Next step'
      body.append(ui('h2', next.title), ui('p', next.detail), source('Apple guidance', next.source))
      const [label, target] = ({
        decoder: ['Decode feedback', 'decoder'], connect: ['Review report', 'connect'],
        checklist: ['Review open checks', 'checklist'],
        screenshots: ['Check images', 'screens'], drafts: ['Read drafts', 'checklist'],
        status: ['Update status', 'guide']
      })[next.action]
      if (next.action !== 'checklist') actions.append(button('View checklist', () => open('checklist'), 'quiet'))
      actions.append(button(label, () => {
        if (target === 'guide') return $('review-state').focus()
        open(target)
        if (next.action === 'drafts') showDrafts()
      }, 'primary'))
    }
    updatePlan()
    if (chosen || (document.activeElement === document.body && window.scrollY > 200)) focusAt(body, $('guide'))
  }

  $('review-state').add(new Option('Preparing · status unknown', ''))
  for (const [key, title] of Object.entries(ReviewKit.states)) $('review-state').add(new Option(title, key))
  $('review-state').addEventListener('change', e => {
    update({ reviewState: e.target.value })
    guide()
    focusAt($('guide-body'), $('guide'))
  })
  $('review-shots').onclick = () => edit('screenshots')

  function renderIssues(issues) {
    const out = $('remedies')
    out.replaceChildren(ui('h2', issues.length ? 'Suggested fixes' : 'Your recovery plan'),
      ui('p', issues.length ? 'Check each match against Apple’s message. Choose a primary issue and cover all others in your response.' :
        'See likely issues, where to make corrections and what to test again. You decide which issue to carry into the checklist.'))
    for (const issue of issues) {
      const card = ui('article')
      const list = ui('ol')
      list.append(...issue.steps.map(s => ui('li', s)))
      card.append(ui('h3', issue.title), ui('p', issue.path), list, ui('strong', 'Retest'), ui('p', issue.retest),
        source(issue.reference, issue.source), button('Use as primary issue', () => {
          const { data } = current()
          const changes = { stage: 'retry', reason: issue.reason }
          if (data.stage !== 'retry' || data.reason !== issue.reason) {
            // Old fixes are not evidence for a different rejection.
            Object.assign(changes, { fix: '', change: '', retest: '', resolved: '', otherIssue: '' })
          }
          if (issue.reason === 'other') changes.otherIssue = issue.reference + ' · ' + issue.title
          update(changes)
          edit('reason')
          notify('Primary issue selected. Describe the actual correction and retest every issue before replying.')
        }))
      out.append(card)
    }
  }
  const decode = () => {
    try {
      const issues = Decoder.decode($('feedback').value)
      renderIssues(issues)
      if (!issues.length) return notify('Add a redacted message first.')
      focusAt($('remedies'))
    } catch (error) { notify(error.message) }
  }
  $('decode').onclick = decode
  $('try-feedback').onclick = () => {
    $('try-feedback').hidden = true
    $('feedback').value = 'Guideline 2.1 — We were unable to sign in with the demo account. The password was incorrect.\n\nGuideline 5.1.1(v) — The app supports account creation but does not offer an option to delete the account.'
    decode()
  }
  $('clear-feedback').onclick = () => {
    $('feedback').value = ''
    $('try-feedback').hidden = false
    renderIssues([])
    $('feedback').focus()
  }
  $('feedback').oninput = () => {
    $('try-feedback').hidden = Boolean($('feedback').value)
    renderIssues([])
  }

  function listing() {
    const ids = ['name', 'stage', 'purpose', 'features', 'searchTerms']
    if (current().data.stage !== 'first') ids.push('whatsNew')
    $('listing-fields').replaceChildren(...ids.map(id => makeField(fields.get(id), 'listing-', () => {
      if (id === 'stage') {
        listing()
        $('listing-answer-stage').focus({ preventScroll: true })
      } else renderCopy()
    })))
    renderCopy()
  }

  function renderCopy() {
    const output = $('listing-output')
    output.replaceChildren()
    drawProblems('listing-')
    draft = null
    $('save-listing').disabled = $('apply-keywords').disabled = true
    const { data } = current()
    try {
      if (!data.purpose && !data.features) return output.append(ui('p', 'Add a purpose or a feature to start your draft.'))
      draft = Listing.generate(data)
    } catch (e) { return output.append(ui('p', e.message, 'warning')) }
    for (const note of draft.warnings) output.append(ui('p', note, 'warning'))
    for (const [key, text] of Object.entries(draft.copy)) {
      const group = ui('article')
      const bar = ui('div', '', 'progress-copy')
      const label = Listing.labels[key]
      const copy = ui('pre', text || 'Add details to draft this field.')
      bar.append(ui('h3', label))
      if (Listing.limits[key]) {
        const count = Listing.measure(key, text)
        const countText = count + ' / ' + Listing.limits[key] + (key === 'keywords' ? ' bytes' : '')
        bar.append(ui('span', countText, count > Listing.limits[key] ? 'warning' : 'counter'))
      }
      if (text) {
        const b = button('Copy', async () => {
          try {
            await navigator.clipboard.writeText(text)
            notify(label + ' copied.')
          } catch {
            window.getSelection().selectAllChildren(copy)
            notify('Text selected. Use Copy on your device.')
          }
        }, 'quiet')
        b.setAttribute('aria-label', 'Copy ' + label)
        bar.append(b)
      }
      group.append(bar, copy)
      output.append(group)
    }
    $('save-listing').disabled = false
    $('apply-keywords').disabled = !draft.copy.keywords
  }
  $('save-listing').onclick = () => download(Listing.format(draft), 'store-listing.txt', 'text/plain;charset=utf-8')
  $('apply-keywords').onclick = () => {
    update({ keywords: draft.copy.keywords })
    edit('keywords')
    notify('Review the terms in your checklist. No changes sent to Apple.')
  }

  function connect() {
    const out = $('connect-output')
    $('clear-report').hidden = !snapshot
    if (!snapshot) {
      out.replaceChildren(ui('h2', 'No report loaded'), ui('p', 'See build selection, contact details, copyright and listing gaps here. You can also work entirely offline with the checklist.'),
        button('Open checklist', () => open('checklist')))
      return
    }
    const { version, build, locale, state, checks } = snapshot
    const key = Guide.statusKey(state)
    const status = ReviewKit.states[key] || state || 'Status unknown'
    const conflict = Guide.mismatch(current().data, snapshot)
    out.replaceChildren(ui('span', locale + ' · ' + status, 'eyebrow'), ui('h2', 'iOS ' + version + ' · Build ' + (build || 'unknown')),
      ui('p', conflict || 'Confirm this is the right app and version. Imported checks never replace your answers.', conflict ? 'warning' : ''))
    if (key && !conflict) out.append(button('Record this status', () => {
      update({ reviewState: key })
      open('guide')
    }))
    for (const check of checks) {
      const article = ui('article')
      article.dataset.status = check.status
      article.append(ui('span', ({ pass: 'Passed', block: 'Blocker', verify: 'To verify' })[check.status], 'eyebrow'),
        ui('h3', check.title), ui('p', check.detail))
      if (check.status !== 'pass' && !conflict && current().report.checks.some(c => c.field === check.field)) {
        article.append(button('Open question', () => edit(check.field), 'quiet'))
      }
      out.append(article)
    }
  }
  $('report-file').onchange = async e => {
    const [file] = e.target.files
    e.target.value = ''
    if (!file) return
    if (file.size > 128 * 1024 || !/\.json$/i.test(file.name)) return notify('Select a JSON report up to 128 KiB.')
    const id = ++importId
    try {
      const text = await file.text()
      if (id !== importId) return
      snapshot = Guide.parseSnapshot(JSON.parse(text))
      connect()
      focusAt($('connect-output'))
    } catch {
      if (id === importId) notify('Could not read this report. Choose the JSON file from the connect command. No changes made.')
    }
  }
  $('clear-report').onclick = () => { importId++; snapshot = null; connect() }
  function reset() {
    importId++
    snapshot = draft = null
    images.reset()
    $('feedback').value = ''
    $('try-feedback').hidden = false
    for (const id of ['fields', 'listing-fields', 'listing-output', 'remedies', 'connect-output']) $(id).replaceChildren()
  }
  return { open, reset, context, hasFiles: () => Boolean(batch || snapshot || $('feedback').value) }
}
