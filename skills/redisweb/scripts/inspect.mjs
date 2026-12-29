import path from 'node:path'
import {workspace,browserEngine,ensure,id,print,save,args} from './io.mjs'
const [url,...raw]=process.argv.slice(2)
const opt=args(raw)
const target=new URL(url)
if(!['http:','https:'].includes(target.protocol)||!['127.0.0.1','localhost','[::1]'].includes(target.hostname)||target.username||target.password)
  throw Error('Use an authorized local preview on localhost or loopback')
const sizes=opt('sizes','1440x900,390x844').split(',').map(d=>d.split('x').map(Number))
if(sizes.length>10||sizes.some(s=>s.length!==2||s.some(n=>!Number.isInteger(n)||n<240||n>4096)))throw Error('Check viewport sizes')
const stops=opt('stops','0,.1,.25,.5,.75,.9,1').split(',').map(Number)
if(stops.length>24||stops.some(n=>!Number.isFinite(n)||n<0||n>1))throw Error('Stops must be fractions between 0 and 1')
const settle=Number(opt('settle','400'))
if(!Number.isFinite(settle)||settle<0||settle>15000)throw Error('Invalid settle time')
const mode=opt('mode','normal')
if(!['normal','reduce','no-gl','no-js'].includes(mode))throw Error('Bad mode')
const engine=opt('browser','chromium')
const result={engine,mode,region:opt('region',null),runs:[],issues:[]}
const dir=ensure(path.join(workspace,'reviews',id()))
const browser=await browserEngine(engine)
const issue=message=>result.issues.push(message)
try{
  for(const [width,height] of sizes){
    const viewport={width,height}, prefix=width+'x'+height
    const ctx=await browser.newContext({viewport,deviceScaleFactor:1,hasTouch:width<700,
      reducedMotion:mode==='reduce'?'reduce':'no-preference',javaScriptEnabled:mode!=='no-js',
      ...(opt('video')==='yes'?{recordVideo:{dir,size:viewport}}:{})})
    const page=await ctx.newPage()
    const run={viewport,frames:[]}
    result.runs.push(run)
    page.on('pageerror',e=>issue(prefix+' page exception '+e.name))
    page.on('response',r=>{if(r.status()>=400)issue(prefix+' response '+r.status()+' '+r.request().resourceType())})
    page.on('console',m=>{if(m.type()==='error')issue(prefix+' console error')})
    if(mode==='no-gl')await page.addInitScript(()=>{
      const old=HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext=function(t,...a){return /webgl/.test(t)?null:old.call(this,t,...a)}
    })
    await page.goto(url,{waitUntil:'load',timeout:30000})
    await page.evaluate(()=>document.fonts.ready.then(()=>true))
    if(opt('ready'))await page.locator(opt('ready')).first().waitFor({state:'visible',timeout:8000})
    await page.waitForTimeout(settle)
    run.inventory=await page.evaluate(()=>{
      const unique=a=>[...new Set(a)].slice(0,250)
      return {title:document.title,lang:document.documentElement.lang,
        headings:unique([...document.querySelectorAll('h1,h2')].map(e=>e.innerText.slice(0,140))),
        routes:unique([...document.links].filter(a=>a.origin===location.origin).map(a=>a.pathname)),
        forms:[...document.forms].map(f=>({method:f.method,types:[...f.elements].map(el=>el.type)})),
        canvas:document.querySelectorAll('canvas').length, images:document.images.length}
    })
    const [start,end]=await page.evaluate(selector=>{
      const max=Math.max(0,document.documentElement.scrollHeight-innerHeight)
      if(!selector)return [0,max]
      const e=document.querySelector(selector)
      if(!e)throw Error('Region missing')
      const r=e.getBoundingClientRect()
      const a=Math.max(0,Math.min(max,r.top+scrollY))
      return [a,Math.min(max,a+Math.max(0,r.height-innerHeight))]
    },result.region)
    if(result.region&&end<=start&&stops.length>1)issue(prefix+' region has no vertical travel, select its scroll parent')
    const positions=opt('reverse','yes')==='yes'?[...stops,...stops.slice(0,-1).reverse()]:stops
    for(const [index,t] of positions.entries()){
      const y=Math.round(start+(end-start)*t)
      await page.evaluate(top=>scrollTo({top,behavior:'instant'}),y)
      await page.waitForTimeout(settle)
      const frame=await page.evaluate(()=>({
        y:scrollY,overflow:document.documentElement.scrollWidth-innerWidth,
        broken:[...document.images].filter(el=>el.complete && !el.naturalWidth && el.currentSrc).length,
        missingAlt:document.querySelectorAll('img:not([alt])').length,
        unnamed:[...document.querySelectorAll('button,a[href]')].filter(e=>e.getClientRects().length&&!e.innerText.trim()&&!e.getAttribute('aria-label')&&!e.getAttribute('aria-labelledby')&&!e.title&&!e.querySelector('img[alt]:not([alt=""])')).length
      }))
      const name=prefix+'-'+String(index).padStart(2,'0')+'.png'
      if(frame.overflow>1||frame.broken||frame.missingAlt||frame.unnamed||Math.abs(frame.y-y)>3)issue('Inspect '+name)
      await page.screenshot({path:path.join(dir,name),timeout:12000})
      run.frames.push({name,t,target:y,...frame})
    }
    if(opt('sweep')==='yes'&&mode!=='reduce'&&mode!=='no-js'){
      run.sweep=await page.evaluate(async ([a,b])=>{
        const times=[]
        await new Promise(resolve=>{
          let start,last
          function step(now){
            start??=now
            if(last!==undefined)times.push(now-last)
            last=now
            const t=Math.min(1,(now-start)/3000)
            scrollTo({top:a+(b-a)*(1-Math.abs(1-2*t)),behavior:'instant'})
            if(t===1)return resolve()
            requestAnimationFrame(step)
          }
          requestAnimationFrame(step)
        })
        times.sort((a,b)=>a-b)
        return {samples:times.length,p95FrameMs:times[Math.floor(times.length*.95)],over50ms:times.filter(x=>x>50).length}
      },[start,end])
    }
    await ctx.close()
    if(page.video())run.video=path.basename(await page.video().path())
  }
  result.complete=true
}finally{
  await browser.close()
  save(path.join(dir,'report.json'),result)
  print({dir,issues:result.issues,complete:!!result.complete})
}
if(result.issues.length)process.exitCode=2
