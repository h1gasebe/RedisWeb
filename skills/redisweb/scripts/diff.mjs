import {readFileSync,writeFileSync} from 'node:fs'
import {browserEngine,print} from './io.mjs'
const [before,after,out]=process.argv.slice(2)
if(!before||!after)throw Error('diff.mjs before.png after.png [new-diff.png]')
const browser=await browserEngine('chromium')
try{
  const page=await browser.newPage()
  const {png,...metrics}=await page.evaluate(async urls=>{
    const [a,b]=await Promise.all(urls.map(async src=>{const im=new Image();im.src=src;await im.decode();return im}))
    if(a.width!==b.width||a.height!==b.height)throw Error('Use matching screenshot dimensions')
    const canvas=document.createElement('canvas')
    const {width,height}=a
    canvas.width=width;canvas.height=height
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    function frame(im){
      ctx.clearRect(0,0,width,height)
      ctx.drawImage(im,0,0)
      return ctx.getImageData(0,0,width,height)
    }
    const prev=frame(a),next=frame(b)
    let changed=0
    for(let i=0;i<prev.data.length;i+=4){
      let d=0
      for(let j=0;j<4;j++)d=Math.max(d,Math.abs(prev.data[i+j]-next.data[i+j]))
      if(d>12){changed++;next.data.set([235,0,70,255],i)}
      else next.data[i+3]=50
    }
    ctx.putImageData(next,0,0)
    return {width,height,changed,fraction:changed/(width*height),png:canvas.toDataURL().split(',')[1]}
  },[before,after].map(f=>'data:image/png;base64,'+readFileSync(f).toString('base64')))
  if(out)writeFileSync(out,Buffer.from(png,'base64'),{flag:'wx'})
  print(metrics)
}finally{await browser.close()}
