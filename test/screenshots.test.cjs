'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { inspect, slots, audit } = require('../src/screenshots.js')

// Header fixtures only. The panel also requires a successful browser decode.
function png(type, transparent) {
  const signature = Buffer.from('89504e470d0a1a0a', 'hex')
  const header = Buffer.alloc(25)
  header.writeUInt32BE(13)
  header.write('IHDR', 4)
  header.writeUInt32BE(1179, 8)
  header.writeUInt32BE(2556, 12)
  header[16] = 8
  header[17] = type
  const chunk = kind => Buffer.concat([Buffer.alloc(4), Buffer.from(kind), Buffer.alloc(4)])
  return Buffer.concat([signature, header, ...(transparent ? [chunk('tRNS')] : []), chunk('IDAT')])
}

const jpeg = Buffer.from('ffd8ffe000040000ffdb00040000ffc2000b080b34052801011100', 'hex')
const shot = { format: 'PNG', width: 1179, height: 2556, role: 'main', accurate: true, safe: true }

test('reads PNG and progressive JPEG dimensions from bytes, not file names', () => {
  assert.deepEqual(inspect(png(2), 'other-size.PNG'), { format: 'PNG', width: 1179, height: 2556 })
  for (const name of ['example.jpg', 'example.JPEG']) {
    assert.deepEqual(inspect(jpeg, name), { format: 'JPEG', width: 1320, height: 2868 })
  }
  assert.ok(inspect(jpeg, 'wrong.png').error)
  assert.ok(inspect(png(2), 'name.png.webp').error)
  assert.ok(inspect(Buffer.from('GIF89a'), 'unknown.jpg').error)
})

test('rejects PNG transparency metadata, even without visible transparent pixels', () => {
  for (const bytes of [png(4), png(6), png(3, true), png(2, true)]) {
    assert.match(inspect(bytes, 'layer.png').error, /alpha channel/)
  }
})

test('handles truncated frames, corrupt chunk sizes and invalid marker offsets', () => {
  for (const [bytes, name] of [[jpeg, 'x.jpg'], [png(2), 'x.png']]) {
    for (let n = 0; n < bytes.length; n++) assert.ok(inspect(bytes.subarray(0, n), name).error)
  }
  const corrupt = png(2)
  corrupt.writeUInt32BE(0xffffffff, 33)
  assert.ok(inspect(corrupt, 'x.png').error)
  assert.ok(inspect(Buffer.from('ffd8ffff', 'hex'), 'x.jpeg').error)
  assert.ok(inspect(Buffer.from('ffd8ffe00000', 'hex'), 'x.jpg').error)
})

test('matches multiple accepted resolutions and orientations in the same display slot', () => {
  const result = audit([shot, { ...shot, width: 2622, height: 1206 }])
  assert.equal(result.status, 'pass')
  assert.match(result.detail, /Dynamic Island, medium/)
  const pad = { ...shot, width: 2732, height: 2048 }
  assert.equal(slots(pad).length, 2)
  const pads = audit([pad, { ...shot, width: 2064, height: 2752 }])
  assert.equal(pads.status, 'pass')
  assert.match(pads.detail, /13″/)
  assert.doesNotMatch(pads.detail, /12\.9/)
  assert.equal(audit([shot, pad]).status, 'block')
  assert.equal(audit([shot, { ...shot, width: 1320, height: 2868 }]).status, 'block')
  assert.equal(slots({ width: 1136, height: 600 }).length, 1)
  assert.equal(slots({ width: 600, height: 1136 }).length, 0)
})

test('one to ten files in the batch, no resized or unreadable files', () => {
  assert.equal(audit([]).status, 'block')
  assert.equal(audit(Array(10).fill(shot)).status, 'pass')
  assert.equal(audit(Array(11).fill(shot)).status, 'block')
  assert.equal(audit([{ ...shot, format: 'GIF' }]).status, 'block')
  const compressed = audit([shot, { ...shot, width: 588, height: 1280 }])
  assert.equal(compressed.status, 'block')
  assert.match(compressed.detail, /Image 2.*resized/)
  assert.equal(audit([{ ...shot, error: 'Decode failed.' }]).status, 'block')
})

test('requires individual content review, keeps optional ordering advice separate', () => {
  for (const missing of ['role', 'safe', 'accurate']) {
    assert.equal(audit([shot, { ...shot, [missing]: undefined }]).status, 'verify')
  }
  for (const role of ['splash', 'outside']) assert.equal(audit([{ ...shot, role }]).status, 'block')
  const support = { ...shot, role: 'support' }
  assert.match(audit([support, shot]).advice.join(' '), /image 2/)
  assert.deepEqual(audit([shot, support]).advice, [])
  const repeated = { ...shot, preview: 'same' }
  assert.match(audit([repeated, repeated]).advice.join(' '), /repeats/)
})
