import fs from 'node:fs'
import path from 'node:path'
import {workspace,home,localFile,id,save,read,print,ensure,digest,locations} from './io.mjs'
const [cmd='help',...argv]=process.argv.slice(2)
const file=path.join(workspace,'state.json')
const prefs=path.join(home,'preferences.json')
const ledger=path.join(home,'directions.json')
const s=read(file,{version:1,history:[],approved:{},preferences:{},references:[]})
function required(value,name){
  if(!value?.trim())throw Error('Missing '+name)
  return value.trim()
}
function flag(value){
  if(!/^[a-z][a-z0-9-]{0,60}$/.test(value))throw Error('Use a lowercase key')
  return value
}
function changes(){
  const hints=[]
  for(const [name,old] of Object.entries(s.approved)){
    try{
      if(digest(localFile(name).data)!==old.hash)hints.push({name,reason:'approved file changed',checkpoint:old.at})
    }catch{hints.push({name,reason:'approved file unavailable'})}
  }
  return hints
}
function commit(){
  save(file,s)
}
function evidence(){
  const dir=path.join(workspace,'reviews')
  const recent=fs.existsSync(dir)?fs.readdirSync(dir,{withFileTypes:true})
    .filter(e=>e.isDirectory()&&/^\d{4}-\d{2}-\d{2}T/.test(e.name))
    .map(e=>e.name).sort().reverse().slice(0,3):[]
  const reviews=recent.map(name=>{
    const folder=path.join(dir,name)
    const report=path.join(folder,'report.json')
    const data=read(report,{})
    const runs=data.runs||[]
    return {report,mode:data.mode,complete:data.complete===true,
      frames:runs.reduce((n,r)=>n+r.frames.length,0),
      sheets:runs.filter(r=>r.sheet).map(r=>path.join(folder,path.basename(r.sheet))),
      issueCount:data.issues?.length||0,issues:data.issues?.slice(0,5)||[]}
  })
  const file=path.join(workspace,'palette.json')
  const mark=read(file,null)
  return {reviews,palette:mark?{file,changed:mark.changed,colors:mark.colors.map(c=>c.hex),sampledAt:mark.sampledAt}:null}
}
function checkpoint(freeze){
  const [phase,done,next,...files]=argv
  const entry={id:id(),phase:required(phase,'phase'),done:required(done,'evidence or result'),next:required(next,'next step'),files:[]}
  const dest=path.join(workspace,'checkpoints',entry.id)
  for(const f of files){
    const {name,data}=localFile(f)
    const hash=digest(data)
    if(freeze && s.approved[name] && s.approved[name].hash!==hash)throw Error('Unfreeze only with updated user approval first')
    const copy=path.join(dest,name)
    ensure(path.dirname(copy))
    fs.writeFileSync(copy,data,{flag:'wx',mode:0o600})
    entry.files.push({name,hash})
    if(freeze)s.approved[name]={hash,at:entry.id}
  }
  if(freeze&&!files.length)throw Error('freeze requires approved files')
  s.history.push(entry)
  commit()
  print({entry,workspace,changes:changes()})
}
function doctor(){
  function which(cmd) {
    const names=process.platform==='win32'?[cmd+'.exe',cmd+'.cmd',cmd+'.bat']:[cmd]
    for(const dir of (process.env.PATH||'').split(path.delimiter)){
      if(!path.isAbsolute(dir))continue
      for(const name of names){
        const full=path.join(dir,name)
        if(fs.existsSync(full))return full
      }
    }
    return null
  }
  print({node:process.version,python:which('python3')||which('python')||which('py'),blender:which('blender'),ffmpeg:which('ffmpeg'),three:locations('three'),playwright:locations('playwright'),workspace,limits:'Resolved paths only. Confirm executables, browser installation, GL, agents, image and audio tools in the host. A skill dependency does not install it in your project.'})
}
function refs(){
  const catalog=JSON.parse(fs.readFileSync(new URL('../references/catalog.json',import.meta.url)))
  const synonyms=new Map(Object.entries({оптика:'optics',зум:'zoom',приближение:'zoom',макро:'macro',скролл:'scroll',прокрутка:'scroll',параллакс:'parallax',галерея:'gallery',объектив:'lens',магазин:'commerce',товар:'product',кино:'cinematic',типографика:'typography',камера:'camera',вращение:'rotation',горизонтальный:'horizontal',навигация:'navigation',физика:'physics',частицы:'particles'}))
  const terms=[...new Set(argv.join(' ').toLowerCase().split(/[\s,]+/).filter(Boolean).map(t=>synonyms.get(t)||t))]
  const rows=[...new Map([...catalog,...s.references].map(r=>[r.url,r])).values()]
  const projectUrls=new Set(s.references.map(r=>r.url))
  const evidence={live:2,preview:1,listing:0}
  const weights=terms.map(t=>Math.log(1+rows.length/(1+rows.filter(r=>r.tags.includes(t)||r.category===t).length)))
  const result=rows.map(r=>{
    const data=[r.title,r.category,...r.tags,r.note].join(' ').toLowerCase()
    const score=+terms.reduce((a,t,i)=>a+weights[i]*(r.title.toLowerCase()===t?6:r.tags.includes(t)?4:r.category===t?3:data.includes(t)?0.6:0),0).toFixed(2)
    return {...r,score}
  }).filter(r=>r.score||!terms.length).sort((a,b)=>b.score-a.score||
    Number(projectUrls.has(b.url))-Number(projectUrls.has(a.url))||
    evidence[b.evidence]-evidence[a.evidence])
  print({count:result.length,terms,provenance:'Offline index. Evidence labels describe catalog provenance only. No page was opened by this query.',top:result.slice(0,8)})
}
function main(){
  switch(cmd){
    case 'doctor': return doctor()
    case 'status':return print({workspace,global:read(prefs,{}),project:s.preferences,last:s.history.slice(-4),approved:s.approved,changes:changes(),recentDirections:read(ledger,[]).slice(-3),addedReferences:s.references.length,...evidence()})
    case 'checkpoint':return checkpoint(false)
    case 'freeze':return checkpoint(true)
    case 'unfreeze':{
      const name=path.normalize(required(argv[0],'relative filename'))
      if(!Object.hasOwn(s.approved,name))throw Error('Unknown approved file')
      delete s.approved[name];commit();return print({released:name})
    }
    case 'prefer':case 'forget':{
      const [scope,key,value]=argv
      if(!['global','project'].includes(scope))throw Error('Use global or project')
      const data=scope==='global'?read(prefs,{}):s.preferences
      flag(required(key,'preference key'))
      if(cmd==='prefer')data[key]=required(value,'preference')
      else delete data[key]
      if(scope==='global')save(prefs,data)
      else commit()
      return print(data)
    }
    case 'refs':return refs()
    case 'add-ref':{
      const [title,raw,category,tags,note,evidence]=argv
      const u=new URL(raw)
      if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('Expected public canonical HTTPS URL')
      if(!['listing','preview','live'].includes(evidence))throw Error('Provide evidence level')
      const item={title:required(title,'title'),url:u.href,category:flag(category),tags:required(tags,'tags').toLowerCase().split(','),note:required(note,'study note'),evidence}
      s.references=[item,...s.references.filter(x=>x.url!==u.href)]
      commit();return print(item)
    }
    case 'compare':case 'remember':{
      const keys=['idea','subject','hierarchy','space','medium','type','scroll','behavior','camera','interaction']
      if(argv.length!==keys.length)throw Error('Supply 10 structural keys in order: '+keys.join(', '))
      const item=Object.fromEntries(keys.map((k,i)=>[k,flag(argv[i])]))
      const rows=read(ledger,[])
      const similar=rows.slice(-10).map(row=>({row,same:keys.filter(k=>row[k]===item[k])})).sort((a,b)=>b.same.length-a.same.length).slice(0,3)
      if(cmd==='remember')save(ledger,[...rows,item].slice(-60))
      return print({item,similar})
    }
    case 'help':return print({commands:['doctor','status','checkpoint phase result next [file ...]','freeze phase result next file ...','unfreeze file','prefer global|project key value','forget global|project key','refs [terms]','add-ref title url category csv-tags note listing|preview|live','compare <10 axes>','remember <10 axes>']})
    default:throw Error('Unknown command. Run help.')
  }
}
try{main()}catch(e){console.error(e.message);process.exitCode=1}
