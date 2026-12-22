// MORPH temporal theorems, checked against the protected production RTL.
//
// This file is textually included immediately before `endmodule` of a
// generated proof copy of rtl/morph_temporal_engine.sv (see make_proof_copy.py).
// The generator verifies the protected SHA-256 first and changes nothing else,
// so every property below speaks about the exact production state machine.
//
//   T1  Cost model:  EXEC(i+1) - EXEC(i) = 2, n+2 (WAIT n), or k+2 (EDGE,
//       1 <= k, and k <= timeout when bounded).
//   T2  Quantization: in fault-free execution, two consecutive changes of
//       (pin_out, pin_oe) are never 1 or 3 cycles apart; the gap set is
//       {2} U [4, inf).  (Covers show 2, 4 and 5 are reachable and that 3 is
//       reachable once a fault is allowed, so the hypothesis is necessary.)
//   T3  Reset completeness: one reset (or program-mode) cycle puts every
//       execution register in a fixed value.  Execution after reset is then a
//       function of program memory and the synchronized input history only.
//   T4  Edge latency: the instruction after a detected EDGE executes exactly
//       four clock edges after the first edge that sampled the new pin level.
//   T5  Wait-state progress: WAIT and bounded EDGE leave their wait state
//       within the encoded bound.

`ifdef FORMAL
    reg f_init = 1'b1;
    reg [3:0] f_age = 4'd0;
    always @(posedge clk) begin
        f_init <= 1'b0;
        if (f_age != 4'hF)
            f_age <= f_age + 4'd1;
    end
    always @* if (f_init) assume (!rst_n);

    wire f_run = rst_n && !program_mode;

    // ------------------------------------------------------------------ T1
    reg        f_have_prev = 1'b0;
    reg [15:0] f_prev_ir = 16'd0;
    reg [9:0]  f_since_exec = 10'd0;
    always @(posedge clk) begin
        if (!f_run) begin
            f_have_prev <= 1'b0;
            f_since_exec <= 10'd0;
        end else if (state == EXEC) begin
            f_have_prev <= 1'b1;
            f_prev_ir <= ir;
            f_since_exec <= 10'd1;
        end else if (f_since_exec != 10'h3FF) begin
            f_since_exec <= f_since_exec + 10'd1;
        end
    end
    wire [3:0] f_prev_op = f_prev_ir[15:12];

    always @* begin
        if (!f_init && f_run && state == EXEC && f_have_prev) begin
            if (f_prev_op == 4'h3) begin
                T1_wait_cost: assert (f_since_exec == {2'b00, f_prev_ir[7:0]} + 10'd2);
            end else if (f_prev_op == 4'h4) begin
                T1_edge_min: assert (f_since_exec >= 10'd3);
                if (f_prev_ir[7:1] != 7'd0)
                    T1_edge_max: assert (f_since_exec <= {3'b000, f_prev_ir[7:1]} + 10'd2);
            end else begin
                T1_unit_cost: assert (f_since_exec == 10'd2);
            end
        end
    end

    // ------------------------------------------------------------------ T2
    reg [7:0] f_prev_out = 8'd0;
    reg [7:0] f_prev_oe = 8'd0;
    reg       f_run_d = 1'b0;
    reg [2:0] f_since_chg = 3'd7;   // 7 = "no change within the last 6 cycles"
    always @(posedge clk) begin
        f_prev_out <= pin_out;
        f_prev_oe <= pin_oe;
        f_run_d <= f_run;
    end
    // f_chg: the clock edge into this cycle was an execution step and it
    // changed the output registers.
    wire f_chg = !f_init && f_run_d && ((pin_out != f_prev_out) || (pin_oe != f_prev_oe));
    always @(posedge clk) begin
        if (!f_run)
            f_since_chg <= 3'd7;
        else if (f_chg)
            f_since_chg <= 3'd1;
        else if (f_since_chg != 3'd7)
            f_since_chg <= f_since_chg + 3'd1;
    end
    always @* begin
        if (f_chg && !fault && f_since_chg != 3'd7) begin
            T2_no_gap_1: assert (f_since_chg != 3'd1);
            T2_no_gap_3: assert (f_since_chg != 3'd3);
        end
    end

    // ------------------------------------------------------------------ T3
    always @* begin
        if (!f_init && !f_run_d && f_age >= 4'd2) begin
            T3_reset: assert (state == FETCH && pc == 6'd0 && ir == 16'd0 &&
                              wait_count == 8'd0 && loop_active == 1'b0 &&
                              loop_remaining == 6'd0 && loop_pc == 6'd0 &&
                              loop_target == 6'd0 && pin_out == 8'd0 &&
                              pin_oe == 8'd0 && sample_reg == 1'b0 &&
                              shift_reg == 8'd0 && fault == 1'b0 &&
                              timed_out == 1'b0);
        end
    end

    // ------------------------------------------------------------------ T4
    reg [7:0] f_in1 = 8'd0, f_in2 = 8'd0, f_in3 = 8'd0, f_in4 = 8'd0, f_in5 = 8'd0;
    always @(posedge clk) begin
        f_in1 <= pin_in;
        f_in2 <= f_in1;
        f_in3 <= f_in2;
        f_in4 <= f_in3;
        f_in5 <= f_in4;
    end
    wire [2:0] f_edge_pin = f_prev_ir[10:8];
    always @* begin
        if (!f_init && f_age >= 4'd6 && f_run && state == EXEC && f_have_prev && f_prev_op == 4'h4) begin
            T4_edge_level_new: assert (f_in4[f_edge_pin] == f_prev_ir[0]);
            T4_edge_level_old: assert (f_in5[f_edge_pin] != f_prev_ir[0]);
        end
    end

    // ------------------------------------------------------------------ T5
    always @* begin
        if (!f_init && f_run && state == WAIT_STATE && f_have_prev)
            T5_wait_bounded: assert (f_since_exec <= 10'd256);
        if (!f_init && f_run && state == EDGE_WAIT && f_have_prev && ir[7:1] != 7'd0)
            T5_edge_bounded: assert (f_since_exec <= 10'd127);
    end

    // ------------------------------------------------------------- lemmas
    // Inductive strengthening for T1/T5.  Each lemma is itself proved; they
    // state the exact phase relation between the monitor counter and the
    // engine's own wait counter.
    always @* begin
        if (!f_init && f_run) begin
            if (state == WAIT_STATE || state == EDGE_WAIT) begin
                L_wait_has_exec: assert (f_have_prev && f_prev_ir == ir);
            end
            if (state == WAIT_STATE) begin
                L_wait_phase: assert ({2'b00, wait_count} + f_since_exec == {2'b00, ir[7:0]} + 10'd1);
                L_wait_op: assert (ir[15:12] == 4'h3 && ir[7:0] != 8'd0);
            end
            if (state == EDGE_WAIT) begin
                L_edge_op: assert (ir[15:12] == 4'h4);
                if (ir[7:1] != 7'd0)
                    L_edge_phase: assert ({2'b00, wait_count} + f_since_exec == {3'b000, ir[7:1]} + 10'd1);
                else
                    L_edge_unbounded: assert (wait_count == 8'd0 && f_since_exec >= 10'd1);
            end
            if (state == FETCH && f_have_prev) begin
                L_fetch_ir: assert (ir == f_prev_ir);
                if (f_prev_op == 4'h3)
                    L_fetch_wait: assert (f_since_exec == {2'b00, f_prev_ir[7:0]} + 10'd1);
                else if (f_prev_op == 4'h4) begin
                    L_fetch_edge_min: assert (f_since_exec >= 10'd2);
                    if (f_prev_ir[7:1] != 7'd0)
                        L_fetch_edge_max: assert (f_since_exec <= {3'b000, f_prev_ir[7:1]} + 10'd1);
                end else
                    L_fetch_unit: assert (f_since_exec == 10'd1);
            end
            if (state == EXEC && f_have_prev)
                L_exec_after_fetch: assert (f_since_exec >= 10'd2);
            if (state == FETCH && f_have_prev && f_prev_op == 4'h4 && f_age >= 4'd5) begin
                L_fetch_edge_seen_new: assert (f_in3[f_edge_pin] == f_prev_ir[0]);
                L_fetch_edge_seen_old: assert (f_in4[f_edge_pin] != f_prev_ir[0]);
            end
            if (state == EXEC && !f_have_prev)
                L_first_exec: assert (pc == 6'd0);
        end
    end

    // Synchronizer history: the engine's synchronizer and previous-value
    // registers are exactly the delayed input (they are clocked every cycle,
    // independent of reset and program mode).
    always @* begin
        if (f_age >= 4'd3) begin
            L_sync1: assert (pin_sync_1 == f_in1);
            L_sync2: assert (pin_sync_2 == f_in2);
            L_prev: assert (pin_prev == f_in3);
        end
    end

    // ------------------------------------------------------------- covers
    always @* begin
        if (!f_init) begin
            C_gap2: cover (f_chg && !fault && f_since_chg == 3'd2);
            C_gap4: cover (f_chg && !fault && f_since_chg == 3'd4);
            C_gap5: cover (f_chg && !fault && f_since_chg == 3'd5);
            C_gap3_with_fault: cover (f_chg && fault && f_since_chg == 3'd3);
            C_edge_exec: cover (f_run && state == EXEC && f_have_prev && f_prev_op == 4'h4);
            C_wait_exec: cover (f_run && state == EXEC && f_have_prev && f_prev_op == 4'h3 && f_prev_ir[7:0] == 8'd3);
        end
    end
`endif
