"""Construct report metadata from the checked-in, SHA-256-verified M6 artifact bytes."""
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile
from sources import SHA, capture

HERE = Path(__file__).resolve().parent
ARCHIVE = HERE / "archive"
OUT = HERE.parents[1] / "src/reference/evidence.generated.json"
def build(root=ARCHIVE, git=False):
    ci = json.loads((root / "ci.json").read_bytes())
    sources = json.loads((root / "sources.json").read_bytes())
    if git and sources != capture():
        raise ValueError("The source references differ from the pinned Git blobs.")
    required = {
        44436083832: {"rtl-regression", "tinytapeout-rtl", "gds", "precheck", "gate-level-test", "Final post-route physical gate"},
        44436083777: {"formal-qualification"}
    }
    if ci["sha"] != SHA or {r["id"] for r in ci["runs"]} != set(required):
        raise ValueError("Unexpected release or workflow runs")
    for run in ci["runs"]:
        jobs = run["jobs"]
        if {j["name"] for j in jobs} != required[run["id"]] or len(jobs) != len(required[run["id"]]):
            raise ValueError("Incomplete workflow jobs")
        if any(v["conclusion"] != "success" or v["head_sha"] != SHA for v in [run,*jobs]):
            raise ValueError("Workflow evidence belongs to another revision or is incomplete")
    report = {**ci, "sources":sources, "suites":{}, "proofs":{}}
    for a in ci["artifacts"]:
        path = root / (a["name"]+".zip")
        if "sha256:"+hashlib.sha256(path.read_bytes()).hexdigest() != a["digest"]:
            raise ValueError("Artifact integrity mismatch: "+a["name"])
        with ZipFile(path) as z:
            if "results.xml" in z.namelist():
                cases = ElementTree.fromstring(z.read("results.xml")).findall(".//testcase")
                report["suites"][a["name"]] = [
                    {"name": c.attrib["name"], "line": c.attrib.get("lineno",""),
                     "status": next((k for k in ("failure","error","skipped") if c.find(k) is not None), "passed")} for c in cases
                ]
            elif a["name"] == "morph-v2-formal-proofs":
                for name in ["fault","gating"]:
                    report["proofs"][name] = z.read(name+"/status").decode().split()[0]
            elif a["name"] == "morph-physical-signoff-gate":
                report["physical"] = json.loads(z.read("physical-signoff-gate.json"))
            elif a["name"] == "morph-v2-contract-evidence":
                report["contract"] = json.loads(z.read("v2_edge_timed_release.contract-report.json"))
    if not all([report.get("contract"), report.get("physical"), len(report["proofs"]) == 2, len(report["suites"]) == 3]):
        raise ValueError("Missing engineering artifact")
    dest = root / "submission"
    manifest = json.loads((dest / "manifest.json").read_bytes())
    for member, digest in manifest["members"].items():
        raw = (dest / Path(member).name).read_bytes()
        # Preserve original archive bytes across operating systems.
        if hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError("Submission member digest mismatch: " + member)
    provenance = json.loads((dest / "commit_id.json").read_bytes())
    if provenance["commit"] != SHA or provenance["workflow_url"] != ci["runs"][0]["html_url"]:
        raise ValueError("Unexpected submission revision")
    stats = (dest / "synthesis-stats.txt").read_text()
    report["submission"] = {
        "manifest": manifest, "toolchain": json.loads((dest / "pdk.json").read_bytes()),
        "cells": int(re.search(r"(?m)^\s*(\d+)\s+\S+ cells$", stats)[1]),
        "area": float(re.search(r"Chip area for module .*?: ([\d.]+)",stats)[1]),
        "sequentialArea": float(re.search(r"sequential elements: ([\d.]+)",stats)[1]),
        "sequentialPercent": float(re.search(r"sequential elements: .*?\(([\d.]+)%\)",stats)[1])
    }
    return report

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--git",action="store_true")
    parser.add_argument("--check",action="store_true")
    args = parser.parse_args()
    content = json.dumps(build(git=args.git),indent=2,ensure_ascii=False)+"\n"
    if args.check:
        if not OUT.exists() or OUT.read_text(encoding="utf8") != content:
            sys.exit("Evidence index is stale. Run node scripts/evidence/extract.mjs.")
    else:
        OUT.write_text(content,encoding="utf8")
    print("Validated M6 evidence, 7 CI jobs, 6 archived artifacts and pinned source index")
if __name__ == "__main__":
    main()
