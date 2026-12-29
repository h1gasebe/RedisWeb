import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const base=fileURLToPath(new URL('../skills/redisweb/',import.meta.url))
const read=file=>fs.readFileSync(path.join(base,file),'utf8')
const catalog=JSON.parse(read('references/catalog.json'))
assert.ok(catalog.length>=220)
for(const field of ['title','url','note']){
  assert.equal(new Set(catalog.map(e=>e[field].trim().toLowerCase())).size,catalog.length)
}
for(const [i,r] of catalog.entries()){
  assert.equal(new URL(r.url).protocol,'https:')
  assert.ok(r.category&&Array.isArray(r.tags)&&r.tags.length&&r.note.length>15)
  assert.ok(['preview','listing','live'].includes(r.evidence))
  if(i<30)assert.equal(r.evidence,'preview')
  if(r.evidence==='listing')assert.equal(new URL(r.source).protocol,'https:')
}
assert.equal(catalog[0].title,'Delassus')
assert.equal(catalog[29].title.toLowerCase(),'canals')
const dirs=fs.readdirSync(base,{recursive:true})
const root=path.resolve(base,'../..')
for(const name of ['README.md','README.ru.md','docs/RELEASE.md','docs/SOURCES.md']){
  const file=path.join(root,name)
  for(const [,target] of fs.readFileSync(file,'utf8').matchAll(/\]\(([^)#]+)\)/g)){
    if(!target.includes(':'))assert.ok(fs.existsSync(path.resolve(path.dirname(file),target)),target)
  }
}
for(const f of dirs){
  assert.ok(!f.includes('__pycache__')&&!f.includes('node_modules')&&!f.includes('.redisweb'))
  if(!f.endsWith('.md'))continue
  for(const [,target] of read(f).matchAll(/\]\(([^)#]+)\)/g)){
    if(!target.includes(':'))assert.ok(fs.existsSync(path.resolve(base,path.dirname(f),target)),target)
  }
}
assert.match(read('SKILL.md'),/^---\r?\nname: redisweb\r?\ndescription: /)
const {version,license}=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'))
const lock=JSON.parse(fs.readFileSync(path.join(root,'package-lock.json'),'utf8'))
assert.equal(license,'MIT')
assert.equal(lock.packages[''].license,license)
assert.match(read('SKILL.md'),/^license: MIT$/m)
assert.equal(read('LICENSE'),fs.readFileSync(path.join(root,'LICENSE'),'utf8'))
assert.match(read('LICENSE'),/^MIT License\r?\n\r?\nCopyright \(c\) \d{4} h1gasebe/)
assert.equal(lock.version,version)
assert.equal(lock.packages[''].version,version)
assert.ok(read('SKILL.md').includes('version: "'+version+'"'))
assert.ok(read('agents/openai.yaml').includes('$redisweb'))
console.log('Verified entry point, references, relative links and',catalog.length,'unique catalog records.')
