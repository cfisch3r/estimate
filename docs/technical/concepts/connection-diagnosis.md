# Connection Diagnosis — Technical Concept

Part of Live mode: the network layer it observes is described in
[peer-transport](peer-transport.md).

## Overview

Every browser records what happens to its live-session connections, so a tester can
hand the organiser (the Developer) the exact facts after something went wrong.

**Kept in the browser**<br>
The **diagnostics log** lives in browser storage and survives a reload.

**Shown at `/diagnosis`**<br>
A technical page outside the screen flow, where the tester downloads the report.

**Sent privately**<br>
The tester sends the file to the organiser directly, never through the public feedback
form.

**Always on, side-effect free**<br>
Recording never changes connection behaviour: the log catches every storage access, and a
log whose storage fails stops recording and says so.

## Ways in

| Way in | Shown where | What it covers |
|---|---|---|
| A "Show diagnosis" link | The join screen's "Couldn't reach the session" problem notice, the participant's "Session connection lost" problem notice, and the facilitator's strip while it shows "Disconnected" | The failures the app notices itself |
| A note on the public feedback form | The top of the form | Failures no problem notice shows, such as both sides reading connected while nothing syncs |
| The URL | Typed in | Anything, as the fallback |

**Always a new tab**<br>
Every way in opens `/diagnosis` in a new tab: the link itself, the form's note by telling
the tester to. The screen with the problem, and a running session, stay where they are,
and the new tab reads the same browser storage.

## Component view

- **Box**: a component, with its `[type]`; its responsibility is in the table below
- **Lane**: the layer the component lives in, named with its source folder
- **Solid line**: a synchronous call
- **Dotted line**: an asynchronous callback, event or read; a dotted `implements` line joins an adapter to its port

```mermaid
flowchart TD
  subgraph pageslane["PAGES LANE · pages/diagnosis"]
    Page["Diagnosis<br/>[React Component]"]
  end

  subgraph applane["APPLICATION LANE · src/application"]
    direction LR
    Report["useDiagnosisReport<br/>[React Hook]"]
    Ctrl["liveLink<br/>[Factory Function]"]
    LogPort["DiagnosticsLog<br/>[Port Interface]"]
    Clip["ClipboardApi<br/>[Port Interface]"]
    FilePort["FileDownloadApi<br/>[Port Interface]"]
  end

  subgraph adapterlane["ADAPTERS LANE · src/adapters"]
    direction LR
    Session["createJoinSession<br/>[Factory Function]"]
    Recorder["RecordingPeerConnection<br/>[Class]"]
    Store["createDiagnosticsLog<br/>[Factory Function]"]
    ClipAd["writeClipboardText<br/>[Function]"]
  end

  Trystero["trystero<br/>[External Library]"]
  Storage["localStorage<br/>[Browser Storage]"]

  Page -->|"report, download,<br/>copy, clear"| Report
  Report -->|"read, clear"| LogPort
  Report -->|"copy"| Clip
  Report -->|"download"| FilePort
  Ctrl -->|"record"| LogPort
  Session -->|"record"| LogPort
  Session -->|"hands over the<br/>recording class"| Trystero
  Trystero -->|"constructs"| Recorder
  Recorder -->|"record"| LogPort
  Store -.->|"implements"| LogPort
  ClipAd -.->|"implements"| Clip
  Store -->|"own key per tab"| Storage

  classDef page fill:#DDD6FE,stroke:#7C3AED,color:#2E1065
  classDef app  fill:#DBEAFE,stroke:#2563EB,color:#172554
  classDef adp  fill:#99F6E4,stroke:#0D9488,color:#042F2A
  classDef ext  fill:#FFEDD5,stroke:#EA580C,color:#3F1D0B,stroke-dasharray:5 4

  class Page page
  class Report,Ctrl,LogPort,Clip,FilePort app
  class Session,Recorder,Store,ClipAd adp
  class Trystero,Storage ext

  style pageslane fill:#F5F3FF,stroke:#7C3AED,stroke-width:2px,color:#14171f
  style applane fill:#EFF6FF,stroke:#2563EB,stroke-width:2px,color:#14171f
  style adapterlane fill:#F0FDFA,stroke:#0D9488,stroke-width:2px,color:#14171f
```

### Component responsibilities

#### Pages FSD layer · `pages/diagnosis`

| Component | Responsibility |
|---|---|
| **Diagnosis**<br>«React Component» | The `/diagnosis` page: shows the report, and offers download, copy and clear. |

#### Application layer · `src/application`

| Component | Responsibility |
|---|---|
| **useDiagnosisReport**<br>«React Hook» | Formats the report with the domain's report formatter, downloads it as `estimate-diagnosis-<date>-<time>.txt`, copies it, and clears the log. |
| **liveLink**<br>«Factory Function» | Records the session start (code and role) and the connection **status the user saw**: the derived one, so a participant reads `connecting` until the facilitator announces itself. Records a status only when it changes, and `idle` when a live session ends. |
| **DiagnosticsLog**<br>«Port Interface» | Where entries are recorded, read and cleared. |
| **ClipboardApi**, **FileDownloadApi**<br>«Port Interface» | Copying the report, and downloading it as a file. |

