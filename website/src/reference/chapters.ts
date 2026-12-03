export const chapters = [
  { slug: "problem", title: "The problem", subtitle: "Where protocol decisions live" },
  { slug: "insight", title: "The MORPH insight", subtitle: "A program of timed pin operations" },
  { slug: "architecture", title: "Architecture", subtitle: "From the host loader to the pins" },
  { slug: "isa", title: "Temporal instruction set", subtitle: "The canonical V2 word format" },
  { slug: "protocols", title: "Protocol execution", subtitle: "Firmware for UART, SPI and I²C" },
  { slug: "morph-x", title: "MORPH X", subtitle: "From input changes to replayable firmware" },
  { slug: "mathematics", title: "Mathematical foundations", subtitle: "When an edge schedule fits the machine" },
  { slug: "verification", title: "Verification", subtitle: "From observable behavior to proof obligations" },
  { slug: "physical-design", title: "Physical design", subtitle: "From SystemVerilog to routed geometry" },
  { slug: "results", title: "Results and limitations", subtitle: "What the release evidence establishes" },
  { slug: "reproducibility", title: "Reproducibility", subtitle: "Rebuild the M6 evidence chain" },
] as const;
export type Slug = typeof chapters[number]["slug"];
