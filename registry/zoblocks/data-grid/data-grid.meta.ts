import { defineComponentMeta } from "@zoblocks/component-meta";

export default defineComponentMeta({
  name: "data-grid",
  title: "Data Grid",
  technicalName: "DataGrid",
  tier: "free",
  status: "beta",
  since: "0.6.0",
  layer: "clinical",

  summary:
    "A worklist that states what it is showing out of what, holds arriving results behind a line, and names the model when you sort by one.",

  tagline: "States its coverage before it shows you the rows.",
  description:
    "A clinical worklist with explicit coverage, named absence, derived-value provenance, held arrivals and optional built-in toolbar controls.",
  /*
   * Four claims, in the fewest words that still carry them.
   *
   * This was one 180-word paragraph and it read as a wall. The first sentence
   * is set as the heading by the page, so it has to be the claim; the rest is
   * the evidence, and the evidence is four consequences that each fit in a
   * clause. Nothing was dropped — coverage, absence, derivation and held
   * arrivals are all still here.
   */
  rationale:
    "Every grid renders the six rows on screen and says nothing about the other 306. That is a claim the component makes and cannot support: the filter was set at 07:00 by somebody who has stopped seeing it, and the reader at 15:00 believes this is the whole team. So coverage is required, absence is said in words rather than an em dash, a derived column names the model it ranks by, and results that land are held rather than merged.",

  categories: ["Clinical", "Data Display"],

  fhir: [
    {
      name: "Bundle",
      url: "https://hl7.org/fhir/R4/bundle.html",
      note: 'Bundle.total is optional and the spec forbids building paging URLs by hand, so "6 of 312" is a sentence many conformant servers cannot support. That is why total accepts "unknown".',
    },
    {
      name: "Observation",
      url: "https://hl7.org/fhir/R4/observation.html",
      note: "dataAbsentReason, narrowed to the five distinctions a reader acts on differently. A client who declines a PHQ-9 is a clinical event, not a gap.",
    },
    {
      name: "Patient",
      url: "https://hl7.org/fhir/R4/patient.html",
      note: 'The subject of the identity line. A masked row says "restricted record" and names nobody, which is what 42 CFR Part 2 requires.',
    },
    {
      name: "RiskAssessment",
      url: "https://hl7.org/fhir/R4/riskassessment.html",
      note: "The shape a derived column carries. prediction.probabilityDecimal is the number; the derivation is what makes it safe to sort by at all.",
    },
  ],

  states: [
    "Coverage above the data",
    "A total the source will not give",
    "Absence, said five ways",
    "Sorted by a derived column",
    "Results arrived, nothing moved",
    "The row the reader is on",
    "Compact density",
    "Everything, with nothing hidden",
    "Too many rows to render honestly",
    "Selected, with the verbs that reach them",
    "Pinned identity, scrolled sideways",
    "Loading more, and the end of what is known",
    "Framed by the host, not by itself",
    "Toolbar, criteria and filter panel",
    "The predicate matched nobody",
    "Saved views, including modified and overflowed views",
    "Custom saved view management actions",
    "Save changes and alternative save actions",
    "Search pending, results, empty and error states",
    "Search scope selection",
    "View settings and density selection",
    "Manage visible and hidden columns",
    "Expanded and collapsed toolbar",
    "Visible and hidden criteria",
    "Full-screen presentation",
    "Responsive toolbar and overflow actions",
    "Keyboard shortcuts and styled tooltips",
  ],

  a11y: [
    {
      label: "A real grid, with two-dimensional navigation",
      detail:
        'role="grid" with a roving tabindex over cells. Arrows move one cell, Home and End move within the row, Ctrl+Home and Ctrl+End reach the first header cell and the last cell, Page Up and Page Down move ten rows. The engine under the table most teams reach for ships zero keyboard handlers.',
    },
    {
      label: "aria-rowcount counts the cohort, not the page",
      detail:
        'A reader on row 4 of 6 in a caseload of 312 is told exactly that. Where the source will not give a total the attribute is -1, which is ARIA\'s "not known", rather than the page size dressed up as an answer.',
    },
    {
      label: "Focus follows the row, not the row's position",
      detail:
        "The cursor is a row key and a column key, so sorting, admitting arrivals, or the caller replacing the array cannot move focus onto a different patient. Every grid that stores a pair of indices has this defect.",
    },
    {
      label: "The header is reachable, so sorting is reachable",
      detail:
        "Sortable headers are buttons inside the columnheader and sit in the same roving sequence as the cells. A grid whose sort controls are only clickable cannot be sorted by keyboard at all.",
    },
    {
      label: "Nothing is carried by colour",
      detail:
        "Sort state is a glyph, a weight and aria-sort. The current row is a margin marker rather than a tint. Absence is a word in italic. All of it survives forced-colors, a monochrome print and a photograph of a monitor.",
    },
    {
      label: "Held results are announced without moving anything",
      detail:
        "The held line is a polite live region, so a screen-reader user learns results are arriving. Nothing is inserted into the table until they ask, so the announcement never coincides with rows moving under a cursor.",
    },
    {
      label: "The focus ring is drawn inside the cell",
      detail:
        "An outline on a cell under border-collapse is clipped by its neighbour's border, which loses half the ring exactly at the edge of a scroll container. It is an inset shadow with a second inset ring behind it, so it reads on any cell background.",
    },
    {
      label: "The table is named, and the name is not printed twice",
      detail:
        "`caption` is required and rendered visually hidden; the masthead carries the same claim in larger type. A grid with no accessible name is a wall of unlabelled cells.",
    },
    {
      label: "Toolbar controls are keyboard reachable",
      detail:
        "Saved views use a keyboard-navigable tab list. Toolbar buttons, menus and the Manage columns dialog support keyboard interaction and focus restoration.",
    },
    {
      label: "Custom saved view actions support keyboard interaction",
      detail:
        "Custom view action menus support keyboard activation, arrow navigation, Home, End and Escape. Closing the submenu restores focus to its trigger without changing the selected view.",
    },
    {
      label: "Shortcuts are scoped to the grid",
      detail:
        "F opens Filter, S opens Sort, Shift+V opens View settings, Shift+C opens Manage columns, and Ctrl or Meta+F opens Search when the corresponding action is available. Shortcuts do not intercept ordinary typing in editable controls.",
    },
    {
      label: "Tooltips support pointer and keyboard interaction",
      detail:
        "Toolbar tooltips appear after a pointer delay or immediately on keyboard-visible focus. Visible tooltips are associated with their triggers using aria-describedby and support Escape dismissal within the grid.",
    },
    {
      label: "Responsive controls retain keyboard access",
      detail:
        "Saved views and secondary toolbar actions move into overflow menus as available space decreases. Focus is restored to an available control when responsive changes remove the focused trigger.",
    },
    {
      label: "Responsive layout and reflow",
      detail:
        "The table scrolls horizontally inside its own container. The masthead, held line and footnotes reflow independently. The toolbar adapts to available container width through overflow menus and compact controls. Full reflow conformance at a 320px viewport has not been established for the built-in toolbar.",
    },
    {
      label: "Search feedback is announced",
      detail:
        "Search exposes pending, result, empty and error feedback. Live announcements communicate search state without requiring the reader to move focus into the results.",
    },
  ],

  limitations: [
    "There is no virtualiser or built-in server row model. The grid refuses past its configured row ceiling rather than degrading; the host owns server paging and supplies the rows to render.",
    "Multi-column sort ranks can be displayed, but the host owns the sort configuration and applies the requested ordering to the rows.",
    "Column pinning, grouping and visibility are supported. The host supplies column definitions, grouping and pinning configuration; column visibility is managed within the grid.",
    "Selection is controlled by the host. Row expansion is not provided, and destructive bulk actions remain the responsibility of the host.",
    "Filtering remains caller-owned. Built-in Filter and Sort actions request host behavior, while the toolbar, criteria and filter-panel slots allow custom controls and editors.",
    "Search interaction state, debouncing, cancellation and result feedback are managed by the grid. The host supplies the search implementation, permitted fields and resulting rows.",
    "Saved views, save actions and custom view management actions are configured by the host. The grid does not provide a persistence service or enforce authorization.",
    "Custom view Rename, Duplicate and Delete actions request host behavior. Confirmation dialogs, name validation, mutation handling and notifications remain host responsibilities.",
    "The responsive toolbar supports compact layouts, but a dedicated phone layout is not provided.",
    "The export helper produces delimited text, not XLSX. Typed cells are the stronger answer to formula injection; the quote prefix is what is available without a writer dependency.",
    "`status` columns sort by a declared order that the caller supplies. There is no terminology binding, so a mis-declared order sorts wrongly and nothing catches it.",
    "Strings are English and not routed through @zoblocks/intl — true of every registry component today.",
  ],

  related: [
    "advanced-filter",
    "chart-context-menu",
    "result-value",
    "risk-indicator",
    "clinical-status",
  ],

  dependencies: ["clsx", "tailwind-merge", "lucide-react", "@zoblocks/tabs"],
  registryDependencies: ["utils", "tokens", "grid-core"],

  usage: `import { DataGrid, type DataGridColumn } from "@/components/zoblocks/data-grid";
import "@/styles/zoblocks-grid.css";
import "@zoblocks/tabs/styles.css";

const columns: DataGridColumn<Row>[] = [
  { key: "name", header: "Patient", kind: "text", value: (r) => r.name },
  { key: "mrn", header: "MRN", kind: "identifier", value: (r) => r.mrn },
  {
    key: "phq9",
    header: "PHQ-9",
    kind: "measure",
    // An absence is a value, not a hole. There is no null to pass here.
    value: (r) => r.phq9 ?? { absent: "awaiting" },
  },
  {
    key: "risk",
    header: "Disengagement risk",
    kind: "number",
    value: (r) => r.risk,
    derived: {
      model: "disengagement",
      version: "v1.8",
      validatedOn: "9,140 outpatient episodes",
      population: "adults, English-language intake only",
    },
  },
];

<DataGrid
  caption="Clients on this team's caseload with a raised PHQ-9 or a recent risk screen"
  title="Caseload · PHQ-9 raised or risk screened"
  columns={columns}
  rows={rows}
  rowKey={(row) => row.mrn}
  coverage={{
    shown: rows.length,
    total: cohortTotal,
    noun: "clients on this team's caseload",
    predicate: "PHQ-9 of 10 or more, or a risk screen in the last 14 days.",
  }}
  toolbar={<ToolbarControls />}
  filterPanel={showFilters ? <FilterEditor /> : null}
  criteria={<CriteriaSummary />}
  identify={(row) => ({ primary: row.name, secondary: \`MRN \${row.mrn}\` })}
  arrivals={held}
  onAdmitArrivals={admit}
/>`,

  guidance: {
    use: [
      "For any list somebody will act from — a worklist, a queue, a cohort, a results review. The coverage line is what makes it safe to act from, and it is the reason to reach for this rather than a table.",
      'With `coverage` computed from the query, not from the array. `shown` is the array; `total` is what the predicate matches, and if the source will not say, pass "unknown" rather than the array length again.',
      "With `derived` on every column whose values a model produced. The footnote is generated from it, so the alternative to filling it in is a page that presents a prediction as an observation.",
      "With `identify` wherever a row leads to an action. It is the line that re-states who the row is about at the point of action, which is the control the wrong-patient literature actually supports.",
      "With `arrivals` rather than by mutating `rows` when results stream in. The component's whole claim about live data is that it does not act on it until asked.",
      "Configure the built-in toolbar when the host needs saved views, search, filter and sort actions, view settings, column visibility or full-screen presentation.",
      "Use the layout slots when the host needs a consistent place for custom toolbar controls, active criteria or a filter editor.",
      "Keep data retrieval, predicate evaluation, authorization and saved-view persistence in the host. The grid manages presentation and interaction state, not access policy.",
      "Configure savedViews.customViewActions to expose Rename, Duplicate and Delete actions for eligible custom views supplied through moreItems.",
      "Supply only permitted custom view action callbacks and validate authorization again in the host before performing a mutation.",
      "Supply only permitted search fields and return authorized results from the host search implementation.",
      "Check the search request's AbortSignal before publishing matching rows or updating coverage. A superseded request must not overwrite newer results.",
      "Implement search.onClear to restore the unsearched rows and their corresponding coverage.",
      "Mark eligible columns with hideable to enable column visibility controls. Internal column visibility is not automatically persisted with saved views.",
    ],
    avoid: [
      "As a layout table. It is a grid with a keyboard model and a coverage claim; for two columns of static text a `<table>` is correct and cheaper.",
      "With `total` set to `rows.length` when it is not. That is the failure this component exists to prevent, written by hand — use `localGridCoverage(rows)` when you genuinely have everything.",
      'With an em dash, a blank or "N/A" returned from `value`. Return the absence object; a string "—" sorts as text and tells the reader nothing about why.',
      "With client-side data past a few thousand rows. The ceiling refuses at 20,000 and the honest answer well before that is server paging.",
      "As the surface that runs a destructive action. Compose ChartContextMenu on the row: the menu names its subject before it offers a verb, and this grid deliberately owns no actions.",
    ],
  },

  uxGuidelines: {
    do: [
      "Write `predicate` as a sentence somebody could read aloud in supervision: “PHQ-9 of 10 or more, or a risk screen in the last 14 days.”",
      "Give `noun` the thing being counted — “clients on this team's caseload”, “assessments awaiting review” — so the coverage line reads as a claim rather than as a row count.",
      "Put the identifier in `identity.secondary`. A name is not an identifier, and two clients on one caseload sharing a surname is in every study of this failure.",
      "Set `kind` on every column. It decides alignment, whether digits are compared as a quantity, and whether the first click sorts worst-first.",
      "Use `footnote` for anything the header cannot say in two words — a unit, a reference range, a collection method — instead of widening the header.",
    ],
    dont: [
      "Do not sort by a derived column on first paint. Ranking by model output is a clinical act, and doing it before anyone asked makes it the component's act rather than the reader's.",
      "Do not merge arrivals on a timer. The count waiting is information; the merge is a decision, and it belongs to whoever has their hand on the pointer.",
      "Do not colour a whole row by severity. The row marker means “you are here”; a second full-row tint makes the two indistinguishable, and both vanish in print.",
      "Do not hide the coverage line on small screens. It is the first thing to be dropped and the last thing that should be.",
      "Do not return different absence reasons for the same underlying fact across rows. The footnote is de-duplicated by reason, and three phrasings of “awaiting” produce three footnotes.",
    ],
  },

  tags: ["data-display", "sortable", "keyboard-first", "print-safe", "themeable"],
  aliases: [
    "data grid",
    "worklist",
    "patient list",
    "table",
    "results table",
    "cohort table",
    "census grid",
  ],

  domain: {
    industries: ["healthcare", "behavioral-health"],
    clinicalContext:
      "A caseload list is where behavioral health work is dispatched from, and it fails in three ways: it implies a completeness it does not have, it moves a row out from under an action, and it draws a withheld value the same as an unrecorded one. 42 CFR Part 2 makes the third a question of entitlement rather than of tidiness.",
    workflows: ["assessment", "care-coordination", "documentation", "medication"],
    phi: {
      handles: true,
      notes:
        "Every cell is caller-supplied and the grid stores none of it. The identity line renders what identify returns and no more, and a masked identity names nobody.",
    },
    auditable: false,
    permissions: ["chart.read"],
    terminology: ["FHIR", "LOINC"],
  },

  controls: [
    {
      prop: "density",
      control: "select",
      label: "Density",
      options: ["comfortable", "regular", "compact"],
      defaultValue: "regular",
    },
    {
      prop: "pinnedColumns",
      control: "slider",
      label: "Pinned columns",
      min: 0,
      max: 2,
      step: 1,
      defaultValue: 1,
    },
    { prop: "masthead", control: "switch", label: "Masthead", defaultValue: true },
    { prop: "footer", control: "switch", label: "Footer", defaultValue: true },
    { prop: "onSortChange", control: "event", label: "onSortChange" },
    { prop: "onSelectionChange", control: "event", label: "onSelectionChange" },
    { prop: "onReachEnd", control: "event", label: "onReachEnd" },
    { prop: "onRowActivate", control: "event", label: "onRowActivate" },
    { prop: "onAdmitArrivals", control: "event", label: "onAdmitArrivals" },
  ],

  a11yChecks: [
    {
      wcag: "2.1.1",
      name: "Keyboard",
      status: "pass",
      how: "Arrows, Home, End, Ctrl+Home, Ctrl+End, Page Up and Page Down move the cursor; Enter activates a row; the header is in the same sequence so sorting is reachable. Nothing needs a pointer.",
      evidence: "data-grid.test.tsx",
    },
    {
      wcag: "4.1.2",
      name: "Name, role, value",
      status: "pass",
      how: 'role="grid" named by the masthead title, with rowgroup, row, columnheader and gridcell stated explicitly, aria-sort on every sortable header, and aria-rowindex and aria-colindex on every cell.',
      evidence: "data-grid.test.tsx",
    },
    {
      wcag: "1.3.1",
      name: "Info and relationships",
      status: "pass",
      how: 'aria-rowcount is the cohort plus the header row, or -1 where the total is unknown. Header cells carry scope="col". The caption names the table for a screen reader without printing it twice.',
      evidence: "data-grid.test.tsx",
    },
    {
      wcag: "1.4.1",
      name: "Use of colour",
      status: "pass",
      how: "Sort is a glyph plus a weight plus aria-sort; the current row is a margin marker, not a tint; absence is a word. Asserted by rendering with no colour available.",
      evidence: "data-grid.test.tsx",
    },
    {
      wcag: "4.1.3",
      name: "Status messages",
      status: "pass",
      how: 'The held-arrivals line is a polite live region carrying the count and the words “nothing moved”. The capacity refusal is role="status".',
      evidence: "data-grid.test.tsx",
    },
    {
      wcag: "2.4.7",
      name: "Focus visible",
      status: "pass",
      how: "An inset two-ring shadow rather than an outline, because an outline on a collapsed-border cell is clipped by its neighbour exactly at the edge of a scroll container.",
      evidence: "grid.css",
    },

    {
      wcag: "2.5.8",
      name: "Target size (minimum)",
      status: "pass",
      how: "Header sort buttons take a 28px floor and the admit control 26px, rather than the 2.75rem density target — a pointer size for a thumb, and three times the height of the 10px labels inside them. Both clear the 24px minimum SC 2.5.8 asks for.",
      evidence: "grid.css",
    },
  ],

  fixtures: ["caseloadPhq9", "unknownTotal"],

  examples: [
    /* ---------------------------------------------------------------- */
    /* Layout — caller-owned controls, placed by the grid                */
    /* ---------------------------------------------------------------- */
    {
      id: "toolbar-layout",
      group: "Layout",
      title: "Controls supplied by the host, placed by the grid",
      description:
        "The grid provides a shared place for toolbar controls, active criteria and an optional filter panel. The host supplies the content and owns its state and behavior; the grid only places and styles them above the rows.",
      code: `<DataGrid
  {...props}
  toolbar={<ToolbarControls />}
  filterPanel={showFilters ? <FilterEditor /> : null}
  criteria={<CriteriaSummary />}
/>`,
    },
    {
      id: "built-in-toolbar",
      group: "Layout",
      title: "Built-in toolbar with host-owned behavior",
      description:
        "Configure saved views, custom view management, search, filter and sort actions, view settings, criteria visibility and full-screen presentation through typed props. The grid owns the interaction surfaces; the host supplies authorized data, editor behavior, saved view mutations and persistence. Search results are published through rows, and onClear restores the unsearched data.",
      code: `<DataGrid
  {...props}
  rows={displayedRows}
  coverage={coverage}
  density={density}
  savedViews={{
    items: [
      { key: "overview", label: "Overview" },
      { key: "patients", label: "Patients" },
      { key: "appointments", label: "Appointments" },
    ],
    moreItems: customSavedViews,
    selectedKey: selectedViewKey,
    onSelectionChange: selectView,
    customViewActions: {
      onRename: requestRenameView,
      onDuplicate: requestDuplicateView,
      onDelete: requestDeleteView,
    },
    saveChanges: {
      modified: viewModified,
      canSave: canSaveViews,
      onSave: saveView,
      onSaveAsNew: saveAsNewView,
      onRevert: revertView,
    },
  }}
  search={{
    placeholder: "Search records",
    debounceMs: 300,
    onSearch: async ({ query, fields, signal }) => {
      const result = await searchRecords({
        query,
        fields,
        signal,
      });

      if (signal.aborted) return {};

      setDisplayedRows(result.rows);
      return { total: result.total };
    },
    onClear: restoreUnsearchedRows,
  }}
  filter={{
    open: filterOpen,
    onOpen: openFilterEditor,
  }}
  sortAction={{
    open: sortOpen,
    onOpen: openSortEditor,
  }}
  viewSettings={{
    onDensityChange: setDensity,
  }}
  criteria={<CriteriaSummary />}
  criteriaVisibility={{
    visible: criteriaVisible,
    onVisibilityChange: requestCriteriaVisibility,
  }}
  collapsibleToolbar
  fullScreen
/>`,
    },
    /* ---------------------------------------------------------------- */
    /* Coverage — what the grid claims about the rows it is not showing   */
    /* ---------------------------------------------------------------- */
    {
      id: "coverage",
      group: "Coverage",
      title: "Coverage is arithmetic, not a footer note",
      description:
        "The claim goes above the rows it is about: 6 of 312, and the predicate that produced them. Rendering the page size as the total is the one failure this type exists to prevent — and aria-rowcount says 313, so a screen reader hears the same number.",
      fixture: "caseloadPhq9",
    },
    {
      id: "unknown-total",
      group: "Coverage",
      title: "A total the source will not give",
      description:
        "Bundle.total is optional in FHIR, so “the server did not say” is the common case, not an edge. The grid says so in words and sets aria-rowcount to -1 rather than inventing a denominator.",
      fixture: "unknownTotal",
    },
    {
      id: "everything",
      group: "Coverage",
      title: "Everything, with nothing hidden",
      description:
        "When every match is on screen the grid says that too — “All 6 referrals” — because silence would leave the reader to guess whether there is more.",
    },
    {
      id: "empty",
      group: "Coverage",
      title: "The predicate matched nobody",
      description:
        "Zero rows is an answer, stated as one — “No clients match.” — with the column headers still drawn, so the reader can see what was being looked for.",
    },
    {
      id: "refusal",
      group: "Coverage",
      title: "A refusal, not a nine-second paint",
      description:
        "Above the ceiling the grid refuses rather than degrading, and says what to do instead. Twenty thousand is the measured default — where a forty-column model on a shared ward workstation stops being usable; the example sets 4 to show it.",
      fixture: "unknownTotal",
    },

    /* ---------------------------------------------------------------- */
    /* What a cell says                                                   */
    /* ---------------------------------------------------------------- */
    {
      id: "absence",
      group: "What a cell says",
      title: "An absence sorts last, in both directions",
      description:
        "Awaiting, restricted, not recorded, declined, not known — five absences, each in words with its reason in the foot. A PHQ-9 the client has not completed is not a PHQ-9 of zero, so absences sort after every value whichever way the column runs.",
      fixture: "caseloadPhq9",
    },
    {
      id: "derived",
      group: "What a cell says",
      title: "Sorting by a model is ranking a prediction",
      description:
        "The derivation travels with the column, so the footnote is generated rather than remembered. Sorting by it promotes the footnote to a statement under the table: “Sorted by a prediction — see note 1.”",
      fixture: "caseloadPhq9",
    },
    {
      id: "arrivals",
      group: "What a cell says",
      title: "Results arrive; nothing moves",
      description:
        "The grid counts what has landed and holds it: “3 results arrived at 11:47 — nothing moved.” Merging is the reader's decision, taken when they ask, because a row that jumps under a pointer is a row somebody acts on by mistake.",
      fixture: "caseloadPhq9",
    },

    /* ---------------------------------------------------------------- */
    /* Reading and acting                                                 */
    /* ---------------------------------------------------------------- */
    {
      id: "reading",
      group: "Reading and acting",
      title: "The row the reader is on",
      description:
        "A real grid with two-dimensional navigation. Click a cell and use the arrows: the foot re-states who the row is about — “Row 2 of 312 — Adeyemi, R., MRN 4471902” — at the point of action, where a wrong-patient error happens.",
    },
    {
      id: "selected",
      group: "Reading and acting",
      title: "Selected, with the verbs that reach them",
      description:
        "Selection is controlled, and only exists when there is something to do with it: omit selectedKeys and there is no checkbox column at all. The bulk bar names how many rows it will act on.",
    },
    {
      id: "pinned",
      group: "Reading and acting",
      title: "Pinned identity, scrolled sideways",
      description:
        "Scroll the grid to the right: the client's name stays. A measure that has scrolled away from the name it belongs to is a number about nobody.",
    },
    {
      id: "loading",
      group: "Reading and acting",
      title: "Loading more, and the end of what is known",
      description:
        "Scroll to the bottom: the grid asks, the host appends, and when there is no more it says so instead of waiting forever. It follows FHIR's link.next rather than a pager, because “page 4 of 7” cannot be built against a server that will not give a total.",
    },

    /* ---------------------------------------------------------------- */
    /* Framing and export                                                 */
    /* ---------------------------------------------------------------- */
    {
      id: "host-framed",
      group: "Framing and export",
      title: "Framed by the host, not by itself",
      description:
        "Inside an application screen that already names the list and its filters, the masthead and foot are the same claim twice. Turn them off; the caption still names the grid for a screen reader, and `describeGridCoverage(coverage)` is the one line the host places instead.",
    },
    {
      id: "export",
      group: "Framing and export",
      title: "An export is an attack surface",
      description:
        "A preferred name is free text from a registration desk. Every cell that would start a formula is neutralised — full-width lookalikes too — and row 1 of the file is the coverage sentence, because an export outlives its screen. Nothing turns this off.",
      fixture: "caseloadPhq9",
    },
  ],

  relationships: {
    builtWith: [],
    usedIn: [],
    patterns: ["chart-review", "care-coordination"],
    alternatives: [
      {
        ref: "care-timeline",
        when: "the rows are one patient's events over time rather than many patients at one moment",
      },
      {
        ref: "chart-command-palette",
        when: "the reader knows which record they want and would rather type its name than scan for it",
      },
    ],
  },

  seo: {
    slug: "data-grid",
    title: 'Data Grid — healthcare worklist with role="grid"',
    description:
      "An accessible React data grid for clinical worklists: it states its coverage above the rows and names the model when you sort by a derived column.",
    primaryKeyword: "react healthcare data grid",
    secondaryKeywords: [
      "accessible react data grid",
      "clinical worklist component",
      "ehr patient list table react",
      "role grid keyboard navigation react",
      "csv formula injection react table",
    ],
    ogImage: "generated",
    searchIntent: "informational",
  },
});
