'use strict'

const ScreenshotsPanel = (() => {
  function element(tag, text, classes) {
    const node = document.createElement(tag)
    if (text) node.textContent = text
    if (classes) node.className = classes
    return node
  }

  function button(text, classes, action) {
    const b = element('button', text, classes)
    b.type = 'button'
    b.addEventListener('click', action)
    return b
  }

  function reference(label, url) {
    const a = element('a', label)
    a.href = 'https://developer.apple.com/' + url
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    return a
  }

  // Decode one file at a time, retaining only a reduced preview in the tab.
  async function read(file) {
    if (file.size > 32 * 1024 * 1024) return { error: 'This local checker handles files up to 32 MiB each.' }
    const info = Screenshots.inspect(new Uint8Array(await file.arrayBuffer()), file.name)
    if (!info.format || !info.width || !info.height || info.width > 3072 || info.height > 3072) return info
    if (typeof createImageBitmap !== 'function') return { ...info, error: 'Use a current browser that can decode local images.' }
    const image = await createImageBitmap(file)
    try {
      const scale = Math.min(1, 960 / Math.max(image.width, image.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(image.width * scale)
      canvas.height = Math.round(image.height * scale)
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
      return { ...info, width: image.width, height: image.height, preview: canvas.toDataURL('image/jpeg', 0.9) }
    } finally {
      image.close()
    }
  }

  function mount(root, onChange) {
    let shots = [], generation = 0
    const picker = element('input')
    picker.type = 'file'
    picker.accept = '.jpg,.jpeg,.png'
    picker.multiple = picker.hidden = true
    const row = element('div', '', 'shots-bar')
    const add = button('Choose screenshots', 'primary', () => picker.click())
    const clear = button('Clear batch', 'quiet', () => { reset(); add.focus() })
    const status = element('p', '', 'shots-summary')
    status.setAttribute('role', 'status')
    const tips = element('p')
    const list = element('ol', '', 'shots-list')
    list.setAttribute('aria-label', 'Upload order')
    const links = element('div', '', 'shots-bar')
    links.append(
      reference('Apple’s pixel sizes', 'help/app-store-connect/reference/app-information/screenshot-specifications/'),
      reference('Content rules', 'app-store/review/guidelines/#accurate-metadata'),
      reference('Order tips', 'app-store/product-page/#screenshots')
    )
    row.append(picker, add, clear)
    root.replaceChildren(
      element('p', 'Choose 1–10 PNG or JPEG files for one display size and language. Files stay in this tab. We check the files, and you review the content.'),
      row, status, tips, list,
      element('p', 'Without an app preview, the first one to three images may appear in search. Show your main feature early, then a different benefit in each image. Match this order in App Store Connect.'),
      links
    )

    function show(result) {
      status.hidden = !result
      status.textContent = result?.detail || ''
      status.dataset.status = result?.status || ''
      tips.textContent = result?.advice?.join(' ') || ''
      tips.hidden = !tips.textContent
      onChange(result ? { status: result.status, detail: result.detail } : null)
    }

    function reset() {
      generation++
      shots = []
      picker.value = ''
      add.disabled = list.inert = false
      draw()
    }

    function refresh() {
      const result = shots.length ? Screenshots.audit(shots) : null
      show(result)
      list.querySelectorAll('.shots-issue').forEach((node, i) => {
        node.textContent = result.issues[i]
        node.hidden = !node.textContent
      })
    }

    function questions(shot, i) {
      const group = element('div', '', 'shots-review')
      const screen = element('label', 'What’s shown?')
      const select = element('select')
      select.setAttribute('aria-label', 'Screen in image ' + (i + 1))
      for (const [key, label] of Object.entries({
        '': 'Choose a screen type', main: 'Main feature', support: 'Supporting feature',
        splash: 'Only login or title art', outside: 'Outside my app',
      })) select.add(new Option(label, key))
      select.value = shot.role || ''
      select.addEventListener('change', () => { shot.role = select.value; refresh() })
      screen.append(select)
      group.append(screen)
      for (const [key, text] of [
        ['accurate', 'Matches this build and identifies paid features'],
        ['safe', 'Fictional data only, with permission to use the artwork'],
      ]) {
        const label = element('label', '', 'shots-check')
        const check = element('input')
        check.type = 'checkbox'
        check.checked = Boolean(shot[key])
        check.addEventListener('change', () => { shot[key] = check.checked; refresh() })
        label.append(check, text)
        group.append(label)
      }
      return group
    }

    function card(shot, i) {
      const item = element('li')
      item.tabIndex = -1
      const label = 'Image ' + (i + 1)
      item.setAttribute('aria-label', label)
      const info = element('div', '', 'shots-meta')
      const name = element('bdi', shot.name)
      info.append(element('span', label, 'eyebrow'), name)
      if (shot.format) {
        info.append(element('p', shot.format + ' · ' + shot.width + ' × ' + shot.height))
        const slots = Screenshots.slots(shot)
        if (slots.length) info.append(element('p', slots.join(' or ')))
      }
      info.append(element('p', '', 'shots-issue'))
      item.append(info)
      if (shot.preview) {
        const image = element('img')
        image.src = shot.preview
        image.alt = 'Preview of ' + shot.name
        const zoom = button('', 'shots-preview', () => {
          const expanded = item.classList.toggle('shots-large')
          zoom.setAttribute('aria-expanded', String(expanded))
        })
        zoom.setAttribute('aria-label', 'Toggle larger preview of ' + label.toLowerCase())
        zoom.setAttribute('aria-expanded', 'false')
        zoom.append(image)
        item.append(zoom)
      }
      if (!shot.error && Screenshots.slots(shot).length) item.append(questions(shot, i))
      function relocate(to) {
        shots.splice(i, 1)
        if (to !== null) shots.splice(to, 0, shot)
        draw()
        const next = to ?? Math.min(i, shots.length - 1)
        const target = list.children[next] || add
        target.focus()
      }
      const controls = element('div', '', 'shots-bar')
      const earlier = button('Earlier', 'outlined', () => relocate(i - 1))
      const later = button('Later', 'outlined', () => relocate(i + 1))
      earlier.disabled = !i
      later.disabled = i === shots.length - 1
      controls.append(earlier, later, button('Remove', 'quiet', () => relocate(null)))
      item.append(controls)
      return item
    }

    function draw() {
      clear.hidden = !shots.length
      add.textContent = shots.length ? 'Add files (' + shots.length + '/10)' : 'Choose screenshots'
      list.replaceChildren(...shots.map(card))
      refresh()
    }

    picker.addEventListener('change', async () => {
      const files = Array.from(picker.files)
      picker.value = ''
      if (!files.length) return
      clear.hidden = false
      if (shots.length + files.length > 10) {
        show({ status: 'block', detail: 'No files added. Choose at most 10 images including any already here.' })
        return
      }
      const current = ++generation
      add.disabled = list.inert = true
      show({ status: 'verify', detail: 'Checking images on this device…' })
      const next = []
      for (const file of files) {
        try { next.push({ name: file.name, ...await read(file) }) }
        catch { next.push({ name: file.name, error: 'Could not decode this image. Try a fresh export.' }) }
        if (current !== generation) return
      }
      shots.push(...next)
      add.disabled = list.inert = false
      draw()
    })
    status.hidden = tips.hidden = clear.hidden = true
    return { reset }
  }

  return { mount }
})()
