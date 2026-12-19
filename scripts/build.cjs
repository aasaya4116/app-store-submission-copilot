'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { Script } = require('node:vm')
const { parse } = require('../src/review.js')

const root = path.join(__dirname, '..')
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n')
const example = parse(JSON.parse(read('examples/fieldnote.json')))
const bundle = [
  read('src/review.js'),
  read('src/guide.js'),
  read('src/listing.js'),
  read('src/decoder.js'),
  read('src/screenshots.js'),
  'ReviewKit.example = ' + JSON.stringify(example).replace(/</g, '\\u003c') + ';',
  read('web/screenshots.js'),
  read('web/tools.js'),
  read('web/app.js')
].join('\n;\n')
new Script(bundle)
if (/<\/script/i.test(bundle)) throw new Error('Unexpected script end in bundle.')
const page = read('web/index.html')
for (const marker of ['<!-- STYLES -->', '<!-- SCRIPTS -->']) {
  if (page.split(marker).length !== 2) throw new Error('Missing or duplicate template marker.')
}
const html = page
  .replace('<!-- STYLES -->', () => '<style>\n' +
    ['web/styles.css', 'web/tools.css', 'web/screenshots.css'].map(read).join('\n') + '</style>')
  .replace('<!-- SCRIPTS -->', () => '<script>\n' + bundle + '</script>')
const file = 'app-review-kit.html'
if (process.argv.includes('--check')) {
  if (read(file) !== html) throw new Error('Run npm run build to update the portable HTML file.')
  console.log('The portable HTML matches the sources.')
} else {
  fs.writeFileSync(path.join(root, file), html)
  console.log('Open ' + file + ' in a browser. No server required.')
}
