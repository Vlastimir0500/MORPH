/** Executable adaptation of the pinned morph_engine_v2.sv and its independent Python oracle. */
export const ISA = [
  {name:"HALT", mask:0x0fff, fields:"[11:0] reserved", example:0x0000, meaning:"Enter the terminal state and retain output data and enables."},
  {name:"DRIVE", mask:0x00fe, fields:"[11:8] pin · [7:1] reserved · [0] value", example:0x1201, meaning:"Set the selected output level and enable its driver."},
  {name:"SAMPLE", mask:0x00ff, fields:"[11:8] pin · [7:0] reserved", example:0x2100, meaning:"Copy one synchronized input bit into the sample register."},
  {name:"WAIT", mask:0x0f00, fields:"[11:8] reserved · [7:0] count", example:0x3014, meaning:"Spend count additional clocks in WAIT. A zero count advances immediately."},
  {name:"EDGE", mask:0, fields:"[11:8] pin · [7:1] timeout · [0] direction", example:0x4109, meaning:"Await a synchronized rising (1) or falling (0) edge. A zero timeout waits indefinitely."},
  {name:"SHIFT", mask:0x0fff, fields:"[11:0] reserved", example:0x5000, meaning:"Shift the sampled bit into bit 0 of the eight-bit shift register."},
  {name:"BRANCH", mask:0x0fc0, fields:"[11:6] reserved · [5:0] target", example:0x6001, meaning:"Load the target address into the program counter."},
  {name:"RELEASE", mask:0x00ff, fields:"[11:8] pin · [7:0] reserved", example:0x7100, meaning:"Clear the selected output value and output enable."},
  {name:"BRANCH_SAMPLE", mask:0x0f40, fields:"[11:8] reserved · [7] expected · [6] reserved · [5:0] target", example:0x8081, meaning:"Branch when the one-bit sample register equals the expected value."},
  {name:"LOOP", mask:0, fields:"[11:6] count · [5:0] backward target", example:0x90c0, meaning:"Repeat a region for 1–63 total passes. A conflicting active loop faults."},
  {name:"LOAD_IMM", mask:0x0f00, fields:"[11:8] reserved · [7:0] immediate", example:0xa0a5, meaning:"Replace the shift register with the eight-bit immediate."},
  {name:"OD_SHIFT", mask:0x00ff, fields:"[11:8] pin · [7:0] reserved", example:0xb200, meaning:"Use the MSB to select pull-low (0) or release (1), then shift left."},
  {name:"DRIVE_SHIFT", mask:0x00ff, fields:"[11:8] pin · [7:0] reserved", example:0xc200, meaning:"Drive the previous MSB on the selected output and shift left."},
] as const;

