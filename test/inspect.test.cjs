'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { inspect } = require('../src/inspect.cjs');

const expo = {
  name: 'Paper Atlas',
  version: '2.1.0',
  ios: { buildNumber: '17', bundleIdentifier: 'org.example.paperatlas' }
};

function fixture(t, files = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'review-kit-fixture-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(root, name), typeof content === 'string' ? content : JSON.stringify(content));
  }
  return root;
}

test('extracts only public app fields and gives relevant manual checks', t => {
  const root = fixture(t, {
    'app.json': { expo: { ...expo, extra: { key: 'private-canary' } } },
    'eas.json': { cli: { appVersionSource: 'local' } },
    'package.json': { dependencies: { '@sentry/react-native': 'private-canary', 'expo-camera': '*' } },
    '.env': 'private-canary'
  });
  const report = inspect(root);
  assert.deepEqual(report.answers, { name: expo.name, version: expo.version, build: '17' });
  assert.doesNotMatch(JSON.stringify(report), /private-canary|org\.example/);
  assert.doesNotMatch(JSON.stringify(report.observations), /review-kit-fixture-|Paper Atlas/);
  assert.deepEqual(report.observations.map(item => item.title), [
    'Compact layouts', 'Permission prompts', 'Third-party data practices', 'Verify the release build'
  ]);
});

test('suppresses stale local build numbers under remote versioning', t => {
  const root = fixture(t, {
    'app.json': { expo },
    'eas.json': { cli: { appVersionSource: 'remote' }, build: { production: { autoIncrement: true } } }
  });
  const { answers, observations } = inspect(root);
  assert.deepEqual(answers, { name: expo.name, version: expo.version });
  assert.ok(observations.some(item => item.title === 'Remote build numbering'));
  assert.doesNotMatch(JSON.stringify(observations), /17/);
});

test('accounts for inherited, automatic and unknown versioning', t => {
  for (const profile of [{ extends: 'base' }, { ios: { autoIncrement: 'version' } }]) {
    const root = fixture(t, {
      'app.json': { expo },
      'eas.json': { cli: { appVersionSource: 'local' }, build: { production: profile } }
    });
    assert.deepEqual(inspect(root).answers, { name: expo.name });
  }
  assert.equal(inspect(fixture(t, { 'app.json': { expo }, 'eas.json': {} })).answers.build, undefined);
});

test('treats dynamic config and missing metadata as unknown, without executing code', t => {
  const dynamic = fixture(t, {
    'app.json': { expo },
    'app.config.js': 'throw new Error("Project code ran")',
    'package.json': { name: 'private-canary', version: '9.0.0' }
  });
  assert.deepEqual(inspect(dynamic).answers, {});
  assert.match(inspect(dynamic).observations[0].title, /Alternate/);
  const missing = fixture(t, { 'package.json': { name: 'private-canary', version: '9.0.0' } });
  assert.deepEqual(inspect(missing).answers, {});
  assert.match(inspect(missing).observations[0].title, /No static/);
});

test('suggests tablet and distribution checks without accepting placeholder fields', t => {
  const root = fixture(t, {
    'app.json': { name: 'x'.repeat(501), version: 'v1-dev', ios: { supportsTablet: true, buildNumber: 'unknown' } },
    'eas.json': { cli: { appVersionSource: 'local' }, build: { production: { ios: { simulator: true } } } }
  });
  const { answers, observations } = inspect(root);
  assert.deepEqual(answers, {});
  assert.ok(observations.some(item => item.title === 'iPad layout'));
  assert.ok(observations.some(item => item.title === 'Check distribution'));
});

test('fails safely on invalid, oversized and non-regular input', t => {
  const missing = path.join(fixture(t), 'private-canary');
  assert.throws(() => inspect(missing), /^Error: Choose a readable local project directory/);
  for (const data of ['{"private-canary": ???}', 'null', '[]', ' '.repeat(1024 * 1024) + '{}']) {
    const root = fixture(t, { 'app.json': data });
    assert.throws(() => inspect(root), error => {
      assert.match(error.message, /^Cannot inspect app\.json/);
      assert.doesNotMatch(error.message, /private-canary|review-kit-fixture-/);
      return true;
    });
  }
  const root = fixture(t);
  fs.mkdirSync(path.join(root, 'eas.json'));
  assert.throws(() => inspect(root), /Cannot inspect eas\.json/);
});

test('rejects a linked directory and linked config pointing outside the selected project', t => {
  const root = fixture(t);
  const outside = fixture(t, { 'app.json': { expo } });
  const link = path.join(root, 'project');
  const file = path.join(fs.realpathSync.native(root), 'app.json');
  try {
    fs.symlinkSync(outside, link, 'junction');
  } catch (error) {
    if (process.platform !== 'win32' || error.code !== 'EPERM') throw error;
    // Some sandboxes prohibit creating even test junctions. Simulate link
    // metadata there and assert the inspector rejects it before opening files.
    const lstat = fs.lstatSync;
    const linkMetadata = { isDirectory: () => false, isFile: () => false };
    t.mock.method(fs, 'lstatSync', (target, opts) =>
      target === link || target === file ? linkMetadata : lstat(target, opts));
    assert.throws(() => inspect(link), /Choose a readable local project/);
    assert.throws(() => inspect(root), /Cannot inspect app\.json/);
    return;
  }
  assert.throws(() => inspect(link), /Choose a readable local project/);
  try {
    fs.symlinkSync(path.join(outside, 'app.json'), file, 'file');
  } catch (error) {
    // Non-elevated Windows hosts may allow junctions but disallow file links.
    if (process.platform !== 'win32' || error.code !== 'EPERM') throw error;
    fs.symlinkSync(outside, file, 'junction');
  }
  assert.throws(() => inspect(root), /Cannot inspect app\.json/);
});
