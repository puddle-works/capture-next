# 1. Read Capture with a read-only data query for now

## Status

Accepted, 22 December 2026.

## Context

capture-next needs each open request's number, status and title. Capture
keeps every request as versioned `request` data of its `capture` model. Capture
is adding a versioned read contract for requests (Capture issue #92,
`list_requests` returning `puddleworks.dev/capture-request-list/v1`) so other
programs stop reading its stored data directly. That contract is not merged or
released yet, and calling a Capture method also needs an acting account
(`as`), which a puddlerouter recipe does not have.

## Decision

- Until the contract is released, capture-next runs one read-only command in
  Capture's repo:
  `swamp data query 'modelName == "capture" && isLatest && specName == "request"' --select content --json`.
  It reads only `number`, `status`, `title` and `createdAt`, and refuses records
  whose fields have the wrong type.
- When the query finds nothing, `swamp behavior get capture` tells an empty
  Capture from a folder with no Capture.
- It never runs a Capture method, so it cannot change a request (AC5).

## Consequences

- capture-next depends on Capture's stored field names. A rename in Capture
  would break it; the tests cover the shape it expects.
- Upgrade path: once Capture releases the v1 list contract, change `requests()`
  in `extensions/models/capture_next.ts` to run
  `swamp behavior run capture list_requests --input as=<account> --json`,
  check `format` is exactly `puddleworks.dev/capture-request-list/v1`, and map
  its items. That needs a new `as` setting, so it is a new minor version and
  `captureRepoDir` stays. The answer and the recipes do not change.
- Reading stored data sees every request, whatever its sharing. That is right
  for the desk owner's own Capture, which is the only use the spec names.
