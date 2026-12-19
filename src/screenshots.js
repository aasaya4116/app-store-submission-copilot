'use strict'

// One App Store Connect display slot and language per batch. Apple's 12.9″
// and 13″ iPad slots overlap, so match every image before choosing a slot.
// https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/
const Screenshots = (() => {
  const sizes = {
    'iPhone · Dynamic Island, medium': ['1179×2556', '1206×2622'],
    'iPhone · Dynamic Island, large': ['1260×2736', '1290×2796', '1320×2868'],
    'iPhone · Face ID, large': ['1284×2778', '1242×2688'],
    'iPhone · Face ID, medium': ['1170×2532', '1125×2436', '1080×2340'],
    'iPhone · Home button, large': ['1242×2208'],
    'iPhone · Home button, medium': ['750×1334'],
    'iPhone · Home button, 4″': ['640×1136'],
    'iPhone · Home button, 3.5″': ['640×960'],
    'iPhone Duo · Outer': ['1398×2034'],
    'iPhone Duo · Inner': ['2007×2853'],
    'iPad · 13″': ['2064×2752', '2048×2732'],
    'iPad · 12.9″': ['2048×2732'],
    'iPad · 11″': ['1488×2266', '1512×2316', '1668×2420', '1668×2388', '1640×2360'],
    'iPad · 10.5″': ['1668×2224'],
    'iPad · 9.7″': ['1536×2048', '768×1024'],
  }
  const displays = Object.keys(sizes)
  // Older screenshots without status bars have orientation-specific crops.
  const cropped = {
    'iPhone · Home button, 4″': ['640×1096', '1136×600'],
    'iPhone · Home button, 3.5″': ['640×920', '960×600'],
    'iPad · 9.7″': ['1536×2008', '2048×1496', '768×1004', '1024×748'],
  }

  function slots({ width, height }) {
    const portrait = Math.min(width, height) + '×' + Math.max(width, height)
    return displays.filter(d => sizes[d].includes(portrait) || cropped[d]?.includes(width + '×' + height))
  }

  // Read headers before decoding pixels. The browser must still decode the
  // entire file, since a plausible header is not proof of a readable image.
  function inspect(bytes, name) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const invalid = { error: 'Choose a readable PNG or JPEG with its original extension.' }
    if (bytes.length >= 33 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) {
      if (!/\.png$/i.test(name) || view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) return invalid
      const info = { format: 'PNG', width: view.getUint32(16), height: view.getUint32(20) }
      let alpha = [4, 6].includes(bytes[25])
      for (let i = 33; i + 12 <= bytes.length;) {
        const end = i + 12 + view.getUint32(i)
        if (end > bytes.length) return invalid
        const type = view.getUint32(i + 4)
        if (type === 0x74524e53) alpha = true // tRNS
        if (type === 0x49444154) { // IDAT
          if (alpha) info.error = 'Export a flattened image without an alpha channel or transparency.'
          return info
        }
        i = end
      }
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && /\.jpe?g$/i.test(name)) {
      // Skip JPEG metadata and tables until the first start-of-frame marker.
      for (let i = 2; i < bytes.length && bytes[i++] === 0xff;) {
        while (bytes[i] === 0xff) i++
        const marker = bytes[i++]
        if (i + 2 > bytes.length || marker === 0xda || marker === 0xd9) break
        const length = view.getUint16(i)
        if (length < 2 || i + length > bytes.length) break
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker) && length >= 8) {
          return { format: 'JPEG', width: view.getUint16(i + 5), height: view.getUint16(i + 3) }
        }
        i += length
      }
    }
    return invalid
  }

  function audit(shots) {
    const count = shots.length
    if (count < 1 || count > 10) return { status: 'block', detail: 'Choose 1–10 screenshots per display size and language.' }
    const groups = shots.map(slots)
    const issues = shots.map((shot, i) => {
      if (shot.error) return shot.error
      if (!['PNG', 'JPEG'].includes(shot.format)) return 'Export a PNG or JPEG file.'
      if (!groups[i].length) return 'Check for resized copies. Try an original capture such as 1179 × 2556 for iPhone or 2064 × 2752 for iPad.'
      if (shot.role === 'splash') return 'Replace the login screen or title art with a feature in use.'
      if (shot.role === 'outside') return 'Replace this with a screen from your own app.'
      return ''
    })
    const common = displays.filter(d => groups.every(group => group.includes(d)))
    const bad = issues.findIndex(Boolean)
    if (bad >= 0) return { status: 'block', detail: 'Image ' + (bad + 1) + ' · ' + issues[bad], issues }
    if (!common.length) return { status: 'block', detail: 'These images fit different displays. Check each display size separately.', issues }
    const pending = shots.filter(s => !['main', 'support'].includes(s.role) || !s.accurate || !s.safe).length
    const lead = shots.findIndex(s => s.role === 'main')
    const advice = []
    if (lead > 0) advice.push('Consider moving image ' + (lead + 1) + ' to the front to lead with a main feature.')
    const repeat = shots.findIndex((s, i) => s.preview && shots.findIndex(other => other.preview === s.preview) < i)
    if (repeat >= 0) advice.push('Image ' + (repeat + 1) + ' repeats an earlier thumbnail. Check that it adds something new.')
    const message = pending ? 'Review the content of ' + pending + (pending === 1 ? ' image.' : ' images.')
      : 'Batch checked. Confirm every required display and language in App Store Connect.'
    return { status: pending ? 'verify' : 'pass', detail: common.join(' or ') + ' · ' + message, advice, issues }
  }

  return { slots, inspect, audit }
})()

if (typeof module !== 'undefined') module.exports = Screenshots