#### Adapters layer · `src/adapters`

| Component | Responsibility |
|---|---|
| **createJoinSession**<br>«Factory Function» | Opens the room so that it records peers joining (once each) and leaving and Trystero's room errors, and hands Trystero the recording class to build its connections with. Every join shares one class, so a tab numbers its attempts across reconnects. |
| **RecordingPeerConnection**<br>«Class» | Records each WebRTC connection Trystero builds as a numbered **attempt**, through the lifecycle below. |
| **createDiagnosticsLog**<br>«Factory Function» | Implements the diagnostics log in `localStorage`. A tab writes only its own key, at most 500 entries, so tabs never overwrite each other. A read merges every tab in time order and keeps the newest 500; a new tab removes the keys of tabs none of whose entries a read would keep. |
| **writeClipboardText**<br>«Function» | Implements the clipboard port with the browser's clipboard. |

## Attempt lifecycle

One attempt's lifecycle. Trystero keeps spare offer connections that may never be used, so
a connection is numbered only once it has a remote description. Trystero closes an attempt
that never left the `new` state, and closing fires no event, so the recorder records a
closed attempt from inside its own close:

```mermaid
stateDiagram-v2
  [*] --> Unnumbered: Trystero constructs it
  Unnumbered --> Numbered: remote description set
  Unnumbered --> [*]: closed unused, nothing recorded
  Numbered --> Numbered: state change, rtc-state
  Numbered --> Settled: connected or failed
  Settled --> Closed: close, rtc-state closed
  Numbered --> Closed: close, rtc-candidates and rtc-state closed
  Closed --> [*]
```

On reaching `Settled`, the attempt records both sides' candidate kinds (`rtc-candidates`)
from their session descriptions and, if it connected, the selected pair (`rtc-selected`)
from the connection's statistics: the pair the transport names, or in Firefox, which names
none, the pair marked selected.

## What is recorded

What each entry kind holds. Every entry also carries its time (`at`, UTC ISO 8601, so
entries sort as text) and its tab's short random id (`tab`, which a read takes from the key
the entry is stored under). The report labels each line with its tab and the role of that
tab's latest `session-start`:

| `kind` | Recorded by | Holds |
|---|---|---|
| `session-start` | `liveLink` | `sessionCode`, `role` |
| `status` | `liveLink` | `status`: `connecting`, `connected`, `disconnected` or `idle` |
| `peer-join`, `peer-leave` | `createJoinSession` | `peer`: the first 6 characters of the Trystero peer id |
| `join-error` | `createJoinSession` | A [join failure](peer-transport.md#connection-state-machine). `error`: Trystero's text for it, peer ids in it shortened; `peer` when Trystero names one |
| `room-error` | `createJoinSession` | Any other Trystero room error. `code` only, such as `relay-failed`: Trystero may build the text from an underlying error that names a relay's address; `peer` when Trystero names one |
| `rtc-candidates` | `RecordingPeerConnection` | `attempt`, `side` (`local` or `remote`), `candidates`: type (`host`, `srflx`, `prflx`, `relay`) and protocol (`udp`, `tcp`) only |
| `rtc-state` | `RecordingPeerConnection` | `attempt`, `connectionState`, `iceConnectionState`: the browser's values, or `unknown` for one the domain doesn't list |
| `rtc-selected` | `RecordingPeerConnection` | `attempt`, the `local` and `remote` candidate kinds of the pair in use |

**Never recorded**<br>
Names, estimate values, item titles, notes and addresses. A candidate is parsed for its
type and protocol only, so no IP address, port or mDNS host name reaches storage, and a
tester can forward the file without reading it.

**An entry that can't be read**<br>
Reading the log back, and recording into a tab's own key, checks every stored entry and
leaves out one this app didn't write, such as one from hand-edited browser storage.

**Not tied to a peer**<br>
Trystero creates a connection without telling it which peer it's for, so an attempt is
only numbered. The reader matches attempts to the neighbouring peer and join-error lines
by time.

**A typical failure**<br>
Between peers that can't reach each other directly (see
[Why connections drop](peer-transport.md#why-connections-drop)), the attempt typically ends `closed`
with ICE still `new`, next to Trystero's `peer-connect-failed` room error "could not connect to peer … after
exchanging SDP; configure TURN …".

## Specs

| Spec | Test Level | Covers |
|---|---|---|
| [integration/connection-diagnostics](../../../specs/live-session/integration/connection-diagnostics.feature) | `integration` | What the network adapter records about a connection attempt: candidate types and protocols, never an address |
| [e2e/connection-diagnosis](../../../specs/live-session/e2e/connection-diagnosis.feature) | `e2e` | The diagnosis report in the app, and the way in from the problem notice |
