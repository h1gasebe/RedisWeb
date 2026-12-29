import path from 'node:path'
import {workspace,browserEngine,ensure,id,print,save,args,localFile} from './io.mjs'
import {validateExpectations,checkExpectations} from './expect.mjs'
import {visibleRect,frameSampler} from './frames.mjs'
const [url,...raw]=process.argv.slice(2)
const opt=args(raw)
const keys=new Set('sizes stops mode browser video ready region reverse settle sweep expect scene poster return-tolerance mobile'.split(' '))
for(let i=0;i<raw.length;i+=2){
  if(!keys.delete(raw[i].slice(2)))throw Error('Unknown or repeated flag '+raw[i])
}
for(const flag of ['reverse','sweep','video','mobile'])if(!['yes','no'].includes(opt(flag,'no')))throw Error('Expected yes or no for '+flag)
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
if(engine==='firefox'&&opt('mobile')==='yes')throw Error('Use Chromium or WebKit for mobile viewport emulation')
const checks=opt('expect')?validateExpectations(JSON.parse(localFile(opt('expect')).data.toString('utf8').replace(/^\uFEFF/,''))):[]
const scene=opt('scene'),poster=opt('poster'),subject=scene||poster
if(scene&&poster)throw Error('Select one of --scene or --poster per run')
const limit=opt('return-tolerance')==null?null:Number(opt('return-tolerance'))
const reverse=opt('reverse','yes')==='yes'
if(limit!==null&&(!Number.isFinite(limit)||limit<0||limit>1||!subject||!reverse||stops.length<2))throw Error('Use a return tolerance of 0 to 1 with a subject, two or more stops and reverse enabled')
const result={engine,mode,region:opt('region',null),scene,poster,expectations:checks.length,complete:false,runs:[],issues:[]}
const dir=ensure(path.join(workspace,'reviews',id()))
const persist=()=>save(path.join(dir,'report.json'),result)
const issue=message=>{if(!result.issues.includes(message))result.issues.push(message)}
let browser
persist()
try{
  browser=await browserEngine(engine)
  for(const [width,height] of sizes){
    const viewport={width,height}, prefix=width+'x'+height
    const mobile=width<700&&opt('mobile',engine==='firefox'?'no':'yes')==='yes'
    const ctx=await browser.newContext({viewport,deviceScaleFactor:1,hasTouch:width<700,
      ...(mobile?{isMobile:true}:{}),
      reducedMotion:mode==='reduce'?'reduce':'no-preference',javaScriptEnabled:mode!=='no-js',
      ...(opt('video')==='yes'?{recordVideo:{dir,size:viewport}}:{})})
    const page=await ctx.newPage()
    const run={viewport,mobile,frames:[]}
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
    if(checks.length){
      run.expectations=await checkExpectations(page,checks)
      for(const problem of run.expectations)issue(prefix+' '+problem)
    }
    run.inventory=await page.evaluate(()=>{
      const unique=a=>[...new Set(a)].slice(0,250)
      return {title:document.title,lang:document.documentElement.lang,
        layoutWidth:innerWidth,viewportMeta:document.querySelector('meta[name="viewport" i]')?.content||null,
        headings:unique([...document.querySelectorAll('h1,h2')].map(e=>e.innerText.slice(0,140))),
        routes:unique([...document.links].filter(a=>a.origin===location.origin).map(a=>a.pathname)),
        forms:[...document.forms].map(f=>({method:f.method,types:[...f.elements].map(el=>el.type)})),
        canvas:document.querySelectorAll('canvas').length, images:document.images.length}
    })
    if(width<700&&!run.inventory.viewportMeta)issue(prefix+' missing viewport meta')
    if(mobile&&Math.abs(run.inventory.layoutWidth-width)>2)issue(prefix+' mobile layout width '+run.inventory.layoutWidth+' differs from requested width')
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
    const positions=reverse?[...stops,...stops.slice(0,-1).reverse()]:stops
    const sampler=await frameSampler(browser,viewport,positions.length)
    await page.bringToFront()
    for(const [index,t] of positions.entries()){
      const y=Math.round(start+(end-start)*t)
      await page.evaluate(top=>scrollTo({top,behavior:'instant'}),y)
      await page.waitForTimeout(settle)
      const frame=await page.evaluate(()=>({
        y:scrollY,overflow:document.documentElement.scrollWidth-innerWidth,
        broken:[...document.images].filter(el=>el.complete && !el.naturalWidth && el.currentSrc).length,
        missingAlt:document.querySelectorAll('img:not([alt])').length,
        unnamed:[...document.querySelectorAll('button,a[href]')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible'&&
          (!e.checkVisibility||e.checkVisibility({opacityProperty:true,visibilityProperty:true}))&&
          !e.innerText.trim()&&!e.getAttribute('aria-label')&&!e.getAttribute('aria-labelledby')&&!e.title&&!e.querySelector('img[alt]:not([alt=""])')).length
      }))
      const name=prefix+'-'+String(index).padStart(2,'0')+'.png'
      if(checks.some(check=>check.throughout)){
        frame.expectations=await checkExpectations(page,checks,true)
        for(const problem of frame.expectations)issue(prefix+' '+problem)
      }
      for(const key of ['overflow','broken','missingAlt','unnamed']){
        if(frame[key]>(key==='overflow'?1:0))issue(name+' '+key+' '+frame[key])
      }
      if(Math.abs(frame.y-y)>3)issue(name+' scroll position '+frame.y+' expected '+y)
      const box=subject?await visibleRect(page,subject):null
      const png=await page.screenshot({path:path.join(dir,name),timeout:12000})
      const pixels=await sampler.add(png,{box,index,t,reverse:index>=stops.length})
      if(subject){
        frame.subject=pixels
        if(!pixels)issue(name+' subject missing or not visible: '+subject)
        else{
          if(pixels.spread<8)issue(name+' nearly uniform subject: '+subject)
          if(limit!==null&&pixels.returnDelta>limit)issue(name+' return delta '+pixels.returnDelta+' exceeds '+limit)
        }
      }
      run.frames.push({name,t,target:y,...frame})
      persist()
    }
    if(scene&&mode==='normal'&&new Set(stops).size>1&&run.frames.every(f=>f.subject&&f.subject.fromStart<0.002))
      issue(prefix+' no visible scene change across stops: '+subject)
    run.sheet=await sampler.write(dir,prefix+'-overview.png')
    persist()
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
}catch(error){
  issue('Capture interrupted at viewport '+(result.runs.length||1)+' ('+error.name+')')
  throw error
}finally{
  persist()
  print({dir,issues:result.issues,complete:result.complete,sheets:result.runs.map(r=>r.sheet).filter(Boolean)})
  await browser?.close()
}
if(result.issues.length)process.exitCode=2
