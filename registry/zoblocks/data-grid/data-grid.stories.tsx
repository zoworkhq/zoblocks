/**
 * Stories for DataGrid.
 *
 * Every state here is a claim the component makes rather than an appearance
 * it can take. A grid with a "default" story and a "dark" story has documented
 * its skin; these document what it does when the data is incomplete, when the
 * source will not answer, when results arrive mid-read, and when there is more
 * of it than can honestly be rendered — which is where a worklist is actually
 * used.
 */

import * as React from "react";
import type { Meta, StoryObj } from "@zoblocks/component-meta";
import { expect, screen, userEvent, within } from "../../../test/story-kit";
import { DataGrid, type DataGridColumn } from "./data-grid";
import {
  ARRIVALS,
  DISENGAGEMENT,
  UNKNOWN_TOTAL_COVERAGE,
  CASELOAD,
  CASELOAD_COVERAGE,
  CASELOAD_WITH_EVERY_ABSENCE,
  phq9Band,
  type CaseloadRow,
} from "./data-grid.fixtures";

const COLUMNS: DataGridColumn<CaseloadRow>[] = [
  { key: "name", header: "Client", kind: "text", value: (row) => row.name },
  { key: "mrn", header: "MRN", kind: "identifier", value: (row) => row.mrn, width: "7rem" },
  {
    key: "phq9",
    header: "PHQ-9",
    kind: "measure",
    value: (row) => row.phq9,
    footnote: "Serum phq9, mmol/L. Reference range 3.5–5.1.",
    // The qualifier is a word, supplied here rather than by the grid: the
    // component holds no reference ranges and inventing one is how a library
    // ends up asserting a threshold somebody else's lab disagrees with.
    cell: (row) => (
      <span>
        {String(row.phq9)}
        {phq9Band(row.phq9) ? <span> {phq9Band(row.phq9)}</span> : null}
      </span>
    ),
  },
  {
    key: "risk",
    header: "Disengagement risk",
    kind: "number",
    value: (row) => row.risk,
    derived: DISENGAGEMENT,
    cell: (row) => row.risk.toFixed(2),
  },
  { key: "due", header: "Next due", kind: "instant", value: (row) => row.due },
];

const meta: Meta<typeof DataGrid<CaseloadRow>> = {
  title: "Clinical/Data Grid",
  component: DataGrid,
  args: {
    caption: "Clients on this team's caseload with a raised PHQ-9 or a recent risk screen",
    title: "Caseload · adult outpatient",
    note: "24h window",
    columns: COLUMNS,
    rows: CASELOAD,
    rowKey: (row: CaseloadRow) => row.mrn,
    coverage: CASELOAD_COVERAGE,
  },
};

export default meta;
type Story = StoryObj<typeof DataGrid<CaseloadRow>>;

