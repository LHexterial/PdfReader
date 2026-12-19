# Proposal: what LexiPDF should learn to do next

> **Status:** revision 2, direction accepted by the owner on 2026-12-11. The detailed phase plans are drafts awaiting review: `plans/22-phase22-learn-what-you-read.md`, `plans/23-phase23-library-and-desk-search.md`, `plans/24-phase24-think-on-the-page.md` and `plans/25-phase25-ask-and-write.md`. Nothing is built.
> **Date:** 2026-12-11 · **Baseline:** v0.11 (Phase 20), with Phase 21 (the design-kit integration, v0.12) in progress.
> **Focus:** functionality first, for the **desktop** reading and learning experience. Every feature also gets an interface, interaction and motion design, so each one fits the desk rather than sitting on top of it.

---

## Changes in this revision

| Change | Detail |
| --- | --- |
| **Speech removed** | *Read aloud, with follow* (old F9) is gone entirely: no read-aloud, shadowing or other voice features. Nothing in the remaining features depends on speech |
| **Android excluded** | The Android shell is out of the roadmap while Android is on hold |
| **Desktop first** | The two touch-first features, *Reflow for small screens* (old F11) and *Pen & ink* (old F12), move out of the roadmap into a deferred appendix (§8), so the specifications aren't lost. The remaining features are designed for keyboard and pointer, wide windows and split windows. Existing phone and tablet behaviour keeps working, and new features stay usable at narrow widths without being designed for them |
| **Terms promoted** | *Terms & acronyms* was one part of *Paper companions*. It becomes its own feature, **F3 Document glossary**, and moves to Phase 22, because it belongs to the learning loop: it decides which words get glosses (F2) and keeps AI translations consistent |
| **Roadmap rebuilt** | Phase 22 is now F1 + F2 + F3, three features about the words of what you read. The later phases are re-sequenced by dependency (§5) |
| **Renumbered** | Old → new: F1 → F1 · F2 → F2 · F7b → **F3** · F3 → **F4** · F4 → **F5** · F5 → **F6** · F7a + F7c → **F7** · F8 → F8 · F10 → **F9** · F6 → **F10** · F11, F12 → appendix · F9 removed |

---

## 0. Summary

LexiPDF already reads beautifully. The lamp, the ruler, peek cards, column view, clean copy, inferred outlines and FSRS review are things most PDF readers don't have. But the **learning loop is still mostly per document and per session**. What you read in one paper doesn't help you in the next one. You can't search across your desk, or ask a paper a question and get an answer with page references.

This proposal adds ten features in four themes. Each one builds on code that already exists.

| # | Feature | In one line | Value | Cost | Builds on |
| --- | --- | --- | --- | --- | --- |
| **Learn what you read** | | | | | |
| F1 | **Living contexts & cloze cards** | A saved word collects the sentences you meet it in, and review asks you to recall it inside them | ★★★ | M | `fsrs.ts`, `ReviewDeck`, `GlossLayer`, `glossExposure` |
| F2 | **Known words & level-aware glosses** | Gloss only the words *you* don't know yet, and see how hard a document is before you start | ★★★ | M | `GlossLayer`, `lemmatizer`, `coreLexicon` |
| F3 | **Document glossary** | Acronyms and terms recalled where they're used, with translations you fix once and the AI then follows | ★★★ | S–M | `referenceIndex`, peek cards, translation prompts |
| **A library that remembers** | | | | | |
| F4 | **The Library** | A shelf with collections, pins, reading time and "not on this device" documents | ★★★ | M | `documents` store, reading sessions, reserved shelf art |
| F5 | **Search the whole desk** | One query across every note, word, term, bookmark, outline and the full text of every cached PDF | ★★★ | M–L | `search.ts`, command palette, landing marker |
| **Think on the page** | | | | | |
| F6 | **Marginalia** | Your comments sit in the desk margin beside the passage they belong to | ★★★ | M | `overlayPosition`, annotation store |
| F7 | **Figures & reference ledger** | A figures view with figures that follow the text, citation stepping, and "Cite this paper" | ★★ | M | `referenceIndex`, `pageFigures`, peek cards |
| F8 | **Skim pass & paper overview** | See a paper's skeleton in a minute, then read in depth | ★★ | S–M | lamp layer, `inferOutline`, reading pace |
| **Ask and write** | | | | | |
| F9 | **Ask this document** | Answers grounded in retrieved passages, each with a page reference you can check | ★★★ | M–L | `aiProvider` streaming, `StudyThread`, F5's index |
| F10 | **Commonplace book** *(needs your decision)* | A notebook where quoted passages stay linked to their page | ★★ | L | `quote.ts`, split windows, exporters |

**My recommendation** (§5): start with **F1 + F2 + F3** as Phase 22, "Learn what you read". Together they make LexiPDF a reader that teaches: the words you collect, the words you already know, and the words of this document. They need no network, and they set up the shared page text model the later phases reuse.

---

## 1. Where LexiPDF stands

The product's loop as it stands, and where it breaks:

```
  read ──► notice ──► capture ──► review ──► meet again ──► know
   ✓        ✓ lamp,     ✓ highlight,  ✓ FSRS        ✗ no link      ✗ the app never
            peek,       save word,    (one context, between the     learns what you
            gloss       notes         one card face) word and its   already know
                                                   next sighting
```

