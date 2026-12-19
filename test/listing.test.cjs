'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fixture = require('../examples/fieldnote.json')
const { audit, parse } = require('../src/review.js')
const { generate, measure, limits, format } = require('../src/listing.js')

test('listing drafts from public details only and keeps reviewer information separate', () => {
  const { copy, warnings } = generate(fixture)
  assert.deepEqual(warnings, [])
  assert.equal(copy.subtitle, 'Browse the field guide')
  assert.match(copy.description, /Save sightings to a private journal/)
  assert.match(copy.promotionalText, /Find birds by name/)
  assert.equal(copy.notes, audit(fixture).notes)
  assert.equal(copy.whatsNew, undefined)
  for (const [key, value] of Object.entries(copy)) {
    if (key === 'notes') continue
    assert.ok(measure(key, value) <= limits[key])
    assert.doesNotMatch(value, /Delete account|Profile|App Review|Robin/)
  }
  assert.match(format(generate(fixture)), /Reviewer notes/)
})

test('suggested keywords fit the UTF-8 budget, preserve phrases and avoid repeating name or terms', () => {
  const { copy } = generate({ name: 'Meadow Birds', searchTerms: 'Meadow Birds,meadow,NY,birds,Field guide,nests,NESTS,' + '鳥'.repeat(34),
    purpose: 'Explore a field guide with your family.', features: 'Save sightings' })
  assert.ok(copy.keywords.startsWith('field guide,nests'))
  assert.doesNotMatch(copy.keywords, /birds|meadow|,guide|,field|鳥|,ny|nests,nests/)
  assert.equal(measure('keywords', '鳥'.repeat(33)), 99)
  assert.equal(measure('subtitle', '🦉'), 1)
  assert.ok(Buffer.byteLength(copy.keywords) <= 100)
})

test('no synthetic claims, fabricated update notes, private material or clipped phrases', () => {
  const long = 'Search for the name of a very unusual species in one part of the world. '
  const missing = generate({ stage: 'update', features: long.repeat(3) })
  assert.ok(missing.warnings.length)
  assert.equal(missing.copy.subtitle, '')
  assert.equal(missing.copy.promotionalText, '')
  assert.equal(missing.copy.whatsNew, '')
  assert.equal(generate({ stage: 'first', whatsNew: 'Hidden' }).copy.whatsNew, undefined)
  assert.equal(generate({ stage: 'update', whatsNew: 'Adds regional birds.' }).copy.whatsNew, 'Adds regional birds.')
  assert.equal(generate({}).copy.description, '')
  assert.throws(() => generate({ features: 'password: sample-private-value' }), e => !e.message.includes('sample-private-value'))
  assert.throws(() => parse({ searchTerms: ['nested'] }))
  assert.throws(() => parse({ features: 'a'.repeat(1501) }))
  assert.ok(generate({ purpose: 'a'.repeat(1500), features: 'a\n'.repeat(748) + 'b' }).copy.description.length <= 4000)
})
