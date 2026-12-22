# WP3 · Matching and the connections client

2026-12-22. Built on `phase29-desk` at 344f668 (waves 1 and 2, checkpoint A). Nothing visible changes: WP4 and WP5 show it.

## The fixture library, in the app

The twelve PDFs of `make-library.mjs`, saved to a fresh profile, read by the app's own indexer (7.1 s for all twelve), matched in the
real worker and asked for with `related_on_desk`. **All 16 expected connections and no others**, the same from both ends.

| From | To | Found by | | From | To | Found by |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | 02 | DOI | | 07 | 10 | DOI |
| 01 | 03 | arXiv | | 08 | 10 | DOI |
| 01 | 04 | title | | 11 | 01 | DOI |
| 02 | 03 | title | | 11 | 02 | DOI |
| 02 | 04 | title | | 11 | 03 | arXiv |
| 04 | 05 | DOI | | 11 | 05 | DOI |
| 05 | 07 | title | | 12 | 11 | title |
| 06 | 08 | title | | 12 | 10 | title |

Nothing from 03, whose entry names two papers here. Nothing to 06 (*Introduction*). 10 stands for 09, the other file of the same paper:
it was opened later. With 10 removed, its three connections move to 09, 2.03 s after the removal.
No request left the app.

## Acceptance

| Check | Result |
| --- | --- |
| The graph equals the table | Yes, in `phase29Match` and in the app |
| 500 documents × 60 references ≤ 60 ms | 51 to 55 ms median (`LEXIPDF_PERF=1`) |
| Loads only when needed | Its own chunk. The hook imports it when a component with a document mounts |
| Follows indexing and removal | 2 s after the last change |
| Main thread, 500 documents in the app | No long task, longest gap 13 ms. A whole rebuild takes 114 to 131 ms |

## Rules worth knowing

- **Order carries recency.** `MatchConnections` takes only records, so the client passes the most recently opened first. The first of several
  files of one paper is the target.
- **An identifier settles an entry.** It is never matched by title as well, even when the identifier means this paper itself.
- **Files that share an identifier must not disagree about the title.** WP2 can take the identifier of a paper named on a first page. Then
  two different papers carry it, and the entry gives no connection.
- **A shared arXiv id counts like a shared DOI.** The plan names only the DOI, but two versions of a preprint are common.
- **A preprint and its published version** with no identifier in common are two papers here. An entry naming both identifiers links to the
  one opened last. An entry with only the title is ambiguous and gives nothing.
- **The client rests** while nothing shows connections. It rebuilds when something does.

## For WP4 and WP5

- `useConnections(documentId)` returns one row for each reference. A paper cited twice has two rows, so count papers by `to` or `from`.
- `citedBy` is empty for the older file of a paper with two files.
- `page` and `top` are where the reference is: in this paper for `cites`, in the other for `citedBy`.

## Sizes

| | Size |
| --- | ---: |
| Links client, gzip kB (budget 3) | 0.73 |
| Links worker, kB before compression (budget 10 gzip) | 4.91 |
| First-load JS, bytes (guard 765,184) | 764,367, unchanged |

## Test runs

Four parallel shards of four workers. Three runs in a row, 239 files, 3,410 passed, two opt-in timing cases skipped.

## Known limits

- A cited title that only begins like a paper here (*Attention Is All You Need for …*) matches by title when the years agree. The normalized
  entry doesn't keep where a title ends.
- With two files of one paper, opening the older one doesn't move the connection until the next rebuild.
- Another window of the app sees a change at its own next rebuild.