export const HEX = (v: number, width = 2) => v.toString(16).toUpperCase().padStart(width, "0");
export const PHASES = ["FETCH", "EXEC", "WAIT", "EDGE_WAIT", "HALT"] as const;
export interface Registers {
  phase:number; pc:number; ir:number; out:number; oe:number; sample:number;
  shift:number; wait:number; timedOut:boolean; fault:boolean;
  sync1:number; sync2:number; previous:number;
  loop:boolean; loopPC:number; target:number; remaining:number;
}
export const reset = ():Registers => ({
  phase:0, pc:0, ir:0, out:0, oe:0, sample:0, shift:0, wait:0, timedOut:false, fault:false,
  sync1:0, sync2:0, previous:0, loop:false, loopPC:0, target:0, remaining:0,
});
export function decode(word:number, pc:number) {
  const op = word >>> 12, spec = ISA[op], pin = (word >>> 8) & 15;
  const target = word & 63, count = (word >>> 6) & 63, value = word & 1;
  const low = word & 255, timeout = low >>> 1, expect = (word >>> 7) & 1;
  let error = "";
  if (!spec) error = "Unsupported opcode";
  else if ((word & spec.mask) !== 0) error = "Reserved bits must be zero";
  else if ([1,2,4,7,11,12].includes(op) && pin > 7) error = "Pin selector must be 0–7";
  else if (op === 9 && (count === 0 || target >= pc)) error = "LOOP requires count ≥ 1 and a backward target";
  const operands = ["",pin+", "+value,""+pin,""+low,pin+", "+(value ? "RISE" : "FALL")+", "+(timeout||"FOREVER"),"",""+target,""+pin,expect+", "+target,count+", "+target,"0x"+HEX(low),""+pin,""+pin];
  const asm = spec ? (spec.name+" "+operands[op]).trim() : "RESERVED";
  return {op,spec,pin,target,count,value,low,timeout,expect,error,asm};
}
export function tick(s:Registers, words:readonly number[], pins:number):Registers {
  const next = {...s, sync1:pins, sync2:s.sync1, previous:s.sync2};
  const advance = () => { next.pc = (s.pc+1)&63; next.phase = 0; };
  const fail = () => { next.fault = true; next.oe = 0; next.phase = 4; };
  const d = decode(s.ir, s.pc);
  const bit = 1 << (d.pin & 7);
  const branch = () => {
    if (s.loop && (d.target < s.target || d.target > s.loopPC)) {
      next.loop = false; next.remaining = 0;
    }
    next.pc = d.target; next.phase = 0;
  };
  if (s.phase === 0) {
    next.ir = words[s.pc] ?? 0;
    next.phase = 1;
  } else if (s.phase === 2) {
    next.wait = Math.max(0,s.wait-1);
    if (s.wait <= 1) advance();
  } else if (s.phase === 3) {
    const changed = (s.sync2 ^ s.previous) & bit;
    if (changed && Number(Boolean(s.sync2 & bit)) === d.value) {
      next.wait = 0; advance();
    } else if (s.wait) {
      next.wait = s.wait-1;
      if (next.wait === 0) { next.timedOut = true; fail(); }
    }
  } else if (s.phase === 1) {
    if (d.error) {
      if (d.op === 9) { next.loop = false; next.remaining = 0; }
      fail(); return next;
    }
    advance();
    switch (d.op) {
      case 0: next.phase = 4; next.pc = s.pc; break;
      case 1: next.out = d.value ? s.out | bit : s.out & ~bit; next.oe |= bit; break;
      case 2: next.sample = Number(Boolean(s.sync2 & bit)); break;
      case 3: if (d.low) { next.wait = d.low; next.phase = 2; next.pc = s.pc; } break;
      case 4: next.wait = d.timeout; next.phase = 3; next.pc = s.pc; break;
      case 5: next.shift = ((s.shift << 1)|s.sample)&255; break;
      case 6: branch(); break;
      case 7: next.out &= ~bit; next.oe &= ~bit; break;
      case 8: if (s.sample === d.expect) branch(); break;
      case 9:
        if (!s.loop && d.count > 1) {
          next.loop = true; next.loopPC = s.pc; next.target = d.target;
          next.remaining = d.count-1; next.pc = d.target;
        } else if (s.loop && s.loopPC !== s.pc) {
          next.loop = false; next.remaining = 0; next.pc = s.pc; fail();
        } else if (s.loop && s.remaining > 1) {
          next.remaining--; next.pc = s.target;
        } else {
          next.loop = false; next.remaining = 0;
        }
        break;
      case 10: next.shift = d.low; break;
      case 11:
        next.out &= ~bit; next.oe = s.shift & 128 ? s.oe & ~bit : s.oe | bit;
        next.shift = (s.shift << 1)&255; break;
      case 12:
        next.out = s.shift & 128 ? s.out | bit : s.out & ~bit; next.oe |= bit;
        next.shift = (s.shift << 1)&255; break;
    }
  }
  return next;
}

export interface Program {
  id:string; label:string; source:string; sourcePath:string; words:number[];
  samples:number; runs:number[][]; tracePath:string; traceRtl:string; modelDigest:string;
}
export interface Frame {state:Registers; stimulus:number; observedOut:number; observedOE:number; sda:number; scl:number}
export function execute(p:Program):Frame[] {
  let state = reset(), run = 0;
  return Array.from({length:p.samples}, (_,i) => {
    if (run+1 < p.runs.length && p.runs[run+1][0] <= i+1) run++;
    const [,stimulus,observedOut,observedOE,sda,scl] = p.runs[run] ?? [0,0,0,0,0,0];
    state = tick(state, p.words, stimulus);
    return {state,stimulus,observedOut,observedOE,sda,scl};
  });
}
export const oracleFields = (s:Registers) => [s.phase,s.pc,s.ir,s.out,s.oe,s.sample,s.shift,s.wait,+s.timedOut,+s.fault];
