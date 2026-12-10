# Session Persistence — Technical Concept

Implements the process and rules described in
[session-persistence](../../domain/concepts/session-persistence.md) (domain concept): how a
saved session is written to a file, how a picked file becomes a session again, and where
each part lives.

The domain holds the saved session and its rules. The file format, the file name and the
browser I/O are an adapter behind one outbound port, `SessionFileApi`. A picked file is
untrusted input, like a peer message: it becomes a `SavedSession` only through the
domain's factory.

## Component view

Structural only; the two flows below show the order. Lines: **solid** = import/call,
**dotted** = implements.

```mermaid
flowchart LR
  subgraph uilane["UI · src/features, src/app"]
    direction TB
    Row["LoadSessionRow, SaveSessionButton<br/>[React Components]"]
    Describe["describeLoadRejection<br/>[Feature lib]"]
    App["App.tsx<br/>[Composition root]"]
  end
  subgraph applane["APPLICATION · src/application"]
    direction TB
    UseCases["useSaveSession, useLoadSessionFile<br/>[Use-case hooks]"]
    Context["SessionFilesContext<br/>[React context]"]
    Port["SessionFileApi<br/>[Outbound port]"]
    Store["useSessionStore (lifecycle)<br/>[Zustand store]"]
  end
  subgraph adlane["ADAPTERS · src/adapters/file"]
    direction TB
    Files["sessionFiles<br/>[Session-file adapter]"]
    Format["sessionFileFormat, sessionFileName<br/>[Format and file name]"]
    Download["downloadTextFile<br/>[Download adapter]"]
  end
  subgraph domlane["DOMAIN · src/domain"]
    Saved["savedSession.ts<br/>[Value type and rules]"]
  end
  Browser["Browser downloads<br/>and file input<br/>[External]"]

  Row -->|calls| UseCases
  Row -->|words a rejection| Describe
  App -->|fills with sessionFiles| Context
  UseCases -->|reads the adapter from| Context
  UseCases -->|writes the baseline| Store
  UseCases -->|savedSessionOf| Saved
  Context -->|typed by| Port
  Files -.->|implements| Port
  Files -->|writes, reads, names| Format
  Files -->|downloads the text| Download
  Format -->|createSavedSession| Saved
  Download -->|download| Browser
  Files -->|reads a picked File| Browser

  classDef ui fill:#b9ccf7,stroke:#3d56a6,color:#14171f
  classDef app fill:#b2dfc0,stroke:#2f7a43,color:#14171f
  classDef ad fill:#dcbfe5,stroke:#7a3d8c,color:#14171f
  classDef dom fill:#f6d891,stroke:#9a6f1e,color:#14171f
  classDef ext fill:#ffffff,stroke:#555555,color:#14171f,stroke-dasharray: 5 5
  class Row,Describe,App ui
  class UseCases,Context,Port,Store app
  class Files,Format,Download ad
  class Saved dom
  class Browser ext
  style uilane fill:#dbe6ff,stroke:#3d56a6,stroke-width:2px,color:#14171f
  style applane fill:#d3eddb,stroke:#2f7a43,stroke-width:2px,color:#14171f
  style adlane fill:#ecd8f1,stroke:#7a3d8c,stroke-width:2px,color:#14171f
  style domlane fill:#fbe9bf,stroke:#9a6f1e,stroke-width:2px,color:#14171f
```

