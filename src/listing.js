'use strict'

const Listing = (() => {
  const kit = typeof module !== 'undefined' && module.exports ? require('./review.js') : ReviewKit
  const size = text => [...text].length
  const bytes = text => new TextEncoder().encode(text).length
  const sentence = text => /[.!?。！？]$/.test(text) ? text : text + '.'
  const line = text => (text || '').replace(/\s+/gu, ' ').trim()
  const limits = { subtitle: 30, description: 4000, keywords: 100, promotionalText: 170, whatsNew: 4000 }
  const labels = {
    subtitle: 'Subtitle', description: 'Description', keywords: 'Keywords',
    promotionalText: 'Promotional text', whatsNew: 'What’s New', notes: 'Reviewer notes'
  }
  const words = text => text.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’-]*/gu) || []
  const skip = new Set(('about across again all also and any are browse can create each easily every find for from get has have help helps how into keep lets log make new now one open out people save see take that the their them then they this through use users using what when where who with you your').split(' '))

  function keywords(data, copy) {
    const chosen = []
    const seen = new Set(words(data.name || '').map(w => w.toLowerCase()))
    if (data.name) seen.add(data.name.toLowerCase())
    const add = term => {
      term = line(term).toLowerCase()
      if (size(term) < 3 || seen.has(term) || skip.has(term) || !/\p{L}/u.test(term)) return
      if (bytes([...chosen, term].join(',')) > limits.keywords) return
      chosen.push(term)
      seen.add(term)
      words(term).forEach(word => seen.add(word))
    }
    for (const seed of [data.searchTerms, data.keywords]) (seed || '').split(',').forEach(add)
    words(copy).forEach(add)
    return chosen.join(',')
  }

  function generate(raw) {
    const data = kit.parse(raw)
    const purpose = line(data.purpose)
    const features = [...new Set((data.features || '').split(/\r?\n/)
      .map(text => line(text).replace(/^[-•*]\s+/, '')).filter(Boolean))]
    const warnings = []
    if (!data.name) warnings.push('Add the public app name.')
    if (!purpose) warnings.push('Describe who the app helps and what they can do.')
    if (!features.length) warnings.push('Add specific features for a more useful description.')
    // Use whole phrases. Cutting a sentence at a character limit can change its meaning.
    const benefits = purpose.replace(/^.+?\bcan\s+/i, '').split(/\s+(?:and|or)\s+|[,.;]/i)
    const short = [...features, ...benefits].map(s => s.trim().replace(/[.!?]+$/, ''))
      .find(s => size(s) >= 3 && size(s) <= limits.subtitle)
    let subtitle = short ? short.replace(/^\p{Ll}/u, c => c.toUpperCase()) : ''
    if (size(subtitle) > limits.subtitle) subtitle = short
    if (!subtitle) warnings.push('Supply a short feature of 30 characters or fewer for the subtitle.')
    const parts = []
    if (purpose) parts.push(sentence(purpose))
    if (features.length) {
      if (data.name) parts.push('What you can do with ' + data.name)
      parts.push(features.map(s => '• ' + s).join('\n'))
    }
    const description = parts.join('\n\n')
    const terms = keywords(data, [purpose, ...features].join(' '))
    if (!terms) warnings.push('Add relevant search terms longer than two characters.')
    const promo = features.length ? features : [purpose].filter(Boolean)
    let promotionalText = ''
    for (const feature of promo) {
      const text = line(promotionalText + ' ' + sentence(feature))
      if (size(text) <= limits.promotionalText) promotionalText = text
    }
    if (!promotionalText) warnings.push('Use a shorter feature to draft promotional text.')
    const copy = { subtitle, description, keywords: terms, promotionalText }
    if (data.stage === 'update' || (data.stage === 'retry' && data.whatsNew)) {
      copy.whatsNew = data.whatsNew || ''
      if (!copy.whatsNew) warnings.push('Describe this update for the What’s New field.')
    }
    for (const [key, value] of Object.entries(copy)) {
      if (measure(key, value) > limits[key]) warnings.push('Shorten ' + labels[key] + ' to ' + limits[key] + '.')
    }
    copy.notes = kit.audit(data).notes
    return { copy, warnings }
  }

  const measure = (key, value) => key === 'keywords' ? bytes(value) : size(value)
  function format({ copy, warnings }) {
    const lines = ['Listing draft · Check every claim, keyword and placeholder before use.', ...warnings]
    for (const [key, value] of Object.entries(copy)) lines.push('', labels[key], value || '[Add details]')
    return lines.join('\n')
  }

  return { generate, format, limits, labels, measure }
})()

if (typeof module !== 'undefined' && module.exports) module.exports = Listing
