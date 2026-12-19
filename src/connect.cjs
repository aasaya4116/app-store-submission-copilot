'use strict'

// Node only. The HTML receives the small report, never this client or a key.
const fs = require('node:fs')
const path = require('node:path')
const { createPrivateKey, sign } = require('node:crypto')

const id = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/.test(value)
const numericVersion = value => typeof value === 'string' && /^\d{1,10}(\.\d{1,10}){0,2}$/.test(value)
const present = value => typeof value === 'string' && value.trim().length > 0
const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url')

function teamSigner(env) {
  const { ASC_KEY_ID: kid, ASC_ISSUER_ID: iss, ASC_PRIVATE_KEY_PATH: file } = env
  if (!id(kid) || !id(iss) || !file) {
    throw new Error('Set ASC_KEY_ID, ASC_ISSUER_ID and ASC_PRIVATE_KEY_PATH for a team key. See docs/connect.md.')
  }
  let key
  try {
    if (!path.isAbsolute(file) || /^[/\\]{2}/.test(file)) throw new Error()
    const stat = fs.lstatSync(file)
    if (!stat.isFile() || stat.size > 16384) throw new Error()
    key = createPrivateKey(fs.readFileSync(file))
    if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') throw new Error()
  } catch {
    throw new Error('ASC_PRIVATE_KEY_PATH must point to a local App Store Connect team .p8 file. Use an absolute path.')
  }
  const header = encode({ alg: 'ES256', kid, typ: 'JWT' })
  return route => {
    const iat = Math.floor(Date.now() / 1000)
    const payload = encode({ iss, iat, exp: iat + 120, aud: 'appstoreconnect-v1', scope: ['GET ' + route] })
    const input = header + '.' + payload
    const signature = sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' })
    return input + '.' + signature.toString('base64url')
  }
}

function appleGet(env, request) {
  const token = teamSigner(env)
  // Only fixed resource paths with allowlisted selectors. Never follow a link
  // from a response, redirect, or user input with an Authorization header.
  return async (route, optional = false) => {
    let response
    try {
      response = await request('https://api.appstoreconnect.apple.com/v1/' + route, {
        method: 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { Accept: 'application/json', Authorization: 'Bearer ' + token('/v1/' + route) }
      })
    } catch {
      throw new Error('Unable to reach App Store Connect securely. Check your network and try again.')
    }
    if (optional && [403, 404].includes(response.status)) return null
    if (!response.ok) {
      const advice = {
        401: 'Check the team key, issuer ID and system clock.',
        403: 'Check the key’s role and access to the app.',
        404: 'Check the app or version ID and team.',
        429: 'Request limit reached. Try again later.'
      }
      throw new Error('App Store Connect returned HTTP ' + response.status + '. ' +
        (advice[response.status] || 'Check the app, version and locale, then try again.'))
    }
    try {
      const result = await response.json()
      if (!result?.data) throw new Error()
      return result
    } catch {
      throw new Error('App Store Connect returned an unreadable response. Retry the check.')
    }
  }
}

const contacts = ['contactFirstName', 'contactLastName', 'contactPhone', 'contactEmail']

function versionRoute({ versionId, appId, version }) {
  const fields = 'include=build,appStoreReviewDetail' +
    '&fields[appStoreVersions]=platform,versionString,appVersionState,copyright,build,appStoreReviewDetail' +
    '&fields[builds]=version,processingState&fields[appStoreReviewDetails]=' + contacts.join(',')
  if (id(versionId) && appId == null && version == null) return 'appStoreVersions/' + versionId + '?' + fields
  if (versionId == null && typeof appId === 'string' && /^\d{1,20}$/.test(appId) && numericVersion(version)) {
    return 'apps/' + appId + '/appStoreVersions?filter[platform]=IOS&filter[versionString]=' + version + '&' + fields
  }
  throw new Error('Use --version-id ID or a numeric --app-id with --version 1.2.3.')
}

function related(response, version, field, type) {
  const ref = version.relationships?.[field]?.data
  // A null relationship means none was selected. Missing data is inconclusive.
  if (ref === null) return null
  if (ref?.type !== type || !id(ref.id) || !Array.isArray(response.included)) return undefined
  return response.included.find(item => item?.type === type && item.id === ref.id)?.attributes
}

function checkVersion(report, result, version, add) {
  const build = related(result, version, 'build', 'builds')
  if (numericVersion(build?.version)) report.build = build.version
  if (build === null) add('build', 'Selected build', 'block', 'Choose a processed build on the iOS version page.')
  else if (['INVALID', 'FAILED'].includes(build?.processingState)) {
    add('build', 'Selected build', 'block', 'Processing failed. Review the build issues and select a valid upload.')
  } else if (build?.processingState === 'VALID' && report.build) {
    add('build', 'Selected build', 'pass', 'Processing succeeded. Match this build to your device tests.')
  } else add('build', 'Selected build', 'verify', 'Confirm that the selected build has finished processing.')

  const review = related(result, version, 'appStoreReviewDetail', 'appStoreReviewDetails')
  if (review === null || contacts.some(key => review && Object.hasOwn(review, key) && !present(review[key]))) {
    add('contact', 'Review contact', 'block', 'Enter the first and last name, email and phone under App Review Information.')
  } else if (contacts.every(key => present(review?.[key]))) {
    add('contact', 'Review contact', 'pass', 'All contact fields are filled. Confirm someone can respond.')
  } else add('contact', 'Review contact', 'verify', 'Check App Review Information. Apple did not return every field.')

  checkText(add, version.attributes, 'copyright', '', 'Copyright', 'Add the year and rights holder to this version.')
}

