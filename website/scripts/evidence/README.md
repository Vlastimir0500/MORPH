# Release evidence

The website pins M6 to f61366b14cb5677476c5b029c5d621502015c400. The release reference imports its generated report from src/reference/evidence.generated.json. Ordinary builds validate the original ZIP bytes offline with Python 3 and its standard library.

From website/, run:

    node scripts/evidence/extract.mjs --check
    python -B scripts/evidence/test_evidence.py

To verify all referenced source files against the repository object database, use a clone containing the M6 tag and run:

    node scripts/evidence/extract.mjs --check --git

To recreate the snapshots, install gh with read access to the public repository and run:

    python -B scripts/evidence/sources.py
    python -B scripts/evidence/refresh.py
    node scripts/evidence/extract.mjs --git

The refresh tool reads run, job and artifact metadata from the GitHub API. It requires the exact pinned head SHA and successful conclusions for both runs. It retrieves the original ZIPs through nightly.link and checks each against the digest reported by GitHub. If an archived artifact has expired upstream, retain the existing verified copy. The extractor reads original XML test identities, two solver status files, contract traces and post-route corner counters. The source index derives its SHA-256 values and ISA field rows from the actual Git blobs. Historical counterexamples are explicitly labeled in the reader.
