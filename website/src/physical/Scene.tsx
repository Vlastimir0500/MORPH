import {Suspense,useEffect,useMemo,useRef} from 'react'
import {Canvas,useFrame,useLoader,useThree} from '@react-three/fiber'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import * as THREE from 'three'
import {assemblies, routingImage, type SceneSettings} from './assembly'
import {resources} from './data'

function localTexture(i:number) {
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=320
  const c=canvas.getContext('2d')!
  c.fillStyle='#242229';c.fillRect(0,0,512,320)
  c.lineWidth=2;c.strokeStyle='#9f875e';c.fillStyle='#716754'
  // Functional block symbols are drawn on a separate logical drafting plane.
  if(i===0||i===2) {
    const rows=i===0?8:4,cols=i===0?8:2
    const w=390/cols,h=210/rows
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++) {
      c.fillStyle=(x+y)%2?'#514958':'#564e59'
      c.fillRect(28+x*w,30+y*h,w-3,h-4)
      c.strokeRect(28+x*w,30+y*h,w-3,h-4)
    }
    for(let y=0;y<rows;y++){const row=30+(y+.5)*h;c.beginPath();c.moveTo(417,row);c.lineTo(465,row);c.stroke()}
    c.strokeRect(465,38,12,190)
  } else if(i===1) {
    const centers=[[78,80],[238,80],[399,80],[145,192],[316,192]]
    for(const [a,b] of [[0,1],[1,2],[1,3],[1,4],[3,0],[4,0]]) {
      const s=centers[a],t=centers[b];c.beginPath();c.moveTo(...s as [number,number]);c.lineTo(t[0],s[1]);c.lineTo(...t as [number,number]);c.stroke()
    }
    for(const [x,y] of centers){c.fillStyle='#5f556f';c.fillRect(x-24,y-21,48,42);c.strokeRect(x-24,y-21,48,42)}
  } else {
    for(let j=0;j<8;j++){const x=35+j*59;c.strokeRect(x,56,28,113);c.beginPath();c.moveTo(x+14,169);c.lineTo(x+14,225);c.stroke();c.fillRect(x+7,210,14,25)}
  }
  c.fillStyle='#f3eadd';c.font='20px monospace';c.fillText(assemblies[i].signal,28,289)
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;return tex
}
function Top({w,d,y,texture,wire=false,opacity=1}:{w:number;d:number;y:number;texture:THREE.Texture;wire?:boolean;opacity?:number}) {
  return <mesh rotation={[-Math.PI/2,0,0]} position={[0,y,0]}><planeGeometry args={[w,d]}/><meshStandardMaterial map={texture} transparent={opacity<1} opacity={opacity} metalness={.35} roughness={.64} wireframe={wire} side={THREE.DoubleSide}/></mesh>
}
function Plate({w,d,h,color,wire=false}:{w:number;d:number;h:number;color:string;wire?:boolean}) {
  return <mesh><boxGeometry args={[w,h,d]}/><meshStandardMaterial color={color} metalness={.63} roughness={.43} wireframe={wire}/></mesh>
}
function MemoryBlock({i,scene,choose,hover}:{i:number;scene:SceneSettings;choose:(n:number)=>void;hover:(n:number|null)=>void}) {
  const block=assemblies[i],active=scene.selection===i,texture=useMemo(()=>localTexture(i),[i])
  useEffect(()=>()=>texture.dispose(),[texture])
  if(scene.isolate&&!active)return null
  const y=.41+scene.exploded*(.23+(3-i)*.25)
  return <group position={[block.x,y,block.z]} onPointerOver={e=>{e.stopPropagation();hover(i)}} onPointerOut={e=>{e.stopPropagation();hover(null)}} onClick={e=>{e.stopPropagation();choose(i)}}>
    <Plate w={block.w+.06} d={block.d+.06} h={.14} color={active?'#d2ad70':'#76664e'} wire={scene.wire}/>
    <Top w={block.w} d={block.d} y={.073} texture={texture} wire={scene.wire}/>
  </group>
}
function Interconnect({s}:{s:SceneSettings}) {
  const {invalidate}=useThree()
  const trace=useMemo(()=>new THREE.CurvePath<THREE.Vector3>(),[])
  const time=useRef(0),marker=useRef<THREE.Mesh>(null)
  const y=.337
  const paths=useMemo(()=>[
    [[-1.2,y,-.42],[.12,y,-.42]],
    [[.12,y,-.43],[.12,y,.75],[1,y,.75]],
    [[1,y,.75],[1.94,y,.75],[1.94,y,-.43]]
  ].map(points=>points.map(v=>new THREE.Vector3(v[0],v[1],v[2]))),[])
  useMemo(()=>{trace.curves=paths.flatMap(points=>points.slice(1).map((p,i)=>new THREE.LineCurve3(points[i],p)));trace.updateArcLengths()},[paths,trace])
  useFrame((_,dt)=>{
    if(!s.activity||!marker.current)return
    time.current=(time.current+Math.min(dt,.1)*.18)%1
    marker.current.position.copy(trace.getPointAt(time.current));invalidate()
  })
  return <>{paths.flatMap((points,k)=>points.slice(1).map((p,i)=>{
    const a=points[i],diff=p.clone().sub(a),mid=p.clone().add(a).multiplyScalar(.5)
    return <mesh key={k+'-'+i} position={mid}><boxGeometry args={[Math.max(.034,Math.abs(diff.x)),.024,Math.max(.034,Math.abs(diff.z))]}/><meshStandardMaterial color="#c9ac77" metalness={.45}/></mesh>
  }))}{s.activity&&<mesh ref={marker}><sphereGeometry args={[.065,12,8]}/><meshBasicMaterial color="#d8d2fe"/></mesh>}</>
}
function RoutingStack({s,pick}:{s:SceneSettings;pick:(id:number)=>void}) {
  const urls=useMemo(()=>Array.from({length:7},(_,i)=>resources+`layer-${i}.webp`),[])
  const maps=useLoader(THREE.TextureLoader,urls)
  useEffect(()=>{maps.forEach(t=>{t.colorSpace=THREE.SRGBColorSpace})},[maps])
  return <>{maps.map((map,i)=>s.isolate&&i!==s.physicalLayer?null:<mesh key={i} renderOrder={i} rotation={[-Math.PI/2,0,0]} position={[0,.322+i*(.002+s.exploded*.21),0]} onClick={e=>{e.stopPropagation();pick(i)}}>
    <planeGeometry args={[6.15,6.15*710.64/1724.16]}/><meshStandardMaterial map={map} transparent alphaTest={.35} metalness={.32} roughness={.5} side={THREE.DoubleSide} wireframe={s.wire} depthWrite={false}/>
  </mesh>)}</>
}
function CameraRig({s}:{s:SceneSettings}) {
  const {camera,gl,invalidate,size}=useThree()
  const control=useRef<OrbitControls|null>(null)
  useEffect(()=>{
    const c=new OrbitControls(camera,gl.domElement)
    c.enableDamping=false;c.minDistance=3;c.maxDistance=22;c.maxPolarAngle=Math.PI*.49;c.enablePan=false
    const changed=()=>invalidate();c.addEventListener('change',changed);control.current=c
    return()=>{c.removeEventListener('change',changed);c.dispose()}
  },[camera,gl,invalidate])
  useEffect(()=>{
    const aspect=size.width/Math.max(1,size.height)
    const widthFactor=Math.min(1,aspect/1.55)
    const angle=.61+s.yaw+s.scroll*.26
    const range=9.0/(s.zoom*widthFactor)
    const y=.65+s.exploded*.38
    camera.position.set(range*Math.sin(angle),y+range*.67,range*Math.cos(angle))
    if(camera instanceof THREE.OrthographicCamera){camera.zoom=Math.min(size.width/8.7,size.height/4.9)*s.zoom;camera.updateProjectionMatrix()}
    control.current?.target.set(0,y,0);control.current?.update();camera.lookAt(0,y,0);invalidate()
  },[camera,s.orthographic,s.reset,s.yaw,s.zoom,s.scroll,size.width,size.height,invalidate,s.exploded])
  return null
}
function Assembly({s,select,hover,layer}:{s:SceneSettings;select:(i:number)=>void;hover:(i:number|null)=>void;layer:(i:number)=>void}){
  const skin=useLoader(THREE.TextureLoader,routingImage)
  useEffect(()=>{skin.colorSpace=THREE.SRGBColorSpace},[skin])
  return <>
    <ambientLight intensity={1.25}/><directionalLight position={[-3,8,4]} intensity={3.6} color="#fff2dc"/><directionalLight position={[6,3,-6]} intensity={2.5} color="#b5aed7"/>
    <hemisphereLight args={['#e4deef','#54504b',.75]}/>
    <CameraRig s={s}/>
    <group position={[0,.04,0]}><Plate w={6.59} d={2.94} h={.1} color="#403c39" wire={s.wire}/></group>
    <group position={[0,.115,0]}><Plate w={6.43} d={2.79} h={.055} color="#c3a67a" wire={s.wire}/></group>
    <group position={[0,.223,0]}><Plate w={6.31} d={2.68} h={.16} color="#3d3c43" wire={s.wire}/></group>
    {s.mode==='logic'?<>
      <Top texture={skin} w={6.15} d={2.535} y={.305} opacity={.22} wire={s.wire}/>
      {!s.isolate&&<Interconnect s={s}/>}
      {assemblies.map((b,i)=><MemoryBlock key={b.label} i={i} scene={s} choose={select} hover={hover}/>)}
    </>:<RoutingStack s={s} pick={layer}/>}
  </>
}
export default function Scene({s,select,hover,layer,onFailure}:{s:SceneSettings;select:(n:number)=>void;hover:(n:number|null)=>void;layer:(n:number)=>void;onFailure:()=>void}) {
  return <Canvas key={s.orthographic?'ortho':'perspective'} orthographic={s.orthographic} dpr={[1,1.7]} frameloop="demand" camera={{position:[5,6,8],near:.1,far:100,...(s.orthographic?{zoom:65}:{fov:34})}}
    gl={{antialias:true,alpha:true,powerPreference:'low-power'}} onCreated={({gl})=>{gl.domElement.addEventListener('webglcontextlost',e=>{if(!gl.domElement.isConnected)return;e.preventDefault();onFailure()},{once:true})}}>
    <Suspense fallback={null}><Assembly s={s} select={select} hover={hover} layer={layer}/></Suspense>
  </Canvas>
}