function checkText(add, values, key, field, title, action) {
  if (!values || !Object.hasOwn(values, key)) add(field, title, 'verify', 'Check this field in App Store Connect. Apple omitted it.')
  else if (!present(values[key])) add(field, title, 'block', action)
  else add(field, title, 'pass', 'Field populated. Check accuracy before submitting.')
}

async function checkListing(get, versionId, locale, add) {
  const response = await get('appStoreVersions/' + versionId + '/appStoreVersionLocalizations?filter[locale]=' +
    locale + '&fields[appStoreVersionLocalizations]=locale,description,keywords,supportUrl', true)
  const rows = response?.data
  if (!Array.isArray(rows) || rows.length !== 1 || rows[0]?.attributes?.locale !== locale || response.links?.next) {
    add('', 'Store localization', 'verify', 'Confirm the locale on the iOS version page. No unique matching localization was available.')
    return
  }
  const { attributes, id: localizationId } = rows[0]
  checkText(add, attributes, 'description', 'description', 'Description', 'Add the localized product description.')
  checkText(add, attributes, 'keywords', 'keywords', 'Keywords', 'Enter localized, comma-separated search terms.')
  checkText(add, attributes, 'supportUrl', 'supportUrl', 'Support URL', 'Add the full public support URL.')

  const sets = id(localizationId) && await get('appStoreVersionLocalizations/' + localizationId +
    '/appScreenshotSets?include=appScreenshots&fields[appScreenshotSets]=appScreenshots' +
    '&fields[appScreenshots]=assetDeliveryState&limit=200&limit[appScreenshots]=50', true)
  const shots = Array.isArray(sets?.included) ? sets.included.filter(a => a?.type === 'appScreenshots') : []
  const states = shots.map(shot => shot.attributes?.assetDeliveryState?.state)
  if (states.includes('FAILED')) {
    add('screenshots', 'Screenshot uploads', 'block', 'An upload failed. Replace the failed image in Media Manager.')
  } else if (states.length && states.every(s => s === 'COMPLETE') && !sets.links?.next) {
    add('screenshots', 'Screenshot uploads', 'pass', states.length + ' processed. Confirm device coverage, order and content.')
  } else {
    add('screenshots', 'Screenshot uploads', 'verify', 'Check uploads and any inherited primary-language screenshots in Media Manager.')
  }
}

async function getReport(options, { env = process.env, fetch = globalThis.fetch } = {}) {
  const { locale = 'en-US' } = options
  if (typeof locale !== 'string' || !/^[a-z]{2,3}(-[a-zA-Z0-9]{2,8}){0,2}$/.test(locale)) {
    throw new Error('Use the exact App Store locale, such as en-US or zh-Hans.')
  }
  const route = versionRoute(options)
  const get = appleGet(env, fetch)
  const result = await get(route)
  const rows = options.versionId ? [result.data] : result.data
  const version = rows?.[0]
  const attr = version?.attributes
  if (!Array.isArray(rows) || rows.length !== 1 || result.links?.next || !id(version?.id) ||
      version.type !== 'appStoreVersions' || attr?.platform !== 'IOS' || !numericVersion(attr.versionString) ||
      (options.versionId ? version.id !== options.versionId : attr.versionString !== options.version)) {
    throw new Error('Expected one matching iOS version. Verify your team, exact version number and Apple resource IDs.')
  }
  const state = typeof attr.appVersionState === 'string' && /^[A-Z_]{2,64}$/.test(attr.appVersionState)
    ? attr.appVersionState : ''
  const report = { kind: 'app-review-kit/connect-v1', version: attr.versionString, build: '', state, locale, checks: [] }
  const add = (field, title, status, detail) => report.checks.push({ field, title, status, detail })
  checkVersion(report, result, version, add)
  await checkListing(get, version.id, locale, add)
  return report
}

function formatReport(report) {
  return [
    'App Store Connect · iOS ' + report.version + ' · build ' + (report.build || 'unknown') +
      ' · ' + report.locale + ' · ' + (report.state || 'status unknown'),
    ...report.checks.map(c => '[' + c.status + '] ' + c.title + ' — ' + c.detail),
    'Read-only snapshot. Review remaining requirements and the live status in App Store Connect.'
  ].join('\n')
}

module.exports = { getReport, formatReport }
