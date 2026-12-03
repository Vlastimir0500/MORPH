export const resources = `${import.meta.env.BASE_URL}physical/`
export const releaseCommit = 'f61366b14cb5677476c5b029c5d621502015c400'
export const source = (path: string) => `https://github.com/Vlastimir0500/MORPH/blob/${releaseCommit}/${path}`
export const runLink = 'https://github.com/Vlastimir0500/MORPH/actions/runs/44436083832'
export const mappingLink = 'https://github.com/IHP-GmbH/IHP-Open-PDK/blob/89d42ee6d2fd9b50b86a1aada6fee6673c3e6008/ihp-sg13cmos5l/libs.tech/klayout/tech/sg13cmos5l.lyp'

export interface Layer { name: string; layer: number; datatype: number; color: string; polygonCount: number }
export interface Manifest {
  width: number; height: number; top: string; commit: string; gdsSha256: string
  cellDefinitions: number; instances: number; layers: Layer[]; density: number[][]
  rootPolygons: number; cellCounts: Record<string, number>; vectorSha256: string
}
export type Point = [number, number]
export type Box = [number, number, number, number]
export type Ref = [number, number, number, number, number]
export interface Cell {name: string; box: Box; boundary: Box | null; polygons: number[][]}
export interface Geometry {polygons: number[][]; references: Ref[]; cells: Cell[]}

function extent(poly: number[]): Box {
  if (poly.length === 5) return [poly[1], poly[2], poly[3], poly[4]]
  let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity
  for (let i=1;i<poly.length;i+=2) {
    left=Math.min(left,poly[i]); bottom=Math.min(bottom,poly[i+1])
    right=Math.max(right,poly[i]); top=Math.max(top,poly[i+1])
  }
  return [left,bottom,right,top]
}
export function instanceBox(box: Box, ref: Ref): Box {
  const a=ref[1]+box[0]*ref[3], b=ref[2]+box[1]*ref[4]
  const c=ref[1]+box[2]*ref[3], d=ref[2]+box[3]*ref[4]
  return [Math.min(a,c),Math.min(b,d),Math.max(a,c),Math.max(b,d)]
}
export function intersects(a: Box,b: Box) {
  return a[2]>=b[0] && a[0]<=b[2] && a[3]>=b[1] && a[1]<=b[3]
}

class Grid {
  private buckets = new Map<string,number[]>()
  private size = 32000
  constructor(private boxes: Box[]) {
    boxes.forEach((box,index)=>this.walk(box,(key)=>{
      const bucket=this.buckets.get(key)
      if(bucket) bucket.push(index)
      else this.buckets.set(key,[index])
    }))
  }
  private walk(box: Box, visit: (key: string)=>void) {
    for(let i=Math.floor(box[0]/this.size);i<=Math.floor(box[2]/this.size);i++)
      for(let j=Math.floor(box[1]/this.size);j<=Math.floor(box[3]/this.size);j++) visit(`${i}|${j}`)
  }
  query(box: Box) {
    const result=new Set<number>()
    this.walk(box,key=>this.buckets.get(key)?.forEach(index=>{if(intersects(this.boxes[index],box))result.add(index)}))
    return result
  }
}
export class LayoutIndex {
  private routes: Grid
  private placements: Grid
  constructor(public data: Geometry) {
    this.routes=new Grid(data.polygons.map(extent))
    this.placements=new Grid(data.references.map(ref=>instanceBox(data.cells[ref[0]].box,ref)))
  }
  routesIn(box: Box) {return this.routes.query(box)}
  instancesIn(box: Box) {return this.placements.query(box)}
  inspect(point: Point) {
    const x=point[0]*1000, y=point[1]*1000, box: Box=[x,y,x,y]
    const hits = Array.from(this.instancesIn(box),id=>{
      const ref=this.data.references[id]
      return {cell:this.data.cells[ref[0]],ref}
    })
    return hits.filter(({cell,ref})=>intersects(instanceBox(cell.boundary??cell.box,ref),box))
      .sort((a,b)=>Number(a.cell.name.startsWith('VIA'))-Number(b.cell.name.startsWith('VIA')))
  }
}
let manifest: Promise<Manifest> | undefined
export function loadManifest() {
  return manifest ??= fetch(resources+'manifest.json').then(r=>{
    if(!r.ok)throw Error('Layout metadata unavailable')
    return r.json() as Promise<Manifest>
  }).catch(e=>{manifest=undefined;throw e})
}
let geometry: Promise<LayoutIndex> | undefined
export function loadVectors() {
  return geometry ??= fetch(resources+'vectors.json.gz').then(async r=>{
    if(!r.ok||!r.body)throw Error('Vector file unavailable')
    const binary=new Uint8Array(await r.arrayBuffer())
    // Static hosts may transparently decompress .gz resources.
    const stream=new Blob([binary]).stream()
    const decoded=binary[0]===31?stream.pipeThrough(new DecompressionStream('gzip')):stream
    const data: Geometry=await new Response(decoded).json()
    return new LayoutIndex(data)
  }).catch(e=>{geometry=undefined;throw e})
}
