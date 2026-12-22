# capture-next: what to pick up next in Capture

capture-next answers one question without you sorting requests by hand: which
Capture requests should I work on next? Ask puddlerouter "show the next 5
things in capture" and it lists the open requests that are furthest along,
one per line, with each one's number, status and title. It can also list
every open request, or every agreed one.

It only reads. It never changes a request, and it doesn't call any AI model,
so the answer is fast, free and the same each time you ask.

## What you can ask

| Say this to puddlerouter                | You get                                              |
| --------------------------------------- | ---------------------------------------------------- |
| `show the next 5 things in capture`     | The 5 open requests furthest along (any number 1–20) |
| `show the next 3 things in capture`     | The same, 3 of them                                  |
| `show all things in capture`            | Every open request, with no limit                    |
| `show all agreed things in capture`     | Every agreed request, with no limit                  |

A trailing `?`, `.` or `!` is fine. When nothing is open the answer is
"Nothing is waiting in Capture."

An answer looks like this:

```text
#3 agreed Pin swamp in CI
#8 agreed Clean up after a merged PR
#7 ready_for_agreement Show totals by status
#2 discussing Weekly follow-ups
(no number yet) draft An imported request
```

## What "next" means

Open requests are the ones still being shaped or agreed: agreed,
ready_for_agreement, discussing and draft. Furthest along comes first, so the
order is:

1. agreed
2. ready_for_agreement
3. discussing
4. draft

Within a status, the lowest number comes first. Requests that are building,
released, withdrawn, declined or a duplicate never appear: they are either in
hand already or finished.

Capture gives requests their numbers itself, and a request it hasn't numbered
yet (an imported one, for example) has no number for a while. Those are shown
as "(no number yet)" after the numbered ones in their status, oldest first,
which is the order Capture will number them in
([ADR 0002](docs/adr/0002-show-requests-without-a-number.md)).

## Setting it up

You need swamp, and a swamp repo where Capture runs. In the swamp repo you run
puddlerouter from, install the extension and create the one setting it needs,
the full path of Capture's repo:

```bash
swamp extension pull @puddleworks/capture-next
swamp model create @puddleworks/capture-next capture-next-model \
  --global-arg captureRepoDir=/path/to/capture-repo
```

The recipes and the workflow look for a model with exactly that name,
`capture-next-model`.

You can also run it without puddlerouter:

```bash
swamp workflow run @puddleworks/capture-next                  # the next 5
swamp workflow run @puddleworks/capture-next --input count=3  # the next 3
swamp workflow run @puddleworks/capture-next --input all=all  # every open one
swamp workflow run @puddleworks/capture-next \
  --input all=all --input status=agreed                       # every agreed one
```

Each run saves its answer as the `result` data of `capture-next-model`: the
inputs it ran with, the requests as a list, the text shown, and when it ran.

## How it reads Capture

It runs one read-only command in Capture's repo,
`swamp data query 'modelName == "capture" && isLatest && specName == "request"'`,
which returns the latest saved version of each request. If that finds no
requests at all, it also runs `swamp behavior get capture` to tell an empty
Capture (answer: nothing waiting) from a folder that has no Capture (an
error). Both commands together must finish within 8 seconds, inside the 10
seconds puddlerouter gives a recipe.

Reading Capture's stored data directly is a stopgap. Capture is adding a
versioned read contract for requests (Capture issue #92); once that is
released, capture-next should move to it. Why it doesn't yet, and what moving
means, is in [ADR 0001](docs/adr/0001-read-capture-with-a-data-query.md).

## Checking it works

The tests need only Deno 2.9.7 or later:

```bash
deno test --allow-read extensions/models/
deno test --allow-read --allow-run .claude/
```

They run the real ordering and filtering code against a stand-in for the swamp
command, and check the recipes' phrases against the agreed examples.
[`spec/acceptance.json`](spec/acceptance.json) maps each of the agreed
acceptance criteria (AC1–AC7) to the tests that show it. AC5, that no request
changes, also has a recorded end-to-end check against a real swamp repo.

CI (`.github/workflows/ci.yml`) runs the tests and a publish dry run, using a
pinned swamp release checked by its SHA-256
([ADR 0003](docs/adr/0003-pin-swamp-in-ci.md)). The dry run needs two
repository secrets, `SWAMP_API_KEY` and `SWAMP_SIGNIN_TOKEN`:
`swamp auth token create` prints both.

## Where it came from

Mark asked for this in Capture as request #172
(`e52c6148-5eda-4f91-b656-62e9cd7cfc62`) and agreed version 2 of its spec on
30 November 2026, hash
`1d0bf7b346d7d7ac0a2f279626da214e9f086f08e1a7a399b689d1d82f8eb303`. The agreed
spec is in [`spec/outcome-spec.v2.json`](spec/outcome-spec.v2.json). It
started as a first draft from puddleworks-factory and was finished by hand.

Out of scope: changing any request, priorities or owners other than status
(Capture has no priority field), and totals by status (Capture request #146).
