import { describe, expect, it } from "vitest";
import proof from "./evidence.generated.json";
import { chapters } from "./chapters";
import { entries } from "./entries";
import { searchChapters, sectionId } from "./search";

describe("release reference", () => {
  it("links every chapter and section to pinned source files", () => {
    expect(chapters).toHaveLength(11);
    for (const chapter of chapters) {
      const entry = entries[chapter.slug];
      expect(entry.sources.length).toBeGreaterThan(0);
      const sectionIds = entry.sections.map(s=>sectionId(s.title));
      expect(new Set(sectionIds).size).toBe(entry.sections.length);
      for (const id of [...entry.sources,...entry.sections.flatMap(s=>s.sources)]) {
        expect(proof.sources[id].sha256).toMatch(/^[0-9a-f]{64}$/);
      }
    }
  });
  it("searches body, mnemonic, proof and testcase names", () => {
    for (const [query,slug] of [["output-enable interlock","verification"],["OD_SHIFT","isa"],["test_all_eight_output_pins","verification"],["multiple wraps","results"]]) {

      expect(searchChapters(query).map(c=>c.slug)).toContain(slug);
    }
    expect(searchChapters("n0suchterm")).toEqual([]);
    expect(searchChapters("  ")).toHaveLength(11);
  });
  it("preserves successful and timed-out paths without mixing evidence", () => {
    expect(proof.contract.scenarios.map(s=>s.final_observed.fault)).toEqual([false,true]);
    expect(proof.contract.scenarios[0].observed_transitions.pin_oe[1].cycle).toBe(11);
    expect(proof.runs.every(r=>r.head_sha === proof.sha)).toBe(true);
    expect(proof.proofs).toEqual({fault:"PASS",gating:"PASS"});
  });
});
