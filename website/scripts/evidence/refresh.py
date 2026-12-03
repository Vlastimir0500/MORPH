"""Refresh the immutable, compact inputs used by the offline documentation build."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import subprocess
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ARCHIVE = HERE / "archive"
REPO = "Vlastimir0500/MORPH"
SHA = "f61366b14cb5677476c5b029c5d621502015c400"
RUNS = [44436083832, 44436083777]
NAMES = {"morph-cocotb-results", "gatelevel_test_results", "morph-v2-formal-proofs", "morph-physical-signoff-gate", "morph-v2-contract-evidence", "precheck_reports"}
def api(fragment):
    return json.loads(subprocess.check_output(["gh", "api", f"repos/{REPO}/{fragment}"], text=True))

def selected(obj, keys):
    return {key: obj[key] for key in keys.split()}

def archive_file(a):
    dest = ARCHIVE / (a["name"] + ".zip")
    if dest.exists() and "sha256:" + hashlib.sha256(dest.read_bytes()).hexdigest() == a["digest"]:
        return
    data = urllib.request.urlopen(f"https://nightly.link/{REPO}/actions/artifacts/{a['id']}.zip", timeout=60).read()
    if "sha256:" + hashlib.sha256(data).hexdigest() != a["digest"]:
        raise ValueError(f"Archive checksum mismatch for {a['name']}")
    (ARCHIVE / (a["name"] + ".zip")).write_bytes(data)

def main():
    result = {"tag": "morph-x-m6-v0.7", "sha": SHA, "runs": [], "artifacts": []}
    for number in RUNS:
        run = api(f"actions/runs/{number}")
        if run["head_sha"] != SHA or run["conclusion"] != "success":
            raise ValueError("Unexpected release run")
        item = selected(run, "id name head_sha html_url conclusion")
        item["jobs"] = [selected(j, "id name head_sha conclusion html_url") for j in api(f"actions/runs/{number}/jobs")["jobs"]]
        result["runs"].append(item)
        for a in api(f"actions/runs/{number}/artifacts")["artifacts"]:
            if a["name"] in NAMES:
                result["artifacts"].append({**selected(a, "id name digest"), "run": number})
    if {a['name'] for a in result['artifacts']} != NAMES:
        raise ValueError("Incomplete artifact inventory")
    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(archive_file, result["artifacts"]))
    (ARCHIVE / "ci.json").write_text(json.dumps(result, indent=2)+"\n", encoding="utf8")
if __name__ == "__main__":
    main()
