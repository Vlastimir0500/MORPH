"""Regression tests for source and artifact provenance validation."""
import json
from pathlib import Path
import shutil
import tempfile
import unittest
from extract import ARCHIVE, build

class EvidenceValidation(unittest.TestCase):
    def test_digest_mismatch_stops_extraction(self):
        with tempfile.TemporaryDirectory() as tmp:
            mirror = Path(tmp)/"archive"
            shutil.copytree(ARCHIVE, mirror)
            (mirror/"morph-cocotb-results.zip").write_bytes(b"changed")
            with self.assertRaisesRegex(ValueError,"integrity mismatch"):
                build(mirror)

    def test_other_commit_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            mirror = Path(tmp)/"archive"
            shutil.copytree(ARCHIVE, mirror)
            record = json.loads((mirror/"ci.json").read_text())
            record["runs"][0]["jobs"][0]["head_sha"] = "0"*40
            (mirror/"ci.json").write_text(json.dumps(record))
            with self.assertRaisesRegex(ValueError,"another revision"):
                build(mirror)

if __name__ == "__main__":
    unittest.main()
