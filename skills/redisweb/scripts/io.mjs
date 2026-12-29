import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {createHash,randomUUID} from 'node:crypto'
import {createRequire} from 'node:module'

export const root=fs.realpathSync(process.cwd())
export const home=path.resolve(process.env.REDISWEB_HOME || path.join(os.homedir(),'.redisweb'))
export const digest=data=>createHash('sha256').update(data).digest('hex')
export const workspace=path.join(home,'projects',digest(root).slice(0,20))
export const id=()=>new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,8)
export const print=v=>console.log(JSON.stringify(v,null,2))
export function ensure(p){
  fs.mkdirSync(p,{recursive:true,mode:0o700})
  if(fs.lstatSync(p).isSymbolicLink())throw Error('Storage cannot be a symlink')
  return p
}
export function localFile(q){
  if(!q)throw Error('Expected a local project file')
  const file=fs.realpathSync(q)
  const name=path.relative(root,file)
  if(!name||name.startsWith('..')||path.isAbsolute(name)||/(^|[\\/])(\.git|\.env[^\\/]*|\.ssh|node_modules|\.redisweb|\.aws|secrets?)([\\/]|$)|\.(key|pem|p12|pfx)$/i.test(name))throw Error('Choose a non-secret file inside the project')
  const st=fs.statSync(file)
  if(!st.isFile()||st.size>32*1024*1024)throw Error('Expected file up to 32 MiB')
  return {name,data:fs.readFileSync(file)}
}
export function read(file,fallback){
  if(!fs.existsSync(file))return fallback
  if(fs.lstatSync(file).isSymbolicLink())throw Error('Invalid state path')
  return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''))
}
export function save(file,content){
  const dir=ensure(path.dirname(file))
  const temp=path.join(dir,randomUUID()+'.tmp')
  fs.writeFileSync(temp,JSON.stringify(content,null,2)+'\n',{mode:0o600,flag:'wx'})
  fs.renameSync(temp,file)
}
export function args(raw){
  const options=Object.create(null)
  for(let i=0;i<raw.length;i+=2){
    const key=raw[i]
    if(!/^--[a-z][a-z-]*$/.test(key)||!raw[i+1]||raw[i+1].startsWith('--')) throw Error('Expected --key value pairs')
    ;(options[key.slice(2)]??=[]).push(raw[i+1])
  }
  return (key,def)=>options[key]?.at(-1)??def
}
const req=createRequire(path.join(root,'package.json'))
const own=createRequire(import.meta.url)
export function locations(name){
  const locate=resolver=>{try{return resolver.resolve(name)}catch{return null}}
  return {project:locate(req),skill:locate(own)}
}
export async function browserEngine(name){
  if(!['chromium','firefox','webkit'].includes(name))throw Error('Unknown browser engine')
  const {project,skill}=locations('playwright')
  const module=project||skill
  if(!module)throw Error('Install playwright in the target project or use the host browser manually')
  return own(module)[name].launch({headless:true})
}
