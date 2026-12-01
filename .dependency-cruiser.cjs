// The import half of `pure-domain`, and `app-layer-core`, `adapters-inward` and `ui-no-adapters` from docs/technical/architecture-rules.md as
// dependency-cruiser rules. `fsd-downward` stays with Steiger, the I/O globals ban and coverage of `pure-domain` with
// oxlint and vitest.
const UI = '^src/(pages|widgets|features|entities|shared)/'
const TEST = '\\.test\\.tsx?$'
// Domain files that may import vitest (`pure-domain`): tests and their helpers.
const DOMAIN_TEST_SUPPORT = [
  '^src/domain/.*\\.test\\.tsx?$',
  '^src/domain/testFixtures\\.ts$',
  '^src/domain/estimate/testHelpers\\.ts$',
]
const sharedOptions = require('./.dependency-cruiser.shared.cjs')

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      // Guards the rules below: an import that cannot be resolved is not in the
      // graph, so no layer rule could ever fire on it.
      name: 'no-unresolvable-imports',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      // A `.testKit.ts` module holds test fakes and imports vitest: only tests
      // and other test kits may import it, so no production path can.
      name: 'test-kit-only-in-tests',
      severity: 'error',
      from: { pathNot: [TEST, '\\.testKit\\.ts$'] },
      to: { path: '\\.testKit\\.ts$' },
    },
    {
      name: 'pure-domain-imports-nothing-outside-itself',
      severity: 'error',
      from: { path: '^src/domain/', pathNot: DOMAIN_TEST_SUPPORT },
      to: { pathNot: '^src/domain/' },
    },
    {
      name: 'pure-domain-tests-import-only-domain-and-vitest',
      severity: 'error',
      from: { path: DOMAIN_TEST_SUPPORT },
      to: { pathNot: ['^src/domain/', 'node_modules/vitest/'] },
    },
    {
      name: 'app-layer-core-no-ui-no-adapter',
      severity: 'error',
      from: { path: '^src/application/' },
      to: { path: '^src/(pages|widgets|features|entities|shared|app|adapters)/' },
    },
    {
      name: 'app-layer-core-no-router-or-transport',
      severity: 'error',
      from: { path: '^src/application/' },
      to: {
        path: 'node_modules/(react-router|react-router-dom|trystero|@trystero-p2p)/',
      },
    },
    {
      name: 'adapters-inward-no-ui-no-framework',
      severity: 'error',
      from: { path: '^src/adapters/' },
      to: {
        path: [
          '^src/(pages|widgets|features|entities|shared|app)/',
          'node_modules/(react|react-dom|zustand|react-router)/',
        ],
      },
    },
    {
      // A .tsx file gets `react/jsx-runtime` from the compiler without writing an import,
      // so the import rules above cannot see that it depends on React. A module rule needs a
      // dependents condition, and fewer than 100 dependents is true for any file here.
      name: 'no-jsx-in-domain-or-adapters',
      severity: 'error',
      scope: 'module',
      from: {},
      module: {
        path: '^src/(domain|adapters)/.*\\.tsx$',
        numberOfDependentsLessThan: 100,
      },
    },
    {
      name: 'adapters-inward-application-only-outbound-ports',
      severity: 'error',
      from: { path: '^src/adapters/' },
      to: { path: '^src/application/', pathNot: '^src/application/ports/outbound/' },
    },
    {
      name: 'ui-no-adapters-no-adapter-import',
      severity: 'error',
      from: { path: UI },
      to: { path: '^src/adapters/' },
    },
    {
      name: 'ui-no-adapters-ui-application-only-through-barrel',
      severity: 'error',
      from: { path: UI },
      to: { path: '^src/application/(stores|ports|useCases)(/|\\.|$)' },
    },
    {
      name: 'ui-no-adapters-composition-entry-only-in-app-and-tests',
      severity: 'error',
      from: { path: UI, pathNot: TEST },
      to: { path: '^src/application/composition(/|\\.|$)' },
    },
    {
      name: 'ui-no-adapters-testing-entry-only-in-tests',
      severity: 'error',
      from: { path: '^src/(pages|widgets|features|entities|shared|app)/', pathNot: TEST },
      to: { path: '^src/application/testing(/|\\.|$)' },
    },
    {
      name: 'ui-no-adapters-app-application-only-through-barrel',
      severity: 'error',
      from: { path: '^src/app/' },
      to: { path: '^src/application/(stores|ports|useCases)(/|\\.|$)' },
    },
  ],
  options: {
    ...sharedOptions,
    tsConfig: { fileName: 'tsconfig.app.json' },
  },
}
