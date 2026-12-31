"use client";

// GENERATED FILE — DO NOT EDIT.
//
// Produced by `pnpm gen` from each component's *.meta.ts.
// Edit the metadata, then re-run. CI fails if this file is stale.
//
// See content/decisions/0004-generated-component-metadata.md
//
// Generated from registry/zoblocks/data-grid/data-grid.tsx. Edit that file, not this one.
/**
 * DataGrid — a worklist that states what it is showing, out of what.
 *
 *     <DataGrid
 *       caption="Clients with a raised PHQ-9 or a recent risk screen"
 *       title="Caseload · adult outpatient"
 *       columns={columns}
 *       rows={rows}
 *       rowKey={(row) => row.mrn}
 *       coverage={{ shown: 24, total: 1438, noun: "patients in the cohort",
 *                   predicate: "Adult outpatient behavioral health, PHQ-9 of 10 or more in the last 30 days." }}
 *       identify={(row) => ({ primary: row.name, secondary: `MRN ${row.mrn}` })}
 *       arrivals={held}
 *       onAdmitArrivals={admit}
 *     />
 *
 * **It is a document, and it prints.** That is the design, not a nice
 * property of it. A clinical worklist gets printed, photographed, pasted into
 * a handover and read at 3 a.m. on a screen somebody else set the filter on —
 * so it is set as a ruled ledger with a masthead and numbered footnotes,
 * because that is a form that survives all four. Nothing here depends on
 * colour, hover, or an animation running.
 *
 * Four behaviours are the component rather than decoration on it. All four
 * live in `@/lib/zoblocks-grid` so they can be proved without a DOM.
 *
 *   **Coverage is in the masthead, above the data.** Not a footer note: the
 *   reader has to meet the claim before they meet the rows it is about. A
 *   `total` of `"unknown"` says so in words rather than rendering the page
 *   size as if it were the answer.
 *
 *   **A derived column carries a footnote, and sorting by it promotes that
 *   footnote to a statement.** Ranking by model output is ranking a
 *   prediction, and the footnote names the model, its version, what it was
 *   validated on and in whom — the way a real report cites a derived value.
 *
 *   **Arrivals wait behind a line.** Results that have landed are counted and
 *   held. Nothing reorders until the reader asks, because a grid that moves
 *   under a pointer is how somebody actions the row that used to be there.
 *
 *   **The row the reader is on is named at the bottom of the page.** A ledger
 *   has a "read by" line; this is that line, and it re-states the identifier
 *   at the moment of action rather than leaving it at the top of the screen.
 *
 * `role="grid"` with real two-dimensional keyboard navigation, `aria-rowcount`
 * against the *cohort* rather than the page, and `aria-rowindex` on every row.
 * The engine under the table most teams reach for ships one `aria-*`
 * attribute in its entire build and zero keyboard handlers; none of this is
 * inherited, because there was nothing to inherit.
 *
 * Styling lives in `styles/zoblocks-grid.css`, installed alongside.
 */

import * as React from "react";
import { Tabs } from "@zoblocks/tabs";
import {
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  ArrowRight,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Columns3,
  Copy,
  Ellipsis,
  EyeOff,
  Filter,
  Layers,
  List,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  PanelTopClose,
  PanelTopOpen,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Import,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  Type,
  X,
} from "lucide-react";
import { createPortal } from "react-dom";
import { cn } from "../../lib/utils";
import {
  describeGridArrivals,
  describeGridLoaded,
  describeGridSelection,
  describeGridCoverage,
  describeGridDerivation,
  describeGridIdentity,
  gridAbsenceDetail,
  gridAbsenceLabel,
  gridCapacityRefusal,
  gridSelectionState,
  shouldLoadMoreGridRows,
  isGridAbsent,
  moveGridCursor,
  nextGridSort,
  sortGridRows,
  toggleAllGridSelection,
  toggleGridSelection,
  type GridColumnSpec,
  type GridCoverage,
  type GridIdentity,
  type GridSort,
  type GridSortDirection,
  type GridValue,
} from "../../lib/grid";

export {
  GRID_ABSENCE_DETAIL,
  GRID_ABSENCE_LABEL,
  GRID_CLIENT_ROW_CEILING,
  compareGridValues,
  describeGridArrivals,
  describeGridCoverage,
  describeGridDerivation,
  describeGridIdentity,
  gridAbsenceDetail,
  gridAbsenceLabel,
  describeGridLoaded,
  describeGridSelection,
  gridCapacityRefusal,
  gridSelectionState,
  shouldLoadMoreGridRows,
  gridUnseenCount,
  isGridAbsent,
  localGridCoverage,
  moveGridCursor,
  neutraliseGridCell,
  nextGridSort,
  sortGridRows,
  toGridDelimited,
  toggleAllGridSelection,
  toggleGridSelection,
  type GridAbsence,
  type GridAbsent,
  type GridBounds,
  type GridColumnKind,
  type GridColumnSpec,
  type GridCoverage,
  type GridCursor,
  type GridDerivation,
  type GridExportOptions,
  type GridIdentity,
  type GridSelectionState,
  type GridSort,
  type GridSortDirection,
  type GridValue,
} from "../../lib/grid";

/**
 * A column.
 *
 * Extends the engine's spec with the presentational half. Columns are typed
 * objects rather than JSX children on purpose: `<Grid.Column>` makes a column
 * set unserialisable, and an unserialisable column set makes a saved view
 * impossible — which is the feature every worklist product is eventually
 * asked for.
 */
export type DataGridGroup = {
  key: string;
  direction: GridSortDirection;
};

export type DataGridColumnPinning = Readonly<Record<string, "left" | "right">>;

export interface DataGridColumnSearch {
  label: string;
  shortLabel?: string;
  disabled?: boolean;
}

export interface DataGridColumn<Row> extends GridColumnSpec<Row> {
  /** Optional metadata that makes this column searchable. */
  search?: DataGridColumnSearch;
  /**
   * How the value is drawn. Returns nodes; there is no path here that takes a
   * string of markup, which makes raw HTML in a cell a type error rather than
   * a code review.
   *
   * Absence is drawn by the grid whatever this returns, so a caller cannot
   * accidentally render an em dash over a restricted value.
   */
  cell?: (row: Row) => React.ReactNode;
  /** A CSS width for the column, e.g. `"9rem"`. */
  width?: string;
  /** Numbers read right. Defaults from `kind`. */
  align?: "start" | "end";
  /** Anything the header cannot say in two words. Printed as a footnote. */
  footnote?: string;
  /** Whether the host can open filtering for this column. */
  filterable?: boolean;
  /** Whether the host supports categorical grouping for this column. */
  groupable?: boolean;
  /** Whether the host allows this column to be pinned left or right. */
  pinnable?: boolean;
  /** Whether the reader can hide this column using the grid controls. */
  hideable?: boolean;
}

/** A host-configured saved view displayed in the grid toolbar. */
/** Host-provided summary of a saved view's configuration. */
export interface DataGridSavedViewSummary {
  /** View ownership or protection description. */
  description: string;

  /** Human-readable summary of saved filters. */
  filters: string;

  /** Human-readable summary of saved sorting. */
  sort: string;

  /** Human-readable summary of saved grouping. */
  group: string;

  /** Human-readable summary of visible columns. */
  columns: string;

  /** Human-readable summary of saved density. */
  density: string;
}

export interface DataGridSavedView {
  key: string;
  label: string;
  disabled?: boolean;
  disabledReason?: string;
  dirty?: boolean;

  /** Optional read-only configuration preview. */
  summary?: DataGridSavedViewSummary;
}

/** Host-controlled search field selection and permissions. */
export interface DataGridSearchScopeConfig {
  /** Keys of the currently selected searchable columns. */
  selected: readonly string[];

  /** Behavior when no eligible fields are explicitly selected. */
  zeroSelectedBehavior: "allow" | "block" | "default";

  /** Eligible fallback fields used by the default behavior. */
  defaultSelected?: readonly string[];

  /** Whether changing the selection reruns an active search. */
  rerunOnSelectionChange?: boolean;

  /** Optional explanatory text displayed below the search scope options. */
  description?: string;

  onSelectionChange: (selected: readonly string[]) => void;
}

/** A single search request initiated by the grid. */
export interface DataGridSearchRequest {
  query: string;
  fields: readonly string[];

  /** Aborted when the request is superseded, cleared or unmounted. */
  signal: AbortSignal;
}

/** Information returned after a successful search. */
export interface DataGridSearchResult {
  /** Total matching records, when known by the host. */
  total?: number;

  /** Records matching the active filters before search, when known. */
  filteredTotal?: number;
}

/** Configuration for the built-in search control. */
export interface DataGridSearchConfig {
  /** Accessible input label. */
  label?: string;

  /** Search input placeholder. */
  placeholder?: string;

  /** Delay before executing a search. Defaults to 300ms. */
  debounceMs?: number;

  /** Optional host-controlled search field selection. */
  scope?: DataGridSearchScopeConfig;

  /**
   * Execute a search and publish the matching rows through the grid's
   * existing rows prop.
   *
   * The host must check the cancellation signal before publishing results.
   */
  onSearch: (
    request: DataGridSearchRequest,
  ) => DataGridSearchResult | Promise<DataGridSearchResult>;

  /** Restore the host's unsearched data. */
  onClear: () => void;
}

export interface DataGridSaveChangesConfig {
  /** Whether the selected view has unsaved changes. */
  modified: boolean;

  /** Whether the reader is permitted to persist saved views. */
  canSave?: boolean;

  /** Whether persistence is unavailable because the host is offline. */
  offline?: boolean;

  /** Whether saving changes to the selected view is prohibited. */
  saveDisabled?: boolean;

  /** Explanation for why saving is disabled. */
  saveDisabledReason?: string;

  /** Request persistence of the current view configuration. */
  onSave: () => void;

  /** Request creation of a new saved view from the current configuration. */
  onSaveAsNew?: () => void;

  /** Request persistence of the current configuration to another view. */
  onSaveToAnother?: () => void;

  /** Request restoration of the last saved configuration. */
  onRevert: () => void;
}

/**
 * Host-controlled management actions for custom saved views.
 *
 * The grid renders the action entry points. The host owns saved view
 * mutations, validation, permissions and persistence.
 */
export interface DataGridSavedViewActions {
  /** Request renaming a custom saved view. */
  onRename?: (key: string) => void;

  /** Request duplicating a custom saved view. */
  onDuplicate?: (key: string) => void;

  /** Request deleting a custom saved view. */
  onDelete?: (key: string) => void;
}

/**
 * Controlled saved view selection.
 *
 * The host owns view configuration, selection and persistence.
 * The grid renders the tabs, overflow menu, optional save actions
 * and custom saved view management actions.
 * Internal presentation state, including column visibility, is not
 * automatically persisted as part of a saved view.
 */
export interface DataGridSavedViewsConfig {
  items: readonly DataGridSavedView[];

  /** Additional saved views available through the More menu. */
  moreItems?: readonly DataGridSavedView[];

  /** Loading state of the additional saved views. */
  moreStatus?: "loading" | "ready" | "error";

  /**
   * Optional management actions for enabled custom views in moreItems.
   * Only actions with configured callbacks are displayed.
   * Standard views, including overflowed standard views, do not expose
   * these actions. The host owns confirmation, authorization and persistence.
   */
  customViewActions?: DataGridSavedViewActions;

  /** Optional controls for saving and reverting view changes. */
  saveChanges?: DataGridSaveChangesConfig;

  selectedKey: string;
  onSelectionChange: (key: string) => void;
  onTriggerRef?: (key: string, element: HTMLElement | null) => void;
}

/**
 * Host-controlled Filter toolbar action.
 *
 * The grid renders the entry point; the host owns filter definitions,
 * editor state, validation and applying filters to records.
 */
export interface DataGridFilterConfig {
  /** Whether the host's filter picker is open. */
  open: boolean;

  /** Whether the Filter action is unavailable. */
  disabled?: boolean;

  /** Accessible explanation when the action is unavailable. */
  disabledReason?: string;

  /** Request opening the host's filter picker. */
  onOpen: () => void;

  /** Optional trigger reference for host-managed focus restoration. */
  onTriggerRef?: (element: HTMLButtonElement | null) => void;
}

/**
 * Host-controlled Sort toolbar action.
 *
 * The grid renders the entry point; the host owns the sort editor,
 * draft rules, validation and committing sort changes.
 */
export interface DataGridSortActionConfig {
  /** Whether the host's sort editor is open. */
  open: boolean;

  /** Whether the Sort action is unavailable. */
  disabled?: boolean;

  /** Explanation when the action is unavailable. */
  disabledReason?: string;

  /** Request opening the host's sort editor. */
  onOpen: () => void;

  /** Optional trigger reference for host-managed focus restoration. */
  onTriggerRef?: (element: HTMLButtonElement | null) => void;
}

/**
 * Host-controlled view settings.
 *
 * The grid owns menu presentation and keyboard interaction.
 * The host owns editor state, density preferences and saved
 * view persistence.
 */
export interface DataGridViewSettingsConfig {
  /** Whether display density differs from the saved view. */
  modified?: boolean;

  /** Whether the View settings menu is unavailable. */
  disabled?: boolean;

  /** Explanation when the menu is unavailable. */
  disabledReason?: string;

  /** Legacy density toggle callback. */
  onToggleDensity?: () => void;

  /** Request selecting a display density. */
  onDensityChange?: (density: "compact" | "regular" | "comfortable") => void;

  /** Current saved view name. */
  viewName?: string;

  /** Whether the current view cannot be renamed. */
  nameLocked?: boolean;

  /** Request renaming the current view. */
  onRename?: () => void;

  /** Summary of the currently applied filters. */
  filterSummary?: string;

  /** Summary of the currently applied grouping. */
  groupSummary?: string;

  /** Summary of the currently applied sorting. */
  sortSummary?: string;

  /** Request opening the host's grouping workspace. */
  onOpenGroup?: () => void;
}

/**
 * Host-controlled criteria visibility.
 *
 * The host owns editor state, unsaved-change confirmation
 * and the decision to show or hide criteria.
 */
export interface DataGridCriteriaVisibilityConfig {
  /**
   * Preferred criteria visibility.
   * At compact container widths (768px or below), the grid
   * keeps supplied criteria content visible regardless of this preference.
   */
  visible: boolean;

  /** Whether changing criteria visibility is unavailable. */
  disabled?: boolean;

  /** Explanation when the action is unavailable. */
  disabledReason?: string;

  /** Request a change to criteria visibility. */
  onVisibilityChange: (visible: boolean) => void;
}

export interface DataGridProps<Row> {
  /** What the table is, for a screen reader. Required — a grid with no name is a wall. */
  caption: string;
  /** The masthead line. Falls back to `caption`. */
  title?: React.ReactNode;
  /**
   * Draw the masthead — the title, the coverage sentence and the predicate.
   *
   * On by default, because a grid dropped into a page with no framing has to
   * carry its own. Turn it off when the host already frames it: an application
   * screen with a page header naming the list and a filter bar naming the
   * predicate is saying both things twice, and the second copy reads as
   * chrome rather than as the claim it is.
   *
   * `caption` is unaffected — the accessible name never goes away, so the grid
   * is still named for a screen reader when nothing is drawn for the eye. Where
   * the masthead is off, the coverage sentence becomes the host's to place, and
   * `describeGridCoverage(coverage)` is the one line that does it.
   */
  masthead?: boolean;
  /**
   * Draw the foot — the reading line, the sort citation and the footnotes.
   *
   * On by default, for the same reason as the masthead: a grid standing alone
   * has to carry its own provenance, and a derived column with no note beside
   * it is a number with no author.
   *
   * Turning it off does not make an absent cell lie. The absence keeps its
   * word — "Not recorded", "Restricted" — and only loses the superscript that
   * pointed at the note, because the note is no longer on the page. Turn it
   * off only where the host carries provenance itself.
   */
  footer?: boolean;
  /**
   * What to say when the predicate matched nothing.
   *
   * A grid that renders a header over an empty body has said nothing about
   * why, and the reader's next move — widen the filter, or trust that there is
   * genuinely nobody — depends entirely on which it is. The default names the
   * noun from `coverage`; pass a node to say something the host knows and the
   * grid cannot, such as which filter to drop.
   */
  empty?: React.ReactNode;
  /**
   * Optional status row inside the table body, displayed alongside existing
   * rows. Useful when a refresh fails but the previous results are retained.
   */
  bodyStatus?: React.ReactNode;
  /** The right-hand side of the masthead: a window, a source, a role. */
  note?: React.ReactNode;

  /**
   * Optional layout slots above the grid.
   *
   * These are presentation-only: the caller supplies the controls and owns
   * their state and behavior. The grid provides their placement and styling.
   */
  toolbar?: React.ReactNode;
  criteria?: React.ReactNode;
  /** Render the coverage sentence under the criteria instead of in the masthead. */
  coveragePlacement?: "masthead" | "criteria";
  filterPanel?: React.ReactNode;
  /** Saved views rendered by the built-in grid toolbar. */
  savedViews?: DataGridSavedViewsConfig;

  /** Optional built-in search control with host-owned search execution. */
  search?: DataGridSearchConfig;

  /** Optional host-controlled Filter toolbar action. */
  filter?: DataGridFilterConfig;

  /** Optional host-controlled Sort toolbar action. */
  sortAction?: DataGridSortActionConfig;

  /** Optional host-controlled display settings action. */
  viewSettings?: DataGridViewSettingsConfig;

  /** Enable the built-in expanded viewport mode. */
  fullScreen?: boolean;

  /** Enable the built-in toolbar Collapse/Expand action. */
  collapsibleToolbar?: boolean;

  /** Optional host-controlled criteria visibility action. */
  criteriaVisibility?: DataGridCriteriaVisibilityConfig;

  /** The columns, in display order. Typed objects rather than JSX children, so a saved view can carry them. */
  columns: readonly DataGridColumn<Row>[];
  /**
   * The rows supplied by the host.
   *
   * The host owns data retrieval, predicate evaluation, search results
   * and admitting held arrivals. The grid may request those operations
   * through callbacks and apply its existing local presentation behavior.
   */
  rows: readonly Row[];
  /** Stable identity for a row. Focus follows this, not the row's position. */
  rowKey: (row: Row) => string;

  /**
   * What is on screen, out of what.
   *
   * Required, and there is no escape hatch — `localGridCoverage(rows)` is the
   * one line a caller who genuinely has everything writes instead.
   */
  coverage: GridCoverage;

  /** Sort, controlled. */
  sort?: GridSort | null;
  /** Sort, uncontrolled. Defaults to the caller's own row order. */
  defaultSort?: GridSort | null;
  /** Fires on every sort change, including the third activation that clears it back to your order. */
  onSortChange?: (sort: GridSort | null) => void;
  /**
   * Ordered, committed sort rules. Used to show multi-sort precedence;
   * the grid continues to own only its existing single-sort behavior.
   */
  sortRanks?: readonly GridSort[];
  /** Clear one committed sort field by column key. */
  onClearSort?: (columnKey: string) => void;
  /** Open the host's filter UI for one column. */
  onFilterColumn?: (columnKey: string) => void;

  /** The currently grouped column and its direction. */
  group?: DataGridGroup | null;
  /** Change or clear the grouped column. */
  onGroupChange?: (group: DataGridGroup | null) => void;

  /** Per-column pin placement. Omit to retain legacy pinnedColumns behavior. */
  columnPinning?: DataGridColumnPinning;
  /** Change per-column pin placement. */
  onColumnPinningChange?: (pinning: DataGridColumnPinning) => void;

  /**
   * Results that have landed and are being held.
   *
   * The grid never merges these itself. It counts them, says nothing moved,
   * and offers the reader a way to ask — at which point `onAdmitArrivals`
   * fires and the caller decides what the new row set is.
   */
  arrivals?: readonly Row[];
  /** When the arrivals landed, for the held line. */
  arrivalsAt?: string;
  /** The reader asked for the held results. Merge them into `rows`; the grid will not do it for you. */
  onAdmitArrivals?: (rows: readonly Row[]) => void;

  /** Who the row is about, re-stated in the footer at the point of action. */
  identify?: (row: Row) => GridIdentity;

  /** Enter on a row. */
  onRowActivate?: (row: Row) => void;

  /** Above this many rows the grid refuses rather than degrading. */
  ceiling?: number;

  /**
   * Rows the reader has selected, by `rowKey`. Controlled.
   *
   * Omit it and the grid renders no selection column at all — a checkbox that
   * cannot lead anywhere is a control that teaches a reader to expect a bulk
   * action the product does not have.
   */
  selectedKeys?: readonly string[];
  /** Fires with the whole new selection, never a delta — so a caller can store it as-is. */
  onSelectionChange?: (keys: readonly string[]) => void;
  /**
   * What can be done to a selection, rendered in a bar above the table.
   *
   * Receives the selected rows rather than their keys, because the verbs a
   * host offers usually depend on what was picked — and because handing back
   * keys makes every caller re-derive the rows the grid already has.
   */
  bulkActions?: (selected: readonly Row[]) => React.ReactNode;

  /**
   * How many leading columns stay put while the rest scroll sideways.
   *
   * The identity column is the one a reader must never lose: scrolled twelve
   * columns right with no name in view, every row is the same row. Offsets are
   * measured rather than declared, so a pinned column needs no fixed width.
   * Defaults to 1, the identity column; pass 0 to pin nothing.
   */
  pinnedColumns?: number;

  /**
   * The reader has reached the end of what is loaded. Fetch the next batch.
   *
   * This replaced a numbered pager, and not for taste: FHIR search returns
   * opaque `link.next` URLs, the spec forbids constructing paging URLs by
   * hand, and `Bundle.total` is optional. "Page 4 of 7" is therefore a control
   * that cannot be built against a conformant server — the count is not
   * derivable and the jump target is not addressable. Following `next` until
   * it stops is the shape the protocol has.
   *
   * The grid never fetches. It watches a sentinel below the last row and says
   * when it comes into view; appending to `rows` is the caller's.
   */
  onReachEnd?: () => void;
  /** A fetch is in flight. Draws the waiting line and suppresses further calls. */
  loadingMore?: boolean;
  /** There is no more to load. Draws the end of the list rather than waiting forever. */
  exhausted?: boolean;

  /** A scroll height for the body. The header sticks to the top of it. */
  maxHeight?: string;

  /** Row height and type scale. Every density keeps targets above the 24px floor. */
  density?: "comfortable" | "regular" | "compact";
  /** Merged onto the outer element. */
  className?: string;
  /** The outer element's id. Generated when absent; the masthead title and the grid's label derive from it. */
  id?: string;
}

/** The header row, in cursor terms. */
const HEADER_ROW = -1;

/*
 * Class names as literal maps rather than template strings.
 *
 * The house lint rule is written for Tailwind — a class built by interpolation
 * is never scanned, so it emits no CSS and the element renders unstyled. These
 * are BEM classes from the component's own stylesheet, so that particular
 * failure could not happen here; the maps are kept anyway because they make
 * the complete set of classes this file can emit greppable, which is what the
 * rule is really protecting.
 */
const ALIGN_CLASS = {
  start: { th: "zb-grid__th--start", td: "zb-grid__td--start" },
  end: { th: "zb-grid__th--end", td: "zb-grid__td--end" },
} as const;

const KIND_CLASS: Record<NonNullable<DataGridColumn<never>["kind"]>, string> = {
  text: "zb-grid__td--text",
  number: "zb-grid__td--number",
  measure: "zb-grid__td--measure",
  identifier: "zb-grid__td--identifier",
  instant: "zb-grid__td--instant",
  status: "zb-grid__td--status",
};

function defaultAlign<Row>(column: DataGridColumn<Row>): "start" | "end" {
  if (column.align) return column.align;
  return column.kind === "number" || column.kind === "measure" ? "end" : "start";
}

/**
 * The footnotes, numbered in the order they are referenced.
 *
 * Derived columns come first because they are the ones that change what the
 * numbers mean. Built once per render rather than during it, so the marker in
 * the header and the note at the bottom cannot disagree about a number.
 */
/**
 * How far below the last row the grid starts fetching, as an observer margin.
 *
 * About three rows. Far enough that the next batch is usually there before the
 * reader arrives, near enough that a list which overfills its window by one
 * screen does not fetch again the moment it paints — the defect that makes an
 * infinite list open in a loading state nobody asked for.
 */
const GRID_LOAD_LEAD = "120px";

/** One shared empty map, so `footer={false}` does not allocate a new one per render. */
const EMPTY_MARKS: ReadonlyMap<string, number> = new Map<string, number>();

function collectFootnotes<Row>(
  columns: readonly DataGridColumn<Row>[],
  absences: readonly string[],
): { marks: Map<string, number>; notes: string[] } {
  const marks = new Map<string, number>();
  const notes: string[] = [];

  for (const column of columns) {
    if (!column.derived) continue;
    notes.push(
      `${column.header} is model output, not an observation. ` +
        describeGridDerivation(column.derived),
    );
    marks.set(column.key, notes.length);
  }

  for (const column of columns) {
    if (!column.footnote || marks.has(column.key)) continue;
    notes.push(column.footnote);
    marks.set(column.key, notes.length);
  }

  for (const absence of absences) {
    notes.push(absence);
    marks.set(`absence:${absence}`, notes.length);
  }

  return { marks, notes };
}

/**
 * Resolve permitted search fields from column metadata and host scope settings.
 */
function getEffectiveSearchScope(
  columns: readonly { key: string; search?: DataGridColumnSearch }[],
  scope?: DataGridSearchScopeConfig,
): {
  fields: readonly string[];
  blocked: boolean;
} {
  const eligibleKeys = new Set(
    columns
      .filter((column) => column.search && !column.search.disabled)
      .map((column) => column.key),
  );

  // Without explicit scope configuration, search all eligible columns.
  if (!scope) {
    return {
      fields: [...eligibleKeys],
      blocked: eligibleKeys.size === 0,
    };
  }

  const selected = [...new Set(scope.selected)].filter((key) => eligibleKeys.has(key));

  if (selected.length > 0) {
    return { fields: selected, blocked: false };
  }

  if (scope.zeroSelectedBehavior === "block") {
    return { fields: [], blocked: true };
  }

  if (scope.zeroSelectedBehavior === "default") {
    const defaults = [...new Set(scope.defaultSelected ?? [])].filter((key) =>
      eligibleKeys.has(key),
    );

    return {
      fields: defaults,
      blocked: defaults.length === 0,
    };
  }

  return { fields: [], blocked: false };
}

