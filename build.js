// All inputs are local. These modules share one scope after bundling.
import fs from 'node:fs'
const read = (p) => fs.readFileSync(p, 'utf8')
const raw = (p) => fs.readFileSync('assets/' + p).toString('base64')
const source = [
  'shared/model.js',
  'shared/demo.js',
  'web/platform.js',
  'web/phone.js',
  'web/app.js',
]
  .map((p) =>
    read(p)
      .replace(/^import [\s\S]*?from ['"][^'"]+['"];?$/gm, '')
      .replace(/^export /gm, ''),
  )
  .join('\n')
const css = read('web/style.css').replace(/FONT(400|600|800)/g, (_, w) => raw(w + '.woff2'))
const html = read('web/index.html')
  .replace('STYLE_HERE', () => css)
  .replace('CODE_HERE', () => source.replace(/<\/script/gi, '<\\/script'))
  .replace('LOGO_HERE', () => read('assets/mark.svg').replace('width="1024" height="1024"', ''))
  .replace('ICON_HERE', raw('icon.png'))
const license = read('assets/DM-Sans-LICENSE').replaceAll('--', '- -')
fs.writeFileSync('android/app/src/main/assets/index.html', html + '\n<!--\n' + license + '\n-->')
