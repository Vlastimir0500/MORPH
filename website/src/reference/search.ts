import { chapters, type Slug } from "./chapters";
import { entries } from "./entries";
import data from "./evidence.generated.json";
const extra: Partial<Record<Slug,string>> = {
  isa: data.sources.isa.rows.flat().join(" "),
  verification: [...data.suites["morph-cocotb-results"].map(x=>x.name), ...data.runs.flatMap(x=>x.jobs.map(j=>j.name)), "SymbiYosys ABC-PDR gating fault output-enable interlock initial reset"].join(" "),
  results: Object.keys(data.physical.corners).join(" ")+" setup hold DRC antenna results",
  reproducibility: data.artifacts.map(x=>x.name).join(" ")
};
export function searchChapters(input: string) {
  const words = input.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return chapters.filter(c=>{
    const entry = entries[c.slug];
    const text = [c.title, c.subtitle, entry.abstract, extra[c.slug] || "", ...entry.sections.flatMap(s=>[s.title, s.text, s.code || "", ...s.sources.map(k=>data.sources[k].path)])].join(" ").toLowerCase();
    return words.every(word=>text.includes(word));
  });
}
export function sectionId(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
}
