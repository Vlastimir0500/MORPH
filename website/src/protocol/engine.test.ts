import { describe, expect, it } from "vitest";
import fixtures from "./fixtures.json";
import { decode, execute, ISA, oracleFields, reset, tick } from "./engine";

async function fingerprint(rows:number[][]) {
  const data = new TextEncoder().encode(JSON.stringify(rows));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256",data));
  return Array.from(digest,n=>n.toString(16).padStart(2,"0")).join("");
}

describe("cycle-accurate browser execution",()=>{
  for(const program of fixtures.programs){
    it("matches every M6 Python snapshot for "+program.label,async ()=>{
      const frames=execute(program);
      expect(frames).toHaveLength(program.samples);
      expect(await fingerprint(frames.map(f=>oracleFields(f.state)))).toBe(program.modelDigest);
      if(program.tracePath) {
        expect(frames.findIndex(f=>f.state.out!==f.observedOut||f.state.oe!==f.observedOE)).toBe(-1);
      }
    });
  }
  for(const [index,probe] of fixtures.probes.entries()){
    it("matches the reference edge/control-flow fixture "+index,async ()=>{
      let s=reset();
      const rows=probe.inputs.map(p=>{s=tick(s,probe.words,p);return oracleFields(s);});
      expect(await fingerprint(rows)).toBe(probe.digest);
    });
  }
  it("preserves drive and release order for the generated two-pin replay",()=>{
    const replay=fixtures.replay, words=replay.hex.trim().split(/\s+/).map(w=>parseInt(w,16));
    let state=reset(), cycle=1;
    const drives:{cycle:number;pin:number;value:number}[]=[];
    while(state.phase!==4 && cycle<100) {
      const before=state;
      state=tick(state,words,0);
      cycle++;
      if(before.phase===1 && before.ir>>>12===1) {
        const {pin}=decode(before.ir,before.pc);
        expect((state.oe>>>pin)&1).toBe(1);
        drives.push({cycle,pin,value:(state.out>>>pin)&1});
      }
    }
    const first=drives[0].cycle;
    expect(drives.map(e=>({...e,cycle:e.cycle-first}))).toEqual(replay.ir.events);
    expect(cycle).toBe(replay.report.verification.halt_model_cycle);
    expect(state.oe).toBe(0);
    expect(state.fault).toBe(false);
  });
  it("rejects every individual reserved bit while accepting canonical examples",()=>{
    for(const row of ISA) {
      expect(decode(row.example,1).error).toBe("");
      for(let bit=0;bit<12;bit++) if(row.mask & (1<<bit)) {
        expect(decode(row.example|(1<<bit),1).error).toContain("Reserved bits");
      }
    }
    expect(decode(0xd000,0).error).toContain("Unsupported");
    expect(decode(0x9802,2).error).toContain("backward");
    expect(decode(0x1f01,0).error).toContain("Pin selector");
  });
});
