#!/usr/bin/env python3
"""Offline structural, privacy, and README link audit for MORPH X submission.

This script does NOT prove ASIC functionality or replace GDS/precheck/formal CI.
"""
from __future__ import annotations

import gzip
import hashlib
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import unquote
import zlib

ROOT = Path(__file__).resolve().parents[1]
RTL_SHA = 'ebaad3f79ba71e2f958133a92d7d24a269396c161d89b4f51fda201d0895de98'
FW_SHA = '5a61cb59f5ccfabe6c10e92fc70b94a8bf3da34a136b76e1cc6e07adecb2ac5a'
REQUIRED_FILES = [
    'README.md', 'SUBMISSION.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md',
    'docs/AI_ASSISTANCE_DISCLOSURE.md', 'assets/readme/PROVENANCE.md',
    'rtl/morph_engine_v2.sv', 'protocols/v2_uart_rx_a6.hex',
    'compiler/morph_assembler_v2.py', 'compiler/morph_x_multireplay.py',
    'examples/morph_x_pulse_link_challenge.json',
    'tinytapeout-template-v2/src/project.v',
    'tinytapeout-template-v2/src/morph_engine.sv',
    'tinytapeout-template-v2/src/morph_x_trace_capture.sv',
    'tinytapeout-template-v2/info.yaml',
    'tinytapeout-template-v2/LICENSE',
    'formal/qualification/run.sh',
    'scripts/check_physical_signoff.py',
    'docs/MORPH_X_M6_LIMITATIONS.md',
    'docs/MORPH_X_PROTOCOL_ZERO_EVIDENCE_CHECKLIST.md',
    '.github/workflows/morph-engineering.yml',
    '.github/workflows/morph-formal-qualification.yml',
]
errors: list[str] = []
warnings: list[str] = []

def fail(message: str) -> None:
    errors.append(message)

def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()

def tracked_files() -> list[Path]:
    paths = subprocess.check_output(
        ['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'],
        cwd=ROOT,
    ).split(b'\0')
    return [ROOT / os.fsdecode(p) for p in paths if p]

for relative in REQUIRED_FILES:
    if not (ROOT / relative).is_file():
        fail(f'Missing required file: {relative}')
    elif not (ROOT / relative).read_bytes().strip():
        warnings.append(f'Required file is empty: {relative}')
if (ROOT / 'README.txt').exists():
    fail('Obsolete README.txt remains at root')

if (ROOT / 'rtl/morph_engine_v2.sv').exists():
    if sha256(ROOT / 'rtl/morph_engine_v2.sv') != RTL_SHA:
        fail('Protected production RTL SHA256 differs from frozen qualified baseline')
if (ROOT / 'protocols/v2_uart_rx_a6.hex').exists():
    if sha256(ROOT / 'protocols/v2_uart_rx_a6.hex') != FW_SHA:
        fail('Protected UART firmware SHA256 differs from frozen qualified baseline')
if (ROOT / 'rtl/morph_engine_v2.sv').exists() and (ROOT / 'tinytapeout-template-v2/src/morph_engine.sv').exists():
    if (ROOT / 'rtl/morph_engine_v2.sv').read_bytes() != (ROOT / 'tinytapeout-template-v2/src/morph_engine.sv').read_bytes():
        fail('Tiny Tapeout mirror is not byte-identical to production RTL')

info = ROOT / 'tinytapeout-template-v2/info.yaml'
if info.exists():
    content = info.read_text(encoding='utf-8', errors='replace')
    if not re.search(r'^\s*tiles:\s*["\']?8x4["\']?\s*(?:#.*)?$', content, re.MULTILINE):
        fail('Tiny Tapeout info.yaml is not configured for 8x4')
    if 'morph_x_trace_capture.sv' not in content:
        fail('Capture source not listed in Tiny Tapeout info.yaml')

# Privacy. Two checks, neither of which publishes the identity it protects:
#  1. Generic, runs everywhere: no absolute path into a personal home directory
#     (/home/<user>/, /Users/<user>/, C:\Users\<user>\) in project text. CI and
#     container homes are allowed; vendored upstream template files are skipped.
#  2. Local, opt-in: terms listed one per line in a file OUTSIDE the repository
#     (default ~/.config/morph/private-terms, override MORPH_PRIVATE_TERMS_FILE)
#     must not occur in any visible file, text or binary, including inside
#     gzip files, compressed PDF streams and UTF-16 PDF metadata. Page text set
#     in subset fonts is not decoded: after changing a PDF, also check the output
#     of a PDF text extractor.
# Technical identifiers fixed by the frozen netlist (the Tiny Tapeout top-module
# name) are not rewritten; do not list them as private terms.
HOME_PATH = re.compile(
    r'(?:/home/(?!runner/|vscode/|user/)[a-z_][a-z0-9_.-]*/'
    r'|/Users/(?!Shared/)[^/\s"\'<>]+/'
    r'|\b[A-Za-z]:[\\/]+Users[\\/]+(?!Public[\\/])[^\\/\s"\'<>]+[\\/])'
)
THIRD_PARTY = ('tinytapeout-template-v2/tt/', 'tinytapeout-template-v2/test/tb.gtkw',
               'scripts/audit_submission.py')  # last entry: this checker's own patterns
