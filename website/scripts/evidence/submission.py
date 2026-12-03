"""Import small original report members from the hash-pinned Tiny Tapeout submission ZIP."""
import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
ARCHIVE_SHA256 = "1e2e67642460c50a6688197d00a3a26ddf518d4adf5e6c69e4e6ef8e967f0a70"
MEMBERS = {
    "synthesis-stats.txt": "tt_submission/stats/synthesis-stats.txt",
    "commit_id.json": "tt_submission/commit_id.json",
    "pdk.json": "tt_submission/pdk.json"
}
def extract(path):
    if hashlib.sha256(path.read_bytes()).hexdigest() != ARCHIVE_SHA256:
        raise ValueError("M6 submission checksum mismatch")
    dest = HERE/"archive/submission"
    dest.mkdir(exist_ok=True)
    manifest = {"artifactId":14493101485,"packageSha256":ARCHIVE_SHA256,"members":{}}
    with ZipFile(path) as archive:
        for label, key in MEMBERS.items():
            payload = archive.read(key)
            (dest/label).write_bytes(payload)
            manifest["members"][key]=hashlib.sha256(payload).hexdigest()
    (dest/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf8")
if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("archive",type=Path)
    extract(p.parse_args().archive)
