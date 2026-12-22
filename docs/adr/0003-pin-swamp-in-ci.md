# 3. Pin swamp and the publish workflow in CI

## Status

Accepted, 22 December 2026.

## Context

CI called puddle-tooling's `publish.yml@v0.1.1`, which installs whatever swamp
is newest through `curl https://swamp-club.com/install.sh | sh`. So CI could
check the extension with a different swamp from the one it was built and
reviewed with, and it ran a downloaded script it had not checked. No tagged
puddle-tooling release takes a swamp version; its untagged commit
`b805d2c07150ba384c977e72d0ebd4d683e0faf9` adds `swamp-version` and
`swamp-sha256` and checks the binary before running it. ami-lineage made the
same change in its ADR 0002.

## Decision

- CI calls `publish.yml` at commit `b805d2c07150ba384c977e72d0ebd4d683e0faf9`,
  with `tooling-ref` the same commit, `swamp-version`
  `v20261222.022510.0-sha.113923f9` and `swamp-sha256`
  `d278ca1fbbdcda822f5f93041488627b45be345b58f460530158df6be81ace90` (that
  release's `checksums.txt` line for `swamp-linux-x86_64`). No warnings are
  accepted.
- `.swamp.yaml` names the same release.

## Consequences

- CI checks the extension with the swamp it was built with, and runs nothing
  downloaded without checking it.
- Moving to a newer swamp means changing the version and checksum in
  `.github/workflows/ci.yml` and `.swamp.yaml` together.
- A full commit pin cannot move, unlike a tag; moving to a tag later only adds
  a readable name.
- The contracts and guardrails jobs still use puddle-tooling v0.1.1, and
  `puddle.mk` still pipes the publish script into `sh` for `make publish`
  unless `PUDDLE_TOOLING_DIR` points at a local checkout. That file is shared
  from puddle-tooling and is left as it is here.