Gaps I found in the code (as of 2026-12-11):

| Gap | Evidence | Addressed by |
| --- | --- | --- |
| A saved word keeps **one** sentence forever | `VocabEntry.contextSentence` only; no `contexts` anywhere in `src/` | F1 |
| Glosses show only saved words. There's no sense of what the reader already knows | `knownWords` / `wordTiers`: 0 references | F2 |
| Acronyms and terms have no memory, and AI translations of the same term vary across a paper | No term detection; translation prompts carry no glossary | F3 |
| The welcome desk lists recent documents, but there's no library: no pins, collections or reading time | `PdfDocumentMeta` has no `pinned` or `collections`. The reserved `hero-library-shelf` and `anim-shelf-arrange` art waits for this view (Phase 21 brief §8) | F4 |
| Search covers one document. Notes, words and bookmarks can't be searched across documents | `search.ts` is per document; the palette searches actions, outlines, bookmarks and recent names only | F5 |
| Comments live in a panel and in sticky-note icons, away from the text, while wide desktop windows leave the desk beside the page empty | `AnnotationsPanel`, `AnnotationLayer` | F6 |
| Figures and references can be previewed one at a time, but not browsed, followed or cited | Peek cards only | F7 |
| Deep reading is well supported, but the first pass through a paper isn't | Brainstorm A8 and A9 were never scheduled | F8 |
| The AI explains the selected passage but never the document as a whole, and its claims can't be traced | `StudyThread` sends the selection only | F9 |

---

## 2. Ground rules for every feature here

These are the existing house rules, plus a few interaction conventions I'd like every new feature to follow, so ten features still read as one product.

### 2.1 Constraints

Local-first. Main entry `< 500 kB`, with every new surface in a `React.lazy` chunk. Zero extra `PdfPage` canvas redraws. en and zh-CN aligned, with no Chinese full stops. Motion is opacity and transform only, at most 360ms, from `motion.css`, with a reduced-motion fallback. Colours come from `tokens.css`, and clay stays the only accent. **No sound effects, ambience or speech features.** The existing pronunciation button for a single word stays as it is, and nothing here extends it. No sample document. No streaks, badges, red dots or push notifications.

**Desktop first:** each feature is designed for keyboard and pointer, and uses wide windows and split windows where that helps. At narrow widths it falls back to something simpler that still works. Phone-specific design isn't part of this roadmap.

### 2.2 Where new things live (one grammar)

| Kind of thing | Its home | Existing precedent |
| --- | --- | --- |
| A new **way of reading** the page | A toggle in the pill or **⋯**, a shortcut, a palette entry, and an On/Off badge | Lamp, ruler, column view |
| A new **view of the document** | A mode inside an existing tab, shown with the small text switcher | Lookup · Page bilingual |
| A new **list across documents** | The Library (F4) and the command palette | Recent reading, the Open documents group |
| A **transient explanation** | A peek card, which can be pinned, dragged and stacked up to three | Link and reference previews |
| **Something you write** | Margin (F6), Notes panel, notebook (F10) | Sticky notes, comments |
| **Settings** | One group in the existing Settings window, with Off as the default where the feature changes what the page looks like | Reading aids |

No new top-bar buttons. Every feature can be found three ways: in the command palette, through a contextual control where it applies, and through one **first-use hint** that appears once (with the same mechanism as the Phase 20 selection hint, and replayable through *Show first steps again*). There are no tours. Every feature can be used entirely from the keyboard, and its keys appear in the shortcuts reference (**?**).

### 2.3 The desk vocabulary

When a feature needs a visual idea, it borrows a real reading-desk object, as the style guide asks (§1.3):

| Feature | Desk object |
| --- | --- |
| F1 cloze card | A slip of paper with a word cut out of the sentence |
| F2 known words | A pencil tick in the margin |
| F3 glossary | The glossary at the back of a book |
| F4 Library | A bookshelf, its collections marked with index tabs |
| F5 search | A card catalogue |
| F6 marginalia | Pencil notes in the margin |
| F7 figures | A list of plates |
| F8 skim | Running a finger down the first lines |
| F9 ask | A reference librarian who cites the page |
| F10 notebook | A commonplace book |

### 2.4 Data, sync and privacy

- New per-word or per-document fields are **optional and additive**, so old backups import unchanged and newer fields are ignored by older versions. Each phase gets a regression test for that.
- What syncs is decided per feature and written in its plan. As a rule, things you wrote or chose sync; derived indexes and statistics stay on the device.
- Anything sent to an AI provider is disclosed **before** the first send, in plain words with a size ("6 passages, about 2,400 words"). Nothing goes to the network without a click.

---

## 3. The features

Each feature has the same sections: **Purpose**, **Value**, **Interface**, **Interaction**, **Implementation** and **Risks and open questions**.

---

### Theme I — Learn what you read

#### F1 · Living contexts & cloze cards

**Purpose.** You learn a word by meeting it in different sentences. Today a saved word keeps the first sentence you saved it from, and review always shows the same face.

**Value.** Review moves from "do I remember the translation?" to "can I recognise this word in real text?", which is the skill a close reader needs. Every sighting in another document strengthens the card without extra work.

**Interface.**

