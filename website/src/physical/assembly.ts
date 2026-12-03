import {resources} from './data'
export const assemblies = [
  {label:'Instruction memory', signal:'prog_mem[0:63]', file:'rtl/morph_engine_v2.sv', text:'The host writes either byte of a 16-bit instruction. FETCH reads the word addressed by the six-bit program counter into the instruction register.', relation:'Host write port → instruction register', x:-1.8,z:0,w:2.3,d:1.8},
  {label:'Temporal engine', signal:'state / ir / pc', file:'rtl/morph_engine_v2.sv', text:'FETCH and EXEC alternate for ordinary instructions. WAIT_STATE and EDGE_WAIT account for explicit delays and input-dependent progress.', relation:'Instruction register → decoded state transition',x:.14,z:-.43,w:1.32,d:1.09},
  {label:'Event capture', signal:'morph_x_trace_capture', file:'tinytapeout-template-v2/src/morph_x_trace_capture.sv', text:'Synchronized pin samples enter the bounded event recorder. The host selects a slot and byte for readback through the top-level interface.', relation:'Pin samples → event memory → host readback',x:1.94,z:-.43,w:1.43,d:1.09},
  {label:'Pin interface', signal:'uio_out / uio_oe', file:'tinytapeout-template-v2/src/project.v', text:'The wrapper routes the engine output values to the protocol pins and gates output enable with reset, top-level enable and program mode.',relation:'Engine drive state → eight bidirectional pins',x:1.00,z:.76,w:3.31,d:.64}
]
export interface SceneSettings {
  mode:'logic'|'routing'; selection:number; physicalLayer:number; exploded:number; isolate:boolean
  orthographic:boolean; wire:boolean; activity:boolean; zoom:number; yaw:number; reset:number; scroll:number
}
export const routingImage=resources+'routing.webp'
