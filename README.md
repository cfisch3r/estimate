# EstiMate

Live three-point estimation for dev teams — instead of collapsing a backlog item into a single Fibonacci point, EstiMate walks a team through **Best Case / Most Likely / Worst Case** and produces the four numbers stakeholders actually need: **minimum, expected, 90% confidence interval, maximum**.

Based on the three-point estimation method described in the *Developer's Guide to Software Estimation* (agiledojo.de, Episodes I–III).

## Session modes

- **Live mode**<br>
  The team estimates together in real time, each participant submitting their own numbers
  from their own device, connected peer-to-peer (no backend operated by the app — see
  [ADR-001](docs/technical/adr/001-live-collaboration-architecture.md)).
- **Manual mode**<br>
  A facilitator who ran the discussion out-of-band (in person, on a call) types in the
  team's agreed numbers directly, and gets the same calculated ranges, bias guards, and
  report.

Both modes share the same calculation engine, bias guards (symmetric-range nudge, rounding
suggestion, narrow-range nudge, outlier flag), and report and session-file format.

## Status

MVP in progress. Manual mode — mode selection, the unified Workspace (item list +
estimation), and summary — is built, and a session can be saved to a JSON file and loaded
again. Live mode is built end to end — the Trystero peer-to-peer transport, the Join
Session screen, the participant estimating flow, and the facilitator reveal / retry-round
flow (a Workspace state, not a separate screen). Connection-fallback UX is still to come.
See the repo's [Issues](../../issues) for current status.

## Stack

React 19 + TypeScript + Vite, Zustand for state, react-router for navigation, Trystero for
the peer-to-peer transport, Nocturne design system (ported as-is), Vitest + Testing Library
for unit and component tests, and Playwright with playwright-bdd and quickpickle for the
executable Gherkin specs. See [docs/technical/architecture.md](docs/technical/architecture.md)
for the full technical design.

## Development

```sh
pnpm install

pnpm dev                  # start the dev server
pnpm build                # type-check (tsc -b) and production build
pnpm typecheck            # type-check only (tsc -b), no bundling
pnpm preview              # serve the production build locally
pnpm lint                 # oxlint
pnpm format               # prettier --write
pnpm format:check         # prettier --check
pnpm test                 # vitest run, summary output
pnpm test:watch           # vitest in watch mode
pnpm test:verbose         # vitest run, every individual test name and result
```

`pnpm test:e2e` needs `pnpm exec playwright install --with-deps chromium` once beforehand.
The project-specific commands, and which commands must pass before a change counts as
complete, are in [AGENTS.md's Commands section](AGENTS.md#commands).

## Docs

- [docs/README.md](docs/README.md) — the documentation index: domain docs (what EstiMate does), technical docs (how it's built), and shared vocabulary
- [The docs site](docs/technical/runbook.md#docs-site) — the same docs and the specs, rendered for reading and published from `main` with GitHub Pages ([ADR-012](docs/technical/adr/012-docs-website.md))
- [AGENTS.md](AGENTS.md) — conventions for AI coding agents working in this repo

## License

[MIT](LICENSE)