/**
 * Keep toolbar popovers anchored to their triggers and inside the viewport.
 * Preserve the existing DOM structure, focus handling and theme inheritance.
 */
function useToolbarPopoverPosition(
  open: boolean,
  triggerRef: React.RefObject<HTMLElement | null>,
  popoverRef: React.RefObject<HTMLElement | null>,
  alignment: "start" | "end",
) {
  React.useLayoutEffect(() => {
    if (!open) return;

    const trigger = triggerRef.current;
    const popover = popoverRef.current;

    if (!trigger || !popover) return;

    const updatePosition = () => {
      if (!trigger.isConnected || !popover.isConnected) return;

      const viewportPadding = 8;
      const gap = 4;

      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;

      const viewportHeight = document.documentElement.clientHeight || window.innerHeight;

      const triggerRect = trigger.getBoundingClientRect();

      // Measure the preferred size without the previous viewport constraint.
      // Keep any static CSS limits, such as the More views height cap.
      popover.style.removeProperty("--zb-grid-popover-max-height");

      const menuWidth = popover.offsetWidth;
      const menuHeight = popover.offsetHeight;

      const rtl = getComputedStyle(trigger).direction === "rtl";

      const alignLeft = alignment === "start" ? !rtl : rtl;

      const preferredLeft = alignLeft ? triggerRect.left : triggerRect.right - menuWidth;

      const left = Math.max(
        viewportPadding,
        Math.min(preferredLeft, viewportWidth - menuWidth - viewportPadding),
      );

      const spaceBelow = Math.max(0, viewportHeight - triggerRect.bottom - gap - viewportPadding);

      const spaceAbove = Math.max(0, triggerRect.top - gap - viewportPadding);

      const openAbove = menuHeight > spaceBelow && spaceAbove > spaceBelow;

      const availableHeight = openAbove ? spaceAbove : spaceBelow;

      popover.style.setProperty("--zb-grid-popover-max-height", `${availableHeight}px`);

      const renderedHeight = popover.offsetHeight;

      const top = openAbove ? triggerRect.top - gap - renderedHeight : triggerRect.bottom + gap;

      const offsetParent = popover.offsetParent;

      if (!(offsetParent instanceof HTMLElement)) return;

      const parentRect = offsetParent.getBoundingClientRect();

      popover.style.left = `${
        left - parentRect.left - offsetParent.clientLeft + offsetParent.scrollLeft
      }px`;

      popover.style.top = `${
        Math.max(viewportPadding, top) -
        parentRect.top -
        offsetParent.clientTop +
        offsetParent.scrollTop
      }px`;

      popover.style.right = "auto";
      popover.style.bottom = "auto";
    };

    updatePosition();

    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(updatePosition) : null;

    observer?.observe(trigger);
    observer?.observe(popover);

    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    return () => {
      observer?.disconnect();

      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);

      popover.style.removeProperty("--zb-grid-popover-max-height");
      popover.style.removeProperty("left");
      popover.style.removeProperty("top");
      popover.style.removeProperty("right");
      popover.style.removeProperty("bottom");
    };
  }, [open, triggerRef, popoverRef, alignment]);
}