terms_file = Path(os.environ.get('MORPH_PRIVATE_TERMS_FILE',
                                 Path.home() / '.config' / 'morph' / 'private-terms'))
private_terms: list[bytes] = []

def expanded(path: Path, blob: bytes) -> bytes:
    """Return the file plus its gzip content, or its PDF streams and metadata."""
    parts = [blob]
    if path.suffix == '.gz':
        parts.append(gzip.decompress(blob))
    elif path.suffix.lower() == '.pdf':
        for match in re.finditer(rb'stream\r?\n', blob):
            try:
                parts.append(zlib.decompressobj().decompress(blob[match.end():]))
            except zlib.error:
                pass  # not a Flate stream
        for encoded in re.findall(rb'<\s*feff([0-9a-f\s]+)>', b'\n'.join(parts), re.I):
            digits = b''.join(encoded.split()).decode('ascii')
            text = bytes.fromhex(digits[:len(digits) // 4 * 4]).decode('utf-16-be', 'replace')
            parts.append(text.encode('utf-8', 'replace'))
    return b'\n'.join(parts)

if terms_file.is_file():
    private_terms = [line.strip().lower().encode('utf-8')
                     for line in terms_file.read_text(encoding='utf-8').splitlines()
                     if line.strip() and not line.lstrip().startswith('#')]
for path in tracked_files():
    if not path.is_file() or path.is_symlink():
        continue
    relative = path.relative_to(ROOT).as_posix()
    blob = path.read_bytes()
    lowered = expanded(path, blob).lower() if private_terms else b''
    for term in private_terms:
        if term in lowered:
            fail('Private term listed in ' + str(terms_file) + ' found in: ' + relative)
            break
    if b'\0' in blob or relative.startswith(THIRD_PARTY):
        continue
    try:
        contents = blob.decode('utf-8')
    except UnicodeDecodeError:
        continue
    match = HOME_PATH.search(contents)
    if match:
        fail(f'Personal home-directory path in {relative}: {match.group(0)}')
if not private_terms:
    warnings.append(f'No private-terms file at {terms_file}; only the generic path check ran')

# Validate relative paths from README and the judge guide. Ignore external URIs,
# pure anchors and file fragments. This does not verify remote URL availability.
markdown_link = re.compile(r'!?\[[^\]]*\]\(([^)]+)\)')
html_link = re.compile(r'\b(?:src|href)=["\']([^"\']+)["\']')
for doc in (ROOT / 'README.md', ROOT / 'SUBMISSION.md'):
    if not doc.exists():
        continue
    content = doc.read_text(encoding='utf-8')
    for target in markdown_link.findall(content) + html_link.findall(content):
        target = target.split('#', 1)[0].split('?', 1)[0].strip()
        if not target or re.match(r'^(?:https?:|mailto:|data:|//)', target):
            continue
        target = unquote(target).replace('\\', '/')
        candidate = (doc.parent / target).resolve()
        try:
            candidate.relative_to(ROOT)
        except ValueError:
            fail(f'{doc.name}: link leaves repository: {target}')
            continue
        if not candidate.exists():
            fail(f'{doc.name}: broken relative link: {target}')

if (ROOT / '.github/workflows/morph-engineering.yml').exists():
    work = (ROOT / '.github/workflows/morph-engineering.yml').read_text()
    for token in ['tt-gds-action', 'precheck', 'gate-level-test', 'physical-signoff']:
        if token not in work:
            fail('Engineering workflow missing key: ' + token)

readme = ROOT / 'README.md'
if readme.exists():
    s = readme.read_text(encoding='utf-8')
    if 'branch=feat%2Fmorph-x' in s:
        fail('README CI badge still targets old feat/morph-x instead of release')
    if 'SUBMISSION.md' not in s:
        warnings.append('README does not link to judge-facing SUBMISSION.md')

print(f'Checked {len(REQUIRED_FILES)} required files and {len(tracked_files())} tracked/untracked visible paths.')
if warnings:
    for item in warnings:
        print('WARNING:', item)
if errors:
    for item in errors:
        print('FAIL:', item, file=sys.stderr)
    print(f'AUDIT FAILED: {len(errors)} issue(s)', file=sys.stderr)
    sys.exit(1)
print('AUDIT PASSED: file structure, protected hashes, 8x4, privacy, and relative links.')
print('NOTICE: This is not a replacement for exact-commit Tiny Tapeout GDS/precheck and formal verification.')