```
 ┌─ Review words ───────────────────────────── 3 of 12 ─┐
 │                                                       │
 │   “The results remain ⎽⎽⎽⎽⎽⎽⎽⎽⎽ across all five        │
 │    random seeds, which suggests …”                    │  ← serif sentence; the gap is a
 │                       r · 9 letters                   │    hairline slot, its width fixed
 │                                                       │
 │   Attention Is All You Need · p. 7                    │  ← folio chip (sans)
 │                                                       │
 │            [ Show answer  Space ]                     │
 └───────────────────────────────────────────────────────┘
```

- **Cloze face:** a context sentence with the word removed. The gap is a hairline slot sized to the word (so its length is a hint), with the first letter and letter count under it in `--quiet` sans.
- **Reveal:** the word *inks in* to the gap with the existing ink-stroke motion, then the meaning card appears below it. With reduced motion the word simply appears.
- **Card detail in the vocabulary list:** *Seen in 3 places* appears as a row of folio chips (document · page). Each chip opens the passage with the Phase 13 landing marker. A context can be removed or made the main one.
- **A–Z thumb index:** the vocabulary list gains letter groups, and the reserved `thumb-index` art becomes its jump bar on the right edge (Phase 21 brief §8), with the current group as the clay cut.

**Interaction.**
- Contexts are collected **quietly**. When a saved word's gloss is on screen long enough to count as seen (the existing `GLOSS_EXPOSURE_DWELL_MS`), or when you look a saved word up again, and the sentence differs from those already kept, it's added. A word keeps at most 5 contexts. When it's full, the oldest automatically collected one is replaced; contexts you chose are never replaced.
- Card faces alternate. New and learning cards show the meaning card, as today. Cards in review alternate between cloze (most of the time) and meaning, and each cloze uses the context shown least recently.
- **Type the answer** (optional, *Settings → Vocabulary*): the gap becomes a field. An answer that differs from the word only by inflection, according to `lemmatizer.ts`, counts as right. The grade buttons then highlight a *suggested* grade, but you still choose. The FSRS schedule never changes on its own.
- The existing keys stay the same: **Space** shows the answer, **1–4** grade, **Ctrl/⌘ + Z** undoes. **J** jumps to this context in its document, opening it in a split window if another document is in front. In the vocabulary list, typing a letter jumps to its group.

**Implementation.**
- `VocabEntry.contexts?: VocabContext[]` (`sentence`, `documentId`, `documentName`, `pageNumber`, `rects?`, `addedAt`, `source: 'saved' | 'seen' | 'lookup'`). A legacy `contextSentence` is read as `contexts[0]` and still written, for older versions.
- New module `src/core/vocab/contexts.ts`: sentence extraction (from the shared page text model, §4), normalisation, deduplication and the replacement policy. These are pure functions, tested in isolation.
- The cloze face is presentation only: `fsrs.ts` and `ReviewState` stay as they are.
- **Sync:** contexts merge as the union of normalised sentences, keeping the newest 5 and preferring contexts you chose. Anki TSV gains an optional *All contexts* column.
- **Accessibility:** the gap is announced as "blank, 9 letters, starts with r".

**Risks and open questions.** Sentence boundaries in PDF text can be messy, for example after an abbreviation such as "et al." or at a line break. The segmenter needs a test corpus from real papers. *Question:* should a context gathered from a document you later delete stay on the card? I suggest yes, keeping the text without a link.

---

#### F2 · Known words & level-aware glosses

**Purpose.** Inline glosses today show only words you've saved. A learner meeting a new paper first has to find the hard words themselves. The app also never learns which words you know.

**Value.** You choose a level, for example "gloss words above IELTS". Unfamiliar words get a quiet gloss on first appearance, and everything you know stays clean. Before you start, the desk can tell you how much of a document you're likely to know.

**Interface.**
- **Suggested glosses** are a lighter style than saved-word glosses: a dotted underline and a smaller, `--quiet` serif label, shown only at the **first occurrence on each page**.
- In the lookup popover for a suggested word there are two equal ghost buttons, **Save word** and **I know this ✓**.
- **Reading level** appears on the welcome desk card and in Document details as a short rule with a tick: *Comfortable · about 97% of words known*. The word "about" is always there, because it's an estimate.
- **Words to know first:** Document details lists up to 20 of the document's least familiar words. **Preview them** opens the review deck in *preview* mode, which shows meaning cards and records no grades.

```
  Document details
  ───────────────────────────────────────
  Reading level   ────────●──   Comfortable
                  about 97% of words known
  Words to know first  (12)      Preview them
  ablation · stochastic · heuristic · …
```

**Interaction.**
- **I know this** gives the word a pencil tick (drawn once), then every suggested gloss for it on the page fades out (`--dur-3`). An undo toast appears, as elsewhere in the app. With the popover open, **K** does the same and **S** saves the word.
- Known words come from three sources: **I know this**, an imported list (TXT or CSV, one word per line), and, optionally, cards with FSRS stability of 90 days or more. Saved words that are mature move into the existing fading-gloss "hidden, peeks on hover" state instead of disappearing.
- Terms from the document glossary (F3) never get a suggested gloss: they get their own recall instead.
- **G** keeps its current meaning (inline glosses on or off), and suggested glosses follow it. The level is chosen in *Settings → Vocabulary → Suggest glosses above: Off · CET-6 · IELTS · TOEFL · GRE*. The default is **Off**.

