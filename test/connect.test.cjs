'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { generateKeyPairSync, verify } = require('node:crypto')
const { getReport, formatReport } = require('../src/connect.cjs')
const { parseSnapshot, plan } = require('../src/guide.js')

const target = { versionId: 'v-123' }
const secret = 'PRIVATE_DATA_MUST_NOT_LEAVE_THE_CLIENT'
const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'review-kit-'))
const keyPath = path.join(tmp, 'temporary.p8')
fs.writeFileSync(keyPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
test.after(() => {
  fs.unlinkSync(keyPath)
  fs.rmdirSync(tmp)
})
const env = { ASC_KEY_ID: 'TESTKEY', ASC_ISSUER_ID: 'test-issuer', ASC_PRIVATE_KEY_PATH: keyPath }

function sample() {
  const build = { type: 'builds', id: 'b-456' }
  const contact = { type: 'appStoreReviewDetails', id: 'd-789' }
  return [
    {
      data: {
        type: 'appStoreVersions', id: target.versionId,
        attributes: { platform: 'IOS', versionString: '1.3.4', appVersionState: 'IN_REVIEW', copyright: secret },
        relationships: { build: { data: build }, appStoreReviewDetail: { data: contact } }
      },
      included: [
        { ...build, attributes: { version: '21', processingState: 'VALID' } },
        { ...contact, attributes: {
          contactFirstName: secret, contactLastName: secret, contactEmail: secret, contactPhone: secret,
          demoAccountPassword: secret
        } }
      ]
    },
    { data: [{ id: 'en-12', attributes: { locale: 'en-US', description: secret, keywords: secret, supportUrl: secret } }] },
    {
      data: [{ type: 'appScreenshotSets', id: 's-1' }],
      included: [{ type: 'appScreenshots', attributes: { assetDeliveryState: { state: 'COMPLETE' } } }]
    }
  ]
}

function run(data, options = target, requests = []) {
  return getReport(options, { env, fetch: async (url, init) => {
    requests.push({ url: new URL(url), ...init })
    const next = data[requests.length - 1]
    return next instanceof Response ? next : Response.json(next)
  } })
}

const status = (report, field) => report.checks.find(c => c.field === field)?.status
const decode = value => JSON.parse(Buffer.from(value, 'base64url'))

test('scopes each signed GET to a single Apple endpoint and reports no posted content', async () => {
  const requests = []
  const report = await run(sample(), target, requests)
  assert.equal(report.kind, 'app-review-kit/connect-v1')
  assert.equal(report.version, '1.3.4')
  assert.equal(report.state, 'IN_REVIEW')
  assert.equal(report.build, '21')
  assert.equal(report.locale, 'en-US')
  assert.equal(report.checks.length, 7)
  assert.ok(report.checks.every(c => c.status === 'pass'))
  const text = JSON.stringify(report) + formatReport(report)
  for (const value of [secret, keyPath, env.ASC_ISSUER_ID, env.ASC_KEY_ID, 'Bearer ', 'v-123', 'b-456']) {
    assert.ok(!text.includes(value))
  }
  assert.deepEqual(requests.map(r => r.url.pathname), [
    '/v1/appStoreVersions/v-123',
    '/v1/appStoreVersions/v-123/appStoreVersionLocalizations',
    '/v1/appStoreVersionLocalizations/en-12/appScreenshotSets'
  ])
  for (const { method, url, headers, redirect, signal } of requests) {
    assert.equal(method, 'GET')
    assert.equal(url.origin, 'https://api.appstoreconnect.apple.com')
    assert.equal(redirect, 'error')
    assert.ok(signal instanceof AbortSignal)
    assert.doesNotMatch(url.search, /demoAccount|notes|fileName|uploadOperations/)
    const [header, body, signature] = headers.Authorization.replace(/^Bearer /, '').split('.')
    assert.deepEqual(decode(header), { alg: 'ES256', kid: 'TESTKEY', typ: 'JWT' })
    const claims = decode(body)
    assert.equal(claims.iss, 'test-issuer')
    assert.equal(claims.aud, 'appstoreconnect-v1')
    assert.equal(claims.exp - claims.iat, 120)
    assert.deepEqual(claims.scope, ['GET ' + url.pathname + url.search])
    assert.ok(verify('sha256', Buffer.from(header + '.' + body),
      { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')))
  }
})

test('matches the requested iOS version and locale and reports missing fields', async () => {
  const data = sample()
  data[0].data.relationships.build.data = null
  data[0].included[1].attributes.contactPhone = null
  data[0].data.attributes.copyright = ' '
  data[0].data.attributes.appVersionState = 'PREPARE_FOR_SUBMISSION'
  data[0].data = [data[0].data]
  data[1].data[0].attributes = { locale: 'zh-Hans', description: '', keywords: '  ', supportUrl: null }
  data[2].included[0].attributes.assetDeliveryState.state = 'FAILED'
  const requests = []
  const report = await run(data, { appId: '4567', version: '1.3.4', locale: 'zh-Hans' }, requests)
  const snapshot = parseSnapshot(JSON.parse(JSON.stringify(report)))
  assert.deepEqual(snapshot, report)
  assert.equal(plan({ version: '1.3.4' }, { snapshot }).title, 'Selected build')
  assert.equal(requests[0].url.pathname, '/v1/apps/4567/appStoreVersions')
  assert.equal(requests[0].url.searchParams.get('filter[platform]'), 'IOS')
  assert.equal(requests[0].url.searchParams.get('filter[versionString]'), '1.3.4')
  assert.equal(requests[1].url.searchParams.get('filter[locale]'), 'zh-Hans')
  assert.equal(report.build, '')
  assert.ok(report.checks.every(c => c.status === 'block'))
  assert.match(formatReport(report), /Choose a processed build/)
})

test('missing fields, unresolved relationships and inherited screenshot possibilities need verification', async () => {
  const data = sample()
  delete data[0].data.relationships.build
  delete data[0].included[1].attributes.contactEmail
  delete data[1].data[0].attributes.keywords
  data[2].included = []
  const report = await run(data)
  for (const field of ['build', 'contact', 'keywords', 'screenshots']) assert.equal(status(report, field), 'verify')
  assert.equal(status(report, 'description'), 'pass')
})

test('failed and processing builds are distinct from denied screenshot access', async () => {
  for (const [state, expected] of [['FAILED', 'block'], ['INVALID', 'block'], ['PROCESSING', 'verify']]) {
    const data = sample()
    data[0].included[0].attributes.processingState = state
    data[2] = new Response(secret, { status: 403 })
    const report = await run(data)
    assert.equal(status(report, 'build'), expected)
    assert.equal(status(report, 'screenshots'), 'verify')
  }
})

test('an unavailable or ambiguous locale cannot select another listing or follow a next link', async () => {
  for (const locale of [
    { data: [] }, { data: [{ attributes: { locale: 'fr-FR' } }] },
    { ...sample()[1], links: { next: 'https://example.test/?key=' + secret } },
    new Response(secret, { status: 403 })
  ]) {
    const requests = []
    const report = await run([sample()[0], locale], target, requests)
    assert.equal(requests.length, 2)
    assert.equal(status(report, 'description'), undefined)
    assert.equal(report.checks.at(-1).status, 'verify')
    assert.ok(!JSON.stringify(report).includes(secret))
  }
})

test('rejects ambiguous versions, other platforms and untrusted resource identifiers', async () => {
  for (const bad of [{ id: 'bad/path' }, { id: 'other' }, { attributes: { platform: 'MAC_OS' } }]) {
    const data = sample()
    Object.assign(data[0].data, bad)
    await assert.rejects(run(data), /matching iOS version/)
  }
  const data = sample()
  data[0].data = [data[0].data, data[0].data]
  await assert.rejects(run(data, { appId: '123', version: '1.3.4' }), /matching iOS version/)
  const badLocale = sample()
  badLocale[1].data[0].id = '../../unexpected'
  const calls = []
  assert.equal(status(await run(badLocale, target, calls), 'screenshots'), 'verify')
  assert.equal(calls.length, 2)
})

test('rejects invalid selectors or missing keys before any network request', async () => {
  let calls = 0
  const fetch = () => { calls++ }
  for (const options of [{}, { versionId: '//example.test' }, { ...target, locale: 'en-US&other=foo' },
    { ...target, version: '1.2' }, { appId: 'app', version: '1.2' }, { appId: '123', version: '1.0?foo' }]) {
    await assert.rejects(getReport(options, { env, fetch }), /Use /)
  }
  await assert.rejects(getReport(target, { env: {}, fetch }), /ASC_KEY_ID/)
  await assert.rejects(getReport(target, {
    env: { ...env, ASC_PRIVATE_KEY_PATH: '//example.test/key.p8' }, fetch
  }), /absolute path/)
  assert.equal(calls, 0)
})

test('never echoes private Apple bodies, fetch errors or malformed responses', async () => {
  for (const code of [401, 403, 404, 429, 500]) {
    await assert.rejects(run([new Response(secret, { status: code })]),
      e => e.message.includes(String(code)) && !e.message.includes(secret))
  }
  await assert.rejects(run([new Response(secret)]), /unreadable response/)
  await assert.rejects(getReport(target, { env, fetch() { throw new Error(secret) } }),
    e => e.message.includes('securely') && !e.message.includes(secret))
})