export const Coverage: Story = {
  name: "Coverage above the data",
  parameters: { state: "Coverage above the data" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The claim, in the masthead, before the rows it is about.
    expect(canvas.getByText(/6 of 312 clients on this team's caseload\./)).toBeTruthy();

    // aria-rowcount counts the cohort plus the header row, not the page.
    const grid = canvas.getByRole("grid");
    expect(grid.getAttribute("aria-rowcount")).toBe("313");
    expect(grid.getAttribute("aria-colcount")).toBe("5");
  },
};

export const UnknownTotal: Story = {
  name: "A total the source will not give",
  parameters: { state: "A total the source will not give" },
  args: { coverage: UNKNOWN_TOTAL_COVERAGE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByText(/The source did not say how many match\./)).toBeTruthy();
    // -1 is ARIA's "not known". The alternative is the page size dressed up
    // as an answer, which is the failure the union type exists to prevent.
    expect(canvas.getByRole("grid").getAttribute("aria-rowcount")).toBe("-1");
  },
};

export const Absence: Story = {
  name: "Absence, said five ways",
  parameters: { state: "Absence, said five ways" },
  args: { rows: CASELOAD_WITH_EVERY_ABSENCE, coverage: { shown: 8, total: 312 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Five words, not five dashes. Each leads somewhere different: chase the
    // lab, ask for access, ask the question, respect the answer — and, for the
    // last, know that there is nobody to ask because the source said nothing.
    for (const word of ["Awaiting", "Restricted", "Not recorded", "Declined", "Not known"]) {
      expect(canvas.getByText(word)).toBeTruthy();
    }
    // Every one of them earns a numbered footnote saying what it means.
    expect(canvas.getByText(/Assessment booked; the client has not completed it\./)).toBeTruthy();
    expect(canvas.getByText(/Part 2 record — not available to you\./)).toBeTruthy();
    expect(canvas.getByText(/The patient declined\./)).toBeTruthy();
  },
};

export const SortedByDerived: Story = {
  name: "Sorted by a derived column",
  parameters: { state: "Sorted by a derived column" },
  args: { defaultSort: { key: "risk", direction: "descending" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const header = canvas.getByRole("columnheader", { name: /Disengagement risk/ });
    expect(header.getAttribute("aria-sort")).toBe("descending");

    // The provenance is a statement under the table, not a tooltip: it has to
    // survive a print and a screenshot.
    expect(
      canvas.getByText(/disengagement v1\.8, validated on 9,140 outpatient episodes/),
    ).toBeTruthy();
    // Cited rather than restated: the derivation is footnote 1 whether or not
    // anybody sorted, and printing it twice on one page is how a reader ends
    // up unsure whether they are looking at two different models.
    expect(canvas.getByText(/Sorted by a prediction — see note 1\./)).toBeTruthy();

    // Worst first, and the row order actually changed.
    const first = canvas.getAllByRole("row")[1];
    expect(first?.textContent).toContain("Adeyemi, R.");
  },
};

export const Arrivals: Story = {
  name: "Results arrived, nothing moved",
  parameters: { state: "Results arrived, nothing moved" },
  args: { arrivals: ARRIVALS, arrivalsAt: "11:47" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByText("3 results arrived at 11:47 — nothing moved.")).toBeTruthy();

    // The claim, asserted: the rows are still in the caller's order and the
    // arrivals are nowhere in the table.
    const rows = canvas.getAllByRole("row");
    expect(rows[1]?.textContent).toContain("Novak, K.");
    expect(rows).toHaveLength(CASELOAD.length + 1);
  },
};

export const Reading: Story = {
  name: "The row the reader is on",
  parameters: { state: "The row the reader is on" },
  args: {
    identify: (row: CaseloadRow) => ({ primary: row.name, secondary: `MRN ${row.mrn}` }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [cell] = canvas.getAllByRole("gridcell");
    if (!cell) throw new Error("the grid rendered no cells");
    await userEvent.click(cell);

    // The identity line names the row at the point of action. Acting on the
    // wrong row is the retract-and-reorder error, and re-stating the
    // identifier where the action happens is the intervention that reduces it.
    expect(canvas.getByText("Row 1 of 312 — Novak, K., MRN 5518203.")).toBeTruthy();

    // Arrow down moves the cursor and the line follows it.
    await userEvent.keyboard("{ArrowDown}");
    expect(canvas.getByText("Row 2 of 312 — Adeyemi, R., MRN 4471902.")).toBeTruthy();
  },
};

export const Compact: Story = {
  name: "Compact density",
  parameters: { state: "Compact density" },
  args: { density: "compact" },
  play: async ({ canvasElement }) => {
    expect(canvasElement.querySelector('[data-zb-density="compact"]')).toBeTruthy();
  },
};

export const Everything: Story = {
  name: "Everything, with nothing hidden",
  parameters: { state: "Everything, with nothing hidden" },
  args: {
    coverage: { shown: CASELOAD.length, total: CASELOAD.length, noun: "referrals" },
    note: undefined,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The escape hatch, and the reason `coverage` can stay required: a caller
    // who genuinely has everything says so in one line rather than lying.
    expect(canvas.getByText(/All 6 referrals\./)).toBeTruthy();
  },
};

export const Selected: Story = {
  name: "Selected, with the verbs that reach them",
  parameters: { state: "Selected, with the verbs that reach them" },
  args: {
    selectedKeys: ["4471902", "3320145"],
    onSelectionChange: () => {},
    identify: (row: CaseloadRow) => ({ primary: row.name, secondary: `MRN ${row.mrn}` }),
    bulkActions: () => (
      <>
        <button type="button">Assign clinician</button>
        <button type="button">Schedule contact</button>
      </>
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bar = canvas.getByRole("region", { name: "Selection actions" });
    expect(bar.textContent).toContain("2 rows selected");

    // Select-all covers the page, and says so. A checkbox that silently meant
    // 312 rows nobody has looked at is how a bulk action reaches a chart.
    expect(canvas.getByRole("checkbox", { name: /Select all 6 rows on this page/ })).toBeTruthy();
    // And every row checkbox is named after its client, not its position.
    expect(canvas.getByRole("checkbox", { name: "Select Adeyemi, R." })).toBeTruthy();
  },
};

export const Pinned: Story = {
  name: "Pinned identity, scrolled sideways",
  parameters: { state: "Pinned identity, scrolled sideways" },
  args: { pinnedColumns: 1, maxHeight: "18rem" },
  play: async ({ canvasElement }) => {
    // Scrolled right with no name in view, every row is the same row — which
    // is the wrong-patient error with the grid holding the door open.
    const pinned = canvasElement.querySelectorAll(".zb-grid__pin");
    expect(pinned.length).toBeGreaterThan(0);
  },
};

export const LoadingMore: Story = {
  name: "Loading more, and the end of what is known",
  parameters: { state: "Loading more, and the end of what is known" },
  args: { onReachEnd: () => {}, loadingMore: true, maxHeight: "18rem" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // A sentence, not a spinner — and the noun comes from `coverage`, so the
    // grid says "clients" rather than "records" without being told twice.
    expect(canvas.getByRole("status").textContent).toContain("Loading more");
  },
};

export const HostFramed: Story = {
  name: "Framed by the host, not by itself",
  parameters: { state: "Framed by the host, not by itself" },
  args: { masthead: false, footer: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Both blocks gone — an application screen that already names the list and
    // its predicate should not be told either thing twice.
    expect(canvas.queryByText(/Showing/)).toBeNull();
    // And the grid is still named, by `caption`, with nothing drawn for it.
    expect(canvas.getByRole("grid")).toHaveAccessibleName(/caseload/i);
  },
};

export const LayoutSlots: Story = {
  name: "Toolbar, criteria and filter panel",
  parameters: { state: "Toolbar, criteria and filter panel" },
  args: {
    toolbar: <button type="button">Add filter</button>,
    criteria: <p>Active: PHQ-9 ≥ 10 · screened within 14 days</p>,
    filterPanel: (
      <section aria-label="Filter editor">
        <label>
          PHQ-9 at least <input type="number" defaultValue={10} />
        </label>
      </section>
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const grid = canvas.getByRole("grid");

    // Each slot lands in its own place, and every one of them above the rows:
    // a filter editor below the data is one a reader scrolls past.
    const placed = [
      [".zb-grid__toolbar", canvas.getByRole("button", { name: "Add filter" })],
      [".zb-grid__criteria", canvas.getByText("Active: PHQ-9 ≥ 10 · screened within 14 days")],
      [".zb-grid__filter-panel", canvas.getByRole("region", { name: "Filter editor" })],
    ] as const;
    for (const [slot, content] of placed) {
      expect(content.closest(slot)).not.toBeNull();
      expect(content.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }

    // Presentation only. The criteria say "≥ 10" and the grid still draws
    // every row it was given — composing the predicate is the host's job.
    for (const row of CASELOAD) expect(canvas.getAllByText(row.name).length).toBeGreaterThan(0);
  },
};

export const Empty: Story = {
  name: "The predicate matched nobody",
  parameters: { state: "The predicate matched nobody" },
  args: { rows: [], coverage: { shown: 0, total: 0, noun: "clients" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Said inside the grid, so the headers a reader needs to widen the filter
    // or drop the sort are still on screen.
    expect(canvas.getByRole("status").textContent).toBe("No clients match.");
    expect(canvas.getAllByRole("columnheader").length).toBeGreaterThan(0);
  },
};

export const Refused: Story = {
  name: "Too many rows to render honestly",
  parameters: { state: "Too many rows to render honestly" },
  args: {
    ceiling: 4,
    coverage: { shown: CASELOAD.length, total: 1438, noun: "patients" },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Not an error state. The grid was asked to hold more than it can render
    // honestly and says what to do instead.
    expect(canvas.getByRole("status").textContent).toContain("the ceiling is 4");
    expect(canvas.queryByRole("grid")).toBeNull();
  },
};

/*
 * The built-in toolbar.
 *
 * Everything below is controlled: the grid asks and the host decides. A story
 * passing inert callbacks would show a button that does nothing when pressed,
 * so each one that needs a host has a small one — enough state to answer the
 * request, and no more.
 */

type GridProps = React.ComponentProps<typeof DataGrid<CaseloadRow>>;

const VIEWS = [
  { key: "overview", label: "Overview" },
  { key: "raised", label: "Raised PHQ-9" },
  { key: "due", label: "Due this week" },
];

const CUSTOM_VIEWS = [
  { key: "outreach", label: "My outreach" },
  { key: "discharge", label: "Discharge planning" },
];

/** Remembers which view is open, and any custom view the reader adds or removes. */
function SavedViewsHost({ savedViews, ...args }: GridProps) {
  const [selectedKey, setSelectedKey] = React.useState(savedViews?.selectedKey ?? "overview");
  const [custom, setCustom] = React.useState(savedViews?.moreItems ?? []);
  const manageable = savedViews?.customViewActions != null;

  return (
    <DataGrid
      {...args}
      savedViews={{
        items: savedViews?.items ?? VIEWS,
        moreItems: custom,
        selectedKey,
        onSelectionChange: setSelectedKey,
        customViewActions: manageable
          ? {
              onRename: (key) =>
                setCustom((views) =>
                  views.map((view) =>
                    view.key === key ? { ...view, label: `${view.label} (renamed)` } : view,
                  ),
                ),
              onDuplicate: (key) =>
                setCustom((views) =>
                  views.flatMap((view) =>
                    view.key === key
                      ? [view, { key: `${key}-copy`, label: `${view.label} copy` }]
                      : [view],
                  ),
                ),
              onDelete: (key) => setCustom((views) => views.filter((view) => view.key !== key)),
            }
          : undefined,
      }}
    />
  );
}

export const SavedViews: Story = {
  name: "Saved views, including modified and overflowed views",
  parameters: { state: "Saved views, including modified and overflowed views" },
  args: {
    savedViews: {
      items: VIEWS.map((view) => ({ ...view, dirty: view.key === "raised" })),
      moreItems: CUSTOM_VIEWS,
      selectedKey: "raised",
      onSelectionChange: () => {},
    },
  },
  render: (args) => <SavedViewsHost {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Modified is in the accessible name, not only in the dot beside it.
    const modified = canvas.getByRole("tab", { name: "Raised PHQ-9, unsaved changes" });
    expect(modified).toHaveAttribute("aria-selected", "true");

    // A view chosen from More is promoted to a tab. Left in the menu, the
    // toolbar would show no selected view at all.
    expect(canvas.queryByRole("tab", { name: "My outreach" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "More" }));
    const more = within(canvas.getByRole("dialog", { name: "More views" }));
    await userEvent.click(more.getByRole("button", { name: "My outreach" }));
    expect(canvas.getByRole("tab", { name: "My outreach" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  },
};

export const CustomViewActions: Story = {
  name: "Custom saved view management actions",
  parameters: { state: "Custom saved view management actions" },
  args: {
    savedViews: {
      items: VIEWS,
      moreItems: CUSTOM_VIEWS,
      selectedKey: "overview",
      onSelectionChange: () => {},
      customViewActions: { onRename: () => {}, onDuplicate: () => {}, onDelete: () => {} },
    },
  },
  render: (args) => <SavedViewsHost {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "More" }));

    // Only the views the reader made can be managed; the standard ones are not theirs.
    expect(canvas.getAllByRole("button", { name: /^Actions for / })).toHaveLength(
      CUSTOM_VIEWS.length,
    );

    await userEvent.click(canvas.getByRole("button", { name: "Actions for My outreach" }));
    const actions = within(canvas.getByRole("menu", { name: "Custom view actions" }));
    expect(actions.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Rename",
      "Duplicate",
      "Delete",
    ]);

    // The host did the duplicating, and managing a view did not open it.
    await userEvent.click(actions.getByRole("menuitem", { name: "Duplicate" }));
    await userEvent.click(canvas.getByRole("button", { name: "More" }));
    expect(canvas.getByRole("button", { name: "My outreach copy" })).toBeTruthy();
    expect(canvas.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  },
};

/** A view with unsaved changes, until the reader saves or reverts them. */
function SaveChangesHost(args: GridProps) {
  const [modified, setModified] = React.useState(true);
  const [outcome, setOutcome] = React.useState("Unsaved changes");
  const settle = (message: string) => () => {
    setModified(false);
    setOutcome(message);
  };

  return (
    <>
      <DataGrid
        {...args}
        savedViews={{
          items: VIEWS.map((view) => ({ ...view, dirty: modified && view.key === "raised" })),
          selectedKey: "raised",
          onSelectionChange: () => {},
          saveChanges: {
            modified,
            onSave: settle("Saved to Raised PHQ-9"),
            onSaveAsNew: settle("Saved as a new view"),
            onSaveToAnother: settle("Saved to another view"),
            onRevert: settle("Reverted"),
          },
        }}
      />
      <p>{outcome}</p>
    </>
  );
}

export const SaveChanges: Story = {
  name: "Save changes and alternative save actions",
  parameters: { state: "Save changes and alternative save actions" },
  render: (args) => <SaveChangesHost {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("group", { name: "Save view changes" })).toBeTruthy();

    // Overwriting a shared view is one press; every other way out is beside it.
    await userEvent.click(canvas.getByRole("button", { name: "More save options" }));
    for (const name of ["Save as new view…", "Save to another view…", "Revert changes"]) {
      expect(canvas.getByRole("menuitem", { name })).toBeEnabled();
    }

    await userEvent.click(canvas.getByRole("menuitem", { name: "Save as new view…" }));
    expect(canvas.getByText("Saved as a new view")).toBeTruthy();
    // Nothing left to save, so nothing offers to.
    expect(canvas.queryByRole("group", { name: "Save view changes" })).toBeNull();
  },
};

/** Long enough to see the pending state, short enough not to wait for it. */
const SEARCH_LATENCY = 40;

/** Searches names locally, behind a delay. "offline" is the query that fails. */
function SearchHost(args: GridProps) {
  const [rows, setRows] = React.useState<readonly CaseloadRow[]>(args.rows);

  return (
    <DataGrid
      {...args}
      rows={rows}
      coverage={{ ...args.coverage, shown: rows.length }}
      search={{
        debounceMs: 10,
        placeholder: 'Try "novak", "zzz" or "offline"',
        onSearch: async ({ query, signal }) => {
          await new Promise((resolve) => setTimeout(resolve, SEARCH_LATENCY));
          if (query === "offline") throw new Error("The host could not reach its source.");
          const found = args.rows.filter((row) => row.name.toLowerCase().includes(query));
          // A superseded search must not overwrite the one that replaced it.
          if (!signal.aborted) setRows(found);
          return { total: found.length };
        },
        onClear: () => setRows(args.rows),
      }}
    />
  );
}

export const Search: Story = {
  name: "Search pending, results, empty and error states",
  parameters: { state: "Search pending, results, empty and error states" },
  render: (args) => <SearchHost {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const grid = canvas.getByRole("grid");
    await userEvent.click(canvas.getByRole("button", { name: "Search" }));
    const input = canvas.getByRole("textbox", { name: "Search records" });

    // Failed: said in the grid, with a way to try again — not an empty table,
    // which would read as "nobody matches".
    await userEvent.type(input, "offline");
    // Pending: the unsearched rows are gone, because they are not the answer.
    expect(canvas.getByText("Searching Records...")).toBeTruthy();
    expect(grid).toHaveAttribute("aria-busy", "true");
    expect(within(grid).queryByText("Novak, K.")).toBeNull();
    expect(await canvas.findByText("Search Could Not Be Completed")).toBeTruthy();
    expect(canvas.getByRole("button", { name: "Retry" })).toBeTruthy();

    // Results: counted out loud, and only the matching row is left.
    await userEvent.clear(input);
    await userEvent.type(input, "novak");
    expect(
      await canvas.findByText("1 matching clients on this team's caseload found."),
    ).toBeTruthy();
    expect(within(grid).getByText("Novak, K.")).toBeTruthy();
    expect(within(grid).queryByText("Adeyemi, R.")).toBeNull();

    // Empty: a search that worked and matched nobody.
    await userEvent.clear(input);
    await userEvent.type(input, "zzz");
    expect(await canvas.findByText("No Matching Records")).toBeTruthy();
  },
};

const SEARCH_FIELDS = [
  { key: "name", label: "Name" },
  { key: "mrn", label: "MRN" },
  { key: "notes", label: "Clinical notes", disabled: true },
];

/** Holds which fields a search covers. */
function SearchScopeHost(args: GridProps) {
  const [selected, setSelected] = React.useState<readonly string[]>(["name"]);

  return (
    <DataGrid
      {...args}
      search={{
        scope: {
          fields: SEARCH_FIELDS,
          selected,
          zeroSelectedBehavior: "block",
          onSelectionChange: setSelected,
        },
        onSearch: () => ({ total: args.rows.length }),
        onClear: () => {},
      }}
    />
  );
}

export const SearchScope: Story = {
  name: "Search scope selection",
  parameters: { state: "Search scope selection" },
  render: (args) => <SearchScopeHost {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Search" }));

    // The scope is on the trigger, so "no match" can be read against where it looked.
    const trigger = canvas.getByRole("button", { name: "Search settings" });
    expect(trigger).toHaveTextContent("In: Name");

    await userEvent.click(trigger);
    const scope = within(canvas.getByRole("group", { name: "Search in" }));
    // A field the reader may not search is named, not missing.
    expect(scope.getByRole("checkbox", { name: "Clinical notes (unavailable)" })).toBeDisabled();

    await userEvent.click(scope.getByRole("checkbox", { name: "MRN" }));
    expect(trigger).toHaveTextContent("In: 2 fields");
  },
};

/** Holds the density the reader picked. */
function ViewSettingsHost(args: GridProps) {
  const [density, setDensity] = React.useState<GridProps["density"]>("comfortable");

  return (
    <DataGrid
      {...args}
      density={density}
      viewSettings={{
        viewName: "Overview",
        nameLocked: true,
        modified: density !== "comfortable",
        onDensityChange: setDensity,
        filterSummary: "2 filters",
        groupSummary: "Not grouped",
        sortSummary: "Not sorted",
      }}
    />
  );
}

export const ViewSettings: Story = {
  name: "View settings and density selection",
  parameters: { state: "View settings and density selection" },
  render: (args) => <ViewSettingsHost {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^View settings/ }));

    // Each entry says what is in force, so the menu answers before it is used.
    const menu = within(canvas.getByRole("menu", { name: "View settings" }));
    expect(menu.getByRole("menuitem", { name: /Density/ })).toHaveTextContent("Comfortable");
    expect(menu.getByText("2 filters")).toBeTruthy();

    await userEvent.click(menu.getByRole("menuitem", { name: /Density/ }));
    await userEvent.click(canvas.getByRole("menuitemradio", { name: "Compact" }));
    expect(canvasElement.querySelector('[data-zb-density="compact"]')).toBeTruthy();
  },
};

export const ManageColumns: Story = {
  name: "Manage visible and hidden columns",
  parameters: { state: "Manage visible and hidden columns" },
  // Everything but the client. A row nobody can identify is not a preference.
  args: { columns: COLUMNS.map((column) => ({ ...column, hideable: column.key !== "name" })) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Manage columns/ }));
    const dialog = within(canvas.getByRole("dialog", { name: "Manage columns" }));
    expect(dialog.queryByRole("checkbox", { name: "Client" })).toBeNull();

    await userEvent.click(dialog.getByRole("checkbox", { name: "MRN" }));
    expect(canvas.queryByRole("columnheader", { name: /MRN/ })).toBeNull();
    // Hidden, and still listed — which is the only way it can be brought back.
    expect(dialog.getByRole("checkbox", { name: "MRN" })).not.toBeChecked();
  },
};

