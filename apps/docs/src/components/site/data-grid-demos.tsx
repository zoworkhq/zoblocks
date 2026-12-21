"use client";

/**
 * Live examples for DataGrid, one per claim the grid makes.
 *
 * Every example is the shipped component over the same synthetic caseload the
 * home page uses — invented names and MRNs, no PHI. What changes between them
 * is one prop, or one state of the data, so each shows the single thing its
 * description says and nothing has to be read past to find it.
 *
 * The grids are interactive where the claim is about interaction: sorting,
 * selection, held arrivals and loading more all work, and the examples that
 * hand something to the host say what it was handed.
 */

import * as React from "react";
import { Check, Trash2, TriangleAlert, X } from "lucide-react";
import {
  DataGrid,
  sortGridRows,
  type DataGridProps,
  type DataGridGroup,
  type DataGridColumnPinning,
  type GridSort,
} from "@/registry/zoblocks/data-grid/data-grid";
import { DateRangeField } from "@/registry/zoblocks/date-picker/date-picker";
import { compareDates, plainDate, type ZbDate } from "@/lib/zoblocks-datetime";
import {
  ARRIVALS,
  CASELOAD,
  CASELOAD_COLUMNS,
  CASELOAD_COVERAGE,
  CASELOAD_FULL,
  CASELOAD_WITH_EVERY_ABSENCE,
  UNKNOWN_TOTAL_COVERAGE,
  type CaseloadRow,
} from "@/registry/zoblocks/data-grid/data-grid.fixtures";
import { toGridDelimited } from "@/lib/zoblocks-grid";
import { CASELOAD_COLUMNS_DOC, CASELOAD_COLUMNS_WIDE } from "./caseload-columns";

const CAPTION = "Clients on this team's caseload with a raised PHQ-9 or a recent risk screen";
const TITLE = "Caseload · adult outpatient";
type FilterFieldKey = "status" | "phq9" | "program" | "cssrs" | "risk" | "due";

type FilterCondition = {
  id: string;
  field: FilterFieldKey;
  operator?: "is" | "is-any-of" | "greater-than-or-equal" | "date-range";
  value?: string[];
  numericValue?: string;
  dateRange?: { start: ZbDate | null; end: ZbDate | null };
};

type FilterUsage = {
  simple: number;
  advanced: number;
};

const FILTER_FIELDS: readonly { key: FilterFieldKey; label: string }[] = [
  { key: "status", label: "Status" },
  { key: "phq9", label: "PHQ-9" },
  { key: "program", label: "Program" },
  { key: "cssrs", label: "Risk Screen" },
  { key: "risk", label: "Disengagement" },
  { key: "due", label: "Next Contact" },
];

const STATUS_FILTER_VALUES = [
  "Active",
  "Pending",
  "On hold",
  "Completed",
  "Inactive",
  "Archived",
] as const;

const INITIAL_SIMPLE_CONDITIONS: readonly FilterCondition[] = [
  { id: "simple-status", field: "status" },
];

const INITIAL_ADVANCED_CONDITIONS: readonly FilterCondition[] = [
  { id: "advanced-phq9", field: "phq9" },
  { id: "advanced-status", field: "status" },
  { id: "advanced-program", field: "program" },
];

function getFilterUsage(
  simpleConditions: readonly FilterCondition[],
  advancedConditions: readonly FilterCondition[],
): Record<FilterFieldKey, FilterUsage> {
  const usage = Object.fromEntries(
    FILTER_FIELDS.map(({ key }) => [key, { simple: 0, advanced: 0 }]),
  ) as Record<FilterFieldKey, FilterUsage>;

  simpleConditions.forEach(({ field }) => {
    usage[field].simple += 1;
  });

  advancedConditions.forEach(({ field }) => {
    usage[field].advanced += 1;
  });

  return usage;
}

function getFilterUsageLabel(usage: FilterUsage): string {
  const total = usage.simple + usage.advanced;

  if (total === 0) return "Not currently used";

  const sources = [
    usage.simple > 0 ? "Simple" : null,
    usage.advanced > 0 ? "Advanced" : null,
  ].filter(Boolean);

  return `Used in ${sources.join(" and ")} (${total})`;
}

type FilterFieldPickerProps = {
  selectedField: FilterFieldKey | null;
  usage: Record<FilterFieldKey, FilterUsage>;
  onSelect: (field: FilterFieldKey) => void;
  label: string;
};