export function DataGrid<Row>({
  caption,
  title,
  note,
  toolbar,
  criteria,
  coveragePlacement = "masthead",
  filterPanel,
  savedViews,
  search,
  filter,
  sortAction,
  viewSettings,
  fullScreen = false,
  collapsibleToolbar = false,
  criteriaVisibility,
  columns,
  rows,
  rowKey,
  coverage,
  sort: sortProp,
  defaultSort = null,
  onSortChange,
  sortRanks = [],
  onClearSort,
  onFilterColumn,
  group,
  onGroupChange,
  columnPinning,
  onColumnPinningChange,
  arrivals,
  arrivalsAt,
  onAdmitArrivals,
  identify,
  onRowActivate,
  ceiling,
  masthead = true,
  footer = true,
  empty,
  bodyStatus,
  selectedKeys,
  onSelectionChange,
  bulkActions,
  pinnedColumns = 1,
  onReachEnd,
  loadingMore = false,
  exhausted = false,
  maxHeight,
  density = "regular",
  className,
  id,
}: DataGridProps<Row>) {
  const reactId = React.useId();
  const gridId = id ?? `zb-grid-${reactId}`;
  const titleId = `${gridId}-title`;
  const criteriaCoverageId = `${gridId}-criteria-coverage`;

  const [uncontrolledSort, setUncontrolledSort] = React.useState<GridSort | null>(defaultSort);
  const [hiddenColumnKeys, setHiddenColumnKeys] = React.useState<Set<string>>(() => new Set());
  const [manageColumnsOpen, setManageColumnsOpen] = React.useState(false);
  const [columnSearch, setColumnSearch] = React.useState("");

  const manageColumnsTriggerRef = React.useRef<HTMLButtonElement>(null);
  const [viewSettingsOpen, setViewSettingsOpen] = React.useState(false);
  const viewSettingsTriggerRef = React.useRef<HTMLButtonElement>(null);
  const viewSettingsMenuRef = React.useRef<HTMLDivElement>(null);
  const viewSettingsContainerRef = React.useRef<HTMLDivElement>(null);
  const viewSettingsMenuId = React.useId();
  const [viewSettingsPage, setViewSettingsPage] = React.useState<"main" | "density">("main");
  React.useEffect(() => {
    if (viewSettings == null || viewSettings.disabled) {
      setViewSettingsOpen(false);
      setViewSettingsPage("main");
    }
  }, [viewSettings]);

  React.useEffect(() => {
    if (!viewSettingsOpen) return;

    const menu = viewSettingsMenuRef.current;

    const firstItem = menu?.querySelector<HTMLElement>(
      '[role="menuitem"]:not(:disabled), ' + '[role="menuitemradio"]:not(:disabled)',
    );

    (firstItem ?? menu)?.focus();
  }, [viewSettingsOpen, viewSettingsPage]);

  React.useEffect(() => {
    if (!viewSettingsOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !viewSettingsContainerRef.current?.contains(event.target)
      ) {
        setViewSettingsOpen(false);
        setViewSettingsPage("main");
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [viewSettingsOpen]);
  const [moreViewsOpen, setMoreViewsOpen] = React.useState(false);
  const [moreViewsQuery, setMoreViewsQuery] = React.useState("");
  const [customViewActionKey, setCustomViewActionKey] = React.useState<string | null>(null);

  const [customViewActionPosition, setCustomViewActionPosition] = React.useState({ x: 0, y: 0 });

  const customViewActionMenuId = React.useId();

  const customViewActionTriggerRef = React.useRef<HTMLButtonElement | null>(null);

  const customViewActionMenuRef = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (customViewActionKey === null) return;

    const trigger = customViewActionTriggerRef.current;
    const menu = customViewActionMenuRef.current;

    if (!trigger?.isConnected || !menu) {
      setCustomViewActionKey(null);
      return;
    }

    const rect = trigger.getBoundingClientRect();
    const menuWidth = menu.offsetWidth;
    const menuHeight = menu.offsetHeight;
    const viewportPadding = 8;
    const gap = 4;

    const x = Math.max(
      viewportPadding,
      Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - viewportPadding),
    );

    const preferredY =
      rect.bottom + gap + menuHeight <= window.innerHeight - viewportPadding
        ? rect.bottom + gap
        : rect.top - menuHeight - gap;

    const y = Math.max(
      viewportPadding,
      Math.min(preferredY, window.innerHeight - menuHeight - viewportPadding),
    );

    setCustomViewActionPosition({ x, y });

    menu.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }, [customViewActionKey]);

  React.useEffect(() => {
    if (customViewActionKey === null) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;

      if (!(target instanceof Node)) return;

      if (
        customViewActionMenuRef.current?.contains(target) ||
        customViewActionTriggerRef.current?.contains(target)
      ) {
        return;
      }

      setCustomViewActionKey(null);
    };

    const handleViewportChange = () => {
      const menu = customViewActionMenuRef.current;

      if (menu?.contains(document.activeElement)) {
        customViewActionTriggerRef.current?.focus({
          preventScroll: true,
        });
      }

      setCustomViewActionKey(null);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [customViewActionKey]);
  const moreViewsSearchRef = React.useRef<HTMLInputElement>(null);
  const shouldFocusMoreViewsSearchOnOpenRef = React.useRef(true);

  const moreViewsTriggerRef = React.useRef<HTMLButtonElement>(null);
  const handleMoreViewsTriggerRef = React.useCallback((element: HTMLButtonElement | null) => {
    moreViewsTriggerRef.current = element;

    if (element === null) {
      setMoreViewsOpen(false);
    }
  }, []);
  const moreViewsMenuRef = React.useRef<HTMLDivElement>(null);
  const [saveOptionsOpen, setSaveOptionsOpen] = React.useState(false);

  const saveOptionsTriggerRef = React.useRef<HTMLButtonElement>(null);
  const saveOptionsMenuRef = React.useRef<HTMLDivElement>(null);
  const saveChangesContainerRef = React.useRef<HTMLDivElement>(null);
  const [isFullScreen, setIsFullScreen] = React.useState(false);
  const fullScreenTriggerRef = React.useRef<HTMLButtonElement>(null);

  const fullScreenActive = fullScreen && isFullScreen;
  const [toolbarCollapsed, setToolbarCollapsed] = React.useState(false);
  const [toolbarCollapseAnnouncement, setToolbarCollapseAnnouncement] = React.useState("");

  const preferredToolbarExpanded = !collapsibleToolbar || !toolbarCollapsed;

  const toolbarMainRef = React.useRef<HTMLDivElement>(null);

  const collapseTriggerRef = React.useRef<HTMLButtonElement>(null);
  const criteriaTriggerRef = React.useRef<HTMLButtonElement>(null);

  const lastToolbarFocusRef = React.useRef<HTMLElement | null>(null);

  const lastOverflowActionRef = React.useRef<"fullscreen" | "criteria" | null>(null);

  const [toolbarWidth, setToolbarWidth] = React.useState<number | null>(null);

  const toolbarActionGroupRef = React.useRef<HTMLDivElement>(null);

  const savedViewsContainerRef = React.useRef<HTMLDivElement>(null);

  const savedViewWidthsRef = React.useRef(new Map<string, number>());

  const toolbarObserverRef = React.useRef<ResizeObserver | null>(null);

  const observedToolbarElementsRef = React.useRef(new Set<Element>());

  const toolbarTypographyRef = React.useRef<string | null>(null);

  const [toolbarMetrics, setToolbarMetrics] = React.useState({
    padding: 0,
    gap: 16,
    actionGap: 8,
    actionPadding: 12,
    savedViewsGap: 8,
    tabsGap: 8,
    controlWidth: 32,
    saveWidth: 140,
    manageColumnsWidth: 140,
  });

  const [savedViewMeasurementVersion, setSavedViewMeasurementVersion] = React.useState(0);

  const moreViewsWidthRef = React.useRef(96);

  const [moreActionsOpen, setMoreActionsOpen] = React.useState(false);

  const moreActionsTriggerRef = React.useRef<HTMLButtonElement>(null);

  const handleMoreActionsTriggerRef = React.useCallback((element: HTMLButtonElement | null) => {
    moreActionsTriggerRef.current = element;

    if (element === null) {
      setMoreActionsOpen(false);
    }
  }, []);
  const moreActionsMenuRef = React.useRef<HTMLDivElement>(null);
  const moreActionsContainerRef = React.useRef<HTMLDivElement>(null);

  const moreActionsMenuId = React.useId();

  React.useEffect(() => {
    if (!moreActionsOpen) return;

    const menu = moreActionsMenuRef.current;

    const firstItem = menu?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)');

    if (firstItem) {
      firstItem.focus();
    } else {
      menu?.focus();
    }

    const handleOutsidePointer = (event: PointerEvent) => {
      const target = event.target;

      if (!(target instanceof Node)) return;

      if (moreActionsContainerRef.current?.contains(target)) {
        return;
      }

      setMoreActionsOpen(false);
    };

    document.addEventListener("pointerdown", handleOutsidePointer);

    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointer);
    };
  }, [moreActionsOpen]);

  React.useLayoutEffect(() => {
    const toolbar = toolbarMainRef.current;

    if (!toolbar) return;

    const previousFocus = lastToolbarFocusRef.current;

    // A secondary action can return while More actions remains mounted.
    if (
      previousFocus === moreActionsTriggerRef.current &&
      previousFocus != null &&
      previousFocus.isConnected &&
      document.hasFocus() &&
      document.activeElement === previousFocus &&
      !moreActionsOpen &&
      lastOverflowActionRef.current != null
    ) {
      const restoredAction =
        lastOverflowActionRef.current === "fullscreen"
          ? fullScreenTriggerRef.current
          : criteriaTriggerRef.current;

      if (
        restoredAction?.isConnected &&
        !restoredAction.matches(':disabled, [aria-disabled="true"]')
      ) {
        restoredAction.focus({ preventScroll: true });
        return;
      }
    }

    if (
      previousFocus &&
      !previousFocus.isConnected &&
      document.hasFocus() &&
      (document.activeElement === document.body ||
        document.activeElement === document.documentElement)
    ) {
      const action = previousFocus.dataset.gridToolbarFocus;

      const selectedTab = toolbar.querySelector<HTMLButtonElement>(
        '[role="tab"][aria-selected="true"]',
      );

      const filterTrigger = toolbar.querySelector<HTMLButtonElement>(
        '[data-grid-toolbar-focus="filter"]',
      );

      const sortTrigger = toolbar.querySelector<HTMLButtonElement>(
        '[data-grid-toolbar-focus="sort"]',
      );

      const fallback = [
        viewSettingsTriggerRef.current,
        filterTrigger,
        sortTrigger,
        searchInputRef.current,
        searchTriggerRef.current,
        moreActionsTriggerRef.current,
        selectedTab,
      ].find(
        (element) => element?.isConnected && !element.matches(':disabled, [aria-disabled="true"]'),
      );

      let candidates: Array<HTMLElement | null | undefined> = [];

      if (previousFocus.hasAttribute("data-grid-view-key")) {
        candidates = [moreViewsTriggerRef.current, selectedTab];
      } else {
        switch (action) {
          case "more-views":
            candidates = [selectedTab];
            break;

          case "fullscreen":
            candidates = [fullScreenTriggerRef.current, moreActionsTriggerRef.current];
            break;

          case "criteria":
            candidates = [criteriaTriggerRef.current, moreActionsTriggerRef.current];
            break;

          case "more-actions":
            candidates =
              lastOverflowActionRef.current === "criteria"
                ? [criteriaTriggerRef.current, fullScreenTriggerRef.current]
                : [fullScreenTriggerRef.current, criteriaTriggerRef.current];
            break;

          case "collapse":
            candidates = [filterTrigger, sortTrigger, moreActionsTriggerRef.current];
            break;

          case "filter":
          case "sort":
            candidates = [viewSettingsTriggerRef.current];
            break;
        }
      }

      const target = [...candidates, fallback].find(
        (element) => element?.isConnected && !element.matches(':disabled, [aria-disabled="true"]'),
      );

      lastToolbarFocusRef.current = null;

      target?.focus({ preventScroll: true });
    }
  });

  const measureToolbar = React.useCallback(() => {
    const toolbar = toolbarMainRef.current;
    const actionGroup = toolbarActionGroupRef.current;

    if (!toolbar) return;

    const width = toolbar.clientWidth;

    if (width <= 0) return;

    setToolbarWidth((current) => (current === width ? current : width));

    const toolbarStyle = window.getComputedStyle(toolbar);

    const padding =
      (parseFloat(toolbarStyle.paddingLeft) || 0) + (parseFloat(toolbarStyle.paddingRight) || 0);

    const gap = parseFloat(toolbarStyle.columnGap) || 0;

    const actionStyle = actionGroup ? window.getComputedStyle(actionGroup) : null;

    const savedViewsStyle = savedViewsContainerRef.current
      ? window.getComputedStyle(savedViewsContainerRef.current)
      : null;

    const tabsList = savedViewsContainerRef.current?.querySelector('[role="tablist"]');

    const tabsStyle = tabsList ? window.getComputedStyle(tabsList) : null;

    const rootFontSize =
      parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;

    const controlWidth = rootFontSize * 2;

    const savePrimary = saveChangesContainerRef.current?.querySelector<HTMLElement>(
      ".zb-grid__save-changes-primary",
    );

    const measuredSaveWidth =
      savePrimary && !savePrimary.classList.contains("zb-grid__save-changes-primary--icon")
        ? Math.ceil(saveChangesContainerRef.current?.getBoundingClientRect().width ?? 0)
        : 0;

    const manageColumnsWidth = Math.ceil(
      manageColumnsTriggerRef.current?.parentElement?.getBoundingClientRect().width ?? 0,
    );

    setToolbarMetrics((current) => {
      const next = {
        padding,
        gap,
        actionGap: actionStyle ? parseFloat(actionStyle.columnGap) || 0 : current.actionGap,
        actionPadding: actionStyle
          ? parseFloat(actionStyle.paddingInlineStart) || 0
          : current.actionPadding,
        savedViewsGap: savedViewsStyle
          ? parseFloat(savedViewsStyle.columnGap) || 0
          : current.savedViewsGap,
        tabsGap: tabsStyle ? parseFloat(tabsStyle.columnGap) || 0 : current.tabsGap,
        controlWidth,
        saveWidth: measuredSaveWidth || current.saveWidth,
        manageColumnsWidth: manageColumnsWidth || current.manageColumnsWidth,
      };

      return Object.keys(next).every(
        (key) => next[key as keyof typeof next] === current[key as keyof typeof current],
      )
        ? current
        : next;
    });

    let measurementsChanged = false;

    const sampleTab = savedViewsContainerRef.current?.querySelector<HTMLElement>(
      "[data-grid-view-measurement-key]",
    );

    const sampleTabStyle = sampleTab ? window.getComputedStyle(sampleTab) : null;

    const typographyKey = JSON.stringify([
      rootFontSize,
      toolbarStyle.fontFamily,
      toolbarStyle.fontSize,
      toolbarStyle.letterSpacing,
      sampleTabStyle?.fontFamily ?? "",
      sampleTabStyle?.fontSize ?? "",
      sampleTabStyle?.letterSpacing ?? "",
      sampleTabStyle?.paddingInlineStart ?? "",
      sampleTabStyle?.paddingInlineEnd ?? "",
    ]);

    if (toolbarTypographyRef.current !== typographyKey) {
      if (toolbarTypographyRef.current !== null) {
        savedViewWidthsRef.current.clear();
        moreViewsWidthRef.current = Math.ceil(controlWidth * 3);
        measurementsChanged = true;
      }

      toolbarTypographyRef.current = typographyKey;
    }

    savedViewsContainerRef.current
      ?.querySelectorAll<HTMLElement>("[data-grid-view-measurement-key]")
      .forEach((tab) => {
        if (tab.dataset.gridViewTruncated === "true") return;

        const key = tab.dataset.gridViewMeasurementKey;
        const tabWidth = Math.ceil(tab.getBoundingClientRect().width);

        if (key && tabWidth > 0 && savedViewWidthsRef.current.get(key) !== tabWidth) {
          savedViewWidthsRef.current.set(key, tabWidth);
          measurementsChanged = true;
        }
      });

    const moreWidth = Math.ceil(moreViewsTriggerRef.current?.getBoundingClientRect().width ?? 0);

    if (moreWidth > 0 && moreViewsWidthRef.current !== moreWidth) {
      moreViewsWidthRef.current = moreWidth;
      measurementsChanged = true;
    }

    if (measurementsChanged) {
      setSavedViewMeasurementVersion((current) => current + 1);
    }
  }, []);

  React.useLayoutEffect(() => {
    const observedElements = observedToolbarElementsRef.current;

    const observer = new ResizeObserver(() => {
      measureToolbar();
    });

    toolbarObserverRef.current = observer;

    return () => {
      observer.disconnect();
      toolbarObserverRef.current = null;
      observedElements.clear();
    };
  }, [measureToolbar]);

  React.useLayoutEffect(() => {
    const observer = toolbarObserverRef.current;

    if (!observer) return;

    const nextElements = new Set<Element>();

    const toolbar = toolbarMainRef.current;
    const actionGroup = toolbarActionGroupRef.current;
    const savedViewsContainer = savedViewsContainerRef.current;

    if (toolbar) {
      nextElements.add(toolbar);
    }

    if (actionGroup) {
      nextElements.add(actionGroup);
    }

    if (savedViewsContainer) {
      nextElements.add(savedViewsContainer);

      savedViewsContainer
        .querySelectorAll("[data-grid-view-measurement-key]")
        .forEach((tab) => nextElements.add(tab));
    }

    const observedElements = observedToolbarElementsRef.current;

    observedElements.forEach((element) => {
      if (!nextElements.has(element)) {
        observer.unobserve(element);
        observedElements.delete(element);
      }
    });

    nextElements.forEach((element) => {
      if (!observedElements.has(element)) {
        observer.observe(element);
        observedElements.add(element);
      }
    });

    measureToolbar();
  });

  React.useLayoutEffect(() => {
    const views = [...(savedViews?.items ?? []), ...(savedViews?.moreItems ?? [])];

    const validKeys = new Set<string>();

    views.forEach((view) => {
      validKeys.add(JSON.stringify([view.key, view.label, Boolean(view.dirty), false]));

      validKeys.add(JSON.stringify([view.key, view.label, Boolean(view.dirty), true]));
    });

    savedViewWidthsRef.current.forEach((_width, key) => {
      if (!validKeys.has(key)) {
        savedViewWidthsRef.current.delete(key);
      }
    });
  }, [savedViews]);

  React.useEffect(() => {
    const fonts = document.fonts;

    if (!fonts) return;

    let active = true;

    const handleFontsChanged = () => {
      if (!active) return;

      savedViewWidthsRef.current.clear();
      toolbarTypographyRef.current = null;
      moreViewsWidthRef.current = 96;

      setSavedViewMeasurementVersion((current) => current + 1);

      measureToolbar();
    };

    if (fonts.status === "loading") {
      void fonts.ready.then(handleFontsChanged);
    }

    fonts.addEventListener("loadingdone", handleFontsChanged);
    fonts.addEventListener("loadingerror", handleFontsChanged);

    return () => {
      active = false;

      fonts.removeEventListener("loadingdone", handleFontsChanged);
      fonts.removeEventListener("loadingerror", handleFontsChanged);
    };
  }, [measureToolbar]);

  // Removing the collapse configuration restores the expanded toolbar.
  React.useEffect(() => {
    if (!collapsibleToolbar) {
      setToolbarCollapsed(false);
    }
  }, [collapsibleToolbar]);
  // Removing the feature configuration also exits expanded mode.
  React.useEffect(() => {
    if (!fullScreen) {
      setIsFullScreen(false);
    }
  }, [fullScreen]);

  // Prevent the underlying document from scrolling while expanded.
  React.useEffect(() => {
    if (!fullScreenActive) return;

    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [fullScreenActive]);
  // Built-in search interaction state.
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [searchSettingsOpen, setSearchSettingsOpen] = React.useState(false);
  const [searchPending, setSearchPending] = React.useState(false);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const [searchResultCount, setSearchResultCount] = React.useState<number | null>(null);
  const [searchFilteredTotal, setSearchFilteredTotal] = React.useState<number | null>(null);
  const [searchHasSuccessfulResult, setSearchHasSuccessfulResult] = React.useState(false);
  const [searchRetryCount, setSearchRetryCount] = React.useState(0);
  const [searchScopeAnnouncement, setSearchScopeAnnouncement] = React.useState("");

  const searchInputRef = React.useRef<HTMLInputElement>(null);
  const shouldFocusSearchOnOpenRef = React.useRef(true);
  const searchContainerRef = React.useRef<HTMLDivElement>(null);
  const searchTriggerRef = React.useRef<HTMLButtonElement>(null);
  const searchSettingsTriggerRef = React.useRef<HTMLButtonElement>(null);
  const searchSettingsPopoverRef = React.useRef<HTMLDivElement>(null);

  useToolbarPopoverPosition(moreViewsOpen, moreViewsTriggerRef, moreViewsMenuRef, "start");

  useToolbarPopoverPosition(saveOptionsOpen, saveOptionsTriggerRef, saveOptionsMenuRef, "start");

  useToolbarPopoverPosition(
    searchSettingsOpen,
    searchSettingsTriggerRef,
    searchSettingsPopoverRef,
    "end",
  );

  useToolbarPopoverPosition(viewSettingsOpen, viewSettingsTriggerRef, viewSettingsMenuRef, "end");

  useToolbarPopoverPosition(moreActionsOpen, moreActionsTriggerRef, moreActionsMenuRef, "end");

  const searchAbortRef = React.useRef<AbortController | null>(null);
  const searchConfigRef = React.useRef(search);
  const previousSearchViewRef = React.useRef(savedViews?.selectedKey);
  const wasSearchOpenRef = React.useRef(false);
  const shouldRestoreSearchFocusRef = React.useRef(true);

  const searchScope = search?.scope;

  // Searchable fields are declared on individual column definitions.
  const searchableColumns = columns.filter((column) => column.search !== undefined);

  const selectableSearchFields = searchableColumns.flatMap((column) => {
    const searchConfig = column.search;

    if (!searchConfig) return [];

    return [
      {
        key: column.key,
        label: searchConfig.label,
        shortLabel: searchConfig.shortLabel,
        disabled: searchConfig.disabled,
      },
    ];
  });

  // Search requires both an execution configuration and at least one
  // enabled searchable column.
  const searchEnabled =
    search !== undefined && selectableSearchFields.some((field) => !field.disabled);

  const effectiveSearchScope = getEffectiveSearchScope(columns, searchScope);

  const searchAuthorizationKey = JSON.stringify({
    fields: selectableSearchFields
      .map((field) => ({ key: field.key, disabled: field.disabled === true }))
      .sort((a, b) => a.key.localeCompare(b.key)),
    zeroSelectedBehavior: searchScope?.zeroSelectedBehavior,
    blocked: effectiveSearchScope.blocked,
  });

  const hasExplicitSearchSelection =
    searchScope?.selected.some((key) =>
      selectableSearchFields.some((field) => field.key === key && !field.disabled),
    ) ?? false;

  const usesDefaultSearchScope =
    searchScope?.zeroSelectedBehavior === "default" && !hasExplicitSearchSelection;

  const searchEffectScopeKey =
    searchScope?.rerunOnSelectionChange || usesDefaultSearchScope
      ? JSON.stringify(effectiveSearchScope)
      : "";

  const searchDebounceMs = Math.max(0, search?.debounceMs ?? 300);

  const previousSearchAuthorizationRef = React.useRef(searchAuthorizationKey);
  const searchAuthorizationChangedRef = React.useRef(false);

  const showSearchSettings =
    searchScope !== undefined &&
    selectableSearchFields.filter((field) => !field.disabled).length > 1;

  const effectiveSelectedSearchFields = selectableSearchFields.filter(
    (field) => !field.disabled && effectiveSearchScope.fields.includes(field.key),
  );

  const selectedSearchField = effectiveSelectedSearchFields[0];

  const searchScopeLabel =
    effectiveSelectedSearchFields.length === 1 && selectedSearchField
      ? (selectedSearchField.shortLabel ?? selectedSearchField.label)
      : `${effectiveSelectedSearchFields.length} fields`;

  const manageColumnsSearchRef = React.useRef<HTMLInputElement>(null);
  const manageColumnsDialogRef = React.useRef<HTMLDialogElement>(null);
  const wasManageColumnsOpenRef = React.useRef(false);
  const manageColumnFocusKeyRef = React.useRef<string | null>(null);

  const visibleColumns = React.useMemo(() => {
    const visible = columns.filter(
      (column) => column.hideable !== true || !hiddenColumnKeys.has(column.key),
    );

    return visible.length === 0 && columns.length > 0 ? columns.slice(0, 1) : visible;
  }, [columns, hiddenColumnKeys]);
  const hideableColumns = React.useMemo(
    () => columns.filter((column) => column.hideable === true),
    [columns],
  );

  const matchingManageColumns = React.useMemo(() => {
    const query = columnSearch.trim().toLowerCase();

    return hideableColumns.filter((column) => column.header.toLowerCase().includes(query));
  }, [hideableColumns, columnSearch]);

  const visibleColumnKeys = React.useMemo(
    () => new Set(visibleColumns.map((column) => column.key)),
    [visibleColumns],
  );

  const visibleManageColumns = matchingManageColumns.filter((column) =>
    visibleColumnKeys.has(column.key),
  );

  const hiddenManageColumns = matchingManageColumns.filter(
    (column) => !visibleColumnKeys.has(column.key),
  );

  const hiddenManageColumnCount = hideableColumns.filter(
    (column) => !visibleColumnKeys.has(column.key),
  ).length;
  const sort = sortProp !== undefined ? sortProp : uncontrolledSort;

  /*
   * Focus is remembered by key, not by index.
   *
   * This is the whole "nothing moves under the hand" claim expressed at the
   * level of a single cell. Sorting, admitting arrivals, or the caller
   * replacing the array all change which index a row sits at; every one of
   * them would silently move focus onto a different patient if the cursor
   * were a pair of numbers. Indices are derived from the keys on each render
   * instead, so the cursor stays on the row it was on or, if that row is
   * genuinely gone, falls back to the header rather than to whoever inherited
   * its position.
   */
  const [cursorKey, setCursorKey] = React.useState<{ row: string | null; column: string }>(() => ({
    row: null,
    column: visibleColumns[0]?.key ?? "",
  }));

  const bodyRef = React.useRef<HTMLTableSectionElement>(null);
  const headRef = React.useRef<HTMLTableRowElement>(null);
  const [truncatedHeaders, setTruncatedHeaders] = React.useState<Set<string>>(() => new Set());
  const [sortMenu, setSortMenu] = React.useState<{
    columnKey: string;
    x: number;
    y: number;
  } | null>(null);

  const [activeSubmenu, setActiveSubmenu] = React.useState<{
    type: "group" | "sort" | "pin";
    x: number;
    y: number;
  } | null>(null);

  const toolbarTooltip = useGridToolbarTooltip(
    manageColumnsOpen ||
      viewSettingsOpen ||
      saveOptionsOpen ||
      moreActionsOpen ||
      searchSettingsOpen ||
      customViewActionKey !== null ||
      Boolean(sortMenu) ||
      Boolean(activeSubmenu) ||
      Boolean(filter?.open) ||
      Boolean(sortAction?.open),
    moreViewsOpen,
  );

  const sortMenuRef = React.useRef<HTMLDivElement>(null);
  const sortSubmenuRef = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (!activeSubmenu || !sortSubmenuRef.current) return;

    const submenu = sortSubmenuRef.current;
    const rect = submenu.getBoundingClientRect();
    const triggerRect = submenuTriggerRef.current?.getBoundingClientRect();

    if (!triggerRect) return;

    const viewportPadding = 8;
    const openLeft = triggerRect.right + rect.width > window.innerWidth - viewportPadding;

    const maxLeft = window.innerWidth - rect.width - viewportPadding;
    const nextLeft = Math.max(
      viewportPadding,
      Math.min(openLeft ? triggerRect.left - rect.width : triggerRect.right, maxLeft),
    );

    const maxTop = window.innerHeight - rect.height - viewportPadding;
    const nextTop = Math.max(viewportPadding, Math.min(triggerRect.top, maxTop));

    if (nextLeft !== activeSubmenu.x || nextTop !== activeSubmenu.y) {
      setActiveSubmenu((current) => (current ? { ...current, x: nextLeft, y: nextTop } : current));
    }
  }, [activeSubmenu]);
  const submenuTriggerRef = React.useRef<HTMLElement | null>(null);
  const sortMenuTriggerRef = React.useRef<HTMLElement | null>(null);
  const sortMenuOpenedByKeyboard = React.useRef(false);

  const sortRankByKey = new Map(
    sortRanks.map((rule, index) => [rule.key, { rank: index + 1, direction: rule.direction }]),
  );

  const openSortMenu = (
    columnKey: string,
    trigger: HTMLElement,
    x: number,
    y: number,
    fromKeyboard = false,
  ) => {
    sortMenuTriggerRef.current = trigger;
    sortMenuOpenedByKeyboard.current = fromKeyboard;
    setSortMenu({ columnKey, x, y });
  };

  const closeSortMenu = (restoreFocus = false) => {
    setSortMenu(null);
    setActiveSubmenu(null);
    sortMenuOpenedByKeyboard.current = false;

    if (restoreFocus) {
      requestAnimationFrame(() => sortMenuTriggerRef.current?.focus());
    }
  };
  React.useEffect(() => {
    if (!sortMenu) return;

    sortMenuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();

    const handleOutsidePointer = (event: PointerEvent) => {
      const target = event.target as Node;

      const insideMainMenu = sortMenuRef.current?.contains(target);
      const insideSubmenu = sortSubmenuRef.current?.contains(target);

      if (!insideMainMenu && !insideSubmenu) {
        closeSortMenu(false);
      }
    };

    document.addEventListener("pointerdown", handleOutsidePointer);

    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointer);
    };
  }, [sortMenu]);

  React.useEffect(() => {
    const dialog = manageColumnsDialogRef.current;

    if (!dialog) return;

    if (manageColumnsOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }

      manageColumnsSearchRef.current?.focus();
      wasManageColumnsOpenRef.current = true;
    } else {
      if (dialog.open) {
        dialog.close();
      }

      if (wasManageColumnsOpenRef.current) {
        const trigger = manageColumnsTriggerRef.current ?? viewSettingsTriggerRef.current;

        trigger?.focus();
        wasManageColumnsOpenRef.current = false;
      }
    }
  }, [manageColumnsOpen]);

  React.useLayoutEffect(() => {
    const key = manageColumnFocusKeyRef.current;

    if (!manageColumnsOpen || key === null) return;

    manageColumnFocusKeyRef.current = null;

    const inputs = Array.from(
      manageColumnsDialogRef.current?.querySelectorAll<HTMLInputElement>(
        "[data-manage-column-key]",
      ) ?? [],
    );

    const target = inputs.find((input) => input.dataset.manageColumnKey === key);

    if (target && !target.disabled) {
      target.focus();
    } else {
      manageColumnsSearchRef.current?.focus();
    }
  }, [hiddenColumnKeys, manageColumnsOpen]);

  React.useEffect(() => {
    if (!moreViewsOpen) {
      setMoreViewsQuery("");
      setCustomViewActionKey(null);
      return;
    }

    if (shouldFocusMoreViewsSearchOnOpenRef.current) {
      moreViewsSearchRef.current?.focus();
    } else {
      moreViewsMenuRef.current?.focus({ preventScroll: true });
    }

    shouldFocusMoreViewsSearchOnOpenRef.current = true;

    const handleOutsidePointer = (event: PointerEvent) => {
      const target = event.target;

      if (!(target instanceof Node)) return;

      if (
        moreViewsTriggerRef.current?.contains(target) ||
        moreViewsMenuRef.current?.contains(target)
      ) {
        return;
      }

      setMoreViewsOpen(false);
    };

    document.addEventListener("pointerdown", handleOutsidePointer);

    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointer);
    };
  }, [moreViewsOpen]);

  React.useEffect(() => {
    setSaveOptionsOpen(false);
  }, [
    savedViews?.selectedKey,
    savedViews?.saveChanges?.modified,
    savedViews?.saveChanges?.canSave,
  ]);

  React.useEffect(() => {
    if (!saveOptionsOpen) return;

    saveOptionsMenuRef.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')
      ?.focus();

    const handleOutsidePointer = (event: PointerEvent) => {
      const target = event.target;

      if (!(target instanceof Node)) return;

      if (saveChangesContainerRef.current?.contains(target)) return;

      setSaveOptionsOpen(false);
    };

    document.addEventListener("pointerdown", handleOutsidePointer);

    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointer);
    };
  }, [saveOptionsOpen]);

  // Keep the latest host callbacks without restarting requests whenever
  // the host recreates its configuration object.
  React.useLayoutEffect(() => {
    const previousConfig = searchConfigRef.current;

    searchConfigRef.current = search;

    if (previousConfig && !search) {
      searchAbortRef.current?.abort();
      shouldRestoreSearchFocusRef.current = false;

      setSearchOpen(false);
      setSearchSettingsOpen(false);
      setSearchQuery("");
      setSearchPending(false);
      setSearchError(null);
      setSearchResultCount(null);
      setSearchFilteredTotal(null);
      setSearchHasSuccessfulResult(false);
      setSearchScopeAnnouncement("");

      previousConfig.onClear();
    }
  }, [search]);

  // Temporary search state does not belong to a saved view.
  React.useLayoutEffect(() => {
    const viewKey = savedViews?.selectedKey;

    if (previousSearchViewRef.current === viewKey) return;

    previousSearchViewRef.current = viewKey;

    searchAbortRef.current?.abort();
    shouldRestoreSearchFocusRef.current = false;

    setSearchOpen(false);
    setSearchSettingsOpen(false);
    setSearchQuery("");
    setSearchPending(false);
    setSearchError(null);
    setSearchResultCount(null);
    setSearchFilteredTotal(null);
    setSearchHasSuccessfulResult(false);
    setSearchScopeAnnouncement("");

    searchConfigRef.current?.onClear();
  }, [savedViews?.selectedKey]);

  // Permission changes invalidate previously authorized requests and results.
  React.useLayoutEffect(() => {
    if (previousSearchAuthorizationRef.current === searchAuthorizationKey) {
      return;
    }

    previousSearchAuthorizationRef.current = searchAuthorizationKey;
    searchAuthorizationChangedRef.current = true;
    searchAbortRef.current?.abort();

    setSearchPending(false);
    setSearchError(null);
    setSearchResultCount(null);
    setSearchFilteredTotal(null);
    setSearchHasSuccessfulResult(false);

    searchConfigRef.current?.onClear();
  }, [searchAuthorizationKey, searchEnabled, searchQuery]);

  // Close scope settings when there are no longer enough eligible fields.
  React.useEffect(() => {
    if (!showSearchSettings) {
      setSearchSettingsOpen(false);
    }
  }, [showSearchSettings]);

  // Execute only the latest permitted search.
  React.useEffect(() => {
    const config = searchConfigRef.current;
    const authorizationChanged = searchAuthorizationChangedRef.current;

    searchAuthorizationChangedRef.current = false;

    searchAbortRef.current?.abort();

    const query = searchQuery.trim();

    setSearchPending(authorizationChanged && searchEnabled && query.length > 0);
    setSearchError(null);

    if (!searchEnabled || !config || !query) {
      setSearchPending(false);
      setSearchResultCount(null);
      setSearchFilteredTotal(null);
      return;
    }

    const controller = new AbortController();

    searchAbortRef.current = controller;

    const timer = setTimeout(async () => {
      if (controller.signal.aborted) return;

      const currentConfig = searchConfigRef.current;

      if (!currentConfig) return;

      const scope = getEffectiveSearchScope(columns, currentConfig.scope);

      if (scope.blocked) {
        setSearchError("No permitted search fields are available.");
        setSearchPending(false);
        return;
      }

      setSearchPending(true);

      try {
        const result = await currentConfig.onSearch({
          query,
          fields: scope.fields,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        setSearchResultCount(result.total ?? null);
        setSearchFilteredTotal(result.filteredTotal ?? null);
        setSearchHasSuccessfulResult(true);
        setSearchError(null);
      } catch {
        if (controller.signal.aborted) return;

        setSearchError("Search could not be completed. Please try again.");
      } finally {
        if (!controller.signal.aborted) {
          setSearchPending(false);
        }
      }
    }, searchDebounceMs);

    return () => {
      clearTimeout(timer);
      controller.abort();

      if (searchAbortRef.current === controller) {
        searchAbortRef.current = null;
      }
    };
  }, [
    columns,
    searchEnabled,
    searchQuery,
    searchDebounceMs,
    searchEffectScopeKey,
    searchAuthorizationKey,
    searchRetryCount,
  ]);

  // Focus the search input whenever Search opens, regardless of activation method.
  React.useEffect(() => {
    if (searchOpen) {
      if (shouldFocusSearchOnOpenRef.current) {
        searchInputRef.current?.focus();
      }

      shouldFocusSearchOnOpenRef.current = true;
    } else if (wasSearchOpenRef.current) {
      if (shouldRestoreSearchFocusRef.current) {
        searchTriggerRef.current?.focus();
      }

      shouldRestoreSearchFocusRef.current = true;
    }

    wasSearchOpenRef.current = searchOpen;
  }, [searchOpen]);

  const handleSearchQueryChange = React.useCallback(
    (query: string) => {
      if (query === searchQuery) return;

      searchAbortRef.current?.abort();

      setSearchQuery(query);
      setSearchPending(query.trim().length > 0);
      setSearchError(null);

      if (!query.trim()) {
        setSearchResultCount(null);
        setSearchFilteredTotal(null);
        setSearchHasSuccessfulResult(false);
        searchConfigRef.current?.onClear();
      }
    },
    [searchQuery],
  );

  const handleClearSearch = () => {
    handleSearchQueryChange("");
    setSearchSettingsOpen(false);
    searchInputRef.current?.focus();
  };

  const handleCloseSearch = () => {
    handleSearchQueryChange("");
    setSearchSettingsOpen(false);
    shouldRestoreSearchFocusRef.current = true;
    setSearchOpen(false);
  };

  // Close an empty search when clicking outside.
  // Keep a non-empty search open so its query and results remain available.
  // Close the popover first. A later outside click closes search.
  React.useEffect(() => {
    if (!searchOpen) return;

    const handleOutsidePointer = (event: PointerEvent) => {
      const target = event.target;

      if (!(target instanceof Node)) return;

      // Ignore clicks inside the popover or on its trigger.
      if (
        searchSettingsPopoverRef.current?.contains(target) ||
        searchSettingsTriggerRef.current?.contains(target)
      ) {
        return;
      }

      if (searchSettingsOpen) {
        setSearchSettingsOpen(false);

        // Restore focus after the outside click's default focus behavior.
        window.requestAnimationFrame(() => {
          searchInputRef.current?.focus();
        });

        return;
      }

      if (collapseTriggerRef.current?.contains(target)) return;

      if (target instanceof Element && target.closest("[data-grid-search-clear]")) {
        return;
      }

      // Keep search open for clicks inside the bar.
      if (searchContainerRef.current?.contains(target)) return;

      // Keep a non-empty search open when clicking outside.
      if (searchQuery.trim().length > 0) return;

      // Close search without moving focus away from the clicked element.
      shouldRestoreSearchFocusRef.current = false;
      handleSearchQueryChange("");
      setSearchOpen(false);
    };

    document.addEventListener("pointerdown", handleOutsidePointer);

    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointer);
    };
  }, [searchOpen, searchQuery, searchSettingsOpen, handleSearchQueryChange]);

  const handleRetrySearch = () => {
    if (!searchQuery.trim()) return;

    searchAbortRef.current?.abort();

    setSearchPending(true);
    setSearchError(null);
    setSearchRetryCount((count) => count + 1);
  };

  const handleSearchScopeToggle = (key: string, checked: boolean) => {
    const scope = searchConfigRef.current?.scope;

    if (!scope) return;

    const eligibleKeys = new Set(
      searchableColumns
        .filter((column) => column.search && !column.search.disabled)
        .map((column) => column.key),
    );

    if (!eligibleKeys.has(key)) return;

    const nextSelected = new Set(
      effectiveSearchScope.fields.filter((selectedKey) => eligibleKeys.has(selectedKey)),
    );

    if (checked) {
      nextSelected.add(key);
    } else {
      nextSelected.delete(key);
    }

    if (nextSelected.size === 0 && scope.zeroSelectedBehavior === "block") {
      return;
    }

    const nextSelection = [...nextSelected];

    scope.onSelectionChange(nextSelection);

    setSearchScopeAnnouncement(`Search scope updated. ${nextSelection.length} fields selected.`);
  };

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape") return;

    event.preventDefault();
    event.stopPropagation();

    if (searchSettingsOpen) {
      setSearchSettingsOpen(false);
      searchSettingsTriggerRef.current?.focus();
      return;
    }

    if (searchQuery.length > 0) {
      handleClearSearch();
      return;
    }

    handleCloseSearch();
  };

  const handleSortMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const activeMenu = (event.target as HTMLElement).closest<HTMLElement>('[role="menu"]');

    const items = activeMenu
      ? Array.from(
          activeMenu.querySelectorAll<HTMLButtonElement>(
            '[role="menuitem"], [role="menuitemradio"]',
          ),
        ).filter((item) => !item.disabled)
      : [];

    if (event.key === "Escape") {
      event.preventDefault();

      if (activeSubmenu) {
        setActiveSubmenu(null);
        requestAnimationFrame(() => submenuTriggerRef.current?.focus());
        return;
      }

      closeSortMenu(true);
      return;
    }

    if (!items.length) return;

    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);

    let nextIndex: number | null = null;

    if (event.key === "ArrowRight") {
      const trigger = document.activeElement as HTMLButtonElement;
      const submenuType = trigger.dataset.submenu as "group" | "sort" | "pin" | undefined;

      if (submenuType) {
        event.preventDefault();
        openSubmenu(submenuType, trigger);

        requestAnimationFrame(() => {
          sortSubmenuRef.current
            ?.querySelector<HTMLButtonElement>('[role="menuitem"], [role="menuitemradio"]')
            ?.focus();
        });
      }

      return;
    } else if (event.key === "ArrowLeft" && activeSubmenu) {
      event.preventDefault();
      setActiveSubmenu(null);
      requestAnimationFrame(() => submenuTriggerRef.current?.focus());
      return;
    } else if (event.key === "ArrowDown") {
      nextIndex = (currentIndex + 1) % items.length;
    } else if (event.key === "ArrowUp") {
      nextIndex = (currentIndex - 1 + items.length) % items.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = items.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      items[nextIndex]?.focus();
    }
  };

  React.useLayoutEffect(() => {
    const head = headRef.current;
    if (!head) return;

    const labels = [...head.querySelectorAll<HTMLElement>("[data-zb-grid-label]")];

    const measure = () => {
      const next = new Set(
        labels
          .filter((label) => label.scrollWidth > label.clientWidth)
          .map((label) => label.dataset.zbGridLabel)
          .filter((key): key is string => Boolean(key)),
      );

      setTruncatedHeaders((current) => {
        if (current.size === next.size && [...current].every((key) => next.has(key))) {
          return current;
        }
        return next;
      });
    };

    measure();

    const observer = new ResizeObserver(measure);
    labels.forEach((label) => observer.observe(label));

    return () => observer.disconnect();
  }, [visibleColumns, density]);
  const wantsFocus = React.useRef(false);

  /*
   * The end of the list, watched rather than polled.
   *
   * An IntersectionObserver on a sentinel below the last row, with the root set
   * to the scroll container so it fires against the grid's own scrolling rather
   * than the page's. `shouldLoadMoreGridRows` is what stops a scroll that
   * crosses the sentinel twice from firing two requests — the defect every
   * hand-rolled infinite scroll ships with, and the one that turns a slow list
   * into a duplicated one.
   */
  const sentinelRef = React.useRef<HTMLDivElement>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  /*
   * Whether anything has scrolled under the pinned columns, for the seam.
   *
   * Written to the element rather than to state: scroll fires every frame, and
   * a stylesheet selector is the only thing that reads it.
   */
  const onScroll = React.useCallback((event: React.UIEvent<HTMLDivElement>) => {
    const node = event.currentTarget;
    const maxScroll = node.scrollWidth - node.clientWidth;
    const scrollLeft = Math.abs(node.scrollLeft);

    const scrolled = scrollLeft > 0 ? "true" : "false";
    const scrolledLeft = scrollLeft > 0 ? "true" : "false";
    const scrolledRight = scrollLeft < maxScroll ? "true" : "false";

    if (node.dataset.zbScrolled !== scrolled) {
      node.dataset.zbScrolled = scrolled;
    }
    if (node.dataset.zbScrolledLeft !== scrolledLeft) {
      node.dataset.zbScrolledLeft = scrolledLeft;
    }
    if (node.dataset.zbScrolledRight !== scrolledRight) {
      node.dataset.zbScrolledRight = scrolledRight;
    }
  }, []);

  const selectable = Boolean(selectedKeys && onSelectionChange);
  /* More pinned columns than there are columns pins them all, not a phantom. */
  const pinned = Math.max(0, Math.min(pinnedColumns, visibleColumns.length));
  const selected = React.useMemo(() => selectedKeys ?? [], [selectedKeys]);

  /*
   * Pinned offsets, measured.
   *
   * A pinned column needs a `left`, and declaring one means every caller has to
   * give their identity column a fixed width — which is the column most likely
   * to want the slack. So the header cells are measured after layout and the
   * offsets written back, and a ResizeObserver keeps them true when the
   * container changes width or the density control moves.
   */
  const [pinOffsets, setPinOffsets] = React.useState<number[]>([]);
  const [columnPinStyles, setColumnPinStyles] = React.useState<Record<string, React.CSSProperties>>(
    {},
  );

  React.useLayoutEffect(() => {
    const head = headRef.current;

    if (!head) {
      setPinOffsets([]);
      setColumnPinStyles({});
      return;
    }

    const measure = () => {
      const cells = [...head.children] as HTMLElement[];

      // Legacy leading-column pinning.
      const legacyOffsets: number[] = [];
      let legacyRunning = 0;

      if (columnPinning === undefined) {
        for (let i = 0; i < pinned + (selectable ? 1 : 0); i += 1) {
          legacyOffsets.push(legacyRunning);
          legacyRunning += cells[i]?.offsetWidth ?? 0;
        }
      }

      // Explicit per-column pinning.
      const nextStyles: Record<string, React.CSSProperties> = {};

      if (columnPinning !== undefined) {
        let leftRunning = selectable ? (cells[0]?.offsetWidth ?? 0) : 0;

        for (let index = 0; index < visibleColumns.length; index += 1) {
          const column = visibleColumns[index];
          if (!column) continue;

          if (columnPinning[column.key] !== "left") continue;

          nextStyles[column.key] = { left: leftRunning };
          leftRunning += cells[index + (selectable ? 1 : 0)]?.offsetWidth ?? 0;
        }
        let rightRunning = 0;

        for (let index = visibleColumns.length - 1; index >= 0; index -= 1) {
          const column = visibleColumns[index];
          if (!column) continue;

          if (columnPinning[column.key] !== "right") continue;

          nextStyles[column.key] = { right: rightRunning };
          rightRunning += cells[index + (selectable ? 1 : 0)]?.offsetWidth ?? 0;
        }
      }

      setPinOffsets((current) =>
        current.length === legacyOffsets.length &&
        current.every((value, index) => value === legacyOffsets[index])
          ? current
          : legacyOffsets,
      );

      setColumnPinStyles((current) => {
        const keys = Object.keys(nextStyles);
        if (
          keys.length === Object.keys(current).length &&
          keys.every(
            (key) =>
              current[key]?.left === nextStyles[key]?.left &&
              current[key]?.right === nextStyles[key]?.right,
          )
        ) {
          return current;
        }

        return nextStyles;
      });
    };

    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(head);

    return () => observer.disconnect();
  }, [pinned, selectable, visibleColumns, density, columnPinning]);

  const hasSearchQuery = searchEnabled && searchQuery.trim().length > 0;

  const showInitialSearchLoading = hasSearchQuery && searchPending && !searchHasSuccessfulResult;

  const suppressUnsearchedRows =
    hasSearchQuery && !searchHasSuccessfulResult && (searchPending || searchError !== null);

  const displayedRows = React.useMemo(
    () => (suppressUnsearchedRows ? [] : rows),
    [suppressUnsearchedRows, rows],
  );

  const refusal = gridCapacityRefusal(rows.length, ceiling);

  const sortColumn = sort ? columns.find((column) => column.key === sort.key) : undefined;

  const ordered = React.useMemo(
    () =>
      sort && sortColumn
        ? sortGridRows(displayedRows, sortColumn, sort.direction)
        : [...displayedRows],
    [displayedRows, sort, sortColumn],
  );

  const displayedCoverage = suppressUnsearchedRows
    ? {
        ...coverage,
        shown: 0,
        total: "unknown" as const,
      }
    : coverage;

  const keys = React.useMemo(() => ordered.map(rowKey), [ordered, rowKey]);

  const cursor = React.useMemo(() => {
    const column = Math.max(
      0,
      visibleColumns.findIndex((entry) => entry.key === cursorKey.column),
    );
    if (cursorKey.row === null) return { row: HEADER_ROW, column };
    const row = keys.indexOf(cursorKey.row);
    return { row: row === -1 ? HEADER_ROW : row, column };
  }, [visibleColumns, cursorKey, keys]);

  React.useEffect(() => {
    if (visibleColumns.some((column) => column.key === cursorKey.column)) {
      return;
    }

    setCursorKey((current) => ({
      ...current,
      column: visibleColumns[0]?.key ?? "",
    }));
  }, [visibleColumns, cursorKey.column]);

  /*
   * Every absence reason actually present, in column order.
   *
   * Collected from the rendered rows rather than declared, because a footnote
   * explaining "Restricted" on a page with nothing restricted on it is noise,
   * and a page with something restricted and no explanation is the defect.
   */
  const absenceNotes = React.useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of ordered) {
      for (const column of visibleColumns) {
        const value = column.value(row);
        if (!isGridAbsent(value)) continue;
        const detail = gridAbsenceDetail(value);
        const key = `${gridAbsenceLabel(value)}|${detail}`;
        if (!seen.has(key)) seen.set(key, `“${gridAbsenceLabel(value)}” — ${detail}`);
      }
    }
    return [...seen.values()];
  }, [visibleColumns, ordered]);

  const { marks, notes } = React.useMemo(
    () =>
      footer ? collectFootnotes(visibleColumns, absenceNotes) : { marks: EMPTY_MARKS, notes: [] },
    [absenceNotes, visibleColumns, footer],
  );

  const focused = cursor.row >= 0 ? ordered[cursor.row] : undefined;
  const identity = focused && identify ? identify(focused) : undefined;

  /* Move focus to whichever cell the cursor now names. Only after a key or a
     click put it there — never on a data change, which would steal focus from
     wherever the reader actually is. */
  React.useEffect(() => {
    if (!wantsFocus.current) return;
    wantsFocus.current = false;
    const scope = cursor.row === HEADER_ROW ? headRef.current : bodyRef.current;
    scope
      ?.querySelector<HTMLElement>(
        cursor.row === HEADER_ROW
          ? `[data-zb-cell][data-zb-col="${cursor.column}"]`
          : `[data-zb-row="${cursor.row}"] [data-zb-cell][data-zb-col="${cursor.column}"]`,
      )
      ?.focus();
  }, [cursor]);

  React.useEffect(() => {
    const sentinel = sentinelRef.current;
    const root = scrollRef.current;
    if (!sentinel || !onReachEnd) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        if (!shouldLoadMoreGridRows(coverage, loadingMore, exhausted)) return;
        onReachEnd();
      },
      // Ahead of the fold, so the next batch is in flight before the reader
      // hits the bottom and sees a stall.
      { root, rootMargin: GRID_LOAD_LEAD },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [coverage, exhausted, loadingMore, onReachEnd]);

  const place = React.useCallback(
    (next: { row: number; column: number }) => {
      wantsFocus.current = true;
      setCursorKey({
        row: next.row === HEADER_ROW ? null : (keys[next.row] ?? null),
        column: visibleColumns[next.column]?.key ?? visibleColumns[0]?.key ?? "",
      });
    },
    [visibleColumns, keys],
  );

  const applySort = React.useCallback(
    (column: DataGridColumn<Row>) => {
      const multiSortEnabled = Boolean(onClearSort);
      const current = multiSortEnabled
        ? (sortRanks.find((rule) => rule.key === column.key) ?? null)
        : sort;

      const next = nextGridSort(current, column);

      if (multiSortEnabled && current && !next) {
        onClearSort?.(column.key);
        return;
      }

      if (sortProp === undefined) setUncontrolledSort(next);
      onSortChange?.(next);
    },
    [onClearSort, onSortChange, sort, sortProp, sortRanks],
  );

  const onKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLTableElement>) => {
      if (event.key === "Enter" && cursor.row >= 0 && onRowActivate) {
        const row = ordered[cursor.row];
        if (row) {
          event.preventDefault();
          onRowActivate(row);
        }
        return;
      }

      const next = moveGridCursor(
        cursor,
        event.key,
        { rows: ordered.length, columns: visibleColumns.length },
        { ctrl: event.ctrlKey, meta: event.metaKey },
      );
      if (!next) return;
      // Only once we know the key was one of ours, so Tab still leaves and the
      // page still scrolls on keys the grid does not handle.
      event.preventDefault();
      place(next);
    },
    [visibleColumns.length, cursor, onRowActivate, ordered, place],
  );

  /*
   * How the grid says its own name.
   *
   * `aria-labelledby` points at the masthead title, so with the masthead off it
   * would point at an element that is not on the page — and a `role="grid"`
   * with a dangling label is an unnamed grid, which is the exact wall this
   * component exists to avoid. `caption` is required and is a string, so it is
   * always available as the fallback.
   */
  const labelling = masthead
    ? ({ "aria-labelledby": titleId } as const)
    : ({ "aria-label": caption } as const);

  if (refusal) {
    return (
      <section
        className={cn("zb-grid zb-grid--refused", className)}
        data-zb-grid=""
        data-zb-density={density}
        {...labelling}
        id={gridId}
      >
        <div className="zb-grid__masthead">
          <p className="zb-grid__title" id={titleId}>
            {title ?? caption}
          </p>
        </div>
        <p className="zb-grid__refusal" role="status">
          {refusal}
        </p>
      </section>
    );
  }

  const footVisible =
    footer && (Boolean(identify) || Boolean(sortColumn?.derived) || notes.length > 0);
  const held = arrivals?.length ?? 0;
  const heldLine = describeGridArrivals(held, arrivalsAt);

  const selectState = gridSelectionState(selected, keys);
  const selectedRows = ordered.filter((row) => selected.includes(rowKey(row)));
  const bulkVisible = Boolean(selectable && bulkActions && selectedRows.length > 0);
  /* The slot exists if either occupant could ever appear, so neither arriving
     changes the height of anything below it. */
  const stripVisible = held > 0 || Boolean(selectable && bulkActions);
  const pinnedCount = pinned + (selectable ? 1 : 0);

  const isColumnPinned = (column: DataGridColumn<Row>, index: number) =>
    columnPinning === undefined
      ? index < pinned
      : columnPinning[column.key] === "left" || columnPinning[column.key] === "right";

  const columnPinStyle = (column: DataGridColumn<Row>, index: number) =>
    columnPinning === undefined
      ? pinOffsets[index + (selectable ? 1 : 0)] !== undefined
        ? { left: pinOffsets[index + (selectable ? 1 : 0)] }
        : undefined
      : columnPinStyles[column.key];

  const pinStyle = (index: number): React.CSSProperties | undefined => {
    if (columnPinning !== undefined) {
      return selectable && index === 0 ? { left: 0 } : undefined;
    }

    const left = pinOffsets[index];
    return left === undefined ? undefined : { left };
  };

  const leftPinnedKeys =
    columnPinning === undefined
      ? visibleColumns.slice(0, pinned).map((column) => column.key)
      : visibleColumns
          .filter((column) => columnPinning[column.key] === "left")
          .map((column) => column.key);

  const rightPinnedKeys =
    columnPinning === undefined
      ? []
      : visibleColumns
          .filter((column) => columnPinning[column.key] === "right")
          .map((column) => column.key);

  const leftPinEdgeKey = leftPinnedKeys.at(-1);
  const rightPinEdgeKey = rightPinnedKeys[0];

  const openSubmenu = (type: "group" | "sort" | "pin", trigger: HTMLElement) => {
    submenuTriggerRef.current = trigger;

    const rect = trigger.getBoundingClientRect();

    setActiveSubmenu({
      type,
      x: rect.right,
      y: rect.top,
    });
  };
  const menuColumn = sortMenu
    ? columns.find((column) => column.key === sortMenu.columnKey)
    : undefined;

  const menuSort = sortMenu ? sortRankByKey.get(sortMenu.columnKey) : undefined;

  const canFilter = Boolean(menuColumn?.filterable);
  const canGroup = Boolean(menuColumn?.groupable);

  const canSort = Boolean(
    menuColumn &&
    menuColumn.sortable !== false &&
    typeof menuColumn.value === "function" &&
    (onSortChange || sortProp === undefined),
  );

  const canPin = Boolean(menuColumn?.pinnable);

  const canHide = Boolean(menuColumn?.hideable && visibleColumns.length > 1);
  const menuSortDirection =
    menuSort?.direction ?? (sort?.key === menuColumn?.key ? sort?.direction : undefined);

  const canClearSort = Boolean(
    menuSortDirection && (onClearSort || onSortChange || sortProp === undefined),
  );

  const canClearGroup = Boolean(menuColumn && group?.key === menuColumn.key);

  const currentPin = menuColumn ? columnPinning?.[menuColumn.key] : undefined;
  const setMenuSortDirection = (direction: GridSortDirection) => {
    if (!menuColumn) return;

    const next: GridSort = {
      key: menuColumn.key,
      direction,
    };

    if (sortProp === undefined) {
      setUncontrolledSort(next);
    }

    onSortChange?.(next);
    closeSortMenu(true);
  };

  const clearMenuSort = () => {
    if (!menuColumn) return;

    if (onClearSort) {
      onClearSort(menuColumn.key);
    } else {
      if (sortProp === undefined) {
        setUncontrolledSort(null);
      }

      onSortChange?.(null);
    }

    closeSortMenu(true);
  };

  const toggleManageColumn = (column: DataGridColumn<Row>) => {
    if (!column.hideable) return;

    const isHidden = !visibleColumnKeys.has(column.key);

    if (!isHidden && visibleColumns.length <= 1) return;

    manageColumnFocusKeyRef.current = column.key;

    setHiddenColumnKeys((current) => {
      const next = new Set(current);

      if (next.has(column.key)) {
        next.delete(column.key);
      } else {
        next.add(column.key);
      }

      return next;
    });
  };

  const closeManageColumns = () => {
    setManageColumnsOpen(false);
    setColumnSearch("");
  };

  const handleManageColumnsKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeManageColumns();
      return;
    }

    if (event.key !== "Tab") return;

    const focusable = Array.from(
      manageColumnsDialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex="0"]',
      ) ?? [],
    );

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (!first || !last) return;

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const moreViewsMenuId = `${gridId}-more-views`;

  const saveOptionsMenuId = `${gridId}-save-options`;
  const searchInputId = `${gridId}-search-input`;
  const searchSettingsId = `${gridId}-search-settings`;

  const showInitialSearchError =
    hasSearchQuery && searchError !== null && (!searchHasSuccessfulResult || ordered.length === 0);

  const showRetainedSearchError =
    hasSearchQuery && searchError !== null && searchHasSuccessfulResult && ordered.length > 0;

  const showNoSearchResults =
    hasSearchQuery &&
    !searchPending &&
    searchError === null &&
    searchHasSuccessfulResult &&
    ordered.length === 0;

  const searchLoadingContent = (
    <div className="zb-grid__search-status" role="status">
      <Loader2 size={20} aria-hidden="true" className="zb-grid__search-spinner" />

      <p className="zb-grid__search-status-title">Searching Records...</p>

      <p className="zb-grid__search-status-description">
        Searching the permitted fields. Please wait.
      </p>
    </div>
  );

  const searchErrorContent = (
    <div className="zb-grid__search-status" role="alert">
      <p className="zb-grid__search-status-title">Search Could Not Be Completed</p>

      <p className="zb-grid__search-status-description">
        {showRetainedSearchError ? "Previous results are still shown. " : ""}
        {searchError}
      </p>

      <button type="button" className="zb-grid__search-status-action" onClick={handleRetrySearch}>
        Retry
      </button>
    </div>
  );

  const searchEmptyContent = (
    <div className="zb-grid__search-status" role="status">
      <p className="zb-grid__search-status-title">No Matching Records</p>

      <p className="zb-grid__search-status-description">
        No {coverage.noun ?? "records"} match “{searchQuery.trim()}”.
        {searchFilteredTotal !== null && searchFilteredTotal > 0
          ? ` Records matching your filters before search: ${searchFilteredTotal}.`
          : ""}{" "}
        Try another spelling or clear the search.
      </p>

      <button
        type="button"
        className="zb-grid__search-status-action"
        data-grid-search-clear
        onClick={handleClearSearch}
      >
        Clear Search
      </button>
    </div>
  );

  const resolvedEmpty = showInitialSearchLoading
    ? searchLoadingContent
    : showInitialSearchError
      ? searchErrorContent
      : showNoSearchResults
        ? searchEmptyContent
        : empty;

  const resolvedBodyStatus = showRetainedSearchError ? searchErrorContent : bodyStatus;

  const saveChanges = savedViews?.saveChanges;

  const closeMoreActions = (restoreFocus = false) => {
    setMoreActionsOpen(false);

    if (restoreFocus) {
      moreActionsTriggerRef.current?.focus();
    }
  };

  const handleMoreActionsKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMoreActions(true);
      return;
    }

    if (event.key === "Tab") {
      closeMoreActions(true);
      return;
    }

    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'),
    );

    if (items.length === 0) return;

    const currentIndex = items.findIndex((item) => item === document.activeElement);

    let nextIndex: number;

    switch (event.key) {
      case "ArrowDown":
        nextIndex = (currentIndex + 1) % items.length;
        break;

      case "ArrowUp":
        nextIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
        break;

      case "Home":
        nextIndex = 0;
        break;

      case "End":
        nextIndex = items.length - 1;
        break;

      default:
        return;
    }

    event.preventDefault();
    items[nextIndex]?.focus();
  };

  const restoreSavedViewFocus = () => {
    const selectedTab = document
      .getElementById(gridId)
      ?.querySelector<HTMLButtonElement>(
        '.zb-grid__saved-views [role="tab"][aria-selected="true"]',
      );

    selectedTab?.focus();
  };

  const closeMoreViews = (restoreFocus = false) => {
    setCustomViewActionKey(null);
    setMoreViewsOpen(false);

    if (restoreFocus) {
      moreViewsTriggerRef.current?.focus();
    }
  };

  const closeCustomViewActions = (restoreFocus = false) => {
    setCustomViewActionKey(null);

    if (restoreFocus) {
      customViewActionTriggerRef.current?.focus();
    }
  };

  const openCustomViewActions = (key: string, trigger: HTMLButtonElement) => {
    toolbarTooltip.dismiss();

    if (customViewActionKey === key) {
      closeCustomViewActions(true);
      return;
    }

    const rect = trigger.getBoundingClientRect();

    setCustomViewActionPosition({
      x: Math.max(8, rect.right - 168),
      y: rect.bottom + 4,
    });

    customViewActionTriggerRef.current = trigger;
    setCustomViewActionKey(key);
  };

  const handleCustomViewAction = (action: "rename" | "duplicate" | "delete", key: string) => {
    const callback =
      action === "rename"
        ? savedViews?.customViewActions?.onRename
        : action === "duplicate"
          ? savedViews?.customViewActions?.onDuplicate
          : savedViews?.customViewActions?.onDelete;

    if (!callback) return;

    closeMoreViews(true);
    callback(key);
  };

  const handleMoreViewsKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();

      if (customViewActionKey !== null) {
        closeCustomViewActions(true);
        return;
      }

      if (toolbarTooltip.visible) {
        toolbarTooltip.dismiss();
        return;
      }

      closeMoreViews(true);
      return;
    }

    if (event.key === "Tab") {
      return;
    }

    const items = Array.from(
      moreViewsMenuRef.current?.querySelectorAll<HTMLButtonElement>(
        "[data-grid-more-view-option]:not(:disabled)",
      ) ?? [],
    );

    if (!items.length) return;

    const searchInput = moreViewsSearchRef.current;
    const isSearchFocused = document.activeElement === searchInput;

    if (isSearchFocused) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        items[0]?.focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        items[items.length - 1]?.focus();
      }

      return;
    }

    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();

        if (currentIndex === items.length - 1) {
          searchInput?.focus();
        } else {
          items[currentIndex + 1]?.focus();
        }
        break;

      case "ArrowUp":
        event.preventDefault();

        if (currentIndex <= 0) {
          searchInput?.focus();
        } else {
          items[currentIndex - 1]?.focus();
        }
        break;

      case "Home":
        event.preventDefault();
        items[0]?.focus();
        break;

      case "End":
        event.preventDefault();
        items[items.length - 1]?.focus();
        break;

      default:
        return;
    }
  };

  const customViewActions = savedViews?.customViewActions;

  const hasCustomViewActions = Boolean(
    customViewActions?.onRename || customViewActions?.onDuplicate || customViewActions?.onDelete,
  );

  const allSavedViews = [...(savedViews?.items ?? []), ...(savedViews?.moreItems ?? [])];

  const uniqueSavedViews = allSavedViews.filter(
    (view, index) => allSavedViews.findIndex((item) => item.key === view.key) === index,
  );

  const selectedSavedView = uniqueSavedViews.find((view) => view.key === savedViews?.selectedKey);

  const preferredSavedViews = (savedViews?.items ?? []).filter(
    (view, index, items) => items.findIndex((item) => item.key === view.key) === index,
  );

  if (
    selectedSavedView &&
    !preferredSavedViews.some((view) => view.key === selectedSavedView.key)
  ) {
    preferredSavedViews.push(selectedSavedView);
  }
  const getSavedViewMeasurementKey = (view: DataGridSavedView) =>
    JSON.stringify([
      view.key,
      view.label,
      Boolean(view.dirty),
      view.key === savedViews?.selectedKey,
    ]);

  const getSavedViewWidth = (view: DataGridSavedView) =>
    savedViewWidthsRef.current.get(getSavedViewMeasurementKey(view)) ??
    Math.max(64, Math.ceil(view.label.length * 8 + 28 + (view.dirty ? 14 : 0)));

  const compactToolbar = toolbarWidth !== null && toolbarWidth <= 768;

  const effectiveCriteriaVisible =
    criteria != null &&
    (criteriaVisibility == null || criteriaVisibility.visible || compactToolbar);

  const hasSaveChanges = Boolean(saveChanges?.modified && saveChanges.canSave !== false);

  const visibleSavedViews = [...preferredSavedViews];

  let toolbarExpanded = preferredToolbarExpanded || compactToolbar;
  let searchFieldWidth = 300;
  let overflowCriteriaAction = false;
  let overflowFullScreenAction = compactToolbar;
  let hideCollapseAction = compactToolbar;
  let iconOnlySaveChanges = false;
  let truncateSelectedSavedView = false;

  const getActionLayout = () => {
    const moveFullScreenToMore = Boolean(fullScreen) && overflowFullScreenAction && toolbarExpanded;

    const moveCriteriaToMore =
      criteriaVisibility != null && overflowCriteriaAction && !compactToolbar;

    const hasMoreActions = moveFullScreenToMore || moveCriteriaToMore;

    return {
      moveFullScreenToMore,
      moveCriteriaToMore,
      hasMoreActions,

      showCollapseAction: Boolean(collapsibleToolbar) && !hideCollapseAction && !compactToolbar,

      showFilterAction: filter != null && toolbarExpanded && !compactToolbar,

      showSortAction: sortAction != null && toolbarExpanded && !compactToolbar,

      showSearchAction: searchEnabled,

      showFullScreenAction: Boolean(fullScreen) && toolbarExpanded && !moveFullScreenToMore,

      showCriteriaAction: criteriaVisibility != null && !compactToolbar && !moveCriteriaToMore,

      showStandaloneManageColumns:
        hideableColumns.length > 0 && viewSettings == null && (toolbarExpanded || compactToolbar),
    };
  };

  const getSavedViewsRequiredWidth = () => {
    if (visibleSavedViews.length === 0) return 0;

    const needsMore =
      savedViews?.moreItems != null ||
      savedViews?.moreStatus != null ||
      uniqueSavedViews.length > visibleSavedViews.length;

    const tabsWidth = visibleSavedViews.reduce((total, view) => {
      const naturalWidth = getSavedViewWidth(view);

      return (
        total +
        (truncateSelectedSavedView && view.key === savedViews?.selectedKey
          ? Math.min(120, naturalWidth)
          : naturalWidth)
      );
    }, 0);

    const tabsGap = Math.max(0, visibleSavedViews.length - 1) * toolbarMetrics.tabsGap;

    return (
      tabsWidth +
      tabsGap +
      (needsMore ? moreViewsWidthRef.current + toolbarMetrics.savedViewsGap : 0)
    );
  };

  const getActionsRequiredWidth = () => {
    const layout = getActionLayout();
    const widths: number[] = [];
    const controlWidth = toolbarMetrics.controlWidth;

    if (layout.showCollapseAction) widths.push(controlWidth);

    if (hasSaveChanges) {
      widths.push(iconOnlySaveChanges ? controlWidth * 2 : toolbarMetrics.saveWidth);
    }

    const hasPrimaryActions =
      layout.showFilterAction || layout.showSortAction || layout.showSearchAction;

    const hasSecondaryActions =
      layout.showFullScreenAction ||
      viewSettings != null ||
      layout.showCriteriaAction ||
      layout.showStandaloneManageColumns ||
      layout.hasMoreActions;

    if (hasSaveChanges && hasPrimaryActions) {
      widths.push(1);
    }

    if (layout.showFilterAction) widths.push(controlWidth);
    if (layout.showSortAction) widths.push(controlWidth);

    if (layout.showSearchAction) {
      widths.push(searchOpen ? searchFieldWidth : controlWidth);
    }

    if (toolbarExpanded && hasPrimaryActions && hasSecondaryActions) {
      widths.push(1);
    }

    if (layout.showFullScreenAction) widths.push(controlWidth);
    if (viewSettings != null) widths.push(controlWidth);

    if (layout.showStandaloneManageColumns) {
      widths.push(toolbarMetrics.manageColumnsWidth);
    }

    if (layout.showCriteriaAction) widths.push(controlWidth);
    if (layout.hasMoreActions) widths.push(controlWidth);

    if (widths.length === 0) return 0;

    return (
      widths.reduce((total, width) => total + width, 0) +
      Math.max(0, widths.length - 1) * toolbarMetrics.actionGap +
      toolbarMetrics.actionPadding
    );
  };

  const getRequiredToolbarWidth = () => {
    const viewsWidth = getSavedViewsRequiredWidth();
    const actionsWidth = getActionsRequiredWidth();

    return (
      toolbarMetrics.padding +
      viewsWidth +
      actionsWidth +
      (viewsWidth > 0 && actionsWidth > 0 ? toolbarMetrics.gap : 0)
    );
  };

  if (toolbarWidth !== null) {
    const exceedsAvailableWidth = () => getRequiredToolbarWidth() > toolbarWidth;

    // Priority 1: shrink the open Search field, but never below 200px.
    if (searchOpen && getActionLayout().showSearchAction) {
      const excess = Math.max(0, getRequiredToolbarWidth() - toolbarWidth);

      searchFieldWidth = Math.max(200, 300 - Math.ceil(excess));
    }

    // Priority 2: move unselected views into More from the end.
    while (visibleSavedViews.length > 1 && exceedsAvailableWidth()) {
      let removableIndex = visibleSavedViews.length - 1;

      while (
        removableIndex >= 0 &&
        visibleSavedViews[removableIndex]?.key === savedViews?.selectedKey
      ) {
        removableIndex -= 1;
      }

      if (removableIndex < 0) break;

      visibleSavedViews.splice(removableIndex, 1);
    }

    // Priority 3: overflow Criteria first, then Full screen if needed.
    // Remove Collapse when the complete toolbar no longer fits.
    if (!compactToolbar && exceedsAvailableWidth()) {
      hideCollapseAction = true;

      // Do not leave controls collapsed when their expand action disappears.
      toolbarExpanded = true;

      if (criteriaVisibility != null) {
        overflowCriteriaAction = true;
      }

      if (exceedsAvailableWidth() && fullScreen) {
        overflowFullScreenAction = true;
      }
    }

    // Priority 4: use the icon-only primary Save action.
    if (hasSaveChanges && exceedsAvailableWidth()) {
      iconOnlySaveChanges = true;
    }

    // Priority 5: truncate the selected tab only as a last resort.
    if (
      selectedSavedView &&
      visibleSavedViews.length === 1 &&
      visibleSavedViews[0]?.key === selectedSavedView.key &&
      getSavedViewWidth(selectedSavedView) > 120 &&
      exceedsAvailableWidth()
    ) {
      truncateSelectedSavedView = true;
    }
  }

  void savedViewMeasurementVersion;

  const overflowSavedViews = uniqueSavedViews.filter(
    (view) => !visibleSavedViews.some((visible) => visible.key === view.key),
  );

  const standardSavedViewKeys = new Set((savedViews?.items ?? []).map((view) => view.key));

  const customSavedViews = uniqueSavedViews.filter((view) => !standardSavedViewKeys.has(view.key));

  const overflowStandardSavedViews = overflowSavedViews.filter((view) =>
    standardSavedViewKeys.has(view.key),
  );

  const normalizedMoreViewsQuery = moreViewsQuery.trim().toLowerCase();

  const matchesMoreViewsQuery = (view: DataGridSavedView) =>
    view.label.toLowerCase().includes(normalizedMoreViewsQuery);

  const filteredCustomSavedViews = customSavedViews.filter(matchesMoreViewsQuery);

  const filteredOverflowStandardSavedViews =
    overflowStandardSavedViews.filter(matchesMoreViewsQuery);

  const hasMatchingMoreViews =
    filteredCustomSavedViews.length > 0 || filteredOverflowStandardSavedViews.length > 0;

  const hasSavedViews = savedViews != null && visibleSavedViews.length > 0;

  const hasMoreSavedViews =
    savedViews?.moreItems != null ||
    savedViews?.moreStatus != null ||
    overflowSavedViews.length > 0;

  const {
    moveFullScreenToMore,
    moveCriteriaToMore,
    hasMoreActions,
    showCollapseAction,
    showFilterAction,
    showSortAction,
    showSearchAction,
    showFullScreenAction,
    showCriteriaAction,
    showStandaloneManageColumns,
  } = getActionLayout();

  const savedViewPanelId = `${gridId}-saved-view-panel`;

  return (
    <section
      className={cn("zb-grid", fullScreenActive && "zb-grid--fullscreen", className)}
      data-zb-grid=""
      data-zb-density={density}
      data-zb-fullscreen={fullScreenActive ? "true" : undefined}
      {...labelling}
      id={gridId}
      onKeyDown={(event) => {
        if (event.defaultPrevented) return;
        if (
          event.key === "Escape" &&
          toolbarTooltip.visible &&
          event.target instanceof Element &&
          event.target.closest("[data-zb-grid]") === event.currentTarget
        ) {
          event.preventDefault();
          event.stopPropagation();
          toolbarTooltip.dismiss();
          return;
        }

        if (event.key === "Escape" && fullScreenActive) {
          event.preventDefault();
          event.stopPropagation();
          setIsFullScreen(false);

          const trigger = fullScreenTriggerRef.current ?? moreActionsTriggerRef.current;

          trigger?.focus({ preventScroll: true });
          return;
        }

        // Shortcuts belong to this grid, not the surrounding page.
        const target = event.target;

        if (!(target instanceof Element)) return;

        if (target.closest("[data-zb-grid]") !== event.currentTarget) {
          return;
        }

        if (!event.currentTarget.contains(document.activeElement)) {
          return;
        }

        // Do not intercept typing, composition or repeated key presses.
        if (
          event.repeat ||
          event.nativeEvent.isComposing ||
          event.altKey ||
          target.closest(
            'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"]',
          )
        ) {
          return;
        }

        // Menus and dialogs retain their own keyboard interaction model.
        if (
          target.closest('[role="menu"], [role="dialog"], dialog') ||
          manageColumnsOpen ||
          viewSettingsOpen ||
          searchSettingsOpen ||
          moreViewsOpen ||
          moreActionsOpen
        ) {
          return;
        }

        const key = event.key.toLowerCase();
        const commandModifier = event.ctrlKey || event.metaKey;

        let action: (() => void) | undefined;

        if (commandModifier) {
          if (key === "f" && !event.shiftKey && searchEnabled) {
            action = () => {
              if (searchOpen) {
                searchInputRef.current?.focus();
              } else {
                shouldFocusSearchOnOpenRef.current = true;
                setSearchOpen(true);
              }
            };
          }
        } else if (event.shiftKey) {
          if (key === "v" && viewSettings != null && !viewSettings.disabled) {
            action = () => {
              setViewSettingsPage("main");
              setViewSettingsOpen(true);
            };
          } else if (key === "c" && hideableColumns.length > 0 && !viewSettings?.disabled) {
            action = () => {
              setViewSettingsOpen(false);
              setManageColumnsOpen(true);
            };
          }
        } else {
          if (key === "f" && filter != null && !filter.disabled) {
            action = filter.onOpen;
          } else if (key === "s" && sortAction != null && !sortAction.disabled) {
            action = sortAction.onOpen;
          }
        }

        if (!action) return;

        event.preventDefault();
        event.stopPropagation();
        action();
      }}
    >
      {/*
        The masthead.

        Coverage sits above the data because the reader has to meet the claim
        before they meet the rows it is about. Below the table it is a
        disclaimer; above it, it is the heading of the thing they are reading.
      */}
      {masthead ? (
        <header className="zb-grid__masthead">
          <div className="zb-grid__mastline">
            <p className="zb-grid__title" id={titleId}>
              {title ?? caption}
            </p>
            {note ? <p className="zb-grid__note">{note}</p> : null}
          </div>
          {/*
          Three sentences, three elements, in descending order of consequence.

          They were one paragraph with the numbers picked out by `::first-line`
          — which takes whatever the first *rendered* line happens to be, so at
          one width it emphasised the count and at the next it emphasised the
          count plus half the filter. The count is the claim and the predicate
          is its qualification; that is a structural difference, so it is
          structure rather than a typographic trick.
        */}
          {coveragePlacement === "masthead" ? (
            <p className="zb-grid__coverage">{describeGridCoverage(displayedCoverage)}</p>
          ) : null}
          {coverage.predicate || coverage.asOf ? (
            <p className="zb-grid__predicate">
              {coverage.predicate}
              {coverage.asOf ? <> As of {coverage.asOf}.</> : null}
            </p>
          ) : null}
        </header>
      ) : null}

      {toolbar != null ||
      filterPanel != null ||
      effectiveCriteriaVisible ||
      hideableColumns.length > 0 ||
      hasSavedViews ||
      searchEnabled ||
      filter != null ||
      sortAction != null ||
      viewSettings != null ||
      fullScreenActive ||
      fullScreen ||
      collapsibleToolbar ||
      criteriaVisibility != null ? (
        <div className="zb-grid__controls">
          {hasSavedViews ||
          (saveChanges?.modified && saveChanges.canSave !== false) ||
          collapsibleToolbar ||
          searchEnabled ||
          filter != null ||
          sortAction != null ||
          viewSettings != null ||
          fullScreen ||
          criteriaVisibility != null ||
          hideableColumns.length > 0 ? (
            <div
              ref={toolbarMainRef}
              onFocusCapture={(event) => {
                if (!(event.target instanceof HTMLElement)) return;

                lastToolbarFocusRef.current = event.target;

                const action = event.target.closest<HTMLElement>("[data-grid-toolbar-focus]")
                  ?.dataset.gridToolbarFocus;

                if (action === "fullscreen" || action === "criteria") {
                  lastOverflowActionRef.current = action;
                } else if (action !== "more-actions") {
                  lastOverflowActionRef.current = null;
                }
              }}
              onBlurCapture={(event) => {
                const next = event.relatedTarget;

                if (next instanceof Node && !event.currentTarget.contains(next)) {
                  lastToolbarFocusRef.current = null;
                  lastOverflowActionRef.current = null;
                }
              }}
              onPointerOver={toolbarTooltip.handlePointerOver}
              onPointerOut={toolbarTooltip.handlePointerOut}
              onFocus={toolbarTooltip.handleFocus}
              onBlur={toolbarTooltip.handleBlur}
              onClickCapture={toolbarTooltip.dismiss}
              className="zb-grid__toolbar-main"
              data-toolbar-width={toolbarWidth ?? undefined}
            >
              {hasSavedViews ? (
                <div ref={savedViewsContainerRef} className="zb-grid__saved-views">
                  <Tabs.Root
                    as="tabs"
                    className="zb-grid__saved-view-tabs"
                    variant="pill"
                    activation="manual"
                    size="sm"
                    value={savedViews.selectedKey}
                    onChange={(key) => savedViews.onSelectionChange(key)}
                  >
                    <Tabs.List aria-label="Saved views">
                      {visibleSavedViews.map((view) => (
                        <Tabs.Trigger
                          key={view.key}
                          value={view.key}
                          textLabel={view.label}
                          data-grid-view-key={view.key}
                          data-grid-view-measurement-key={getSavedViewMeasurementKey(view)}
                          data-grid-view-truncated={
                            truncateSelectedSavedView && view.key === savedViews.selectedKey
                              ? "true"
                              : undefined
                          }
                          aria-controls={savedViewPanelId}
                          disabled={view.disabled}
                          disabledReason={view.disabledReason}
                          dot={view.dirty ? "dirty" : undefined}
                          data-grid-view-summary={
                            view.summary ? JSON.stringify(view.summary) : undefined
                          }
                          data-grid-tooltip={
                            view.summary
                              ? view.label
                              : view.dirty && savedViews.saveChanges?.canSave === false
                                ? truncateSelectedSavedView && view.key === savedViews.selectedKey
                                  ? `${view.label} — You can change this view but not save it.`
                                  : "You can change this view but not save it."
                                : truncateSelectedSavedView && view.key === savedViews.selectedKey
                                  ? view.label
                                  : undefined
                          }
                          aria-description={
                            view.dirty && savedViews.saveChanges?.canSave === false
                              ? "You can change this view but not save it."
                              : undefined
                          }
                          ref={(element) => savedViews.onTriggerRef?.(view.key, element)}
                        >
                          <span className="zb-grid__saved-view-label">{view.label}</span>
                        </Tabs.Trigger>
                      ))}
                    </Tabs.List>
                  </Tabs.Root>
                  {hasMoreSavedViews ? (
                    <div className="zb-grid__more-views">
                      <button
                        ref={handleMoreViewsTriggerRef}
                        type="button"
                        data-grid-toolbar-focus="more-views"
                        className="zb-grid__more-views-trigger"
                        aria-haspopup="dialog"
                        aria-expanded={moreViewsOpen}
                        aria-controls={moreViewsOpen ? moreViewsMenuId : undefined}
                        data-grid-tooltip="More views"
                        onClick={(event) => {
                          shouldFocusMoreViewsSearchOnOpenRef.current = event.detail === 0;
                          setMoreViewsOpen((open) => !open);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "ArrowDown") {
                            event.preventDefault();
                            shouldFocusMoreViewsSearchOnOpenRef.current = true;

                            if (moreViewsOpen) {
                              moreViewsSearchRef.current?.focus();
                            } else {
                              setMoreViewsOpen(true);
                            }
                          }
                        }}
                      >
                        <Ellipsis size={16} aria-hidden="true" />
                        <span>More</span>
                      </button>

                      {moreViewsOpen ? (
                        <div
                          ref={moreViewsMenuRef}
                          id={moreViewsMenuId}
                          className="zb-menu zb-menu--anchored zb-grid__more-views-menu"
                          role="dialog"
                          aria-label="More views"
                          tabIndex={-1}
                          onKeyDown={handleMoreViewsKeyDown}
                          onBlur={(event) => {
                            if (
                              event.relatedTarget &&
                              !event.currentTarget.contains(event.relatedTarget) &&
                              event.relatedTarget !== moreViewsTriggerRef.current
                            ) {
                              setMoreViewsOpen(false);
                            }
                          }}
                        >
                          <div className="zb-grid__more-views-search">
                            <Search size={16} aria-hidden="true" />

                            <input
                              ref={moreViewsSearchRef}
                              type="search"
                              aria-label="Search views"
                              placeholder="Search views"
                              value={moreViewsQuery}
                              onChange={(event) => setMoreViewsQuery(event.target.value)}
                              autoComplete="off"
                            />

                            {moreViewsQuery ? (
                              <button
                                type="button"
                                className="zb-grid__more-views-search-clear"
                                aria-label="Clear view search"
                                onClick={() => {
                                  setMoreViewsQuery("");
                                  moreViewsSearchRef.current?.focus();
                                }}
                              >
                                <X size={14} aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>

                          <div className="zb-menu__list">
                            {filteredOverflowStandardSavedViews.length > 0 ? (
                              <div role="group" aria-label="Standard views">
                                <div className="zb-grid__more-views-heading">
                                  <span>Standard views</span>
                                  <span>{filteredOverflowStandardSavedViews.length}</span>
                                </div>

                                {filteredOverflowStandardSavedViews.map((view) => (
                                  <button
                                    key={view.key}
                                    type="button"
                                    data-grid-more-view-option
                                    data-grid-view-summary={
                                      view.summary ? JSON.stringify(view.summary) : undefined
                                    }
                                    data-grid-tooltip={view.summary ? view.label : undefined}
                                    aria-pressed={savedViews.selectedKey === view.key}
                                    disabled={view.disabled}
                                    title={view.disabledReason}
                                    className="zb-menu__item"
                                    onClick={() => {
                                      closeMoreViews(true);
                                      savedViews.onSelectionChange(view.key);
                                    }}
                                  >
                                    <span className="zb-menu__label zb-grid__more-view-label">
                                      {view.label}
                                    </span>

                                    {savedViews.selectedKey === view.key ? (
                                      <Check
                                        size={14}
                                        className="zb-grid__more-views-check"
                                        aria-hidden="true"
                                      />
                                    ) : null}
                                  </button>
                                ))}
                              </div>
                            ) : null}

                            {savedViews.moreStatus === "loading" ? (
                              <div className="zb-grid__more-views-message" role="status">
                                Loading views…
                              </div>
                            ) : savedViews.moreStatus === "error" ? (
                              <div className="zb-grid__more-views-message" role="status">
                                Unable to load views.
                              </div>
                            ) : (
                              <>
                                {customSavedViews.length > 0 ? (
                                  <div role="group" aria-label="Custom views">
                                    <div className="zb-grid__more-views-heading">
                                      <span>Custom views</span>
                                      <span>{filteredCustomSavedViews.length}</span>
                                    </div>

                                    {filteredCustomSavedViews.map((view) => (
                                      <div
                                        key={view.key}
                                        className="zb-grid__more-view-row"
                                        data-actions-open={
                                          customViewActionKey === view.key ? "true" : undefined
                                        }
                                      >
                                        <button
                                          type="button"
                                          data-grid-more-view-option
                                          data-grid-tooltip-placement="left"
                                          data-grid-view-summary={
                                            view.summary ? JSON.stringify(view.summary) : undefined
                                          }
                                          data-grid-tooltip={view.summary ? view.label : undefined}
                                          aria-pressed={savedViews.selectedKey === view.key}
                                          disabled={view.disabled}
                                          title={view.disabledReason}
                                          className="zb-menu__item"
                                          onClick={() => {
                                            closeMoreViews(true);
                                            savedViews.onSelectionChange(view.key);
                                          }}
                                        >
                                          <span className="zb-menu__label zb-grid__more-view-label">
                                            {view.label}
                                          </span>

                                          {savedViews.selectedKey === view.key ? (
                                            <Check
                                              size={14}
                                              className="zb-grid__more-views-check"
                                              aria-hidden="true"
                                            />
                                          ) : null}
                                        </button>

                                        {hasCustomViewActions && !view.disabled ? (
                                          <button
                                            type="button"
                                            className="zb-grid__custom-view-action-trigger"
                                            aria-label={`Actions for ${view.label}`}
                                            aria-haspopup="menu"
                                            aria-expanded={customViewActionKey === view.key}
                                            aria-controls={
                                              customViewActionKey === view.key
                                                ? customViewActionMenuId
                                                : undefined
                                            }
                                            onClick={(event) => {
                                              openCustomViewActions(view.key, event.currentTarget);
                                            }}
                                          >
                                            <Ellipsis size={14} aria-hidden="true" />
                                          </button>
                                        ) : null}
                                      </div>
                                    ))}
                                  </div>
                                ) : null}

                                {!hasMatchingMoreViews ? (
                                  <div className="zb-grid__more-views-message" role="status">
                                    {normalizedMoreViewsQuery
                                      ? "No matching views"
                                      : "No additional views"}
                                  </div>
                                ) : null}
                              </>
                            )}
                          </div>
                          {customViewActionKey !== null && hasCustomViewActions ? (
                            <div
                              ref={customViewActionMenuRef}
                              id={customViewActionMenuId}
                              role="menu"
                              aria-label="Custom view actions"
                              className="zb-menu zb-grid__custom-view-action-menu"
                              style={{
                                left: customViewActionPosition.x,
                                top: customViewActionPosition.y,
                              }}
                              onKeyDown={(event) => {
                                if (event.key === "Escape") {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  closeCustomViewActions(true);
                                  return;
                                }

                                const items = Array.from(
                                  event.currentTarget.querySelectorAll<HTMLButtonElement>(
                                    '[role="menuitem"]',
                                  ),
                                );

                                const index = items.indexOf(
                                  document.activeElement as HTMLButtonElement,
                                );

                                switch (event.key) {
                                  case "ArrowDown":
                                    event.preventDefault();
                                    items[(index + 1) % items.length]?.focus();
                                    break;

                                  case "ArrowUp":
                                    event.preventDefault();
                                    items[(index - 1 + items.length) % items.length]?.focus();
                                    break;

                                  case "Home":
                                    event.preventDefault();
                                    items[0]?.focus();
                                    break;

                                  case "End":
                                    event.preventDefault();
                                    items[items.length - 1]?.focus();
                                    break;

                                  default:
                                    return;
                                }

                                event.stopPropagation();
                              }}
                            >
                              {customViewActions?.onRename ? (
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="zb-menu__item zb-grid__custom-view-action-item"
                                  onClick={() =>
                                    handleCustomViewAction("rename", customViewActionKey)
                                  }
                                >
                                  <Pencil size={14} aria-hidden="true" />
                                  <span className="zb-menu__label">Rename</span>
                                </button>
                              ) : null}

                              {customViewActions?.onDuplicate ? (
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="zb-menu__item zb-grid__custom-view-action-item"
                                  onClick={() =>
                                    handleCustomViewAction("duplicate", customViewActionKey)
                                  }
                                >
                                  <Copy size={14} aria-hidden="true" />
                                  <span className="zb-menu__label">Duplicate</span>
                                </button>
                              ) : null}

                              {customViewActions?.onDelete ? (
                                <>
                                  {customViewActions.onRename || customViewActions.onDuplicate ? (
                                    <div role="separator" className="zb-menu__separator" />
                                  ) : null}

                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="zb-menu__item zb-grid__custom-view-action-item"
                                    onClick={() =>
                                      handleCustomViewAction("delete", customViewActionKey)
                                    }
                                  >
                                    <Trash2 size={14} aria-hidden="true" />
                                    <span className="zb-menu__label">Delete</span>
                                  </button>
                                </>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}

              <span
                className="zb-grid__search-announcement"
                role="status"
                aria-live="polite"
                aria-atomic="true"
              >
                {toolbarCollapseAnnouncement}
              </span>

              <div ref={toolbarActionGroupRef} className="zb-grid__action-group">
                {showCollapseAction ? (
                  <button
                    ref={collapseTriggerRef}
                    type="button"
                    data-grid-toolbar-focus="collapse"
                    className="zb-grid__toolbar-action zb-grid__toolbar-collapse"
                    aria-label={toolbarExpanded ? "Collapse toolbar" : "Expand toolbar"}
                    aria-expanded={toolbarExpanded}
                    data-grid-tooltip={toolbarExpanded ? "Collapse toolbar" : "Expand toolbar"}
                    onClick={() => {
                      const nextCollapsed = toolbarExpanded;

                      setToolbarCollapsed(nextCollapsed);

                      setToolbarCollapseAnnouncement(
                        nextCollapsed ? "Controls collapsed" : "Controls expanded",
                      );
                    }}
                  >
                    {toolbarExpanded ? (
                      <ChevronsRight size={16} aria-hidden="true" />
                    ) : (
                      <ChevronsLeft size={16} aria-hidden="true" />
                    )}
                  </button>
                ) : null}
                {saveChanges?.modified && saveChanges.canSave !== false ? (
                  <div
                    ref={saveChangesContainerRef}
                    className="zb-grid__save-changes"
                    role="group"
                    aria-label="Save view changes"
                  >
                    <button
                      type="button"
                      className={cn(
                        "zb-grid__save-changes-primary",
                        iconOnlySaveChanges && "zb-grid__save-changes-primary--icon",
                      )}
                      aria-label="Save Changes"
                      disabled={saveChanges.saveDisabled && !saveChanges.offline}
                      aria-disabled={saveChanges.offline || saveChanges.saveDisabled || undefined}
                      aria-description={
                        saveChanges.offline
                          ? "Needs a connection. You’re offline."
                          : saveChanges.saveDisabledReason
                      }
                      data-grid-tooltip={
                        saveChanges.offline
                          ? "Needs a connection. You’re offline."
                          : (saveChanges.saveDisabledReason ?? "Save Changes")
                      }
                      onClick={() => {
                        if (saveChanges.offline || saveChanges.saveDisabled) return;

                        setSaveOptionsOpen(false);
                        restoreSavedViewFocus();
                        saveChanges.onSave();
                      }}
                    >
                      {iconOnlySaveChanges ? <Save size={16} aria-hidden="true" /> : "Save Changes"}
                    </button>

                    <button
                      ref={saveOptionsTriggerRef}
                      type="button"
                      className="zb-grid__save-changes-options"
                      aria-label="More save options"
                      aria-haspopup="menu"
                      aria-expanded={saveOptionsOpen}
                      aria-controls={saveOptionsOpen ? saveOptionsMenuId : undefined}
                      data-grid-tooltip="More save options"
                      onClick={() => setSaveOptionsOpen((open) => !open)}
                      onKeyDown={(event) => {
                        if (event.key === "ArrowDown") {
                          event.preventDefault();
                          setSaveOptionsOpen(true);
                        }
                      }}
                    >
                      <ChevronDown size={14} aria-hidden="true" />
                    </button>

                    {saveOptionsOpen ? (
                      <div
                        ref={saveOptionsMenuRef}
                        id={saveOptionsMenuId}
                        className="zb-menu zb-menu--anchored zb-grid__save-options-menu"
                        role="menu"
                        aria-label="Save options"
                        onKeyDown={(event) => {
                          const items = Array.from(
                            event.currentTarget.querySelectorAll<HTMLButtonElement>(
                              '[role="menuitem"]:not(:disabled)',
                            ),
                          );

                          const currentIndex = items.findIndex(
                            (item) => item === document.activeElement,
                          );

                          if (event.key === "Escape") {
                            event.preventDefault();
                            event.stopPropagation();
                            setSaveOptionsOpen(false);
                            saveOptionsTriggerRef.current?.focus();
                            return;
                          }

                          if (event.key === "Tab") {
                            setSaveOptionsOpen(false);
                            saveOptionsTriggerRef.current?.focus();
                            return;
                          }

                          if (items.length === 0) return;

                          if (event.key === "ArrowDown") {
                            event.preventDefault();
                            items[(currentIndex + 1) % items.length]?.focus();
                          } else if (event.key === "ArrowUp") {
                            event.preventDefault();
                            items[
                              currentIndex < 0
                                ? items.length - 1
                                : (currentIndex - 1 + items.length) % items.length
                            ]?.focus();
                          } else if (event.key === "Home") {
                            event.preventDefault();
                            items[0]?.focus();
                          } else if (event.key === "End") {
                            event.preventDefault();
                            items[items.length - 1]?.focus();
                          }
                        }}
                        onBlur={(event) => {
                          if (
                            event.relatedTarget &&
                            !saveChangesContainerRef.current?.contains(event.relatedTarget)
                          ) {
                            setSaveOptionsOpen(false);
                          }
                        }}
                      >
                        <div className="zb-menu__list">
                          {saveChanges.onSaveAsNew ? (
                            <button
                              type="button"
                              role="menuitem"
                              tabIndex={-1}
                              className="zb-menu__item zb-grid__save-option-item"
                              aria-disabled={saveChanges.offline || undefined}
                              aria-description={
                                saveChanges.offline
                                  ? "Needs a connection. You’re offline."
                                  : undefined
                              }
                              title={
                                saveChanges.offline
                                  ? "Needs a connection. You’re offline."
                                  : undefined
                              }
                              onClick={() => {
                                if (saveChanges.offline) return;

                                setSaveOptionsOpen(false);
                                saveOptionsTriggerRef.current?.focus();
                                saveChanges.onSaveAsNew?.();
                              }}
                            >
                              <Save size={16} aria-hidden="true" />
                              <span className="zb-menu__label">Save as new view…</span>
                            </button>
                          ) : null}

                          {saveChanges.onSaveToAnother ? (
                            <button
                              type="button"
                              role="menuitem"
                              tabIndex={-1}
                              className="zb-menu__item zb-grid__save-option-item"
                              aria-disabled={saveChanges.offline || undefined}
                              aria-description={
                                saveChanges.offline
                                  ? "Needs a connection. You’re offline."
                                  : undefined
                              }
                              title={
                                saveChanges.offline
                                  ? "Needs a connection. You’re offline."
                                  : undefined
                              }
                              onClick={() => {
                                if (saveChanges.offline) return;

                                setSaveOptionsOpen(false);
                                saveOptionsTriggerRef.current?.focus();
                                saveChanges.onSaveToAnother?.();
                              }}
                            >
                              <Import size={16} aria-hidden="true" />
                              <span className="zb-menu__label">Save to another view…</span>
                            </button>
                          ) : null}

                          <button
                            type="button"
                            role="menuitem"
                            tabIndex={-1}
                            className="zb-menu__item zb-grid__save-option-item"
                            onClick={() => {
                              setSaveOptionsOpen(false);
                              restoreSavedViewFocus();
                              saveChanges.onRevert();
                            }}
                          >
                            <RotateCcw size={16} aria-hidden="true" />
                            <span className="zb-menu__label">Revert changes</span>
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {hasSaveChanges && (showFilterAction || showSortAction || showSearchAction) ? (
                  <span className="zb-grid__toolbar-divider" aria-hidden="true" />
                ) : null}

                {showFilterAction && filter != null ? (
                  <button
                    ref={filter.onTriggerRef}
                    type="button"
                    data-grid-toolbar-focus="filter"
                    className="zb-grid__toolbar-action"
                    aria-label="Filter"
                    aria-keyshortcuts="F"
                    data-grid-tooltip-shortcut="F"
                    aria-expanded={filter.open}
                    disabled={filter.disabled}
                    data-grid-tooltip={
                      filter.disabled
                        ? (filter.disabledReason ?? "Filter unavailable")
                        : "Add filter"
                    }
                    onClick={filter.onOpen}
                  >
                    <Filter size={16} aria-hidden="true" />
                  </button>
                ) : null}

                {showSortAction && sortAction != null ? (
                  <button
                    ref={sortAction.onTriggerRef}
                    type="button"
                    data-grid-toolbar-focus="sort"
                    className="zb-grid__toolbar-action"
                    aria-label="Sort"
                    aria-keyshortcuts="S"
                    data-grid-tooltip-shortcut="S"
                    aria-expanded={sortAction.open}
                    disabled={sortAction.disabled}
                    data-grid-tooltip={
                      sortAction.disabled
                        ? (sortAction.disabledReason ?? "Sort unavailable")
                        : "Sort"
                    }
                    onClick={sortAction.onOpen}
                  >
                    <ArrowDownUp size={16} aria-hidden="true" />
                  </button>
                ) : null}

                {showSearchAction ? (
                  <div
                    className="zb-grid__search"
                    ref={searchContainerRef}
                    onKeyDown={handleSearchKeyDown}
                  >
                    <div
                      className="zb-grid__search-announcement"
                      role="status"
                      aria-live="polite"
                      aria-atomic="true"
                    >
                      {searchPending
                        ? "Searching records."
                        : searchError === null && searchResultCount !== null
                          ? `${searchResultCount} matching ${coverage.noun ?? "records"} found.`
                          : ""}
                    </div>

                    <div
                      className="zb-grid__search-announcement"
                      role="status"
                      aria-live="polite"
                      aria-atomic="true"
                    >
                      {searchScopeAnnouncement}
                    </div>
                    {searchOpen ? (
                      <div
                        className="zb-grid__search-field"
                        style={{
                          inlineSize: toolbarWidth === null ? undefined : `${searchFieldWidth}px`,
                        }}
                      >
                        <Search size={16} aria-hidden="true" className="zb-grid__search-icon" />

                        <input
                          ref={searchInputRef}
                          id={searchInputId}
                          type="text"
                          aria-label={search?.label ?? "Search records"}
                          placeholder={search?.placeholder ?? "Search records..."}
                          value={searchQuery}
                          onChange={(event) => handleSearchQueryChange(event.target.value)}
                          className="zb-grid__search-input"
                        />

                        <div className="zb-grid__search-actions">
                          {showSearchSettings && searchScope ? (
                            <button
                              ref={searchSettingsTriggerRef}
                              type="button"
                              className="zb-grid__search-settings-trigger"
                              aria-label="Search settings"
                              aria-description={`In: ${searchScopeLabel}`}
                              aria-expanded={searchSettingsOpen}
                              aria-controls={searchSettingsOpen ? searchSettingsId : undefined}
                              data-grid-tooltip="Search settings"
                              onClick={() => setSearchSettingsOpen((open) => !open)}
                            >
                              <span className="zb-grid__search-scope-label">
                                In: {searchScopeLabel}
                              </span>
                              <ChevronDown size={12} aria-hidden="true" />
                            </button>
                          ) : null}

                          {searchQuery.length > 0 ? (
                            <button
                              type="button"
                              className="zb-grid__search-clear"
                              aria-label="Clear Search"
                              data-grid-tooltip="Clear Search"
                              onClick={handleClearSearch}
                            >
                              <X size={14} aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>

                        {searchSettingsOpen && showSearchSettings && searchScope ? (
                          <div
                            ref={searchSettingsPopoverRef}
                            id={searchSettingsId}
                            className="zb-grid__search-settings"
                          >
                            <fieldset className="zb-grid__search-scope">
                              <legend>Search in</legend>

                              {selectableSearchFields.map((field) => {
                                return (
                                  <label key={field.key} className="zb-grid__search-scope-option">
                                    <input
                                      type="checkbox"
                                      checked={effectiveSearchScope.fields.includes(field.key)}
                                      disabled={field.disabled}
                                      onChange={(event) =>
                                        handleSearchScopeToggle(field.key, event.target.checked)
                                      }
                                    />

                                    <span>
                                      {field.label}
                                      {field.disabled ? " (unavailable)" : ""}
                                    </span>
                                  </label>
                                );
                              })}
                            </fieldset>

                            {searchScope.description ? (
                              <div className="zb-grid__search-scope-description">
                                {searchScope.description}
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <button
                        ref={searchTriggerRef}
                        type="button"
                        className="zb-grid__search-trigger"
                        aria-label="Search"
                        aria-keyshortcuts="Control+F Meta+F"
                        data-grid-tooltip-shortcut="Ctrl/⌘+F"
                        data-grid-tooltip="Search"
                        onClick={(event) => {
                          shouldFocusSearchOnOpenRef.current = true;
                          // Do not treat the removed Search trigger as lost responsive toolbar focus.
                          if (event.detail !== 0) {
                            lastToolbarFocusRef.current = null;
                          }
                          setSearchOpen(true);
                        }}
                      >
                        <Search size={16} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ) : null}

                {toolbarExpanded &&
                (showFilterAction || showSortAction || showSearchAction) &&
                (showFullScreenAction ||
                  viewSettings != null ||
                  showCriteriaAction ||
                  showStandaloneManageColumns ||
                  hasMoreActions) ? (
                  <span className="zb-grid__toolbar-divider" aria-hidden="true" />
                ) : null}

                {showFullScreenAction ? (
                  <button
                    ref={fullScreenTriggerRef}
                    type="button"
                    data-grid-toolbar-focus="fullscreen"
                    className="zb-grid__toolbar-action"
                    aria-label={fullScreenActive ? "Exit full screen" : "Full screen"}
                    aria-pressed={fullScreenActive}
                    data-grid-tooltip={fullScreenActive ? "Exit full screen" : "Full screen"}
                    onClick={() => setIsFullScreen((current) => !current)}
                  >
                    {fullScreenActive ? (
                      <Minimize2 size={16} aria-hidden="true" />
                    ) : (
                      <Maximize2 size={16} aria-hidden="true" />
                    )}
                  </button>
                ) : null}

                {viewSettings != null ? (
                  <div ref={viewSettingsContainerRef} className="zb-grid__view-settings">
                    <button
                      ref={viewSettingsTriggerRef}
                      type="button"
                      className="zb-grid__toolbar-action"
                      aria-label="View settings"
                      aria-keyshortcuts="Shift+V"
                      data-grid-tooltip-shortcut="Shift+V"
                      aria-haspopup="menu"
                      aria-expanded={viewSettingsOpen}
                      aria-controls={viewSettingsOpen ? viewSettingsMenuId : undefined}
                      disabled={viewSettings.disabled}
                      data-grid-tooltip={
                        viewSettings.disabled
                          ? (viewSettings.disabledReason ?? "View settings unavailable")
                          : "View settings"
                      }
                      onClick={() => {
                        setViewSettingsPage("main");
                        setViewSettingsOpen((current) => !current);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "ArrowDown") {
                          event.preventDefault();
                          setViewSettingsPage("main");
                          setViewSettingsOpen(true);
                        }
                      }}
                    >
                      <SlidersHorizontal size={16} aria-hidden="true" />
                    </button>

                    {viewSettingsOpen ? (
                      <div
                        ref={viewSettingsMenuRef}
                        id={viewSettingsMenuId}
                        className="zb-menu zb-menu--anchored zb-grid__view-settings-menu"
                        role="menu"
                        aria-label={
                          viewSettingsPage === "density" ? "Display density" : "View settings"
                        }
                        tabIndex={-1}
                        onKeyDown={(event) => {
                          const items = Array.from(
                            event.currentTarget.querySelectorAll<HTMLButtonElement>(
                              '[role="menuitem"]:not(:disabled), ' +
                                '[role="menuitemradio"]:not(:disabled)',
                            ),
                          );

                          const index = items.findIndex((item) => item === document.activeElement);

                          switch (event.key) {
                            case "Escape":
                              event.preventDefault();
                              event.stopPropagation();

                              if (viewSettingsPage === "density") {
                                setViewSettingsPage("main");
                              } else {
                                setViewSettingsOpen(false);
                                viewSettingsTriggerRef.current?.focus();
                              }
                              break;

                            case "ArrowDown":
                            case "ArrowUp": {
                              event.preventDefault();

                              if (items.length === 0) break;

                              const next =
                                event.key === "ArrowDown"
                                  ? (index + 1) % items.length
                                  : index < 0
                                    ? items.length - 1
                                    : (index - 1 + items.length) % items.length;

                              items[next]?.focus();
                              break;
                            }

                            case "Home":
                              event.preventDefault();
                              items[0]?.focus();
                              break;

                            case "End":
                              event.preventDefault();
                              items[items.length - 1]?.focus();
                              break;

                            case "ArrowLeft":
                              if (viewSettingsPage === "density") {
                                event.preventDefault();
                                setViewSettingsPage("main");
                              }
                              break;

                            case "ArrowRight":
                              if (
                                viewSettingsPage === "main" &&
                                document.activeElement?.getAttribute(
                                  "data-zb-view-settings-item",
                                ) === "density"
                              ) {
                                event.preventDefault();
                                setViewSettingsPage("density");
                              }
                              break;

                            case "Tab":
                              setViewSettingsOpen(false);
                              setViewSettingsPage("main");
                              viewSettingsTriggerRef.current?.focus();
                              break;
                          }
                        }}
                        onBlur={(event) => {
                          if (
                            event.relatedTarget &&
                            !viewSettingsContainerRef.current?.contains(event.relatedTarget)
                          ) {
                            setViewSettingsOpen(false);
                            setViewSettingsPage("main");
                          }
                        }}
                      >
                        <div className="zb-menu__list">
                          {viewSettingsPage === "main" ? (
                            <>
                              <button
                                type="button"
                                role="menuitem"
                                tabIndex={-1}
                                className="zb-menu__item zb-grid__view-settings-item"
                                disabled={viewSettings.nameLocked || !viewSettings.onRename}
                                onClick={() => {
                                  setViewSettingsOpen(false);
                                  viewSettingsTriggerRef.current?.focus();
                                  viewSettings.onRename?.();
                                }}
                              >
                                <Type size={16} aria-hidden="true" />
                                <span className="zb-menu__label zb-grid__view-settings-label">
                                  Name
                                </span>
                                <span className="zb-grid__view-settings-value">
                                  {viewSettings.viewName ??
                                    selectedSavedView?.label ??
                                    "Current view"}
                                </span>
                                {viewSettings.nameLocked || !viewSettings.onRename ? (
                                  <Lock size={12} aria-hidden="true" />
                                ) : (
                                  <ChevronRight size={14} aria-hidden="true" />
                                )}
                              </button>

                              <button
                                type="button"
                                role="menuitem"
                                tabIndex={-1}
                                className="zb-menu__item zb-grid__view-settings-item"
                                data-zb-view-settings-item="density"
                                disabled={
                                  !viewSettings.onDensityChange && !viewSettings.onToggleDensity
                                }
                                onClick={() => setViewSettingsPage("density")}
                              >
                                <List size={16} aria-hidden="true" />
                                <span className="zb-menu__label zb-grid__view-settings-label">
                                  Density
                                </span>
                                <span className="zb-grid__view-settings-value">
                                  {density.charAt(0).toUpperCase() + density.slice(1)}
                                </span>
                                <ChevronRight size={14} aria-hidden="true" />
                              </button>

                              <div role="separator" className="zb-grid__view-settings-divider" />

                              <button
                                type="button"
                                role="menuitem"
                                tabIndex={-1}
                                className="zb-menu__item zb-grid__view-settings-item"
                                aria-keyshortcuts="Shift+C"
                                disabled={hideableColumns.length === 0}
                                onClick={() => {
                                  setViewSettingsOpen(false);
                                  setManageColumnsOpen(true);
                                }}
                              >
                                <Columns3 size={16} aria-hidden="true" />
                                <span className="zb-menu__label zb-grid__view-settings-label">
                                  Manage columns
                                </span>
                                <span className="zb-grid__view-settings-value">
                                  {visibleColumns.length} shown
                                </span>
                                <ChevronRight size={14} aria-hidden="true" />
                              </button>

                              <button
                                type="button"
                                role="menuitem"
                                tabIndex={-1}
                                className="zb-menu__item zb-grid__view-settings-item"
                                aria-keyshortcuts="F"
                                disabled={filter == null || filter.disabled}
                                title={filter?.disabledReason}
                                onClick={() => {
                                  setViewSettingsOpen(false);
                                  viewSettingsTriggerRef.current?.focus();
                                  filter?.onOpen();
                                }}
                              >
                                <Filter size={16} aria-hidden="true" />
                                <span className="zb-menu__label zb-grid__view-settings-label">
                                  Filter
                                </span>
                                <span className="zb-grid__view-settings-value">
                                  {viewSettings.filterSummary ?? "Filter summary unavailable"}
                                </span>
                                <ChevronRight size={14} aria-hidden="true" />
                              </button>

                              <button
                                type="button"
                                role="menuitem"
                                tabIndex={-1}
                                className="zb-menu__item zb-grid__view-settings-item"
                                disabled={!viewSettings.onOpenGroup}
                                onClick={() => {
                                  setViewSettingsOpen(false);
                                  viewSettingsTriggerRef.current?.focus();
                                  viewSettings.onOpenGroup?.();
                                }}
                              >
                                <Layers size={16} aria-hidden="true" />
                                <span className="zb-menu__label zb-grid__view-settings-label">
                                  Group
                                </span>
                                <span className="zb-grid__view-settings-value">
                                  {viewSettings.groupSummary ?? "Group summary unavailable"}
                                </span>
                                <ChevronRight size={14} aria-hidden="true" />
                              </button>

                              <button
                                type="button"
                                role="menuitem"
                                tabIndex={-1}
                                className="zb-menu__item zb-grid__view-settings-item"
                                aria-keyshortcuts="S"
                                disabled={sortAction == null || sortAction.disabled}
                                title={sortAction?.disabledReason}
                                onClick={() => {
                                  setViewSettingsOpen(false);
                                  viewSettingsTriggerRef.current?.focus();
                                  sortAction?.onOpen();
                                }}
                              >
                                <ArrowDownUp size={16} aria-hidden="true" />
                                <span className="zb-menu__label zb-grid__view-settings-label">
                                  Sort
                                </span>
                                <span className="zb-grid__view-settings-value">
                                  {viewSettings.sortSummary ?? "Sort summary unavailable"}
                                </span>
                                <ChevronRight size={14} aria-hidden="true" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                role="menuitem"
                                tabIndex={-1}
                                className="zb-menu__item zb-grid__view-settings-item"
                                onClick={() => setViewSettingsPage("main")}
                              >
                                <ArrowLeft size={16} aria-hidden="true" />
                                <span className="zb-menu__label zb-grid__view-settings-label">
                                  View settings
                                </span>
                              </button>

                              <div role="separator" className="zb-grid__view-settings-divider" />

                              {(["comfortable", "regular", "compact"] as const).map((option) => (
                                <button
                                  key={option}
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={density === option}
                                  tabIndex={-1}
                                  className="zb-menu__item zb-grid__view-settings-item"
                                  disabled={!viewSettings.onDensityChange}
                                  onClick={() => {
                                    setViewSettingsOpen(false);
                                    setViewSettingsPage("main");
                                    viewSettingsTriggerRef.current?.focus();
                                    viewSettings.onDensityChange?.(option);
                                  }}
                                >
                                  <span>
                                    {density === option ? (
                                      <Check size={16} aria-hidden="true" />
                                    ) : null}
                                  </span>
                                  <span className="zb-menu__label zb-grid__view-settings-label">
                                    {option.charAt(0).toUpperCase() + option.slice(1)}
                                  </span>
                                </button>
                              ))}

                              {!viewSettings.onDensityChange && viewSettings.onToggleDensity ? (
                                <button
                                  type="button"
                                  role="menuitem"
                                  tabIndex={-1}
                                  className="zb-menu__item zb-grid__view-settings-item"
                                  onClick={() => {
                                    setViewSettingsOpen(false);
                                    setViewSettingsPage("main");
                                    viewSettingsTriggerRef.current?.focus();
                                    viewSettings.onToggleDensity?.();
                                  }}
                                >
                                  <List size={16} aria-hidden="true" />
                                  <span className="zb-menu__label zb-grid__view-settings-label">
                                    Toggle density
                                  </span>
                                </button>
                              ) : null}
                            </>
                          )}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {showStandaloneManageColumns ? (
                  <div className="zb-grid__toolbar-actions">
                    <button
                      ref={manageColumnsTriggerRef}
                      type="button"
                      className="zb-grid__manage-columns-trigger"
                      aria-keyshortcuts="Shift+C"
                      data-grid-tooltip="Manage columns"
                      data-grid-tooltip-shortcut="Shift+C"
                      aria-haspopup="dialog"
                      aria-expanded={manageColumnsOpen}
                      onClick={() => setManageColumnsOpen(true)}
                    >
                      <Layers size={16} strokeWidth={1.8} />
                      <span>Manage columns</span>
                      {hiddenManageColumnCount > 0 ? (
                        <span className="zb-grid__manage-columns-count">
                          {hiddenManageColumnCount}
                        </span>
                      ) : null}
                    </button>
                  </div>
                ) : null}

                {showCriteriaAction && criteriaVisibility != null ? (
                  <button
                    ref={criteriaTriggerRef}
                    type="button"
                    data-grid-toolbar-focus="criteria"
                    className="zb-grid__toolbar-action"
                    aria-label={criteriaVisibility.visible ? "Hide criteria" : "Show criteria"}
                    disabled={criteriaVisibility.disabled}
                    data-grid-tooltip={
                      criteriaVisibility.disabled
                        ? (criteriaVisibility.disabledReason ?? "Criteria visibility unavailable")
                        : criteriaVisibility.visible
                          ? "Hide criteria"
                          : "Show criteria"
                    }
                    onClick={() =>
                      criteriaVisibility.onVisibilityChange(!criteriaVisibility.visible)
                    }
                  >
                    {criteriaVisibility.visible ? (
                      <PanelTopClose size={16} aria-hidden="true" />
                    ) : (
                      <PanelTopOpen size={16} aria-hidden="true" />
                    )}
                  </button>
                ) : null}
                {hasMoreActions ? (
                  <div ref={moreActionsContainerRef} className="zb-grid__more-actions">
                    <button
                      ref={handleMoreActionsTriggerRef}
                      type="button"
                      data-grid-toolbar-focus="more-actions"
                      className="zb-grid__toolbar-action"
                      aria-label="More actions"
                      aria-haspopup="menu"
                      aria-expanded={moreActionsOpen}
                      aria-controls={moreActionsOpen ? moreActionsMenuId : undefined}
                      data-grid-tooltip="More actions"
                      onClick={() => {
                        lastOverflowActionRef.current = null;
                        setMoreActionsOpen((current) => !current);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "ArrowDown") {
                          event.preventDefault();
                          lastOverflowActionRef.current = null;
                          setMoreActionsOpen(true);
                        }
                      }}
                    >
                      <Ellipsis size={16} aria-hidden="true" />
                    </button>

                    {moreActionsOpen ? (
                      <div
                        ref={moreActionsMenuRef}
                        id={moreActionsMenuId}
                        className="zb-menu zb-menu--anchored zb-grid__more-actions-menu"
                        role="menu"
                        aria-label="More actions"
                        aria-orientation="vertical"
                        tabIndex={-1}
                        onKeyDown={handleMoreActionsKeyDown}
                        onBlur={(event) => {
                          if (
                            event.relatedTarget &&
                            !event.currentTarget.contains(event.relatedTarget) &&
                            event.relatedTarget !== moreActionsTriggerRef.current
                          ) {
                            setMoreActionsOpen(false);
                          }
                        }}
                      >
                        <div className="zb-menu__list">
                          {moveFullScreenToMore ? (
                            <button
                              type="button"
                              data-grid-toolbar-focus="fullscreen"
                              role="menuitem"
                              tabIndex={-1}
                              className="zb-menu__item"
                              onClick={() => {
                                closeMoreActions(true);
                                setIsFullScreen((current) => !current);
                              }}
                            >
                              {fullScreenActive ? (
                                <Minimize2 size={16} aria-hidden="true" />
                              ) : (
                                <Maximize2 size={16} aria-hidden="true" />
                              )}

                              <span className="zb-menu__label">
                                {fullScreenActive ? "Exit full screen" : "Full screen"}
                              </span>
                            </button>
                          ) : null}

                          {moveCriteriaToMore && criteriaVisibility != null ? (
                            <button
                              type="button"
                              data-grid-toolbar-focus="criteria"
                              role="menuitem"
                              tabIndex={-1}
                              className="zb-menu__item"
                              disabled={criteriaVisibility.disabled}
                              title={criteriaVisibility.disabledReason}
                              onClick={() => {
                                closeMoreActions(true);

                                criteriaVisibility.onVisibilityChange(!criteriaVisibility.visible);
                              }}
                            >
                              {criteriaVisibility.visible ? (
                                <PanelTopClose size={16} aria-hidden="true" />
                              ) : (
                                <PanelTopOpen size={16} aria-hidden="true" />
                              )}

                              <span className="zb-menu__label">
                                {criteriaVisibility.visible ? "Hide criteria" : "Show criteria"}
                              </span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {toolbar != null ? <div className="zb-grid__toolbar">{toolbar}</div> : null}
          {effectiveCriteriaVisible ? <div className="zb-grid__criteria">{criteria}</div> : null}
          {filterPanel != null ? <div className="zb-grid__filter-panel">{filterPanel}</div> : null}
        </div>
      ) : null}

      {coveragePlacement === "criteria" ? (
        <p className="zb-grid__criteria-coverage" id={criteriaCoverageId}>
          {describeGridCoverage(displayedCoverage)}
        </p>
      ) : null}

      {/*
        One strip above the header, with two things that can occupy it.

        Held arrivals and the selection bar were separate conditional blocks,
        and the second one appearing on the first click pushed every row down
        by its own height — under a pointer that was mid-checkbox, so the next
        click landed on the wrong client. That is the exact error a worklist
        cannot make.

        So both are always laid out, stacked in a single grid cell. The slot is
        as tall as the taller of the two whatever is showing, and swapping
        between them moves nothing. The inactive one is `visibility: hidden`,
        which keeps its box, keeps it out of the accessibility tree, and stops
        its live region announcing; `inert` keeps its buttons off the tab ring.

        The reserved height is the cost, and it is paid once at load rather
        than on every click.
      */}
      {stripVisible ? (
        <div className="zb-grid__strip">
          {arrivals ? (
            <div className="zb-grid__held" data-zb-on={bulkVisible ? "false" : "true"}>
              <p className="zb-grid__heldline" aria-live="polite">
                {heldLine}
              </p>
              {onAdmitArrivals ? (
                <button
                  type="button"
                  className="zb-grid__admit"
                  onClick={() => onAdmitArrivals(arrivals)}
                >
                  Let them in
                </button>
              ) : null}
            </div>
          ) : null}

          {/*
            A region rather than a toolbar, with the count in a polite live
            region: a screen-reader user selecting rows one at a time otherwise
            learns only that a checkbox changed, never that a bar of verbs has
            appeared above them.
          */}
          {selectable && bulkActions ? (
            <div
              className="zb-grid__bulk"
              role="region"
              aria-label="Selection actions"
              data-zb-on={bulkVisible ? "true" : "false"}
              inert={!bulkVisible}
            >
              <p className="zb-grid__bulkcount" aria-live="polite">
                {describeGridSelection(selectedRows.length)}
              </p>
              <button
                type="button"
                className="zb-grid__bulkclear"
                onClick={() => onSelectionChange?.([])}
              >
                Clear
              </button>
              <div className="zb-grid__bulkactions">{bulkActions(selectedRows)}</div>
            </div>
          ) : null}
        </div>
      ) : null}

      <div
        className="zb-grid__scroll"
        id={hasSavedViews ? savedViewPanelId : undefined}
        role={hasSavedViews ? "tabpanel" : undefined}
        aria-label={hasSavedViews ? selectedSavedView?.label : undefined}
        ref={scrollRef}
        onScroll={onScroll}
        style={maxHeight ? { maxBlockSize: maxHeight } : undefined}
      >
        <table
          className="zb-grid__table"
          role="grid"
          {...labelling}
          aria-describedby={coveragePlacement === "criteria" ? criteriaCoverageId : undefined}
          /* Against the cohort, not the page. A reader on row 3 of 24 in a
             cohort of 1,438 is told exactly that; -1 is ARIA's "the total is
             not known", which is the honest value when the source will not
             say. */
          aria-rowcount={displayedCoverage.total === "unknown" ? -1 : displayedCoverage.total + 1}
          aria-busy={hasSearchQuery && searchPending ? true : undefined}
          aria-colcount={visibleColumns.length + (selectable ? 1 : 0)}
          aria-multiselectable={selectable ? true : undefined}
          onKeyDown={onKeyDown}
        >
          <caption className="zb-grid__caption">{caption}</caption>

          <thead role="rowgroup">
            <tr role="row" aria-rowindex={1} ref={headRef} className="zb-grid__headrow">
              {/*
                Select-all covers the page, not the cohort.
                
                A checkbox that silently meant 312 rows nobody has looked at is
                how a bulk action reaches a chart by accident. `aria-label` says
                which, and selecting beyond the page is left to the host as a
                second, explicit act with its own sentence.
              */}
              {selectable ? (
                <th
                  scope="col"
                  className={cn(
                    "zb-grid__th zb-grid__th--select",
                    (columnPinning !== undefined || pinnedCount > 0) && "zb-grid__pin",
                  )}
                  style={pinStyle(0)}
                >
                  <label className="zb-grid__hit">
                    <input
                      type="checkbox"
                      className="zb-grid__check"
                      checked={selectState === "all"}
                      ref={(node) => {
                        if (node) node.indeterminate = selectState === "some";
                      }}
                      aria-label={`Select all ${keys.length} rows on this page`}
                      onChange={() => onSelectionChange?.(toggleAllGridSelection(selected, keys))}
                    />
                  </label>
                </th>
              ) : null}
              {visibleColumns.map((column, index) => {
                const active = sort?.key === column.key;
                const mark = marks.get(column.key);
                const tab = cursor.row === HEADER_ROW && cursor.column === index ? 0 : -1;
                const sortable = column.sortable !== false && Boolean(column.value);
                const committedRank = sortRankByKey.get(column.key);

                return (
                  <th
                    key={column.key}
                    role="columnheader"
                    scope="col"
                    aria-colindex={index + 1}
                    aria-sort={
                      active ? (sort?.direction ?? undefined) : sortable ? "none" : undefined
                    }
                    className={cn(
                      "zb-grid__th",
                      ALIGN_CLASS[defaultAlign(column)].th,
                      active && "zb-grid__th--sorted",
                      isColumnPinned(column, index) && "zb-grid__pin",
                      column.key === leftPinEdgeKey && "zb-grid__pin--edge",
                      column.key === rightPinEdgeKey && "zb-grid__pin--edge--right",
                    )}
                    style={{
                      ...(column.width ? { width: column.width } : null),
                      ...columnPinStyle(column, index),
                    }}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      if (sortMenuOpenedByKeyboard.current) return;
                      const trigger =
                        event.currentTarget.querySelector<HTMLButtonElement>(".zb-grid__sort") ??
                        event.currentTarget;

                      openSortMenu(column.key, trigger, event.clientX, event.clientY);
                    }}
                    onClick={(event) => {
                      const target = event.target as HTMLElement;

                      if (
                        target.closest(".zb-grid__sort") ||
                        target.closest("[data-zb-grid-resize]")
                      ) {
                        return;
                      }

                      const rect = event.currentTarget.getBoundingClientRect();
                      openSortMenu(column.key, event.currentTarget, rect.left, rect.bottom);
                    }}
                    onKeyDown={(event) => {
                      if ((event.shiftKey && event.key === "F10") || event.key === "ContextMenu") {
                        event.preventDefault();

                        const rect = event.currentTarget.getBoundingClientRect();

                        const trigger =
                          event.currentTarget.querySelector<HTMLButtonElement>(".zb-grid__sort") ??
                          event.currentTarget;

                        openSortMenu(column.key, trigger, rect.left, rect.bottom, true);
                      }
                    }}
                  >
                    <div className="zb-grid__header-content">
                      {sortable ? (
                        <>
                          {defaultAlign(column) === "end" ? (
                            <button
                              type="button"
                              data-zb-cell=""
                              data-zb-col={index}
                              tabIndex={tab}
                              className="zb-grid__sort"
                              aria-label="Sort"
                              title="Sort"
                              onClick={() => {
                                place({ row: HEADER_ROW, column: index });
                                applySort(column);
                              }}
                            >
                              <span aria-hidden="true" className="zb-grid__sort-icon">
                                {active ? (sort?.direction === "ascending" ? "↑" : "↓") : "↕"}
                              </span>
                            </button>
                          ) : null}

                          <span className="zb-grid__label">
                            <span
                              className="zb-grid__label-text"
                              data-zb-grid-label={column.key}
                              title={truncatedHeaders.has(column.key) ? column.header : undefined}
                            >
                              {column.header}
                            </span>

                            {committedRank ? (
                              <sup
                                className="zb-grid__sort-rank"
                                aria-label={`Sort rank ${committedRank.rank}, ${committedRank.direction}`}
                                title={`Sort rank ${committedRank.rank}`}
                              >
                                {committedRank.rank}
                              </sup>
                            ) : null}

                            {mark ? <sup className="zb-grid__mark">{mark}</sup> : null}
                          </span>

                          {defaultAlign(column) === "start" ? (
                            <button
                              type="button"
                              data-zb-cell=""
                              data-zb-col={index}
                              tabIndex={tab}
                              className="zb-grid__sort"
                              aria-label="Sort"
                              title="Sort"
                              onClick={() => {
                                place({ row: HEADER_ROW, column: index });
                                applySort(column);
                              }}
                            >
                              <span aria-hidden="true" className="zb-grid__sort-icon">
                                {active ? (sort?.direction === "ascending" ? "↑" : "↓") : "↕"}
                              </span>
                            </button>
                          ) : null}
                        </>
                      ) : (
                        <span
                          data-zb-cell=""
                          data-zb-col={index}
                          tabIndex={tab}
                          className="zb-grid__static"
                        >
                          <span className="zb-grid__static-label">{column.header}</span>
                          {mark ? <sup className="zb-grid__mark">{mark}</sup> : null}
                        </span>
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody role="rowgroup" ref={bodyRef}>
            {/*
              Nothing matched.

              One row spanning the table, inside the grid rather than replacing
              it, so the headers stay on screen — a reader who filtered their
              way to nothing usually wants to undo a sort or a column, and
              swapping the whole table for a panel takes those controls away
              at the exact moment they are needed.
            */}
            {ordered.length === 0 ? (
              <tr role="row" aria-rowindex={2}>
                <td
                  className="zb-grid__emptycell"
                  colSpan={visibleColumns.length + (selectable ? 1 : 0)}
                >
                  {resolvedEmpty !== undefined && resolvedEmpty !== null ? (
                    <div
                      className="zb-grid__emptycontent"
                      role={
                        React.isValidElement(resolvedEmpty) &&
                        (resolvedEmpty.props as { role?: string }).role
                          ? undefined
                          : "status"
                      }
                    >
                      {resolvedEmpty}
                    </div>
                  ) : (
                    <p className="zb-grid__empty" role="status">
                      No {coverage.noun ?? "rows"} match.
                    </p>
                  )}
                </td>
              </tr>
            ) : null}
            {resolvedBodyStatus !== undefined && resolvedBodyStatus !== null ? (
              <tr role="row">
                <td
                  className="zb-grid__emptycell"
                  colSpan={visibleColumns.length + (selectable ? 1 : 0)}
                >
                  <div className="zb-grid__emptycontent">{resolvedBodyStatus}</div>
                </td>
              </tr>
            ) : null}
            {ordered.map((row, rowIndex) => {
              const key = keys[rowIndex] ?? String(rowIndex);
              const current = cursor.row === rowIndex;
              return (
                <tr
                  key={key}
                  role="row"
                  /* +2: ARIA rows are 1-based and the header is row 1. A
                     reader is on "row 4 of 1,439" in the grid's terms, which
                     is what a screen reader reads out. */
                  aria-rowindex={rowIndex + 2}
                  data-zb-row={rowIndex}
                  aria-selected={selectable ? selected.includes(key) : undefined}
                  className={cn(
                    "zb-grid__tr",
                    current && "zb-grid__tr--current",
                    selectable && selected.includes(key) && "zb-grid__tr--selected",
                  )}
                >
                  {selectable ? (
                    <td
                      role="gridcell"
                      className={cn("zb-grid__td zb-grid__td--select", "zb-grid__pin")}
                      style={pinStyle(0)}
                    >
                      <label className="zb-grid__hit">
                        <input
                          type="checkbox"
                          className="zb-grid__check"
                          checked={selected.includes(key)}
                          aria-label={
                            identify
                              ? `Select ${identify(row).primary}`
                              : `Select row ${rowIndex + 1}`
                          }
                          onChange={() => onSelectionChange?.(toggleGridSelection(selected, key))}
                        />
                      </label>
                    </td>
                  ) : null}
                  {visibleColumns.map((column, index) => {
                    const value = column.value(row);
                    const tab = current && cursor.column === index ? 0 : -1;
                    return (
                      <td
                        key={column.key}
                        role="gridcell"
                        aria-colindex={index + 1}
                        data-zb-cell=""
                        data-zb-col={index}
                        tabIndex={tab}
                        onFocus={() => setCursorKey({ row: key, column: column.key })}
                        onClick={() => place({ row: rowIndex, column: index })}
                        className={cn(
                          "zb-grid__td",
                          ALIGN_CLASS[defaultAlign(column)].td,
                          column.kind && KIND_CLASS[column.kind],
                          isColumnPinned(column, index) && "zb-grid__pin",
                          column.key === leftPinEdgeKey && "zb-grid__pin--edge",
                          column.key === rightPinEdgeKey && "zb-grid__pin--edge--right",
                        )}
                        style={columnPinStyle(column, index)}
                      >
                        <Cell value={value} marks={marks}>
                          {column.cell?.(row)}
                        </Cell>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        {/*
          The sentinel, and what it says while it waits.

          Inside the scroll container and after the table, because that is the
          only place a browser can tell you the reader has reached the end.
          `role="status"` rather than a spinner: "Loading more clients…" is a
          sentence a screen reader announces, and a spinner is not.

          Not drawn over an empty list: "All 0 clients loaded" is a sentence
          about nothing, and the empty row is already saying the true thing in
          the one live region this table should have.
        */}
        {onReachEnd && ordered.length > 0 ? (
          <div className="zb-grid__more" ref={sentinelRef}>
            <p className="zb-grid__moreline" role="status">
              {describeGridLoaded(
                coverage,
                loadingMore ? "loading" : exhausted ? "exhausted" : "idle",
              )}
            </p>
          </div>
        ) : null}
      </div>

      {/*
        The bottom of the ledger.

        The identity line first, because it is the safety control: it names the
        row the reader is on, where they are about to act, rather than leaving
        the identifier at the top of a screen they read four minutes ago.
      */}
      {/*
        Nothing to say, nothing drawn.

        The foot carries a 2px rule, and an empty one is a closing line under a
        table with no reason for it — which reads as a rendering fault rather
        than as restraint. A grid with no derived column, no absences and no
        `identify` genuinely has no foot.
      */}
      {footVisible ? (
        <footer className="zb-grid__foot">
          {/*
          Rendered whenever `identify` is supplied, selected or not.

          The empty case has a line of its own rather than nothing at all: a
          footer that appears on the first click moves every row above it by
          its own height, under a pointer that is already travelling. The
          layout has to be the same before and after the reader arrives.
        */}
          {identity ? (
            <p className="zb-grid__reading">
              <span className="zb-grid__readinglabel">Reading</span>
              <span className="zb-grid__readingline">
                {describeGridIdentity(identity, { row: cursor.row + 1, of: coverage.total })}
              </span>
            </p>
          ) : null}

          {/*
          Sorting by a derived column is announced here and cited rather than
          restated.

          The derivation is already footnote 1 — a property of the column, true
          whether or not anybody sorted — so printing the whole sentence again
          gave a reader the same model, version and population twice on one
          page and left the header's marker pointing at the duplicate. A report
          cites its own note; so does this.
        */}
          {sortColumn?.derived ? (
            <p className="zb-grid__sorted">
              Sorted by a prediction — see note {marks.get(sortColumn.key) ?? 1}.
            </p>
          ) : null}

          {notes.length ? (
            <ol className="zb-grid__notes">
              {notes.map((text, index) => (
                <li key={text} className="zb-grid__noteitem">
                  <span className="zb-grid__notemark" aria-hidden="true">
                    {index + 1}
                  </span>
                  <span>{text}</span>
                </li>
              ))}
            </ol>
          ) : null}
        </footer>
      ) : null}

      {sortMenu
        ? createPortal(
            <div
              ref={sortMenuRef}
              className="zb-menu zb-menu--anchored"
              role="menu"
              tabIndex={-1}
              aria-label="Column actions"
              aria-orientation="vertical"
              onKeyDown={handleSortMenuKeyDown}
              style={{
                position: "fixed",
                left: sortMenu.x,
                top: sortMenu.y,
              }}
            >
              <div className="zb-menu__list">
                {canFilter && (
                  <button
                    type="button"
                    role="menuitem"
                    className="zb-menu__item"
                    onClick={() => {
                      if (!menuColumn) return;
                      closeSortMenu(false);
                      onFilterColumn?.(menuColumn.key);
                    }}
                  >
                    <span className="zb-menu__icon" aria-hidden="true">
                      <Filter size={16} strokeWidth={1.8} />
                    </span>
                    <span className="zb-menu__label">Filter</span>
                    <span className="zb-menu__shortcut" />
                  </button>
                )}

                {canGroup && (
                  <button
                    type="button"
                    role="menuitem"
                    data-submenu="group"
                    aria-haspopup="menu"
                    aria-expanded={activeSubmenu?.type === "group"}
                    className="zb-menu__item"
                    onClick={(event) => openSubmenu("group", event.currentTarget)}
                  >
                    <Layers size={16} strokeWidth={1.8} />
                    <span className="zb-menu__label">Group</span>
                    <span className="zb-menu__chevron" aria-hidden="true">
                      <ChevronRight size={16} strokeWidth={2} />
                    </span>
                  </button>
                )}

                {canSort && (
                  <button
                    type="button"
                    role="menuitem"
                    data-submenu="sort"
                    aria-haspopup="menu"
                    aria-expanded={activeSubmenu?.type === "sort"}
                    className="zb-menu__item"
                    onClick={(event) => openSubmenu("sort", event.currentTarget)}
                  >
                    <ArrowDownUp size={16} strokeWidth={1.8} />
                    <span className="zb-menu__label">Sort</span>
                    <span className="zb-menu__chevron" aria-hidden="true">
                      <ChevronRight size={16} strokeWidth={2} />
                    </span>
                  </button>
                )}

                {canPin && (
                  <button
                    type="button"
                    role="menuitem"
                    data-submenu="pin"
                    aria-haspopup="menu"
                    aria-expanded={activeSubmenu?.type === "pin"}
                    className="zb-menu__item"
                    onClick={(event) => openSubmenu("pin", event.currentTarget)}
                  >
                    <Pin size={16} strokeWidth={1.8} />
                    <span className="zb-menu__label">Pin column</span>
                    <span className="zb-menu__chevron" aria-hidden="true">
                      <ChevronRight size={16} strokeWidth={2} />
                    </span>
                  </button>
                )}

                {canHide && <div className="zb-menu__separator" role="separator" />}

                <button type="button" role="menuitem" className="zb-menu__item">
                  <RotateCcw size={16} strokeWidth={1.8} />
                  <span className="zb-menu__label">Reset column width</span>
                  <span className="zb-menu__shortcut" />
                </button>

                {canHide && (
                  <button
                    type="button"
                    role="menuitem"
                    className="zb-menu__item"
                    onClick={() => {
                      if (!menuColumn || !menuColumn.hideable || visibleColumns.length <= 1) {
                        return;
                      }

                      if (cursorKey.column === menuColumn.key) {
                        wantsFocus.current = true;
                      }

                      setHiddenColumnKeys((current) => {
                        const next = new Set(current);
                        next.add(menuColumn.key);
                        return next;
                      });
                    }}
                  >
                    <EyeOff size={16} strokeWidth={1.8} />
                    <span className="zb-menu__label">Hide column</span>
                    <span className="zb-menu__shortcut" />
                  </button>
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
      {activeSubmenu && menuColumn
        ? createPortal(
            <div
              ref={sortSubmenuRef}
              className="zb-menu zb-menu--sub"
              role="menu"
              tabIndex={-1}
              onKeyDown={handleSortMenuKeyDown}
              aria-label={`${activeSubmenu.type} options`}
              aria-orientation="vertical"
              style={{
                position: "fixed",
                left: activeSubmenu.x,
                top: activeSubmenu.y,
              }}
            >
              <div className="zb-menu__list">
                {activeSubmenu.type === "sort" && canSort && (
                  <>
                    <button
                      type="button"
                      className="zb-menu__item"
                      role="menuitem"
                      onClick={() => setMenuSortDirection("ascending")}
                    >
                      <span className="zb-menu__icon" aria-hidden="true">
                        <ArrowUp size={16} strokeWidth={1.8} />
                      </span>
                      <span className="zb-menu__label">Low to high</span>
                      <span className="zb-menu__shortcut">
                        {menuSortDirection === "ascending" ? "✓" : ""}
                      </span>
                    </button>

                    <button
                      type="button"
                      className="zb-menu__item"
                      role="menuitem"
                      onClick={() => setMenuSortDirection("descending")}
                    >
                      <span className="zb-menu__icon" aria-hidden="true">
                        <ArrowDown size={16} strokeWidth={1.8} />
                      </span>
                      <span className="zb-menu__label">High to low</span>
                      <span className="zb-menu__shortcut">
                        {menuSortDirection === "descending" ? "✓" : ""}
                      </span>
                    </button>
                    {canClearSort && (
                      <>
                        <div className="zb-menu__separator" role="separator" />

                        <button
                          type="button"
                          className="zb-menu__item"
                          role="menuitem"
                          onClick={clearMenuSort}
                        >
                          <span className="zb-menu__icon" aria-hidden="true">
                            <X size={16} strokeWidth={1.8} />
                          </span>
                          <span className="zb-menu__label">Clear sort</span>
                          <span className="zb-menu__shortcut" />
                        </button>
                      </>
                    )}
                  </>
                )}
                {activeSubmenu.type === "group" && canGroup && (
                  <>
                    <button
                      type="button"
                      className="zb-menu__item"
                      role="menuitemradio"
                      aria-checked={
                        group?.key === menuColumn?.key && group.direction === "ascending"
                      }
                      onClick={() => {
                        if (menuColumn) {
                          onGroupChange?.({ key: menuColumn.key, direction: "ascending" });
                        }
                      }}
                    >
                      <span className="zb-menu__icon" aria-hidden="true">
                        <ArrowDown size={16} strokeWidth={1.8} />
                      </span>
                      <span className="zb-menu__label">A to Z</span>
                      <span className="zb-menu__shortcut">
                        {group?.key === menuColumn?.key && group.direction === "ascending"
                          ? "✓"
                          : ""}
                      </span>
                    </button>

                    <button
                      type="button"
                      className="zb-menu__item"
                      role="menuitemradio"
                      aria-checked={
                        group?.key === menuColumn?.key && group.direction === "descending"
                      }
                      onClick={() => {
                        if (menuColumn) {
                          onGroupChange?.({ key: menuColumn.key, direction: "descending" });
                        }
                      }}
                    >
                      <span className="zb-menu__icon" aria-hidden="true">
                        <ArrowUp size={16} strokeWidth={1.8} />
                      </span>
                      <span className="zb-menu__label">Z to A</span>
                      <span className="zb-menu__shortcut">
                        {group?.key === menuColumn?.key && group.direction === "descending"
                          ? "✓"
                          : ""}
                      </span>
                    </button>

                    {canClearGroup && (
                      <>
                        <div className="zb-menu__separator" role="separator" />
                        <button
                          type="button"
                          className="zb-menu__item"
                          role="menuitem"
                          onClick={() => onGroupChange?.(null)}
                        >
                          <span className="zb-menu__icon" aria-hidden="true">
                            <X size={16} strokeWidth={1.8} />
                          </span>
                          <span className="zb-menu__label">Clear group</span>
                          <span className="zb-menu__shortcut" />
                        </button>
                      </>
                    )}
                  </>
                )}
                {activeSubmenu.type === "pin" && canPin && (
                  <>
                    <button
                      type="button"
                      className="zb-menu__item"
                      role="menuitemradio"
                      aria-checked={currentPin === "left"}
                      onClick={() => {
                        if (menuColumn) {
                          onColumnPinningChange?.({
                            ...columnPinning,
                            [menuColumn.key]: "left",
                          });
                        }
                      }}
                    >
                      <span className="zb-menu__icon" aria-hidden="true">
                        <ArrowLeft size={16} strokeWidth={1.8} />
                      </span>
                      <span className="zb-menu__label">Pin left</span>
                      <span className="zb-menu__shortcut">{currentPin === "left" ? "✓" : ""}</span>
                    </button>

                    <button
                      type="button"
                      className="zb-menu__item"
                      role="menuitemradio"
                      aria-checked={currentPin === "right"}
                      onClick={() => {
                        if (menuColumn) {
                          onColumnPinningChange?.({
                            ...columnPinning,
                            [menuColumn.key]: "right",
                          });
                        }
                      }}
                    >
                      <span className="zb-menu__icon" aria-hidden="true">
                        <ArrowRight size={16} strokeWidth={1.8} />
                      </span>
                      <span className="zb-menu__label">Pin right</span>
                      <span className="zb-menu__shortcut">{currentPin === "right" ? "✓" : ""}</span>
                    </button>

                    <div className="zb-menu__separator" role="separator" />

                    <button
                      type="button"
                      className="zb-menu__item"
                      role="menuitem"
                      onClick={() => {
                        if (menuColumn) {
                          const nextPinning = { ...columnPinning };
                          delete nextPinning[menuColumn.key];
                          onColumnPinningChange?.(nextPinning);
                        }
                      }}
                    >
                      <span className="zb-menu__icon" aria-hidden="true">
                        <PinOff size={16} strokeWidth={1.8} />
                      </span>
                      <span className="zb-menu__label">Unpin column</span>
                      <span className="zb-menu__shortcut" />
                    </button>
                  </>
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
      <dialog
        ref={manageColumnsDialogRef}
        className="zb-grid__manage-columns-dialog"
        aria-modal="true"
        aria-label="Manage columns"
        onKeyDown={handleManageColumnsKeyDown}
        onCancel={(event) => {
          event.preventDefault();
          closeManageColumns();
        }}
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) {
            closeManageColumns();
          }
        }}
      >
        {manageColumnsOpen ? (
          <div className="zb-grid__manage-columns-content">
            <header className="zb-grid__manage-columns-header">
              <h2>Manage columns</h2>

              <button
                type="button"
                className="zb-grid__manage-columns-close"
                aria-label="Close manage columns"
                onClick={closeManageColumns}
              >
                <X size={18} strokeWidth={1.8} />
              </button>
            </header>

            <div className="zb-grid__manage-columns-search">
              <Search size={16} strokeWidth={1.8} aria-hidden="true" />

              <input
                ref={manageColumnsSearchRef}
                type="search"
                aria-label="Search columns"
                placeholder="Search columns"
                value={columnSearch}
                onChange={(event) => setColumnSearch(event.target.value)}
              />
            </div>

            <div className="zb-grid__manage-columns-body">
              <section className="zb-grid__manage-columns-group">
                <div className="zb-grid__manage-columns-group-heading">
                  <h3>Visible columns</h3>
                  <span>{visibleManageColumns.length}</span>
                </div>

                {visibleManageColumns.length > 0 ? (
                  visibleManageColumns.map((column) => (
                    <label key={column.key} className="zb-grid__manage-columns-option">
                      <input
                        type="checkbox"
                        data-manage-column-key={column.key}
                        checked
                        disabled={visibleColumns.length <= 1}
                        onChange={() => toggleManageColumn(column)}
                      />

                      <span>{column.header}</span>
                    </label>
                  ))
                ) : (
                  <p className="zb-grid__manage-columns-empty">No matching visible columns</p>
                )}
              </section>

              <section className="zb-grid__manage-columns-group">
                <div className="zb-grid__manage-columns-group-heading">
                  <h3>Hidden columns</h3>
                  <span>{hiddenManageColumns.length}</span>
                </div>

                {hiddenManageColumns.length > 0 ? (
                  hiddenManageColumns.map((column) => (
                    <label key={column.key} className="zb-grid__manage-columns-option">
                      <input
                        type="checkbox"
                        data-manage-column-key={column.key}
                        checked={false}
                        onChange={() => toggleManageColumn(column)}
                      />

                      <span>{column.header}</span>
                    </label>
                  ))
                ) : (
                  <p className="zb-grid__manage-columns-empty">No matching hidden columns</p>
                )}
              </section>
            </div>

            <footer className="zb-grid__manage-columns-footer">
              <span aria-live="polite">{hiddenManageColumnCount} hidden</span>

              <button
                type="button"
                className="zb-grid__manage-columns-restore"
                disabled={hiddenManageColumnCount === 0}
                onClick={() => {
                  setHiddenColumnKeys((current) => {
                    const next = new Set(current);

                    for (const column of columns) {
                      next.delete(column.key);
                    }

                    return next;
                  });

                  manageColumnsSearchRef.current?.focus();
                }}
              >
                <RotateCcw size={14} strokeWidth={1.8} />
                Restore all
              </button>
            </footer>
          </div>
        ) : null}
      </dialog>
      {toolbarTooltip.content}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Toolbar tooltip controller                                         */
/* ------------------------------------------------------------------ */

type GridToolbarTooltip = {
  trigger: HTMLElement;
  label: string;
  shortcut?: string;
  summary?: DataGridSavedViewSummary;
};

function readGridToolbarTooltip(trigger: HTMLElement): GridToolbarTooltip | null {
  const label = trigger.dataset.gridTooltip;

  if (!label) return null;

  const serializedSummary = trigger.dataset.gridViewSummary;

  let summary: DataGridSavedViewSummary | undefined;

  if (serializedSummary) {
    try {
      summary = JSON.parse(serializedSummary) as DataGridSavedViewSummary;
    } catch {
      // Fall back to the ordinary tooltip if summary data is unavailable.
    }
  }

  return {
    trigger,
    label,
    shortcut: trigger.dataset.gridTooltipShortcut,
    summary,
  };
}

function SavedViewSummaryContent({
  label,
  summary,
  warning,
}: {
  label: string;
  summary: DataGridSavedViewSummary;
  warning?: string;
}) {
  const rows = [
    ["Filters", summary.filters],
    ["Sort", summary.sort],
    ["Group", summary.group],
    ["Columns", summary.columns],
    ["Density", summary.density],
  ] as const;

  return (
    <>
      <div className="zb-grid__view-summary-header">
        <div className="zb-grid__view-summary-title">{label}</div>
        <div className="zb-grid__view-summary-description">{summary.description}</div>
      </div>

      <dl className="zb-grid__view-summary-details">
        {rows.map(([name, value]) => (
          <React.Fragment key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </React.Fragment>
        ))}
      </dl>

      {warning ? <div className="zb-grid__view-summary-warning">{warning}</div> : null}
    </>
  );
}

function useGridToolbarTooltip(blocked: boolean, moreViewsOpen: boolean) {
  const tooltipId = React.useId();

  const [tooltip, setTooltip] = React.useState<GridToolbarTooltip | null>(null);

  const isTriggerAllowed = React.useCallback(
    (trigger: HTMLElement) => {
      if (blocked) return false;

      if (!moreViewsOpen) return true;

      return Boolean(trigger.dataset.gridViewSummary);
    },
    [blocked, moreViewsOpen],
  );

  const tooltipBlocked = blocked || (tooltip !== null && !isTriggerAllowed(tooltip.trigger));

  const tooltipRef = React.useRef<HTMLDivElement>(null);

  const showTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const hideTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const hoveredTriggerRef = React.useRef<HTMLElement | null>(null);
  const focusedTriggerRef = React.useRef<HTMLElement | null>(null);

  const clearShowTimer = React.useCallback(() => {
    if (showTimerRef.current !== null) {
      clearTimeout(showTimerRef.current);
      showTimerRef.current = null;
    }
  }, []);

  const clearHideTimer = React.useCallback(() => {
    if (hideTimerRef.current !== null) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const dismiss = React.useCallback(() => {
    clearShowTimer();
    clearHideTimer();
    setTooltip(null);
  }, [clearShowTimer, clearHideTimer]);

  const scheduleHide = React.useCallback(() => {
    clearShowTimer();
    clearHideTimer();

    hideTimerRef.current = setTimeout(() => {
      hideTimerRef.current = null;
      setTooltip(null);
    }, 150);
  }, [clearShowTimer, clearHideTimer]);

  const findTrigger = (target: EventTarget | null, container: HTMLElement) => {
    if (!(target instanceof Element)) return null;

    const trigger = target.closest<HTMLElement>("[data-grid-tooltip]");

    if (!trigger || !container.contains(trigger)) {
      return null;
    }

    if (trigger.closest("[data-zb-grid]") !== container.closest("[data-zb-grid]")) {
      return null;
    }

    return trigger;
  };

  const show = (trigger: HTMLElement, immediate: boolean) => {
    clearShowTimer();
    clearHideTimer();

    if (!isTriggerAllowed(trigger)) return;

    const nextTooltip = readGridToolbarTooltip(trigger);

    if (!nextTooltip) return;

    if (immediate) {
      setTooltip(nextTooltip);
      return;
    }

    setTooltip(null);

    showTimerRef.current = setTimeout(() => {
      showTimerRef.current = null;

      if (
        !trigger.isConnected ||
        hoveredTriggerRef.current !== trigger ||
        !isTriggerAllowed(trigger)
      ) {
        return;
      }

      const currentTooltip = readGridToolbarTooltip(trigger);

      if (!currentTooltip) return;

      setTooltip(currentTooltip);
    }, 500);
  };

  const handlePointerOver = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType === "touch") return;

    const trigger = findTrigger(event.target, event.currentTarget);

    if (!trigger) return;

    if (hoveredTriggerRef.current === trigger) return;

    hoveredTriggerRef.current = trigger;

    show(trigger, focusedTriggerRef.current === trigger);
  };

  const handlePointerOut = (event: React.PointerEvent<HTMLElement>) => {
    const trigger = findTrigger(event.target, event.currentTarget);

    if (!trigger) return;

    const next = event.relatedTarget;

    if (next instanceof Node && trigger.contains(next)) {
      return;
    }

    if (hoveredTriggerRef.current === trigger) {
      hoveredTriggerRef.current = null;
    }

    clearShowTimer();

    if (focusedTriggerRef.current === trigger) return;

    scheduleHide();
  };

  const handleFocus = (event: React.FocusEvent<HTMLElement>) => {
    const trigger = findTrigger(event.target, event.currentTarget);

    if (!trigger || !trigger.matches(":focus-visible")) {
      return;
    }

    focusedTriggerRef.current = trigger;

    show(trigger, true);
  };

  const handleBlur = (event: React.FocusEvent<HTMLElement>) => {
    const trigger = findTrigger(event.target, event.currentTarget);

    if (!trigger) return;

    const next = event.relatedTarget;

    if (next instanceof Node && trigger.contains(next)) {
      return;
    }

    if (focusedTriggerRef.current === trigger) {
      focusedTriggerRef.current = null;
    }

    if (hoveredTriggerRef.current === trigger) return;

    dismiss();
  };

  React.useEffect(() => {
    hoveredTriggerRef.current = null;
    focusedTriggerRef.current = null;
    dismiss();
  }, [blocked, moreViewsOpen, dismiss]);

  React.useLayoutEffect(() => {
    if (!tooltip) return;

    const { trigger } = tooltip;

    const synchronize = () => {
      if (!trigger.isConnected) {
        hoveredTriggerRef.current = null;
        focusedTriggerRef.current = null;
        dismiss();
        return;
      }

      const nextTooltip = readGridToolbarTooltip(trigger);

      if (!nextTooltip) {
        dismiss();
        return;
      }

      if (
        nextTooltip.label !== tooltip.label ||
        nextTooltip.shortcut !== tooltip.shortcut ||
        JSON.stringify(nextTooltip.summary) !== JSON.stringify(tooltip.summary)
      ) {
        setTooltip(nextTooltip);
      }
    };

    synchronize();

    const grid = trigger.closest("[data-zb-grid]");

    if (!grid || typeof MutationObserver === "undefined") {
      return;
    }

    const observer = new MutationObserver(synchronize);

    observer.observe(grid, {
      childList: true,
      subtree: true,
    });

    observer.observe(trigger, {
      attributes: true,
      attributeFilter: [
        "data-grid-tooltip",
        "data-grid-tooltip-shortcut",
        "data-grid-view-summary",
      ],
    });

    return () => {
      observer.disconnect();
    };
  }, [tooltip, dismiss]);

  React.useEffect(() => {
    return () => {
      clearShowTimer();
      clearHideTimer();
    };
  }, [clearShowTimer, clearHideTimer]);

  React.useLayoutEffect(() => {
    if (!tooltip || tooltipBlocked) return;

    const trigger = tooltip.trigger;
    const element = tooltipRef.current;

    if (!element || !trigger.isConnected) {
      dismiss();
      return;
    }

    const position = () => {
      if (!trigger.isConnected) {
        dismiss();
        return;
      }

      const anchor = trigger.getBoundingClientRect();
      const bounds = element.getBoundingClientRect();

      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;

      const viewportHeight = document.documentElement.clientHeight || window.innerHeight;

      const edge = 8;
      const gap = 4;

      const preferLeftPlacement =
        Boolean(tooltip.summary) && trigger.dataset.gridTooltipPlacement === "left";

      const sideAnchor = preferLeftPlacement
        ? (trigger.closest(".zb-grid__more-views-menu")?.getBoundingClientRect() ?? anchor)
        : anchor;

      const leftOfAnchor = sideAnchor.left - bounds.width - gap;
      const rightOfAnchor = sideAnchor.right + gap;

      const below = anchor.bottom + gap;
      const above = anchor.top - bounds.height - gap;

      let preferredLeft = tooltip.summary
        ? anchor.left
        : anchor.left + (anchor.width - bounds.width) / 2;

      let preferredTop = below + bounds.height <= viewportHeight - edge ? below : above;

      if (preferLeftPlacement) {
        if (leftOfAnchor >= edge) {
          preferredLeft = leftOfAnchor;
          preferredTop = anchor.top;
        } else if (rightOfAnchor + bounds.width <= viewportWidth - edge) {
          preferredLeft = rightOfAnchor;
          preferredTop = anchor.top;
        }
      }

      const left = Math.max(edge, Math.min(preferredLeft, viewportWidth - bounds.width - edge));

      const top = Math.max(edge, Math.min(preferredTop, viewportHeight - bounds.height - edge));

      element.style.left = `${left}px`;
      element.style.top = `${top}px`;
      element.style.visibility = "visible";
    };

    const computed = window.getComputedStyle(trigger);

    element.style.setProperty(
      "--zb-grid-tooltip-bg",
      computed.getPropertyValue("--zb-text").trim() || "#0f172a",
    );

    element.style.setProperty(
      "--zb-grid-tooltip-fg",
      computed.getPropertyValue("--zb-surface").trim() || "#ffffff",
    );

    element.style.setProperty(
      "--zb-grid-tooltip-shadow",
      computed.getPropertyValue("--zb-shadow-md").trim() || "0 4px 12px rgb(0 0 0 / 0.15)",
    );

    element.style.fontFamily = computed.fontFamily;

    if (tooltip.summary) {
      const summaryTokens = [
        ["--zb-grid-summary-bg", "--zb-grid-surface", "#ffffff"],
        ["--zb-grid-summary-fg", "--zb-grid-ink", "#0f172a"],
        ["--zb-grid-summary-muted", "--zb-grid-muted", "#64748b"],
        ["--zb-grid-summary-border", "--zb-grid-rule", "#e2e8f0"],
      ] as const;

      for (const [target, source, fallback] of summaryTokens) {
        element.style.setProperty(target, computed.getPropertyValue(source).trim() || fallback);
      }
    }

    position();

    const previousDescription = trigger.getAttribute("aria-describedby");

    const descriptions = new Set((previousDescription ?? "").split(/\s+/).filter(Boolean));

    descriptions.add(tooltipId);

    trigger.setAttribute("aria-describedby", [...descriptions].join(" "));

    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);

    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(position) : null;

    observer?.observe(trigger);
    observer?.observe(element);

    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);

      observer?.disconnect();

      const remainingDescriptions = (trigger.getAttribute("aria-describedby") ?? "")
        .split(/\s+/)
        .filter((id) => id && id !== tooltipId);

      if (remainingDescriptions.length > 0) {
        trigger.setAttribute("aria-describedby", remainingDescriptions.join(" "));
      } else {
        trigger.removeAttribute("aria-describedby");
      }
    };
  }, [tooltip, tooltipBlocked, tooltipId, dismiss]);

  const content =
    tooltip && !tooltipBlocked && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            className={
              tooltip.summary ? "zb-grid__tooltip zb-grid__view-summary" : "zb-grid__tooltip"
            }
            style={{ visibility: "hidden" }}
            onPointerEnter={clearHideTimer}
            onPointerLeave={() => {
              if (
                focusedTriggerRef.current === tooltip.trigger ||
                hoveredTriggerRef.current === tooltip.trigger
              ) {
                return;
              }

              scheduleHide();
            }}
          >
            {tooltip.summary ? (
              <SavedViewSummaryContent
                label={tooltip.label}
                summary={tooltip.summary}
                warning={tooltip.trigger.getAttribute("aria-description") ?? undefined}
              />
            ) : (
              <>
                <span>{tooltip.label}</span>
                {tooltip.shortcut ? (
                  <>
                    {" "}
                    <span className="zb-grid__tooltip-shortcut">{tooltip.shortcut}</span>
                  </>
                ) : null}
              </>
            )}
          </div>,
          document.body,
        )
      : null;

  return {
    visible: tooltip !== null && !tooltipBlocked,
    dismiss,
    handlePointerOver,
    handlePointerOut,
    handleFocus,
    handleBlur,
    content,
  };
}

/**
 * One cell.
 *
 * Absence is drawn here rather than by the caller's renderer, and that is the
 * point of the split: a caller cannot accidentally render an em dash over a
 * restricted value, because their renderer is never reached for one.
 */
function Cell({
  value,
  marks,
  children,
}: {
  value: GridValue;
  marks: ReadonlyMap<string, number>;
  children?: React.ReactNode;
}) {
  if (isGridAbsent(value)) {
    const label = gridAbsenceLabel(value);
    const mark = marks.get(`absence:“${label}” — ${gridAbsenceDetail(value)}`);
    return (
      <span className="zb-grid__absent" data-zb-absence={value.absent}>
        {label}
        {mark ? <sup className="zb-grid__mark">{mark}</sup> : null}
      </span>
    );
  }

  if (children !== undefined && children !== null) return <>{children}</>;
  return <>{typeof value === "boolean" ? (value ? "Yes" : "No") : String(value)}</>;
}

export type DataGridCriterionKind = "group" | "sort" | "advanced" | "filter";

export interface DataGridCriterion {
  id: string;
  kind: DataGridCriterionKind;
  label: string;
  description?: string;
}

const criterionKinds = ["group", "sort", "advanced", "filter"] as const;
const criterionNames = { group: "Group", sort: "Sort", advanced: "Advanced", filter: "Filters" };
const criterionIcons = { group: Layers, sort: ArrowDownUp, advanced: List, filter: null };

function CriterionLabel({ criterion }: { criterion: DataGridCriterion }) {
  const Icon = criterionIcons[criterion.kind];
  return (
    <>
      {Icon ? <Icon size={14} aria-hidden="true" /> : null}
      <span>{criterion.label}</span>
    </>
  );
}

export interface DataGridCriteriaBarProps {
  criteria: readonly DataGridCriterion[];
  activeId?: string;
  onEdit: (id: string) => void;
  onRemove: (id: string) => void;
  onAddFilter: () => void;
  filterPicker?: React.ReactNode;
  onDismissFilterPicker?: () => void;
  onClearAll: () => void;
}

/** Responsive row of applied criteria. Criterion values and their execution belong to the host. */
export function DataGridCriteriaBar({
  criteria,
  activeId,
  onEdit,
  onRemove,
  onAddFilter,
  filterPicker,
  onDismissFilterPicker,
  onClearAll,
}: DataGridCriteriaBarProps) {
  const rowRef = React.useRef<HTMLDivElement>(null);
  const measureRef = React.useRef<HTMLDivElement>(null);
  const moreRef = React.useRef<HTMLButtonElement>(null);
  const popupRef = React.useRef<HTMLDivElement>(null);
  const addRef = React.useRef<HTMLButtonElement>(null);
  const filterPickerRef = React.useRef<HTMLDivElement>(null);
  const popupId = React.useId();
  const filterPickerId = React.useId();
  const [visibleCount, setVisibleCount] = React.useState(0);
  const [open, setOpen] = React.useState(false);
  const ordered = criterionKinds.flatMap((kind) => criteria.filter((item) => item.kind === kind));
  const dividerAfter = ordered.filter(({ kind }) => kind === "group" || kind === "sort").length;
  const overflow = ordered.slice(visibleCount);
  const popupOpen = open && overflow.length > 0;

  React.useLayoutEffect(() => {
    const row = rowRef.current;
    const measurement = measureRef.current;
    if (!row || !measurement) return;

    const update = () => {
      const available = row.getBoundingClientRect().width;
      const gap = Number.parseFloat(getComputedStyle(row).columnGap) || 0;
      const widths = Array.from(measurement.children, (node) => node.getBoundingClientRect().width);
      const [add = 0, clear = 0, more = 0, divider = 0, ...chips] = widths;
      const actionsWidth = add + (chips.length ? clear + gap : 0);
      const dividerWidth = dividerAfter > 0 ? divider + gap : 0;
      const allWidth = chips.reduce(
        (width, chip) => width + chip + gap,
        actionsWidth + dividerWidth,
      );
      if (allWidth <= available) {
        setVisibleCount(chips.length);
        return;
      }
      let used = actionsWidth + more + gap;
      let count = 0;
      for (const width of chips) {
        const nextWidth = used + width + gap + (count === 0 ? dividerWidth : 0);
        if (nextWidth > available) break;
        used = nextWidth;
        count++;
      }

      setVisibleCount(count);
    };

    update();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(row);
    observer?.observe(measurement);
    Array.from(measurement.children, (child) => observer?.observe(child));
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [dividerAfter, criteria.length]);

  useToolbarPopoverPosition(popupOpen, moreRef, popupRef, "start");
  const pickerOpen = filterPicker != null;
  useToolbarPopoverPosition(pickerOpen, addRef, filterPickerRef, "start");
  React.useLayoutEffect(() => {
    if (pickerOpen) {
      filterPickerRef.current?.querySelector<HTMLElement>("input, button, select")?.focus();
    }
  }, [pickerOpen]);

  React.useEffect(() => {
    if (!popupOpen && !pickerOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (!popupRef.current?.contains(event.target) && !moreRef.current?.contains(event.target)) {
        setOpen(false);
      }
      if (
        pickerOpen &&
        !filterPickerRef.current?.contains(event.target) &&
        !addRef.current?.contains(event.target)
      ) {
        onDismissFilterPicker?.();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [onDismissFilterPicker, pickerOpen, popupOpen]);

  const restoreFocus = (id?: string, remove = false) => {
    requestAnimationFrame(() => {
      const controls = Array.from(
        rowRef.current?.querySelectorAll<HTMLButtonElement>("[data-criterion-edit]") ?? [],
      );
      const next = controls.find((button) => button.dataset.criterionEdit === id);
      (next ?? moreRef.current ?? (remove ? null : controls.at(-1)) ?? addRef.current)?.focus();
    });
  };

  const renderChip = (criterion: DataGridCriterion, inOverflow = false) => (
    <span className="zb-grid__criterion-tag" key={criterion.id}>
      <button
        type="button"
        className="zb-grid__criterion-label"
        data-criterion-edit={criterion.id}
        data-grid-tooltip={criterion.description ?? criterion.label}
        aria-label={`Edit ${criterion.label}`}
        aria-expanded={activeId === criterion.id}
        onClick={() => {
          if (inOverflow) {
            moreRef.current?.focus();
            setOpen(false);
          }
          onEdit(criterion.id);
        }}
      >
        <CriterionLabel criterion={criterion} />
      </button>
      <button
        type="button"
        className="zb-grid__criterion-remove"
        aria-label={`Remove ${criterion.label}`}
        onClick={() => {
          const adjacent =
            ordered[ordered.indexOf(criterion) + 1] ?? ordered[ordered.indexOf(criterion) - 1];
          onRemove(criterion.id);
          if (!inOverflow) restoreFocus(adjacent?.id, true);
          else if (overflow.length === 1) {
            setOpen(false);
            restoreFocus(adjacent?.id, true);
          } else {
            requestAnimationFrame(() => {
              popupRef.current?.querySelector<HTMLButtonElement>("[data-criterion-edit]")?.focus();
            });
          }
        }}
      >
        <X size={14} aria-hidden="true" />
      </button>
    </span>
  );

  const shown = ordered.slice(0, visibleCount);
  const visibleDivider = Math.min(dividerAfter, shown.length);
  return (
    <div
      className="zb-grid__criteria-bar"
      onBlur={(event) => {
        if (
          event.relatedTarget instanceof Node &&
          event.currentTarget.contains(event.relatedTarget)
        )
          return;
        setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || (!popupOpen && !pickerOpen)) return;
        event.preventDefault();
        event.stopPropagation();
        if (pickerOpen) {
          addRef.current?.focus();
          onDismissFilterPicker?.();
        } else {
          moreRef.current?.focus();
          setOpen(false);
        }
      }}
    >
      <div className="zb-grid__criteria-row" ref={rowRef}>
        {shown.slice(0, visibleDivider).map((item) => renderChip(item))}
        {visibleDivider > 0 ? (
          <span className="zb-grid__criteria-divider" aria-hidden="true" />
        ) : null}
        {shown.slice(visibleDivider).map((item) => renderChip(item))}
        {overflow.length > 0 ? (
          <button
            type="button"
            ref={moreRef}
            className="zb-grid__criteria-action zb-grid__criteria-more"
            aria-label={`${overflow.length} more criteria`}
            aria-expanded={popupOpen}
            aria-controls={popupOpen ? popupId : undefined}
            data-grid-criteria-more
            onClick={() => setOpen((current) => !current)}
          >
            +{overflow.length}
          </button>
        ) : null}
        {popupOpen ? (
          <div
            ref={popupRef}
            id={popupId}
            className="zb-grid__criteria-popover"
            role="region"
            aria-label="More criteria"
          >
            {criterionKinds.map((kind) => {
              const items = overflow.filter((item) => item.kind === kind);
              return items.length ? (
                <div key={kind} className="zb-grid__criteria-popover-group">
                  <strong>{criterionNames[kind]}</strong>
                  {items.map((item) => renderChip(item, true))}
                </div>
              ) : null;
            })}
          </div>
        ) : null}
        <button
          type="button"
          ref={addRef}
          className="zb-grid__criteria-action"
          data-grid-criteria-add
          aria-expanded={pickerOpen || onDismissFilterPicker ? pickerOpen : undefined}
          aria-controls={pickerOpen ? filterPickerId : undefined}
          onClick={() => {
            if (pickerOpen) onDismissFilterPicker?.();
            else onAddFilter();
          }}
        >
          <Plus size={14} aria-hidden="true" /> Add filter
        </button>
        {pickerOpen ? (
          <div
            id={filterPickerId}
            ref={filterPickerRef}
            className="zb-grid__criteria-popover zb-grid__criteria-picker"
          >
            {filterPicker}
          </div>
        ) : null}
        {criteria.length > 0 ? (
          <button
            type="button"
            className="zb-grid__criteria-action zb-grid__criteria-clear"
            onClick={() => {
              onClearAll();
              requestAnimationFrame(() => {
                if (
                  !rowRef.current?.contains(document.activeElement) &&
                  document.activeElement === document.body
                ) {
                  addRef.current?.focus();
                }
              });
            }}
          >
            Clear all
          </button>
        ) : null}
      </div>
      {/* The measuring row keeps an intrinsic width, even when most chips are in overflow. */}
      <div className="zb-grid__criteria-measurer" aria-hidden="true">
        <div className="zb-grid__criteria-row" ref={measureRef}>
          <span className="zb-grid__criteria-action">
            <Plus size={14} /> Add filter
          </span>
          <span className="zb-grid__criteria-action">Clear all</span>
          <span className="zb-grid__criteria-action zb-grid__criteria-more">
            +{criteria.length}
          </span>
          <span className="zb-grid__criteria-divider" />
          {ordered.map((item) => (
            <span className="zb-grid__criterion-tag" key={item.id}>
              <span className="zb-grid__criterion-label">
                <CriterionLabel criterion={item} />
              </span>
              <span className="zb-grid__criterion-remove">
                <X size={14} />
              </span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export interface DataGridCriteriaWorkspaceProps {
  title: string;
  description: string;
  children: React.ReactNode;
  onCancel: () => void;
  onApply: () => void | Promise<void>;
  applyLabel?: string;
  applyUnavailable?: string;
  actions?: React.ReactNode;
}

/** The inline editor shell. Keep drafts in the host and resolve Apply only when committed. */
export function DataGridCriteriaWorkspace({
  title,
  description,
  children,
  onCancel,
  onApply,
  applyLabel = "Apply",
  applyUnavailable,
  actions,
}: DataGridCriteriaWorkspaceProps) {
  const editorRef = React.useRef<HTMLElement>(null);
  const pending = React.useRef(false);
  const [applying, setApplying] = React.useState(false);
  const [error, setError] = React.useState("");

  React.useLayoutEffect(() => {
    const editor = editorRef.current;
    const trigger = document.activeElement;
    const grid = editor?.closest(".zb-grid");
    const first = editor?.querySelector<HTMLElement>(
      ".zb-grid__criteria-workspace-body :is(button, input, select, textarea, [tabindex]):not(:disabled):not([readonly]):not([tabindex='-1'])",
    );
    (first ?? editor)?.focus({ preventScroll: true });
    return () => {
      if (!(trigger instanceof HTMLElement)) return;
      requestAnimationFrame(() => {
        if (document.activeElement !== document.body) return;
        if (trigger.isConnected) trigger.focus({ preventScroll: true });
        else grid?.querySelector<HTMLElement>("[data-grid-criteria-add]")?.focus();
      });
    };
  }, []);

  const apply = async () => {
    if (applyUnavailable || pending.current) return;
    pending.current = true;
    setApplying(true);
    setError("");
    try {
      await onApply();
    } catch {
      setError("Couldn’t apply changes. The grid still shows the previous results. Try again.");
    } finally {
      pending.current = false;
      setApplying(false);
    }
  };

  return (
    <section
      className="zb-grid__criteria-workspace"
      aria-label={`${title} editor`}
      ref={editorRef}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.defaultPrevented) return;
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          if (!pending.current) onCancel();
        } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          event.stopPropagation();
          void apply();
        }
      }}
    >
      <h3 className="zb-grid__criteria-heading">{title}</h3>
      <div className="zb-grid__criteria-workspace-body">
        <p>{description}</p>
        {error ? <p role="alert">{error}</p> : null}
        {children}
      </div>
      <div className="zb-grid__criteria-workspace-actions">
        {actions}
        <button
          type="button"
          className="zb-grid__criteria-action"
          disabled={applying}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="zb-grid__criteria-primary"
          aria-disabled={Boolean(applying || applyUnavailable)}
          data-grid-tooltip={applying ? "Applying changes…" : applyUnavailable}
          onClick={() => void apply()}
        >
          {applyLabel}
        </button>
      </div>
    </section>
  );
}

export function DataGridCriteriaDiscardDialog({
  title,
  description,
  onKeepEditing,
  onDiscard,
}: {
  title: string;
  description: string;
  onKeepEditing: () => void;
  onDiscard: () => void;
}) {
  const dialogRef = React.useRef<HTMLDialogElement>(null);
  const keepRef = React.useRef<HTMLButtonElement>(null);
  const id = React.useId();

  React.useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const previous = document.activeElement;
    dialog?.showModal();
    keepRef.current?.focus();
    return () => {
      if (dialog?.open) dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      role="alertdialog"
      className="zb-grid__criteria-discard"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      onCancel={(event) => {
        event.preventDefault();
        onKeepEditing();
      }}
    >
      <h3 id={`${id}-title`}>{title}</h3>
      <p id={`${id}-description`}>{description}</p>
      <div>
        <button
          ref={keepRef}
          type="button"
          className="zb-grid__criteria-action"
          onClick={onKeepEditing}
        >
          Keep editing
        </button>
        <button type="button" className="zb-grid__criteria-action" onClick={onDiscard}>
          Discard
        </button>
      </div>
    </dialog>
  );
}

export interface DataGridCriteriaUndoEntry {
  message: string;
  restore: () => void;
}

const criteriaUndoLimit = 3;

interface QueuedCriteriaUndo {
  id: number;
  entry: DataGridCriteriaUndoEntry;
}

/** Keeps the three latest removals. The host supplies the undo action for each one. */
export function useDataGridCriteriaUndo() {
  const [entries, setEntries] = React.useState<readonly QueuedCriteriaUndo[]>([]);
  const nextId = React.useRef(0);

  const add = (entry: DataGridCriteriaUndoEntry) => {
    const id = ++nextId.current;
    setEntries((current) => [...current, { id, entry }].slice(-criteriaUndoLimit));
  };
  const dismiss = (id: number) => setEntries((current) => current.filter((item) => item.id !== id));
  const clear = () => setEntries([]);

  return { entries, add, dismiss, clear };
}

/** Displays undo notices until dismissed, with F8 focusing the latest available action. */
export function DataGridCriteriaUndoStack({
  entries,
  onDismiss,
}: {
  entries: readonly QueuedCriteriaUndo[];
  onDismiss: (id: number) => void;
}) {
  const stackRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const focusUndo = (event: KeyboardEvent) => {
      if (event.key !== "F8" || event.defaultPrevented) return;
      const undo = Array.from(
        stackRef.current?.querySelectorAll<HTMLButtonElement>("[data-grid-criteria-undo-action]") ??
          [],
      ).at(-1);
      if (!undo) return;
      event.preventDefault();
      undo.focus();
    };
    document.addEventListener("keydown", focusUndo);
    return () => document.removeEventListener("keydown", focusUndo);
  }, []);

  if (entries.length === 0) return null;
  return (
    <div ref={stackRef} className="zb-grid__criteria-undo-stack">
      {entries.map(({ id, entry }) => (
        <CriteriaUndoToast key={id} entry={entry} onClose={() => onDismiss(id)} />
      ))}
    </div>
  );
}

/** Single undo notice for hosts that manage one removal at a time. */
export function DataGridCriteriaUndo({
  entry,
  onClose,
}: {
  entry: DataGridCriteriaUndoEntry;
  onClose: () => void;
}) {
  return <DataGridCriteriaUndoStack entries={[{ id: 0, entry }]} onDismiss={onClose} />;
}

function CriteriaUndoToast({
  entry,
  onClose,
}: {
  entry: DataGridCriteriaUndoEntry;
  onClose: () => void;
}) {
  const [restoredEntry, setRestoredEntry] = React.useState<DataGridCriteriaUndoEntry | null>(null);
  const restored = restoredEntry === entry;
  const previousFocusRef = React.useRef<HTMLElement | null>(null);

  return (
    <div
      className="zb-grid__criteria-undo"
      onFocus={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          previousFocusRef.current =
            event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null;
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && previousFocusRef.current) {
          event.preventDefault();
          previousFocusRef.current.focus();
        }
      }}
    >
      <span role="status">{restored ? "Restored." : entry.message}</span>
      {!restored ? (
        <button
          type="button"
          data-grid-criteria-undo-action
          onClick={() => {
            entry.restore();
            previousFocusRef.current?.focus();
            setRestoredEntry(entry);
          }}
        >
          Undo
        </button>
      ) : null}
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => {
          previousFocusRef.current?.focus();
          onClose();
        }}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
