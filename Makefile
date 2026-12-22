# MORPH: entry points for the tests, proofs and generated results.
# Tool requirements are listed in docs/reproducibility.md.

PYTHON ?= python3

.DEFAULT_GOAL := help
.PHONY: help demo test cocotb protocols protocols-rtl protocols-gl formal benchmarks figures audit check

help:            ## List the targets
	@awk -F':.*## ' '/^[a-z-]+:.*## / {printf "  %-15s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

demo:            ## Run the software demonstration
	$(PYTHON) scripts/protocol_demo.py

test:            ## Run the model, compiler, RTL differential and trace contract tests
	$(PYTHON) -m pytest -q tests
	$(PYTHON) -m unittest discover -s traceforge -p 'test_*.py'

cocotb:          ## Run the top-level cocotb suite
	$(MAKE) -C tinytapeout/test clean
	$(MAKE) -C tinytapeout/test
	! grep -Eq '<(failure|error)' tinytapeout/test/results.xml

protocols: protocols-rtl protocols-gl  ## Run the synthesized protocols on RTL and netlist

protocols-rtl:   ## Run the synthesized protocols on the RTL
	bash scripts/run_protocol_hardware_tests.sh rtl

protocols-gl:    ## Run the synthesized protocols on the signed-off netlist
	bash scripts/run_protocol_hardware_tests.sh gl

formal:          ## Run the safety and timing proofs
	bash formal/safety/run.sh
	bash formal/temporal/run.sh

benchmarks:      ## Regenerate the benchmark data and compare with the committed file
	$(PYTHON) scripts/benchmark_protocol_execution.py
	git diff --exit-code reports/protocol-benchmarks.csv

figures:         ## Regenerate the SVG figures from repository data
	bash assets/src/make_assets.sh
	$(PYTHON) scripts/render_result_figures.py

audit:           ## Check protected files, required files and documentation links
	$(PYTHON) scripts/audit_submission.py
	$(PYTHON) scripts/release_evidence.py audit --strict

check: test audit benchmarks  ## Run the checks that need only Python and Verilator
