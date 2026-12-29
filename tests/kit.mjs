import test from 'node:test'
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath, pathToFileURL} from 'node:url'
import path from 'node:path'
import {tmpdir} from 'node:os'
import fs from 'node:fs/promises'

const skill = fileURLToPath(new URL('../skills/redisweb/', import.meta.url))
const exec = promisify(execFile)
async function setup(t) {
  const tmp = await fs.mkdtemp(path.join(tmpdir(), 'redisweb-kit-'))
  t.after(() => fs.rm(tmp, {recursive:true, force:true}))
  const cwd = path.join(tmp, 'project')
  await fs.mkdir(cwd)
  async function run(...args) {
    const {stdout} = await exec(process.execPath, [path.join(skill, 'scripts', 'kit.mjs'), ...args], {cwd})
    return JSON.parse(stdout)
  }
  return {tmp, cwd, run}
}

test('dry run predicts dependency closure, then installs only requested files and dependencies', async t => {
  const {cwd, run} = await setup(t)
  const dir = 'src/my modules'
  const names = 'scene,audio,shaders,scene'
  const plan = await run(dir, names, '--dry-run')
  assert.deepEqual(await fs.readdir(cwd), [])
  assert.deepEqual(plan.npm, ['three'])
  assert.ok(plan.dryRun && plan.files.every(f => f.status === 'planned'))
  const report = await run(dir, names)
  assert.deepEqual(report.files.map(f => f.path), plan.files.map(f => f.path))
  assert.ok(!report.dryRun && report.files.every(f => f.status === 'created'))
  const actual = await fs.readdir(path.join(cwd, dir))
  assert.deepEqual(actual.sort(), ['LICENSE', 'audio.mjs', 'motion.mjs', 'scene.mjs', 'shaders.mjs'])
  for (const file of actual) {
    const original = path.join(skill, file === 'LICENSE' ? '' : 'assets', file)
    assert.deepEqual(await fs.readFile(path.join(cwd, dir, file)), await fs.readFile(original))
  }
  const repeat = await run(dir, names)
  assert.ok(repeat.files.every(f => f.status === 'unchanged'))
  const next = await run(dir, 'interactions')
  assert.deepEqual(next.npm, [])
  assert.deepEqual(next.files.filter(f => f.status === 'created').map(f => f.path), [dir + '/interactions.mjs'])
  const loaded = await import(pathToFileURL(path.join(cwd, dir, 'interactions.mjs')))
  assert.equal(typeof loaded.dragTurn, 'function')
})

test('conflicts including license edits fail before any file is copied', async t => {
  const {cwd, run} = await setup(t)
  const dir = path.join(cwd, 'client')
  await fs.mkdir(dir)
  await fs.writeFile(path.join(dir, 'LICENSE'), 'Project license')
  await assert.rejects(run('client', 'motion,audio'), /Conflict at client\/LICENSE/)
  assert.deepEqual(await fs.readdir(dir), ['LICENSE'])
  assert.equal(await fs.readFile(path.join(dir, 'LICENSE'), 'utf8'), 'Project license')
})

test('rejects invalid module selections, escaped paths, junctions and linked files', async t => {
  const {tmp, cwd, run} = await setup(t)
  for (const args of [
    ['dst', 'scene,,motion'], ['dst', 'audio, shaders'], ['dst', 'motion', '--force'],
    ['dst', '../scene'], ['../unsafe', 'audio'], ['src/../../unsafe', 'audio'],
    [path.join(tmp, 'abs'), 'scene'], ['C:\\unsafe', 'motion'], ['.git/hooks', 'audio']
  ]) await assert.rejects(run(...args), e => e.code === 1 && !!JSON.parse(e.stderr).error)
  assert.deepEqual(await fs.readdir(cwd), [])
  const external = path.join(tmp, 'external')
  await fs.mkdir(external)
  const linkType = process.platform === 'win32' ? 'junction' : 'dir'
  await fs.symlink(external, path.join(cwd, 'linked'), linkType)
  await assert.rejects(run('linked/sub', 'interactions'), /ordinary directory/)
  assert.deepEqual(await fs.readdir(external), [])
  const dir = path.join(cwd, 'destination')
  await fs.mkdir(dir)
  await fs.symlink(external, path.join(dir, 'motion.mjs'), linkType)
  await assert.rejects(run('destination', 'interactions'), /Conflict/)
  assert.deepEqual(await fs.readdir(dir), ['motion.mjs'])
})
