import path from 'node:path'
import {localFile,browserEngine,workspace,save,read,print,digest} from './io.mjs'
const source=process.argv[2]
const mime={'.png':'png','.jpg':'jpeg','.jpeg':'jpeg','.svg':'svg+xml','.webp':'webp'}[path.extname(source||'').toLowerCase()]
if(!mime)throw Error('Usage: palette.mjs path/to/logo.svg|png|jpg|webp')
const {data}=localFile(source)
if(data.length>8*1024*1024)throw Error('Export a smaller logo first')
const file=path.join(workspace,'palette.json')
const old=read(file,{})
const hash=digest(data)
const browser=await browserEngine('chromium')
try{
  const p=await browser.newPage()
  await p.route('**/*',r=>r.abort())
  const colors=await p.evaluate(async url=>{
    const img=new Image()
    img.src=url
    await img.decode()
    if(!img.naturalWidth||!img.naturalHeight)throw Error('Empty image')
    const ratio=384/Math.max(img.naturalWidth,img.naturalHeight)
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio))
    canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio))
    const ctx=canvas.getContext('2d')
    ctx.drawImage(img,0,0,canvas.width,canvas.height)
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data
    const bins=new Map()
    let count=0
    for(let i=0;i<pixels.length;i+=4){
      if(pixels[i+3]<192)continue
      const rgb=Array.from(pixels.slice(i,i+3))
      const key=rgb.map(n=>n>>4).join('/')
      const b=bins.get(key)||{sum:[0,0,0],n:0}
      b.n++;count++
      rgb.forEach((v,j)=>b.sum[j]+=v)
      bins.set(key,b)
    }
    const hex=rgb=>'#'+rgb.map(x=>Math.round(x).toString(16).padStart(2,'0')).join('')
    const lum=rgb=>rgb.map(x=>x/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0)
    const colors=[]
    for(const b of [...bins.values()].sort((a,b)=>b.n-a.n)){
      const rgb=b.sum.map(n=>n/b.n)
      if(colors.some(c=>Math.hypot(...rgb.map((v,i)=>c.rgb[i]-v))<38))continue
      const l=lum(rgb)+.05
      const black=l/.05,white=1.05/l
      colors.push({hex:hex(rgb),rgb,fraction:+(b.n/count).toFixed(4),text:black>white?'#000000':'#ffffff',contrast:+Math.max(black,white).toFixed(2)})
      if(colors.length===8)break
    }
    return colors.map(({rgb,...rest})=>rest)
  },'data:image/'+mime+';base64,'+data.toString('base64'))
  if(!colors.length)throw Error('No opaque colors detected. Inspect the mark manually.')
  const result={hash,changed:!!old.hash && old.hash!==hash,colors,sampledAt:new Date().toISOString(),review:'Check backplates, monochrome marks and small accents visually. Validate final composite contrast.'}
  save(file,result)
  print(result)
}finally{await browser.close()}