function FilterFieldPicker({ selectedField, usage, onSelect, label }: FilterFieldPickerProps) {
  const [query, setQuery] = React.useState("");

  const visibleFields = FILTER_FIELDS.filter((field) =>
    field.label.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const pickerId = React.useId().replace(/:/g, "");

  return (
    <section aria-label={label} className="mt-3">
      <label className="sr-only" htmlFor={`${pickerId}-field-search`}>
        Search filter fields
      </label>
      <input
        id={`${pickerId}-field-search`}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search fields"
        className="mb-2 w-full rounded-md border border-[var(--zb-grid-rule)] bg-transparent px-3 py-2 text-sm"
      />

      <div className="grid gap-1">
        {visibleFields.map((field) => {
          const active = selectedField === field.key;
          const usageId = `${pickerId}-${field.key}-usage`;

          return (
            <button
              key={field.key}
              type="button"
              aria-pressed={active}
              aria-describedby={usageId}
              onClick={() => onSelect(field.key)}
              className="flex min-w-0 w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-left hover:bg-[var(--zb-grid-sunk)]"
            >
              <span className="min-w-0 flex-1">
                <span className="block whitespace-normal break-words text-sm font-medium">
                  {field.label}
                </span>
                <span
                  id={usageId}
                  className="block whitespace-normal break-words text-xs text-[var(--zb-grid-muted)]"
                >
                  {getFilterUsageLabel(usage[field.key])}
                </span>
              </span>
              <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                {active ? <Check size={16} aria-label="Selected" /> : null}
              </span>
            </button>
          );
        })}

        {visibleFields.length === 0 ? (
          <p className="px-3 py-2 text-sm text-[var(--zb-grid-muted)]">No matching fields.</p>
        ) : null}
      </div>
    </section>
  );
}

const rowKey = (row: CaseloadRow) => row.mrn;
const identify = (row: CaseloadRow) => ({ primary: row.name, secondary: `MRN ${row.mrn}` });

type GridProps = DataGridProps<CaseloadRow>;
export type SearchableFieldKey = "client" | "provider";

type SearchScopeField = {
  key: SearchableFieldKey;
  label: string;
  shortLabel?: string;
  disabled?: boolean;
};

export type SearchScopeConfig = {
  fields: readonly SearchScopeField[];
  selected: readonly SearchableFieldKey[];
  zeroSelectedBehavior: "allow" | "block" | "default";
  rerunOnSelectionChange?: boolean;
  defaultSelected?: readonly SearchableFieldKey[];
  description?: string;
  onSelectionChange: (selected: readonly SearchableFieldKey[]) => void;
  onSearch?: (query: string, selected: readonly SearchableFieldKey[]) => void | Promise<void>;
};

const SEARCHABLE_FIELD_VALUES: Record<SearchableFieldKey, (row: CaseloadRow) => readonly string[]> =
  {
    client: (row) => [row.name, row.mrn],
    provider: (row) => [row.clinician],
  };

const DEFAULT_SEARCH_SCOPE: readonly SearchableFieldKey[] = ["client", "provider"];

const SEARCH_COLUMN_KEYS: Record<SearchableFieldKey, string> = {
  client: "name",
  provider: "clinician",
};

const SEARCHABLE_FIELD_KEYS_BY_COLUMN: Record<string, SearchableFieldKey> = {
  name: "client",
  clinician: "provider",
};

/** The props every example shares; each overrides only what it is about. */
const BASE = {
  caption: CAPTION,
  title: TITLE,
  columns: CASELOAD_COLUMNS_DOC,
  rows: CASELOAD,
  rowKey,
  coverage: CASELOAD_COVERAGE,
} satisfies Partial<GridProps>;

function Grid(props: Partial<GridProps>) {
  return (
    <div className="w-full min-w-0">
      <DataGrid<CaseloadRow> {...BASE} {...props} />
    </div>
  );
}

/** A line under the grid saying what the host was told. */
function HostLine({ children }: { children: React.ReactNode }) {
  return (
    <p aria-live="polite" className="m-0 mt-2 min-h-5 text-xs text-graphite">
      {children}
    </p>
  );
}

/* ------------------------------------------------------------------ */
/* Coverage                                                           */
/* ------------------------------------------------------------------ */

export function CoverageAbove() {
  return <Grid />;
}

export function UnknownTotal() {
  return <Grid coverage={UNKNOWN_TOTAL_COVERAGE} />;
}

export function Everything() {
  return <Grid coverage={{ shown: CASELOAD.length, total: CASELOAD.length, noun: "referrals" }} />;
}

export function MatchedNobody() {
  return <Grid rows={[]} coverage={{ shown: 0, total: 0, noun: "clients" }} />;
}

export function Refused() {
  return <Grid ceiling={4} coverage={{ shown: CASELOAD.length, total: 1438, noun: "patients" }} />;
}

/* ------------------------------------------------------------------ */
/* What a cell says                                                   */
/* ------------------------------------------------------------------ */

export function AbsenceSortsLast() {
  return (
    <Grid
      rows={CASELOAD_WITH_EVERY_ABSENCE}
      coverage={{ shown: CASELOAD_WITH_EVERY_ABSENCE.length, total: 312, noun: "clients" }}
      defaultSort={{ key: "phq9", direction: "ascending" }}
    />
  );
}

export function SortedByDerived() {
  return <Grid defaultSort={{ key: "risk", direction: "descending" }} />;
}

/** Held until the reader asks; admitting replaces the rows the arrivals are for. */
export function HeldArrivals() {
  const [rows, setRows] = React.useState<readonly CaseloadRow[]>(CASELOAD);
  const [held, setHeld] = React.useState<readonly CaseloadRow[]>(ARRIVALS);
  return (
    <>
      <Grid
        rows={rows}
        arrivals={held}
        arrivalsAt="11:47"
        onAdmitArrivals={(arrived) => {
          const byMrn = new Map(arrived.map((row) => [row.mrn, row]));
          setRows((current) => current.map((row) => byMrn.get(row.mrn) ?? row));
          setHeld([]);
        }}
      />
      <HostLine>
        {held.length
          ? "Nothing has moved. Show the results when you are ready to."
          : "onAdmitArrivals — the host merged 3 results into the rows."}
      </HostLine>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Reading and acting                                                 */
/* ------------------------------------------------------------------ */

export function RowReaderIsOn() {
  const [activated, setActivated] = React.useState<string | null>(null);
  return (
    <>
      <Grid identify={identify} onRowActivate={(row) => setActivated(row.name)} />
      <HostLine>
        {activated
          ? `onRowActivate — ${activated}`
          : "Click a cell, then use the arrow keys. Enter opens the row."}
      </HostLine>
    </>
  );
}

export function Selection() {
  const [selected, setSelected] = React.useState<readonly string[]>(["4471902", "3320145"]);
  return (
    <Grid
      identify={identify}
      selectedKeys={selected}
      onSelectionChange={setSelected}
      bulkActions={(rows) => (
        <>
          <button type="button" className="oxw__btn">
            Assign clinician
          </button>
          <button type="button" className="oxw__btn">
            Schedule contact · {rows.length}
          </button>
        </>
      )}
    />
  );
}

export function PinnedIdentity() {
  return (
    <Grid
      columns={CASELOAD_COLUMNS_WIDE}
      rows={CASELOAD_FULL.slice(0, 10)}
      coverage={{ shown: 10, total: CASELOAD_FULL.length, noun: "clients" }}
      pinnedColumns={1}
      maxHeight="18rem"
    />
  );
}

/** Scroll the grid: it asks at the end, the host appends, and it says when there is no more. */
export function LoadingMore() {
  const [loaded, setLoaded] = React.useState(8);
  const [loading, setLoading] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const total = 22;
  return (
    <Grid
      rows={CASELOAD_FULL.slice(0, loaded)}
      coverage={{ shown: loaded, total: "unknown", noun: "clients" }}
      maxHeight="16rem"
      loadingMore={loading}
      exhausted={loaded >= total}
      onReachEnd={() => {
        setLoading(true);
        timer.current = setTimeout(() => {
          setLoaded((current) => Math.min(current + 7, total));
          setLoading(false);
        }, 600);
      }}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Framing and export                                                 */
/* ------------------------------------------------------------------ */

export function HostFramed() {
  return <Grid masthead={false} footer={false} />;
}

/**
 * The real export, run on a row whose preferred name is a formula. The cell
 * is neutralised and the coverage sentence is row 1.
 */
export function ExportSurface() {
  const rows = React.useMemo<CaseloadRow[]>(
    () => [{ ...CASELOAD[0]!, name: '=HYPERLINK("http://x.example","Ade")' }, CASELOAD[1]!],
    [],
  );
  const csv = React.useMemo(
    () => toGridDelimited(rows, CASELOAD_COLUMNS, { coverage: CASELOAD_COVERAGE }),
    [rows],
  );
  return (
    <div className="grid w-full min-w-0 gap-3">
      <Grid rows={rows} coverage={{ shown: 2, total: 312, noun: "clients" }} />
      <div className="grid gap-1">
        <span id="grid-export-label" className="text-xs font-medium text-ink">
          toGridDelimited(rows, columns)
        </span>
        {/* It scrolls, so it takes focus: a keyboard has no other way to read
            the lines past the fold. */}
        <pre
          role="region"
          aria-labelledby="grid-export-label"
          tabIndex={0}
          className="scroll-thin m-0 max-h-48 overflow-auto rounded-lg border border-rule bg-paper-sunk p-3 font-mono text-[0.6875rem] leading-relaxed text-ink"
        >
          {csv}
        </pre>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Playground                                                         */
/* ------------------------------------------------------------------ */

/**
 * The worklist with every interaction live, and the knobs applied on top.
 * Wide columns, so pinning has something to scroll past; held arrivals and a
 * selection, so every event has something to fire on.
 */

type SavedViewName = string;

const DEFAULT_SAVED_VIEW_NAMES = ["Overview", "Patients", "Appointments"] as const;

type DefaultSavedViewName = (typeof DEFAULT_SAVED_VIEW_NAMES)[number];

type SavedViewConfig = {
  filter: string;
  sort: readonly string[];
  groupBy: string;
  columns: string;
  density: "Comfortable" | "Regular" | "Compact";
};

function getSavedViewSummary(view: SavedViewName, config: SavedViewConfig) {
  const sortLabels = config.sort.map((entry) =>
    entry
      .replace(" · High to Low", " ↓")
      .replace(" · Low to High", " ↑")
      .replace(" · A to Z", " ↑")
      .replace(" · Z to A", " ↓")
      .replace(" · Soonest first", " ↑")
      .replace(" · Latest first", " ↓"),
  );

  const primarySort = sortLabels[0];

  const sortSummary =
    primarySort === undefined
      ? "Not sorted"
      : sortLabels.length === 1
        ? primarySort
        : `${primarySort} +${sortLabels.length - 1}`;

  const isStandardView = DEFAULT_SAVED_VIEW_NAMES.some((name) => name === view);

  return {
    description:
      view === "Overview"
        ? "Protected view"
        : isStandardView
          ? "Standard view"
          : "Custom view · only you",
    filters: config.filter || "No filters",
    sort: sortSummary,
    group: config.groupBy === "None" || !config.groupBy ? "Not grouped" : config.groupBy,
    columns: config.columns,
    density: config.density,
  };
}

const CUSTOM_VIEW_NAME_LIMIT = 40;

type CustomViewManagementDialog = {
  action: "rename" | "delete";
  view: SavedViewName;
};

type SavedViewNotification = {
  message: string;
  undo?:
    | {
        kind: "overwrite";
        view: SavedViewName;
        previousConfig: SavedViewConfig;
      }
    | {
        kind: "create";
        view: SavedViewName;
        previousView: SavedViewName;
        previousConfig: SavedViewConfig;
      };
};

type SavedViewNotificationEntry = SavedViewNotification & {
  id: number;
};

const SAVED_VIEW_CONFIGS: Record<DefaultSavedViewName, SavedViewConfig> = {
  Overview: {
    filter: "Active clients",
    sort: ["PHQ-9 · High to Low"],
    groupBy: "Status",
    columns: "Wide",
    density: "Comfortable",
  },
  Patients: {
    filter: "All patients",
    sort: ["Name · A to Z", "PHQ-9 · High to Low"],
    groupBy: "None",
    columns: "All",
    density: "Compact",
  },
  Appointments: {
    filter: "Upcoming",
    sort: ["Next Contact · Soonest first"],
    groupBy: "Date",
    columns: "Standard",
    density: "Comfortable",
  },
};

const INITIAL_CUSTOM_VIEW_NAMES = ["High-risk this week", "My outreach"] as const;

const INITIAL_CUSTOM_VIEW_CONFIGS: Record<
  (typeof INITIAL_CUSTOM_VIEW_NAMES)[number],
  SavedViewConfig
> = {
  "High-risk this week": {
    ...SAVED_VIEW_CONFIGS.Overview,
    sort: ["PHQ-9 · High to Low"],
  },
  "My outreach": {
    ...SAVED_VIEW_CONFIGS.Appointments,
    sort: ["Next Contact · Soonest first"],
  },
};

type DataGridPlaygroundProps = Partial<GridProps> & {
  searchScope?: SearchScopeConfig;
};

export function DataGridPlayground(props: DataGridPlaygroundProps) {
  const { searchScope, onSelectionChange, onSortChange, onAdmitArrivals, onReachEnd, ...rest } =
    props;
  const [selected, setSelected] = React.useState<readonly string[]>([]);
  const [sort, setSort] = React.useState<GridSort | null>({
    key: "phq9",
    direction: "descending",
  });
  const [group, setGroup] = React.useState<DataGridGroup | null>(null);
  const [draftGroup, setDraftGroup] = React.useState<DataGridGroup | null>(null);
  const [groupEditorOpen, setGroupEditorOpen] = React.useState(false);
  const [groupAnnouncement, setGroupAnnouncement] = React.useState("");
  const [columnPinning, setColumnPinning] = React.useState<DataGridColumnPinning>({});
  const [held, setHeld] = React.useState<readonly CaseloadRow[]>(ARRIVALS);
  const [selectedView, setSelectedView] = React.useState<SavedViewName>("Overview");
  const [savedViewConfigs, setSavedViewConfigs] = React.useState<
    Record<SavedViewName, SavedViewConfig>
  >(() => ({
    ...SAVED_VIEW_CONFIGS,
    ...INITIAL_CUSTOM_VIEW_CONFIGS,
  }));

  const [customViewNames, setCustomViewNames] = React.useState<readonly SavedViewName[]>(() => [
    ...INITIAL_CUSTOM_VIEW_NAMES,
  ]);
  const [saveViewDialog, setSaveViewDialog] = React.useState<"new" | "another" | null>(null);

  const [newViewName, setNewViewName] = React.useState("");
  const [destinationView, setDestinationView] = React.useState<SavedViewName>("");

  const [saveViewError, setSaveViewError] = React.useState("");
  const [savedViewNotifications, setSavedViewNotifications] = React.useState<
    SavedViewNotificationEntry[]
  >([]);

  const savedViewNotificationIdRef = React.useRef(0);

  const setSavedViewNotification = (notification: SavedViewNotification) => {
    const id = ++savedViewNotificationIdRef.current;

    setSavedViewNotifications((current) => [
      ...current.map((entry) => ({
        ...entry,
        undo: undefined,
      })),
      {
        ...notification,
        id,
      },
    ]);
  };

  const dismissSavedViewNotification = (id: number) => {
    setSavedViewNotifications((current) => current.filter((entry) => entry.id !== id));
  };

  const saveViewDialogRef = React.useRef<HTMLDialogElement>(null);
  const saveViewDialogTriggerRef = React.useRef<HTMLElement | null>(null);
  const saveViewDialogTitleId = React.useId();
  const saveViewDialogDescriptionId = React.useId();
  const saveViewFieldId = React.useId();
  const saveViewErrorId = React.useId();

  const [customViewDialog, setCustomViewDialog] = React.useState<CustomViewManagementDialog | null>(
    null,
  );

  const [renameViewName, setRenameViewName] = React.useState("");
  const [customViewError, setCustomViewError] = React.useState("");

  const customViewDialogRef = React.useRef<HTMLDialogElement>(null);
  const customViewDialogTriggerRef = React.useRef<HTMLElement | null>(null);

  const customViewDialogTitleId = React.useId();
  const customViewDialogDescriptionId = React.useId();
  const renameViewFieldId = React.useId();
  const customViewErrorId = React.useId();

  const allSavedViewNames = [...DEFAULT_SAVED_VIEW_NAMES, ...customViewNames];

  const [viewConfig, setViewConfig] = React.useState<SavedViewConfig>({
    ...SAVED_VIEW_CONFIGS.Overview,
  });
  // Criteria Area visibility and Editor state
  const [criteriaVisible, setCriteriaVisible] = React.useState(true);
  const [editorOpen, setEditorOpen] = React.useState(false);

  // Previously committed Sort configuration
  const [committedSort, setCommittedSort] = React.useState(["PHQ-9 · High to Low"]);

  // Current Editor draft
  const [draftSort, setDraftSort] = React.useState(["PHQ-9 · High to Low"]);

  // Risk Screen Simple Filter: committed value and independent editor draft
  const [committedRiskScreenValue, setCommittedRiskScreenValue] = React.useState<string | null>(
    null,
  );
  const [draftRiskScreenValue, setDraftRiskScreenValue] = React.useState<string | null>(null);
  const [riskScreenEditorOpen, setRiskScreenEditorOpen] = React.useState(false);

  // Shared Simple and Advanced filter usage; drafts remain independent.
  const [committedSimpleConditions, setCommittedSimpleConditions] =
    React.useState<readonly FilterCondition[]>(INITIAL_SIMPLE_CONDITIONS);
  const [draftSimpleConditions, setDraftSimpleConditions] =
    React.useState<readonly FilterCondition[]>(INITIAL_SIMPLE_CONDITIONS);

  const [committedAdvancedConditions, setCommittedAdvancedConditions] = React.useState<
    readonly FilterCondition[]
  >(INITIAL_ADVANCED_CONDITIONS);
  const [draftAdvancedConditions, setDraftAdvancedConditions] = React.useState<
    readonly FilterCondition[]
  >(INITIAL_ADVANCED_CONDITIONS);

  const [simplePickerOpen, setSimplePickerOpen] = React.useState(false);
  const [activeSimpleConditionId, setActiveSimpleConditionId] = React.useState<string | null>(null);
  const [statusValuePickerOpen, setStatusValuePickerOpen] = React.useState(false);
  const [simpleFilterUndo, setSimpleFilterUndo] = React.useState<FilterCondition | null>(null);
  const [simpleFilterPendingClear, setSimpleFilterPendingClear] =
    React.useState<FilterCondition | null>(null);
  const [advancedPickerConditionId, setAdvancedPickerConditionId] = React.useState<string | null>(
    null,
  );
  const [advancedEditorOpen, setAdvancedEditorOpen] = React.useState(false);
  const [pendingAdvancedSimpleTransfer, setPendingAdvancedSimpleTransfer] = React.useState<{
    simpleConditionId: string;
    advancedConditionId: string;
    sourceWasCommitted: boolean;
  } | null>(null);

  // The pending action determines what happens after confirmation.
  const [pendingExit, setPendingExit] = React.useState<
    "hide" | "cancel" | "simple-cancel" | "simple-sort" | "view" | "filter" | "sort" | null
  >(null);
  const [pendingView, setPendingView] = React.useState<SavedViewName | null>(null);
  const [pendingSortAction, setPendingSortAction] = React.useState<{
    sort: GridSort;
    label: string;
  } | null>(null);
  const [viewAnnouncement, setViewAnnouncement] = React.useState("");
  const [sortAnnouncement, setSortAnnouncement] = React.useState("");
  const viewButtonRefs = React.useRef<Partial<Record<SavedViewName, HTMLElement | null>>>({});
  const focusSelectedViewRef = React.useRef(false);
  const keepEditingRef = React.useRef<HTMLButtonElement>(null);
  const discardChangesRef = React.useRef<HTMLButtonElement>(null);
  const exitTriggerRef = React.useRef<HTMLElement | null>(null);
  const statusValuePickerRef = React.useRef<HTMLDivElement>(null);
  const advancedConditionStackRef = React.useRef<HTMLDivElement>(null);
  const previousAdvancedConditionCountRef = React.useRef(draftAdvancedConditions.length);

  React.useEffect(() => {
    const previousCount = previousAdvancedConditionCountRef.current;
    const currentCount = draftAdvancedConditions.length;

    previousAdvancedConditionCountRef.current = currentCount;

    if (advancedEditorOpen && currentCount > previousCount) {
      const stack = advancedConditionStackRef.current;
      if (stack) {
        stack.scrollTop = stack.scrollHeight;
      }
    }
  }, [advancedEditorOpen, draftAdvancedConditions.length]);
  const sortButtonRef = React.useRef<HTMLButtonElement>(null);
  const riskScreenValueRef = React.useRef<HTMLSelectElement>(null);
  // The host owns matching records; DataGrid owns search interaction state.
  const [searchResults, setSearchResults] = React.useState<CaseloadRow[] | null>(null);

  const draftModified = JSON.stringify(draftSort) !== JSON.stringify(committedSort);

  const simpleDraftModified =
    JSON.stringify(draftSimpleConditions) !== JSON.stringify(committedSimpleConditions);

  const activeSimpleCondition = draftSimpleConditions.find(
    (condition) => condition.id === activeSimpleConditionId,
  );

  const simpleDraftValid = Boolean(
    activeSimpleCondition &&
    (activeSimpleCondition.field === "status"
      ? (activeSimpleCondition.value?.length ?? 0) > 0
      : activeSimpleCondition.field === "phq9"
        ? activeSimpleCondition.numericValue?.trim() !== "" &&
          activeSimpleCondition.numericValue !== undefined &&
          Number.isFinite(Number(activeSimpleCondition.numericValue))
        : activeSimpleCondition.field === "due"
          ? activeSimpleCondition.operator === "date-range" &&
            activeSimpleCondition.dateRange?.start !== null &&
            activeSimpleCondition.dateRange?.start !== undefined &&
            activeSimpleCondition.dateRange?.end !== null &&
            activeSimpleCondition.dateRange?.end !== undefined &&
            compareDates(
              activeSimpleCondition.dateRange.end,
              activeSimpleCondition.dateRange.start,
            ) >= 0
          : true),
  );

  const filterUsage = getFilterUsage(committedSimpleConditions, committedAdvancedConditions);
  const appliedFilterCount =
    committedSimpleConditions.filter(
      (condition) => condition.field === "status" && (condition.value?.length ?? 0) > 0,
    ).length +
    Number(committedAdvancedConditions.length > 0) +
    Number(committedRiskScreenValue !== null);

  const openSimpleFieldPicker = () => {
    setDraftSimpleConditions([...committedSimpleConditions]);
    setActiveSimpleConditionId(null);
    setSimplePickerOpen(true);
    setCriteriaVisible(true);
  };

  const openSimpleFilterEditor = (conditionId: string) => {
    setSimpleFilterPendingClear(null);
    setDraftSimpleConditions([...committedSimpleConditions]);
    setActiveSimpleConditionId(conditionId);
    setSimplePickerOpen(true);
    setStatusValuePickerOpen(false);
    setCriteriaVisible(true);
  };

  const openAdvancedEditor = () => {
    setDraftAdvancedConditions([...committedAdvancedConditions]);
    setAdvancedPickerConditionId(null);
    setAdvancedEditorOpen(true);
    setCriteriaVisible(true);
  };

  const selectSimpleField = (field: FilterFieldKey) => {
    const existing = draftSimpleConditions.find((condition) => condition.field === field);

    if (existing) {
      setDraftSimpleConditions((current) =>
        current.map((condition) =>
          condition.id === existing.id
            ? {
                ...condition,
                ...(field === "status" ? { operator: condition.operator ?? "is" } : {}),
                ...(field === "phq9"
                  ? {
                      operator: condition.operator ?? "greater-than-or-equal",
                    }
                  : {}),
              }
            : condition,
        ),
      );

      setStatusValuePickerOpen(field === "status");
      setActiveSimpleConditionId(existing.id);
      return;
    }

    const id = `simple-${field}`;
    setDraftSimpleConditions((current) => [
      ...current,
      {
        id,
        field,
        ...(field === "status" ? { operator: "is" as const } : {}),
        ...(field === "phq9"
          ? { operator: "greater-than-or-equal" as const, numericValue: "" }
          : {}),
      },
    ]);
    setStatusValuePickerOpen(field === "status");
    setActiveSimpleConditionId(id);
  };

  const openAdvancedFieldPicker = (conditionId: string) => {
    setAdvancedPickerConditionId(conditionId);
  };

  const selectAdvancedField = (field: FilterFieldKey) => {
    if (!advancedPickerConditionId) return;

    // Advanced conditions may reuse a field; only the owning draft changes.
    setDraftAdvancedConditions((current) =>
      current.map((condition) =>
        condition.id === advancedPickerConditionId ? { ...condition, field } : condition,
      ),
    );
  };

  const selectStatusValue = (value: string) => {
    if (!activeSimpleConditionId) return;

    setDraftSimpleConditions((current) =>
      current.map((condition) => {
        if (condition.id !== activeSimpleConditionId) return condition;

        const selectedValues = condition.value ?? [];
        const nextValues = selectedValues.includes(value)
          ? selectedValues.filter((item) => item !== value)
          : [...selectedValues, value];

        return {
          ...condition,
          value: nextValues,
          operator: nextValues.length > 1 ? "is-any-of" : "is",
        };
      }),
    );
  };

  const selectAllStatusValues = () => {
    if (!activeSimpleConditionId) return;

    setDraftSimpleConditions((current) =>
      current.map((condition) =>
        condition.id === activeSimpleConditionId
          ? {
              ...condition,
              value:
                condition.value?.length === STATUS_FILTER_VALUES.length
                  ? []
                  : [...STATUS_FILTER_VALUES],
            }
          : condition,
      ),
    );
  };

  const applySimpleConditions = () => {
    setCommittedSimpleConditions([...draftSimpleConditions]);
    setSimplePickerOpen(false);
    setStatusValuePickerOpen(false);
    setActiveSimpleConditionId(null);
  };

  const clearSimpleFilter = () => {
    if (!simpleFilterPendingClear) return;

    setSimpleFilterUndo(simpleFilterPendingClear);
    setCommittedSimpleConditions((current) =>
      current.filter((condition) => condition.id !== simpleFilterPendingClear.id),
    );
    setDraftSimpleConditions((current) =>
      current.filter((condition) => condition.id !== simpleFilterPendingClear.id),
    );
    setSimpleFilterPendingClear(null);
    setSimplePickerOpen(false);
    setStatusValuePickerOpen(false);
    setActiveSimpleConditionId(null);
  };

  const undoSimpleFilterClear = () => {
    if (!simpleFilterUndo) return;

    setCommittedSimpleConditions((current) => [...current, simpleFilterUndo]);
    setDraftSimpleConditions((current) => [...current, simpleFilterUndo]);
    setSimpleFilterUndo(null);
  };

  const handleCancelSimpleFilter = () => {
    if (simpleDraftModified) {
      exitTriggerRef.current = document.activeElement as HTMLElement;
      setPendingExit("simple-cancel");
      return;
    }

    setDraftSimpleConditions([...committedSimpleConditions]);
    setSimplePickerOpen(false);
    setStatusValuePickerOpen(false);
    setActiveSimpleConditionId(null);
  };

  const applyAdvancedConditions = () => {
    setCommittedAdvancedConditions([...draftAdvancedConditions]);

    if (
      pendingAdvancedSimpleTransfer &&
      draftAdvancedConditions.some(
        (condition) => condition.id === pendingAdvancedSimpleTransfer.advancedConditionId,
      )
    ) {
      setDraftSimpleConditions((current) =>
        current.filter(
          (condition) => condition.id !== pendingAdvancedSimpleTransfer.simpleConditionId,
        ),
      );

      if (pendingAdvancedSimpleTransfer.sourceWasCommitted) {
        setCommittedSimpleConditions((current) =>
          current.filter(
            (condition) => condition.id !== pendingAdvancedSimpleTransfer.simpleConditionId,
          ),
        );
      }
    }

    setPendingAdvancedSimpleTransfer(null);
    setAdvancedPickerConditionId(null);
    setAdvancedEditorOpen(false);
  };

  const addSimpleConditionToAdvanced = () => {
    if (!activeSimpleCondition || !simpleDraftValid) return;

    const id = `advanced-from-simple-${Date.now()}`;
    const sourceWasCommitted = committedSimpleConditions.some(
      (condition) => condition.id === activeSimpleCondition.id,
    );

    setDraftAdvancedConditions([...committedAdvancedConditions, { ...activeSimpleCondition, id }]);
    setPendingAdvancedSimpleTransfer({
      simpleConditionId: activeSimpleCondition.id,
      advancedConditionId: id,
      sourceWasCommitted,
    });
    setAdvancedPickerConditionId(null);
    setAdvancedEditorOpen(true);
    setSimplePickerOpen(false);
    setStatusValuePickerOpen(false);
    setActiveSimpleConditionId(null);
  };

  const getPrimarySort = (rules: readonly string[]): GridSort | null => {
    switch (rules[0]) {
      case "Priority · High to Low":
        return { key: "risk", direction: "descending" };
      case "Priority · Low to High":
        return { key: "risk", direction: "ascending" };
      case "Name · A to Z":
        return { key: "name", direction: "ascending" };
      case "Name · Z to A":
        return { key: "name", direction: "descending" };
      case "Next Contact · Soonest first":
        return { key: "due", direction: "ascending" };
      case "Next Contact · Newest to Oldest":
        return { key: "due", direction: "descending" };
      case "PHQ-9 · High to Low":
        return { key: "phq9", direction: "descending" };
      case "PHQ-9 · Low to High":
        return { key: "phq9", direction: "ascending" };
      case "Risk Screen · Declared order":
        return { key: "cssrs", direction: "ascending" };
      case "Risk Screen · Reverse declared order":
        return { key: "cssrs", direction: "descending" };
      default:
        return null;
    }
  };
  const savedBaseline = savedViewConfigs[selectedView] ?? SAVED_VIEW_CONFIGS.Overview;

  const getGroupFieldLabel = (key: string) => {
    switch (key) {
      case "cssrs":
        return "Risk Screen";
      case "program":
        return "Program";
      default:
        return key;
    }
  };

  const getGroupDirectionLabel = (direction: DataGridGroup["direction"]) =>
    direction === "ascending" ? "A to Z" : "Z to A";

  const handleCommitGroup = (nextGroup: DataGridGroup | null) => {
    setGroup(nextGroup);
    setGroupAnnouncement(
      nextGroup
        ? `Grouped by ${getGroupFieldLabel(nextGroup.key)}, ${getGroupDirectionLabel(nextGroup.direction)}.`
        : "Grouping cleared.",
    );
  };

  const handleOpenGroupEditor = () => {
    setDraftGroup(group);
    setGroupEditorOpen(true);
    setCriteriaVisible(true);
  };

  const handleApplyGroup = () => {
    handleCommitGroup(draftGroup);
    setGroupEditorOpen(false);
  };

  const handleCancelGroupEditor = () => {
    setDraftGroup(group);
    setGroupEditorOpen(false);
  };

  const handleOpenRiskScreenFilter = (columnKey: string) => {
    if (columnKey !== "cssrs") return;
    if (riskScreenEditorOpen) return;

    // Protect an unapplied Sort draft before switching editors.
    if (editorOpen && draftModified) {
      exitTriggerRef.current = document.activeElement as HTMLElement;
      setPendingExit("filter");
      return;
    }

    setEditorOpen(false);
    setCriteriaVisible(true);
    setDraftRiskScreenValue(committedRiskScreenValue);
    setRiskScreenEditorOpen(true);
  };

  const handleApplyRiskScreenFilter = () => {
    if (!draftRiskScreenValue) return;

    setCommittedRiskScreenValue(draftRiskScreenValue);
    setRiskScreenEditorOpen(false);
  };

  const viewModified = JSON.stringify(viewConfig) !== JSON.stringify(savedBaseline);

  const isProtectedView = selectedView === "Overview";
  const visibleSavedViewNames: readonly SavedViewName[] = DEFAULT_SAVED_VIEW_NAMES;

  const overflowSavedViewNames: readonly SavedViewName[] = customViewNames;
  const eligibleDestinationViews = allSavedViewNames.filter(
    (view) => view !== "Overview" && view !== selectedView,
  );
  React.useEffect(() => {
    if (pendingExit) {
      if (pendingExit === "sort") {
        requestAnimationFrame(() => {
          keepEditingRef.current?.focus();
        });
      } else {
        keepEditingRef.current?.focus();
      }
      return;
    }

    if (focusSelectedViewRef.current) {
      viewButtonRefs.current[selectedView]?.focus();
      focusSelectedViewRef.current = false;
      return;
    }

    if (exitTriggerRef.current) {
      exitTriggerRef.current.focus();
      exitTriggerRef.current = null;
    }
  }, [pendingExit, selectedView]);

  React.useEffect(() => {
    const dialog = saveViewDialogRef.current;

    if (!dialog) return;

    if (saveViewDialog) {
      if (!dialog.open) {
        dialog.showModal();
      }

      dialog.querySelector<HTMLElement>("[data-save-view-initial-focus]")?.focus();
    } else if (dialog.open) {
      dialog.close();

      const trigger = saveViewDialogTriggerRef.current;

      if (trigger?.isConnected) {
        trigger.focus();
      } else {
        viewButtonRefs.current[selectedView]?.focus();
      }

      saveViewDialogTriggerRef.current = null;
    }
  }, [saveViewDialog, selectedView]);

  React.useEffect(() => {
    const dialog = customViewDialogRef.current;

    if (!dialog) return;

    if (customViewDialog) {
      if (!dialog.open) {
        dialog.showModal();
      }

      if (customViewDialog.action === "rename") {
        dialog.focus({ preventScroll: true });
      } else {
        dialog.querySelector<HTMLElement>("[data-custom-view-initial-focus]")?.focus();
      }
    } else if (dialog.open) {
      dialog.close();

      const trigger = customViewDialogTriggerRef.current;

      if (trigger?.isConnected) {
        trigger.focus();
      } else {
        viewButtonRefs.current[selectedView]?.focus();
      }

      customViewDialogTriggerRef.current = null;
    }
  }, [customViewDialog, selectedView]);

  React.useEffect(() => {
    if (riskScreenEditorOpen) {
      riskScreenValueRef.current?.focus();
    }
  }, [riskScreenEditorOpen]);

  React.useEffect(() => {
    if (!statusValuePickerOpen) return;

    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (statusValuePickerRef.current?.contains(event.target as Node)) {
        return;
      }

      setStatusValuePickerOpen(false);
    };

    document.addEventListener("pointerdown", handleOutsidePointerDown);

    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointerDown);
    };
  }, [statusValuePickerOpen]);

  // Adapt the Playground's typed search configuration to the generic DataGrid API.
  const gridSearch: NonNullable<GridProps["search"]> = {
    label: "Search clients",
    placeholder: "Search clients",
    debounceMs: 300,

    scope: searchScope
      ? {
          selected: searchScope.selected.map((key) => SEARCH_COLUMN_KEYS[key]),
          zeroSelectedBehavior: searchScope.zeroSelectedBehavior,
          defaultSelected: searchScope.defaultSelected?.map((key) => SEARCH_COLUMN_KEYS[key]),
          rerunOnSelectionChange: searchScope.rerunOnSelectionChange,
          description: searchScope.description,

          onSelectionChange: (selected) => {
            const selectedKeys = selected
              .map((key) => SEARCHABLE_FIELD_KEYS_BY_COLUMN[key])
              .filter((key): key is SearchableFieldKey => key !== undefined);

            searchScope.onSelectionChange(selectedKeys);
          },
        }
      : undefined,

    onSearch: async ({ query, fields, signal }) => {
      // Preserve the Playground's simulated request latency.
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 350);
      });

      if (signal.aborted) return {};

      const permittedFields = fields
        .map((key) => SEARCHABLE_FIELD_KEYS_BY_COLUMN[key])
        .filter((key): key is SearchableFieldKey => key !== undefined);

      await searchScope?.onSearch?.(query, permittedFields);

      if (signal.aborted) return {};

      const normalizedQuery = query.trim().toLocaleLowerCase();

      const matches = CASELOAD_FULL.filter((row) =>
        permittedFields.some((key) =>
          SEARCHABLE_FIELD_VALUES[key](row).some((value) =>
            value.toLocaleLowerCase().includes(normalizedQuery),
          ),
        ),
      );

      if (signal.aborted) return {};

      setSearchResults(matches);

      return { total: matches.length };
    },

    onClear: () => {
      setSearchResults(null);
    },
  };
  const handleShowCriteria = () => {
    setCriteriaVisible(true);
    setEditorOpen(false);
  };

  const applyViewSelection = (view: SavedViewName) => {
    if (!allSavedViewNames.includes(view)) return;

    const nextConfig = savedViewConfigs[view];

    if (!nextConfig) return;

    // Load the destination view's saved configuration.
    setSelectedView(view);
    setViewConfig({ ...nextConfig });
    setCommittedSort([...nextConfig.sort]);
    setDraftSort([...nextConfig.sort]);
    setSort(getPrimarySort(nextConfig.sort));

    setEditorOpen(false);
    setCriteriaVisible(true);

    setPendingView(null);
    setViewAnnouncement(`${view} view selected. Saved settings loaded.`);
    focusSelectedViewRef.current = true;
  };

  const handleSelectView = (view: SavedViewName) => {
    if (view === selectedView || !allSavedViewNames.includes(view)) return;

    // Protect both unapplied editor changes and unsaved view-owned settings.
    if (draftModified || viewModified) {
      exitTriggerRef.current = document.activeElement as HTMLElement;
      setPendingView(view);
      setPendingExit("view");
      return;
    }

    applyViewSelection(view);
  };

  const handleOpenEditor = () => {
    if (simplePickerOpen && simpleDraftModified) {
      exitTriggerRef.current = document.activeElement as HTMLElement;
      setPendingExit("simple-sort");
      return;
    }

    setCriteriaVisible(true);
    setDraftSort([...committedSort]);
    setEditorOpen(true);
  };

  const handleHideCriteria = () => {
    const riskScreenDraftModified =
      riskScreenEditorOpen && draftRiskScreenValue !== committedRiskScreenValue;

    if (
      (editorOpen && draftModified) ||
      riskScreenDraftModified ||
      (simplePickerOpen && simpleDraftModified)
    ) {
      exitTriggerRef.current = document.activeElement as HTMLElement;
      setPendingExit("hide");
      return;
    }

    setEditorOpen(false);
    setRiskScreenEditorOpen(false);
    setDraftRiskScreenValue(committedRiskScreenValue);
    setDraftSimpleConditions([...committedSimpleConditions]);
    setSimplePickerOpen(false);
    setStatusValuePickerOpen(false);
    setActiveSimpleConditionId(null);
    setCriteriaVisible(false);
  };

  const handleCancelEditor = () => {
    if (draftModified) {
      exitTriggerRef.current = sortButtonRef.current;
      setPendingExit("cancel");
      return;
    }

    setEditorOpen(false);
  };

  const handleKeepEditing = () => {
    setPendingView(null);
    setPendingSortAction(null);
    setPendingExit(null);
  };

  const handleDismissConfirmation = () => {
    setPendingView(null);
    setPendingSortAction(null);
    setPendingExit(null);
  };
  const handleDiscardChanges = () => {
    const exitAction = pendingExit;
    const destination = pendingView;
    const sortAction = pendingSortAction;

    if (exitAction === "sort" && sortAction) {
      onSortChange?.(sortAction.sort);

      setDraftSort([...committedSort]);
      setPendingExit(null);
      setCommittedSort([sortAction.label]);
      setSort(sortAction.sort);
      setViewConfig((current) => ({
        ...current,
        sort: [sortAction.label],
      }));
      setEditorOpen(false);
      setPendingSortAction(null);
      setSortAnnouncement(`Sort draft discarded. ${sortAction.label} applied.`);
      return;
    }

    setDraftSort([...committedSort]);
    setPendingExit(null);

    if (exitAction === "hide") {
      setEditorOpen(false);
      setRiskScreenEditorOpen(false);
      setDraftRiskScreenValue(committedRiskScreenValue);
      setDraftSimpleConditions([...committedSimpleConditions]);
      setSimplePickerOpen(false);
      setStatusValuePickerOpen(false);
      setActiveSimpleConditionId(null);
      setCriteriaVisible(false);
    } else if (exitAction === "cancel") {
      setEditorOpen(false);
    } else if (exitAction === "simple-cancel") {
      setDraftSimpleConditions([...committedSimpleConditions]);
      setSimpleFilterPendingClear(null);
      setSimplePickerOpen(false);
      setStatusValuePickerOpen(false);
      setActiveSimpleConditionId(null);
    } else if (exitAction === "simple-sort") {
      setDraftSimpleConditions([...committedSimpleConditions]);
      setSimpleFilterPendingClear(null);
      setSimplePickerOpen(false);
      setStatusValuePickerOpen(false);
      setActiveSimpleConditionId(null);
      setCriteriaVisible(true);
      setDraftSort([...committedSort]);
      setEditorOpen(true);
    } else if (exitAction === "filter") {
      setEditorOpen(false);
      setCriteriaVisible(true);
      setDraftRiskScreenValue(committedRiskScreenValue);
      setRiskScreenEditorOpen(true);
    } else if (exitAction === "view" && destination) {
      applyViewSelection(destination);
    }
  };

  const handleApplyCriteria = () => {
    setCommittedSort([...draftSort]);
    setSort(getPrimarySort(draftSort));
    setViewConfig((current) => ({
      ...current,
      sort: [...draftSort],
    }));
    setEditorOpen(false);
    setPendingExit(null);
  };

  const handleOpenRenameView = (view: SavedViewName) => {
    if (!customViewNames.includes(view)) return;

    customViewDialogTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    setRenameViewName(view);
    setCustomViewError("");
    setCustomViewDialog({ action: "rename", view });
  };

  const handleOpenDeleteView = (view: SavedViewName) => {
    if (!customViewNames.includes(view)) return;

    customViewDialogTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    setCustomViewError("");
    setCustomViewDialog({ action: "delete", view });
  };

  const handleCloseCustomViewDialog = () => {
    setCustomViewDialog(null);
    setCustomViewError("");
  };

  const handleRenameSavedView = () => {
    if (customViewDialog?.action !== "rename") return;

    const previousName = customViewDialog.view;
    const name = renameViewName.trim();

    if (!customViewNames.includes(previousName)) return;

    if (!name) {
      setCustomViewError("Enter a view name.");
      return;
    }

    if (name.length > CUSTOM_VIEW_NAME_LIMIT) {
      setCustomViewError("View names cannot exceed 40 characters.");
      return;
    }

    if (Object.prototype.hasOwnProperty.call(Object.prototype, name)) {
      setCustomViewError("This view name is reserved. Choose another name.");
      return;
    }

    if (
      allSavedViewNames.some(
        (view) => view !== previousName && view.toLowerCase() === name.toLowerCase(),
      )
    ) {
      setCustomViewError("A view with this name already exists.");
      return;
    }

    if (name === previousName) {
      handleCloseCustomViewDialog();
      return;
    }

    const config = savedViewConfigs[previousName];

    if (!config) return;

    setSavedViewConfigs((current) => {
      const next = { ...current };

      delete next[previousName];

      next[name] = config;

      return next;
    });

    setCustomViewNames((current) => current.map((view) => (view === previousName ? name : view)));

    setPendingView((current) => (current === previousName ? name : current));

    setDestinationView((current) => (current === previousName ? name : current));

    if (selectedView === previousName) {
      setSelectedView(name);
      customViewDialogTriggerRef.current = null;
      focusSelectedViewRef.current = true;
    }

    handleCloseCustomViewDialog();

    setSavedViewNotification({
      message: `${previousName} renamed to ${name}.`,
    });
  };

  const handleDuplicateSavedView = (view: SavedViewName) => {
    if (!customViewNames.includes(view)) return;

    const sourceConfig = savedViewConfigs[view];

    if (!sourceConfig) return;

    if (viewModified || draftModified || simpleDraftModified) {
      setSavedViewNotification({
        message: "Save or discard your current changes before duplicating a view.",
      });
      return;
    }

    const existingNames = new Set(allSavedViewNames.map((name) => name.toLowerCase()));

    const createCopyName = (suffix: string) =>
      `${view.slice(0, CUSTOM_VIEW_NAME_LIMIT - suffix.length).trimEnd()}${suffix}`;

    let name = createCopyName(" (Copy)");
    let copyNumber = 2;

    while (existingNames.has(name.toLowerCase())) {
      name = createCopyName(` (Copy ${copyNumber})`);
      copyNumber += 1;
    }

    const nextConfig: SavedViewConfig = {
      ...sourceConfig,
      sort: [...sourceConfig.sort],
    };

    setSavedViewConfigs((current) => ({
      ...current,
      [name]: nextConfig,
    }));

    setCustomViewNames((current) => [...current, name]);

    setSelectedView(name);
    setViewConfig(nextConfig);
    setCommittedSort([...nextConfig.sort]);
    setDraftSort([...nextConfig.sort]);
    setSort(getPrimarySort(nextConfig.sort));

    setEditorOpen(false);
    setCriteriaVisible(true);
    setPendingView(null);

    setViewAnnouncement(`${name} view selected. Saved settings loaded.`);

    setSavedViewNotification({
      message: `${name} created and now showing.`,
    });

    focusSelectedViewRef.current = true;
  };

  const handleDeleteSavedView = () => {
    if (customViewDialog?.action !== "delete") return;

    const view = customViewDialog.view;

    if (!customViewNames.includes(view)) return;

    const deletingSelectedView = selectedView === view;

    if (deletingSelectedView && (viewModified || draftModified || simpleDraftModified)) {
      setCustomViewError("Save or discard your current changes before deleting this view.");
      return;
    }

    if (deletingSelectedView) {
      applyViewSelection("Overview");
      customViewDialogTriggerRef.current = null;
    }

    setSavedViewConfigs((current) => {
      const next = { ...current };

      delete next[view];

      return next;
    });

    setCustomViewNames((current) => current.filter((name) => name !== view));

    setPendingView((current) => (current === view ? null : current));

    setDestinationView((current) => (current === view ? "" : current));

    handleCloseCustomViewDialog();

    setSavedViewNotification({
      message: deletingSelectedView ? `${view} deleted. Showing Overview.` : `${view} deleted.`,
    });
  };

  const handleOpenSaveAsNew = () => {
    saveViewDialogTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    setNewViewName("");
    setSaveViewError("");
    setSaveViewDialog("new");
  };

  const handleOpenSaveToAnother = () => {
    saveViewDialogTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    setDestinationView("");
    setSaveViewError("");
    setSaveViewDialog("another");
  };

  const handleCloseSaveViewDialog = () => {
    setSaveViewDialog(null);
    setSaveViewError("");
  };

  const handleCreateSavedView = () => {
    const name = newViewName.trim();

    if (!name) {
      setSaveViewError("Enter a view name.");
      return;
    }

    if (Object.prototype.hasOwnProperty.call(Object.prototype, name)) {
      setSaveViewError("This view name is reserved. Choose another name.");
      return;
    }

    if (allSavedViewNames.some((view) => view.toLowerCase() === name.toLowerCase())) {
      setSaveViewError("A view with this name already exists.");
      return;
    }

    const nextConfig: SavedViewConfig = {
      ...viewConfig,
      sort: [...viewConfig.sort],
    };

    setSavedViewConfigs((current) => ({
      ...current,
      [name]: nextConfig,
    }));

    setCustomViewNames((current) => [...current, name]);
    setSelectedView(name);
    setViewConfig(nextConfig);

    setSaveViewDialog(null);
    setSaveViewError("");

    saveViewDialogTriggerRef.current = null;

    setSavedViewNotification({
      message: `${name} created and now showing.`,
      undo: {
        kind: "create",
        view: name,
        previousView: selectedView,
        previousConfig: {
          ...viewConfig,
          sort: [...viewConfig.sort],
        },
      },
    });

    focusSelectedViewRef.current = true;
  };

  const handleSaveToAnotherView = () => {
    if (!eligibleDestinationViews.includes(destinationView)) {
      setSaveViewError("Select an eligible destination view.");
      return;
    }

    const previousConfig = savedViewConfigs[destinationView];

    if (!previousConfig) {
      setSaveViewError("The destination view is unavailable.");
      return;
    }

    setSavedViewConfigs((current) => ({
      ...current,
      [destinationView]: {
        ...viewConfig,
        sort: [...viewConfig.sort],
      },
    }));

    setSaveViewDialog(null);
    setSaveViewError("");

    setSavedViewNotification({
      message: `${destinationView} saved.`,
      undo: {
        kind: "overwrite",
        view: destinationView,
        previousConfig: {
          ...previousConfig,
          sort: [...previousConfig.sort],
        },
      },
    });
  };

  const handleSaveView = () => {
    if (isProtectedView || !viewModified) return;

    const previousConfig = savedViewConfigs[selectedView];

    if (!previousConfig) return;

    setSavedViewConfigs((current) => ({
      ...current,
      [selectedView]: {
        ...viewConfig,
        sort: [...viewConfig.sort],
      },
    }));

    setSavedViewNotification({
      message: `${selectedView} saved.`,
      undo: {
        kind: "overwrite",
        view: selectedView,
        previousConfig: {
          ...previousConfig,
          sort: [...previousConfig.sort],
        },
      },
    });
  };

  const handleUndoSavedView = (notification: SavedViewNotificationEntry) => {
    const undo = notification.undo;

    if (!undo) return;

    if (undo.kind === "create") {
      if (!customViewNames.includes(undo.view)) return;

      if (selectedView === undo.view && (viewModified || draftModified)) {
        setSavedViewNotifications((current) =>
          current.map((entry) =>
            entry.id === notification.id
              ? {
                  ...entry,
                  message: "Revert your current changes before undoing view creation.",
                }
              : entry,
          ),
        );
        return;
      }

      setSavedViewConfigs((current) => {
        const next = { ...current };

        delete next[undo.view];

        return next;
      });

      setCustomViewNames((current) => current.filter((view) => view !== undo.view));

      if (selectedView === undo.view) {
        const previousConfig = undo.previousConfig;

        setSelectedView(undo.previousView);

        setViewConfig({
          ...previousConfig,
          sort: [...previousConfig.sort],
        });

        setCommittedSort([...previousConfig.sort]);
        setDraftSort([...previousConfig.sort]);
        setSort(getPrimarySort(previousConfig.sort));

        setEditorOpen(false);
        setPendingView(null);

        focusSelectedViewRef.current = true;
      }

      setSavedViewNotification({
        message: `Creation undone for ${undo.view}.`,
      });

      return;
    }

    setSavedViewConfigs((current) => ({
      ...current,
      [undo.view]: {
        ...undo.previousConfig,
        sort: [...undo.previousConfig.sort],
      },
    }));

    setSavedViewNotification({
      message: `Save undone for ${undo.view}.`,
    });
  };

  const handleRevertView = () => {
    const baseline = savedViewConfigs[selectedView];

    if (!baseline) return;

    setViewConfig({ ...baseline, sort: [...baseline.sort] });
    setCommittedSort([...baseline.sort]);
    setDraftSort([...baseline.sort]);
    setSort(getPrimarySort(baseline.sort));
  };

  const handleHeaderSortChange = (next: GridSort | null) => {
    if (!next) return;

    const labelByKey: Record<string, (direction: GridSort["direction"]) => string> = {
      name: (direction) => (direction === "ascending" ? "Name · A to Z" : "Name · Z to A"),
      phq9: (direction) =>
        direction === "descending" ? "PHQ-9 · High to Low" : "PHQ-9 · Low to High",
      cssrs: (direction) =>
        direction === "ascending"
          ? "Risk Screen · Declared order"
          : "Risk Screen · Reverse declared order",
      risk: (direction) =>
        direction === "descending" ? "Priority · High to Low" : "Priority · Low to High",
      due: (direction) =>
        direction === "ascending"
          ? "Next Contact · Soonest first"
          : "Next Contact · Newest to Oldest",
    };

    const nextLabel = labelByKey[next.key]?.(next.direction);
    if (!nextLabel) return;

    const nextCommittedSort = [nextLabel];
    const changesCommittedSort =
      JSON.stringify(nextCommittedSort) !== JSON.stringify(committedSort);

    if (editorOpen && draftModified && changesCommittedSort) {
      setPendingSortAction({ sort: next, label: nextLabel });
      setPendingExit("sort");
      return;
    }

    onSortChange?.(next);
    setCommittedSort(nextCommittedSort);
    setSort(getPrimarySort(nextCommittedSort));
    setViewConfig((current) => ({
      ...current,
      sort: nextCommittedSort,
    }));
    setSortAnnouncement(`Sorted by ${nextLabel}.`);
  };

  const sortRules: GridSort[] = committedSort.flatMap((label): GridSort[] => {
    switch (label) {
      case "Priority · High to Low":
        return [{ key: "risk", direction: "descending" }];
      case "Priority · Low to High":
        return [{ key: "risk", direction: "ascending" }];
      case "Name · A to Z":
        return [{ key: "name", direction: "ascending" }];
      case "Name · Z to A":
        return [{ key: "name", direction: "descending" }];
      case "Next Contact · Soonest first":
        return [{ key: "due", direction: "ascending" }];
      case "Next Contact · Newest to Oldest":
        return [{ key: "due", direction: "descending" }];
      case "PHQ-9 · High to Low":
        return [{ key: "phq9", direction: "descending" }];
      case "PHQ-9 · Low to High":
        return [{ key: "phq9", direction: "ascending" }];
      case "Risk Screen · Declared order":
        return [{ key: "cssrs", direction: "ascending" }];
      case "Risk Screen · Reverse declared order":
        return [{ key: "cssrs", direction: "descending" }];
      default:
        return [];
    }
  });

  const sortedRows = sortRules.reduceRight((currentRows, rule) => {
    const column = CASELOAD_COLUMNS.find((candidate) => candidate.key === rule.key);
    return sortGridRows(currentRows, column, rule.direction);
  }, searchResults ?? CASELOAD_FULL);

  const rows = sortedRows.slice(0, 12);

  const coverage = {
    shown: rows.length,
    total: searchResults?.length ?? CASELOAD_FULL.length,
    noun: "clients",
  };
  return (
    <>
      <div className="w-full">
        <Grid
          savedViews={{
            items: visibleSavedViewNames.map((view) => ({
              key: view,
              label: view,
              dirty: selectedView === view && viewModified,
              summary: savedViewConfigs[view]
                ? getSavedViewSummary(view, savedViewConfigs[view])
                : undefined,
            })),
            moreItems: overflowSavedViewNames.map((view) => ({
              key: view,
              label: view,
              dirty: selectedView === view && viewModified,
              summary: savedViewConfigs[view]
                ? getSavedViewSummary(view, savedViewConfigs[view])
                : undefined,
            })),
            moreStatus: "ready",
            customViewActions: {
              onRename: handleOpenRenameView,
              onDuplicate: handleDuplicateSavedView,
              onDelete: handleOpenDeleteView,
            },
            saveChanges: {
              modified: viewModified,
              saveDisabled: isProtectedView,
              saveDisabledReason: isProtectedView ? "The Overview view is protected." : undefined,
              onSave: handleSaveView,
              onSaveAsNew: handleOpenSaveAsNew,
              onSaveToAnother: handleOpenSaveToAnother,
              onRevert: handleRevertView,
            },
            selectedKey: selectedView,
            onSelectionChange: handleSelectView,
            onTriggerRef: (key, element) => {
              viewButtonRefs.current[key] = element;
            },
          }}
          search={gridSearch}
          filter={{
            open: simplePickerOpen,
            onOpen: openSimpleFieldPicker,
          }}
          sortAction={{
            open: editorOpen,
            onOpen: handleOpenEditor,
            onTriggerRef: (element) => {
              sortButtonRef.current = element;
            },
          }}
          viewSettings={{
            modified: viewConfig.density !== savedBaseline.density,

            viewName: selectedView,
            nameLocked: isProtectedView,

            onDensityChange: (density) =>
              setViewConfig((current) => ({
                ...current,
                density:
                  density === "compact"
                    ? "Compact"
                    : density === "regular"
                      ? "Regular"
                      : "Comfortable",
              })),

            onOpenGroup: handleOpenGroupEditor,

            filterSummary:
              appliedFilterCount === 0
                ? "No filters"
                : `${appliedFilterCount} ${appliedFilterCount === 1 ? "filter" : "filters"}`,

            groupSummary: group ? getGroupFieldLabel(group.key) : "Not grouped",

            sortSummary:
              committedSort.length > 0
                ? `${committedSort[0]}${
                    committedSort.length > 1 ? ` +${committedSort.length - 1}` : ""
                  }`
                : "Not sorted",
          }}
          fullScreen
          collapsibleToolbar
          criteriaVisibility={{
            visible: criteriaVisible,
            onVisibilityChange: (visible) => {
              if (visible) {
                handleShowCriteria();
              } else {
                handleHideCriteria();
              }
            },
          }}
          density={
            viewConfig.density === "Compact"
              ? "compact"
              : viewConfig.density === "Regular"
                ? "regular"
                : "comfortable"
          }
          columns={selectedView === "Patients" ? CASELOAD_COLUMNS_DOC : CASELOAD_COLUMNS_WIDE}
          rows={rows}
          coverage={coverage}

          toolbar={
            viewAnnouncement ? (
              <span className="sr-only" role="status" aria-live="polite">
                {viewAnnouncement}
              </span>
            ) : undefined
          }

          filterPanel={
            criteriaVisible ? (
              <>
                {editorOpen ? (
                  <div className="rounded-lg border border-[var(--zb-grid-rule)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-sm font-semibold">Sort configuration</span>
                      <div className="flex gap-2 text-xs">
                        <button
                          type="button"
                          onClick={handleCancelEditor}
                          className="cursor-pointer rounded-md px-3 py-1.5 text-[var(--zb-grid-muted)] transition-colors hover:bg-[var(--zb-grid-sunk)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={draftSort.length === 0 || !draftModified}
                          onClick={handleApplyCriteria}
                          className="cursor-pointer rounded-md border border-[var(--zb-grid-rule)] bg-[var(--zb-grid-sunk)] px-3 py-1.5 font-semibold transition-colors hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:opacity-100"
                        >
                          Apply
                        </button>
                      </div>
                    </div>

                    <p className="mt-3 text-xs text-[var(--zb-grid-muted)]">
                      Sorts are applied from top to bottom.
                    </p>

                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {draftSort.map((item, index) => (
                        <div
                          key={`${item}-${index}`}
                          className="flex items-center justify-between gap-2 rounded-md border border-[var(--zb-grid-rule)] p-3 text-xs"
                        >
                          <span>{item}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${item}`}
                            title="Remove sort"
                            onClick={() =>
                              setDraftSort((current) => current.filter((_, i) => i !== index))
                            }
                            className="cursor-pointer text-[var(--zb-grid-muted)] hover:text-[var(--zb-grid-ink)]"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="mt-3 flex gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setDraftSort((current) =>
                            current.includes("Next Contact · Newest to Oldest")
                              ? current
                              : [...current, "Next Contact · Newest to Oldest"],
                          )
                        }
                        className="cursor-pointer font-medium text-[var(--zb-grid-muted)] transition-colors hover:text-[var(--zb-grid-ink)]"
                      >
                        + Add Sort
                      </button>
                      <button
                        type="button"
                        className="cursor-pointer text-[var(--zb-grid-muted)] transition-colors hover:text-[var(--zb-grid-ink)]"
                      >
                        Clear All
                      </button>
                    </div>
                  </div>
                ) : null}

                {simplePickerOpen ? (
                  <div className="rounded-lg border border-[var(--zb-grid-rule)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-sm font-semibold">Add Simple Filter</span>
                      <div className="flex gap-2 text-xs">
                        <button
                          type="button"
                          onClick={handleCancelSimpleFilter}
                          className="cursor-pointer rounded-md px-3 py-1.5 text-[var(--zb-grid-muted)] hover:bg-[var(--zb-grid-sunk)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={!simpleDraftValid}
                          onClick={addSimpleConditionToAdvanced}
                          className="cursor-pointer rounded-md border border-[var(--zb-grid-rule)] px-3 py-1.5 font-medium disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {committedAdvancedConditions.length === 0
                            ? "Convert to Advanced Filter"
                            : "Add to Advanced Filter"}
                        </button>
                        {simpleFilterPendingClear ? (
                          <button
                            type="button"
                            onClick={clearSimpleFilter}
                            className="cursor-pointer rounded-md border border-red-300 bg-red-50 px-3 py-1.5 font-semibold text-red-700 hover:bg-red-100"
                          >
                            Clear filter
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!simpleDraftValid || !simpleDraftModified}
                            onClick={applySimpleConditions}
                            className="cursor-pointer rounded-md border border-[var(--zb-grid-rule)] bg-[var(--zb-grid-sunk)] px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Apply
                          </button>
                        )}
                      </div>
                    </div>
                    <FilterFieldPicker
                      label="Simple filter fields"
                      selectedField={
                        draftSimpleConditions.find(
                          (condition) => condition.id === activeSimpleConditionId,
                        )?.field ?? null
                      }
                      usage={filterUsage}
                      onSelect={selectSimpleField}
                    />

                    {activeSimpleCondition?.field === "status" ? (
                      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto] sm:items-end">
                        <div className="grid min-w-0 gap-1">
                          <span className="text-xs font-medium text-muted-foreground">Field</span>
                          <div className="rounded-md border px-3 py-2 text-sm">Status</div>
                        </div>

                        <div className="grid min-w-0 gap-1">
                          <span className="text-xs font-medium text-muted-foreground">
                            Operator
                          </span>
                          <div className="rounded-md border px-3 py-2 text-sm">
                            {activeSimpleCondition.operator === "is-any-of"
                              ? "is any of (illustrative)"
                              : "is"}
                          </div>
                        </div>

                        <div className="grid min-w-0 gap-1">
                          <span className="text-xs font-medium text-muted-foreground">Value</span>
                          <div ref={statusValuePickerRef} className="relative min-w-0">
                            <button
                              type="button"
                              className="flex w-full min-w-0 items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm"
                              aria-expanded={statusValuePickerOpen}
                              onClick={() => setStatusValuePickerOpen((open) => !open)}
                            >
                              <span className="truncate">
                                {activeSimpleCondition.value?.length
                                  ? activeSimpleCondition.value.join(", ")
                                  : "Select a value"}
                              </span>
                              <span aria-hidden="true">⌄</span>
                            </button>

                            {statusValuePickerOpen ? (
                              <div className="absolute left-0 top-full z-20 mt-1 w-full rounded-md border bg-paper p-2 text-ink shadow-md">
                                <div className="flex items-center justify-between px-2 py-2">
                                  <span className="text-sm font-medium">Statuses</span>
                                  <label className="flex cursor-pointer items-center gap-2 text-sm">
                                    <input
                                      type="checkbox"
                                      checked={
                                        activeSimpleCondition.value?.length ===
                                        STATUS_FILTER_VALUES.length
                                      }
                                      onChange={selectAllStatusValues}
                                    />
                                    Select all
                                  </label>
                                </div>

                                {STATUS_FILTER_VALUES.map((value) => (
                                  <label
                                    key={value}
                                    className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-sm hover:bg-muted"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={
                                        activeSimpleCondition.value?.includes(value) ?? false
                                      }
                                      onChange={() => selectStatusValue(value)}
                                    />
                                    {value}
                                  </label>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex justify-end sm:pb-0.5">
                          <button
                            type="button"
                            aria-label={`Delete ${activeSimpleCondition.field} filter`}
                            title="Delete filter"
                            onClick={() => {
                              const committedCondition = committedSimpleConditions.find(
                                (condition) => condition.id === activeSimpleCondition.id,
                              );

                              setSimpleFilterPendingClear(
                                committedCondition && (committedCondition.value?.length ?? 0) > 0
                                  ? committedCondition
                                  : null,
                              );

                              setDraftSimpleConditions([
                                {
                                  id: activeSimpleCondition.id,
                                  field: "status",
                                },
                              ]);
                              setActiveSimpleConditionId(null);
                              setStatusValuePickerOpen(false);
                            }}
                            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-md border text-[var(--zb-grid-muted)] hover:bg-muted hover:text-destructive"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {activeSimpleCondition?.field === "phq9" ? (
                      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto] sm:items-start">
                        <label className="grid min-w-0 gap-1 text-xs">
                          <span className="font-medium text-muted-foreground">Field</span>
                          <input
                            aria-label="Filter field"
                            value="PHQ-9"
                            readOnly
                            className="rounded-md border border-[var(--zb-grid-rule)] bg-[var(--zb-grid-sunk)] px-3 py-2 text-sm"
                          />
                        </label>

                        <label className="grid min-w-0 gap-1 text-xs">
                          <span className="font-medium text-muted-foreground">Operator</span>
                          <input
                            aria-label="Filter operator"
                            value="Greater than or equal to (≥)"
                            readOnly
                            className="rounded-md border border-[var(--zb-grid-rule)] bg-[var(--zb-grid-sunk)] px-3 py-2 text-sm"
                          />
                          <span className="text-[var(--zb-grid-muted)]">
                            Illustrative operator — awaiting specification confirmation
                          </span>
                        </label>

                        <label className="grid min-w-0 gap-1 text-xs">
                          <span className="font-medium text-muted-foreground">Value</span>
                          <input
                            type="number"
                            aria-label="PHQ-9 numeric value"
                            value={activeSimpleCondition.numericValue ?? ""}
                            onChange={(event) => {
                              setDraftSimpleConditions((current) =>
                                current.map((condition) =>
                                  condition.id === activeSimpleCondition.id
                                    ? { ...condition, numericValue: event.target.value }
                                    : condition,
                                ),
                              );
                            }}
                            placeholder="Enter a number"
                            className="w-full rounded-md border border-[var(--zb-grid-rule,#e2e8f0)] bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-[var(--zb-focus-ring,#059478)] focus:ring-1 focus:ring-[var(--zb-focus-ring,#059478)]"
                          />
                        </label>

                        <div className="flex justify-end sm:pb-0.5">
                          <button
                            type="button"
                            aria-label="Delete PHQ-9 filter"
                            title="Delete filter"
                            onClick={() => {
                              setDraftSimpleConditions((current) =>
                                current.filter(
                                  (condition) => condition.id !== activeSimpleCondition.id,
                                ),
                              );
                              setActiveSimpleConditionId(null);
                            }}
                            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-md border text-[var(--zb-grid-muted)] hover:bg-muted hover:text-destructive"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {activeSimpleCondition?.field === "due" ? (
                      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_auto] sm:items-end">
                        <div className="grid min-w-0 gap-1">
                          <span className="text-xs font-medium text-muted-foreground">Field</span>
                          <div className="rounded-md border px-3 py-2 text-sm">Next Contact</div>
                        </div>

                        <div className="grid min-w-0 gap-1">
                          <span className="text-xs font-medium text-muted-foreground">
                            Date selection
                          </span>
                          <button
                            type="button"
                            aria-pressed={activeSimpleCondition.operator === "date-range"}
                            onClick={() => {
                              setDraftSimpleConditions((current) =>
                                current.map((condition) =>
                                  condition.id === activeSimpleCondition.id
                                    ? {
                                        ...condition,
                                        operator: "date-range",
                                        dateRange: condition.dateRange ?? {
                                          start: null,
                                          end: null,
                                        },
                                      }
                                    : condition,
                                ),
                              );
                            }}
                            className="rounded-md border border-[var(--zb-grid-rule)] px-3 py-2 text-left text-sm hover:bg-[var(--zb-grid-sunk)]"
                          >
                            Date range
                          </button>
                        </div>

                        <div className="flex justify-end sm:pb-0.5">
                          <button
                            type="button"
                            aria-label="Delete Next Contact filter"
                            title="Delete filter"
                            onClick={() => {
                              setDraftSimpleConditions((current) =>
                                current.filter(
                                  (condition) => condition.id !== activeSimpleCondition.id,
                                ),
                              );
                              setActiveSimpleConditionId(null);
                            }}
                            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-md border text-[var(--zb-grid-muted)] hover:bg-muted hover:text-destructive"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </button>
                        </div>

                        {activeSimpleCondition.operator === "date-range" ? (
                          <div className="min-w-0 sm:col-start-2 sm:max-w-[420px]">
                            <DateRangeField
                              label="Next Contact date range"
                              startLabel="Start date"
                              endLabel="End date"
                              now={plainDate(2026, 10, 1)}
                              commit="explicit"
                              value={
                                activeSimpleCondition.dateRange ?? {
                                  start: null,
                                  end: null,
                                }
                              }
                              onChange={(dateRange) => {
                                setDraftSimpleConditions((current) =>
                                  current.map((condition) =>
                                    condition.id === activeSimpleCondition.id
                                      ? { ...condition, dateRange }
                                      : condition,
                                  ),
                                );
                              }}
                            />
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {activeSimpleConditionId ? (
                      <p className="mt-2 text-xs text-[var(--zb-grid-muted)]">
                        {
                          FILTER_FIELDS.find(
                            (field) =>
                              field.key ===
                              draftSimpleConditions.find(
                                (condition) => condition.id === activeSimpleConditionId,
                              )?.field,
                          )?.label
                        }{" "}
                        is selected for this Simple condition.
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {simpleFilterUndo ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--zb-grid-rule)] bg-[var(--zb-grid-sunk)] px-4 py-3 text-sm"
                  >
                    <span>Simple filter cleared.</span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={undoSimpleFilterClear}
                        className="cursor-pointer font-semibold text-[var(--zb-grid-ink)] hover:underline"
                      >
                        Undo
                      </button>
                      <button
                        type="button"
                        aria-label="Close notification"
                        onClick={() => setSimpleFilterUndo(null)}
                        className="cursor-pointer text-[var(--zb-grid-muted)] hover:text-[var(--zb-grid-ink)]"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                ) : null}

                {advancedEditorOpen ? (
                  <div className="rounded-lg border border-[var(--zb-grid-rule)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-sm font-semibold">Advanced Filter</span>
                      <div className="flex gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setDraftAdvancedConditions([...committedAdvancedConditions]);
                            setAdvancedPickerConditionId(null);
                            setPendingAdvancedSimpleTransfer(null);
                            setAdvancedEditorOpen(false);
                          }}
                          className="cursor-pointer rounded-md px-3 py-1.5 text-[var(--zb-grid-muted)] hover:bg-[var(--zb-grid-sunk)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={applyAdvancedConditions}
                          className="cursor-pointer rounded-md border border-[var(--zb-grid-rule)] bg-[var(--zb-grid-sunk)] px-3 py-1.5 font-semibold"
                        >
                          Apply
                        </button>
                      </div>
                    </div>

                    <div
                      ref={advancedConditionStackRef}
                      className="mt-3 grid max-h-64 gap-2 overflow-y-auto"
                    >
                      {draftAdvancedConditions.map((condition, index) => {
                        const field = FILTER_FIELDS.find((item) => item.key === condition.field);

                        return (
                          <div
                            key={condition.id}
                            className="flex flex-wrap items-center gap-3 rounded-md bg-[var(--zb-grid-sunk)] p-3"
                          >
                            <span className="text-xs text-[var(--zb-grid-muted)]">
                              Condition {index + 1}
                            </span>
                            <button
                              type="button"
                              aria-label={`Change field for condition ${index + 1}: ${field?.label ?? condition.field}`}
                              aria-pressed={advancedPickerConditionId === condition.id}
                              onClick={() => openAdvancedFieldPicker(condition.id)}
                              className="min-w-0 flex-1 rounded-md border border-[var(--zb-grid-rule)] bg-paper px-3 py-2 text-left text-sm text-ink hover:opacity-80"
                            >
                              <span className="break-words">{field?.label ?? condition.field}</span>
                              {condition.operator === "is" ? (
                                <span className="ml-2 text-sm text-[var(--zb-grid-ink)]">Is</span>
                              ) : null}
                              {condition.value?.length ? (
                                <span className="ml-2 text-sm font-medium text-[var(--zb-grid-ink)]">
                                  {condition.value.join(", ")}
                                </span>
                              ) : null}
                              <span className="ml-2 text-xs text-[var(--zb-grid-muted)]">
                                Change field
                              </span>
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove condition ${index + 1}`}
                              onClick={() => {
                                setDraftAdvancedConditions((current) =>
                                  current.filter((item) => item.id !== condition.id),
                                );
                                if (advancedPickerConditionId === condition.id) {
                                  setAdvancedPickerConditionId(null);
                                }
                              }}
                              className="rounded-md border border-[var(--zb-grid-rule)] px-3 py-2 text-sm text-[var(--zb-grid-muted)] hover:bg-[var(--zb-grid-hover)]"
                            >
                              Remove
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const id = `advanced-new-${draftAdvancedConditions.length + 1}`;
                        setDraftAdvancedConditions((current) => [
                          ...current,
                          { id, field: "program" },
                        ]);
                        setAdvancedPickerConditionId(id);
                      }}
                      className="mt-3 cursor-pointer text-sm font-medium text-[var(--zb-grid-muted)] hover:text-[var(--zb-grid-ink)]"
                    >
                      + Add condition
                    </button>

                    {advancedPickerConditionId ? (
                      <div className="mt-4 rounded-md border border-[var(--zb-grid-rule)] p-3">
                        <p className="text-sm font-medium">Select field for condition</p>
                        <FilterFieldPicker
                          label="Advanced filter fields"
                          selectedField={
                            draftAdvancedConditions.find(
                              (condition) => condition.id === advancedPickerConditionId,
                            )?.field ?? null
                          }
                          usage={filterUsage}
                          onSelect={selectAdvancedField}
                        />
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {riskScreenEditorOpen ? (
                  <div className="rounded-lg border border-[var(--zb-grid-rule)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-sm font-semibold">Simple Filter</span>
                      <div className="flex gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setDraftRiskScreenValue(committedRiskScreenValue);
                            setRiskScreenEditorOpen(false);
                          }}
                          className="cursor-pointer rounded-md px-3 py-1.5 text-[var(--zb-grid-muted)] transition-colors hover:bg-[var(--zb-grid-sunk)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={!draftRiskScreenValue}
                          onClick={handleApplyRiskScreenFilter}
                          className="cursor-pointer rounded-md border border-[var(--zb-grid-rule)] bg-[var(--zb-grid-sunk)] px-3 py-1.5 font-semibold transition-colors hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Apply
                        </button>
                      </div>
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-3">
                      <label className="grid gap-1 text-xs">
                        <span className="font-medium">Field</span>
                        <input
                          aria-label="Filter field"
                          value="Risk Screen"
                          readOnly
                          className="rounded-md border border-[var(--zb-grid-rule)] bg-[var(--zb-grid-sunk)] px-3 py-2"
                        />
                      </label>

                      <label className="grid gap-1 text-xs">
                        <span className="font-medium">Operator</span>
                        <input
                          aria-label="Filter operator"
                          value="is"
                          readOnly
                          className="rounded-md border border-[var(--zb-grid-rule)] bg-[var(--zb-grid-sunk)] px-3 py-2"
                        />
                      </label>

                      <label className="grid gap-1 text-xs">
                        <span className="font-medium">Value</span>
                        <select
                          ref={riskScreenValueRef}
                          aria-label="Risk Screen value"
                          value={draftRiskScreenValue ?? ""}
                          onChange={(event) => setDraftRiskScreenValue(event.target.value || null)}
                          className="rounded-md border border-[var(--zb-grid-rule)] bg-paper px-3 py-2 text-ink"
                        >
                          <option value="">Select a value</option>
                          {[
                            "Ideation with plan",
                            "Ideation, no plan",
                            "Passive ideation",
                            "None reported",
                          ].map((value) => (
                            <option key={value} value={value}>
                              {value}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <p className="mt-2 text-xs text-[var(--zb-grid-muted)]">
                      Choose a Risk Screen value before applying this filter.
                    </p>
                  </div>
                ) : null}
                {groupEditorOpen ? (
                  <div className="rounded-lg border border-[var(--zb-grid-rule)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-sm font-semibold">Group Editor</span>
                      <div className="flex gap-2 text-xs">
                        <button
                          type="button"
                          onClick={handleCancelGroupEditor}
                          className="cursor-pointer rounded-md px-3 py-1.5 text-[var(--zb-grid-muted)] hover:bg-[var(--zb-grid-sunk)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleApplyGroup}
                          className="cursor-pointer rounded-md border border-[var(--zb-grid-rule)] bg-[var(--zb-grid-sunk)] px-3 py-1.5 font-semibold"
                        >
                          Apply
                        </button>
                      </div>
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <label className="grid gap-1 text-xs">
                        <span className="font-medium">Field</span>
                        <select
                          aria-label="Group field"
                          value={draftGroup?.key ?? ""}
                          onChange={(event) =>
                            setDraftGroup(
                              event.target.value
                                ? {
                                    key: event.target.value,
                                    direction: draftGroup?.direction ?? "ascending",
                                  }
                                : null,
                            )
                          }
                          className="rounded-md border border-[var(--zb-grid-rule)] bg-paper px-3 py-2 text-ink"
                        >
                          <option value="">No grouping</option>
                          <option value="cssrs">Risk Screen</option>
                          <option value="program">Program</option>
                        </select>
                      </label>

                      <label className="grid gap-1 text-xs">
                        <span className="font-medium">Direction</span>
                        <select
                          aria-label="Group direction"
                          value={draftGroup?.direction ?? "ascending"}
                          disabled={!draftGroup}
                          onChange={(event) =>
                            setDraftGroup((current) =>
                              current
                                ? {
                                    ...current,
                                    direction: event.target.value as DataGridGroup["direction"],
                                  }
                                : current,
                            )
                          }
                          className="rounded-md border border-[var(--zb-grid-rule)] bg-paper px-3 py-2 text-ink disabled:opacity-50"
                        >
                          <option value="ascending">A to Z</option>
                          <option value="descending">Z to A</option>
                        </select>
                      </label>
                    </div>
                    <p className="mt-2 text-xs text-[var(--zb-grid-muted)]">
                      Grouping changes the committed criterion. The row hierarchy is not part of
                      this preview.
                    </p>
                  </div>
                ) : null}
              </>
            ) : null
          }
          criteria={
            <div className="flex w-full flex-nowrap items-center gap-2 overflow-x-auto text-xs [&>*]:shrink-0">
              {group ? (
                <button
                  type="button"
                  title={`Grouped by ${getGroupFieldLabel(group.key)}, ${getGroupDirectionLabel(group.direction)}. Activate to edit grouping.`}
                  aria-label={`Grouped by ${getGroupFieldLabel(group.key)}, ${getGroupDirectionLabel(group.direction)}. Activate to edit grouping.`}
                  onClick={handleOpenGroupEditor}
                  className="cursor-pointer rounded-md bg-[var(--zb-grid-sunk)] px-3 py-2 hover:opacity-80"
                >
                  Group by: {getGroupFieldLabel(group.key)}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() =>
                  setViewConfig((current) => ({
                    ...current,
                    columns:
                      current.columns === savedBaseline.columns
                        ? current.columns === "Wide"
                          ? "Compact"
                          : "Wide"
                        : savedBaseline.columns,
                  }))
                }
                className={`cursor-pointer rounded-md border px-3 py-2 ${
                  viewConfig.columns !== savedBaseline.columns
                    ? "border-[var(--zb-grid-ink)] bg-[var(--zb-grid-sunk)] text-[var(--zb-grid-ink)]"
                    : "border-[var(--zb-grid-rule)] bg-[var(--zb-grid-sunk)]"
                }`}
              >
                Columns: {viewConfig.columns}
              </button>
              <button
                type="button"
                onClick={handleOpenEditor}
                aria-label={`Edit Sort criteria. ${committedSort.length} ${
                  committedSort.length === 1 ? "field" : "fields"
                } currently applied.`}
                className={`cursor-pointer rounded-md px-3 py-2 transition-colors ${
                  editorOpen
                    ? "border border-[var(--zb-grid-accent)] bg-[var(--zb-grid-sunk)] font-semibold"
                    : "bg-[var(--zb-grid-sunk)] hover:opacity-80"
                }`}
              >
                Sort: {committedSort.length} {committedSort.length === 1 ? "field" : "fields"}
              </button>
              {committedAdvancedConditions.length > 0 ? (
                <button
                  type="button"
                  onClick={openAdvancedEditor}
                  className="cursor-pointer rounded-md bg-[var(--zb-grid-sunk)] px-3 py-2 hover:opacity-80"
                >
                  Advanced filter: {committedAdvancedConditions.length} rules
                </button>
              ) : null}
              <button
                type="button"
                onClick={openSimpleFieldPicker}
                className="cursor-pointer rounded-md border border-[var(--zb-grid-rule)] bg-[var(--zb-grid-sunk)] px-3 py-2 font-semibold hover:opacity-80"
              >
                Add Filter
              </button>
              <span className="rounded-md bg-[var(--zb-grid-sunk)] px-3 py-2">
                Status: Archived
              </span>
              {committedSimpleConditions
                .filter(
                  (condition) => condition.field === "status" && (condition.value?.length ?? 0) > 0,
                )
                .map((condition) => (
                  <button
                    key={condition.id}
                    type="button"
                    aria-label={`Edit Status filter: ${condition.value?.join(", ")}`}
                    onClick={() => openSimpleFilterEditor(condition.id)}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-xs transition-colors ${
                      simplePickerOpen &&
                      (activeSimpleConditionId === condition.id ||
                        simpleFilterPendingClear?.id === condition.id)
                        ? "border-[var(--zb-grid-ink)] bg-[var(--zb-grid-sunk)] font-semibold"
                        : "border-[var(--zb-grid-ink)] hover:bg-[var(--zb-grid-sunk)]"
                    }`}
                  >
                    Status: {condition.value?.join(", ")}
                  </button>
                ))}
              {committedRiskScreenValue && (
                <span className="rounded-md bg-[var(--zb-grid-sunk)] px-3 py-2">
                  Risk Screen: {committedRiskScreenValue}
                </span>
              )}
            </div>
          }

          maxHeight="20rem"
          identify={identify}
          sort={sort}
          group={group}
          onGroupChange={handleCommitGroup}
          onFilterColumn={handleOpenRiskScreenFilter}
          columnPinning={columnPinning}
          onColumnPinningChange={setColumnPinning}
          sortRanks={sortRules}
          onClearSort={(columnKey) => {
            const nextCommittedSort = committedSort.filter((label) => {
              switch (label) {
                case "Name · A to Z":
                case "Name · Z to A":
                  return columnKey !== "name";
                case "PHQ-9 · High to Low":
                case "PHQ-9 · Low to High":
                  return columnKey !== "phq9";
                case "Risk Screen · Declared order":
                case "Risk Screen · Reverse declared order":
                  return columnKey !== "cssrs";
                case "Priority · High to Low":
                case "Priority · Low to High":
                  return columnKey !== "risk";
                case "Next Contact · Soonest first":
                case "Next Contact · Newest to Oldest":
                  return columnKey !== "due";
                default:
                  return true;
              }
            });

            setCommittedSort(nextCommittedSort);
            setSort(getPrimarySort(nextCommittedSort));
            setViewConfig((current) => ({
              ...current,
              sort: nextCommittedSort,
            }));
          }}
          onSortChange={handleHeaderSortChange}
          selectedKeys={selected}
          onSelectionChange={(keys) => {
            setSelected(keys);
            onSelectionChange?.(keys);
          }}
          bulkActions={(picked) => (
            <button type="button" className="oxw__btn">
              Assign clinician · {picked.length}
            </button>
          )}
          arrivals={held}
          arrivalsAt="11:47"
          onAdmitArrivals={(arrived) => {
            setHeld([]);
            onAdmitArrivals?.(arrived);
          }}
          onReachEnd={onReachEnd}
          exhausted
          {...rest}
        />

        {savedViewNotifications.length > 0 ? (
          <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex max-h-[calc(100dvh-2rem)] w-[324px] max-w-[calc(100vw-2rem)] flex-col gap-2 overflow-y-auto">
            {savedViewNotifications.map((notification) => (
              <div
                key={notification.id}
                className="pointer-events-auto flex items-center gap-2 rounded-lg bg-[#111827] px-3 py-3 text-xs font-semibold leading-[18px] text-white shadow-md"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#99f6e4]"
                />

                <span
                  role="status"
                  aria-live="polite"
                  aria-atomic="true"
                  className="min-w-0 flex-1 break-words"
                >
                  {notification.message}
                </span>

                {notification.undo ? (
                  <button
                    type="button"
                    onClick={() => {
                      viewButtonRefs.current[selectedView]?.focus();
                      handleUndoSavedView(notification);
                    }}
                    className="shrink-0 cursor-pointer rounded-sm border-0 bg-transparent font-semibold text-[#99f6e4] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    Undo
                  </button>
                ) : null}

                <button
                  type="button"
                  aria-label="Close saved view notification"
                  onClick={() => {
                    viewButtonRefs.current[selectedView]?.focus();
                    dismissSavedViewNotification(notification.id);
                  }}
                  className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-sm border-0 bg-transparent p-0 text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        ) : null}

        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {groupAnnouncement}
        </div>

        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {sortAnnouncement}
        </div>
      </div>

      <dialog
        ref={saveViewDialogRef}
        aria-labelledby={saveViewDialogTitleId}
        aria-describedby={saveViewDialogDescriptionId}
        onCancel={(event) => {
          event.preventDefault();
          handleCloseSaveViewDialog();
        }}
        className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-rule bg-paper p-5 text-ink shadow-xl backdrop:bg-black/40"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();

            if (saveViewDialog === "new") {
              handleCreateSavedView();
            } else if (saveViewDialog === "another") {
              handleSaveToAnotherView();
            }
          }}
        >
          <h2 id={saveViewDialogTitleId} className="text-base font-semibold">
            {saveViewDialog === "new" ? "Save as new view" : "Save to another view"}
          </h2>

          <p id={saveViewDialogDescriptionId} className="mt-2 text-sm text-[var(--zb-grid-muted)]">
            {saveViewDialog === "new"
              ? "Create a new saved view using your current view settings."
              : "Replace another view’s saved settings with your current view settings."}
          </p>

          <div className="mt-5">
            {saveViewDialog === "new" ? (
              <>
                <label htmlFor={saveViewFieldId} className="mb-2 block text-sm font-medium">
                  View name
                </label>

                <input
                  id={saveViewFieldId}
                  data-save-view-initial-focus
                  type="text"
                  value={newViewName}
                  maxLength={80}
                  placeholder="Enter a view name"
                  aria-invalid={Boolean(saveViewError)}
                  aria-describedby={saveViewError ? saveViewErrorId : undefined}
                  onChange={(event) => {
                    setNewViewName(event.target.value);
                    setSaveViewError("");
                  }}
                  className="w-full rounded-md border border-[var(--zb-grid-rule)] bg-paper px-3 py-2 text-sm text-ink"
                />
              </>
            ) : (
              <>
                <label htmlFor={saveViewFieldId} className="mb-2 block text-sm font-medium">
                  Destination view
                </label>

                <select
                  id={saveViewFieldId}
                  data-save-view-initial-focus
                  value={destinationView}
                  aria-invalid={Boolean(saveViewError)}
                  aria-describedby={saveViewError ? saveViewErrorId : undefined}
                  onChange={(event) => {
                    setDestinationView(event.target.value);
                    setSaveViewError("");
                  }}
                  className="w-full rounded-md border border-[var(--zb-grid-rule)] bg-paper px-3 py-2 text-sm text-ink"
                >
                  <option value="">Select a view</option>

                  {eligibleDestinationViews.map((view) => (
                    <option key={view} value={view}>
                      {view}
                    </option>
                  ))}
                </select>

                {destinationView ? (
                  <p className="mt-3 text-sm text-[var(--zb-grid-muted)]">
                    The saved settings for {destinationView} will be replaced. Your current view
                    will remain selected.
                  </p>
                ) : null}
              </>
            )}

            {saveViewError ? (
              <p id={saveViewErrorId} role="alert" className="mt-2 text-sm font-medium text-ink">
                {saveViewError}
              </p>
            ) : null}
          </div>

          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={handleCloseSaveViewDialog}
              className="cursor-pointer rounded-md border border-[var(--zb-grid-rule)] px-3 py-2 text-sm"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={saveViewDialog === "another" && !destinationView}
              className="cursor-pointer rounded-md border border-[var(--zb-grid-accent-line)] bg-[var(--zb-grid-accent-bg)] px-3 py-2 text-sm font-semibold text-[var(--zb-grid-accent)] hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saveViewDialog === "new" ? "Create view" : "Save view"}
            </button>
          </div>
        </form>
      </dialog>

      <dialog
        ref={customViewDialogRef}
        tabIndex={-1}
        aria-labelledby={customViewDialogTitleId}
        aria-describedby={
          customViewDialog?.action === "delete" ? customViewDialogDescriptionId : undefined
        }
        onCancel={(event) => {
          event.preventDefault();
          handleCloseCustomViewDialog();
        }}
        className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl border border-rule bg-paper p-0 text-ink shadow-xl outline-none backdrop:bg-black/40"
      >
        {customViewDialog ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();

              if (customViewDialog.action === "rename") {
                handleRenameSavedView();
              } else {
                handleDeleteSavedView();
              }
            }}
          >
            <div className="flex items-start justify-between gap-3 px-5 pt-5">
              <div className="flex min-w-0 items-start gap-2">
                {customViewDialog.action === "delete" ? (
                  <TriangleAlert
                    size={20}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-red-600"
                  />
                ) : null}

                <h2
                  id={customViewDialogTitleId}
                  className="min-w-0 break-words text-base font-semibold"
                >
                  {customViewDialog.action === "rename"
                    ? `Rename ${customViewDialog.view}`
                    : `Delete ${customViewDialog.view}?`}
                </h2>
              </div>

              <button
                type="button"
                aria-label="Close dialog"
                onClick={handleCloseCustomViewDialog}
                className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[4px] border-0 bg-transparent p-0 text-[var(--zb-grid-muted,#64748b)] hover:bg-[var(--zb-grid-sunk,#f1f5f9)] hover:text-ink"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="px-5 py-5">
              {customViewDialog.action === "rename" ? (
                <>
                  <label htmlFor={renameViewFieldId} className="mb-2 block text-sm font-medium">
                    View name
                  </label>

                  <div className="zb-grid__rename-view-field">
                    <input
                      id={renameViewFieldId}
                      type="text"
                      value={renameViewName}
                      maxLength={CUSTOM_VIEW_NAME_LIMIT}
                      aria-invalid={Boolean(customViewError)}
                      aria-describedby={customViewError ? customViewErrorId : undefined}
                      onChange={(event) => {
                        setRenameViewName(event.target.value);
                        setCustomViewError("");
                      }}
                    />
                  </div>

                  <div className="mt-1.5 text-right text-xs text-[var(--zb-grid-muted)]">
                    {renameViewName.length}/{CUSTOM_VIEW_NAME_LIMIT}
                  </div>
                </>
              ) : (
                <div
                  id={customViewDialogDescriptionId}
                  className="space-y-3 text-sm text-[var(--zb-grid-muted)]"
                >
                  <p>
                    This deletes{" "}
                    <span className="font-medium text-ink">{customViewDialog.view}</span>. It can’t
                    be undone. Patient records aren’t affected.
                  </p>

                  {selectedView === customViewDialog.view ? (
                    <p>You’re on this view now, so Overview opens after it’s deleted.</p>
                  ) : null}
                </div>
              )}

              {customViewError ? (
                <p
                  id={customViewErrorId}
                  role="alert"
                  className="mt-3 text-sm font-medium text-ink"
                >
                  {customViewError}
                </p>
              ) : null}
            </div>

            <div className="flex justify-end gap-2 border-t border-[var(--zb-grid-rule,#e2e8f0)] px-5 py-4">
              <button
                type="button"
                data-custom-view-initial-focus={
                  customViewDialog.action === "delete" ? true : undefined
                }
                onClick={handleCloseCustomViewDialog}
                className="zb-grid__custom-view-cancel cursor-pointer rounded-lg px-3 py-1.5 text-sm font-medium text-ink"
              >
                Cancel
              </button>

              {customViewDialog.action === "rename" ? (
                <button
                  type="submit"
                  disabled={!renameViewName.trim()}
                  className="cursor-pointer rounded-md border-0 bg-[var(--zb-accent,#067662)] px-4 py-2 text-sm font-semibold text-white hover:bg-[color-mix(in_srgb,var(--zb-accent,#067662)_90%,black)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Rename
                </button>
              ) : (
                <button
                  type="submit"
                  className="cursor-pointer rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
                >
                  Delete view
                </button>
              )}
            </div>
          </form>
        ) : null}
      </dialog>

      {pendingExit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="discard-dialog-title"
            aria-describedby="discard-dialog-description"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                handleDismissConfirmation();
                return;
              }

              if (event.key === "Tab") {
                const first = keepEditingRef.current;
                const last = discardChangesRef.current;

                if (event.shiftKey && document.activeElement === first) {
                  event.preventDefault();
                  last?.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                  event.preventDefault();
                  first?.focus();
                }
              }
            }}
            className="w-full max-w-md rounded-xl border border-rule bg-paper p-5 text-ink shadow-xl"
          >
            <h2 id="discard-dialog-title" className="text-base font-semibold">
              Discard Unsaved Changes?
            </h2>

            <p id="discard-dialog-description" className="mt-2 text-sm text-[var(--zb-grid-muted)]">
              {pendingExit === "sort"
                ? `Applying ${pendingSortAction?.label ?? "the selected Sort"} will discard your unsaved Sort changes. Do you want to continue?`
                : pendingExit === "view"
                  ? `Switching to ${pendingView ?? "another"} view will discard ${
                      draftModified && viewModified
                        ? "your unsaved Sort changes and view settings"
                        : draftModified
                          ? "your unsaved Sort changes"
                          : "your unsaved view settings"
                    }. Do you want to continue?`
                  : pendingExit === "hide" && simplePickerOpen && simpleDraftModified
                    ? "Hiding Criteria Summary will discard your unsaved Simple Filter changes. Do you want to continue?"
                    : pendingExit === "simple-cancel"
                      ? "You have unsaved Simple Filter changes. Do you want to discard them?"
                      : "You have unsaved Sort changes. Do you want to discard them?"}
            </p>

            <div className="mt-5 flex justify-end gap-2">
              <button
                ref={keepEditingRef}
                type="button"
                onClick={handleKeepEditing}
                className="cursor-pointer rounded-md border border-[var(--zb-grid-rule)] px-3 py-2 text-sm"
              >
                Keep Editing
              </button>

              <button
                ref={discardChangesRef}
                type="button"
                onClick={handleDiscardChanges}
                className="cursor-pointer rounded-md border border-[var(--zb-grid-rule)] bg-[var(--zb-grid-sunk)] px-3 py-2 text-sm font-semibold text-ink transition-colors hover:opacity-80"
              >
                Discard Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
