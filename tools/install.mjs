import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {fileURLToPath} from 'node:url'

const [mode,custom,...extra]=process.argv.slice(2)
const options={'--codex':path.join(os.homedir(),'.agents','skills'),'--project':path.resolve('.agents','skills'),'--to':custom}
if(!Object.hasOwn(options,mode)||!options[mode]||extra.length||(mode!=='--to'&&custom)){
  console.error('Use node tools/install.mjs --codex, --project, or --to <skills-directory>')
  process.exit(1)
}
const source=fileURLToPath(new URL('../skills/redisweb',import.meta.url))
const parent=path.resolve(options[mode])
const target=path.join(parent,'redisweb')
fs.mkdirSync(parent,{recursive:true})
const relative=path.relative(source,fs.realpathSync(parent))
if(!relative||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative)))throw Error('Destination cannot be inside the source skill')
const files=fs.readdirSync(source,{recursive:true})
for(const entry of files){
  const st=fs.lstatSync(path.join(source,entry))
  if(st.isDirectory())continue
  if(!st.isFile()||(entry!=='LICENSE'&&!/\.(md|yaml|mjs|json|py)$/.test(entry)))throw Error('Unexpected packaged entry: '+entry)
}
if(!files.includes('LICENSE'))throw Error('Missing RedisWeb license')
if(fs.existsSync(target)){
  console.error('Already exists. Existing files were left untouched: '+target)
  process.exit(2)
}
const stage=fs.mkdtempSync(path.join(parent,'.rw-install-'))
for(const entry of files){
  const a=path.join(source,entry)
  if(!fs.lstatSync(a).isFile())continue
  const b=path.join(stage,entry)
  fs.mkdirSync(path.dirname(b),{recursive:true})
  fs.copyFileSync(a,b,fs.constants.COPYFILE_EXCL)
  if(!fs.readFileSync(a).equals(fs.readFileSync(b)))throw Error('Copy mismatch: '+entry)
}
fs.renameSync(stage,target)
console.log('Installed RedisWeb: '+target)
