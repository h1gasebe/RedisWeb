import fs from 'node:fs'
import path from 'node:path'

// Run image sampling on a separate blank page, away from the site's CSS and scripts.
export async function visibleRect(page,selector){
  return page.evaluate(selector=>{
    const view=window.visualViewport
    const left=view?.offsetLeft||0,top=view?.offsetTop||0
    const viewWidth=view?.width||innerWidth,viewHeight=view?.height||innerHeight
    for(const node of document.querySelectorAll(selector)){
      const rect=node.getBoundingClientRect()
      const x=Math.max(0,rect.left-left),y=Math.max(0,rect.top-top)
      const width=Math.min(rect.right-left,viewWidth)-x,height=Math.min(rect.bottom-top,viewHeight)-y
      if(width<2||height<2||getComputedStyle(node).visibility!=='visible')continue
      if(node instanceof HTMLImageElement&&(!node.complete||!node.naturalWidth))continue
      if(node instanceof HTMLCanvasElement&&(!node.width||!node.height))continue
      let visible=true
      for(let el=node;el;el=el.parentElement){
        const style=getComputedStyle(el)
        if(+style.opacity<=0.01||style.contentVisibility==='hidden'){visible=false;break}
      }
      if(visible)return {x,y,width,height,viewWidth,viewHeight}
    }
    return null
  },selector)
}

export async function frameSampler(browser,viewport,count){
  const page=await browser.newPage()
  await page.evaluate(({width,height,count})=>{
    const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h})
    const scale=Math.min(1,370/width,324/height)
    const w=Math.round(width*scale),h=Math.round(height*scale)
    const cols=Math.min(count,width>height?3:5)
    const board=canvas((w+12)*cols+12,(h+40)*Math.ceil(count/cols)+12)
    const paint=board.getContext('2d')
    paint.fillStyle='#14171c';paint.fillRect(0,0,board.width,board.height)
    paint.font='13px monospace';paint.fillStyle='#eef1f4'
    const sample=canvas(80,80).getContext('2d',{willReadFrequently:true})
    const seen=new Map()
    let first
    function changed(a,b){
      let n=0
      for(let p=0;p<a.length;p+=4){
        if(Math.max(...[0,1,2].map(j=>Math.abs(a[p+j]-b[p+j])))>12)n++
      }
      return +(n/(a.length/4)).toFixed(4)
    }
    window.addShot=async({url,box,t,index,reverse})=>{
      const image=new Image()
      image.src=url
      await image.decode()
      const x=12+(index%cols)*(w+12),y=12+Math.floor(index/cols)*(h+40)
      paint.drawImage(image,x,y,w,h)
      paint.fillText(String(index).padStart(2,'0')+'   '+(reverse?'< ':'> ')+Math.round(t*100)+'%',x,y+h+21)
      if(!box)return null
      // Mobile pages can use a scaled layout viewport, especially without a viewport meta tag.
      const sx=image.naturalWidth/box.viewWidth,sy=image.naturalHeight/box.viewHeight
      const crop={x:box.x*sx,y:box.y*sy,width:box.width*sx,height:box.height*sy}
      sample.clearRect(0,0,80,80)
      sample.drawImage(image,crop.x,crop.y,crop.width,crop.height,0,0,80,80)
      const data=sample.getImageData(0,0,80,80).data
      first??=data
      let spread=0
      for(let ch=0;ch<3;ch++){
        let lo=255,hi=0
        for(let i=ch;i<data.length;i+=4){lo=Math.min(lo,data[i]);hi=Math.max(hi,data[i])}
        spread=Math.max(spread,hi-lo)
      }
      const result={box:crop,spread,fromStart:changed(first,data)}
      if(reverse&&seen.has(t))result.returnDelta=changed(seen.get(t),data)
      if(!reverse)seen.set(t,data)
      return result
    }
    window.getBoard=()=>board.toDataURL('image/png').split(',')[1]
  },{...viewport,count})
  return {
    add:(buffer,props)=>page.evaluate(input=>window.addShot(input),{...props,url:'data:image/png;base64,'+buffer.toString('base64')}),
    async write(dir,name){
      const encoded=await page.evaluate(()=>window.getBoard())
      fs.writeFileSync(path.join(dir,name),Buffer.from(encoded,'base64'),{flag:'wx',mode:0o600})
      await page.close()
      return name
    }
  }
}
