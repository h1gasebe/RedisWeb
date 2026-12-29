import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {root, print} from './io.mjs'

const skill = fileURLToPath(new URL('../', import.meta.url))
const names = ['motion', 'interactions', 'scene', 'shaders', 'audio']
const usage = 'node kit.mjs <relative-directory> <' + names.join(',') + '> [--dry-run]'

function destination(input) {
  const parts = input.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/$/, '').split('/')
  for (const part of parts) {
    if (!part || part === '.' || part === '..' || /[:\0]|[. ]$/.test(part) ||
        /^(\.git|\.agents|\.codex|node_modules|\.redisweb)$/i.test(part)) {
      throw Error('Expected a project-relative source directory')
    }
  }
  let dir = root
  for (const part of parts) {
    dir = path.join(dir, part)
    const st = fs.lstatSync(dir, {throwIfNoEntry:false})
    if (st && (st.isSymbolicLink() || !st.isDirectory())) {
      throw Error('Expected an ordinary directory at ' + path.relative(root, dir))
    }
  }
  const rel = path.relative(skill, dir)
  if (!rel || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep))) {
    throw Error('Choose a project directory outside the skill')
  }
  return dir
}

function collect(requested) {
  const sources = new Map()
  const npm = new Set()
  // Follow the bundled modules' static imports without evaluating any browser code.
  function visit(name) {
    if (!names.includes(name)) throw Error('Unknown module. Use ' + names.join(', '))
    const file = name + '.mjs'
    if (sources.has(file)) return
    const data = fs.readFileSync(path.join(skill, 'assets', file))
    sources.set(file, data)
    for (const [,spec] of data.toString('utf8').matchAll(/^import\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/gm)) {
      if (spec.startsWith('./') && spec.endsWith('.mjs')) visit(spec.slice(2, -4))
      else if (spec === 'three') npm.add(spec)
      else throw Error('Unsupported runtime import in ' + file)
    }
  }
  for (const name of requested) visit(name)
  sources.set('LICENSE', fs.readFileSync(path.join(skill, 'LICENSE')))
  return {sources, npm:[...npm]}
}

function main([target, list, option, ...extra]) {
  if (!target || !list || (option !== undefined && option !== '--dry-run') || extra.length) throw Error(usage)
  const dryRun = option === '--dry-run'
  const dir = destination(target)
  const requested = [...new Set(list.split(','))]
  const {sources, npm} = collect(requested)
  const files = []
  for (const [file, data] of sources) {
    const out = path.join(dir, file)
    const relative = path.relative(root, out).split(path.sep).join('/')
    const st = fs.lstatSync(out, {throwIfNoEntry:false})
    if (st && (!st.isFile() || st.isSymbolicLink() || st.size !== data.length || !fs.readFileSync(out).equals(data))) {
      throw Error('Conflict at ' + relative + '. Choose another directory or merge manually.')
    }
    files.push({path:relative, status:st ? 'unchanged' : 'planned'})
  }
  if (!dryRun) {
    fs.mkdirSync(dir, {recursive:true})
    for (const file of files) {
      if (file.status === 'unchanged') continue
      const name = path.basename(file.path)
      fs.writeFileSync(path.join(dir, name), sources.get(name), {flag:'wx'})
      file.status = 'created'
    }
  }
  print({dryRun, requested, files, npm})
}

try {
  main(process.argv.slice(2))
} catch (error) {
  console.error(JSON.stringify({error:error.message}))
  process.exitCode = 1
}