**Implementation.**
- **Data:** `src/data/wordTiers.json`, generated offline by `scripts/build-word-tiers.mjs` from ECDICT's `tag` and `frq` fields (MIT licence, credited in the README and a NOTICE file). It holds lemmas and tier bits only, with no meanings, gzipped to under 60 kB and lazy-loaded. Meanings still come through the existing route: custom dictionary, then core lexicon, then online only if you enabled it. A word without a meaning gets no gloss.
- **Known words:** a `knownWords` set in IndexedDB, synced as a set with tombstones, like vocabulary.
- **Performance:** tokenising and lookup run in `requestIdleCallback` for visible pages ±1, cached by `documentId + page`. Rendering reuses `GlossLayer` positioning. There's no new layer and no canvas redraw.
- **Reading level:** computed once per document when the browser is idle (every page, or a sample of 60 for long documents), stored with the document metadata, and marked stale when the known-word set changes enough. Thresholds: 98% or more is *Easy*, 95–98% *Comfortable* and below 95% *Demanding*. Those are rules of thumb from extensive-reading research, adjustable in Settings.

**Risks and open questions.** The tiers assume an exam-oriented English learner, which suits the zh-CN audience. Other readers can import their own known-word list. *Question:* is **K** for *I know this* acceptable? It only applies while the lookup popover is open, like **1–5** for highlights.

---

#### F3 · Document glossary

**Purpose.** Papers are full of acronyms defined once on page 2 and used for twenty pages after. Bilingual readers also see the same term translated three different ways across Lookup and Page bilingual.

**Value.** Every term is recalled where you meet it, and translated **the same way throughout the document**. You fix a translation once, and every AI translation after that follows it.

**Interface.**
- **Recall:** hovering an acronym or term that the document defines, for example *LLM*, shows a small peek card: the expansion, *First defined on p. 3*, and your preferred translation if you set one. Terms get a faint dotted underline only when glosses are on (**G**), so the page stays clean otherwise.
- **The glossary** is a list in the sidebar's **Outline** tab, under a text switcher *Contents · Glossary*. Each row shows the term in sans, its expansion in serif and its translation, with a folio chip for where it's first defined.

```
  Contents · Glossary
  ───────────────────────────────────────────
  LLM     Large Language Model        大语言模型   p. 3
  RLHF    Reinforcement Learning       基于人类反馈的
          from Human Feedback          强化学习      p. 5
  attention                            注意力  ✎     p. 2
  + Add term
```

**Interaction.**
- Terms are **detected locally** from first-definition patterns such as `Large Language Model (LLM)`, `大语言模型（LLM）` and `LLM, or large language model`. Detected terms are marked *detected* until you edit them, in the same way as the inferred outline (*may be incomplete*).
- **Add to glossary** in the selection popover adds any selected word or phrase as a term. **✎** edits a term's translation inline, and **Enter** saves.
- In the peek card, **Enter** jumps to the first definition and **P** pins it, as for other peek cards.
- **Translations follow the glossary:** when a term has a preferred translation, the Lookup, Page bilingual and (later) Ask prompts include the glossary, and the translation result shows a small *Using your glossary* note that you can open. Changing a term marks cached Page bilingual paragraphs that contain it as outdated, with **Translate again** beside them.

**Implementation.**
- A pure detector `src/core/text/terms.ts`, tested over a corpus of real papers in English and Chinese. Detection runs on the shared page text model (§4) when the browser is idle, and is cached per document.
- Storage: `PdfDocumentMeta.glossary?: { items, edits }`, following the shape of `InferredOutline` (detected items plus your edits, merged on re-detection). It syncs. A **desk-wide glossary** (terms marked *for all documents*) lives in preferences, for terms you want everywhere.
- The prompt addition is a short, bounded list (at most 40 terms, those appearing in the passage first) in `paragraphTranslation.ts` and `aiProvider.ts`. The translation cache key includes a glossary hash, so cached translations are never silently wrong.

