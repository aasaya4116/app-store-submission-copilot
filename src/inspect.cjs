'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MAX_BYTES = 1024 * 1024;
const configOverrides = ['js', 'ts', 'cjs', 'mjs', 'cts', 'mts', 'json'];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function projectRoot(directory) {
  try {
    if (typeof directory !== 'string' || !directory.trim()) throw new Error();
    const root = path.resolve(directory);
    if (process.platform === 'win32' && root.startsWith('\\\\')) throw new Error();
    if (!fs.lstatSync(root).isDirectory()) throw new Error();
    return fs.realpathSync.native(root);
  } catch {
    throw new Error('Choose a readable local project directory, not a link.');
  }
}

// Open only fixed config files. Bound reads even if a file grows after lstat.
// Never propagate OS errors or JSON parser excerpts, which can include private data.
function readConfig(root, filename) {
  const file = path.join(root, filename);
  let fd;
  try {
    const entry = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!entry) return undefined;
    if (!entry.isFile() || entry.size > MAX_BYTES) throw new Error();
    const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
    fd = fs.openSync(file, O_RDONLY | (O_NOFOLLOW || 0) | (O_NONBLOCK || 0));
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || entry.dev !== opened.dev || entry.ino !== opened.ino) throw new Error();
    const buffer = Buffer.alloc(entry.size + 1);
    let length = 0;
    while (length < buffer.length) {
      const count = fs.readSync(fd, buffer, length, buffer.length - length, null);
      if (!count) break;
      length += count;
    }
    if (length !== entry.size) throw new Error();
    const config = JSON.parse(buffer.toString('utf8', 0, length).replace(/^\uFEFF/, ''));
    if (!object(config)) throw new Error();
    return config;
  } catch {
    throw new Error(`Cannot inspect ${filename}. Use a regular, readable JSON object file of at most 1 MiB, without links.`);
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function hasOverrides(root) {
  try {
    // Check for alternate config by name only. Never import or run project code.
    return configOverrides.some(ext => fs.lstatSync(path.join(root, 'app.config.' + ext), { throwIfNoEntry: false }));
  } catch {
    return true;
  }
}

function numericVersion(value) {
  return typeof value === 'string' && value.length <= 500 && /^\d+(?:\.\d+){0,2}$/.test(value);
}

function inspect(projectDir) {
  const root = projectRoot(projectDir);
  const app = readConfig(root, 'app.json');
  const eas = readConfig(root, 'eas.json');
  const pkg = readConfig(root, 'package.json');
  const answers = {};
  const observations = [];
  const note = (title, detail) => observations.push({ title, detail });

  const dependencies = object(pkg?.dependencies) ? Object.keys(pkg.dependencies) : [];
  const config = app?.expo ?? (app?.ios || app?.slug ? app : undefined);
  const profile = eas?.build?.production;
  const source = eas?.cli?.appVersionSource;
  const inherited = Boolean(profile?.extends);
  const increment = profile?.ios?.autoIncrement ?? profile?.autoIncrement;
  const remote = source === 'remote';

  if (hasOverrides(root)) {
    note('Alternate Expo configuration', 'An app.config file may change release settings. Enter the name, version and build from the finished archive. No project code was run.');
  } else if (!object(config)) {
    note('No static Expo settings', 'Choose the mobile app folder or enter the release details manually. Package metadata may differ from the iOS app.');
  } else {
    const ios = config.ios;
    const name = typeof config.name === 'string' ? config.name.trim() : '';
    if (name && name.length <= 500 && !/[\u0000-\u001f\u007f]|\$\{/.test(name)) answers.name = name;
    if (numericVersion(config.version) && !inherited && increment !== 'version') answers.version = config.version;
    if ((!eas || source === 'local') && !inherited && !increment && numericVersion(ios?.buildNumber)) {
      answers.build = ios.buildNumber;
    }
    if (!ios?.bundleIdentifier) {
      note('Bundle identifier', 'The static settings do not specify an iOS bundle identifier. Compare the signed app with its App Store Connect record.');
    }
    if (ios?.supportsTablet === true) {
      note('iPad layout', 'Test the tablet layout and prepare matching iPad screenshots. Check sign-in, guest access and modal controls in each supported orientation.');
    } else {
      note('Compact layouts', 'Check the smallest supported iPhone and iPad compatibility mode if available. Make sure access controls remain reachable when the keyboard is open.');
    }
    if ((object(ios?.infoPlist) && Object.keys(ios.infoPlist).some(key => key.endsWith('UsageDescription'))) ||
        dependencies.some(key => /^expo-(camera|contacts|location|image-picker|media-library|audio|tracking-transparency)$/.test(key))) {
      note('Permission prompts', 'Review the actual permission descriptions in the built app. Test both allowing and declining each prompt on a fresh install.');
    }
  }

  if (remote) {
    note('Remote build numbering', 'EAS manages the build number remotely. Use the processed build shown in App Store Connect, even if a local number appears in the project.');
  } else if (eas && (source !== 'local' || inherited || increment)) {
    note('Check the release number', 'Version settings may be inherited, incremented or managed remotely. Confirm the version and build on the uploaded binary.');
  }
  if (profile?.developmentClient || profile?.ios?.simulator || profile?.distribution === 'internal') {
    note('Check distribution', 'The production profile includes a development, simulator or internal distribution setting. Confirm the intended profile produces a signed App Store archive.');
  }
  if (dependencies.some(key => /^(?:@sentry\/|@react-native-firebase\/|@segment\/|@amplitude\/|firebase$|posthog-react-native$|react-native-(?:google-mobile-ads|appsflyer|fbsdk-next)$)/.test(key))) {
    note('Third-party data practices', 'A declared SDK may handle diagnostics, analytics or other data. Compare actual release behavior with App Privacy answers, applicable privacy manifests and your policy. A dependency alone does not establish tracking.');
  }
  note('Verify the release build', 'Check the archive’s Xcode and SDK versions against current Apple upload requirements. Test the installed release with production services and sign-in settings. Local configuration alone cannot verify these.');
  return { answers, observations };
}

module.exports = { inspect };
