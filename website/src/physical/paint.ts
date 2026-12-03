import {instanceBox, type Box, type LayoutIndex, type Manifest, type Point, type Ref} from './data'

export interface Camera {center:Point; zoom:number}
export function projection(m:Manifest, width:number,height:number, cam:Camera) {
  const scale=Math.max(.001,Math.min((width-36)/m.width,(height-58)/m.height))*cam.zoom
  const left=width/2-cam.center[0]*scale, top=height/2+cam.center[1]*scale
  const at=(x:number,y:number): Point=>[(x-left)/scale,(top-y)/scale]
  const pixel=(p:Point): Point=>[left+p[0]*scale,top-p[1]*scale]
  return {scale,left,top,at,pixel}
}
function pathShape(path:Path2D, p:number[], ref?:Ref) {
  const ox=ref?.[1]??0,oy=ref?.[2]??0,sx=ref?.[3]??1,sy=ref?.[4]??1
  if(p.length===5) {
    const a=ox+sx*p[1],b=oy+sy*p[2],c=ox+sx*p[3],d=oy+sy*p[4]
    path.rect(Math.min(a,c),Math.min(b,d),Math.abs(c-a),Math.abs(d-b))
  } else {
    path.moveTo(ox+sx*p[1],oy+sy*p[2])
    for(let i=3;i<p.length;i+=2)path.lineTo(ox+sx*p[i],oy+sy*p[i+1])
    path.closePath()
  }
}
interface Options {
  canvas:HTMLCanvasElement; width:number; height:number; dpr:number; camera:Camera; manifest:Manifest
  images:(HTMLImageElement|null)[]; active:boolean[]; vectors:LayoutIndex|null; showCells:boolean; density:boolean
  points:Point[]; pickedBox:Box|null
}
export function paint({canvas,width,height,dpr,camera,manifest:m,images,active,vectors,showCells,density,points,pickedBox}:Options) {
  const ctx=canvas.getContext('2d')
  if(!ctx||width<=0||height<=0)return
  canvas.width=Math.round(width*dpr); canvas.height=Math.round(height*dpr)
  ctx.scale(dpr,dpr)
  ctx.fillStyle='#111114';ctx.fillRect(0,0,width,height)
  const {scale,left,top,at,pixel}=projection(m,width,height,camera)
  const x1=left,y1=top-m.height*scale,w=m.width*scale,h=m.height*scale
  const [xMin,yMax]=at(0,0),[xMax,yMin]=at(width,height)
  const box:Box=[Math.max(-50,xMin)*1000,Math.max(-50,yMin)*1000,Math.min(m.width+50,xMax)*1000,Math.min(m.height+50,yMax)*1000]
  const detailed=!!vectors && camera.zoom>=6
  ctx.fillStyle='#1d1b24';ctx.fillRect(x1,y1,w,h)
  if(detailed && vectors) {
    ctx.save();ctx.translate(left,top);ctx.scale(scale/1000,-scale/1000)
    const byLayer=m.layers.map(()=>new Path2D())
    const cellOutlines=new Path2D()
    for(const index of vectors.routesIn(box)){
      const p=vectors.data.polygons[index];if(active[p[0]])pathShape(byLayer[p[0]],p)
    }
    for(const id of vectors.instancesIn(box)){
      const ref=vectors.data.references[id],cell=vectors.data.cells[ref[0]]
      for(const poly of cell.polygons)if(active[poly[0]])pathShape(byLayer[poly[0]],poly,ref)
      if(showCells&&cell.boundary){
        const [l,b,r,t]=instanceBox(cell.boundary,ref)
        cellOutlines.rect(l,b,r-l,t-b)
      }
    }
    byLayer.forEach((p,i)=>{if(active[i]){ctx.fillStyle=m.layers[i].color;ctx.fill(p)}})
    ctx.strokeStyle='#E2DED5';ctx.lineWidth=650/scale
    if(showCells)ctx.stroke(cellOutlines)
    ctx.restore()
  } else {
    images.slice(0,7).forEach((img,i)=>{if(active[i]&&img)ctx.drawImage(img,x1,y1,w,h)})
  }
  if(density) {
    const nx=m.density[0].length,ny=m.density.length,max=Math.max(...m.density.flat())
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      const value=m.density[j][i]
      ctx.fillStyle=value?`rgba(230,186,109,${.12+.83*value/max})`:'rgba(4,5,8,.73)'
      ctx.fillRect(x1+i*w/nx,top-(j+1)*h/ny,w/nx,h/ny)
    }
  }
  if(active[7]){ctx.strokeStyle='#E0D6BD';ctx.lineWidth=1;ctx.strokeRect(x1,y1,w,h)}
  if(pickedBox){
    const [bx,by]=pixel([pickedBox[0]/1000,pickedBox[3]/1000])
    ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.strokeRect(bx,by,(pickedBox[2]-pickedBox[0])*scale/1000,(pickedBox[3]-pickedBox[1])*scale/1000)
  }
  // Scale bar in layout coordinates.
  const target=84/scale,unit=10**Math.floor(Math.log10(target))
  const step=(target/unit>=5?5:target/unit>=2?2:1)*unit
  ctx.fillStyle='#0e0d10';ctx.fillRect(8,height-27,Math.max(80,step*scale+18),21)
  ctx.strokeStyle='#e9e3d4';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(14,height-13);ctx.lineTo(14+step*scale,height-13);ctx.stroke()
  ctx.fillStyle='#f5eedc';ctx.font='11px monospace';ctx.fillText(`${Number(step.toPrecision(3))} µm`,14,height-17)
  if(points.length) {
    ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.beginPath()
    points.forEach((p,i)=>{const [x,y]=pixel(p);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)})
    ctx.stroke()
    for(const p of points){const [x,y]=pixel(p);ctx.fillStyle='#111';ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();ctx.stroke()}
  }
}
