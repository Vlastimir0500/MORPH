"""Import paths shared by the test suite."""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
for directory in ("compiler", "models", "scripts", "prototype/compiler", "prototype/models"):
    path = str(ROOT / directory)
    if path not in sys.path:
        sys.path.insert(0, path)
