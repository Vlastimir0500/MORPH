import type { Slug } from "./chapters";
import type report from "./evidence.generated.json";
export type Source = keyof typeof report.sources;
export type Section = { title: string; text: string; sources: Source[]; code?: string };
export type Entry = { abstract: string; sources: Source[]; sections: Section[] };
export const entries: Record<Slug, Entry> = {
  problem: {
    abstract: "A serial transaction looks simple on a logic analyzer. Each edge hides a hardware decision about which pin to drive, when to sample and how long to wait for the other device.",
    sources: ["rx","spi","i2c"],
    sections: [
      { title: "A concrete design question", text: "Compare the three firmware listings. The UART receiver waits for a falling edge and checks its start and stop bits. The SPI transmitter explicitly drives data and clock. The I²C probe alternates driving low and releasing a line, then samples an acknowledgement. Which parts of these behaviors need separate circuits?", sources:["rx","spi","i2c"] },
      { title: "Move the decision boundary", text: "MORPH fixes a small set of digital operations in RTL. A host selects their order and timing by writing a program into the device. Changing a supported interaction can then be a firmware change. The fixed instruction set, pin count and timing budget still bound that choice.", sources:["engine","top","limits"] },
    ]
  },
  insight: {
    abstract: "Write the timing down first. The compiler can then ask whether the machine can reproduce it before any pin is driven.",
    sources:["ir","multi"],
    sections:[
      { title:"From a requirement to a word", text:"In the supplied edge-timed contract, the engine drives pin zero high, waits for a rising transition, releases the output and stops. The host translates each typed operation to assembly, checks canonical encoding and evaluates success and timeout scenarios.", sources:["contract","contracts"], code:"DRIVE 0, 1\nEDGE 0, RISE, 6\nRELEASE 0\nHALT" },
      { title:"A specialized programmable datapath", text:"The program counter addresses 64 words. Arithmetic on arbitrary operands, general-purpose load/store and independent parallel pin writes are outside the encoding. Like programmable I/O sequencers, MORPH moves timing into firmware. Its specific contract comes from this machine’s fetch/execute cadence, bounded waits and explicit pin enables.", sources:["isa","ir","multi"] },
      { title:"A rejected schedule is informative", text:"A requirement to change two selected pins on one clock edge cannot be divided into two consecutive DRIVE instructions without changing the waveform. The multi-pin compiler checks for this case before assembly and emits a diagnostic.", sources:["compiler","multi"] },
    ]
  },
  architecture: {
    abstract: "Two blocks sit behind the Tiny Tapeout wrapper. The V2 engine interprets firmware and controls the bidirectional outputs. The MORPH X recorder observes synchronized digital inputs.",
    sources:["top","engine","capture"],
    sections:[
      {title:"Program the instruction store",text:"Load both bytes of each used word. With reset deasserted, ui_in[7] selects programming, ui_in[5:0] selects the address and ui_in[6] selects the high or low byte carried on uio_in. Each rising clock edge writes the selected byte. Programming resets execution to address zero and masks the external output enables. Reset preserves stored instruction words.",sources:["engine","top","isa"]},
      {title:"Fetch, execute and expose the result",text:"FETCH latches prog_mem[pc] into the instruction register. EXEC decodes the high nibble and updates state. WAIT_STATE and EDGE_WAIT may occupy additional cycles. The normal host observation port uo_out carries shift_reg. The pin interface exposes independent data and output-enable buses.",sources:["engine","top"]},
      {title:"Synchronize before observation",text:"The engine uses two clocked input stages ahead of SAMPLE and EDGE. The capture block has its own input sampling chain and records changed levels. Readback on the dedicated outputs selects stored bytes or status. It pauses capture while the execution engine can continue to drive the bidirectional pins.",sources:["engine","capture","trace","top"]},
    ]
  },
  isa: {
    abstract:"Every instruction is a 16-bit word. The upper four bits select an operation. Lower fields encode a pin, immediate, timeout, direction or address according to that operation.",
    sources:["isa","engine"],
    sections:[
      {title:"Validate the whole word",text:"Unused bits must be zero. Pin arguments must name one of eight pins. The assembler checks branch destinations against the emitted image. Hardware branches use a six-bit address and have no image-length input. A single counted loop can be active, with a backward target and count from 1 through 63.",sources:["isa","assembler"]},
      {title:"Stopping and releasing",text:"A legal HALT leaves output data and enables intact. RELEASE clears the selected output and its enable. Invalid encodings or a bounded EDGE timeout clear every enable and halt. The timeout also sets timed_out. An EDGE timeout field of zero selects unbounded waiting.",sources:["isa","engine"]},
      {title:"Programming guide",text:"Assemble a source file, inspect its encoding, then load it through the byte interface. Ensure every reachable word has been written and explicitly release pins that must return to high impedance before HALT.",sources:["assembler","isa","top"],code:"mkdir -p build\npython compiler/morph_assembler_v2.py assemble protocols/v2_uart_tx_a5.morph -o build/tx.hex\npython compiler/morph_assembler_v2.py disassemble build/tx.hex"},
    ]
  },
  protocols: {
    abstract:"The released firmware gives three different meanings to the same digital pin primitives. Follow the output-enable bus as well as the data bus to interpret each transaction.",
    sources:["selftest","isa"],
    sections:[
      {title:"UART · receive a frame",text:"The protected UART receiver waits for the falling start edge on pin zero. It checks the start level, loops over eight samples, shifts each into a byte and checks the stop level. Error paths assert pin seven. WAIT immediates belong to the timing of this particular program.",sources:["rx"]},
      {title:"SPI · set data, then clock",text:"The mode-zero A5 example selects the peripheral on pin zero, presents serial data on pin one and explicitly drives the clock on pin two. Inspect the repeated WAIT 20 instructions between clock transitions. The project also exercises modes one through three for the demonstrated frame.",sources:["spi","selftest"]},
      {title:"I²C · release the bus to listen",text:"The address probe drives SDA or SCL low and releases the line for a high level supplied by the external bus. It samples the acknowledgement on pin one, branches on that sample and follows distinct completion paths. The digital testbench supplies the bus conditions.",sources:["i2c","cocotb","limits"]},
    ]
  },
  "morph-x": {
    abstract:"The recorder reports changes in sampled levels. A host interprets those records, checks a schedule and writes the resulting V2 program back to the chip.",
    sources:["trace","multi","top"],
    sections:[
      {title:"Read eight events",text:"Each 32-bit record holds a 16-bit timestamp, an eight-bit change mask and eight sampled levels. Several inputs can change in one record. Select trace readback with ui_in[7:6] equal to 01. Bit 5 selects status, otherwise bits 4:3 choose the byte page and 2:0 choose the slot. Readback pauses recording and its time counter.",sources:["trace","capture","top"]},
      {title:"Compile relative time",text:"The host reconstructs elapsed times, selects pins and normalizes cycle zero to the first selected transition. The multi-pin IR declares a clock, sorted pins and chronologically ordered events. The compiler rejects overflow, conflicting changes, impossible gaps and programs exceeding the instruction memory.",sources:["compiler","multi"]},
      {title:"Compare the replay",text:"The replay checker compares each requested pin, value and relative cycle with the independently executed V2 model. The M4 differential tests run emitted words and identical input vectors through Verilator and compare architectural state every cycle. The M5 oracle adds independent expected transition lists and checks final release and fault status.",sources:["replaytest","differential","oracle","selftest"]},
    ]
  },
  mathematics: {
    abstract:"A requested edge is an ordered triple of cycle, pin and driven value. Exact replay requires all three components to agree after choosing a common time origin.",
    sources:["multi","compiler"],
    sections:[
      {title:"Clocked state",text:"With a loaded program, a reset trajectory and a specified sampled input sequence, the digital state advances on each clock edge. State includes the program counter, instruction register, wait and loop state, sampled and shifted bits, synchronizer history, outputs and enables. The RTL differential test uses the same pin vectors and compares the exposed architectural fields.",sources:["engine","model","differential"]},
      {title:"Compare the right events",text:"Index the requested DRIVE events in order. Subtract the cycle of the first DRIVE in each trace before comparing. Equality requires the same number of events and matching triples throughout. Final output release is checked separately. Unknown pin history before the first drive limits what this comparison establishes.",sources:["compiler","multi"]},
      {title:"Bound progress precisely",text:"An unbounded EDGE may remain in EDGE_WAIT indefinitely when the selected transition never arrives. A bounded EDGE enters fault on expiration. The temporal contract checker rejects unbounded waits when evaluating finite obligations. Neither of the two release proofs asserts that all programs eventually halt.",sources:["isa","contracts","gating","fault"]},
    ]
  },
  verification:{
    abstract:"Each check observes a different part of the machine. Read cycle comparisons, pin-level test outcomes and formal invariants with their own assumptions.",
    sources:["differential","cocotb","gating","fault"],
    sections:[
      {title:"Differential regression",text:"The Python model and Verilated engine receive the same instruction image, reset and digital inputs. The harness compares state, PC, instruction, pin data, output enables, sample, shift register, wait count, timeout and fault at every recorded cycle. A mismatch reports the first disagreeing trace index.",sources:["differential","replaytest"]},
      {title:"A historical counterexample",text:"An earlier experimental invalid-opcode persistence harness failed an assertion at step one. Its witness and the passing reset-guarded experiment remain in the frozen history. The production M6 fault harness explicitly constrains the initial reset interval.",sources:["historical","counterexample","guarded","fault"]},
    ]
  },
  "physical-design":{
    abstract:"The engineering workflow stages the Tiny Tapeout top and source files, synthesizes and routes the design, then checks its gate-level behavior and post-route reports.",
    sources:["flow","config","checks"],
    sections:[
      {title:"Process and allocation",text:"The workflow selects the IHP SG13CMOS5L PDK. The project requests an 8 × 4 Tiny Tapeout allocation. The 20 ns clock period is a timing constraint applied to the design. It describes a 50 MHz target.",sources:["flow","config","info","sdc"]},
      {title:"Follow the flow",text:"The Classic flow proceeds through synthesis, floorplanning and placement before clock tree synthesis and routing. This configuration requests a four-sink CTS cluster size and a 36 µm buffer spacing. A workflow step verifies the applied spacing and checks that antenna repair precedes the post-global-route repair, detailed routing and final timing analysis.",sources:["config","flow"]},
      {title:"Inspect physical closure",text:"The post-route checker inspects the routing and antenna counters, slew, fanout, capacitance and setup/hold violations. Tiny Tapeout runs GDS prechecks and a separate gate-level simulation. The tested electrical and geometric constraints define the scope of these results.",sources:["flow","checks","limits"]},
    ]
  },
  results:{
    abstract:"M6 combines the frozen V2 engine, bounded capture and host-side replay tools. The tables below refer to the same release commit across simulation, proof and post-route checks.",
    sources:["release","flow","formal"],
    sections:[
      {title:"Limits on observation",text:"Eight records bound the acquisition. A full buffer can overflow, reads interrupt sampling and two 16-bit timestamps cannot reveal multiple wraps between records. The recorded digital times follow synchronized inputs and the active sampling clock.",sources:["capture","trace","limits"]},
      {title:"Limits on execution",text:"There are 64 program words, a single issue slot and one active counted loop. The replay compiler supports selected push-pull schedules within those resources. Simultaneous independent drives and exact gaps of one or three clocks are outside that schedule.",sources:["engine","isa","multi"]},
      {title:"Outstanding experiments",text:"An independent challenger could supply an unseen post-freeze waveform and evaluate the observed replay using a separate oracle. The seeded Pulse Link fixtures are self-authored tests. Fabricated-device frequency, power, electrical interoperability and metastability characterization remain open measurements.",sources:["selftest","limits","plan"]},
    ]
  },
  reproducibility:{
    abstract:"Start with the exact M6 source tree. Compare the commit in every generated report and downloaded workflow record before combining the results.",
    sources:["checklist","release","qualification"],
    sections:[
      {title:"1. Check out the release",text:"Use a Linux or WSL environment and run the commands at the repository root. The engineering workflow uses Ubuntu 24.04 and Python 3.11. The simulation requirements pin pytest and Cocotb. The distro package versions and OSS CAD Suite build are selected by the workflow environment, so record your installed versions alongside a rerun.",sources:["flow","formal","deps"],code:"git clone https://github.com/Vlastimir0500/MORPH.git\ncd MORPH\ngit checkout --detach f61366b14cb5677476c5b029c5d621502015c400\ngit rev-parse HEAD\nsudo apt-get update\nsudo apt-get install -y verilator yosys iverilog make g++ python3-venv\npython3.11 -m venv .venv\n. .venv/bin/activate\npython -m pip install -r tinytapeout-template-v2/test/requirements.txt"},
      {title:"2. Run software and RTL checks",text:"The audit writes build/morph-x-m6/source-audit.json. Pytest includes generated-program and RTL differential checks. The top-level simulation produces results.xml in tinytapeout-template-v2/test. Compare test identities and pass, fail and skip counts with the archived results.",sources:["flow","release","cocotb"],code:"mkdir -p build\npython scripts/morph_x_m6_release.py audit --strict\npython -m pytest -q sim\n(cd tinytapeout-template-v2/test && make clean && make)"},
      {title:"3. Reproduce one timing program",text:"This invocation writes a typed IR, assembly, hexadecimal firmware and the model timing report into build/m4_capture. Inspect the selected pins and the relative timing of each emitted DRIVE.",sources:["multi","compiler"],code:"python compiler/morph_x_multireplay.py examples/morph_x_multipin_capture.json --pins 0 1 --output-dir build/m4_capture\nls build/m4_capture"},
      {title:"4. Run formal and physical checks",text:"Add an OSS CAD Suite environment with sby, Yosys and ABC to PATH, as in the release formal workflow. Its two prove jobs write status files under build/formal. The engineering workflow documents the ttihp27a GDS and precheck actions. The unified local runner uses an authenticated GitHub CLI to fetch the M6 GDS_logs artifact, then checks the downloaded reports and local tools.",sources:["formal","flow","qualification","checklist"],code:"bash formal/qualification/run.sh\ncat build/formal/{gating,fault}/status\npython scripts/run_full_qualification.py --github-run-id 44436083832 --output build/qualification/qualification-report.json"},
      {title:"5. Assemble the evidence",text:"The CI checker verifies the run SHA and the required job names and conclusions. Bundling requires passing source, local qualification and CI reports for this exact revision. Archived CI downloads are subject to GitHub retention.",sources:["checklist","release"],code:"python scripts/morph_x_m6_release.py check-ci --engineering 44436083832 --formal 44436083777\npython scripts/morph_x_m6_release.py bundle\nls build/morph-x-m6/morph-x-m6-evidence.zip"},
    ]
  },
};