export const CollapsibleToolbar: Story = {
  name: "Expanded and collapsed toolbar",
  parameters: { state: "Expanded and collapsed toolbar" },
  args: {
    collapsibleToolbar: true,
    filter: { open: false, onOpen: () => {} },
    sortAction: { open: false, onOpen: () => {} },
    search: { onSearch: () => ({}), onClear: () => {} },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // `expanded` tells the toolbar's Sort from the one in every column header.
    const actions = [
      { name: "Filter", expanded: false },
      { name: "Sort", expanded: false },
    ];
    for (const action of actions) expect(canvas.getByRole("button", action)).toBeTruthy();

    await userEvent.click(canvas.getByRole("button", { name: "Collapse toolbar" }));
    for (const action of actions) expect(canvas.queryByRole("button", action)).toBeNull();
    // Search survives: finding a client is not a setting to put away.
    expect(canvas.getByRole("button", { name: "Search" })).toBeTruthy();
    expect(canvas.getByRole("button", { name: "Expand toolbar" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  },
};

/** Holds whether the criteria are shown. */
function CriteriaHost(args: GridProps) {
  const [visible, setVisible] = React.useState(true);
  return <DataGrid {...args} criteriaVisibility={{ visible, onVisibilityChange: setVisible }} />;
}

export const CriteriaVisibility: Story = {
  name: "Visible and hidden criteria",
  parameters: { state: "Visible and hidden criteria" },
  args: { criteria: <p>Active: PHQ-9 ≥ 10 · screened within 14 days</p> },
  render: (args) => <CriteriaHost {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const criteria = "Active: PHQ-9 ≥ 10 · screened within 14 days";
    expect(canvas.getByText(criteria)).toBeTruthy();

    await userEvent.click(canvas.getByRole("button", { name: "Hide criteria" }));
    expect(canvas.queryByText(criteria)).toBeNull();
    // Hiding the criteria does not hide the claim: the coverage is still there.
    expect(canvas.getByText(/6 of 312 clients on this team's caseload\./)).toBeTruthy();
    expect(canvas.getByRole("button", { name: "Show criteria" })).toBeTruthy();
  },
};

export const FullScreen: Story = {
  name: "Full-screen presentation",
  parameters: { state: "Full-screen presentation" },
  args: { fullScreen: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Full screen" }));
    expect(canvasElement.querySelector('[data-zb-fullscreen="true"]')).toBeTruthy();

    // Escape leaves, and focus lands on the control that got the reader here.
    await userEvent.keyboard("{Escape}");
    expect(canvasElement.querySelector('[data-zb-fullscreen="true"]')).toBeNull();
    expect(canvas.getByRole("button", { name: "Full screen" })).toHaveFocus();
  },
};

/** Under the 768px at which the grid's own container, not the viewport, counts as narrow. */
const NARROW = 640;

/** A panel the reader can narrow, because the toolbar answers its container. */
function ResponsiveHost(args: GridProps) {
  const [narrow, setNarrow] = React.useState(false);

  return (
    <div style={{ maxInlineSize: narrow ? NARROW : undefined }}>
      <button type="button" aria-pressed={narrow} onClick={() => setNarrow(!narrow)}>
        Narrow panel
      </button>
      <DataGrid {...args} />
    </div>
  );
}

export const Responsive: Story = {
  name: "Responsive toolbar and overflow actions",
  parameters: { state: "Responsive toolbar and overflow actions" },
  args: {
    fullScreen: true,
    filter: { open: false, onOpen: () => {} },
    sortAction: { open: false, onOpen: () => {} },
    viewSettings: { onDensityChange: () => {} },
  },
  render: (args) => <ResponsiveHost {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("button", { name: "Full screen" })).toBeTruthy();

    // jsdom has no layout and reports every width as 0, which the grid rightly
    // ignores. A browser measures the narrowed panel for itself.
    const toolbar = canvasElement.querySelector(".zb-grid__toolbar-main");
    if (!toolbar) throw new Error("the grid rendered no toolbar");
    if (toolbar.clientWidth === 0) {
      Object.defineProperty(toolbar, "clientWidth", { configurable: true, value: NARROW });
    }
    await userEvent.click(canvas.getByRole("button", { name: "Narrow panel" }));

    // Filter and Sort step aside for View settings; Full screen moves into a
    // menu rather than off the edge.
    const more = await canvas.findByRole("button", { name: "More actions" });
    expect(canvas.queryByRole("button", { name: "Filter" })).toBeNull();
    expect(canvas.queryByRole("button", { name: "Full screen" })).toBeNull();
    expect(canvas.getByRole("button", { name: /^View settings/ })).toBeTruthy();

    await userEvent.click(more);
    expect(canvas.getByRole("menuitem", { name: "Full screen" })).toBeTruthy();
  },
};

/** Opens a filter editor when the grid asks for one. */
function ShortcutsHost(args: GridProps) {
  const [open, setOpen] = React.useState(false);

  return (
    <DataGrid
      {...args}
      filter={{ open, onOpen: () => setOpen(true) }}
      filterPanel={
        open ? (
          <section aria-label="Filter editor">
            <button type="button" onClick={() => setOpen(false)}>
              Close filter editor
            </button>
          </section>
        ) : null
      }
    />
  );
}

export const Shortcuts: Story = {
  name: "Keyboard shortcuts and styled tooltips",
  parameters: { state: "Keyboard shortcuts and styled tooltips" },
  args: { sortAction: { open: false, onOpen: () => {} } },
  render: (args) => <ShortcutsHost {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The tooltip is where a shortcut is learned. It is portalled, so it is
    // found on the page rather than in the canvas.
    const sort = canvas.getByRole("button", { name: "Sort", expanded: false });
    await userEvent.hover(sort);
    const tooltip = await screen.findByRole("tooltip");
    expect(within(tooltip).getByText("S")).toBeTruthy();
    expect(sort.getAttribute("aria-describedby")).toContain(tooltip.id);
    await userEvent.unhover(sort);

    // From a cell, one letter opens the editor.
    const [cell] = canvas.getAllByRole("gridcell");
    if (!cell) throw new Error("the grid rendered no cells");
    await userEvent.click(cell);
    await userEvent.keyboard("f");
    expect(canvas.getByRole("region", { name: "Filter editor" })).toBeTruthy();
  },
};
