import test from 'node:test'
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import fs from 'node:fs/promises'
import {createServer} from 'node:http'
const scripts=fileURLToPath(new URL('../skills/redisweb/scripts/',import.meta.url))
const exec=promisify(execFile)
test('portable installation works in a fresh folder and preserves an existing copy',async t=>{
  const {dir}=await isolated(t)
  const parent=join(dir,'agent skills')
  const installer=fileURLToPath(new URL('../tools/install.mjs',import.meta.url))
  const install=()=>exec(process.execPath,[installer,'--to',parent],{cwd:dir})
  await install()
  const installed=join(parent,'redisweb')
  const content=await fs.readFile(join(installed,'SKILL.md'),'utf8')
  assert.match(content,/name: redisweb/)
  assert.deepEqual(await fs.readFile(join(installed,'LICENSE')),await fs.readFile(new URL('../LICENSE',import.meta.url)))
  const {stdout}=await exec(process.execPath,[join(installed,'scripts','rw.mjs'),'refs','zoom'],{
    cwd:dir,env:{...process.env,REDISWEB_HOME:join(dir,'private')}
  })
  assert.ok(JSON.parse(stdout).top.some(x=>x.tags.includes('zoom')))
  await fs.writeFile(join(installed,'SKILL.md'),'local edit')
  await assert.rejects(install(),err=>err.code===2)
  assert.equal(await fs.readFile(join(installed,'SKILL.md'),'utf8'),'local edit')
})
async function isolated(t){
  const dir=await fs.mkdtemp(join(tmpdir(),'redisweb-check-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  const home=join(dir,'private')
  await fs.mkdir(join(dir,'project'))
  const invoke=async (tool,...args)=>{
    const {stdout}=await exec(process.execPath,[join(scripts,tool+'.mjs'),...args],{cwd:join(dir,'project'),env:{...process.env,REDISWEB_HOME:home},timeout:60000})
    return JSON.parse(stdout)
  }
  return {dir,invoke,rw:(...args)=>invoke('rw',...args),write:(name,value)=>fs.writeFile(join(dir,'project',name),value)}
}
test('recovery, changed approvals, selective memory and local studies',async t=>{
  const {rw,write}=await isolated(t)
  const {workspace}=await rw('doctor')
  assert.ok('project' in (await rw('doctor')).playwright)
  assert.ok((await rw('refs','оптика зум макро товар')).top.some(r=>r.title==='Moooi'))
  assert.equal((await rw('status')).last.length,0)
  await write('hero.css','body{}')
  const {entry}=await rw('freeze','hero','approved by owner','wire scroll','hero.css')
  await write('hero.css','html{}')
  await rw('checkpoint','motion','tested reverse','check pricing')
  const state=await rw('status')
  assert.equal(state.changes[0].name,'hero.css')
  assert.equal(state.last.at(-1).next,'check pricing')
  assert.equal(await fs.readFile(join(workspace,'checkpoints',entry.id,'hero.css'),'utf8'),'body{}')
  await assert.rejects(rw('freeze','x','x','x','hero.css'))
  await rw('unfreeze','hero.css')
  await write('.env.local','example')
  await assert.rejects(rw('checkpoint','x','x','x','.env.local'))
  await assert.rejects(rw('checkpoint','x','x','x','../private/preferences.json'))
  await rw('prefer','project','copy','Текст гарантии')
  await rw('prefer','global','corners','sharp')
  assert.equal((await rw('status')).project.copy,'Текст гарантии')
  await rw('forget','global','corners')
  assert.deepEqual((await rw('status')).global,{})
  await rw('add-ref','Scope','https://example.org/stage','scroll','optics','Check framing','preview')
  assert.equal((await rw('refs','optics')).top[0].title,'Scope')
  const axes='show lens wide open object tight zoom turn reverse pinch'.split(' ')
  await rw('remember',...axes)
  axes[1]='wheel'
  assert.equal((await rw('compare',...axes)).similar[0].same.length,9)
})
test('real logo swatches and revision signal',async t=>{
  const {invoke,write}=await isolated(t)
  for(const [color,changed] of [['#0066cc',false],['#0066cc',false],['#e91e63',true]]){
    await write('mark.svg','<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><rect x="4" y="4" width="42" height="42" fill="'+color+'"/></svg>')
    const result=await invoke('palette','mark.svg')
    assert.equal(result.changed,changed)
    assert.equal(result.colors[0].hex,color)
    assert.ok(result.colors[0].contrast>=4.5)
  }
})
test('local frame inspection and visual regression, without any production host',async t=>{
  const {invoke,dir}=await isolated(t)
  await assert.rejects(invoke('inspect','https://example.org/'),/loopback/)
  const server=createServer((req,res)=>{
    res.setHeader('content-type','text/html')
    res.end('<!doctype html><html lang="en"><title>Fixture</title><body style="margin:0"><main style="height:300vh;background:linear-gradient(black,white)"><a href="/detail?user=x">Item</a></main></body></html>')
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const url='http://127.0.0.1:'+server.address().port
  const report=await invoke('inspect',url,'--region','main','--sizes','360x540','--stops','0,1','--settle','100','--mode','no-gl','--sweep','yes')
  const [run]=JSON.parse(await fs.readFile(join(report.dir,'report.json'))).runs
  assert.deepEqual(run.inventory.routes,['/detail'])
  assert.deepEqual(run.frames.map(f=>f.y),[0,1080,0])
  assert.ok(run.sweep.samples>0)
  const [a,b,c]=run.frames.map(f=>join(report.dir,f.name))
  assert.equal((await invoke('diff',a,c)).changed,0)
  assert.ok((await invoke('diff',a,b,join(dir,'differences.png'))).fraction>.8)
})
