# 2. Show requests Capture has not numbered yet

## Status

Accepted, 22 December 2026.

## Context

Capture gives each request a number, but late for some: requests saved before
numbering existed and imported ones have `number: null` (or none) until
Capture next numbers them. The first draft required a number, so one such
request made every answer fail with "gave requests that can't be read". The
spec orders by number within a status and says nothing about missing ones.

## Decision

- A request without a number is shown, not refused and not hidden.
- In its status it comes after the numbered requests, oldest first by
  `createdAt`, which is the order Capture will number them in.
- Its line reads `(no number yet) <status> <title>`, and its item has
  `number: null`.

## Consequences

- The answer never fails because of one old or imported record, and no open
  request silently disappears.
- `ItemSchema.number` is now nullable, so a reader of the `result` data must
  allow null.
- Once Capture numbers the request, the next run shows it in its numbered
  place without any change here.
