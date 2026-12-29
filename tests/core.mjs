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
  const {invoke,write,rw}=await isolated(t)
  for(const [color,changed] of [['#0066cc',false],['#0066cc',false],['#e91e63',true]]){
    await write('mark.svg','<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><rect x="4" y="4" width="42" height="42" fill="'+color+'"/></svg>')
    const result=await invoke('palette','mark.svg')
    assert.equal(result.changed,changed)
    assert.equal(result.colors[0].hex,color)
    assert.ok(result.colors[0].contrast>=4.5)
  }
  const status=await rw('status')
  assert.equal(status.palette.changed,true)
  assert.equal(status.palette.colors[0],'#e91e63')
  assert.deepEqual(status.reviews,[])
})
test('local frame inspection and visual regression, without any production host',async t=>{
  const {invoke,dir}=await isolated(t)
  await assert.rejects(invoke('inspect','https://example.org/'),/loopback/)
  const server=createServer((req,res)=>{
    res.setHeader('content-type','text/html')
    res.end('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fixture</title><body style="margin:0"><main style="height:300vh;background:linear-gradient(black,white)"><a href="/detail?user=x">Item</a></main></body></html>')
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

test('review reports scene motion, mobile regressions, missing fallback and interrupted runs',async t=>{
  const {invoke,write,rw,dir}=await isolated(t)
  const server=createServer((req,res)=>{
    const frozen=req.url==='/broken'
    res.setHeader('content-type','text/html')
    if(req.url==='/scaled')return res.end('<!doctype html><title>Scaled</title><div style="position:fixed;top:20vh;left:5vw;width:90vw;height:60vh;background:linear-gradient(45deg,navy,gold)"></div>')
    res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Scroll fixture</title>
      <style>body{margin:0;height:300vh}canvas,#poster{position:fixed;left:0;top:80px;width:200px;height:120px}
      #poster{background:linear-gradient(to right,#202132,#ecbf7a)}
      header{position:${frozen?'static':'fixed'};right:10px;top:10px}
      ${frozen?'@media(max-width:500px){#buy{visibility:hidden}}':''}</style>
      <header>Store</header>
      <a id="buy" href="/cart">Buy</a> <span id="price">${frozen?'15':'25'}</span>
      <canvas id="model" width="200" height="120"></canvas>
      <div id="poster" hidden></div>
      <script>
      const canvas=document.querySelector('canvas'), ctx=canvas.getContext('2d')
      function draw(){
        ctx.fillStyle='#192334';ctx.fillRect(0,0,200,120)
        ctx.fillStyle='#ffbe69';ctx.fillRect(10+${frozen?'0':'scrollY/innerHeight*60'},10,60,100)
      }
      draw();addEventListener('scroll',draw)
      if(location.pathname==='/fallback'){canvas.hidden=true;document.querySelector('#poster').hidden=false}
      </script>`)
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const url='http://127.0.0.1:'+server.address().port
  const verify=(path,...options)=>invoke('inspect',url+path,'--sizes','1024x768,390x844','--stops','0,.5,1','--settle','65',...options)
  await write('checks.json',JSON.stringify([{selector:'#price',text:'25'},{selector:'#buy',href:'/cart',actionable:true,inView:true},{selector:'header',inView:true,throughout:true}]))
  const opts=['--expect','checks.json','--scene','#model','--return-tolerance','0.01']
  const result=await verify('/',...opts)
  assert.equal(result.sheets.length,2)
  const evidence=(await rw('status')).reviews[0]
  assert.equal(evidence.frames,10)
  assert.equal(evidence.complete,true)
  const report=JSON.parse(await fs.readFile(evidence.report))
  assert.equal(report.runs[1].mobile,true)
  assert.equal(report.runs[1].inventory.layoutWidth,390)
  assert.ok(report.runs[1].frames[2].subject.fromStart>.4)
  assert.equal(report.runs[1].frames.at(-1).subject.returnDelta,0)
  assert.equal((await fs.readFile(evidence.sheets[0])).subarray(1,4).toString(),'PNG')
  await assert.rejects(verify('/broken',...opts),err=>{
    assert.equal(err.code,2,err.stderr)
    const {issues}=JSON.parse(err.stdout)
    assert.ok(issues.some(s=>s.includes('no visible scene change')))
    assert.ok(issues.some(s=>s.includes('#price')))
    assert.ok(issues.some(s=>s.includes('header')&&s.includes('outside viewport')))
    assert.ok(!issues.some(s=>s.includes('unnamed')))
    assert.ok(issues.some(s=>s.includes('390x844')&&s.includes('#buy')))
    assert.ok(!issues.some(s=>s.includes('1024x768')&&s.includes('#buy')))
    return true
  })
  const fallback=['--mode','no-gl','--poster','#poster']
  assert.equal((await verify('/fallback',...fallback)).complete,true)
  await assert.rejects(verify('/',...fallback),err=>err.code===2&&err.stdout.includes('not visible'))
  await assert.rejects(verify('/','--region','#absent'),err=>err.code===1)
  const saved=(await rw('status')).reviews
  assert.equal(saved[0].complete,false)
  assert.ok(saved[0].issues[0].includes('interrupted'))
  assert.ok(saved[1].issueCount>0)
  assert.equal(saved[2].complete,true)
  await assert.rejects(invoke('inspect',url+'/scaled','--sizes','390x844','--stops','0','--poster','div','--settle','80'),err=>err.code===2&&err.stdout.includes('missing viewport meta'))
  const scaled=JSON.parse(await fs.readFile((await rw('status')).reviews[0].report))
  const {box,spread}=scaled.runs[0].frames[0].subject
  assert.ok(Math.abs(box.width-351)<2&&Math.abs(box.height-506.4)<2&&spread>100)
  await fs.mkdir(join(dir,'other'))
  const {stdout}=await exec(process.execPath,[join(scripts,'rw.mjs'),'status'],{cwd:join(dir,'other'),env:{...process.env,REDISWEB_HOME:join(dir,'private')}})
  assert.deepEqual(JSON.parse(stdout).reviews,[])
})