| Component | Responsibility |
|---|---|
| **`savedSession.ts`** | `SavedSession` (a branded value type made only by `createSavedSession()` (untrusted input, the first broken rule as a `SavedSessionError`) or `savedSessionOf()` (the session itself)) and its `SavedItem`s. `hasUnsavedChanges()` compares the current session's saved form with the baseline field by field |
| **`SessionFileApi`** | The port: `save(session, savedOn)` returns the file name, `open(file, loadedOn)` returns the `SavedSession` or a `SessionFileRejection`; a session saved without a name is named after `loadedOn`. `PickedFile` (`name`, `text()`) is the port's own type for a picked file, which a browser `File` already has |
| **`SessionFilesContext`** | See [architecture](../architecture.md#how-the-use-cases-reach-the-ports), section 8 |
| **`App.tsx`** | Puts `sessionFiles` into the context; the one place that imports the adapter |
| **`useSessionStore`** | Holds the session's `lifecycle` (`sessionLifecycle.ts`): a loaded or started session carries `savedBaseline`, what the last save or load held or the session as it started, which the unsaved-changes cues compare against |
| **`useSaveSession`** | Builds the saved session, saves it dated with today's local date, records it as the store's `savedBaseline` (`markSaved`), returns the file name for the save announcement |
| **`useLoadSessionFile`** | Opens the picked file through the port; on success it loads the session (`loadSession`, which restores the items and makes the loaded session the baseline; a loaded item has no live round until a Live session runs one), otherwise it returns the rejection and changes nothing |
| **`sessionFiles`** | The adapter: writes, names and downloads on save; on open reads the file's text, turns a failed read into `unreadable`, then reads the format |
| **`sessionFileFormat`** | The version-1 format: `writeSessionFile()` and `readSessionFile()`, which checks the shape and the version, then hands the values to `createSavedSession()` and passes its refusal on unchanged |
| **`sessionFileName`** | The file name rule below |
| **`LoadSessionRow`, `SaveSessionButton`** | The Load row hands the picked file to `useLoadPickedFile`, which runs the load, the focus hand-off and the rejection alert; the Save button saves and announces the file name |
| **`downloadTextFile`** | Hands text to the browser as a download; the diagnosis report uses it too |
| **`describeLoadRejection`** | One sentence per rejection code, for the load alert. A `Record` over the codes, so a new code without a sentence doesn't compile |

## Saving

Lines: numbered edges = the order, solid = call.

```mermaid
flowchart LR
  Button["Save button"] -->|1 save| UC["useSaveSession"]
  UC -->|2 savedSessionOf| Dom["domain"]
  UC -->|3 save with today| Ad["sessionFiles"]
  Ad -->|4 write, name, download| Br["browser"]
  UC -->|5 markSaved| St["session store"]
  classDef ui fill:#b9ccf7,stroke:#3d56a6,color:#14171f
  classDef app fill:#b2dfc0,stroke:#2f7a43,color:#14171f
  classDef ad fill:#dcbfe5,stroke:#7a3d8c,color:#14171f
  classDef dom fill:#f6d891,stroke:#9a6f1e,color:#14171f
  classDef ext fill:#ffffff,stroke:#555555,color:#14171f,stroke-dasharray: 5 5
  class Button ui
  class UC,St app
  class Ad ad
  class Dom dom
  class Br ext
```

1. **Save**<br>
   The header's Save button calls the use case.
2. **What a save keeps**<br>
   `savedSessionOf()` keeps each item's saved fields. A running round never reaches it:
   it lives in the facilitator round store, not on the item.
3. **Save through the port**<br>
   The use case passes today's local date, so the adapter never reads the clock.
4. **Write and download**<br>
   The adapter writes the version-1 text, names the file and downloads it as
   `application/json`.
5. **Baseline**<br>
   The saved session becomes the store's `savedBaseline`; the returned name goes into the
   "Session saved as …" announcement.

## Opening

Lines: numbered edges = the order, solid = call; the check after step 4 decides between
5a and 5b.

```mermaid
flowchart LR
  Row["Load row"] -->|1 load the picked File| UC["useLoadSessionFile"]
  UC -->|2 open| Ad["sessionFiles"]
  Ad -->|3 read, check format| Ad
  Ad -->|4 createSavedSession| Dom["domain"]
  Dom --> Ok{"keeps every<br/>rule?"}
  Ok -->|5a yes: loadSession| St["session store"]
  Ok -->|5b no: the rejection| Desc["describeLoadRejection"]
  classDef ui fill:#b9ccf7,stroke:#3d56a6,color:#14171f
  classDef app fill:#b2dfc0,stroke:#2f7a43,color:#14171f
  classDef ad fill:#dcbfe5,stroke:#7a3d8c,color:#14171f
  classDef dom fill:#f6d891,stroke:#9a6f1e,color:#14171f
  class Row,Desc ui
  class UC,St app
  class Ad ad
  class Dom,Ok dom
```

1. **Pick**<br>
   `LoadSessionRow` hands the picked `File` to `useLoadPickedFile`, which calls the use
   case. It hands focus to the loaded session before loading, because the store update
   renders the loaded session before the load returns; a rejection withdraws that
   hand-off.
2. **Open through the port**<br>
   The use case calls `open(file, loadedOn)` on the adapter from `SessionFilesContext`,
   passing today's local date as saving does; it never sees the file's text.
3. **Read and check the format**<br>
   A failed read (the file was moved, deleted or locked after it was picked) is
   `unreadable`. Text without a version-1 session file's fields is `not-a-session-file`,
   a higher version is `newer-version`. Either way the open ends here, as in 5b.
4. **Check the rules**<br>
   `createSavedSession()` checks the unit and every item and returns the first broken rule.
   It trims the name and cuts it to 80 characters, and names a session without one after
   `loadedOn`: the name is repaired, never refused.

   - **5a. Load**<br>
     A session that keeps every rule replaces the session (`loadSession`).
   - **5b. Say why**<br>
     Otherwise nothing changes, and the load alert shows the rejection's sentence and the
     file's name.

## File format

Version 1, JSON, `application/json`. `writeSessionFile()` writes exactly these fields;
`readSessionFile()` requires them and ignores any others.

```yaml
FileShape:               # sessionFileFormat.ts
  version: number        # 1; a higher one is rejected as newer, any other as not a session file
  sessionName: string    # repaired by createSavedSession, never refused
  unit: string           # must be an EstimationUnit, checked by createSavedSession
  items: FileItem[]      # in order

FileItem:
  id: string
  title: string
  description: string
  notes: string
  finalResult: { min: number, expected: number, max: number, ci90: number } | null
```

The field rules (non-blank titles and ids, unique ids, the final-result rules, the name's
repair) are the saved session's,
in the [domain concept](../../domain/concepts/session-persistence.md#information-model).

## File name

`sessionFileName(sessionName, savedOn)`: the session name as a slug, then the local save
date, then `.estimate.json`, so saved files in one downloads folder stay apart and sort by
date per session. The slug drops Latin accents, lowercases, and turns every run of
characters other than letters, digits and the marks of other scripts (such as Hindi vowel
signs) into one hyphen. A name of only symbols, such as emoji, leaves just the date:
`2026-11-12.estimate.json`. Example: `Café Übersicht` saved on 12 November 2026 →
`cafe-ubersicht-2026-11-12.estimate.json`.

## Rejections

| Code | Set by | Sentence the user sees |
|---|---|---|
| `unreadable` | adapter | This file couldn't be read. Pick it again. |
| `not-a-session-file` | adapter | This isn't an EstiMate session file. |
| `newer-version` | adapter | This file was saved by a newer version of EstiMate. |
| `unknown-unit` | domain | The unit "months" isn't one EstiMate can estimate in. |
| `item-without-id` | domain | Item 1 has no id. |
| `item-without-title` | domain | Item 1 has no title. |
| `duplicate-item-id` | domain | Item 2 has the same id as item 1. |
| `broken-final-result` | domain, clause from `createAggregateResult` | Item 1, "Login", has a minimum of 0 or less. |

## Specs

| Spec | Test Level | Covers |
|---|---|---|
| [saved-session](../../../specs/session-persistence/domain/saved-session.feature) | `domain` | What a save keeps, restoring whole or refusing with the item |
| [what-counts-as-unsaved](../../../specs/session-persistence/domain/what-counts-as-unsaved.feature) | `domain` | The unsaved-changes rule |
| [session-name](../../../specs/session-persistence/domain/session-name.feature) | `domain` | The session's name: the dated default, trim and cap, a loaded session without a name |
| [session-file](../../../specs/session-persistence/integration/session-file.feature) | `integration` | Reading back a saved file, a file from an earlier release, every rejection the adapter sets |
| [session-file-name](../../../specs/session-persistence/integration/session-file-name.feature) | `integration` | The file name |
| [file-download](../../../specs/session-persistence/integration/file-download.feature) | `integration` | A file handed to the browser is saved under its name, its text byte for byte |
| [save-and-resume](../../../specs/session-persistence/e2e/save-and-resume.feature), [unsaved-changes](../../../specs/session-persistence/e2e/unsaved-changes.feature) | `e2e` | The whole flow in the app |
