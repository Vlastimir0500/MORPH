// Collect the licence texts of everything that ships in the bundle: node scripts/licenses.mjs
import {readFileSync, readdirSync, writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const shipped = ['react', 'react-dom', 'scheduler', 'three', 'katex', 'lucide-react',
  '@fontsource/inter', '@fontsource/instrument-serif', '@fontsource/ibm-plex-mono']
const out = shipped.map(name => {
  const dir = `${root}/node_modules/${name}`
  const {version, license} = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'))
  const file = readdirSync(dir).find(f => /^licen[cs]e/i.test(f))
  if (!file) throw new Error('no licence file in ' + name)
  return `${'='.repeat(78)}\n${name} ${version} (${license})\n${'='.repeat(78)}\n\n${readFileSync(`${dir}/${file}`, 'utf8').replace(/\r/g, '').trim()}\n`
})
writeFileSync(`${root}/public/third-party-licenses.txt`, 'Third-party software and fonts in the MORPH website\n\n' + out.join('\n'))