**Risks and open questions.** Patterns will miss some definitions and catch some false ones, which is why detected terms are labelled and editable. *Question:* should the glossary sit under **Outline** (my suggestion, since it's an index of the document) or under **Vocabulary** in the inspector?

---

### Theme II — A library that remembers

#### F4 · The Library

**Purpose.** *Recent reading* works for five documents, not fifty. You can't pin the paper you're working through, group a course's readings or see where your reading time went. Sync carries progress for documents that aren't on this device, but the desk can't show them.

**Value.** One place for everything you're reading, with a clear way back into each document. The *not on this device* state finally explains synced documents whose files aren't here.

**Interface.**

```
 ┌───────────────────────────────────────────────────────────────────┐
 │   [hero-library-shelf · wide windows only]                         │
 │                                                                     │
 │  All 23 │ Pinned │ Thesis │ NLP course │ + Collection    ⌕ Search   │ ← index tabs
 │ ─────────────────────────────────────────────────────────────────── │
 │  ┌─────┐  Attention Is All You Need          ◆ pinned               │
 │  │ ▤▤▤ │  62% · 1 h 40 min read · last Tuesday                      │ ← serif title, sans meta
 │  │ ▤▤▤ │  14 notes · 9 words · 3 due · Comfortable                  │
 │  └─────┘                                                            │
 │  ┌ ─ ─ ┐  Deep Residual Learning                                    │
 │  │     │  Not on this device · open or drop the file to continue    │ ← ghost card
 │  └ ─ ─ ┘                                                            │
 └───────────────────────────────────────────────────────────────────┘
```

- It opens from the welcome desk: *Recent reading* keeps its first row, then **Library · 23** appears beneath it. It also opens from the palette and with **Ctrl/⌘ + Shift + O** (proposed).
- **Collections** are index tabs, matching the sidebar's index-tab grammar from Phase 19. A document can belong to several collections.
- **Sorting:** recent, progress, time read, name, or words due. Card details also show the reading level from F2.
- **Ghost cards** for synced documents that aren't on this device use a dashed hairline and an empty preview. Dropping the PDF onto the card, or opening it anywhere, re-attaches it after a hash check.
- **Keep on this device** (a pin on the card's preview) exempts a document from the 250 MiB cache eviction, and the card shows when a document *isn't* cached.
- **Reading log** (inside a document's card details) lists its sessions: date, minutes and pages, nothing more. It stays on the device, as sessions already do.

**Interaction.**
- With the keyboard, the arrow keys move through the list, **Enter** opens, **P** pins and **T** edits collections, and **/** focuses the search box. **Shift**-click or **Shift + arrows** select several documents for collection edits.
- Documents can be **dragged** onto a collection's index tab to add them.
- When a document opens, its card preview grows into the first page using View Transitions (already used for theme changes), with a 240ms crossfade where that isn't supported. Returning to the desk reverses it.
- `anim-shelf-arrange` plays **once ever**, the first time the library holds three or more documents (ornament memory `library-shelf`), as the brief specifies.

**Implementation.**
- `PdfDocumentMeta` gains `pinned?`, `collections?: string[]`, `keepCached?` and `level?` (from F2). Collection names live in reader preferences and sync. Reading time is **aggregated from the existing sessions**, so no new counter is needed.
- Ghost cards come from synced metadata without a blob. The snapshot already carries the full `PdfDocumentMeta` (name, page count, progress), so this needs no sync change: only a "has blob" check when the list is built.
- The view is a lazy chunk, `src/components/library/`, and uses the existing preview cache.

**Risks and open questions.** *Question:* should the Library **replace** Recent reading or sit **beside** it? I recommend beside it: the welcome desk stays calm, and the Library is one step away. *Question:* should collections sync? I suggest yes.

---

#### F5 · Search the whole desk

**Purpose.** "Where did I read about *label smoothing*?" Today you can only answer that by opening each PDF.

**Value.** Your notes, highlights, saved words and their contexts, glossary terms, bookmarks, outline headings and the text of every cached PDF become one searchable card catalogue. This is the feature that makes a year of reading add up.

**Interface.**
- It opens in the **command palette** with **Ctrl/⌘ + Shift + F** (proposed) or by typing in the palette and pressing **Tab** to change scope. Scope chips: *All · This document · Notes · Words · Full text*.
- Results are grouped by kind. Each shows a **serif snippet** with the match in the search-highlight yellow, a folio chip (document · p. 12), and a colour dot for highlights.
- The Library's search box (F4) uses the same engine, filtered to documents.

```
  ⌕ label smoothing                       All · Notes · Words · Full text
  ── Notes (2) ──────────────────────────────────────────────
  ● “…we apply label smoothing of value 0.1, which hurts…”  Attention · p. 8
     your note: compare with Müller et al.
  ── Full text (5 in 3 documents) ───────────────────────────
     “…label smoothing improves calibration but…”         When Does LS Help · p. 2
```

**Interaction.**
- **Enter** opens the document at the exact spot with the landing marker. For a document that isn't cached, the result says *Needs the original file* and offers to open it.
- **Shift + Enter** opens the result in a split window beside the current document, using the existing split windows, so you can compare two passages side by side.
- **↑ ↓** move through results, and the selected result's passage previews in a peek card beside the palette after a short pause, so you can check a hit without leaving.
- Results appear as you type, with a 120ms debounce. Typing never waits for the index.

**Implementation.**
- **Structured data** (notes, words, terms, bookmarks, outlines): an in-memory inverted index built from IndexedDB when the palette first opens, using Chinese character bigrams and pinyin initials as the palette already does.
- **Full text:** a worker builds a compact per-document postings index (tokens to pages and offsets) whenever a document is opened and the browser is idle, using the shared page text model (§4). It's stored in a new `textIndex` store, capped at about 2% of the cached PDF size, evicted with its PDF, and never synced (it can be rebuilt). The setting is *Settings → Reading → Index full text of cached documents* (I propose on by default, since it never leaves the device).
- Ranking: BM25 with a bonus for things you wrote (notes and words above text).

**Risks and open questions.** Indexing a large backlog of cached PDFs takes time, so it runs only when the browser is idle and shows its progress quietly in the palette (*Indexing 4 of 23*). *Question:* default on or off for full-text indexing?

---

### Theme III — Think on the page

#### F6 · Marginalia

**Purpose.** Close readers write in margins. In LexiPDF a comment lives in the Notes panel or behind a sticky-note icon, so you lose sight of your thinking while you read. On a desktop window, the desk beside the page is usually empty.

**Value.** Your comments stay **beside the passage they're about**, readable at a glance as you read. Writing a note becomes as light as writing in pencil.

**Interface.**

```
            ┌──────────── page ────────────┐
            │ … the model attends to all   │   ┊ This is the key claim:
            │ ▓▓▓positions in parallel▓▓▓, │ ──┊ compare with RNN cost
            │ which reduces the path …     │   ┊ (§3.2)          p. 4
            │                              │
            │ Table 1 shows …              │   ┊ ?? numbers don't match
            └──────────────────────────────┘     the appendix
```

- On wide windows, comments appear in the **desk space beside the page** as small serif notes in `--muted` ink, each aligned with the top of its highlight. They aren't drawn on the paper itself.
- When notes would overlap, they stack downwards, with a thin leader line drawn to the anchor of any note that has moved.
- When there's no room (fit width, a narrow window or a small split window), a note collapses to a small **margin tick** level with its anchor. Clicking it opens the note in a peek-style card.

**Interaction.**
- **N** (proposed) toggles marginalia on and off. **Settings → Reading** sets *Show notes in the margin: Auto · Always ticks · Off*.
- **Writing a note:** select text, then press **Note** or **N** in the selection popover. A margin note opens with the caret in it, with no modal. **Esc** or a click elsewhere saves it, and an empty note is discarded.
- **Hovering** a margin note makes its highlight glow a little stronger, and the reverse also works. **Double-clicking** a note edits it in place.
- **Keyboard:** **Alt + ↓ / ↑** (proposed) move between notes in reading order, scrolling each into view, and **Enter** edits the focused note.
- **Moving** the highlight (or editing its range) moves the note. Margin notes don't move during scroll: they live in the same coordinate space as the page overlays.

**Implementation.**
- Rendering is a new overlay in desk coordinates (`overlayPosition.ts`), only for visible pages ±1. The collision layout is a pure function `layoutMarginNotes(anchors, heights, gutter) → positions`, tested in isolation.
- The data model doesn't change: these are the existing annotation comments. Sticky notes (`kind: 'note'`) also appear in the margin, at their point.
- The margin map on the right edge stays. The notes column sits between the page and the margin map, with the width reserved in layout CSS so nothing moves when notes appear.

**Risks and open questions.** Double-page view leaves little margin, so it uses ticks unless the window is very wide. *Question:* should the margin be on the right only, or on the outer side in double-page view? I suggest the outer side.

---

#### F7 · Figures & reference ledger

Two features for academic papers, both extending the Phase 13 and 15 infrastructure (the reference index, figure detection and peek cards).

**Figures.** The sidebar's **Pages** tab gains a text switcher, *Pages · Figures*. **Figures** is a grid of every figure, table and algorithm, each with its label and the first sentence of its caption, rendered from `peekRender` crops. Clicking one jumps to it, and **arrow keys** with **Enter** do the same from the keyboard. **Pin** floats it as a peek card, which can be pinned, dragged and stacked, as today. **The pinned figure follows the text:** when the paragraph at the reading line mentions its label (`Figure 3`, `图 3`), the pinned card's edge shows a small clay tick. You keep your place in the prose while the figure stays in view, which is how a desktop reader with room to spare would want to read a results section.

**Reference ledger.** A citation's peek card gains **Cited 4 times in this paper ‹ ›**. The arrows (or **‹ ›** keys while the card is focused) step between the sentences that cite it. **Copy reference** copies the entry. A DOI or arXiv ID, if detected, offers *Open on arXiv / DOI / Scholar* links, which make no network request until clicked. **Cite this paper** (in Document details and the palette) assembles BibTeX or RIS from the PDF metadata and the first page (title, authors, year, DOI or arXiv ID). You can edit it before copying, because these heuristics are fallible.

**Implementation.** The figures grid reuses `referenceIndex` captions and `pageFigures` regions, rendered lazily as you scroll. The citation ledger is a reverse map built inside `buildReferenceIndex`. "Cite this paper" is a pure `extractCitationMetadata(firstPageLines, pdfInfo)`.

**Risks and open questions.** Each part is modest and can ship on its own.

---

#### F8 · Skim pass & paper overview

**Purpose.** Experienced readers skim first. LexiPDF supports deep reading well but not the first pass.

**Interface and interaction.**
- **Skim pass** (**Shift + S**, proposed): using the lamp's shading, everything is dimmed except headings, the **first sentence of every paragraph**, figure and table captions, and the abstract. Clicking any paragraph ends skimming and lights that paragraph with the normal lamp, which starts deep reading there. **Space** and **Page Down** step from one lit sentence to the next. The margin map highlights the sections you've already seen in this pass.
- **Paper overview** in Document details: title, authors, abstract (collapsible, serif), and counts of sections, figures, references and glossary terms (F3). It also shows **estimated reading time at your pace** (from Phase 11's reading pace), the reading level from F2, and *Cite this paper* from F7.

**Implementation.** Skim reuses the lamp's paragraph geometry (`lampTarget.ts`) to cut out several regions at once. First sentences come from the shared page text model (§4). The overview extracts the abstract from page 1 or 2 using the heading heuristics of `inferOutline.ts`. Cost S–M. This revives brainstorm items A8 and A9, which were never scheduled.

---

### Theme IV — Ask and write

#### F9 · Ask this document

**Purpose.** "What dataset do they use?" or "How is this different from §2's method?" Answering these today means searching and reading. The current AI works on a selection only.

**Value.** Questions about the whole document get answers that are **grounded and checkable**. Every claim carries a page reference that opens the exact passage, and a quotation that can't be found in the text is marked as such. This is the honest kind of AI the style guide asks for.

**Interface.**
- The **Translate** tab's text switcher gains a third mode: *Lookup · Page bilingual · Ask*.
- Answers are serif, streamed as they arrive, with **folio chips** inline (`p. 7`). Hovering a chip shows the passage in a peek card, and clicking it jumps there.
- Scope chips above the field: *Whole document · This chapter · This page · Selection*.
- Before the first question in each document, a disclosure line appears: *Sends up to 6 passages (about 2,400 words) to <provider>*. It shows once per document.

```
  Lookup · Page bilingual · Ask
  ─────────────────────────────────────────────
  Whole document · This chapter · This page
  ┌───────────────────────────────────────────┐
  │ What dataset do they evaluate on?         │
  └───────────────────────────────────────────┘
  They evaluate on WMT 2014 English–German   p. 7
  (about 4.5M sentence pairs) and English–
  French (36M)   p. 7 . “We used beam search
  with a beam size of 4”   p. 8
                    ⚠ quote not found in the text
```

**Interaction.**
- **Enter** sends and **Shift + Enter** starts a new line. Follow-up questions keep the thread, as `StudyThread` does now. **Save to notes** and **Copy** are available as today, and a saved answer keeps its folio chips.
- *(Superseded 2026-12-19 by Phase 25 decisions D8–D10: Ask needs an AI service and shows a setup prompt without one; no Find passages, no embeddings or other local AI. See `plans/25-phase25-ask-and-write.md`.)*
- **Without an AI provider**, *Ask* still works as **Find passages**: it shows the best-matching passages from local retrieval, with no generation and nothing sent anywhere. It's a useful semantic-ish search for any reader.
- The answer can't silently invent quotations. Each quoted span is fuzzy-matched against the passages that were sent, and any span that doesn't match gets the ⚠ mark.
- Glossary terms (F3) are included in the prompt, so answers use your translations of the document's terms.

**Implementation.**
- **Retrieval stays local and has no embeddings in this version:** BM25 over paragraph chunks from the shared page text model, with Chinese bigrams. It uses the F5 index when present and is otherwise built on demand. The top *k* chunks are each tagged `[p.N ¶k]`.
- The prompt asks for citations in that form, and the parser turns them into chips. Streaming uses the existing `streamChatCompletion`.
- **Privacy:** only the retrieved chunks, the question and the relevant glossary terms are sent, never the whole PDF. Ask history stays on the device (not synced) unless you save an answer to notes.
- **Later:** optional embeddings through the provider's embeddings endpoint, off by default, never required.

**Risks and open questions.** Answer quality depends on the reader's model. Retrieval quality depends on paragraph extraction, which Phase 12–15 work has made solid. *Question:* should *Ask* live inside **Translate**, or should that tab be renamed (for example to **Study**) now that it does more than translate? I lean towards keeping *Translate* and adding the third mode, so there's no relearning.

---

#### F10 · Commonplace book *(needs your decision)*

**Purpose.** Reading produces fragments, and understanding comes from putting them together. Today the only bridge from LexiPDF to your own writing is a Markdown export.

**Value.** A notebook inside the desk, where quoted passages **stay linked to the page they came from**. You can write a literature review or study notes while the source sits beside them, which suits a desktop window well.

**Interface.**
- Each document gets its own notebook page, *Notes on <title>*, and you can add free pages, for example *Thesis — chapter 2*. The notebook opens in a **split window** next to the PDF (the existing Neovim-style windows).
- It's a block editor with only five kinds of block: paragraph, heading, list, **quote** and **word**. Quote blocks show the passage in serif with a clay left rule and a folio chip. Word blocks show a saved word with its meaning.
- To add a quote, drag a highlight or a margin note (F6) into the notebook, or choose **Send to notebook** in the selection popover. A passage found through search (F5) can be sent with **Ctrl/⌘ + Enter** from its result.

**Interaction.**
- Clicking a quote's folio chip jumps the PDF window to the passage, with the landing marker. Hovering previews it in a peek card.
- Typing **[[** links another notebook page or a document.
- Export uses the existing Markdown, Obsidian and Outline formats. Quotes become block quotes with citations, using `quote.ts`.

**Implementation.**
- A new `notebook` store holds pages of blocks. Each quote block stores a copy of the text plus `{ documentId, annotationId?, page, rects }`, so it survives the deletion of its highlight. It syncs, with tombstones.
- The editor is deliberately small: one plain `textarea` per block with Markdown shortcuts, rather than a `contenteditable` framework. It's a lazy chunk with a budget of about 25 kB gzipped.

**Risks and open questions.** This is the largest feature here and the one most likely to grow beyond its scope. It's last in the roadmap because it depends on F5 and F6, and it should only be built if you want LexiPDF to be a place where you *write*. *Question:* is that in scope for the product?

---

## 4. Dependencies and shared foundations

```
   Page text model (sentences + paragraphs + geometry, cached per page)   ── built in Phase 22
        │
        ├──► F1 contexts ── F1 cloze review in real sentences
        ├──► F2 glosses & reading level ◄── F3 terms are exempt from glosses
        ├──► F3 term detection ──► consistent Lookup / Page bilingual now, F9 Ask later
        ├──► F8 skim (first sentences)
        └──► F5 full-text index ── built in Phase 23
                  │
                  ├──► F4 Library search
                  ├──► F9 Ask retrieval
                  └──► F10 notebook (find a passage, send it in)

   F2 reading level ──► F4 Library cards, F8 overview
   F7 Cite this paper ──► F8 overview
   F6 marginalia ──► F10 notebook (drag a margin note in)
```

Two pieces of shared infrastructure are worth building once:

1. **A page text model**, `PageTextModel`: sentences and paragraphs per page with their geometry, cached by document and page. F1, F2, F3, F5, F8 and F9 all need it. Most of it exists in `extractParagraphs`, `extractPageLayout` and `segmenter`. One cached model keeps those features from computing it six times. It's the first PR of Phase 22.
2. **A local text index** (F5): used by F4, F9 and F10. It's the first PR of Phase 23.

The hard dependencies are short: F9 needs F5's index (or a slower on-demand index), and F10 needs F5 and F6. Everything else can move between phases if you prefer a different order.

---

## 5. Proposed roadmap

| Phase | Version | Theme | Features | Why this order |
| --- | --- | --- | --- | --- |
| **22** | v0.13 | *Learn what you read* | Page text model, F1, F2, F3 | The core audience's highest-value work: the words you collect, the words you know, the words of the document. No network. Builds the foundation everything else uses |
| **23** | v0.14 | *A library that remembers* | Text index, F4, F5 | Pays off once there are many documents and words. Builds the index that Ask needs |
| **24** | v0.15 | *Think on the page* | F6, F7, F8 | Paper-reading depth on wide desktop windows. Three independent, modest pieces |
| **25** | v0.16 | *Ask and write* | F9, then F10 if approved | Uses the text model, index and glossary from Phases 22–23, and marginalia from Phase 24 |

Phases 23 and 24 can swap if you'd rather have marginalia sooner: neither depends on the other. Each phase keeps the existing pattern: independent PRs per feature, one resolution document, and a README "New in" section.

**Suggested PR order inside Phase 22:** A page text model (no UI) → B F1 contexts and cloze → C F3 glossary → D F2 tiers, known words and reading level → E release. B and C can run in parallel after A. D comes after C, because F2 exempts glossary terms.

---

## 6. Considered and set aside

| Idea | Why not |
| --- | --- |
| Read aloud, shadowing, dictation or any other speech feature | Owner decision (2026-12-11): no voice features |
| Android shell and phone-first features | Android is on hold; touch-first features are deferred (§8) |
| Streaks, badges, leaderboards, daily-review nagging | Against the product's calm, no-punishment stance (Phase 14) |
| Push notifications for due words | Same; due counts appear only where you already look |
| An AI summary generated automatically when a document opens | Spends tokens and sends text without a click; F8's skim and overview do it locally |
| Remote embeddings by default for F9 | Privacy and cost; BM25 locally is surprisingly good for one document |
| Ambient sound | You dropped it in Phase 12 |
| A sample document or guided tour | You replaced it with First steps; new features use one-time hints instead |
| EPUB and other formats | A different rendering engine and a different product; worth a separate discussion |
| PDF editing (forms, page reordering, redaction) | Not reading |
| Social sharing beyond the session image | Not the product's spirit |

---

## 7. Decisions I need from you

1. **Which features, and in which order?** My recommendation is §5, starting with Phase 22 = F1 + F2 + F3.
2. **Library (F4):** beside Recent reading (my recommendation), or replacing it?
3. **Full-text index (F5):** on by default (my recommendation, since it stays local) or off?
4. **Ask (F9):** a third mode in *Translate* (my recommendation), or rename the tab?
5. **Commonplace book (F10):** should LexiPDF be a place where you write? If not, Phase 25 is F9 alone.
6. **Glossary (F3):** under the sidebar's **Outline** tab (my recommendation) or in the Vocabulary inspector?
7. **Proposed shortcuts:** **N** marginalia, **Alt + ↓ / ↑** next and previous note, **Shift + S** skim, **K** *I know this* (popover only), **Ctrl/⌘ + Shift + F** search everything, **Ctrl/⌘ + Shift + O** Library. I'll check each against the shortcut table and browser shortcuts before writing the plan.

Once you've chosen, I'll write the phase plan (`plans/22-*.md`) with module specs, acceptance criteria, a test plan and the PR order, in the format of the earlier phases.

---

## 8. Appendix — deferred, not in the current roadmap

These two were in revision 1. They're touch-first, so they wait until phone and tablet work resumes. They're summarised here so the thinking isn't lost. Neither is scheduled.

**Reflow for small screens.** Any text-based PDF becomes a single column of real text in LexiPDF's typography, with figures, tables and equations kept as crops of the original. A highlight made in reflow maps back to real PDF rectangles, so it still exports. It builds on the page text model from Phase 22 plus `detectColumnGutters`, `pageFigures` and `cropAreaImage`, so Phase 22 makes it cheaper later. Cost L.

**Pen & ink.** An Ink tool (pen, highlighter pen, eraser) for styluses, with `pointerType === 'pen'` writing while fingers keep scrolling. Strokes are pressure-smoothed, group into one annotation per handwritten word, and export as standard `/Ink` with `/AP`, in step with the existing export pipeline. It would need your decision on a neutral *Graphite* ink colour, since the five content colours are fixed (style guide §2.4). Cost M–L.
