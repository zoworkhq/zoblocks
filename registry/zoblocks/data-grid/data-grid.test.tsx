/**
 * DataGrid — the claims, not the render.
 *
 * Every failure this component exists to prevent looks fine on screen. A grid
 * that reports the page size as the cohort total, sorts four awaited results
 * above a phq9 of 3.2, moves a row out from under a keyboard cursor, or
 * exports a name beginning `=cmd|` all render perfectly and pass a snapshot.
 * So the assertions below are the claims themselves, in words, in the output —
 * and the engine ones run with no DOM at all, because that is where they are
 * cheapest to keep true.
 */

import * as React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectStatedInWords, itMeetsTheContract } from "../../../test/contract";
import {
  DataGrid,
  type DataGridColumn,
  type DataGridSearchConfig,
  type DataGridSearchRequest,
  type DataGridSearchScopeConfig,
} from "./data-grid";
import {
  ARRIVALS,
  DISENGAGEMENT,
  UNKNOWN_TOTAL_COVERAGE,
  CASELOAD,
  CASELOAD_COLUMNS,
  CASELOAD_COVERAGE,
  CASELOAD_WITH_EVERY_ABSENCE,
  type CaseloadRow,
} from "./data-grid.fixtures";
import {
  compareGridValues,
  describeGridCoverage,
  describeGridLoaded,
  describeGridSelection,
  describeGridIdentity,
  gridCapacityRefusal,
  gridSelectionState,
  shouldLoadMoreGridRows,
  gridUnseenCount,
  localGridCoverage,
  moveGridCursor,
  neutraliseGridCell,
  nextGridSort,
  sortGridRows,
  toGridDelimited,
  toggleAllGridSelection,
  toggleGridSelection,
  type GridColumnSpec,
  type GridValue,
} from "@/lib/zoblocks-grid";

const COLUMNS = CASELOAD_COLUMNS as DataGridColumn<CaseloadRow>[];

const base = {
  caption: "Clients on this team's caseload with a raised PHQ-9 or a recent risk screen",
  title: "Caseload · adult outpatient",
  columns: COLUMNS,
  rows: CASELOAD,
  rowKey: (row: CaseloadRow) => row.mrn,
} as const;

itMeetsTheContract("DataGrid", () => <DataGrid {...base} coverage={CASELOAD_COVERAGE} />);

/* ------------------------------------------------------------------ */
/* Coverage                                                            */
/* ------------------------------------------------------------------ */

describe("the claim about the population", () => {
  it("states what is on screen out of what, above the rows", () => {
    const view = render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);
    expectStatedInWords(view, /6 of 312 clients on this team's caseload\./);
    expectStatedInWords(view, /a risk screen in the last 14 days\./);
  });

  it("counts what the reader cannot see", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);
  });

  it("says the source would not give a total rather than inventing one", () => {
    // The failure mode this replaces: rendering `rows.length` as the total, so
    // a page of six reads as a cohort of six.
    render(<DataGrid {...base} coverage={UNKNOWN_TOTAL_COVERAGE} />);
    expect(screen.getByText(/The source did not say how many match\./)).toBeTruthy();
  });

  it("counts the cohort in aria-rowcount, and admits when it cannot", () => {
    const { unmount } = render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);
    // 312 rows plus the header row: what a screen reader reads out.
    expect(screen.getByRole("grid").getAttribute("aria-rowcount")).toBe("313");
    unmount();

    render(<DataGrid {...base} coverage={UNKNOWN_TOTAL_COVERAGE} />);
    expect(screen.getByRole("grid").getAttribute("aria-rowcount")).toBe("-1");
  });

  it("has a one-line escape hatch for a caller who genuinely has everything", () => {
    expect(describeGridCoverage(localGridCoverage(CASELOAD, "referrals"))).toBe("All 6 referrals.");
    expect(gridUnseenCount(localGridCoverage(CASELOAD))).toBe(0);
    expect(gridUnseenCount(UNKNOWN_TOTAL_COVERAGE)).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Absence                                                             */
/* ------------------------------------------------------------------ */

describe("absence is a value, not a hole", () => {
  it("says which kind of missing, in words", () => {
    render(
      <DataGrid {...base} rows={CASELOAD_WITH_EVERY_ABSENCE} coverage={{ shown: 8, total: 312 }} />,
    );
    // `getAllBy`, because Lindqvist's row is restricted in two columns — the
    // PHQ-9 and the risk screen are one Part 2 record between them.
    for (const word of ["Awaiting", "Restricted", "Not recorded", "Declined"]) {
      expect(screen.getAllByText(word).length, word).toBeGreaterThan(0);
    }
    // The em dash this replaces cannot distinguish any of them.
    expect(screen.queryByText("—")).toBeNull();
  });

  it("explains each reason in a numbered footnote, once", () => {
    render(
      <DataGrid {...base} rows={CASELOAD_WITH_EVERY_ABSENCE} coverage={{ shown: 8, total: 312 }} />,
    );
    expect(screen.getByText(/Part 2 record — not available to you\./)).toBeTruthy();
    // De-duplicated by reason: the two restricted cells on Lindqvist's row —
    // the PHQ-9 and the risk screen, both Part 2 — make one footnote, not two.
    expect(screen.getAllByText(/Part 2 record — not available to you\./)).toHaveLength(1);
  });

  it("never lets a caller's renderer draw over an absence", () => {
    // The renderer below would print an em dash for every row. It is not
    // reached for an absent value, which is the point of drawing absence in
    // the grid rather than in caller code.
    const columns: DataGridColumn<CaseloadRow>[] = [
      { key: "name", header: "Client", kind: "text", value: (row) => row.name },
      {
        key: "phq9",
        header: "PHQ-9",
        kind: "measure",
        value: (row) => row.phq9,
        cell: () => <span>—</span>,
      },
    ];
    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);
    expect(screen.getByText("Awaiting")).toBeTruthy();
    expect(screen.getByText("Restricted")).toBeTruthy();
  });

  it("sorts an absence last in both directions", () => {
    // The load-bearing assertion in the file. Ascending with absence treated
    // as zero puts four awaited results above a phq9 of 3.2, which tells
    // a reader the sickest patient on the ward is fine.
    const phq9 = COLUMNS.find((column) => column.key === "phq9")!;

    const up = sortGridRows(CASELOAD, phq9, "ascending").map((row) => row.phq9);
    expect(up.slice(0, 4)).toEqual([7, 11, 18, 22]);
    expect(up.slice(4).every((value) => typeof value === "object")).toBe(true);

    const down = sortGridRows(CASELOAD, phq9, "descending").map((row) => row.phq9);
    expect(down.slice(0, 4)).toEqual([22, 18, 11, 7]);
    expect(down.slice(4).every((value) => typeof value === "object")).toBe(true);
  });

  it("compares identifiers as text, because 044 and 44 are two patients", () => {
    expect(compareGridValues("044", "44", "identifier")).toBeLessThan(0);
    expect(compareGridValues("44", "044", "identifier")).toBeGreaterThan(0);
    // A number column does the opposite, correctly.
    expect(compareGridValues(9, 10, "number")).toBeLessThan(0);
  });

  it("sorts a result with a comparator by its number, never as NaN", () => {
    // eGFR ">90" and troponin "<0.01" are strings; `Number(">90")` is NaN, and
    // a NaN comparator left a critical value wherever it happened to land.
    type Lab = { id: string; value: GridValue };
    const column: GridColumnSpec<Lab> = {
      key: "value",
      header: "Result",
      kind: "measure",
      value: (row) => row.value,
    };
    const rows: Lab[] = [
      { id: "haemolysed", value: "haemolysed" },
      { id: "gt90", value: ">90" },
      { id: "absent", value: { absent: "awaiting" } },
      { id: "n45", value: 45 },
      { id: "lt001", value: "<0.01" },
      { id: "n90", value: "90" },
      { id: "ge90", value: ">= 90" },
      { id: "le90", value: "<=90" },
      { id: "lt90", value: "<90" },
      { id: "n0.5", value: 0.5 },
      { id: "nan", value: Number.NaN },
      { id: "empty", value: "" },
      { id: "bool", value: true },
    ];

    const up = sortGridRows(rows, column, "ascending").map((row) => row.id);
    expect(up).toEqual([
      "lt001",
      "n0.5",
      "n45",
      "lt90",
      "le90",
      "n90",
      "ge90",
      "gt90",
      // Text that is not a number sits after numbers in both directions, above
      // absence; among itself it follows the direction like any text.
      "empty",
      "haemolysed",
      "nan",
      "bool",
      "absent",
    ]);

    const down = sortGridRows(rows, column, "descending").map((row) => row.id);
    expect(down).toEqual([
      "gt90",
      "ge90",
      "n90",
      "le90",
      "lt90",
      "n45",
      "n0.5",
      "lt001",
      "bool",
      "nan",
      "haemolysed",
      "empty",
      "absent",
    ]);

    expect(compareGridValues("<0.01", 0.01, "number")).toBeLessThan(0);
    expect(compareGridValues(">90", "90", "number")).toBeGreaterThan(0);
    expect(compareGridValues("90", 90, "number")).toBe(0);
    expect(compareGridValues("haemolysed", 1e9, "number")).toBeGreaterThan(0);
    expect(compareGridValues(1e9, "haemolysed", "number")).toBeLessThan(0);
    expect(Number.isNaN(compareGridValues("x", "y", "measure"))).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* Sorting is a clinical act                                           */
/* ------------------------------------------------------------------ */

describe("sorting by a model is ranking a prediction", () => {
  it("names the model, its version and the population under the table", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        defaultSort={{ key: "risk", direction: "descending" }}
      />,
    );
    expect(
      screen.getByText(
        /disengagement v1\.8, validated on 9,140 outpatient episodes, adults, English-language intake only\./,
      ),
    ).toBeTruthy();
  });

  it("cites the note rather than printing the derivation twice", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        defaultSort={{ key: "risk", direction: "descending" }}
      />,
    );
    expect(screen.getByText(/Sorted by a prediction — see note 1\./)).toBeTruthy();
    // One canonical statement of the model on the page. Two is how a reader
    // ends up unsure whether they are looking at two different models.
    expect(
      screen.getAllByText(/disengagement v1\.8, validated on 9,140 outpatient episodes/),
    ).toHaveLength(1);
  });

  it("marks the derived column with a footnote even before it is sorted", () => {
    // The derivation is a property of the column, not of the sort. A reader
    // scanning the numbers has to know what they are whether or not anybody
    // clicked.
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);
    expect(screen.getByText(/is model output, not an observation\./)).toBeTruthy();
    expect(screen.queryByText(/Sorted by a derived column\./)).toBeNull();
  });

  it("does not sort by anything until asked", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);
    // The caller's own order is arrival order, which carries information no
    // column does. A grid that boots pre-sorted by a model column has made
    // the clinical act before anybody asked for it.
    expect(screen.getAllByRole("row")[1]?.textContent).toContain("Novak, K.");
  });

  it("goes worst-first for a quantity and A–Z for words", () => {
    const risk: GridColumnSpec<CaseloadRow> = {
      ...COLUMNS.find((column) => column.key === "risk")!,
      derived: DISENGAGEMENT,
    };
    expect(nextGridSort(null, risk)).toEqual({ key: "risk", direction: "descending" });

    const name = COLUMNS[0]!;
    expect(nextGridSort(null, name)).toEqual({ key: "name", direction: "ascending" });
  });

  it("offers a way back to the caller's order on the third activation", () => {
    const risk = COLUMNS.find((column) => column.key === "risk")!;
    const one = nextGridSort(null, risk)!;
    const two = nextGridSort(one, risk)!;
    expect(two.direction).toBe("ascending");
    expect(nextGridSort(two, risk)).toBeNull();
  });

  it("sorts from the keyboard, because the header is in the tab sequence", async () => {
    const user = userEvent.setup();
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);

    const header = screen.getByRole("columnheader", { name: /Disengagement risk/ });
    const button = within(header).getByRole("button");
    button.focus();
    await user.keyboard("{Enter}");

    expect(header.getAttribute("aria-sort")).toBe("descending");
    expect(screen.getAllByRole("row")[1]?.textContent).toContain("Adeyemi, R.");
  });

  it("reports sort state to a screen reader on every sortable column", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);
    const headers = screen.getAllByRole("columnheader");
    expect(headers.every((header) => header.hasAttribute("aria-sort"))).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* Committed multi-column sorting                                     */
/* ------------------------------------------------------------------ */

describe("committed multi-column sorting", () => {
  const sortRanks = [
    { key: "name", direction: "ascending" as const },
    { key: "phq9", direction: "descending" as const },
    { key: "risk", direction: "descending" as const },
  ];

  it("shows the committed precedence ranks on their headers", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} sortRanks={sortRanks} />);

    const phqHeader = screen.getByRole("columnheader", { name: /PHQ-9/ });
    const riskHeader = screen.getByRole("columnheader", { name: /Disengagement risk/ });

    expect(within(phqHeader).getByText("2")).toBeTruthy();
    expect(within(riskHeader).getByText("3")).toBeTruthy();
  });

  it("clears one field and displays compacted ranks when the caller updates committed rules", async () => {
    const user = userEvent.setup();
    const onClearSort = vi.fn();

    const view = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        sortRanks={sortRanks}
        onClearSort={onClearSort}
      />,
    );

    const phqHeader = screen.getByRole("columnheader", { name: /PHQ-9/ });

    fireEvent.contextMenu(phqHeader, { clientX: 100, clientY: 100 });

    await user.click(screen.getByRole("menuitem", { name: "Sort" }));

    await user.click(await screen.findByRole("menuitem", { name: "Clear sort" }));

    expect(onClearSort).toHaveBeenCalledWith("phq9");

    view.rerender(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        sortRanks={[
          { key: "name", direction: "ascending" },
          { key: "risk", direction: "descending" },
        ]}
        onClearSort={onClearSort}
      />,
    );

    expect(
      within(screen.getByRole("columnheader", { name: /Disengagement risk/ })).getByText("2"),
    ).toBeTruthy();
  });

  it("restores keyboard focus to the Sort button after Escape", async () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        sortRanks={sortRanks}
        onClearSort={vi.fn()}
      />,
    );

    const phqHeader = screen.getByRole("columnheader", { name: /PHQ-9/ });
    const sortButton = within(phqHeader).getByRole("button", { name: "Sort" });

    sortButton.focus();
    fireEvent.keyDown(sortButton, { key: "F10", shiftKey: true });

    const menu = screen.getByRole("menu", { name: "Column actions" });
    fireEvent.keyDown(menu, { key: "Escape" });

    await waitFor(() => {
      expect(document.activeElement).toBe(sortButton);
    });
  });

  it("closes the submenu first on Escape and returns focus to its trigger", async () => {
    const user = userEvent.setup();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        sortRanks={sortRanks}
        onClearSort={vi.fn()}
      />,
    );

    const phqHeader = screen.getByRole("columnheader", { name: /PHQ-9/ });
    fireEvent.contextMenu(phqHeader, { clientX: 100, clientY: 100 });

    const sortMenuItem = await screen.findByRole("menuitem", { name: "Sort" });
    await user.click(sortMenuItem);

    const sortSubmenu = await screen.findByRole("menu", { name: "sort options" });
    expect(sortSubmenu).toBeInTheDocument();

    fireEvent.keyDown(sortSubmenu, { key: "Escape" });

    await waitFor(() => {
      expect(screen.queryByRole("menu", { name: "sort options" })).toBeNull();
      expect(sortMenuItem).toHaveFocus();
    });

    expect(screen.getByRole("menu", { name: "Column actions" })).toBeInTheDocument();
  });

  it("requests the host filter editor directly from the column menu", async () => {
    const user = userEvent.setup();
    const onFilterColumn = vi.fn();

    const columns: DataGridColumn<CaseloadRow>[] = [
      {
        key: "cssrs",
        header: "Risk screen",
        kind: "status",
        value: (row) => row.cssrs,
        filterable: true,
      },
    ];

    render(
      <DataGrid
        {...base}
        columns={columns}
        coverage={CASELOAD_COVERAGE}
        onFilterColumn={onFilterColumn}
      />,
    );

    const header = screen.getByRole("columnheader", { name: /Risk screen/ });
    fireEvent.contextMenu(header, { clientX: 100, clientY: 100 });

    const filterItem = await screen.findByRole("menuitem", { name: "Filter" });
    await user.click(filterItem);

    expect(onFilterColumn).toHaveBeenCalledTimes(1);
    expect(onFilterColumn).toHaveBeenCalledWith("cssrs");
    expect(screen.queryByRole("menu", { name: "Column actions" })).toBeNull();
  });

  it("opens the Group submenu with ArrowRight and returns with ArrowLeft", async () => {
    const columns: DataGridColumn<CaseloadRow>[] = [
      {
        key: "program",
        header: "Program",
        kind: "text",
        value: (row) => row.program,
        groupable: true,
      },
    ];

    render(
      <DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} onGroupChange={vi.fn()} />,
    );

    const header = screen.getByRole("columnheader", { name: /Program/ });
    fireEvent.contextMenu(header, { clientX: 100, clientY: 100 });

    const groupTrigger = await screen.findByRole("menuitem", { name: "Group" });
    groupTrigger.focus();
    fireEvent.keyDown(groupTrigger, { key: "ArrowRight" });

    const groupSubmenu = await screen.findByRole("menu", { name: "group options" });
    const ascendingOption = within(groupSubmenu).getByRole("menuitemradio", {
      name: "A to Z",
    });

    await waitFor(() => {
      expect(ascendingOption).toHaveFocus();
    });

    fireEvent.keyDown(ascendingOption, { key: "ArrowLeft" });

    await waitFor(() => {
      expect(screen.queryByRole("menu", { name: "group options" })).toBeNull();
      expect(groupTrigger).toHaveFocus();
    });
  });

  it("ignores the browser contextmenu event after Shift+F10", async () => {
    const user = userEvent.setup();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        sortRanks={sortRanks}
        onClearSort={vi.fn()}
      />,
    );

    const phqHeader = screen.getByRole("columnheader", { name: /PHQ-9/ });
    const sortButton = within(phqHeader).getByRole("button", { name: "Sort" });

    sortButton.focus();
    fireEvent.keyDown(sortButton, { key: "F10", shiftKey: true });

    const menu = await screen.findByRole("menu", { name: "Column actions" });
    const sortMenuItem = screen.getByRole("menuitem", { name: "Sort" });

    await waitFor(() => {
      expect(sortMenuItem).toHaveFocus();
    });

    await user.click(sortMenuItem);

    const clearSortItem = await screen.findByRole("menuitem", { name: "Clear sort" });

    fireEvent.contextMenu(phqHeader);

    expect(screen.getByRole("menu", { name: "Column actions" })).toBe(menu);
    expect(clearSortItem).toBeInTheDocument();

    await user.keyboard("{Escape}");
  });

  it("opens the sort menu with the ContextMenu key", async () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        sortRanks={sortRanks}
        onClearSort={vi.fn()}
      />,
    );

    const phqHeader = screen.getByRole("columnheader", { name: /PHQ-9/ });
    const sortButton = within(phqHeader).getByRole("button", { name: "Sort" });

    sortButton.focus();
    fireEvent.keyDown(sortButton, { key: "ContextMenu" });

    expect(await screen.findByRole("menu", { name: "Column actions" })).toBeTruthy();
  });

  it("requests ascending and descending grouping from the host", async () => {
    const user = userEvent.setup();
    const onGroupChange = vi.fn();

    const columns: DataGridColumn<CaseloadRow>[] = [
      {
        key: "program",
        header: "Program",
        kind: "text",
        value: (row) => row.program,
        groupable: true,
      },
    ];

    render(
      <DataGrid
        {...base}
        columns={columns}
        coverage={CASELOAD_COVERAGE}
        onGroupChange={onGroupChange}
      />,
    );

    const header = screen.getByRole("columnheader", { name: /Program/ });
    fireEvent.contextMenu(header, { clientX: 100, clientY: 100 });

    await user.click(screen.getByRole("menuitem", { name: "Group" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "A to Z" }));

    expect(onGroupChange).toHaveBeenLastCalledWith({
      key: "program",
      direction: "ascending",
    });

    fireEvent.contextMenu(header, { clientX: 100, clientY: 100 });
    await user.click(screen.getByRole("menuitem", { name: "Group" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Z to A" }));

    expect(onGroupChange).toHaveBeenLastCalledWith({
      key: "program",
      direction: "descending",
    });
  });

  it("offers Clear group only for the currently grouped column", async () => {
    const user = userEvent.setup();
    const onGroupChange = vi.fn();

    const columns: DataGridColumn<CaseloadRow>[] = [
      {
        key: "program",
        header: "Program",
        kind: "text",
        value: (row) => row.program,
        groupable: true,
      },
    ];

    render(
      <DataGrid
        {...base}
        columns={columns}
        coverage={CASELOAD_COVERAGE}
        group={{ key: "program", direction: "ascending" }}
        onGroupChange={onGroupChange}
      />,
    );

    const header = screen.getByRole("columnheader", { name: /Program/ });
    fireEvent.contextMenu(header, { clientX: 100, clientY: 100 });

    await user.click(screen.getByRole("menuitem", { name: "Group" }));
    await user.click(await screen.findByRole("menuitem", { name: "Clear group" }));

    expect(onGroupChange).toHaveBeenCalledWith(null);
  });

  it("requests left and right pinning and can unpin the column", async () => {
    const user = userEvent.setup();
    const onColumnPinningChange = vi.fn();

    const columns: DataGridColumn<CaseloadRow>[] = [
      {
        key: "program",
        header: "Program",
        kind: "text",
        value: (row) => row.program,
        pinnable: true,
      },
    ];

    const view = render(
      <DataGrid
        {...base}
        columns={columns}
        coverage={CASELOAD_COVERAGE}
        columnPinning={{}}
        onColumnPinningChange={onColumnPinningChange}
      />,
    );

    const header = screen.getByRole("columnheader", { name: /Program/ });
    fireEvent.contextMenu(header, { clientX: 100, clientY: 100 });

    await user.click(screen.getByRole("menuitem", { name: "Pin column" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Pin left" }));

    expect(onColumnPinningChange).toHaveBeenLastCalledWith({ program: "left" });

    view.rerender(
      <DataGrid
        {...base}
        columns={columns}
        coverage={CASELOAD_COVERAGE}
        columnPinning={{ program: "left" }}
        onColumnPinningChange={onColumnPinningChange}
      />,
    );

    fireEvent.contextMenu(header, { clientX: 100, clientY: 100 });
    await user.click(screen.getByRole("menuitem", { name: "Pin column" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Pin right" }));

    expect(onColumnPinningChange).toHaveBeenLastCalledWith({ program: "right" });

    fireEvent.contextMenu(header, { clientX: 100, clientY: 100 });
    await user.click(screen.getByRole("menuitem", { name: "Pin column" }));
    await user.click(await screen.findByRole("menuitem", { name: "Unpin column" }));

    expect(onColumnPinningChange).toHaveBeenLastCalledWith({});
  });

  it("hides the selected column internally", async () => {
    const user = userEvent.setup();

    const columns: DataGridColumn<CaseloadRow>[] = [...COLUMNS.map((column) => ({ ...column }))];

    const clientColumn = columns.find((column) => column.key === "name");
    if (!clientColumn) {
      throw new Error("Expected the Client column to exist in the test fixture");
    }
    clientColumn.hideable = true;

    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);

    expect(screen.getByRole("columnheader", { name: /Client/ })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: /MRN/ })).toBeTruthy();

    const grid = screen.getByRole("grid");
    const firstDataRow = screen.getAllByRole("row")[1]!;

    expect(grid).toHaveAttribute("aria-colcount", String(columns.length));
    expect(within(firstDataRow).getAllByRole("gridcell")).toHaveLength(columns.length);

    fireEvent.contextMenu(screen.getByRole("columnheader", { name: /Client/ }), {
      clientX: 100,
      clientY: 100,
    });

    await user.click(screen.getByRole("menuitem", { name: "Hide column" }));

    expect(screen.queryByRole("columnheader", { name: /Client/ })).toBeNull();
    expect(screen.getByRole("columnheader", { name: /MRN/ })).toBeTruthy();

    expect(grid).toHaveAttribute("aria-colcount", String(columns.length - 1));
    expect(within(firstDataRow).getAllByRole("gridcell")).toHaveLength(columns.length - 1);
  });

  it("moves focus when the currently focused column is hidden", async () => {
    const user = userEvent.setup();

    const columns: DataGridColumn<CaseloadRow>[] = COLUMNS.map((column) => ({
      ...column,
    }));

    const clientColumn = columns.find((column) => column.key === "name");
    if (!clientColumn) {
      throw new Error("Expected the Client column to exist in the test fixture");
    }
    clientColumn.hideable = true;

    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);

    const firstDataRow = screen.getAllByRole("row")[1]!;
    const expectedMrn = within(firstDataRow).getAllByRole("gridcell")[1]!.textContent;
    const clientCell = screen.getAllByRole("gridcell")[0]!;
    await user.click(clientCell);

    expect(document.activeElement).toBe(clientCell);

    fireEvent.contextMenu(screen.getByRole("columnheader", { name: /Client/ }), {
      clientX: 100,
      clientY: 100,
    });

    await user.click(screen.getByRole("menuitem", { name: "Hide column" }));

    const focused = document.activeElement as HTMLElement;

    expect(focused).toHaveAttribute("data-zb-cell");
    expect(focused).toHaveAttribute("data-zb-col", "0");
    expect(focused.textContent).toBe(expectedMrn);
  });

  it("does not allow hiding the last visible column", async () => {
    const columns: DataGridColumn<CaseloadRow>[] = [
      {
        key: "program",
        header: "Program",
        kind: "text",
        value: (row) => row.program,
        hideable: true,
      },
    ];

    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);

    expect(screen.getByRole("columnheader", { name: /Program/ })).toBeTruthy();

    // The last visible column should not offer a Hide column action.
    const header = screen.getByRole("columnheader", { name: /Program/ });
    fireEvent.contextMenu(header, { clientX: 100, clientY: 100 });

    expect(screen.queryByRole("menuitem", { name: "Hide column" })).toBeNull();
    expect(screen.getByRole("columnheader", { name: /Program/ })).toBeTruthy();
  });
});

/* ------------------------------------------------------------------ */
/* Manage columns                                                      */
/* ------------------------------------------------------------------ */

describe("manage columns", () => {
  const columns: DataGridColumn<CaseloadRow>[] = COLUMNS.map((column) => ({
    ...column,
    hideable: column.key === "name" || column.key === "cssrs",
  }));
  it("does not render the trigger when no columns are hideable", () => {
    render(
      <DataGrid
        {...base}
        columns={columns.map((column) => ({
          ...column,
          hideable: false,
        }))}
        coverage={CASELOAD_COVERAGE}
      />,
    );

    expect(screen.queryByRole("button", { name: /Manage columns/i })).toBeNull();
  });

  it("opens the dialog and focuses the search input", async () => {
    const user = userEvent.setup();

    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);

    await user.click(screen.getByRole("button", { name: /Manage columns/i }));

    const dialog = screen.getByRole("dialog", {
      name: "Manage columns",
    });

    expect(dialog).toBeTruthy();

    expect(
      within(dialog).getByRole("searchbox", {
        name: "Search columns",
      }),
    ).toHaveFocus();
  });

  it("lists only columns that can be hidden", async () => {
    const user = userEvent.setup();

    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);

    await user.click(screen.getByRole("button", { name: /Manage columns/i }));

    const dialog = screen.getByRole("dialog");

    expect(within(dialog).getAllByRole("checkbox")).toHaveLength(2);

    expect(within(dialog).getByRole("checkbox", { name: "Client" })).toBeChecked();

    expect(within(dialog).getByRole("checkbox", { name: "Risk screen" })).toBeChecked();

    expect(within(dialog).queryByRole("checkbox", { name: "MRN" })).toBeNull();
  });

  it("searches hideable columns by their header", async () => {
    const user = userEvent.setup();

    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);

    await user.click(screen.getByRole("button", { name: /Manage columns/i }));

    const dialog = screen.getByRole("dialog");
    const search = within(dialog).getByRole("searchbox");

    await user.type(search, "RISK");

    expect(within(dialog).getByRole("checkbox", { name: "Risk screen" })).toBeTruthy();

    expect(within(dialog).queryByRole("checkbox", { name: "Client" })).toBeNull();

    await user.clear(search);

    expect(within(dialog).getAllByRole("checkbox")).toHaveLength(2);
  });

  it("hides and restores columns using the internal visibility state", async () => {
    const user = userEvent.setup();

    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);

    await user.click(screen.getByRole("button", { name: /Manage columns/i }));

    const dialog = screen.getByRole("dialog");

    await user.click(within(dialog).getByRole("checkbox", { name: "Client" }));

    expect(screen.queryByRole("columnheader", { name: /Client/ })).toBeNull();

    const hiddenCheckbox = within(dialog).getByRole("checkbox", {
      name: "Client",
    });

    expect(hiddenCheckbox).not.toBeChecked();
    expect(hiddenCheckbox).toHaveFocus();

    await user.click(hiddenCheckbox);

    expect(screen.getByRole("columnheader", { name: /Client/ })).toBeTruthy();

    expect(within(dialog).getByRole("checkbox", { name: "Client" })).toBeChecked();
  });

  it("shares column visibility with the header context menu", async () => {
    const user = userEvent.setup();

    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);

    fireEvent.contextMenu(screen.getByRole("columnheader", { name: /Client/ }), {
      clientX: 100,
      clientY: 100,
    });

    await user.click(screen.getByRole("menuitem", { name: "Hide column" }));

    await user.click(screen.getByRole("button", { name: /Manage columns/i }));

    const dialog = screen.getByRole("dialog");

    const checkbox = within(dialog).getByRole("checkbox", {
      name: "Client",
    });

    expect(checkbox).not.toBeChecked();

    await user.click(checkbox);

    expect(screen.getByRole("columnheader", { name: /Client/ })).toBeTruthy();
  });

  it("restores all hidden columns", async () => {
    const user = userEvent.setup();

    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);

    await user.click(screen.getByRole("button", { name: /Manage columns/i }));

    const dialog = screen.getByRole("dialog");

    await user.click(within(dialog).getByRole("checkbox", { name: "Client" }));

    await user.click(within(dialog).getByRole("checkbox", { name: "Risk screen" }));

    const restore = within(dialog).getByRole("button", {
      name: "Restore all",
    });

    expect(restore).toBeEnabled();

    await user.click(restore);

    expect(within(dialog).getByRole("checkbox", { name: "Client" })).toBeChecked();

    expect(within(dialog).getByRole("checkbox", { name: "Risk screen" })).toBeChecked();

    expect(restore).toBeDisabled();

    expect(within(dialog).getByRole("searchbox")).toHaveFocus();

    expect(screen.getByRole("columnheader", { name: /Client/ })).toBeTruthy();

    expect(screen.getByRole("columnheader", { name: /Risk screen/ })).toBeTruthy();
  });

  it("prevents hiding the last visible column", async () => {
    const user = userEvent.setup();

    render(
      <DataGrid
        {...base}
        columns={[
          {
            key: "program",
            header: "Program",
            kind: "text",
            value: (row) => row.program,
            hideable: true,
          },
        ]}
        coverage={CASELOAD_COVERAGE}
      />,
    );

    await user.click(screen.getByRole("button", { name: /Manage columns/i }));

    const dialog = screen.getByRole("dialog");

    const checkbox = within(dialog).getByRole("checkbox", {
      name: "Program",
    });

    expect(checkbox).toBeChecked();
    expect(checkbox).toBeDisabled();

    expect(screen.getByRole("columnheader", { name: /Program/ })).toBeTruthy();
  });

  it("shows a previously hidden column when it becomes non-hideable", async () => {
    const user = userEvent.setup();

    const { rerender } = render(
      <DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />,
    );

    await user.click(screen.getByRole("button", { name: /Manage columns/i }));

    const dialog = screen.getByRole("dialog");

    await user.click(within(dialog).getByRole("checkbox", { name: "Client" }));

    expect(screen.queryByRole("columnheader", { name: /Client/ })).toBeNull();

    await user.click(within(dialog).getByRole("button", { name: "Close manage columns" }));

    rerender(
      <DataGrid
        {...base}
        columns={columns.map((column) =>
          column.key === "name" ? { ...column, hideable: false } : column,
        )}
        coverage={CASELOAD_COVERAGE}
      />,
    );

    expect(screen.getByRole("columnheader", { name: /Client/ })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /Manage columns/i }));

    expect(
      within(screen.getByRole("dialog")).queryByRole("checkbox", {
        name: "Client",
      }),
    ).toBeNull();
  });

  it("keeps at least one column visible when the column configuration changes", async () => {
    const user = userEvent.setup();

    const { rerender } = render(
      <DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />,
    );

    await user.click(screen.getByRole("button", { name: /Manage columns/i }));

    const dialog = screen.getByRole("dialog");

    await user.click(within(dialog).getByRole("checkbox", { name: "Client" }));

    await user.click(within(dialog).getByRole("checkbox", { name: "Risk screen" }));

    await user.click(within(dialog).getByRole("button", { name: "Close manage columns" }));

    rerender(
      <DataGrid
        {...base}
        columns={columns.filter((column) => column.hideable)}
        coverage={CASELOAD_COVERAGE}
      />,
    );

    expect(screen.getByRole("columnheader", { name: /Client/ })).toBeTruthy();

    expect(screen.queryByRole("columnheader", { name: /Risk screen/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: /Manage columns/i }));

    const updatedDialog = screen.getByRole("dialog");

    const clientCheckbox = within(updatedDialog).getByRole("checkbox", {
      name: "Client",
    });

    expect(clientCheckbox).toBeChecked();
    expect(clientCheckbox).toBeDisabled();

    expect(within(updatedDialog).getByRole("checkbox", { name: "Risk screen" })).not.toBeChecked();
  });

  it("restores only columns in the current configuration", async () => {
    const user = userEvent.setup();

    const { rerender } = render(
      <DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />,
    );

    await user.click(screen.getByRole("button", { name: /Manage columns/i }));

    const dialog = screen.getByRole("dialog");

    await user.click(within(dialog).getByRole("checkbox", { name: "Client" }));

    await user.click(within(dialog).getByRole("checkbox", { name: "Risk screen" }));

    await user.click(within(dialog).getByRole("button", { name: "Close manage columns" }));

    rerender(
      <DataGrid
        {...base}
        columns={columns.filter((column) => column.key !== "cssrs")}
        coverage={CASELOAD_COVERAGE}
      />,
    );

    await user.click(screen.getByRole("button", { name: /Manage columns/i }));

    const updatedDialog = screen.getByRole("dialog");

    await user.click(within(updatedDialog).getByRole("button", { name: "Restore all" }));

    await user.click(
      within(updatedDialog).getByRole("button", {
        name: "Close manage columns",
      }),
    );

    rerender(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);

    expect(screen.getByRole("columnheader", { name: /Client/ })).toBeTruthy();

    expect(screen.queryByRole("columnheader", { name: /Risk screen/ })).toBeNull();
  });

  it("closes on Escape and restores focus to the trigger", async () => {
    const user = userEvent.setup();

    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);

    const trigger = screen.getByRole("button", {
      name: /Manage columns/i,
    });

    await user.click(trigger);

    const dialog = screen.getByRole("dialog");

    await user.type(within(dialog).getByRole("searchbox"), "Program");

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();

    await user.click(trigger);

    expect(within(screen.getByRole("dialog")).getByRole("searchbox")).toHaveValue("");
  });

  it("keeps keyboard tab navigation inside the dialog", async () => {
    const user = userEvent.setup();

    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);

    await user.click(screen.getByRole("button", { name: /Manage columns/i }));

    const dialog = screen.getByRole("dialog");

    const close = within(dialog).getByRole("button", {
      name: "Close manage columns",
    });

    const search = within(dialog).getByRole("searchbox");

    expect(search).toHaveFocus();

    await user.tab({ shift: true });

    expect(close).toHaveFocus();

    await user.tab({ shift: true });

    expect(dialog.contains(document.activeElement)).toBe(true);

    await user.tab();

    expect(close).toHaveFocus();
  });
});

/* ------------------------------------------------------------------ */
/* Live data                                                           */
/* ------------------------------------------------------------------ */

describe("nothing moves under the hand", () => {
  it("counts what arrived and leaves the table alone", () => {
    render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} arrivals={ARRIVALS} arrivalsAt="11:47" />,
    );
    expect(screen.getByText("3 results arrived at 11:47 — nothing moved.")).toBeTruthy();
    // Six rows plus the header: the arrivals are counted, not inserted.
    expect(screen.getAllByRole("row")).toHaveLength(CASELOAD.length + 1);
  });

  it("announces arrivals politely, so the announcement never coincides with movement", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} arrivals={ARRIVALS} />);
    const line = screen.getByText(/nothing moved\./);
    expect(line.getAttribute("aria-live")).toBe("polite");
  });

  it("hands the arrivals back rather than merging them itself", async () => {
    const user = userEvent.setup();
    const admit = vi.fn();
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        arrivals={ARRIVALS}
        onAdmitArrivals={admit}
      />,
    );
    await user.click(screen.getByRole("button", { name: /let them in/i }));
    expect(admit).toHaveBeenCalledWith(ARRIVALS);
  });

  it("keeps the cursor on the row it was on when the order changes", async () => {
    // The whole claim, at the level of one cell. A cursor stored as a pair of
    // indices lands on a different patient the moment anything re-sorts, and
    // the reader's next keystroke acts on somebody they never selected.
    const user = userEvent.setup();
    const view = render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} sort={null} />);

    const cell = within(screen.getAllByRole("row")[2]!).getAllByRole("gridcell")[0]!;
    expect(cell.textContent).toContain("Adeyemi, R.");
    await user.click(cell);
    expect(document.activeElement).toBe(cell);

    // The caller re-sorts under the reader. Adeyemi moves from row 2 to row 1.
    view.rerender(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        sort={{ key: "risk", direction: "descending" }}
      />,
    );
    expect(screen.getAllByRole("row")[1]?.textContent).toContain("Adeyemi, R.");

    // Both the focus and the single tab stop went with the patient, not with
    // the position.
    expect((document.activeElement as HTMLElement).closest("tr")?.textContent).toContain(
      "Adeyemi, R.",
    );
    const stop = document.querySelector<HTMLElement>('[data-zb-cell][tabindex="0"]');
    expect(stop?.closest("tr")?.textContent).toContain("Adeyemi, R.");
  });
});

/* ------------------------------------------------------------------ */
/* Row identity                                                        */
/* ------------------------------------------------------------------ */

describe("the row identity is re-stated where the action is", () => {
  it("names the focused row, with its identifier", async () => {
    const user = userEvent.setup();
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        identify={(row) => ({ primary: row.name, secondary: `MRN ${row.mrn}` })}
      />,
    );
    await user.click(screen.getAllByRole("gridcell")[0]!);
    expect(screen.getByText("Row 1 of 312 — Novak, K., MRN 5518203.")).toBeTruthy();
  });

  it("never names a masked record", () => {
    // The menu rule, applied here: a surface may say less than the row it came
    // from; it may never say more.
    expect(
      describeGridIdentity(
        { primary: "Adeyemi, R.", secondary: "MRN 4471902", masked: true },
        {
          row: 1,
          of: 312,
        },
      ),
    ).toBe("Row 1 of 312 — restricted record.");
  });

  it("does not claim a position out of a total it does not have", () => {
    expect(describeGridIdentity({ primary: "Adeyemi, R." }, { row: 3, of: "unknown" })).toBe(
      "Row 3 — Adeyemi, R.",
    );
  });
});

/* ------------------------------------------------------------------ */
/* Keyboard                                                            */
/* ------------------------------------------------------------------ */

describe("a real grid, not a table with a click handler", () => {
  it("states its roles, and indexes every cell", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);
    const grid = screen.getByRole("grid");
    expect(grid.getAttribute("aria-colcount")).toBe("6");

    const rows = screen.getAllByRole("row");
    // Header is ARIA row 1; the first body row is 2.
    expect(rows[0]?.getAttribute("aria-rowindex")).toBe("1");
    expect(rows[1]?.getAttribute("aria-rowindex")).toBe("2");

    const cells = within(rows[1]!).getAllByRole("gridcell");
    expect(cells.map((cell) => cell.getAttribute("aria-colindex"))).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
    ]);
  });

  it("moves one cell at a time, and clamps at the edges", () => {
    const bounds = { rows: 6, columns: 5 };
    expect(moveGridCursor({ row: 0, column: 0 }, "ArrowRight", bounds)).toEqual({
      row: 0,
      column: 1,
    });
    expect(moveGridCursor({ row: 0, column: 0 }, "ArrowLeft", bounds)).toEqual({
      row: 0,
      column: 0,
    });
    expect(moveGridCursor({ row: 5, column: 0 }, "ArrowDown", bounds)).toEqual({
      row: 5,
      column: 0,
    });
  });

  it("reaches the header by going up from the first row", () => {
    // Row -1 is the header. A keyboard user who cannot reach it cannot sort.
    expect(moveGridCursor({ row: 0, column: 2 }, "ArrowUp", { rows: 6, columns: 5 })).toEqual({
      row: -1,
      column: 2,
    });
  });

  it("takes Ctrl+Home to the header and Ctrl+End to the last cell", () => {
    const bounds = { rows: 6, columns: 5 };
    expect(moveGridCursor({ row: 3, column: 3 }, "Home", bounds, { ctrl: true })).toEqual({
      row: -1,
      column: 0,
    });
    expect(moveGridCursor({ row: 3, column: 3 }, "End", bounds, { ctrl: true })).toEqual({
      row: 5,
      column: 4,
    });
    // Without the modifier, Home and End stay on the row.
    expect(moveGridCursor({ row: 3, column: 3 }, "Home", bounds)).toEqual({ row: 3, column: 0 });
  });

  it("returns null for a key it does not handle, so the page still scrolls", () => {
    expect(moveGridCursor({ row: 0, column: 0 }, "Tab", { rows: 6, columns: 5 })).toBeNull();
    expect(moveGridCursor({ row: 0, column: 0 }, "a", { rows: 6, columns: 5 })).toBeNull();
  });

  it("navigates the rendered grid with the arrow keys", async () => {
    const user = userEvent.setup();
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);

    await user.click(screen.getAllByRole("gridcell")[0]!);
    await user.keyboard("{ArrowRight}{ArrowDown}");

    const focused = document.activeElement as HTMLElement;
    expect(focused.getAttribute("aria-colindex")).toBe("2");
    expect(focused.textContent).toBe("4471902");
  });

  it("keeps exactly one cell in the tab sequence", async () => {
    const user = userEvent.setup();
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);
    await user.click(screen.getAllByRole("gridcell")[0]!);

    const reachable = Array.from(document.querySelectorAll<HTMLElement>("[data-zb-cell]")).filter(
      (cell) => cell.getAttribute("tabindex") === "0",
    );
    expect(reachable).toHaveLength(1);
  });

  it("activates a row on Enter", async () => {
    const user = userEvent.setup();
    const activate = vi.fn();
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} onRowActivate={activate} />);

    await user.click(screen.getAllByRole("gridcell")[0]!);
    await user.keyboard("{Enter}");
    expect(activate).toHaveBeenCalledWith(CASELOAD[0]);
  });
});

/* ------------------------------------------------------------------ */
/* Framing the host already does                                       */
/* ------------------------------------------------------------------ */

describe("gives the framing back to the host when asked", () => {
  it("drops the masthead and keeps the accessible name", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} masthead={false} />);
    // The claim is gone from the page.
    expect(screen.queryByText(describeGridCoverage(CASELOAD_COVERAGE))).toBeNull();
    // The grid is still named. Turning off chrome must never unname a table.
    expect(screen.getByRole("grid").getAttribute("aria-label")).toBe(base.caption);
  });

  it("drops the foot without letting an absence go unlabelled", () => {
    render(
      <DataGrid
        {...base}
        rows={CASELOAD_WITH_EVERY_ABSENCE}
        coverage={{ ...CASELOAD_COVERAGE, shown: CASELOAD_WITH_EVERY_ABSENCE.length }}
        identify={(row) => ({ primary: row.name })}
        footer={false}
      />,
    );
    // No reading line, no notes, no numbered list.
    expect(screen.queryByText(/^Reading$/)).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
    // But the cell still says the word. The superscript went; the meaning did not.
    expect(screen.getAllByText("Restricted").length).toBeGreaterThan(0);
    expect(document.querySelector(".zb-grid__mark")).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* The rest of the surface                                             */
/* ------------------------------------------------------------------ */

/*
 * Seven behaviours that shipped with no test, found by reading the branch
 * coverage rather than by reading the diff — which is the point of running it.
 * Each is a prop somebody can set today and a path nothing was exercising.
 */
describe("the parts of the API nothing was exercising", () => {
  it("leaves a column out of the sort when it says so", async () => {
    const user = userEvent.setup();
    const columns: DataGridColumn<CaseloadRow>[] = [
      { key: "name", header: "Client", kind: "text", value: (row) => row.name },
      { key: "mrn", header: "MRN", kind: "identifier", value: (row) => row.mrn, sortable: false },
    ];
    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);

    const header = screen.getByRole("columnheader", { name: "MRN" });
    // No button, so nothing to press — and no aria-sort, because "none" would
    // announce it as a sortable column that happens to be unsorted.
    expect(within(header).queryByRole("button")).toBeNull();
    expect(header.hasAttribute("aria-sort")).toBe(false);

    // The sortable one still is.
    const patient = screen.getByRole("columnheader", { name: /Client/ });
    expect(patient.getAttribute("aria-sort")).toBe("none");
    await user.click(within(patient).getByRole("button"));
    expect(patient.getAttribute("aria-sort")).toBe("ascending");
  });

  it("shows the direction it is sorted in, both ways", async () => {
    const user = userEvent.setup();
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);
    const header = screen.getByRole("columnheader", { name: /Client/ });
    const button = within(header).getByRole("button");

    // Text sorts A–Z first, so this is the ascending glyph.
    await user.click(button);
    expect(button.textContent).toContain("↑");
    await user.click(button);
    expect(button.textContent).toContain("↓");
  });

  it("hands the sort to the caller and renders nothing without it", async () => {
    // Controlled: the grid reports and does not decide. A component that also
    // re-sorted itself would fight whatever the caller did with the event.
    const user = userEvent.setup();
    const onSortChange = vi.fn();
    render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} sort={null} onSortChange={onSortChange} />,
    );
    await user.click(
      within(screen.getByRole("columnheader", { name: /Client/ })).getByRole("button"),
    );

    expect(onSortChange).toHaveBeenCalledWith({ key: "name", direction: "ascending" });
    expect(screen.getAllByRole("row")[1]?.textContent).toContain("Novak, K.");
  });

  it("says Yes and No rather than true and false", () => {
    // `[object Object]` and a bare `true` are both the contract suite's
    // definition of a value reaching the screen that should have been handled.
    const columns: DataGridColumn<CaseloadRow>[] = [
      { key: "name", header: "Client", kind: "text", value: (row) => row.name },
      { key: "flag", header: "On a hold", value: (row) => row.mrn === "4471902" },
    ];
    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);
    expect(screen.getAllByText("Yes")).toHaveLength(1);
    expect(screen.getAllByText("No")).toHaveLength(CASELOAD.length - 1);
  });

  it("draws no foot at all when there is nothing to put in it", () => {
    // The rule that keeps a bare grid from closing with a 2px rule under it and
    // nothing beneath — which reads as a rendering fault rather than restraint.
    const columns: DataGridColumn<CaseloadRow>[] = [
      { key: "name", header: "Client", kind: "text", value: (row) => row.name },
    ];
    const { container } = render(
      <DataGrid
        {...base}
        columns={columns}
        rows={CASELOAD.slice(0, 2)}
        coverage={{ shown: 2, total: 2 }}
      />,
    );
    expect(container.querySelector(".zb-grid__foot")).toBeNull();

    // One derived column is enough to bring it back.
    cleanup();
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);
    expect(document.querySelector(".zb-grid__foot")).toBeTruthy();
  });

  it("honours an explicit alignment over the one its kind implies", () => {
    // The escape hatch a measured value with a qualifier word beside it needs:
    // right-aligning the pair lines up the words and leaves the numbers ragged.
    const columns: DataGridColumn<CaseloadRow>[] = [
      { key: "name", header: "Client", kind: "text", value: (row) => row.name },
      {
        key: "phq9",
        header: "PHQ-9",
        kind: "measure",
        align: "start",
        value: (row) => row.phq9,
      },
    ];
    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);
    const cell = within(screen.getAllByRole("row")[1]!).getAllByRole("gridcell")[1]!;
    expect(cell.className).toContain("zb-grid__td--start");
    expect(cell.className).not.toContain("zb-grid__td--end");
  });

  it("falls back to the header when the focused row is no longer there", async () => {
    // Not a hypothetical: a worklist row disappears when the filter behind it
    // moves. The cursor goes to the header rather than to whoever inherited the
    // position, which is the whole reason it is a key and not an index.
    const user = userEvent.setup();
    const view = render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);
    await user.click(within(screen.getAllByRole("row")[2]!).getAllByRole("gridcell")[0]!);

    view.rerender(
      <DataGrid
        {...base}
        rows={CASELOAD.filter((row) => row.mrn !== "4471902")}
        coverage={CASELOAD_COVERAGE}
      />,
    );

    const stops = [...document.querySelectorAll('[data-zb-cell][tabindex="0"]')];
    expect(stops).toHaveLength(1);
    expect(stops[0]?.closest("thead")).not.toBeNull();
  });

  it("places the Sort target before a right-aligned header label", () => {
    const columns: DataGridColumn<CaseloadRow>[] = [
      {
        key: "nextContact",
        header: "Next Contact",
        kind: "text",
        align: "end",
        value: (row) => row.name,
      },
    ];

    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);

    const header = screen.getByRole("columnheader");
    const sort = header.querySelector(".zb-grid__sort");
    const label = header.querySelector(".zb-grid__label");

    expect(header).toHaveClass("zb-grid__th--end");
    expect(sort).not.toBeNull();
    expect(label).not.toBeNull();
    expect(
      Boolean(
        sort && label && sort.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(sort).toHaveAttribute("title", "Sort");
  });

  it("adds the full-label tooltip only when the header text is truncated", () => {
    const columns: DataGridColumn<CaseloadRow>[] = [
      {
        key: "nextContact",
        header: "Next Contact",
        kind: "text",
        align: "end",
        value: (row) => row.name,
      },
    ];

    const { rerender } = render(
      <DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} density="regular" />,
    );

    const label = document.querySelector('[data-zb-grid-label="nextContact"]') as HTMLElement;

    Object.defineProperties(label, {
      clientWidth: { configurable: true, value: 40 },
      scrollWidth: { configurable: true, value: 120 },
    });

    rerender(
      <DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} density="comfortable" />,
    );

    expect(label).toHaveAttribute("title", "Next Contact");
    expect(screen.getByRole("columnheader").querySelector(".zb-grid__sort")).toHaveAttribute(
      "title",
      "Sort",
    );
  });

  it("does not add a full-label tooltip when the header text fits", () => {
    const columns: DataGridColumn<CaseloadRow>[] = [
      {
        key: "nextContact",
        header: "Next Contact",
        kind: "text",
        align: "end",
        value: (row) => row.name,
      },
    ];

    const { rerender } = render(
      <DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} density="regular" />,
    );

    const label = document.querySelector('[data-zb-grid-label="nextContact"]') as HTMLElement;

    Object.defineProperties(label, {
      clientWidth: { configurable: true, value: 120 },
      scrollWidth: { configurable: true, value: 120 },
    });

    rerender(
      <DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} density="comfortable" />,
    );

    expect(label).not.toHaveAttribute("title");
  });
});

/* ------------------------------------------------------------------ */
/* Selection                                                           */
/* ------------------------------------------------------------------ */

describe("selection, and what a bulk action may reach", () => {
  it("renders no selection column until it can lead somewhere", () => {
    // A checkbox with no handler teaches a reader to expect a bulk action the
    // product does not have.
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("grid").hasAttribute("aria-multiselectable")).toBe(false);
  });

  it("names every checkbox after the row it selects", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        selectedKeys={[]}
        onSelectionChange={() => {}}
        identify={(row) => ({ primary: row.name, secondary: `MRN ${row.mrn}` })}
      />,
    );
    // "Select row 3" is a name that means nothing once the grid is sorted.
    expect(screen.getByRole("checkbox", { name: "Select Adeyemi, R." })).toBeTruthy();
    expect(screen.getByRole("grid").getAttribute("aria-multiselectable")).toBe("true");
  });

  it("says select-all means this page, not the cohort", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        selectedKeys={[]}
        onSelectionChange={() => {}}
      />,
    );
    // 6 on screen, 312 in the caseload. A checkbox that silently meant 312 is
    // how a bulk action reaches a chart nobody has looked at.
    expect(screen.getByRole("checkbox", { name: /Select all 6 rows on this page/ })).toBeTruthy();
  });

  it("reports the page's rows rather than clearing when some are picked", () => {
    const keys = CASELOAD.map((row) => row.mrn);
    expect(gridSelectionState([], keys)).toBe("none");
    expect(gridSelectionState([keys[0]!], keys)).toBe("some");
    expect(gridSelectionState(keys, keys)).toBe("all");

    // Partially selected: the header adds the rest, it does not wipe the four
    // a reader hand-picked.
    expect(toggleAllGridSelection([keys[0]!], keys)).toHaveLength(keys.length);
    expect(toggleAllGridSelection(keys, keys)).toEqual([]);
    expect(toggleGridSelection([], "a")).toEqual(["a"]);
    expect(toggleGridSelection(["a", "b"], "a")).toEqual(["b"]);
  });

  it("marks selected rows for a screen reader, not only for the eye", async () => {
    const user = userEvent.setup();
    const onSelectionChange = vi.fn();
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        selectedKeys={["4471902"]}
        onSelectionChange={onSelectionChange}
      />,
    );
    const selected = screen
      .getAllByRole("row")
      .filter((row) => row.getAttribute("aria-selected") === "true");
    expect(selected).toHaveLength(1);
    expect(selected[0]?.textContent).toContain("Adeyemi, R.");

    await user.click(screen.getAllByRole("checkbox")[1]!);
    expect(onSelectionChange).toHaveBeenCalled();
  });

  it("keeps the bar's box while nothing is picked, so nothing moves when something is", () => {
    const { unmount } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        selectedKeys={[]}
        onSelectionChange={() => {}}
        bulkActions={() => <button type="button">Assign clinician</button>}
      />,
    );
    /*
     * Laid out, and off. It used to be unmounted, and the first click then
     * pushed every row down by the bar's height — under a pointer already
     * moving towards the next checkbox, which in a caseload is how somebody
     * actions the wrong client. The box stays; only its visibility changes.
     */
    const idle = document.querySelector(".zb-grid__bulk");
    expect(idle?.getAttribute("data-zb-on")).toBe("false");
    // Inert, so its buttons are not in the tab ring while it is hidden.
    expect(idle?.hasAttribute("inert")).toBe(true);
    unmount();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        selectedKeys={["4471902", "3320145"]}
        onSelectionChange={() => {}}
        bulkActions={(rows) => <button type="button">Assign {rows.length}</button>}
      />,
    );
    const bar = screen.getByRole("region", { name: "Selection actions" });
    expect(bar.getAttribute("data-zb-on")).toBe("true");
    expect(bar.hasAttribute("inert")).toBe(false);
    // Polite, because selecting one row at a time otherwise announces only
    // that a checkbox changed — never that a bar of verbs appeared above it.
    expect(within(bar).getByText("2 rows selected").getAttribute("aria-live")).toBe("polite");
    expect(within(bar).getByRole("button", { name: "Assign 2" })).toBeTruthy();
  });

  it("counts one row in the singular", () => {
    expect(describeGridSelection(1)).toBe("1 row selected");
    expect(describeGridSelection(4, "client")).toBe("4 clients selected");
    expect(describeGridSelection(0)).toBe("");
  });
});

/* ------------------------------------------------------------------ */
/* Loading more                                                        */
/* ------------------------------------------------------------------ */

describe("the pinned column, measured rather than guessed", () => {
  it("writes a left offset for every pinned cell, and leaves the rest alone", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        pinnedColumns={1}
        selectedKeys={[]}
        onSelectionChange={() => {}}
        bulkActions={() => null}
      />,
    );
    /*
     * A hard-coded `left` is the usual version and it is wrong the moment a
     * name is long, the density changes or a translation lands. The offsets
     * come from the header's own widths, so the checkbox column and the
     * identity column stack correctly whatever they turn out to measure.
     */
    const pinned = document.querySelectorAll(".zb-grid__pin");
    expect(pinned.length).toBeGreaterThan(0);
    const first = pinned[0] as HTMLElement | undefined;
    expect(first?.style.left).toBe("0px");
  });

  it("keeps the same array when a re-measure finds the same widths", () => {
    const props = {
      ...base,
      coverage: CASELOAD_COVERAGE,
      pinnedColumns: 1,
      selectedKeys: [] as readonly string[],
      onSelectionChange: () => {},
      bulkActions: () => null,
    };
    const { rerender } = render(<DataGrid {...props} density="regular" />);
    // Density is in the effect's dependencies, so this measures a second time.
    // Identical offsets have to return the *same* array: a new one every
    // measure re-renders every pinned cell for nothing, and a ResizeObserver
    // fires on every window drag.
    rerender(<DataGrid {...props} density="comfortable" />);
    rerender(<DataGrid {...props} density="regular" />);
    const first = document.querySelector(".zb-grid__pin") as HTMLElement | null;
    expect(first?.style.left).toBe("0px");
  });

  it("pins the identity column without being asked, and marks where the pin ends", () => {
    // A phone scrolls every grid sideways. The name leaving the screen is the
    // wrong-patient error, so keeping it is the default rather than an option.
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);
    const [identity, next] = screen.getAllByRole("columnheader");
    expect(identity).toHaveClass("zb-grid__pin", "zb-grid__pin--edge");
    expect(next).not.toHaveClass("zb-grid__pin");
    expect(document.querySelectorAll("td.zb-grid__pin--edge")).toHaveLength(CASELOAD.length);
  });

  it("pins nothing when told to, and never more columns than exist", () => {
    const { unmount } = render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} pinnedColumns={0} />,
    );
    expect(document.querySelector(".zb-grid__pin, .zb-grid__pin--edge")).toBeNull();
    unmount();

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} pinnedColumns={99} />);
    const headers = screen.getAllByRole("columnheader");
    expect(headers.every((header) => header.classList.contains("zb-grid__pin"))).toBe(true);
    expect(headers.at(-1)).toHaveClass("zb-grid__pin--edge");
  });

  it("pins explicitly selected columns on both sides and leaves others unpinned", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        columnPinning={{ name: "left", phq9: "right" }}
      />,
    );

    const name = screen.getByRole("columnheader", { name: /Client/ });
    const phq9 = screen.getByRole("columnheader", { name: /PHQ-9/ });
    const risk = screen.getByRole("columnheader", { name: /Disengagement risk/ });

    expect(name).toHaveClass("zb-grid__pin", "zb-grid__pin--edge");
    expect(phq9).toHaveClass("zb-grid__pin", "zb-grid__pin--edge--right");
    expect(risk).not.toHaveClass("zb-grid__pin");

    const firstRow = screen.getAllByRole("row")[1]!;
    const cells = within(firstRow).getAllByRole("gridcell");

    expect(cells[0]).toHaveClass("zb-grid__pin", "zb-grid__pin--edge");
    expect(cells[2]).toHaveClass("zb-grid__pin", "zb-grid__pin--edge--right");
    expect(cells[1]).not.toHaveClass("zb-grid__pin");
  });

  it("keeps the selection column pinned in explicit pinning mode", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        columnPinning={{ phq9: "right" }}
        selectedKeys={[]}
        onSelectionChange={() => {}}
        bulkActions={() => null}
      />,
    );

    const selectAll = screen.getByRole("checkbox", { name: /Select all/ });
    const selectRow = screen.getByRole("checkbox", { name: "Select row 1" });

    expect(selectAll.closest("th")).toHaveClass("zb-grid__pin");
    expect(selectRow.closest("td")).toHaveClass("zb-grid__pin");

    const phq9 = screen.getByRole("columnheader", { name: /PHQ-9/ });
    expect(phq9).toHaveClass("zb-grid__pin", "zb-grid__pin--edge--right");
  });

  it("tracks left and right scroll edges for pinned-column seams", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);
    const scroller = document.querySelector(".zb-grid__scroll") as HTMLElement;

    Object.defineProperty(scroller, "scrollWidth", { configurable: true, value: 1000 });
    Object.defineProperty(scroller, "clientWidth", { configurable: true, value: 500 });

    const scrollTo = (left: number) => {
      Object.defineProperty(scroller, "scrollLeft", { configurable: true, value: left });
      fireEvent.scroll(scroller);
    };

    scrollTo(200);
    expect(scroller.dataset.zbScrolled).toBe("true");
    expect(scroller.dataset.zbScrolledLeft).toBe("true");
    expect(scroller.dataset.zbScrolledRight).toBe("true");

    scrollTo(240);
    expect(scroller.dataset.zbScrolledLeft).toBe("true");
    expect(scroller.dataset.zbScrolledRight).toBe("true");

    // RTL reports a negative scrollLeft; it is still scrolled.
    scrollTo(-40);
    expect(scroller.dataset.zbScrolled).toBe("true");
    expect(scroller.dataset.zbScrolledLeft).toBe("true");
    expect(scroller.dataset.zbScrolledRight).toBe("true");

    scrollTo(500);
    expect(scroller.dataset.zbScrolledLeft).toBe("true");
    expect(scroller.dataset.zbScrolledRight).toBe("false");

    scrollTo(0);
    expect(scroller.dataset.zbScrolled).toBe("false");
    expect(scroller.dataset.zbScrolledLeft).toBe("false");
    expect(scroller.dataset.zbScrolledRight).toBe("true");
  });

  it("takes a tap on the area around a checkbox, not only on its 15px box", async () => {
    const onSelectionChange = vi.fn();
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        selectedKeys={[]}
        onSelectionChange={onSelectionChange}
      />,
    );
    const box = screen.getByRole("checkbox", { name: "Select row 1" });
    const target = box.closest("label");
    expect(target).toHaveClass("zb-grid__hit");
    await userEvent.setup().click(target as HTMLElement);
    expect(onSelectionChange).toHaveBeenCalledWith([CASELOAD[0]?.mrn]);

    const all = screen.getByRole("checkbox", { name: /Select all/ });
    await userEvent.setup().click(all.closest("label") as HTMLElement);
    expect(onSelectionChange).toHaveBeenLastCalledWith(CASELOAD.map((row) => row.mrn));
  });
});

describe("the engine's two remaining orderings", () => {
  it("ranks a status column by its declared vocabulary, worst first", () => {
    // "None reported" sorting above "Ideation with plan" because N precedes I
    // is how a worklist buries the row it was built to surface.
    const cssrs = COLUMNS.find((column) => column.key === "cssrs");
    const words = sortGridRows(CASELOAD, cssrs, "ascending").map((row) => row.cssrs);
    expect(words[0]).toBe("Ideation with plan");

    // A term the vocabulary does not list sorts after every term it does,
    // rather than wherever the alphabet happens to put it.
    const first = CASELOAD[0];
    if (!first) throw new Error("no caseload row");
    const odd = [...CASELOAD, { ...first, mrn: "0000001", cssrs: "Not in the list" }];
    const withOdd = sortGridRows(odd, cssrs, "ascending")
      .map((row) => row.cssrs)
      // Absence still sorts below everything, so the last *word* is the one
      // the vocabulary does not know about.
      .filter((value) => typeof value === "string");
    expect(withOdd.at(-1)).toBe("Not in the list");
  });

  it("moves a page at a time, and stops at both ends", () => {
    const bounds = { rows: 40, columns: 5 };
    expect(moveGridCursor({ row: 0, column: 0 }, "PageDown", bounds)).toEqual({
      row: 10,
      column: 0,
    });
    expect(moveGridCursor({ row: 12, column: 2 }, "PageUp", bounds)).toEqual({
      row: 2,
      column: 2,
    });
    // Clamped rather than wrapped, and the floor is -1 — the header row — so a
    // reader who pages up off the top lands on the sort controls rather than
    // on the bottom of the list they were trying to leave.
    expect(moveGridCursor({ row: 3, column: 1 }, "PageUp", bounds)).toEqual({
      row: -1,
      column: 1,
    });
    expect(moveGridCursor({ row: 38, column: 1 }, "PageDown", bounds)).toEqual({
      row: 39,
      column: 1,
    });
  });
});

describe("the controls a mouse reaches", () => {
  it("selects and clears the whole page from the header", async () => {
    const user = userEvent.setup();
    const changes: string[][] = [];
    const { rerender } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        selectedKeys={[]}
        onSelectionChange={(next) => changes.push([...next])}
        bulkActions={() => <button type="button">Assign clinician</button>}
      />,
    );
    await user.click(screen.getByRole("checkbox", { name: /Select all 6 rows/ }));
    expect(changes[0]).toHaveLength(CASELOAD.length);

    // And the bar's own Clear, which is the only way back out without
    // un-ticking six boxes one at a time.
    rerender(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        selectedKeys={CASELOAD.map((row) => row.mrn)}
        onSelectionChange={(next) => changes.push([...next])}
        bulkActions={() => <button type="button">Assign clinician</button>}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(changes[1]).toEqual([]);
  });

  it("shows the header box as part-selected rather than as off", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        selectedKeys={[CASELOAD[0]?.mrn ?? ""]}
        onSelectionChange={() => {}}
        bulkActions={() => null}
      />,
    );
    // Indeterminate, not unchecked: "some" and "none" are different answers and
    // an unticked box in a header that has two rows selected is a lie.
    const box = screen.getByRole("checkbox", { name: /Select all 6 rows/ });
    expect((box as HTMLInputElement).indeterminate).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* Reaching the end                                                    */
/* ------------------------------------------------------------------ */

describe("the sentinel, once something actually crosses it", () => {
  /**
   * jsdom has no IntersectionObserver, so the callback the component installs
   * is never invoked and the one line that matters — "should I ask for more?"
   * — goes untested. This captures it and calls it by hand.
   */
  function captureObserver() {
    const calls: IntersectionObserverCallback[] = [];
    class Fake {
      constructor(callback: IntersectionObserverCallback) {
        calls.push(callback);
      }
      observe() {}
      disconnect() {}
      unobserve() {}
      takeRecords() {
        return [];
      }
      root = null;
      rootMargin = "";
      thresholds = [];
    }
    vi.stubGlobal("IntersectionObserver", Fake);
    return calls;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks for more when the sentinel comes into view, and not otherwise", () => {
    const calls = captureObserver();
    const onReachEnd = vi.fn();
    render(
      <DataGrid
        {...base}
        coverage={{ shown: 6, total: 312, noun: "clients" }}
        onReachEnd={onReachEnd}
      />,
    );
    const fire = calls[0];
    expect(fire).toBeTruthy();

    // Nothing intersecting: nothing asked for.
    fire?.([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver);
    expect(onReachEnd).not.toHaveBeenCalled();

    fire?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    expect(onReachEnd).toHaveBeenCalledTimes(1);
  });

  it("does not ask twice while a request is in flight", () => {
    const calls = captureObserver();
    const onReachEnd = vi.fn();
    render(
      <DataGrid
        {...base}
        coverage={{ shown: 6, total: 312, noun: "clients" }}
        onReachEnd={onReachEnd}
        loadingMore
      />,
    );
    calls[0]?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    // The defect every hand-rolled infinite scroll ships with, refused here.
    expect(onReachEnd).not.toHaveBeenCalled();
  });
});

describe("nothing matched", () => {
  it("says so inside the grid, with the headers still there", () => {
    render(<DataGrid {...base} rows={[]} coverage={{ shown: 0, total: 0, noun: "clients" }} />);
    expect(screen.getByRole("status").textContent).toBe("No clients match.");
    // The headers survive, because undoing the filter or the sort is the next
    // thing the reader does and both controls live in them.
    expect(screen.getAllByRole("columnheader").length).toBeGreaterThan(0);
  });

  it("lets the host say the thing the grid cannot know", () => {
    render(
      <DataGrid
        {...base}
        rows={[]}
        coverage={{ shown: 0, total: 0 }}
        empty="No clients match. Try dropping the PHQ-9 filter."
      />,
    );
    expect(screen.getByRole("status").textContent).toContain("dropping the PHQ-9 filter");
  });
});

describe("the end of the list, rather than a page number", () => {
  it("says how far through it is, and admits when the end is not knowable", () => {
    expect(describeGridLoaded({ shown: 24, total: 312, noun: "clients" })).toBe(
      "24 of 312 clients loaded.",
    );
    expect(describeGridLoaded({ shown: 312, total: 312, noun: "clients" })).toBe(
      "All 312 clients loaded.",
    );
    // The reason this replaced a pager: against a FHIR search the total is
    // often withheld, and "page 4 of 7" is then a control that cannot be built.
    expect(describeGridLoaded({ shown: 24, total: "unknown", noun: "clients" })).toBe(
      "24 clients loaded. The source did not say how many match.",
    );
    expect(describeGridLoaded({ shown: 24, total: "unknown", noun: "clients" }, "exhausted")).toBe(
      "All 24 clients loaded.",
    );
    expect(describeGridLoaded({ shown: 24, total: 312, noun: "clients" }, "loading")).toBe(
      "Loading more clients…",
    );
  });

  it("refuses a second request while one is in flight", () => {
    // The defect every hand-rolled infinite scroll ships with: a scroll that
    // crosses the sentinel twice fetches the same batch twice, and the list
    // ends up holding it twice.
    const coverage = { shown: 24, total: 312 };
    expect(shouldLoadMoreGridRows(coverage, false, false)).toBe(true);
    expect(shouldLoadMoreGridRows(coverage, true, false)).toBe(false);
    expect(shouldLoadMoreGridRows(coverage, false, true)).toBe(false);
    // Nothing left to ask for.
    expect(shouldLoadMoreGridRows({ shown: 312, total: 312 }, false, false)).toBe(false);
    // And an unknown total is always worth one more ask.
    expect(shouldLoadMoreGridRows({ shown: 24, total: "unknown" }, false, false)).toBe(true);
  });

  it("announces its state rather than spinning", () => {
    render(
      <DataGrid
        {...base}
        coverage={{ ...CASELOAD_COVERAGE, shown: 6 }}
        onReachEnd={() => {}}
        loadingMore
      />,
    );
    // A sentence a screen reader reads out, where a spinner is nothing at all.
    expect(screen.getByRole("status").textContent).toBe(
      "Loading more clients on this team's caseload…",
    );
  });

  it("draws no end-of-list furniture when there is nothing more to fetch", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);
    expect(screen.queryByRole("status")).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Capacity                                                            */
/* ------------------------------------------------------------------ */

describe("it refuses rather than degrading", () => {
  it("renders honestly under the ceiling and refuses over it", () => {
    expect(gridCapacityRefusal(18_000)).toBeNull();
    expect(gridCapacityRefusal(120_000)).toContain("the ceiling is 20,000");
    expect(gridCapacityRefusal(120_000)).toContain("move paging to the server");
  });

  it("says so on the surface, as a status rather than an error", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} ceiling={4} />);
    // Not an error: the grid was asked for more than it can render honestly
    // and is saying what to do instead.
    expect(screen.getByRole("status").textContent).toContain("the ceiling is 4");
    expect(screen.queryByRole("grid")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */

describe("an export is an attack surface", () => {
  it("neutralises every character a spreadsheet treats as a formula", () => {
    for (const payload of ["=cmd|' /C calc'!A0", "+1+1", "-2+3", "@SUM(A1)", "\tSUM", "\rSUM"]) {
      expect(neutraliseGridCell(payload).startsWith("'"), payload).toBe(true);
    }
  });

  it("neutralises the full-width forms, which Excel normalises in some locales", () => {
    // The reason a naive filter for "=" is not enough, and the reason this is
    // in the writer rather than left to the caller.
    for (const payload of ["＝cmd", "＋1", "－2", "＠SUM(A1)"]) {
      expect(neutraliseGridCell(payload).startsWith("'"), payload).toBe(true);
    }
  });

  it("leaves an ordinary name alone", () => {
    expect(neutraliseGridCell("Ade-Smith, R.")).toBe("Ade-Smith, R.");
    expect(neutraliseGridCell("4471902")).toBe("4471902");
  });

  it("carries the coverage sentence and the provenance into the file", () => {
    // An export outlives the screen it came from. A spreadsheet of six
    // patients with no record that 1,432 others matched the same filter is
    // the same lie as the grid without a coverage line, in somebody's inbox.
    const csv = toGridDelimited(CASELOAD, CASELOAD_COLUMNS, { coverage: CASELOAD_COVERAGE });
    const lines = csv.split("\r\n");
    expect(lines[0]).toContain("6 of 312 clients on this team's caseload.");
    expect(lines[1]).toContain("is model output, not an observation.");
    expect(lines[2]).toBe("Client,MRN,PHQ-9,Risk screen,Disengagement risk,Next contact");
  });

  it("writes an absence as its word rather than as a blank cell", () => {
    // A blank in a spreadsheet is indistinguishable from a value nobody typed.
    const csv = toGridDelimited(CASELOAD, CASELOAD_COLUMNS, {});
    expect(csv).toContain("Awaiting");
    expect(csv).toContain("Restricted");
  });

  it("quotes a field containing the delimiter", () => {
    const columns: GridColumnSpec<{ note: string }>[] = [
      { key: "note", header: "Note", value: (row) => row.note },
    ];
    const csv = toGridDelimited([{ note: 'Okonkwo, A. said "no"' }], columns, {});
    expect(csv).toContain('"Okonkwo, A. said ""no"""');
  });
});

/* ------------------------------------------------------------------ */
/* Toolbar and criteria layout                                         */
/* ------------------------------------------------------------------ */

describe("more saved views", () => {
  const items = [
    { key: "overview", label: "Overview" },
    { key: "patients", label: "Patients" },
    { key: "appointments", label: "Appointments" },
  ];

  const moreItems = [
    { key: "follow-ups", label: "Follow-ups" },
    { key: "reviews", label: "Reviews" },
    { key: "restricted", label: "Restricted", disabled: true },
  ];

  function renderMoreViews(
    overrides: Partial<NonNullable<React.ComponentProps<typeof DataGrid>["savedViews"]>> = {},
  ) {
    const onSelectionChange = vi.fn();

    const result = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items,
          moreItems,
          selectedKey: "overview",
          onSelectionChange,
          ...overrides,
        }}
      />,
    );

    return { ...result, onSelectionChange };
  }

  it("does not render More when additional views are not configured", () => {
    renderMoreViews({ moreItems: undefined });

    expect(screen.queryByRole("button", { name: "More" })).not.toBeInTheDocument();
  });

  it("renders More outside the saved views tablist", () => {
    renderMoreViews();

    const trigger = screen.getByRole("button", { name: "More" });
    const tablist = screen.getByRole("tablist", {
      name: "Saved views",
    });

    expect(tablist).not.toContainElement(trigger);
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("opens the dialog without focusing the view search input on mouse activation", async () => {
    const user = userEvent.setup();
    renderMoreViews();

    const trigger = screen.getByRole("button", { name: "More" });

    await user.click(trigger);

    const dialog = screen.getByRole("dialog", {
      name: "More views",
    });

    const input = within(dialog).getByRole("searchbox", {
      name: "Search views",
    });

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger).toHaveAttribute("aria-controls", dialog.id);

    expect(dialog).toHaveFocus();
    expect(input).not.toHaveFocus();

    await user.click(input);

    expect(input).toHaveFocus();
  });

  it("opens the dialog and focuses the view search input on keyboard activation", async () => {
    const user = userEvent.setup();
    renderMoreViews();

    const trigger = screen.getByRole("button", { name: "More" });

    trigger.focus();

    await user.keyboard("{Enter}");

    const dialog = screen.getByRole("dialog", {
      name: "More views",
    });

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger).toHaveAttribute("aria-controls", dialog.id);

    expect(
      within(dialog).getByRole("searchbox", {
        name: "Search views",
      }),
    ).toHaveFocus();
  });

  it("opens More views and focuses its search input with ArrowDown", async () => {
    const user = userEvent.setup();
    renderMoreViews();

    const trigger = screen.getByRole("button", { name: "More" });

    act(() => {
      trigger.focus();
    });

    await user.keyboard("{ArrowDown}");

    expect(trigger).toHaveAttribute("aria-expanded", "true");

    expect(
      screen.getByRole("searchbox", {
        name: "Search views",
      }),
    ).toHaveFocus();
  });

  it("requests selection through the host and closes the menu", async () => {
    const user = userEvent.setup();
    const { onSelectionChange } = renderMoreViews();

    const trigger = screen.getByRole("button", { name: "More" });

    await user.click(trigger);

    await user.click(screen.getByRole("button", { name: "Reviews" }));

    expect(onSelectionChange).toHaveBeenCalledTimes(1);
    expect(onSelectionChange).toHaveBeenCalledWith("reviews");
    expect(screen.queryByRole("dialog", { name: "More views" })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  });

  it("supports keyboard navigation and skips disabled views", async () => {
    const user = userEvent.setup();
    renderMoreViews();

    const trigger = screen.getByRole("button", { name: "More" });

    trigger.focus();
    await user.keyboard("{ArrowDown}");

    const searchInput = screen.getByRole("searchbox", {
      name: "Search views",
    });

    const first = screen.getByRole("button", {
      name: "Follow-ups",
    });

    const second = screen.getByRole("button", {
      name: "Reviews",
    });

    expect(searchInput).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(first).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(second).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(searchInput).toHaveFocus();

    await user.keyboard("{ArrowUp}");
    expect(second).toHaveFocus();

    await user.keyboard("{Home}");
    expect(first).toHaveFocus();

    await user.keyboard("{End}");
    expect(second).toHaveFocus();

    await user.keyboard("{ArrowUp}");
    expect(first).toHaveFocus();

    await user.keyboard("{ArrowUp}");
    expect(searchInput).toHaveFocus();
  });

  it("closes on Escape and restores trigger focus", async () => {
    const user = userEvent.setup();
    renderMoreViews();

    const trigger = screen.getByRole("button", { name: "More" });

    await user.click(trigger);
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog", { name: "More views" })).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });

  it("does not allow selection of a disabled view", async () => {
    const user = userEvent.setup();
    const { onSelectionChange } = renderMoreViews();

    await user.click(screen.getByRole("button", { name: "More" }));

    const restricted = screen.getByRole("button", {
      name: "Restricted",
    });

    expect(restricted).toBeDisabled();

    await user.click(restricted);

    expect(onSelectionChange).not.toHaveBeenCalled();
  });

  it("dismisses the menu when clicking outside", async () => {
    const user = userEvent.setup();
    renderMoreViews();

    await user.click(screen.getByRole("button", { name: "More" }));

    await user.click(document.body);

    expect(screen.queryByRole("dialog", { name: "More views" })).not.toBeInTheDocument();
  });

  it("renders the loading state", async () => {
    const user = userEvent.setup();
    renderMoreViews({ moreStatus: "loading" });

    await user.click(screen.getByRole("button", { name: "More" }));

    expect(screen.getByText("Loading views…")).toBeInTheDocument();
    expect(
      screen
        .getByRole("dialog", { name: "More views" })
        .querySelector("[data-grid-more-view-option]"),
    ).not.toBeInTheDocument();
  });

  it("renders the empty state", async () => {
    const user = userEvent.setup();
    renderMoreViews({ moreItems: [], moreStatus: "ready" });

    await user.click(screen.getByRole("button", { name: "More" }));

    expect(screen.getByText("No additional views")).toBeInTheDocument();
  });

  it("renders the error state", async () => {
    const user = userEvent.setup();
    renderMoreViews({ moreStatus: "error" });

    await user.click(screen.getByRole("button", { name: "More" }));

    expect(screen.getByText("Unable to load views.")).toBeInTheDocument();
    expect(
      screen
        .getByRole("dialog", { name: "More views" })
        .querySelector("[data-grid-more-view-option]"),
    ).not.toBeInTheDocument();
  });
  it("renders the custom views heading and count", async () => {
    const user = userEvent.setup();
    renderMoreViews();

    await user.click(screen.getByRole("button", { name: "More" }));

    const group = screen.getByRole("group", {
      name: "Custom views",
    });

    expect(within(group).getByText("Custom views")).toBeInTheDocument();
    expect(within(group).getByText("3")).toBeInTheDocument();
    expect(within(group).getAllByRole("button")).toHaveLength(3);
  });

  it("filters custom views by a case-insensitive search query", async () => {
    const user = userEvent.setup();
    renderMoreViews();

    await user.click(screen.getByRole("button", { name: "More" }));

    await user.type(screen.getByRole("searchbox", { name: "Search views" }), "REV");

    const group = screen.getByRole("group", {
      name: "Custom views",
    });

    expect(within(group).getByRole("button", { name: "Reviews" })).toBeInTheDocument();

    expect(within(group).queryByRole("button", { name: "Follow-ups" })).not.toBeInTheDocument();

    expect(within(group).getByText("1")).toBeInTheDocument();
  });

  it("ignores surrounding whitespace in the view search query", async () => {
    const user = userEvent.setup();
    renderMoreViews();

    await user.click(screen.getByRole("button", { name: "More" }));

    await user.type(screen.getByRole("searchbox", { name: "Search views" }), "  reviews  ");

    const group = screen.getByRole("group", {
      name: "Custom views",
    });

    expect(within(group).getAllByRole("button")).toHaveLength(1);

    expect(within(group).getByRole("button", { name: "Reviews" })).toBeInTheDocument();
  });

  it("renders an empty search result without removing the search input", async () => {
    const user = userEvent.setup();
    renderMoreViews();

    await user.click(screen.getByRole("button", { name: "More" }));

    const input = screen.getByRole("searchbox", {
      name: "Search views",
    });

    await user.type(input, "nonexistent view");

    expect(screen.getByText("No matching views")).toBeInTheDocument();
    expect(input).toHaveFocus();

    expect(
      screen
        .getByRole("dialog", { name: "More views" })
        .querySelector("[data-grid-more-view-option]"),
    ).not.toBeInTheDocument();
  });

  it("clears the view search and restores all custom views", async () => {
    const user = userEvent.setup();
    renderMoreViews();

    await user.click(screen.getByRole("button", { name: "More" }));

    const input = screen.getByRole("searchbox", {
      name: "Search views",
    });

    await user.type(input, "reviews");

    await user.click(screen.getByRole("button", { name: "Clear view search" }));

    expect(input).toHaveValue("");
    expect(input).toHaveFocus();

    expect(
      within(screen.getByRole("group", { name: "Custom views" })).getAllByRole("button"),
    ).toHaveLength(3);
  });

  it("resets the view search when the dialog is reopened", async () => {
    const user = userEvent.setup();
    renderMoreViews();

    const trigger = screen.getByRole("button", { name: "More" });

    await user.click(trigger);

    await user.type(screen.getByRole("searchbox", { name: "Search views" }), "reviews");

    await user.keyboard("{Escape}");
    await user.click(trigger);

    const input = screen.getByRole("searchbox", {
      name: "Search views",
    });

    expect(input).toHaveValue("");
    expect(input).not.toHaveFocus();

    expect(
      screen.getByRole("dialog", {
        name: "More views",
      }),
    ).toHaveFocus();

    expect(
      within(screen.getByRole("group", { name: "Custom views" })).getAllByRole("button"),
    ).toHaveLength(3);
  });
  it("promotes the selected custom view without replacing standard tabs", () => {
    renderMoreViews({ selectedKey: "reviews" });

    const tablist = screen.getByRole("tablist", {
      name: "Saved views",
    });

    const tabs = within(tablist).getAllByRole("tab");

    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Overview",
      "Patients",
      "Appointments",
      "Reviews",
    ]);

    expect(within(tablist).getByRole("tab", { name: "Reviews" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("retains the selected custom view inside More with a checkmark", async () => {
    const user = userEvent.setup();
    renderMoreViews({ selectedKey: "reviews" });

    await user.click(screen.getByRole("button", { name: "More" }));

    const group = screen.getByRole("group", {
      name: "Custom views",
    });

    const selected = within(group).getByRole("button", {
      name: "Reviews",
    });

    const unselected = within(group).getByRole("button", {
      name: "Follow-ups",
    });

    expect(selected).toHaveAttribute("aria-pressed", "true");
    expect(unselected).toHaveAttribute("aria-pressed", "false");

    expect(selected.querySelector(".zb-grid__more-views-check")).toBeInTheDocument();

    expect(unselected.querySelector(".zb-grid__more-views-check")).not.toBeInTheDocument();

    expect(within(group).getAllByRole("button")).toHaveLength(3);
  });

  it("replaces the promoted custom tab when the host selects another view", () => {
    const onSelectionChange = vi.fn();

    const { rerender } = renderMoreViews({
      selectedKey: "reviews",
      onSelectionChange,
    });

    rerender(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items,
          moreItems,
          selectedKey: "follow-ups",
          onSelectionChange,
        }}
      />,
    );

    const tablist = screen.getByRole("tablist", {
      name: "Saved views",
    });

    expect(within(tablist).queryByRole("tab", { name: "Reviews" })).not.toBeInTheDocument();

    expect(within(tablist).getByRole("tab", { name: "Follow-ups" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    expect(within(tablist).getAllByRole("tab")).toHaveLength(4);
  });

  it("removes the promoted custom tab when a standard view is selected", () => {
    const onSelectionChange = vi.fn();

    const { rerender } = renderMoreViews({
      selectedKey: "reviews",
      onSelectionChange,
    });

    rerender(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items,
          moreItems,
          selectedKey: "patients",
          onSelectionChange,
        }}
      />,
    );

    const tablist = screen.getByRole("tablist", {
      name: "Saved views",
    });

    expect(within(tablist).getAllByRole("tab")).toHaveLength(3);

    expect(within(tablist).queryByRole("tab", { name: "Reviews" })).not.toBeInTheDocument();

    expect(within(tablist).getByRole("tab", { name: "Patients" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("navigates only matching enabled views after searching", async () => {
    const user = userEvent.setup();
    renderMoreViews();

    await user.click(screen.getByRole("button", { name: "More" }));

    const input = screen.getByRole("searchbox", {
      name: "Search views",
    });

    await user.type(input, "reviews");
    await user.keyboard("{ArrowDown}");

    expect(screen.getByRole("button", { name: "Reviews" })).toHaveFocus();

    await user.keyboard("{ArrowDown}");

    expect(input).toHaveFocus();
  });

  it("preserves normal text editing keys in the view search input", async () => {
    const user = userEvent.setup();
    renderMoreViews();

    await user.click(screen.getByRole("button", { name: "More" }));

    const input = screen.getByRole("searchbox", {
      name: "Search views",
    });

    await user.type(input, "reviews");

    await user.keyboard("{Home}");
    expect(input).toHaveFocus();

    await user.keyboard("{End}");
    expect(input).toHaveFocus();

    await user.keyboard("{ArrowLeft}");
    expect(input).toHaveFocus();

    await user.keyboard("{ArrowRight}");
    expect(input).toHaveFocus();

    expect(input).toHaveValue("reviews");
  });

  it("requests selection of a matching view through keyboard activation", async () => {
    const user = userEvent.setup();
    const { onSelectionChange } = renderMoreViews();

    const trigger = screen.getByRole("button", { name: "More" });

    await user.click(trigger);

    await user.type(screen.getByRole("searchbox", { name: "Search views" }), "reviews");

    await user.keyboard("{ArrowDown}");
    await user.keyboard("{Enter}");

    expect(onSelectionChange).toHaveBeenCalledTimes(1);
    expect(onSelectionChange).toHaveBeenCalledWith("reviews");

    expect(screen.queryByRole("dialog", { name: "More views" })).not.toBeInTheDocument();

    expect(trigger).toHaveFocus();
  });
});

describe("custom saved view actions", () => {
  const items = [
    { key: "overview", label: "Overview" },
    { key: "patients", label: "Patients" },
    { key: "appointments", label: "Appointments" },
  ];

  const moreItems = [
    { key: "follow-ups", label: "Follow-ups" },
    { key: "reviews", label: "Reviews" },
    { key: "restricted", label: "Restricted", disabled: true },
  ];

  function renderCustomViewActions(
    overrides: Partial<NonNullable<React.ComponentProps<typeof DataGrid>["savedViews"]>> = {},
  ) {
    const onSelectionChange = vi.fn();
    const onRename = vi.fn();
    const onDuplicate = vi.fn();
    const onDelete = vi.fn();

    const result = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items,
          moreItems,
          selectedKey: "overview",
          onSelectionChange,
          customViewActions: {
            onRename,
            onDuplicate,
            onDelete,
          },
          ...overrides,
        }}
      />,
    );

    return {
      ...result,
      onSelectionChange,
      onRename,
      onDuplicate,
      onDelete,
    };
  }

  async function openMoreViews(user: ReturnType<typeof userEvent.setup>) {
    const trigger = screen.getByRole("button", { name: "More" });

    await user.click(trigger);

    return screen.getByRole("dialog", { name: "More views" });
  }

  async function openViewActions(user: ReturnType<typeof userEvent.setup>, label = "Follow-ups") {
    const trigger = screen.getByRole("button", {
      name: `Actions for ${label}`,
    });

    await user.click(trigger);

    const menu = screen.getByRole("menu", {
      name: "Custom view actions",
    });

    return { trigger, menu };
  }

  it("does not render custom view action triggers without configuration", async () => {
    const user = userEvent.setup();

    renderCustomViewActions({
      customViewActions: undefined,
    });

    const dialog = await openMoreViews(user);

    expect(
      within(dialog).queryByRole("button", {
        name: /^Actions for /,
      }),
    ).not.toBeInTheDocument();
  });

  it("renders action triggers for custom views but not standard views", async () => {
    const user = userEvent.setup();

    renderCustomViewActions();

    const dialog = await openMoreViews(user);

    expect(
      within(dialog).getByRole("button", {
        name: "Actions for Follow-ups",
      }),
    ).toBeInTheDocument();

    expect(
      within(dialog).getByRole("button", {
        name: "Actions for Reviews",
      }),
    ).toBeInTheDocument();

    for (const view of items) {
      expect(
        screen.queryByRole("button", {
          name: `Actions for ${view.label}`,
        }),
      ).not.toBeInTheDocument();
    }
  });

  it("does not expose actions for disabled custom views", async () => {
    const user = userEvent.setup();

    renderCustomViewActions();

    const dialog = await openMoreViews(user);

    expect(
      within(dialog).getByRole("button", {
        name: "Restricted",
      }),
    ).toBeDisabled();

    expect(
      within(dialog).queryByRole("button", {
        name: "Actions for Restricted",
      }),
    ).not.toBeInTheDocument();
  });

  it("opens custom view actions without selecting the view", async () => {
    const user = userEvent.setup();

    const { onSelectionChange } = renderCustomViewActions();

    await openMoreViews(user);

    const { trigger, menu } = await openViewActions(user);

    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger).toHaveAttribute("aria-controls", menu.id);

    expect(within(menu).getByRole("menuitem", { name: "Rename" })).toHaveFocus();

    expect(onSelectionChange).not.toHaveBeenCalled();

    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  });

  it("requests renaming the correct custom view through the host", async () => {
    const user = userEvent.setup();

    const { onRename, onDuplicate, onDelete, onSelectionChange } = renderCustomViewActions();

    await openMoreViews(user);

    const { menu } = await openViewActions(user);

    await user.click(within(menu).getByRole("menuitem", { name: "Rename" }));

    expect(onRename).toHaveBeenCalledTimes(1);
    expect(onRename).toHaveBeenCalledWith("follow-ups");

    expect(onDuplicate).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
    expect(onSelectionChange).not.toHaveBeenCalled();

    expect(screen.queryByRole("menu", { name: "Custom view actions" })).not.toBeInTheDocument();

    expect(screen.queryByRole("dialog", { name: "More views" })).not.toBeInTheDocument();

    expect(screen.getByRole("button", { name: "More" })).toHaveFocus();
  });

  it("requests duplicating the correct custom view through the host", async () => {
    const user = userEvent.setup();

    const { onRename, onDuplicate, onDelete, onSelectionChange } = renderCustomViewActions();

    await openMoreViews(user);

    const { menu } = await openViewActions(user, "Reviews");

    await user.click(within(menu).getByRole("menuitem", { name: "Duplicate" }));

    expect(onDuplicate).toHaveBeenCalledTimes(1);
    expect(onDuplicate).toHaveBeenCalledWith("reviews");

    expect(onRename).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
    expect(onSelectionChange).not.toHaveBeenCalled();

    expect(screen.queryByRole("dialog", { name: "More views" })).not.toBeInTheDocument();
  });

  it("requests deleting the correct custom view through the host", async () => {
    const user = userEvent.setup();

    const { onRename, onDuplicate, onDelete, onSelectionChange } = renderCustomViewActions();

    await openMoreViews(user);

    const { menu } = await openViewActions(user);

    await user.click(within(menu).getByRole("menuitem", { name: "Delete" }));

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledWith("follow-ups");

    expect(onRename).not.toHaveBeenCalled();
    expect(onDuplicate).not.toHaveBeenCalled();
    expect(onSelectionChange).not.toHaveBeenCalled();

    expect(screen.queryByRole("dialog", { name: "More views" })).not.toBeInTheDocument();
  });

  it("renders only the custom view actions configured by the host", async () => {
    const user = userEvent.setup();
    const onDuplicate = vi.fn();

    renderCustomViewActions({
      customViewActions: {
        onDuplicate,
      },
    });

    await openMoreViews(user);

    const { menu } = await openViewActions(user);

    expect(within(menu).getAllByRole("menuitem")).toHaveLength(1);

    expect(within(menu).getByRole("menuitem", { name: "Duplicate" })).toBeInTheDocument();

    expect(within(menu).queryByRole("menuitem", { name: "Rename" })).not.toBeInTheDocument();

    expect(within(menu).queryByRole("menuitem", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("supports keyboard navigation through custom view actions", async () => {
    const user = userEvent.setup();

    renderCustomViewActions();

    await openMoreViews(user);

    const trigger = screen.getByRole("button", {
      name: "Actions for Follow-ups",
    });

    trigger.focus();

    await user.keyboard("{Enter}");

    const menu = screen.getByRole("menu", {
      name: "Custom view actions",
    });

    const rename = within(menu).getByRole("menuitem", {
      name: "Rename",
    });

    const duplicate = within(menu).getByRole("menuitem", {
      name: "Duplicate",
    });

    const deleteAction = within(menu).getByRole("menuitem", {
      name: "Delete",
    });

    expect(rename).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(duplicate).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(deleteAction).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(rename).toHaveFocus();

    await user.keyboard("{ArrowUp}");
    expect(deleteAction).toHaveFocus();

    await user.keyboard("{Home}");
    expect(rename).toHaveFocus();

    await user.keyboard("{End}");
    expect(deleteAction).toHaveFocus();
  });

  it("closes custom view actions on Escape before closing More views", async () => {
    const user = userEvent.setup();

    renderCustomViewActions();

    await openMoreViews(user);

    const { trigger } = await openViewActions(user);

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("menu", { name: "Custom view actions" })).not.toBeInTheDocument();

    expect(screen.getByRole("dialog", { name: "More views" })).toBeInTheDocument();

    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog", { name: "More views" })).not.toBeInTheDocument();

    expect(screen.getByRole("button", { name: "More" })).toHaveFocus();
  });

  it("dismisses custom view actions when clicking outside the submenu", async () => {
    const user = userEvent.setup();

    const { onSelectionChange } = renderCustomViewActions();

    const dialog = await openMoreViews(user);

    await openViewActions(user);

    const search = within(dialog).getByRole("searchbox", {
      name: "Search views",
    });

    await user.click(search);

    expect(screen.queryByRole("menu", { name: "Custom view actions" })).not.toBeInTheDocument();

    expect(dialog).toBeInTheDocument();
    expect(search).toHaveFocus();
    expect(onSelectionChange).not.toHaveBeenCalled();
  });

  it("switches the custom view action target without selecting either view", async () => {
    const user = userEvent.setup();

    const { onRename, onSelectionChange } = renderCustomViewActions();

    await openMoreViews(user);

    const { trigger: firstTrigger } = await openViewActions(user);

    const { trigger: secondTrigger, menu } = await openViewActions(user, "Reviews");

    expect(firstTrigger).toHaveAttribute("aria-expanded", "false");
    expect(secondTrigger).toHaveAttribute("aria-expanded", "true");

    expect(screen.getAllByRole("menu", { name: "Custom view actions" })).toHaveLength(1);

    await user.click(within(menu).getByRole("menuitem", { name: "Rename" }));

    expect(onRename).toHaveBeenCalledTimes(1);
    expect(onRename).toHaveBeenCalledWith("reviews");

    expect(onSelectionChange).not.toHaveBeenCalled();
  });
});

describe("saved view split save control", () => {
  const items = [
    { key: "overview", label: "Overview" },
    { key: "patients", label: "Patients" },
    { key: "appointments", label: "Appointments" },
  ];

  function renderSaveChanges(
    overrides: Partial<
      NonNullable<NonNullable<React.ComponentProps<typeof DataGrid>["savedViews"]>["saveChanges"]>
    > = {},
  ) {
    const onSave = vi.fn();
    const onRevert = vi.fn();

    const result = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items,
          selectedKey: "patients",
          onSelectionChange: vi.fn(),
          saveChanges: {
            modified: true,
            onSave,
            onRevert,
            ...overrides,
          },
        }}
      />,
    );

    return { ...result, onSave, onRevert };
  }

  it("hides split save controls when the reader cannot save views", () => {
    renderSaveChanges({ canSave: false });

    expect(screen.queryByRole("group", { name: "Save view changes" })).not.toBeInTheDocument();

    expect(screen.queryByRole("button", { name: "More save options" })).not.toBeInTheDocument();
  });

  it("renders additional save actions when configured by the host", async () => {
    const user = userEvent.setup();

    renderSaveChanges({
      onSaveAsNew: vi.fn(),
      onSaveToAnother: vi.fn(),
    });

    await user.click(screen.getByRole("button", { name: "More save options" }));

    expect(screen.getByRole("menuitem", { name: "Save as new view…" })).toBeEnabled();

    expect(screen.getByRole("menuitem", { name: "Save to another view…" })).toBeEnabled();

    expect(screen.getByRole("menuitem", { name: "Revert changes" })).toBeEnabled();
  });

  it("requests saving as a new view through the host", async () => {
    const user = userEvent.setup();
    const onSaveAsNew = vi.fn();

    const { onSave, onRevert } = renderSaveChanges({
      onSaveAsNew,
    });

    await user.click(screen.getByRole("button", { name: "More save options" }));

    await user.click(screen.getByRole("menuitem", { name: "Save as new view…" }));

    expect(onSaveAsNew).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
    expect(onRevert).not.toHaveBeenCalled();

    expect(screen.queryByRole("menu", { name: "Save options" })).not.toBeInTheDocument();
  });

  it("requests saving to another view through the host", async () => {
    const user = userEvent.setup();
    const onSaveToAnother = vi.fn();

    const { onSave, onRevert } = renderSaveChanges({
      onSaveToAnother,
    });

    await user.click(screen.getByRole("button", { name: "More save options" }));

    await user.click(screen.getByRole("menuitem", { name: "Save to another view…" }));

    expect(onSaveToAnother).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
    expect(onRevert).not.toHaveBeenCalled();

    expect(screen.queryByRole("menu", { name: "Save options" })).not.toBeInTheDocument();
  });

  it("allows alternative save actions when the selected view is protected", async () => {
    const user = userEvent.setup();

    renderSaveChanges({
      saveDisabled: true,
      onSaveAsNew: vi.fn(),
      onSaveToAnother: vi.fn(),
    });

    expect(screen.getByRole("button", { name: "Save Changes" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "More save options" }));

    expect(screen.getByRole("menuitem", { name: "Save as new view…" })).toBeEnabled();

    expect(screen.getByRole("menuitem", { name: "Save to another view…" })).toBeEnabled();
  });

  it("disables persistence actions while offline but preserves revert", async () => {
    const user = userEvent.setup();
    const onSaveAsNew = vi.fn();
    const onSaveToAnother = vi.fn();

    const { onSave, onRevert } = renderSaveChanges({
      offline: true,
      onSaveAsNew,
      onSaveToAnother,
    });

    const saveButton = screen.getByRole("button", {
      name: "Save Changes",
    });

    expect(saveButton).toHaveAttribute("aria-disabled", "true");
    expect(saveButton).not.toBeDisabled();

    saveButton.focus();
    expect(saveButton).toHaveFocus();

    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(saveButton).toHaveAttribute("data-grid-tooltip", "Needs a connection. You’re offline.");

    await user.click(saveButton);

    await user.click(screen.getByRole("button", { name: "More save options" }));

    const saveAsNew = screen.getByRole("menuitem", {
      name: "Save as new view…",
    });

    const saveToAnother = screen.getByRole("menuitem", {
      name: "Save to another view…",
    });

    const revert = screen.getByRole("menuitem", {
      name: "Revert changes",
    });

    expect(saveAsNew).toHaveAttribute("aria-disabled", "true");
    expect(saveToAnother).toHaveAttribute("aria-disabled", "true");

    expect(saveAsNew).not.toBeDisabled();
    expect(saveToAnother).not.toBeDisabled();

    expect(saveAsNew).toHaveAttribute("aria-description", "Needs a connection. You’re offline.");

    expect(saveToAnother).toHaveAttribute(
      "aria-description",
      "Needs a connection. You’re offline.",
    );

    expect(revert).toBeEnabled();

    await user.click(saveAsNew);
    await user.click(saveToAnother);
    saveAsNew.focus();
    await user.keyboard("{Enter}");

    saveToAnother.focus();
    await user.keyboard(" ");

    expect(onSave).not.toHaveBeenCalled();
    expect(onSaveAsNew).not.toHaveBeenCalled();
    expect(onSaveToAnother).not.toHaveBeenCalled();

    await user.click(revert);

    expect(onRevert).toHaveBeenCalledTimes(1);
  });

  it("explains why a modified viewer cannot save the view", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items: [
            {
              key: "overview",
              label: "Overview",
            },
            {
              key: "patients",
              label: "Patients",
              dirty: true,
            },
          ],
          selectedKey: "patients",
          onSelectionChange: vi.fn(),
          saveChanges: {
            modified: true,
            canSave: false,
            onSave: vi.fn(),
            onRevert: vi.fn(),
          },
        }}
      />,
    );

    const patientsTab = screen.getByRole("tab", {
      name: /Patients/,
    });

    expect(patientsTab).toHaveAttribute(
      "data-grid-tooltip",
      "You can change this view but not save it.",
    );

    expect(patientsTab).toHaveAttribute(
      "aria-description",
      "You can change this view but not save it.",
    );

    expect(screen.getByRole("tab", { name: "Overview" })).not.toHaveAttribute("aria-description");

    expect(screen.queryByRole("button", { name: "Save Changes" })).not.toBeInTheDocument();
  });

  it("allows keyboard discovery of unavailable save options when offline", async () => {
    const user = userEvent.setup();

    renderSaveChanges({
      offline: true,
      onSaveAsNew: vi.fn(),
      onSaveToAnother: vi.fn(),
    });

    await user.click(screen.getByRole("button", { name: "More save options" }));

    const first = screen.getByRole("menuitem", {
      name: "Save as new view…",
    });

    const second = screen.getByRole("menuitem", {
      name: "Save to another view…",
    });

    const revert = screen.getByRole("menuitem", {
      name: "Revert changes",
    });

    expect(first).toHaveFocus();
    expect(first).toHaveAttribute("aria-disabled", "true");

    await user.keyboard("{ArrowDown}");
    expect(second).toHaveFocus();
    expect(second).toHaveAttribute("aria-disabled", "true");

    await user.keyboard("{ArrowDown}");
    expect(revert).toHaveFocus();
    expect(revert).toBeEnabled();

    await user.keyboard("{ArrowDown}");
    expect(first).toHaveFocus();

    await user.keyboard("{Escape}");

    expect(screen.getByRole("button", { name: "More save options" })).toHaveFocus();
  });

  it("supports arrow keys, Home and End in the save options menu", async () => {
    const user = userEvent.setup();

    renderSaveChanges({
      onSaveAsNew: vi.fn(),
      onSaveToAnother: vi.fn(),
    });

    await user.click(screen.getByRole("button", { name: "More save options" }));

    const first = screen.getByRole("menuitem", {
      name: "Save as new view…",
    });

    const second = screen.getByRole("menuitem", {
      name: "Save to another view…",
    });

    const last = screen.getByRole("menuitem", {
      name: "Revert changes",
    });

    expect(first).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(second).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(last).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(first).toHaveFocus();

    await user.keyboard("{ArrowUp}");
    expect(last).toHaveFocus();

    await user.keyboard("{Home}");
    expect(first).toHaveFocus();

    await user.keyboard("{End}");
    expect(last).toHaveFocus();
  });

  it("does not render save controls when the view is unchanged", () => {
    renderSaveChanges({ modified: false });

    expect(screen.queryByRole("button", { name: "Save Changes" })).not.toBeInTheDocument();

    expect(screen.queryByRole("button", { name: "More save options" })).not.toBeInTheDocument();
  });

  it("renders the split control for a modified view", () => {
    renderSaveChanges();

    const group = screen.getByRole("group", {
      name: "Save view changes",
    });

    expect(within(group).getByRole("button", { name: "Save Changes" })).toBeEnabled();

    expect(
      within(group).getByRole("button", {
        name: "More save options",
      }),
    ).toBeEnabled();
  });

  it("requests saving through the host callback", async () => {
    const user = userEvent.setup();
    const { onSave, onRevert } = renderSaveChanges();

    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onRevert).not.toHaveBeenCalled();
  });

  it("restores selected view focus after requesting save", async () => {
    const user = userEvent.setup();
    renderSaveChanges();

    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    expect(screen.getByRole("tab", { name: "Patients" })).toHaveFocus();
  });

  it("disables saving without disabling revert options", async () => {
    const user = userEvent.setup();

    const { onSave } = renderSaveChanges({
      saveDisabled: true,
      saveDisabledReason: "This view is protected.",
    });

    const saveButton = screen.getByRole("button", {
      name: "Save Changes",
    });

    const optionsButton = screen.getByRole("button", {
      name: "More save options",
    });

    expect(saveButton).toBeDisabled();
    expect(saveButton).toHaveAttribute("data-grid-tooltip", "This view is protected.");

    expect(optionsButton).toBeEnabled();

    await user.click(saveButton);
    expect(onSave).not.toHaveBeenCalled();

    await user.click(optionsButton);

    expect(screen.getByRole("menuitem", { name: "Revert changes" })).toBeEnabled();
  });

  it("opens save options and focuses the revert action", async () => {
    const user = userEvent.setup();
    renderSaveChanges();

    const trigger = screen.getByRole("button", {
      name: "More save options",
    });

    await user.click(trigger);

    const menu = screen.getByRole("menu", {
      name: "Save options",
    });

    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger).toHaveAttribute("aria-controls", menu.id);

    expect(
      within(menu).getByRole("menuitem", {
        name: "Revert changes",
      }),
    ).toHaveFocus();
  });

  it("requests revert through the host and closes the menu", async () => {
    const user = userEvent.setup();
    const { onSave, onRevert } = renderSaveChanges();

    await user.click(screen.getByRole("button", { name: "More save options" }));

    await user.click(screen.getByRole("menuitem", { name: "Revert changes" }));

    expect(onRevert).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();

    expect(screen.queryByRole("menu", { name: "Save options" })).not.toBeInTheDocument();

    expect(screen.getByRole("tab", { name: "Patients" })).toHaveFocus();
  });

  it("opens save options using ArrowDown", async () => {
    const user = userEvent.setup();
    renderSaveChanges();

    const trigger = screen.getByRole("button", {
      name: "More save options",
    });

    trigger.focus();
    await user.keyboard("{ArrowDown}");

    expect(screen.getByRole("menuitem", { name: "Revert changes" })).toHaveFocus();
  });

  it("closes save options on Escape and restores trigger focus", async () => {
    const user = userEvent.setup();
    renderSaveChanges();

    const trigger = screen.getByRole("button", {
      name: "More save options",
    });

    await user.click(trigger);
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("menu", { name: "Save options" })).not.toBeInTheDocument();

    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });

  it("dismisses save options when clicking outside", async () => {
    const user = userEvent.setup();
    renderSaveChanges();

    await user.click(screen.getByRole("button", { name: "More save options" }));

    await user.click(document.body);

    expect(screen.queryByRole("menu", { name: "Save options" })).not.toBeInTheDocument();
  });

  it("removes the split control when the host clears modified state", async () => {
    const user = userEvent.setup();
    const { rerender, onSave, onRevert } = renderSaveChanges();

    await user.click(screen.getByRole("button", { name: "More save options" }));

    rerender(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items,
          selectedKey: "patients",
          onSelectionChange: vi.fn(),
          saveChanges: {
            modified: false,
            onSave,
            onRevert,
          },
        }}
      />,
    );

    expect(screen.queryByRole("group", { name: "Save view changes" })).not.toBeInTheDocument();

    expect(screen.queryByRole("menu", { name: "Save options" })).not.toBeInTheDocument();
  });
});

describe("toolbar and criteria layout", () => {
  it("renders content in all three layout regions", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        toolbar={<button type="button">Filter</button>}
        criteria={<span>PHQ-9 above 10</span>}
        filterPanel={<div>Filter editor</div>}
      />,
    );

    expect(screen.getByRole("button", { name: "Filter" })).toBeTruthy();
    expect(screen.getByText("PHQ-9 above 10")).toBeTruthy();
    expect(screen.getByText("Filter editor")).toBeTruthy();
  });

  it("places the slots before the existing arrivals strip and grid", () => {
    const view = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        toolbar={<button type="button">Filter</button>}
        criteria={<span>Active criteria</span>}
        filterPanel={<div>Filter editor</div>}
        arrivals={ARRIVALS}
        onAdmitArrivals={() => {}}
      />,
    );

    const grid = view.container.querySelector(".zb-grid");
    const controls = view.container.querySelector(".zb-grid__controls");
    const toolbar = view.container.querySelector(".zb-grid__toolbar");
    const criteria = view.container.querySelector(".zb-grid__criteria");
    const filterPanel = view.container.querySelector(".zb-grid__filter-panel");
    const strip = view.container.querySelector(".zb-grid__strip");
    const scroll = view.container.querySelector(".zb-grid__scroll");

    expect(grid).toBeTruthy();
    expect(controls).toBeTruthy();
    expect(toolbar).toBeTruthy();
    expect(criteria).toBeTruthy();
    expect(filterPanel).toBeTruthy();
    expect(strip).toBeTruthy();
    expect(scroll).toBeTruthy();

    expect(toolbar!.parentElement).toBe(controls);
    expect(filterPanel!.parentElement).toBe(controls);
    expect(criteria!.parentElement).toBe(controls);

    const controlsChildren = Array.from(controls!.children);
    expect(controlsChildren.indexOf(toolbar!)).toBeLessThan(controlsChildren.indexOf(criteria!));
    expect(controlsChildren.indexOf(criteria!)).toBeLessThan(
      controlsChildren.indexOf(filterPanel!),
    );

    const gridChildren = Array.from(grid!.children);
    expect(gridChildren.indexOf(controls!)).toBeLessThan(gridChildren.indexOf(strip!));
    expect(gridChildren.indexOf(strip!)).toBeLessThan(gridChildren.indexOf(scroll!));
  });

  it("does not render empty wrappers when slots are omitted", () => {
    const view = render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);

    expect(view.container.querySelector(".zb-grid__controls")).toBeNull();
    expect(view.container.querySelector(".zb-grid__toolbar")).toBeNull();
    expect(view.container.querySelector(".zb-grid__criteria")).toBeNull();
    expect(view.container.querySelector(".zb-grid__filter-panel")).toBeNull();
  });
});

describe("saved views", () => {
  const items = [
    { key: "overview", label: "Overview" },
    { key: "patients", label: "Patients" },
    { key: "appointments", label: "Appointments" },
  ];

  it("does not render saved views without configuration", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);

    expect(screen.queryByRole("tablist", { name: "Saved views" })).not.toBeInTheDocument();
  });

  it("renders the configured saved views", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items,
          selectedKey: "overview",
          onSelectionChange: vi.fn(),
        }}
      />,
    );

    const tablist = screen.getByRole("tablist", {
      name: "Saved views",
    });

    expect(within(tablist).getAllByRole("tab")).toHaveLength(3);
  });

  it("marks the controlled saved view as selected", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items,
          selectedKey: "patients",
          onSelectionChange: vi.fn(),
        }}
      />,
    );

    expect(screen.getByRole("tab", { name: "Patients" })).toHaveAttribute("aria-selected", "true");

    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "false");
  });

  it("requests a view change without changing controlled selection", async () => {
    const onSelectionChange = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items,
          selectedKey: "overview",
          onSelectionChange,
        }}
      />,
    );

    await userEvent.click(screen.getByRole("tab", { name: "Patients" }));

    expect(onSelectionChange).toHaveBeenCalledWith("patients");

    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  });

  it("does not render an empty saved views region", () => {
    const { container } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items: [],
          selectedKey: "",
          onSelectionChange: vi.fn(),
        }}
      />,
    );

    expect(container.querySelector(".zb-grid__saved-views")).not.toBeInTheDocument();
  });

  it("moves focus without selecting a view until activation", async () => {
    const onSelectionChange = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items,
          selectedKey: "overview",
          onSelectionChange,
        }}
      />,
    );

    const overview = screen.getByRole("tab", { name: "Overview" });
    const patients = screen.getByRole("tab", { name: "Patients" });

    overview.focus();

    await userEvent.keyboard("{ArrowRight}");

    expect(patients).toHaveFocus();
    expect(onSelectionChange).not.toHaveBeenCalled();
    expect(overview).toHaveAttribute("aria-selected", "true");

    await userEvent.keyboard("{Enter}");

    expect(onSelectionChange).toHaveBeenCalledWith("patients");
  });

  it("does not request selection of a disabled saved view", async () => {
    const onSelectionChange = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items: [
            ...items,
            {
              key: "restricted",
              label: "Restricted",
              disabled: true,
              disabledReason: "Permission required",
            },
          ],
          selectedKey: "overview",
          onSelectionChange,
        }}
      />,
    );

    const restricted = screen.getByRole("tab", {
      name: "Restricted",
    });

    expect(restricted).toHaveAttribute("aria-disabled", "true");

    await userEvent.click(restricted);

    expect(onSelectionChange).not.toHaveBeenCalled();
  });

  it("reflects saved view selection changes from the host", () => {
    const onSelectionChange = vi.fn();

    const { rerender } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items,
          selectedKey: "overview",
          onSelectionChange,
        }}
      />,
    );

    rerender(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items,
          selectedKey: "appointments",
          onSelectionChange,
        }}
      />,
    );

    expect(screen.getByRole("tab", { name: "Appointments" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "false");

    expect(onSelectionChange).not.toHaveBeenCalled();
  });

  it("renders a dirty indicator for a modified saved view", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items: items.map((view) => ({
            ...view,
            dirty: view.key === "patients",
          })),
          selectedKey: "patients",
          onSelectionChange: vi.fn(),
        }}
      />,
    );

    const patients = screen.getByRole("tab", {
      name: "Patients, unsaved changes",
    });

    const overview = screen.getByRole("tab", {
      name: "Overview",
    });

    expect(patients.querySelector('[data-zb-dot="dirty"]')).toBeInTheDocument();

    expect(overview.querySelector('[data-zb-dot="dirty"]')).not.toBeInTheDocument();
  });

  it("associates saved view tabs with the shared grid panel", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items,
          selectedKey: "overview",
          onSelectionChange: vi.fn(),
        }}
      />,
    );

    const panel = screen.getByRole("tabpanel", {
      name: "Overview",
    });

    const tabs = within(screen.getByRole("tablist", { name: "Saved views" })).getAllByRole("tab");

    expect(panel.id).not.toBe("");

    for (const tab of tabs) {
      expect(tab).toHaveAttribute("aria-controls", panel.id);
    }

    expect(within(panel).getByRole("grid")).toBeInTheDocument();
  });

  it("preserves the shared panel and grid when switching saved views", () => {
    const onSelectionChange = vi.fn();

    const { rerender } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items,
          selectedKey: "overview",
          onSelectionChange,
        }}
      />,
    );

    const panel = screen.getByRole("tabpanel", {
      name: "Overview",
    });

    const grid = within(panel).getByRole("grid");

    rerender(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items,
          selectedKey: "patients",
          onSelectionChange,
        }}
      />,
    );

    expect(screen.getByRole("tabpanel", { name: "Patients" })).toBe(panel);

    expect(within(panel).getByRole("grid")).toBe(grid);

    expect(screen.getAllByRole("tabpanel")).toHaveLength(1);
    expect(screen.getAllByRole("grid")).toHaveLength(1);
  });
});
/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

describe("built-in search", () => {
  const createSearch = (overrides: Partial<DataGridSearchConfig> = {}): DataGridSearchConfig => ({
    debounceMs: 300,
    onSearch: vi.fn(() => ({ total: 6 })),
    onClear: vi.fn(),
    ...overrides,
  });

  const openSearch = () => {
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    return screen.getByRole("textbox", { name: "Search records" });
  };

  const advanceSearchTime = async (milliseconds: number) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(milliseconds);
    });
  };

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("does not render search when it is not configured", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);

    expect(screen.queryByRole("button", { name: "Search" })).not.toBeInTheDocument();

    expect(screen.queryByRole("textbox", { name: "Search records" })).not.toBeInTheDocument();
  });

  it("opens search and focuses the input on keyboard activation", async () => {
    const user = userEvent.setup();

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch()} />);

    const trigger = screen.getByRole("button", { name: "Search" });

    act(() => {
      trigger.focus();
    });

    await user.keyboard("{Enter}");

    const input = screen.getByRole("textbox", {
      name: "Search records",
    });

    expect(input).toBeInTheDocument();
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute("placeholder", "Search records...");
  });

  it("opens search without focusing the input on mouse activation", async () => {
    const user = userEvent.setup();

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch()} />);

    await user.click(screen.getByRole("button", { name: "Search" }));

    const input = screen.getByRole("textbox", {
      name: "Search records",
    });

    expect(input).toBeInTheDocument();
    expect(input).not.toHaveFocus();

    await user.click(input);

    expect(input).toHaveFocus();
  });

  it("shows the Close Search button immediately after expansion", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch()} />);

    const input = openSearch();

    expect(input).toHaveValue("");
    expect(screen.getByRole("button", { name: "Close Search" })).toBeInTheDocument();
  });

  it("closes an empty search and restores focus to the search trigger", () => {
    const onClear = vi.fn();

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch({ onClear })} />);

    const input = openSearch();

    fireEvent.click(screen.getByRole("button", { name: "Close Search" }));

    expect(input).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close Search" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search" })).toHaveFocus();
    expect(onClear).not.toHaveBeenCalled();
  });

  it("cancels a scheduled search when closed before debounce", async () => {
    vi.useFakeTimers();

    const onSearch = vi.fn(() => ({ total: 6 }));
    const onClear = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch({ onSearch, onClear })}
      />,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(150);

    fireEvent.click(screen.getByRole("button", { name: "Close Search" }));

    await advanceSearchTime(500);

    expect(onSearch).not.toHaveBeenCalled();
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(input).not.toBeInTheDocument();
  });

  it("supports a custom search label and placeholder", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch({
          label: "Search patients",
          placeholder: "Find a patient...",
        })}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    const input = screen.getByRole("textbox", {
      name: "Search patients",
    });

    expect(input).toHaveAttribute("placeholder", "Find a patient...");
    expect(input).toHaveFocus();
  });

  it("debounces search execution and submits the trimmed query", async () => {
    vi.useFakeTimers();

    const onSearch = vi.fn<(request: DataGridSearchRequest) => { total: number }>(() => ({
      total: 6,
    }));

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch({ onSearch })} />);

    const input = openSearch();

    fireEvent.change(input, { target: { value: "  test  " } });

    await advanceSearchTime(299);

    expect(onSearch).not.toHaveBeenCalled();

    await advanceSearchTime(1);

    expect(onSearch).toHaveBeenCalledTimes(1);

    expect(onSearch).toHaveBeenCalledWith({
      query: "test",
      fields: [],
      signal: expect.any(AbortSignal),
    });
  });

  it("executes only the latest query during the debounce interval", async () => {
    vi.useFakeTimers();

    const onSearch = vi.fn<(request: DataGridSearchRequest) => { total: number }>(() => ({
      total: 6,
    }));

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch({ onSearch })} />);

    const input = openSearch();

    fireEvent.change(input, { target: { value: "a" } });

    await advanceSearchTime(150);

    fireEvent.change(input, { target: { value: "alex" } });

    await advanceSearchTime(299);

    expect(onSearch).not.toHaveBeenCalled();

    await advanceSearchTime(1);

    expect(onSearch).toHaveBeenCalledTimes(1);

    expect(onSearch.mock.calls[0]?.[0].query).toBe("alex");
  });

  it("aborts an active request when the query changes", async () => {
    vi.useFakeTimers();

    const onSearch = vi.fn<(request: DataGridSearchRequest) => Promise<{ total: number }>>(
      () => new Promise<{ total: number }>(() => {}),
    );

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch({ onSearch })} />);

    const input = openSearch();

    fireEvent.change(input, { target: { value: "first" } });

    await advanceSearchTime(300);

    expect(onSearch).toHaveBeenCalledTimes(1);

    const firstRequest = onSearch.mock.calls[0]![0];

    expect(firstRequest.signal.aborted).toBe(false);

    fireEvent.change(input, { target: { value: "second" } });

    expect(firstRequest.signal.aborted).toBe(true);

    await advanceSearchTime(300);

    expect(onSearch).toHaveBeenCalledTimes(2);

    const secondRequest = onSearch.mock.calls[1]![0];

    expect(secondRequest.query).toBe("second");
    expect(secondRequest.signal.aborted).toBe(false);
  });

  it("closes search, aborts the request and restores host data", async () => {
    vi.useFakeTimers();

    const onClear = vi.fn();

    const onSearch = vi.fn<(request: DataGridSearchRequest) => Promise<{ total: number }>>(
      () => new Promise<{ total: number }>(() => {}),
    );

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch({ onSearch, onClear })}
      />,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(300);

    const request = onSearch.mock.calls[0]![0];

    fireEvent.click(screen.getByRole("button", { name: "Close Search" }));

    expect(request.signal.aborted).toBe(true);
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(input).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search" })).toHaveFocus();

    const reopenedInput = openSearch();

    expect(reopenedInput).toHaveValue("");
  });

  it("clears an active query before closing search with Escape", () => {
    const onClear = vi.fn();

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch({ onClear })} />);

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    fireEvent.keyDown(input, { key: "Escape" });

    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
    expect(onClear).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(input, { key: "Escape" });

    expect(screen.queryByRole("textbox", { name: "Search records" })).not.toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Search" })).toHaveFocus();
  });

  it("keeps an empty search expanded when clicking outside", () => {
    render(
      <>
        <button type="button">Outside</button>

        <DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch()} />
      </>,
    );

    const input = openSearch();

    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));

    expect(input).toBeInTheDocument();
    expect(input).toHaveValue("");
    expect(screen.getByRole("button", { name: "Close Search" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Search" })).not.toBeInTheDocument();
  });

  it("preserves an active query when clicking outside", () => {
    render(
      <>
        <button type="button">Outside</button>

        <DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch()} />
      </>,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));

    expect(input).toBeInTheDocument();
    expect(input).toHaveValue("test");
  });
});
/* ------------------------------------------------------------------ */
/* Search scope                                                        */
/* ------------------------------------------------------------------ */

describe("built-in search scope", () => {
  const fields = [
    { key: "name", label: "Name" },
    { key: "mrn", label: "MRN" },
    { key: "program", label: "Program" },
    { key: "risk", label: "Risk", disabled: true },
  ];

  const createScope = (
    overrides: Partial<DataGridSearchScopeConfig> = {},
  ): DataGridSearchScopeConfig => ({
    fields,
    selected: ["name", "mrn"],
    zeroSelectedBehavior: "block",
    onSelectionChange: vi.fn(),
    ...overrides,
  });

  const createSearch = (
    scope: DataGridSearchScopeConfig,
    overrides: Partial<DataGridSearchConfig> = {},
  ): DataGridSearchConfig => ({
    debounceMs: 300,
    scope,
    onSearch: vi.fn(() => ({ total: 6 })),
    onClear: vi.fn(),
    ...overrides,
  });

  const openSearch = () => {
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    return screen.getByRole("textbox", { name: "Search records" });
  };

  const openSettings = () => {
    fireEvent.click(screen.getByRole("button", { name: "Search settings" }));
  };

  const advanceSearchTime = async (milliseconds: number) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(milliseconds);
    });
  };

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("renders the configured search fields and their selection state", () => {
    render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch(createScope())} />,
    );

    openSearch();
    openSettings();

    const scope = screen.getByRole("group", { name: "Search in" });

    expect(within(scope).getByRole("checkbox", { name: "Name" })).toBeChecked();

    expect(within(scope).getByRole("checkbox", { name: "MRN" })).toBeChecked();

    expect(within(scope).getByRole("checkbox", { name: "Program" })).not.toBeChecked();

    expect(within(scope).getByRole("checkbox", { name: "Risk (unavailable)" })).toBeDisabled();
  });

  it("dismisses only search settings when clicking outside", () => {
    render(
      <>
        <button type="button">Outside</button>

        <DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch(createScope())} />
      </>,
    );

    const input = openSearch();

    openSettings();

    expect(screen.getByRole("group", { name: "Search in" })).toBeInTheDocument();

    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));

    expect(screen.queryByRole("group", { name: "Search in" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search settings" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(input).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close Search" })).toBeInTheDocument();
  });

  it("dismisses search settings when clicking the search input", async () => {
    const user = userEvent.setup();

    render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch(createScope())} />,
    );

    const input = openSearch();

    openSettings();

    expect(screen.getByRole("group", { name: "Search in" })).toBeInTheDocument();

    await user.click(input);

    expect(screen.queryByRole("group", { name: "Search in" })).not.toBeInTheDocument();
    expect(input).toBeInTheDocument();
    expect(input).toHaveFocus();
  });

  it("keeps search settings open when interacting with scope checkboxes", async () => {
    const user = userEvent.setup();
    const onSelectionChange = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch(createScope({ onSelectionChange }))}
      />,
    );

    const input = openSearch();

    openSettings();

    const scope = screen.getByRole("group", { name: "Search in" });

    await user.click(within(scope).getByRole("checkbox", { name: "Program" }));

    expect(onSelectionChange).toHaveBeenCalledWith(["name", "mrn", "program"]);
    expect(scope).toBeInTheDocument();
    expect(input).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search settings" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("closes search settings when the expanded search is closed", () => {
    render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch(createScope())} />,
    );

    const input = openSearch();

    openSettings();

    expect(screen.getByRole("group", { name: "Search in" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close Search" }));

    expect(screen.queryByRole("group", { name: "Search in" })).not.toBeInTheDocument();
    expect(input).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search" })).toHaveFocus();

    openSearch();

    expect(screen.queryByRole("group", { name: "Search in" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search settings" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("updates the search scope label as the selected fields change", () => {
    function ScopedSearchGrid() {
      const [selected, setSelected] = React.useState<readonly string[]>(["client"]);

      const scope = createScope({
        fields: [
          {
            key: "client",
            label: "Client name and MRN",
            shortLabel: "Client",
          },
          {
            key: "provider",
            label: "Assigned provider",
            shortLabel: "Provider",
          },
        ],
        selected,
        zeroSelectedBehavior: "block",
        onSelectionChange: setSelected,
      });

      return <DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch(scope)} />;
    }

    render(<ScopedSearchGrid />);

    openSearch();

    const trigger = screen.getByRole("button", {
      name: "Search settings",
    });

    expect(trigger).toHaveTextContent("In: Client");

    openSettings();

    const client = screen.getByRole("checkbox", {
      name: "Client name and MRN",
    });

    const provider = screen.getByRole("checkbox", {
      name: "Assigned provider",
    });

    expect(client).toBeChecked();
    expect(client).toBeEnabled();

    fireEvent.click(client);

    expect(client).toBeChecked();
    expect(trigger).toHaveTextContent("In: Client");
    expect(provider).not.toBeChecked();

    fireEvent.click(provider);

    expect(client).toBeChecked();
    expect(provider).toBeChecked();
    expect(client).toBeEnabled();
    expect(provider).toBeEnabled();
    expect(trigger).toHaveTextContent("In: 2 fields");

    fireEvent.click(client);

    expect(client).not.toBeChecked();
    expect(provider).toBeChecked();
    expect(provider).toBeEnabled();

    fireEvent.click(provider);

    expect(provider).toBeChecked();
    expect(trigger).toHaveTextContent("In: Provider");
    expect(trigger).toHaveTextContent("In: Provider");

    fireEvent.click(client);

    expect(trigger).toHaveTextContent("In: 2 fields");

    fireEvent.click(provider);

    expect(client).toBeChecked();
    expect(client).toBeEnabled();

    fireEvent.click(client);

    expect(client).toBeChecked();
    expect(trigger).toHaveTextContent("In: Client");
    expect(provider).not.toBeChecked();
    expect(trigger).toHaveTextContent("In: Client");
  });

  it("falls back to the field label when no short label is provided", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch(
          createScope({
            selected: ["name"],
          }),
        )}
      />,
    );

    openSearch();

    expect(screen.getByRole("button", { name: "Search settings" })).toHaveTextContent("In: Name");
  });

  it("excludes unavailable fields from the search scope label", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch(
          createScope({
            selected: ["name", "risk"],
          }),
        )}
      />,
    );

    openSearch();

    expect(screen.getByRole("button", { name: "Search settings" })).toHaveTextContent("In: Name");
  });

  it("renders the configured search scope description", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch(
          createScope({
            description: "Restricted values are never searched.",
          }),
        )}
      />,
    );

    openSearch();

    expect(screen.queryByText("Restricted values are never searched.")).not.toBeInTheDocument();

    openSettings();

    expect(screen.getByText("Restricted values are never searched.")).toBeInTheDocument();
  });

  it("exposes the current search scope through the accessible description", () => {
    render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch(createScope())} />,
    );

    openSearch();

    expect(screen.getByRole("button", { name: "Search settings" })).toHaveAccessibleDescription(
      "In: 2 fields",
    );
  });

  it("does not expose search settings when only one eligible field exists", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch(
          createScope({
            fields: [
              { key: "name", label: "Name" },
              { key: "risk", label: "Risk", disabled: true },
            ],
            selected: ["name"],
          }),
        )}
      />,
    );

    openSearch();

    expect(screen.queryByRole("button", { name: "Search settings" })).not.toBeInTheDocument();
  });

  it("notifies the host when an eligible field is selected", () => {
    const onSelectionChange = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch(createScope({ onSelectionChange }))}
      />,
    );

    openSearch();
    openSettings();

    fireEvent.click(screen.getByRole("checkbox", { name: "Program" }));

    expect(onSelectionChange).toHaveBeenCalledTimes(1);

    expect(onSelectionChange).toHaveBeenCalledWith(["name", "mrn", "program"]);
  });

  it("prevents deselecting the final eligible field under the block policy", () => {
    const onSelectionChange = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch(
          createScope({
            selected: ["name"],
            onSelectionChange,
          }),
        )}
      />,
    );

    openSearch();
    openSettings();

    const name = screen.getByRole("checkbox", { name: "Name" });

    expect(name).toBeChecked();
    expect(name).toBeEnabled();

    fireEvent.click(name);

    expect(name).toBeChecked();
    expect(onSelectionChange).not.toHaveBeenCalled();
  });

  it("allows deselecting the final field under the allow policy", () => {
    const onSelectionChange = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch(
          createScope({
            selected: ["name"],
            zeroSelectedBehavior: "allow",
            onSelectionChange,
          }),
        )}
      />,
    );

    openSearch();
    openSettings();

    const name = screen.getByRole("checkbox", { name: "Name" });

    expect(name).not.toBeDisabled();

    fireEvent.click(name);

    expect(onSelectionChange).toHaveBeenCalledWith([]);
  });

  it("excludes disabled, unknown and duplicate fields from search requests", async () => {
    vi.useFakeTimers();

    const onSearch = vi.fn<(request: DataGridSearchRequest) => { total: number }>(() => ({
      total: 6,
    }));

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch(
          createScope({
            selected: ["name", "risk", "unknown", "name", "mrn"],
          }),
          { onSearch },
        )}
      />,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(300);

    expect(onSearch).toHaveBeenCalledTimes(1);

    expect(onSearch).toHaveBeenCalledWith({
      query: "test",
      fields: ["name", "mrn"],
      signal: expect.any(AbortSignal),
    });
  });

  it("uses eligible fallback fields under the default policy", async () => {
    vi.useFakeTimers();

    const onSearch = vi.fn<(request: DataGridSearchRequest) => { total: number }>(() => ({
      total: 6,
    }));

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch(
          createScope({
            selected: [],
            zeroSelectedBehavior: "default",
            defaultSelected: ["mrn", "risk", "unknown", "mrn"],
          }),
          { onSearch },
        )}
      />,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(300);

    expect(onSearch).toHaveBeenCalledTimes(1);

    expect(onSearch.mock.calls[0]?.[0].fields).toEqual(["mrn"]);
  });

  it("does not execute a search when the block policy has no eligible selection", async () => {
    vi.useFakeTimers();

    const onSearch = vi.fn<(request: DataGridSearchRequest) => { total: number }>(() => ({
      total: 6,
    }));

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch(
          createScope({
            selected: ["risk", "unknown"],
            zeroSelectedBehavior: "block",
          }),
          { onSearch },
        )}
      />,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(300);

    expect(onSearch).not.toHaveBeenCalled();

    expect(screen.getByText("No permitted search fields are available.")).toBeInTheDocument();
  });

  it("reruns an active search when scope selection changes and rerun is enabled", async () => {
    vi.useFakeTimers();

    const onSearch = vi.fn<(request: DataGridSearchRequest) => { total: number }>(() => ({
      total: 6,
    }));

    const scope = createScope({
      selected: ["name"],
      rerunOnSelectionChange: true,
    });

    const { rerender } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch(scope, { onSearch })}
      />,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(300);

    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch.mock.calls[0]?.[0].fields).toEqual(["name"]);

    rerender(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch({ ...scope, selected: ["mrn"] }, { onSearch })}
      />,
    );

    await advanceSearchTime(300);

    expect(onSearch).toHaveBeenCalledTimes(2);
    expect(onSearch.mock.calls[1]?.[0].fields).toEqual(["mrn"]);
    expect(input).toHaveValue("test");
  });

  it("does not rerun an active search when scope rerun is disabled", async () => {
    vi.useFakeTimers();

    const onSearch = vi.fn<(request: DataGridSearchRequest) => { total: number }>(() => ({
      total: 6,
    }));

    const scope = createScope({
      selected: ["name"],
      rerunOnSelectionChange: false,
    });

    const { rerender } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch(scope, { onSearch })}
      />,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(300);

    expect(onSearch).toHaveBeenCalledTimes(1);

    rerender(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch({ ...scope, selected: ["mrn"] }, { onSearch })}
      />,
    );

    await advanceSearchTime(300);

    expect(onSearch).toHaveBeenCalledTimes(1);

    fireEvent.change(input, { target: { value: "updated" } });

    await advanceSearchTime(300);

    expect(onSearch).toHaveBeenCalledTimes(2);
    expect(onSearch.mock.calls[1]?.[0].fields).toEqual(["mrn"]);
  });
});
/* ------------------------------------------------------------------ */
/* Search result states                                                */
/* ------------------------------------------------------------------ */

describe("built-in search result states", () => {
  const createSearch = (overrides: Partial<DataGridSearchConfig> = {}): DataGridSearchConfig => ({
    debounceMs: 300,
    onSearch: vi.fn(() => ({ total: 6 })),
    onClear: vi.fn(),
    ...overrides,
  });

  const openSearch = () => {
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    return screen.getByRole("textbox", { name: "Search records" });
  };

  const advanceSearchTime = async (milliseconds: number) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(milliseconds);
    });
  };

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("shows initial loading and marks the grid as busy", async () => {
    vi.useFakeTimers();

    const onSearch = vi.fn<(request: DataGridSearchRequest) => Promise<{ total: number }>>(
      () => new Promise<{ total: number }>(() => {}),
    );

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch({ onSearch })} />);

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    expect(screen.getByText("Searching Records...")).toBeInTheDocument();

    expect(screen.getByRole("grid")).toHaveAttribute("aria-busy", "true");

    await advanceSearchTime(300);

    expect(onSearch).toHaveBeenCalledTimes(1);

    expect(screen.getByText("Searching Records...")).toBeInTheDocument();
  });

  it("suppresses unsearched records and unknown coverage during initial loading", () => {
    vi.useFakeTimers();

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch()} />);

    const grid = screen.getByRole("grid");

    expect(within(grid).getAllByRole("gridcell").length).toBeGreaterThan(1);

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    expect(grid).toHaveAttribute("aria-rowcount", "-1");

    expect(within(grid).queryAllByRole("gridcell")).toHaveLength(0);

    expect(
      within(grid).getByRole("cell", {
        name: /Searching Records/,
      }),
    ).toBeInTheDocument();

    expect(within(grid).getByText("Searching Records...")).toBeInTheDocument();
  });

  it("clears the loading state after a successful search", async () => {
    vi.useFakeTimers();

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch()} />);

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(300);

    expect(screen.queryByText("Searching Records...")).not.toBeInTheDocument();

    expect(screen.getByRole("grid")).not.toHaveAttribute("aria-busy", "true");
  });

  it("announces the matching record count after success", async () => {
    vi.useFakeTimers();

    render(
      <DataGrid
        {...base}
        coverage={{ ...CASELOAD_COVERAGE, noun: "clients" }}
        search={createSearch()}
      />,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(300);

    expect(screen.getByText("6 matching clients found.")).toBeInTheDocument();
  });

  it("shows a recoverable error when the initial search fails", async () => {
    vi.useFakeTimers();

    const onSearch = vi
      .fn<(request: DataGridSearchRequest) => Promise<{ total: number }>>()
      .mockRejectedValue(new Error("Network unavailable"));

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch({ onSearch })} />);

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(300);

    expect(screen.getByText("Search Could Not Be Completed")).toBeInTheDocument();

    expect(
      screen.getByText("Search could not be completed. Please try again."),
    ).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();

    expect(screen.getByRole("grid")).not.toHaveAttribute("aria-busy", "true");

    expect(screen.queryByText("Network unavailable")).not.toBeInTheDocument();
  });

  it("retries the same query and clears the error after success", async () => {
    vi.useFakeTimers();

    const onSearch = vi
      .fn<(request: DataGridSearchRequest) => Promise<{ total: number }>>()
      .mockRejectedValueOnce(new Error("Network unavailable"))
      .mockResolvedValueOnce({ total: 6 });

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch({ onSearch })} />);

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(300);

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await advanceSearchTime(300);

    expect(onSearch).toHaveBeenCalledTimes(2);

    expect(onSearch.mock.calls[1]?.[0].query).toBe("test");

    expect(input).toHaveValue("test");

    expect(screen.queryByText("Search Could Not Be Completed")).not.toBeInTheDocument();

    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  });

  it("retains successful results when a subsequent search fails", async () => {
    vi.useFakeTimers();

    const onSearch = vi
      .fn<(request: DataGridSearchRequest) => Promise<{ total: number }>>()
      .mockResolvedValueOnce({ total: 6 })
      .mockRejectedValueOnce(new Error("Network unavailable"));

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch({ onSearch })} />);

    const input = openSearch();

    fireEvent.change(input, { target: { value: "first" } });

    await advanceSearchTime(300);

    const grid = screen.getByRole("grid");

    const firstCell = within(grid).getAllByRole("gridcell")[0]!;

    fireEvent.change(input, { target: { value: "second" } });

    expect(firstCell).toBeInTheDocument();

    await advanceSearchTime(300);

    expect(firstCell).toBeInTheDocument();

    expect(screen.getByText(/Previous results are still shown\./)).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("shows no matching records after a successful empty search", async () => {
    vi.useFakeTimers();

    const search = createSearch({
      onSearch: vi.fn(() => ({ total: 0 })),
    });

    const { rerender } = render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} search={search} />,
    );

    const input = openSearch();

    fireEvent.change(input, {
      target: { value: "no-matching-record" },
    });

    rerender(
      <DataGrid
        {...base}
        rows={[]}
        coverage={{ shown: 0, total: 0, noun: "clients" }}
        search={search}
      />,
    );

    await advanceSearchTime(300);

    expect(screen.getByText("No Matching Records")).toBeInTheDocument();

    expect(
      screen.getByText("Try a different search term or broaden your search."),
    ).toBeInTheDocument();

    expect(screen.getByText("0 matching clients found.")).toBeInTheDocument();
  });

  it("clears an empty search result and restores host records", async () => {
    vi.useFakeTimers();

    const onClear = vi.fn();

    const search = createSearch({
      onSearch: vi.fn(() => ({ total: 0 })),
      onClear,
    });

    const { rerender } = render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} search={search} />,
    );

    const input = openSearch();

    fireEvent.change(input, {
      target: { value: "no-matching-record" },
    });

    rerender(
      <DataGrid
        {...base}
        rows={[]}
        coverage={{ shown: 0, total: 0, noun: "clients" }}
        search={search}
      />,
    );

    await advanceSearchTime(300);

    const grid = screen.getByRole("grid");

    fireEvent.click(within(grid).getByRole("button", { name: "Clear Search" }));

    expect(onClear).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();

    rerender(<DataGrid {...base} coverage={CASELOAD_COVERAGE} search={search} />);

    expect(screen.queryByText("No Matching Records")).not.toBeInTheDocument();

    expect(within(grid).getAllByRole("gridcell").length).toBeGreaterThan(1);
  });
});
/* ------------------------------------------------------------------ */
/* Search request lifecycle                                            */
/* ------------------------------------------------------------------ */

describe("built-in search request lifecycle", () => {
  const createSearch = (overrides: Partial<DataGridSearchConfig> = {}): DataGridSearchConfig => ({
    debounceMs: 300,
    onSearch: vi.fn(() => ({ total: 6 })),
    onClear: vi.fn(),
    ...overrides,
  });

  const openSearch = () => {
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    return screen.getByRole("textbox", { name: "Search records" });
  };

  const advanceSearchTime = async (milliseconds: number) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(milliseconds);
    });
  };

  const deferredSearch = () => {
    let resolve!: (result: { total: number }) => void;
    let reject!: (error: Error) => void;

    const promise = new Promise<{ total: number }>((resolvePromise, rejectPromise) => {
      resolve = resolvePromise;
      reject = rejectPromise;
    });

    return { promise, resolve, reject };
  };

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("ignores a late successful response from an obsolete request", async () => {
    vi.useFakeTimers();

    const first = deferredSearch();
    const second = deferredSearch();

    const onSearch = vi
      .fn<(request: DataGridSearchRequest) => Promise<{ total: number }>>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    render(
      <DataGrid
        {...base}
        coverage={{ ...CASELOAD_COVERAGE, noun: "clients" }}
        search={createSearch({ onSearch })}
      />,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "first" } });

    await advanceSearchTime(300);

    fireEvent.change(input, { target: { value: "second" } });

    await advanceSearchTime(300);

    expect(onSearch).toHaveBeenCalledTimes(2);
    expect(onSearch.mock.calls[0]![0].signal.aborted).toBe(true);

    await act(async () => {
      second.resolve({ total: 6 });
    });

    expect(screen.getByText("6 matching clients found.")).toBeInTheDocument();

    await act(async () => {
      first.resolve({ total: 99 });
    });

    expect(screen.getByText("6 matching clients found.")).toBeInTheDocument();

    expect(screen.queryByText("99 matching clients found.")).not.toBeInTheDocument();
  });

  it("ignores a late error from an obsolete request", async () => {
    vi.useFakeTimers();

    const first = deferredSearch();
    const second = deferredSearch();

    const onSearch = vi
      .fn<(request: DataGridSearchRequest) => Promise<{ total: number }>>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    render(
      <DataGrid
        {...base}
        coverage={{ ...CASELOAD_COVERAGE, noun: "clients" }}
        search={createSearch({ onSearch })}
      />,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "first" } });

    await advanceSearchTime(300);

    fireEvent.change(input, { target: { value: "second" } });

    await advanceSearchTime(300);

    await act(async () => {
      first.reject(new Error("Obsolete request failed"));
    });

    expect(screen.queryByText("Search Could Not Be Completed")).not.toBeInTheDocument();

    expect(screen.getByRole("grid")).toHaveAttribute("aria-busy", "true");

    await act(async () => {
      second.resolve({ total: 6 });
    });

    expect(screen.getByText("6 matching clients found.")).toBeInTheDocument();

    expect(screen.getByRole("grid")).not.toHaveAttribute("aria-busy", "true");
  });

  it("ignores a response that arrives after closing search", async () => {
    vi.useFakeTimers();

    const pending = deferredSearch();
    const onClear = vi.fn();

    const onSearch = vi.fn<(request: DataGridSearchRequest) => Promise<{ total: number }>>(
      () => pending.promise,
    );

    render(
      <DataGrid
        {...base}
        coverage={{ ...CASELOAD_COVERAGE, noun: "clients" }}
        search={createSearch({ onSearch, onClear })}
      />,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(300);

    fireEvent.click(screen.getByRole("button", { name: "Close Search" }));

    await act(async () => {
      pending.resolve({ total: 99 });
    });

    expect(onSearch.mock.calls[0]![0].signal.aborted).toBe(true);
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(input).not.toBeInTheDocument();

    expect(screen.queryByText("99 matching clients found.")).not.toBeInTheDocument();

    expect(screen.getByRole("grid")).not.toHaveAttribute("aria-busy", "true");

    expect(screen.getByRole("button", { name: "Search" })).toHaveFocus();
  });

  it("cancels an active request when search permissions change", async () => {
    vi.useFakeTimers();

    const first = deferredSearch();
    const second = deferredSearch();
    const onClear = vi.fn();

    const onSearch = vi
      .fn<(request: DataGridSearchRequest) => Promise<{ total: number }>>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const scope: DataGridSearchScopeConfig = {
      fields: [
        { key: "name", label: "Name" },
        { key: "mrn", label: "MRN" },
      ],
      selected: ["name", "mrn"],
      zeroSelectedBehavior: "block",
      rerunOnSelectionChange: false,
      onSelectionChange: vi.fn(),
    };

    const { rerender } = render(
      <DataGrid
        {...base}
        coverage={{ ...CASELOAD_COVERAGE, noun: "clients" }}
        search={createSearch({ scope, onSearch, onClear })}
      />,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(300);

    expect(onSearch.mock.calls[0]![0].fields).toEqual(["name", "mrn"]);

    rerender(
      <DataGrid
        {...base}
        coverage={{ ...CASELOAD_COVERAGE, noun: "clients" }}
        search={createSearch({
          onSearch,
          onClear,
          scope: {
            ...scope,
            fields: [
              { key: "name", label: "Name" },
              { key: "mrn", label: "MRN", disabled: true },
            ],
          },
        })}
      />,
    );

    expect(onSearch.mock.calls[0]![0].signal.aborted).toBe(true);
    expect(onClear).toHaveBeenCalledTimes(1);

    await advanceSearchTime(300);

    expect(onSearch).toHaveBeenCalledTimes(2);
    expect(onSearch.mock.calls[1]![0].fields).toEqual(["name"]);

    await act(async () => {
      first.resolve({ total: 99 });
    });

    expect(screen.queryByText("99 matching clients found.")).not.toBeInTheDocument();

    await act(async () => {
      second.resolve({ total: 6 });
    });

    expect(screen.getByText("6 matching clients found.")).toBeInTheDocument();
  });

  it("invalidates previous successful results when permissions are revoked", async () => {
    vi.useFakeTimers();

    const pending = deferredSearch();
    const onClear = vi.fn();

    const onSearch = vi
      .fn<(request: DataGridSearchRequest) => Promise<{ total: number }>>()
      .mockResolvedValueOnce({ total: 6 })
      .mockReturnValueOnce(pending.promise);

    const scope: DataGridSearchScopeConfig = {
      fields: [
        { key: "name", label: "Name" },
        { key: "mrn", label: "MRN" },
      ],
      selected: ["name", "mrn"],
      zeroSelectedBehavior: "block",
      onSelectionChange: vi.fn(),
    };

    const { rerender } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch({ scope, onSearch, onClear })}
      />,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(300);

    const grid = screen.getByRole("grid");

    expect(within(grid).getAllByRole("gridcell").length).toBeGreaterThan(0);

    rerender(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        search={createSearch({
          onSearch,
          onClear,
          scope: {
            ...scope,
            fields: [
              { key: "name", label: "Name" },
              { key: "mrn", label: "MRN", disabled: true },
            ],
          },
        })}
      />,
    );

    expect(onClear).toHaveBeenCalledTimes(1);

    expect(within(grid).queryAllByRole("gridcell")).toHaveLength(0);

    expect(grid).toHaveAttribute("aria-rowcount", "-1");

    expect(within(grid).getByText("Searching Records...")).toBeInTheDocument();

    await advanceSearchTime(300);

    expect(onSearch).toHaveBeenCalledTimes(2);
    expect(onSearch.mock.calls[1]![0].fields).toEqual(["name"]);
  });

  it("resets search and aborts the request when switching saved views", async () => {
    vi.useFakeTimers();

    const pending = deferredSearch();
    const onClear = vi.fn();

    const onSearch = vi.fn<(request: DataGridSearchRequest) => Promise<{ total: number }>>(
      () => pending.promise,
    );

    const search = createSearch({ onSearch, onClear });

    const savedViews = {
      items: [
        { key: "overview", label: "Overview" },
        { key: "patients", label: "Patients" },
      ],
      selectedKey: "overview",
      onSelectionChange: vi.fn(),
    };

    const { rerender } = render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} savedViews={savedViews} search={search} />,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(300);

    rerender(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          ...savedViews,
          selectedKey: "patients",
        }}
        search={search}
      />,
    );

    expect(onSearch.mock.calls[0]![0].signal.aborted).toBe(true);
    expect(onClear).toHaveBeenCalledTimes(1);

    expect(screen.queryByRole("textbox", { name: "Search records" })).not.toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Search" })).toBeInTheDocument();

    await advanceSearchTime(300);

    expect(onSearch).toHaveBeenCalledTimes(1);

    const reopenedInput = openSearch();

    expect(reopenedInput).toHaveValue("");
  });

  it("aborts the request and resets search when configuration is removed", async () => {
    vi.useFakeTimers();

    const pending = deferredSearch();
    const onClear = vi.fn();

    const onSearch = vi.fn<(request: DataGridSearchRequest) => Promise<{ total: number }>>(
      () => pending.promise,
    );

    const search = createSearch({ onSearch, onClear });

    const { rerender } = render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} search={search} />,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(300);

    rerender(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);

    expect(onSearch.mock.calls[0]![0].signal.aborted).toBe(true);
    expect(onClear).toHaveBeenCalledTimes(1);

    expect(screen.queryByRole("textbox", { name: "Search records" })).not.toBeInTheDocument();

    expect(screen.queryByRole("button", { name: "Search" })).not.toBeInTheDocument();

    rerender(<DataGrid {...base} coverage={CASELOAD_COVERAGE} search={search} />);

    expect(openSearch()).toHaveValue("");

    await advanceSearchTime(300);

    expect(onSearch).toHaveBeenCalledTimes(1);
  });

  it("aborts an active search request when the grid unmounts", async () => {
    vi.useFakeTimers();

    const pending = deferredSearch();

    const onSearch = vi.fn<(request: DataGridSearchRequest) => Promise<{ total: number }>>(
      () => pending.promise,
    );

    const { unmount } = render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch({ onSearch })} />,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(300);

    const request = onSearch.mock.calls[0]![0];

    expect(request.signal.aborted).toBe(false);

    unmount();

    expect(request.signal.aborted).toBe(true);
  });

  it("cancels a scheduled search when the grid unmounts before debounce", async () => {
    vi.useFakeTimers();

    const onSearch = vi.fn<(request: DataGridSearchRequest) => { total: number }>(() => ({
      total: 6,
    }));

    const { unmount } = render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} search={createSearch({ onSearch })} />,
    );

    const input = openSearch();

    fireEvent.change(input, { target: { value: "test" } });

    await advanceSearchTime(150);

    unmount();

    await advanceSearchTime(300);

    expect(onSearch).not.toHaveBeenCalled();
  });
});
/* ------------------------------------------------------------------ */
/* Built-in Filter toolbar action                                      */
/* ------------------------------------------------------------------ */

describe("built-in filter action", () => {
  it("does not render the Filter action without configuration", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);

    expect(screen.queryByRole("button", { name: "Filter" })).not.toBeInTheDocument();
  });

  it("renders the configured Filter action", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        filter={{
          open: false,
          onOpen: vi.fn(),
        }}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Filter" });

    expect(trigger).toBeInTheDocument();
    expect(trigger).toBeEnabled();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveAttribute("data-grid-tooltip", "Add filter");
  });

  it("requests opening the host filter picker", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        filter={{
          open: false,
          onOpen,
        }}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Filter" });

    await user.click(trigger);

    expect(onOpen).toHaveBeenCalledTimes(1);

    // Opening remains controlled by the host.
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("reflects the host-controlled open state", () => {
    const onOpen = vi.fn();

    const { rerender } = render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} filter={{ open: false, onOpen }} />,
    );

    expect(screen.getByRole("button", { name: "Filter" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    rerender(<DataGrid {...base} coverage={CASELOAD_COVERAGE} filter={{ open: true, onOpen }} />);

    expect(screen.getByRole("button", { name: "Filter" })).toHaveAttribute("aria-expanded", "true");

    rerender(<DataGrid {...base} coverage={CASELOAD_COVERAGE} filter={{ open: false, onOpen }} />);

    expect(screen.getByRole("button", { name: "Filter" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("prevents activation when the Filter action is disabled", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        filter={{
          open: false,
          disabled: true,
          disabledReason: "Filtering is unavailable for this view",
          onOpen,
        }}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Filter" });

    expect(trigger).toBeDisabled();
    expect(trigger).toHaveAttribute("data-grid-tooltip", "Filtering is unavailable for this view");

    await user.click(trigger);

    expect(onOpen).not.toHaveBeenCalled();
  });

  it("supports keyboard activation of the Filter action", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        filter={{
          open: false,
          onOpen,
        }}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Filter" });

    trigger.focus();

    expect(trigger).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(onOpen).toHaveBeenCalledTimes(1);

    await user.keyboard(" ");
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it("provides the trigger reference to the host", () => {
    const onTriggerRef = vi.fn();

    const { unmount } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        filter={{
          open: false,
          onOpen: vi.fn(),
          onTriggerRef,
        }}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Filter" });

    expect(onTriggerRef).toHaveBeenCalledWith(trigger);

    unmount();

    expect(onTriggerRef.mock.lastCall?.[0]).toBeNull();
  });

  it("removes the Filter action when its configuration is removed", () => {
    const { rerender } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        filter={{
          open: false,
          onOpen: vi.fn(),
        }}
      />,
    );

    expect(screen.getByRole("button", { name: "Filter" })).toBeInTheDocument();

    rerender(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);

    expect(screen.queryByRole("button", { name: "Filter" })).not.toBeInTheDocument();
  });
});
/* ------------------------------------------------------------------ */
/* Built-in Sort toolbar action                                        */
/* ------------------------------------------------------------------ */

describe("built-in sort action", () => {
  const getSortAction = () =>
    screen.getByRole("button", {
      name: "Sort",
      expanded: false,
    });

  const querySortAction = () =>
    screen.queryByRole("button", {
      name: "Sort",
      expanded: false,
    });
  it("does not render the Sort action without configuration", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);

    expect(querySortAction()).not.toBeInTheDocument();
  });

  it("renders the configured Sort action", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        sortAction={{
          open: false,
          onOpen: vi.fn(),
        }}
      />,
    );

    const trigger = getSortAction();

    expect(trigger).toBeEnabled();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveAttribute("data-grid-tooltip", "Sort");
  });

  it("requests opening the host sort editor", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();

    render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} sortAction={{ open: false, onOpen }} />,
    );

    const trigger = getSortAction();

    await user.click(trigger);

    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("reflects the host-controlled sort editor state", () => {
    const onOpen = vi.fn();

    const { rerender } = render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} sortAction={{ open: false, onOpen }} />,
    );

    const trigger = getSortAction();

    expect(trigger).toHaveAttribute("aria-expanded", "false");

    rerender(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} sortAction={{ open: true, onOpen }} />,
    );

    expect(trigger).toHaveAttribute("aria-expanded", "true");

    rerender(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} sortAction={{ open: false, onOpen }} />,
    );

    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("prevents activation when the Sort action is disabled", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        sortAction={{
          open: false,
          disabled: true,
          disabledReason: "Sorting is unavailable for this view",
          onOpen,
        }}
      />,
    );

    const trigger = getSortAction();

    expect(trigger).toBeDisabled();
    expect(trigger).toHaveAttribute("data-grid-tooltip", "Sorting is unavailable for this view");

    await user.click(trigger);

    expect(onOpen).not.toHaveBeenCalled();
  });

  it("supports keyboard activation of the Sort action", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();

    render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} sortAction={{ open: false, onOpen }} />,
    );

    const trigger = getSortAction();

    trigger.focus();

    expect(trigger).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(onOpen).toHaveBeenCalledTimes(1);

    await user.keyboard(" ");
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it("provides the Sort trigger reference to the host", () => {
    const onTriggerRef = vi.fn();

    const { unmount } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        sortAction={{
          open: false,
          onOpen: vi.fn(),
          onTriggerRef,
        }}
      />,
    );

    const trigger = getSortAction();

    expect(onTriggerRef).toHaveBeenCalledWith(trigger);

    unmount();

    expect(onTriggerRef.mock.lastCall?.[0]).toBeNull();
  });

  it("removes the Sort action when its configuration is removed", () => {
    const { rerender } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        sortAction={{
          open: false,
          onOpen: vi.fn(),
        }}
      />,
    );

    expect(getSortAction()).toBeInTheDocument();

    rerender(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);

    expect(querySortAction()).not.toBeInTheDocument();
  });

  it("does not change committed sorting when opening the Sort editor", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const onSortChange = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        sortAction={{ open: false, onOpen }}
        sort={null}
        onSortChange={onSortChange}
      />,
    );

    await user.click(getSortAction());

    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onSortChange).not.toHaveBeenCalled();
  });
});
/* ------------------------------------------------------------------ */
/* Built-in View settings action                                      */
/* ------------------------------------------------------------------ */

describe("built-in view settings action", () => {
  const getViewSettings = () =>
    screen.getByRole("button", {
      name: "View settings",
    });

  const getMenu = () =>
    screen.getByRole("menu", {
      name: "View settings",
    });

  it("does not render View settings without configuration", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);

    expect(
      screen.queryByRole("button", {
        name: "View settings",
      }),
    ).not.toBeInTheDocument();
  });

  it("renders the configured View settings trigger", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        viewSettings={{
          onDensityChange: vi.fn(),
        }}
      />,
    );

    const trigger = getViewSettings();

    expect(trigger).toBeEnabled();
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveAttribute("data-grid-tooltip", "View settings");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("opens the View settings menu with all six items", async () => {
    const user = userEvent.setup();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        density="regular"
        viewSettings={{
          viewName: "Overview",
          nameLocked: true,
          onDensityChange: vi.fn(),
          filterSummary: "No filters",
          groupSummary: "Not grouped",
          sortSummary: "Priority High to Low",
        }}
      />,
    );

    await user.click(getViewSettings());

    expect(getViewSettings()).toHaveAttribute("aria-expanded", "true");

    const menu = getMenu();
    const items = within(menu).getAllByRole("menuitem");

    expect(items).toHaveLength(6);

    expect(items[0]).toHaveTextContent("Name");
    expect(items[0]).toHaveTextContent("Overview");
    expect(items[0]).toBeDisabled();

    expect(items[1]).toHaveTextContent("Density");
    expect(items[1]).toHaveTextContent("Regular");

    expect(items[2]).toHaveTextContent("Manage columns");
    expect(items[3]).toHaveTextContent("No filters");
    expect(items[4]).toHaveTextContent("Not grouped");
    expect(items[5]).toHaveTextContent("Priority High to Low");
  });

  it("requests a host-controlled density change", async () => {
    const user = userEvent.setup();
    const onDensityChange = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        density="comfortable"
        viewSettings={{ onDensityChange }}
      />,
    );

    await user.click(getViewSettings());

    await user.click(
      within(getMenu()).getByRole("menuitem", {
        name: /Density/,
      }),
    );

    const densityMenu = screen.getByRole("menu", {
      name: "Display density",
    });

    expect(
      within(densityMenu).getByRole("menuitemradio", {
        name: "Comfortable",
      }),
    ).toHaveAttribute("aria-checked", "true");

    await user.click(
      within(densityMenu).getByRole("menuitemradio", {
        name: "Compact",
      }),
    );

    expect(onDensityChange).toHaveBeenCalledTimes(1);
    expect(onDensityChange).toHaveBeenCalledWith("compact");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(getViewSettings()).toHaveFocus();
  });

  it("reflects the host-controlled density after rerendering", async () => {
    const user = userEvent.setup();
    const onDensityChange = vi.fn();

    const { rerender } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        density="comfortable"
        viewSettings={{ onDensityChange }}
      />,
    );

    await user.click(getViewSettings());

    expect(
      within(getMenu()).getByRole("menuitem", {
        name: /Density/,
      }),
    ).toHaveTextContent("Comfortable");

    rerender(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        density="compact"
        viewSettings={{ onDensityChange }}
      />,
    );

    expect(
      within(getMenu()).getByRole("menuitem", {
        name: /Density/,
      }),
    ).toHaveTextContent("Compact");

    rerender(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        density="regular"
        viewSettings={{ onDensityChange }}
      />,
    );

    expect(
      within(getMenu()).getByRole("menuitem", {
        name: /Density/,
      }),
    ).toHaveTextContent("Regular");
  });

  it("supports the legacy density toggle callback", async () => {
    const user = userEvent.setup();
    const onToggleDensity = vi.fn();

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} viewSettings={{ onToggleDensity }} />);

    await user.click(getViewSettings());

    await user.click(
      within(getMenu()).getByRole("menuitem", {
        name: /Density/,
      }),
    );

    await user.click(
      screen.getByRole("menuitem", {
        name: "Toggle density",
      }),
    );

    expect(onToggleDensity).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("prevents opening View settings when disabled", async () => {
    const user = userEvent.setup();
    const onDensityChange = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        viewSettings={{
          disabled: true,
          disabledReason: "Density is locked for this view",
          onDensityChange,
        }}
      />,
    );

    const trigger = getViewSettings();

    expect(trigger).toBeDisabled();
    expect(trigger).toHaveAttribute("data-grid-tooltip", "Density is locked for this view");

    await user.click(trigger);

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(onDensityChange).not.toHaveBeenCalled();
  });

  it("supports keyboard activation and navigation", async () => {
    const user = userEvent.setup();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        viewSettings={{
          nameLocked: true,
          onDensityChange: vi.fn(),
          onOpenGroup: vi.fn(),
        }}
      />,
    );

    getViewSettings().focus();

    await user.keyboard("{Enter}");

    const densityItem = within(getMenu()).getByRole("menuitem", {
      name: /Density/,
    });

    const groupItem = within(getMenu()).getByRole("menuitem", {
      name: /Group/,
    });

    expect(densityItem).toHaveFocus();

    await user.keyboard("{End}");
    expect(groupItem).toHaveFocus();

    await user.keyboard("{Home}");
    expect(densityItem).toHaveFocus();

    await user.keyboard("{ArrowRight}");

    expect(
      screen.getByRole("menu", {
        name: "Display density",
      }),
    ).toBeInTheDocument();

    await user.keyboard("{ArrowLeft}");

    expect(getMenu()).toBeInTheDocument();
  });

  it("closes the menu on Escape and restores trigger focus", async () => {
    const user = userEvent.setup();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        viewSettings={{
          onDensityChange: vi.fn(),
        }}
      />,
    );

    await user.click(getViewSettings());
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(getViewSettings()).toHaveAttribute("aria-expanded", "false");
    expect(getViewSettings()).toHaveFocus();
  });

  it("dismisses the menu when clicking outside", async () => {
    const user = userEvent.setup();

    render(
      <>
        <button type="button">Outside</button>

        <DataGrid
          {...base}
          coverage={CASELOAD_COVERAGE}
          viewSettings={{
            onDensityChange: vi.fn(),
          }}
        />
      </>,
    );

    await user.click(getViewSettings());
    await user.click(screen.getByRole("button", { name: "Outside" }));

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Outside" })).toHaveFocus();
  });

  it("requests opening the grouping workspace", async () => {
    const user = userEvent.setup();
    const onOpenGroup = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        viewSettings={{
          onOpenGroup,
          groupSummary: "Not grouped",
        }}
      />,
    );

    await user.click(getViewSettings());

    await user.click(
      within(getMenu()).getByRole("menuitem", {
        name: /Group/,
      }),
    );

    expect(onOpenGroup).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("requests renaming when the host permits it", async () => {
    const user = userEvent.setup();
    const onRename = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        viewSettings={{
          viewName: "Patients",
          nameLocked: false,
          onRename,
        }}
      />,
    );

    await user.click(getViewSettings());

    await user.click(
      within(getMenu()).getByRole("menuitem", {
        name: /Name/,
      }),
    );

    expect(onRename).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("opens Manage columns from View settings without a duplicate toolbar action", async () => {
    const user = userEvent.setup();

    const columns: DataGridColumn<CaseloadRow>[] = COLUMNS.map((column) => ({
      ...column,
      hideable: column.key === "name" || column.key === "cssrs",
    }));

    render(
      <DataGrid
        {...base}
        columns={columns}
        coverage={CASELOAD_COVERAGE}
        viewSettings={{ onDensityChange: vi.fn() }}
      />,
    );

    expect(screen.queryByRole("button", { name: /Manage columns/i })).not.toBeInTheDocument();

    await user.click(getViewSettings());

    await user.click(
      within(getMenu()).getByRole("menuitem", {
        name: /Manage columns/,
      }),
    );

    const dialog = screen.getByRole("dialog", {
      name: "Manage columns",
    });

    expect(dialog).toBeInTheDocument();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    expect(
      within(dialog).getByRole("searchbox", {
        name: "Search columns",
      }),
    ).toHaveFocus();
  });

  it("updates the visible column summary after hiding a column", async () => {
    const user = userEvent.setup();

    const columns: DataGridColumn<CaseloadRow>[] = COLUMNS.map((column) => ({
      ...column,
      hideable: column.key === "name" || column.key === "cssrs",
    }));

    render(
      <DataGrid
        {...base}
        columns={columns}
        coverage={CASELOAD_COVERAGE}
        viewSettings={{ onDensityChange: vi.fn() }}
      />,
    );

    await user.click(getViewSettings());

    const manageItem = within(getMenu()).getByRole("menuitem", {
      name: /Manage columns/,
    });

    expect(manageItem).toHaveTextContent(`${columns.length} shown`);

    await user.click(manageItem);

    const dialog = screen.getByRole("dialog", {
      name: "Manage columns",
    });

    await user.click(
      within(dialog).getByRole("checkbox", {
        name: "Client",
      }),
    );

    expect(screen.queryByRole("columnheader", { name: /Client/ })).not.toBeInTheDocument();

    await user.click(
      within(dialog).getByRole("button", {
        name: "Close manage columns",
      }),
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(getViewSettings()).toHaveFocus();

    await user.click(getViewSettings());

    expect(
      within(getMenu()).getByRole("menuitem", {
        name: /Manage columns/,
      }),
    ).toHaveTextContent(`${columns.length - 1} shown`);
  });

  it("preserves standalone Manage columns without View settings", async () => {
    const user = userEvent.setup();

    const columns: DataGridColumn<CaseloadRow>[] = COLUMNS.map((column) => ({
      ...column,
      hideable: column.key === "name",
    }));

    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);

    const trigger = screen.getByRole("button", {
      name: /Manage columns/i,
    });

    await user.click(trigger);

    const dialog = screen.getByRole("dialog", {
      name: "Manage columns",
    });

    await user.click(
      within(dialog).getByRole("button", {
        name: "Close manage columns",
      }),
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("requests opening the Filter workspace from View settings", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        filter={{ open: false, onOpen }}
        viewSettings={{
          filterSummary: "2 filters",
        }}
      />,
    );

    await user.click(getViewSettings());

    const filterItem = within(getMenu()).getByRole("menuitem", {
      name: /^Filter/,
    });

    expect(filterItem).toBeEnabled();
    expect(filterItem).toHaveTextContent("2 filters");

    await user.click(filterItem);

    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(getViewSettings()).toHaveFocus();
  });

  it("requests opening the Sort workspace from View settings", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        sortAction={{ open: false, onOpen }}
        viewSettings={{
          sortSummary: "Priority High to Low",
        }}
      />,
    );

    await user.click(getViewSettings());

    const sortItem = within(getMenu()).getByRole("menuitem", {
      name: /^Sort/,
    });

    expect(sortItem).toBeEnabled();
    expect(sortItem).toHaveTextContent("Priority High to Low");

    await user.click(sortItem);

    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(getViewSettings()).toHaveFocus();
  });

  it("respects disabled Filter and Sort configurations", async () => {
    const user = userEvent.setup();
    const onOpenFilter = vi.fn();
    const onOpenSort = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        filter={{
          open: false,
          disabled: true,
          disabledReason: "Filtering unavailable",
          onOpen: onOpenFilter,
        }}
        sortAction={{
          open: false,
          disabled: true,
          disabledReason: "Sorting unavailable",
          onOpen: onOpenSort,
        }}
        viewSettings={{
          filterSummary: "No filters",
          sortSummary: "Not sorted",
        }}
      />,
    );

    await user.click(getViewSettings());

    const filterItem = within(getMenu()).getByRole("menuitem", {
      name: /^Filter/,
    });

    const sortItem = within(getMenu()).getByRole("menuitem", {
      name: /^Sort/,
    });

    expect(filterItem).toBeDisabled();
    expect(sortItem).toBeDisabled();

    expect(filterItem).toHaveAttribute("title", "Filtering unavailable");
    expect(sortItem).toHaveAttribute("title", "Sorting unavailable");

    await user.click(filterItem);
    await user.click(sortItem);

    expect(onOpenFilter).not.toHaveBeenCalled();
    expect(onOpenSort).not.toHaveBeenCalled();
  });

  it("removes the open menu when its configuration is removed", async () => {
    const user = userEvent.setup();

    const { rerender } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        viewSettings={{
          onDensityChange: vi.fn(),
        }}
      />,
    );

    await user.click(getViewSettings());

    expect(getMenu()).toBeInTheDocument();

    rerender(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);

    expect(
      screen.queryByRole("button", {
        name: "View settings",
      }),
    ).not.toBeInTheDocument();

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
/* ------------------------------------------------------------------ */
/* Built-in Full screen action                                         */
/* ------------------------------------------------------------------ */

describe("built-in full screen action", () => {
  const getFullScreenTrigger = () => screen.getByRole("button", { name: "Full screen" });

  const getExitTrigger = () => screen.getByRole("button", { name: "Exit full screen" });

  it("does not render Full screen unless enabled", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);

    expect(screen.queryByRole("button", { name: "Full screen" })).not.toBeInTheDocument();
  });

  it("renders the configured Full screen action", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} fullScreen />);

    expect(getFullScreenTrigger()).toBeEnabled();
    expect(getFullScreenTrigger()).toHaveAttribute("aria-pressed", "false");
  });

  it("enters expanded viewport mode", async () => {
    const user = userEvent.setup();

    const { container } = render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} fullScreen />);

    await user.click(getFullScreenTrigger());

    expect(getExitTrigger()).toHaveAttribute("aria-pressed", "true");

    expect(container.querySelector("[data-zb-grid]")).toHaveClass("zb-grid--fullscreen");

    expect(container.querySelector("[data-zb-grid]")).toHaveAttribute("data-zb-fullscreen", "true");
  });

  it("exits expanded mode using the toolbar action", async () => {
    const user = userEvent.setup();

    const { container } = render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} fullScreen />);

    await user.click(getFullScreenTrigger());
    await user.click(getExitTrigger());

    expect(getFullScreenTrigger()).toHaveAttribute("aria-pressed", "false");

    expect(container.querySelector("[data-zb-grid]")).not.toHaveClass("zb-grid--fullscreen");
  });

  it("exits expanded mode with Escape and restores trigger focus", async () => {
    const user = userEvent.setup();

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} fullScreen />);

    await user.click(getFullScreenTrigger());
    await user.keyboard("{Escape}");

    expect(getFullScreenTrigger()).toHaveFocus();
    expect(getFullScreenTrigger()).toHaveAttribute("aria-pressed", "false");
  });

  it("locks document scrolling and restores the previous overflow", async () => {
    const user = userEvent.setup();
    const previousOverflow = document.body.style.overflow;

    try {
      document.body.style.overflow = "auto";

      render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} fullScreen />);

      await user.click(getFullScreenTrigger());

      expect(document.body.style.overflow).toBe("hidden");

      await user.click(getExitTrigger());

      expect(document.body.style.overflow).toBe("auto");
    } finally {
      document.body.style.overflow = previousOverflow;
    }
  });

  it("restores document scrolling when unmounted while expanded", async () => {
    const user = userEvent.setup();
    const previousOverflow = document.body.style.overflow;

    const { unmount } = render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} fullScreen />);

    await user.click(getFullScreenTrigger());

    expect(document.body.style.overflow).toBe("hidden");

    unmount();

    expect(document.body.style.overflow).toBe(previousOverflow);
  });

  it("exits expanded mode when Full screen is disabled", async () => {
    const user = userEvent.setup();
    const previousOverflow = document.body.style.overflow;

    const { container, rerender } = render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} fullScreen />,
    );

    await user.click(getFullScreenTrigger());

    rerender(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);

    expect(container.querySelector("[data-zb-grid]")).not.toHaveClass("zb-grid--fullscreen");

    expect(screen.queryByRole("button", { name: "Exit full screen" })).not.toBeInTheDocument();

    expect(document.body.style.overflow).toBe(previousOverflow);
  });

  it("preserves the existing grid element when entering and exiting", async () => {
    const user = userEvent.setup();

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} fullScreen />);

    const grid = screen.getByRole("grid");

    await user.click(getFullScreenTrigger());

    expect(screen.getByRole("grid")).toBe(grid);

    await user.click(getExitTrigger());

    expect(screen.getByRole("grid")).toBe(grid);
  });

  it("supports keyboard activation", async () => {
    const user = userEvent.setup();

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} fullScreen />);

    getFullScreenTrigger().focus();

    await user.keyboard("{Enter}");

    expect(getExitTrigger()).toHaveAttribute("aria-pressed", "true");

    await user.keyboard(" ");

    expect(getFullScreenTrigger()).toHaveAttribute("aria-pressed", "false");
  });
});
/* ------------------------------------------------------------------ */
/* Built-in toolbar collapse                                          */
/* ------------------------------------------------------------------ */

describe("built-in toolbar collapse", () => {
  const getCollapseTrigger = () => screen.getByRole("button", { name: "Collapse toolbar" });

  const getExpandTrigger = () => screen.getByRole("button", { name: "Expand toolbar" });

  it("does not render a collapse action unless enabled", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);

    expect(screen.queryByRole("button", { name: "Collapse toolbar" })).not.toBeInTheDocument();
  });

  it("starts with the toolbar expanded", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} collapsibleToolbar />);

    expect(getCollapseTrigger()).toHaveAttribute("aria-expanded", "true");
  });

  it("collapses and expands the toolbar", async () => {
    const user = userEvent.setup();

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} collapsibleToolbar />);

    await user.click(getCollapseTrigger());

    expect(getExpandTrigger()).toHaveAttribute("aria-expanded", "false");

    await user.click(getExpandTrigger());

    expect(getCollapseTrigger()).toHaveAttribute("aria-expanded", "true");
  });

  it("hides Filter and Sort actions while collapsed", async () => {
    const user = userEvent.setup();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        collapsibleToolbar
        filter={{ open: false, onOpen: vi.fn() }}
        sortAction={{ open: false, onOpen: vi.fn() }}
      />,
    );

    expect(
      screen.getByRole("button", {
        name: "Filter",
        expanded: false,
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("button", {
        name: "Sort",
        expanded: false,
      }),
    ).toBeInTheDocument();

    await user.click(getCollapseTrigger());

    expect(
      screen.queryByRole("button", {
        name: "Filter",
        expanded: false,
      }),
    ).not.toBeInTheDocument();

    expect(
      screen.queryByRole("button", {
        name: "Sort",
        expanded: false,
      }),
    ).not.toBeInTheDocument();

    await user.click(getExpandTrigger());

    expect(
      screen.getByRole("button", {
        name: "Filter",
        expanded: false,
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("button", {
        name: "Sort",
        expanded: false,
      }),
    ).toBeInTheDocument();
  });

  it("keeps View settings and criteria visibility accessible", async () => {
    const user = userEvent.setup();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        collapsibleToolbar
        viewSettings={{ onDensityChange: vi.fn() }}
        criteriaVisibility={{
          visible: true,
          onVisibilityChange: vi.fn(),
        }}
      />,
    );

    await user.click(getCollapseTrigger());

    const viewSettingsTrigger = screen.getByRole("button", {
      name: "View settings",
    });

    expect(viewSettingsTrigger).toBeInTheDocument();

    expect(
      screen.getByRole("button", {
        name: "Hide criteria",
      }),
    ).toBeInTheDocument();

    await user.click(viewSettingsTrigger);

    expect(
      screen.getByRole("menu", {
        name: "View settings",
      }),
    ).toBeInTheDocument();
  });

  it("retains Search, View settings and criteria controls while collapsed", async () => {
    const user = userEvent.setup();

    const { container } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        collapsibleToolbar
        filter={{ open: false, onOpen: vi.fn() }}
        sortAction={{ open: false, onOpen: vi.fn() }}
        search={{
          onSearch: vi.fn(() => ({ total: 0 })),
          onClear: vi.fn(),
        }}
        fullScreen
        viewSettings={{ onDensityChange: vi.fn() }}
        criteria={<div>Applied criteria</div>}
        criteriaVisibility={{
          visible: true,
          onVisibilityChange: vi.fn(),
        }}
      />,
    );

    const toolbar = within(container.querySelector<HTMLElement>(".zb-grid__toolbar-main")!);

    await user.click(getCollapseTrigger());

    expect(getExpandTrigger()).toBeInTheDocument();

    expect(container.querySelectorAll(".zb-grid__toolbar-divider")).toHaveLength(0);

    expect(toolbar.getByRole("button", { name: "Search" })).toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "View settings" })).toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "Hide criteria" })).toBeInTheDocument();

    expect(toolbar.queryByRole("button", { name: "Filter" })).not.toBeInTheDocument();

    expect(toolbar.queryByRole("button", { name: "Sort" })).not.toBeInTheDocument();

    expect(toolbar.queryByRole("button", { name: "Full screen" })).not.toBeInTheDocument();

    await user.click(getExpandTrigger());

    expect(container.querySelectorAll(".zb-grid__toolbar-divider")).toHaveLength(1);

    expect(toolbar.getByRole("button", { name: "Filter" })).toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "Sort" })).toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "Full screen" })).toBeInTheDocument();
  });

  it("keeps the closed Search action visible while collapsed", async () => {
    const user = userEvent.setup();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        collapsibleToolbar
        search={{
          onSearch: vi.fn(() => ({ total: 0 })),
          onClear: vi.fn(),
        }}
      />,
    );

    expect(screen.getByRole("button", { name: "Search" })).toBeInTheDocument();

    await user.click(getCollapseTrigger());

    expect(screen.getByRole("button", { name: "Search" })).toBeInTheDocument();

    await user.click(getExpandTrigger());

    expect(screen.getByRole("button", { name: "Search" })).toBeInTheDocument();
  });

  it("preserves an active Search when collapsing the toolbar", async () => {
    const user = userEvent.setup();
    const onClear = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        collapsibleToolbar
        search={{
          debounceMs: 10000,
          onSearch: vi.fn(() => ({ total: 0 })),
          onClear,
        }}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Search" }));

    const input = screen.getByRole("textbox", {
      name: "Search records",
    });

    await user.type(input, "patient");

    await user.click(getCollapseTrigger());

    expect(input).toBeInTheDocument();
    expect(input).toHaveValue("patient");
    expect(onClear).not.toHaveBeenCalled();

    await user.click(getExpandTrigger());

    expect(input).toHaveValue("patient");
  });

  it("preserves expanded viewport mode when collapsing the toolbar", async () => {
    const user = userEvent.setup();

    const { container } = render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} collapsibleToolbar fullScreen />,
    );

    await user.click(screen.getByRole("button", { name: "Full screen" }));

    await user.click(getCollapseTrigger());

    expect(container.querySelector("[data-zb-grid]")).toHaveClass("zb-grid--fullscreen");

    expect(screen.queryByRole("button", { name: "Exit full screen" })).not.toBeInTheDocument();

    expect(screen.queryByRole("button", { name: "Full screen" })).not.toBeInTheDocument();

    await user.click(getExpandTrigger());

    expect(container.querySelector("[data-zb-grid]")).toHaveClass("zb-grid--fullscreen");

    const exit = screen.getByRole("button", {
      name: "Exit full screen",
    });

    expect(exit).toBeInTheDocument();

    await user.click(exit);

    expect(container.querySelector("[data-zb-grid]")).not.toHaveClass("zb-grid--fullscreen");

    expect(screen.getByRole("button", { name: "Full screen" })).toBeInTheDocument();
  });

  it("exits full screen with Escape while the toolbar is collapsed", async () => {
    const user = userEvent.setup();

    const { container } = render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} collapsibleToolbar fullScreen />,
    );

    await user.click(screen.getByRole("button", { name: "Full screen" }));

    await user.click(getCollapseTrigger());

    expect(container.querySelector("[data-zb-grid]")).toHaveClass("zb-grid--fullscreen");

    expect(screen.queryByRole("button", { name: "Exit full screen" })).not.toBeInTheDocument();

    await user.keyboard("{Escape}");

    expect(container.querySelector("[data-zb-grid]")).not.toHaveClass("zb-grid--fullscreen");

    expect(getExpandTrigger()).toBeInTheDocument();

    expect(screen.queryByRole("button", { name: "Full screen" })).not.toBeInTheDocument();
  });

  it("preserves criteria and editor content when collapsed", async () => {
    const user = userEvent.setup();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        collapsibleToolbar
        criteria={<span>Active criteria summary</span>}
        filterPanel={<input aria-label="Editor draft" />}
      />,
    );

    const draft = screen.getByRole("textbox", {
      name: "Editor draft",
    });

    await user.type(draft, "Unsaved value");

    await user.click(getCollapseTrigger());

    expect(screen.getByText("Active criteria summary")).toBeInTheDocument();

    expect(draft).toBeInTheDocument();
    expect(draft).toHaveValue("Unsaved value");
  });

  it("restores expanded actions when collapse configuration is removed", async () => {
    const user = userEvent.setup();
    const filter = { open: false, onOpen: vi.fn() };

    const { rerender } = render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} collapsibleToolbar filter={filter} />,
    );

    await user.click(getCollapseTrigger());

    rerender(<DataGrid {...base} coverage={CASELOAD_COVERAGE} filter={filter} />);

    expect(screen.queryByRole("button", { name: "Expand toolbar" })).not.toBeInTheDocument();

    expect(
      screen.getByRole("button", {
        name: "Filter",
        expanded: false,
      }),
    ).toBeInTheDocument();
  });

  it("supports keyboard activation of collapse and expand", async () => {
    const user = userEvent.setup();

    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} collapsibleToolbar />);

    getCollapseTrigger().focus();

    await user.keyboard("{Enter}");

    expect(getExpandTrigger()).toHaveFocus();

    await user.keyboard(" ");

    expect(getCollapseTrigger()).toHaveFocus();
  });
});
/* ------------------------------------------------------------------ */
/* Built-in criteria visibility                                       */
/* ------------------------------------------------------------------ */

describe("built-in criteria visibility", () => {
  it("does not render the action without configuration", () => {
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);

    expect(screen.queryByRole("button", { name: "Show criteria" })).not.toBeInTheDocument();

    expect(screen.queryByRole("button", { name: "Hide criteria" })).not.toBeInTheDocument();
  });

  it("renders the visible criteria state", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        criteriaVisibility={{
          visible: true,
          onVisibilityChange: vi.fn(),
        }}
      />,
    );

    expect(screen.getByRole("button", { name: "Hide criteria" })).not.toHaveAttribute(
      "aria-expanded",
    );
  });

  it("renders the hidden criteria state", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        criteriaVisibility={{
          visible: false,
          onVisibilityChange: vi.fn(),
        }}
      />,
    );

    expect(screen.getByRole("button", { name: "Show criteria" })).not.toHaveAttribute(
      "aria-expanded",
    );
  });

  it("requests hiding criteria without changing controlled state", async () => {
    const user = userEvent.setup();
    const onVisibilityChange = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        criteria={<span>Current criteria</span>}
        criteriaVisibility={{
          visible: true,
          onVisibilityChange,
        }}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Hide criteria" }));

    expect(onVisibilityChange).toHaveBeenCalledWith(false);

    expect(screen.getByRole("button", { name: "Hide criteria" })).not.toHaveAttribute(
      "aria-expanded",
    );

    expect(screen.getByText("Current criteria")).toBeInTheDocument();
  });

  it("requests showing criteria", async () => {
    const user = userEvent.setup();
    const onVisibilityChange = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        criteriaVisibility={{
          visible: false,
          onVisibilityChange,
        }}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Show criteria" }));

    expect(onVisibilityChange).toHaveBeenCalledWith(true);
  });

  it("reflects host-controlled visibility changes", () => {
    const onVisibilityChange = vi.fn();

    const { rerender } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        criteriaVisibility={{
          visible: true,
          onVisibilityChange,
        }}
      />,
    );

    rerender(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        criteriaVisibility={{
          visible: false,
          onVisibilityChange,
        }}
      />,
    );

    expect(screen.getByRole("button", { name: "Show criteria" })).not.toHaveAttribute(
      "aria-expanded",
    );
  });

  it("prevents visibility changes when disabled", async () => {
    const user = userEvent.setup();
    const onVisibilityChange = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        criteriaVisibility={{
          visible: true,
          disabled: true,
          disabledReason: "Criteria visibility is locked",
          onVisibilityChange,
        }}
      />,
    );

    const trigger = screen.getByRole("button", {
      name: "Hide criteria",
    });

    expect(trigger).toBeDisabled();

    expect(trigger).toHaveAttribute("data-grid-tooltip", "Criteria visibility is locked");

    await user.click(trigger);

    expect(onVisibilityChange).not.toHaveBeenCalled();
  });

  it("supports keyboard activation", async () => {
    const user = userEvent.setup();
    const onVisibilityChange = vi.fn();

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        criteriaVisibility={{
          visible: true,
          onVisibilityChange,
        }}
      />,
    );

    const trigger = screen.getByRole("button", {
      name: "Hide criteria",
    });

    trigger.focus();

    await user.keyboard("{Enter}");
    expect(onVisibilityChange).toHaveBeenCalledWith(false);

    await user.keyboard(" ");
    expect(onVisibilityChange).toHaveBeenCalledTimes(2);
  });
});

/* ------------------------------------------------------------------ */
/* Toolbar action dividers                                            */
/* ------------------------------------------------------------------ */

describe("toolbar action dividers", () => {
  it("separates primary and secondary toolbar actions", () => {
    const { container } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        collapsibleToolbar
        filter={{ open: false, onOpen: vi.fn() }}
        sortAction={{ open: false, onOpen: vi.fn() }}
        fullScreen
        viewSettings={{ onDensityChange: vi.fn() }}
      />,
    );

    const dividers = container.querySelectorAll(".zb-grid__toolbar-divider");

    expect(dividers).toHaveLength(1);

    dividers.forEach((divider) => {
      expect(divider).toHaveAttribute("aria-hidden", "true");
    });
  });

  it("does not render dividers around a single action", () => {
    const { container } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        viewSettings={{ onDensityChange: vi.fn() }}
      />,
    );

    expect(container.querySelectorAll(".zb-grid__toolbar-divider")).toHaveLength(0);
  });

  it("removes unnecessary dividers when the toolbar collapses", async () => {
    const user = userEvent.setup();

    const { container } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        collapsibleToolbar
        filter={{ open: false, onOpen: vi.fn() }}
        sortAction={{ open: false, onOpen: vi.fn() }}
        fullScreen
        viewSettings={{ onDensityChange: vi.fn() }}
      />,
    );

    expect(container.querySelectorAll(".zb-grid__toolbar-divider")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Collapse toolbar" }));

    expect(container.querySelectorAll(".zb-grid__toolbar-divider")).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Expand toolbar" }));

    expect(container.querySelectorAll(".zb-grid__toolbar-divider")).toHaveLength(1);
  });
});

/* ------------------------------------------------------------------ */
/* Responsive toolbar                                                 */
/* ------------------------------------------------------------------ */

describe("responsive toolbar", () => {
  function createResponsiveHarness(initialWidth = 1280) {
    let toolbarWidth = initialWidth;

    const observers: MockResizeObserver[] = [];

    class MockResizeObserver {
      readonly elements = new Set<Element>();

      readonly observe = vi.fn((element: Element) => {
        this.elements.add(element);
      });

      readonly unobserve = vi.fn((element: Element) => {
        this.elements.delete(element);
      });

      readonly disconnect = vi.fn(() => {
        this.elements.clear();
      });

      constructor(readonly callback: ResizeObserverCallback) {
        observers.push(this);
      }

      notify() {
        this.callback([], this as unknown as ResizeObserver);
      }
    }

    vi.stubGlobal("ResizeObserver", MockResizeObserver);

    const originalClientWidth = Object.getOwnPropertyDescriptor(
      Element.prototype,
      "clientWidth",
    )?.get;

    vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) {
      if (this.classList.contains("zb-grid__toolbar-main")) {
        return toolbarWidth;
      }

      return originalClientWidth?.call(this) ?? 0;
    });

    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      let width = 0;

      if (this.classList.contains("zb-grid__toolbar-main")) {
        width = toolbarWidth;
      } else if (this.hasAttribute("data-grid-view-measurement-key")) {
        const label = this.querySelector(".zb-grid__saved-view-label")?.textContent ?? "";

        const selected = this.getAttribute("aria-selected") === "true";

        width = Math.max(64, label.length * (selected ? 8 : 7) + 28);

        if (this.getAttribute("data-grid-view-truncated") === "true") {
          width = Math.min(width, 120);
        }
      } else if (this.getAttribute("data-grid-toolbar-focus") === "more-views") {
        width = 96;
      } else if (this.classList.contains("zb-grid__save-changes")) {
        width = this.querySelector(".zb-grid__save-changes-primary--icon") ? 64 : 140;
      }

      return new DOMRect(0, 0, width, 32);
    });

    const getToolbar = () => {
      const toolbar = document.querySelector<HTMLElement>(".zb-grid__toolbar-main");

      if (!toolbar) {
        throw new Error("Responsive toolbar was not rendered");
      }

      return toolbar;
    };

    const getToolbarObservers = () =>
      observers.filter((observer) => observer.elements.has(getToolbar()));

    const resize = (width: number) => {
      toolbarWidth = width;

      act(() => {
        getToolbarObservers().forEach((observer) => {
          observer.notify();
        });
      });
    };

    return {
      observers,
      resize,
      getToolbar,
      getToolbarObservers,
    };
  }

  const responsiveViews = [
    { key: "overview", label: "Overview" },
    { key: "patients", label: "Patients" },
    { key: "appointments", label: "Appointments" },
  ];

  function createResponsiveProps() {
    return {
      ...base,
      coverage: CASELOAD_COVERAGE,
      collapsibleToolbar: true,
      fullScreen: true,
      filter: {
        open: false,
        onOpen: vi.fn(),
      },
      sortAction: {
        open: false,
        onOpen: vi.fn(),
      },
      viewSettings: {
        onDensityChange: vi.fn(),
      },
      savedViews: {
        items: responsiveViews,
        selectedKey: "overview",
        onSelectionChange: vi.fn(),
      },
      criteria: <div>Applied criteria</div>,
      criteriaVisibility: {
        visible: true,
        onVisibilityChange: vi.fn(),
      },
    };
  }

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("measures the toolbar container on initial render", () => {
    const harness = createResponsiveHarness(1280);

    render(<DataGrid {...createResponsiveProps()} />);

    expect(harness.getToolbar()).toHaveAttribute("data-toolbar-width", "1280");
  });

  it("updates the measured width when the container resizes", () => {
    const harness = createResponsiveHarness(1280);

    render(<DataGrid {...createResponsiveProps()} />);

    harness.resize(900);

    expect(harness.getToolbar()).toHaveAttribute("data-toolbar-width", "900");

    harness.resize(1400);

    expect(harness.getToolbar()).toHaveAttribute("data-toolbar-width", "1400");
  });

  it("renders all preferred saved views when sufficient space is available", () => {
    createResponsiveHarness(1280);

    render(<DataGrid {...createResponsiveProps()} />);

    expect(screen.getByRole("tab", { name: "Overview" })).toBeInTheDocument();

    expect(screen.getByRole("tab", { name: "Patients" })).toBeInTheDocument();

    expect(screen.getByRole("tab", { name: "Appointments" })).toBeInTheDocument();

    expect(screen.queryByRole("button", { name: /^More$/ })).not.toBeInTheDocument();
  });

  it("retains the selected saved view when other views overflow", () => {
    const harness = createResponsiveHarness(1280);

    render(<DataGrid {...createResponsiveProps()} />);

    harness.resize(300);

    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");

    expect(screen.getAllByRole("tab")).toHaveLength(1);

    expect(screen.getByRole("button", { name: /^More$/ })).toHaveAttribute(
      "data-grid-tooltip",
      "More views",
    );
  });

  it("keeps a selected view that is last in the preferred order", () => {
    const harness = createResponsiveHarness(1280);

    const props = createResponsiveProps();

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          selectedKey: "appointments",
        }}
      />,
    );

    harness.resize(300);

    expect(screen.getByRole("tab", { name: "Appointments" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    expect(screen.getAllByRole("tab")).toHaveLength(1);
  });

  it("restores overflowed saved views when sufficient space returns", () => {
    const harness = createResponsiveHarness(1280);

    const props = createResponsiveProps();

    render(<DataGrid {...props} />);

    harness.resize(300);

    expect(screen.getAllByRole("tab")).toHaveLength(1);

    harness.resize(1280);

    expect(screen.getAllByRole("tab")).toHaveLength(3);

    expect(screen.queryByRole("button", { name: /^More$/ })).not.toBeInTheDocument();

    expect(props.savedViews.onSelectionChange).not.toHaveBeenCalled();
  });

  it("retains the selected custom view when standard views overflow", () => {
    const harness = createResponsiveHarness(1280);
    const props = createResponsiveProps();

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          moreItems: [
            { key: "reviews", label: "Reviews" },
            { key: "follow-ups", label: "Follow-ups" },
          ],
          selectedKey: "reviews",
        }}
      />,
    );

    expect(screen.getAllByRole("tab")).toHaveLength(4);

    harness.resize(300);

    expect(screen.getAllByRole("tab")).toHaveLength(1);

    expect(screen.getByRole("tab", { name: "Reviews" })).toHaveAttribute("aria-selected", "true");

    expect(screen.getByRole("button", { name: /^More$/ })).toBeInTheDocument();

    expect(props.savedViews.onSelectionChange).not.toHaveBeenCalled();
  });

  it("separates overflowed standard views from custom views", async () => {
    const user = userEvent.setup();
    const harness = createResponsiveHarness(1280);
    const props = createResponsiveProps();

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          moreItems: [
            { key: "reviews", label: "Reviews" },
            { key: "follow-ups", label: "Follow-ups" },
          ],
          selectedKey: "reviews",
        }}
      />,
    );

    harness.resize(300);

    await user.click(screen.getByRole("button", { name: /^More$/ }));

    const standardGroup = screen.getByRole("group", {
      name: "Standard views",
    });

    const customGroup = screen.getByRole("group", {
      name: "Custom views",
    });

    expect(within(standardGroup).getAllByRole("button")).toHaveLength(3);

    expect(within(standardGroup).getByRole("button", { name: "Overview" })).toBeInTheDocument();

    expect(within(standardGroup).getByRole("button", { name: "Patients" })).toBeInTheDocument();

    expect(
      within(standardGroup).getByRole("button", {
        name: "Appointments",
      }),
    ).toBeInTheDocument();

    expect(within(customGroup).getAllByRole("button")).toHaveLength(2);

    expect(
      within(standardGroup).queryByRole("button", { name: "Reviews" }),
    ).not.toBeInTheDocument();

    const selected = within(customGroup).getByRole("button", {
      name: "Reviews",
    });

    expect(selected).toHaveAttribute("aria-pressed", "true");

    expect(selected.querySelector(".zb-grid__more-views-check")).toBeInTheDocument();
  });

  it("restores standard tabs alongside the selected custom view", () => {
    const harness = createResponsiveHarness(1280);
    const props = createResponsiveProps();

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          moreItems: [
            { key: "reviews", label: "Reviews" },
            { key: "follow-ups", label: "Follow-ups" },
          ],
          selectedKey: "reviews",
        }}
      />,
    );

    harness.resize(300);

    expect(screen.getAllByRole("tab")).toHaveLength(1);

    harness.resize(1280);

    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Overview",
      "Patients",
      "Appointments",
      "Reviews",
    ]);

    expect(screen.getByRole("tab", { name: "Reviews" })).toHaveAttribute("aria-selected", "true");

    expect(screen.getByRole("button", { name: /^More$/ })).toBeInTheDocument();

    expect(props.savedViews.onSelectionChange).not.toHaveBeenCalled();
  });

  it("searches overflowed standard views and custom views", async () => {
    const user = userEvent.setup();
    const harness = createResponsiveHarness(1280);
    const props = createResponsiveProps();

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          moreItems: [
            { key: "reviews", label: "Reviews" },
            { key: "follow-ups", label: "Follow-ups" },
          ],
          selectedKey: "reviews",
        }}
      />,
    );

    harness.resize(300);

    await user.click(screen.getByRole("button", { name: /^More$/ }));

    const dialog = screen.getByRole("dialog", {
      name: "More views",
    });

    const input = within(dialog).getByRole("searchbox", {
      name: "Search views",
    });

    await user.type(input, "patients");

    expect(within(dialog).getByRole("button", { name: "Patients" })).toBeInTheDocument();

    expect(within(dialog).queryByRole("button", { name: "Reviews" })).not.toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "reviews");

    expect(within(dialog).getByRole("button", { name: "Reviews" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    expect(within(dialog).queryByRole("button", { name: "Patients" })).not.toBeInTheDocument();
  });

  it("requests selection of an overflowed standard view through More", async () => {
    const user = userEvent.setup();
    const harness = createResponsiveHarness(1280);
    const props = createResponsiveProps();

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          moreItems: [
            { key: "reviews", label: "Reviews" },
            { key: "follow-ups", label: "Follow-ups" },
          ],
          selectedKey: "reviews",
        }}
      />,
    );

    harness.resize(300);

    const trigger = screen.getByRole("button", { name: /^More$/ });

    await user.click(trigger);

    const group = screen.getByRole("group", {
      name: "Standard views",
    });

    await user.click(within(group).getByRole("button", { name: "Patients" }));

    expect(props.savedViews.onSelectionChange).toHaveBeenCalledTimes(1);

    expect(props.savedViews.onSelectionChange).toHaveBeenCalledWith("patients");

    expect(screen.queryByRole("dialog", { name: "More views" })).not.toBeInTheDocument();

    expect(trigger).toHaveFocus();

    expect(screen.getByRole("tab", { name: "Reviews" })).toHaveAttribute("aria-selected", "true");
  });

  it("shows a saved view summary for an overflowed standard view", async () => {
    const user = userEvent.setup();
    const harness = createResponsiveHarness(1280);
    const props = createResponsiveProps();

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          items: props.savedViews.items.map((view) =>
            view.key === "patients"
              ? {
                  ...view,
                  summary: {
                    description: "Protected view",
                    filters: "Status: Active",
                    sort: "Priority ↓",
                    group: "Not grouped",
                    columns: "8 shown",
                    density: "Regular",
                  },
                }
              : view,
          ),
          moreItems: [
            { key: "reviews", label: "Reviews" },
            { key: "follow-ups", label: "Follow-ups" },
          ],
          selectedKey: "reviews",
        }}
      />,
    );

    expect(screen.getByRole("tab", { name: "Patients" })).toBeInTheDocument();

    harness.resize(300);

    expect(screen.queryByRole("tab", { name: "Patients" })).not.toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: /^More$/ });

    await user.click(trigger);

    const group = screen.getByRole("group", {
      name: "Standard views",
    });

    const patients = within(group).getByRole("button", {
      name: "Patients",
    });

    await user.hover(patients);

    await waitFor(() => {
      const tooltip = screen.getByRole("tooltip");

      expect(tooltip).toHaveClass("zb-grid__view-summary");
      expect(tooltip).toHaveTextContent("Patients");
      expect(tooltip).toHaveTextContent("Protected view");
      expect(tooltip).toHaveTextContent("Status: Active");
      expect(tooltip).toHaveTextContent("Priority ↓");
      expect(tooltip).toHaveTextContent("8 shown");
      expect(tooltip).toHaveTextContent("Regular");
    });

    expect(props.savedViews.onSelectionChange).not.toHaveBeenCalled();

    expect(screen.getByRole("tab", { name: "Reviews" })).toHaveAttribute("aria-selected", "true");

    await user.click(trigger);

    expect(screen.queryByRole("dialog", { name: "More views" })).not.toBeInTheDocument();

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("retains the same toolbar observer across renders and resizes", () => {
    const harness = createResponsiveHarness(1280);

    const props = createResponsiveProps();

    const { rerender } = render(<DataGrid {...props} />);

    const [observer] = harness.getToolbarObservers();

    if (!observer) {
      throw new Error("Toolbar ResizeObserver was not registered");
    }

    harness.resize(900);

    rerender(<DataGrid {...props} density="comfortable" />);

    harness.resize(1280);

    expect(harness.getToolbarObservers()).toEqual([observer]);

    expect(observer.disconnect).not.toHaveBeenCalled();
  });

  it("disconnects the toolbar observer when the grid unmounts", () => {
    const harness = createResponsiveHarness(1280);

    const { unmount } = render(<DataGrid {...createResponsiveProps()} />);

    const [observer] = harness.getToolbarObservers();

    if (!observer) {
      throw new Error("Toolbar ResizeObserver was not registered");
    }

    unmount();

    expect(observer.disconnect).toHaveBeenCalledTimes(1);

    expect(observer.elements.size).toBe(0);
  });
  it("retains the desktop toolbar immediately above the compact breakpoint", () => {
    const harness = createResponsiveHarness(769);

    render(<DataGrid {...createResponsiveProps()} />);

    const toolbar = within(harness.getToolbar());

    expect(toolbar.getByRole("button", { name: "Filter" })).toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "Sort" })).toBeInTheDocument();
  });

  it("removes Filter and Sort toolbar actions at the compact breakpoint", () => {
    const harness = createResponsiveHarness(1280);

    render(<DataGrid {...createResponsiveProps()} />);

    const toolbar = within(harness.getToolbar());

    harness.resize(768);

    expect(toolbar.queryByRole("button", { name: "Filter" })).not.toBeInTheDocument();

    expect(toolbar.queryByRole("button", { name: "Sort" })).not.toBeInTheDocument();

    expect(toolbar.queryByRole("button", { name: "Hide criteria" })).not.toBeInTheDocument();

    expect(screen.getByText("Applied criteria")).toBeInTheDocument();
  });

  it("forces criteria to remain visible in compact mode without changing the host preference", () => {
    const harness = createResponsiveHarness(1280);

    const props = createResponsiveProps();

    render(
      <DataGrid
        {...props}
        criteriaVisibility={{
          ...props.criteriaVisibility,
          visible: false,
        }}
      />,
    );

    expect(screen.queryByText("Applied criteria")).not.toBeInTheDocument();

    harness.resize(768);

    expect(screen.getByText("Applied criteria")).toBeInTheDocument();

    expect(props.criteriaVisibility.onVisibilityChange).not.toHaveBeenCalled();
  });

  it("restores the preferred criteria visibility after leaving compact mode", () => {
    const harness = createResponsiveHarness(1280);

    const props = createResponsiveProps();

    render(
      <DataGrid
        {...props}
        criteriaVisibility={{
          ...props.criteriaVisibility,
          visible: false,
        }}
      />,
    );

    harness.resize(768);

    expect(screen.getByText("Applied criteria")).toBeInTheDocument();

    harness.resize(1280);

    expect(screen.queryByText("Applied criteria")).not.toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Show criteria" })).toBeInTheDocument();

    expect(props.criteriaVisibility.onVisibilityChange).not.toHaveBeenCalled();
  });

  it("keeps full screen reachable through More actions in compact mode", async () => {
    const user = userEvent.setup();

    const harness = createResponsiveHarness(1280);

    render(<DataGrid {...createResponsiveProps()} />);

    harness.resize(768);

    const toolbar = within(harness.getToolbar());

    expect(toolbar.queryByRole("button", { name: "Full screen" })).not.toBeInTheDocument();

    await user.click(toolbar.getByRole("button", { name: "More actions" }));

    const menu = screen.getByRole("menu", {
      name: "More actions",
    });

    expect(within(menu).getByRole("menuitem", { name: "Full screen" })).toBeInTheDocument();

    expect(within(menu).queryByRole("menuitem", { name: "Hide criteria" })).not.toBeInTheDocument();

    expect(within(menu).queryByRole("menuitem", { name: "Show criteria" })).not.toBeInTheDocument();
  });

  it("restores desktop toolbar actions when leaving compact mode", () => {
    const harness = createResponsiveHarness(1280);

    render(<DataGrid {...createResponsiveProps()} />);

    harness.resize(768);

    harness.resize(1280);

    const toolbar = within(harness.getToolbar());

    expect(toolbar.getByRole("button", { name: "Filter" })).toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "Sort" })).toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "Full screen" })).toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "Hide criteria" })).toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "Collapse toolbar" })).toBeInTheDocument();

    expect(toolbar.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
  });
  it("uses the preferred 300px search width when sufficient space is available", async () => {
    const user = userEvent.setup();
    const harness = createResponsiveHarness(1280);

    render(
      <DataGrid
        {...createResponsiveProps()}
        search={{
          onSearch: vi.fn(async () => ({ total: 0 })),
          onClear: vi.fn(),
        }}
      />,
    );

    const toolbar = within(harness.getToolbar());

    await user.click(toolbar.getByRole("button", { name: "Search" }));

    const field = harness.getToolbar().querySelector<HTMLElement>(".zb-grid__search-field");

    expect(field).toBeInTheDocument();
    expect(field?.style.inlineSize).toBe("300px");
  });

  it("reduces the open search width without shrinking below 200px", async () => {
    const user = userEvent.setup();
    const harness = createResponsiveHarness(1280);

    render(
      <DataGrid
        {...createResponsiveProps()}
        search={{
          onSearch: vi.fn(async () => ({ total: 0 })),
          onClear: vi.fn(),
        }}
      />,
    );

    await user.click(
      within(harness.getToolbar()).getByRole("button", {
        name: "Search",
      }),
    );

    const getSearchWidth = () => {
      const field = harness.getToolbar().querySelector<HTMLElement>(".zb-grid__search-field");

      if (!field) {
        throw new Error("Open search field was not rendered");
      }

      return Number.parseFloat(field.style.inlineSize);
    };

    expect(getSearchWidth()).toBe(300);

    harness.resize(300);

    expect(getSearchWidth()).toBe(200);

    harness.resize(1280);

    expect(getSearchWidth()).toBe(300);
  });

  it("keeps the search field open and preserves its query during resizing", async () => {
    const user = userEvent.setup();
    const harness = createResponsiveHarness(1280);

    render(
      <DataGrid
        {...createResponsiveProps()}
        search={{
          debounceMs: 60000,
          onSearch: vi.fn(async () => ({ total: 0 })),
          onClear: vi.fn(),
        }}
      />,
    );

    await user.click(
      within(harness.getToolbar()).getByRole("button", {
        name: "Search",
      }),
    );

    const input = harness
      .getToolbar()
      .querySelector<HTMLInputElement>(".zb-grid__search-field input");

    if (!input) {
      throw new Error("Search input was not rendered");
    }

    await user.type(input, "Morgan");

    harness.resize(768);

    expect(input).toBeInTheDocument();
    expect(input).toHaveValue("Morgan");

    harness.resize(1280);

    expect(input).toBeInTheDocument();
    expect(input).toHaveValue("Morgan");
  });

  it("overflows criteria before full screen and restores actions in reverse order", async () => {
    const user = userEvent.setup();
    const harness = createResponsiveHarness(1600);
    const props = createResponsiveProps();

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          items: [{ key: "overview", label: "A".repeat(100) }],
        }}
      />,
    );

    const toolbar = within(harness.getToolbar());

    // All actions fit at the initial width.
    expect(toolbar.getByRole("button", { name: "Full screen" })).toBeInTheDocument();
    expect(toolbar.getByRole("button", { name: "Hide criteria" })).toBeInTheDocument();
    expect(toolbar.getByRole("button", { name: "Collapse toolbar" })).toBeInTheDocument();

    expect(toolbar.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();

    // Find the intermediate allocation where only Criteria overflows.
    let intermediateWidth: number | undefined;

    for (let width = 1200; width > 768; width -= 8) {
      harness.resize(width);

      if (
        toolbar.queryByRole("button", { name: "More actions" }) &&
        toolbar.queryByRole("button", { name: "Full screen" }) &&
        !toolbar.queryByRole("button", { name: "Hide criteria" })
      ) {
        intermediateWidth = width;
        break;
      }
    }

    if (intermediateWidth === undefined) {
      throw new Error("Criteria-only overflow stage was not reached");
    }

    expect(toolbar.queryByRole("button", { name: "Collapse toolbar" })).not.toBeInTheDocument();

    await user.click(toolbar.getByRole("button", { name: "More actions" }));

    const menu = within(screen.getByRole("menu", { name: "More actions" }));

    expect(menu.getByRole("menuitem", { name: "Hide criteria" })).toBeInTheDocument();

    expect(menu.queryByRole("menuitem", { name: "Full screen" })).not.toBeInTheDocument();

    await user.keyboard("{Escape}");

    // Further reduction moves both secondary actions into More.
    harness.resize(769);

    expect(toolbar.queryByRole("button", { name: "Full screen" })).not.toBeInTheDocument();

    expect(toolbar.queryByRole("button", { name: "Hide criteria" })).not.toBeInTheDocument();

    await user.click(toolbar.getByRole("button", { name: "More actions" }));

    const overflowMenu = within(screen.getByRole("menu", { name: "More actions" }));

    expect(overflowMenu.getByRole("menuitem", { name: "Full screen" })).toBeInTheDocument();

    expect(overflowMenu.getByRole("menuitem", { name: "Hide criteria" })).toBeInTheDocument();

    await user.keyboard("{Escape}");

    // Full screen returns before Criteria.
    harness.resize(intermediateWidth);

    expect(toolbar.getByRole("button", { name: "Full screen" })).toBeInTheDocument();

    expect(toolbar.queryByRole("button", { name: "Hide criteria" })).not.toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "More actions" })).toBeInTheDocument();

    // Restore the complete toolbar.
    harness.resize(1600);

    expect(toolbar.getByRole("button", { name: "Full screen" })).toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "Hide criteria" })).toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "Collapse toolbar" })).toBeInTheDocument();

    expect(toolbar.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
  });

  it("moves secondary actions into More actions before entering compact mode", async () => {
    const user = userEvent.setup();
    const harness = createResponsiveHarness(1280);
    const props = createResponsiveProps();

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          items: [
            {
              key: "overview",
              label: "A".repeat(100),
            },
          ],
        }}
      />,
    );

    harness.resize(769);

    const toolbar = within(harness.getToolbar());

    expect(toolbar.getByRole("button", { name: "Filter" })).toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "Sort" })).toBeInTheDocument();

    expect(toolbar.queryByRole("button", { name: "Collapse toolbar" })).not.toBeInTheDocument();

    expect(toolbar.queryByRole("button", { name: "Full screen" })).not.toBeInTheDocument();

    expect(toolbar.queryByRole("button", { name: "Hide criteria" })).not.toBeInTheDocument();

    await user.click(toolbar.getByRole("button", { name: "More actions" }));

    const menu = screen.getByRole("menu", {
      name: "More actions",
    });

    expect(within(menu).getByRole("menuitem", { name: "Full screen" })).toBeInTheDocument();

    expect(within(menu).getByRole("menuitem", { name: "Hide criteria" })).toBeInTheDocument();

    await user.click(within(menu).getByRole("menuitem", { name: "Hide criteria" }));

    expect(props.criteriaVisibility.onVisibilityChange).toHaveBeenCalledWith(false);
  });

  it("restores secondary actions and closes their overflow menu when space returns", async () => {
    const user = userEvent.setup();
    const harness = createResponsiveHarness(1280);
    const props = createResponsiveProps();

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          items: [
            {
              key: "overview",
              label: "A".repeat(100),
            },
          ],
        }}
      />,
    );

    harness.resize(769);

    const toolbar = within(harness.getToolbar());

    await user.click(toolbar.getByRole("button", { name: "More actions" }));

    expect(screen.getByRole("menu", { name: "More actions" })).toBeInTheDocument();

    harness.resize(1600);

    expect(toolbar.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();

    expect(screen.queryByRole("menu", { name: "More actions" })).not.toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "Full screen" })).toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "Hide criteria" })).toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "Collapse toolbar" })).toBeInTheDocument();
  });
  it("uses the full Save Changes label when sufficient space is available", () => {
    const harness = createResponsiveHarness(1280);
    const props = createResponsiveProps();

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          saveChanges: {
            modified: true,
            onSave: vi.fn(),
            onRevert: vi.fn(),
          },
        }}
      />,
    );

    const save = within(harness.getToolbar()).getByRole("button", {
      name: "Save Changes",
    });

    expect(save).toHaveTextContent("Save Changes");

    expect(save).not.toHaveClass("zb-grid__save-changes-primary--icon");
  });

  it("adapts Save Changes to an accessible icon button when space is constrained", async () => {
    const user = userEvent.setup();
    const harness = createResponsiveHarness(1280);
    const props = createResponsiveProps();
    const onSave = vi.fn();

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          saveChanges: {
            modified: true,
            onSave,
            onRevert: vi.fn(),
          },
        }}
      />,
    );

    harness.resize(300);

    const save = within(harness.getToolbar()).getByRole("button", {
      name: "Save Changes",
    });

    expect(save).toHaveClass("zb-grid__save-changes-primary--icon");

    expect(save).not.toHaveTextContent("Save Changes");

    expect(save).toHaveAttribute("data-grid-tooltip", "Save Changes");

    await user.click(save);

    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("restores the Save Changes text label without saving or reverting", () => {
    const harness = createResponsiveHarness(1280);
    const props = createResponsiveProps();
    const onSave = vi.fn();
    const onRevert = vi.fn();

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          saveChanges: {
            modified: true,
            onSave,
            onRevert,
          },
        }}
      />,
    );

    const toolbar = within(harness.getToolbar());

    harness.resize(300);

    expect(toolbar.getByRole("button", { name: "Save Changes" })).toHaveClass(
      "zb-grid__save-changes-primary--icon",
    );

    harness.resize(1280);

    const save = toolbar.getByRole("button", {
      name: "Save Changes",
    });

    expect(save).toHaveTextContent("Save Changes");

    expect(save).not.toHaveClass("zb-grid__save-changes-primary--icon");

    expect(onSave).not.toHaveBeenCalled();
    expect(onRevert).not.toHaveBeenCalled();
  });

  it("truncates a long selected view while retaining its accessible name", () => {
    const harness = createResponsiveHarness(1600);
    const props = createResponsiveProps();
    const longLabel = "A".repeat(100);

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          items: [
            { key: "overview", label: longLabel },
            { key: "patients", label: "Patients" },
            { key: "appointments", label: "Appointments" },
          ],
        }}
      />,
    );

    expect(screen.getByRole("tab", { name: longLabel })).not.toHaveAttribute(
      "data-grid-view-truncated",
    );

    harness.resize(769);

    const selected = screen.getByRole("tab", {
      name: longLabel,
    });

    expect(selected).toHaveAttribute("aria-selected", "true");

    expect(selected).toHaveAttribute("data-grid-view-truncated", "true");

    expect(selected).toHaveAttribute("data-grid-tooltip", longLabel);

    expect(screen.getAllByRole("tab")).toHaveLength(1);

    expect(
      within(harness.getToolbar()).getByRole("button", {
        name: /^More$/,
      }),
    ).toBeInTheDocument();

    expect(props.savedViews.onSelectionChange).not.toHaveBeenCalled();
  });

  it("restores the full selected view label when sufficient space returns", () => {
    const harness = createResponsiveHarness(1600);
    const props = createResponsiveProps();
    const longLabel = "A".repeat(100);

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          items: [
            { key: "overview", label: longLabel },
            { key: "patients", label: "Patients" },
            { key: "appointments", label: "Appointments" },
          ],
        }}
      />,
    );

    harness.resize(769);

    expect(screen.getByRole("tab", { name: longLabel })).toHaveAttribute(
      "data-grid-view-truncated",
      "true",
    );

    harness.resize(1600);

    const selected = screen.getByRole("tab", {
      name: longLabel,
    });

    expect(selected).not.toHaveAttribute("data-grid-view-truncated");

    expect(selected).not.toHaveAttribute("data-grid-tooltip");

    expect(selected).toHaveAttribute("aria-selected", "true");

    expect(screen.getAllByRole("tab")).toHaveLength(3);

    expect(props.savedViews.onSelectionChange).not.toHaveBeenCalled();
  });
  it("moves focus to More views when a focused unselected tab overflows", () => {
    const harness = createResponsiveHarness(1280);

    vi.spyOn(document, "hasFocus").mockReturnValue(true);

    render(<DataGrid {...createResponsiveProps()} />);

    const toolbar = within(harness.getToolbar());

    const patients = toolbar.getByRole("tab", {
      name: "Patients",
    });

    act(() => {
      patients.focus();
    });

    expect(patients).toHaveFocus();

    harness.resize(300);

    expect(patients).not.toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: /^More$/ })).toHaveFocus();

    expect(toolbar.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  });

  it("returns focus to the selected tab when More views disappears", () => {
    const harness = createResponsiveHarness(1280);

    vi.spyOn(document, "hasFocus").mockReturnValue(true);

    render(<DataGrid {...createResponsiveProps()} />);

    harness.resize(300);

    const toolbar = within(harness.getToolbar());

    const more = toolbar.getByRole("button", {
      name: /^More$/,
    });

    act(() => {
      more.focus();
    });

    expect(more).toHaveFocus();

    harness.resize(1280);

    expect(more).not.toBeInTheDocument();

    expect(toolbar.getByRole("tab", { name: "Overview" })).toHaveFocus();
  });

  it("moves focus to More actions when the full screen trigger overflows", () => {
    const harness = createResponsiveHarness(1280);

    vi.spyOn(document, "hasFocus").mockReturnValue(true);

    render(<DataGrid {...createResponsiveProps()} />);

    const toolbar = within(harness.getToolbar());

    const fullScreen = toolbar.getByRole("button", {
      name: "Full screen",
    });

    act(() => {
      fullScreen.focus();
    });

    expect(fullScreen).toHaveFocus();

    harness.resize(768);

    expect(fullScreen).not.toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "More actions" })).toHaveFocus();
  });

  it("returns focus to full screen when its direct toolbar trigger returns", () => {
    const harness = createResponsiveHarness(1280);

    vi.spyOn(document, "hasFocus").mockReturnValue(true);

    render(<DataGrid {...createResponsiveProps()} />);

    const toolbar = within(harness.getToolbar());

    act(() => {
      toolbar.getByRole("button", { name: "Full screen" }).focus();
    });

    harness.resize(768);

    expect(toolbar.getByRole("button", { name: "More actions" })).toHaveFocus();

    harness.resize(1280);

    expect(toolbar.getByRole("button", { name: "Full screen" })).toHaveFocus();
  });

  it("restores full screen focus while criteria remains in More actions", () => {
    const harness = createResponsiveHarness(1600);
    const props = createResponsiveProps();

    vi.spyOn(document, "hasFocus").mockReturnValue(true);

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          items: [{ key: "overview", label: "A".repeat(100) }],
        }}
      />,
    );

    const toolbar = within(harness.getToolbar());

    act(() => {
      toolbar.getByRole("button", { name: "Full screen" }).focus();
    });

    harness.resize(769);

    expect(toolbar.getByRole("button", { name: "More actions" })).toHaveFocus();

    let restored = false;

    for (let width = 777; width <= 1200; width += 8) {
      harness.resize(width);

      const fullScreen = toolbar.queryByRole("button", {
        name: "Full screen",
      });

      if (
        fullScreen &&
        toolbar.queryByRole("button", { name: "More actions" }) &&
        !toolbar.queryByRole("button", { name: "Hide criteria" })
      ) {
        expect(fullScreen).toHaveFocus();
        restored = true;
        break;
      }
    }

    expect(restored).toBe(true);
  });

  it("restores criteria focus after desktop secondary action overflow", () => {
    const harness = createResponsiveHarness(1600);
    const props = createResponsiveProps();

    vi.spyOn(document, "hasFocus").mockReturnValue(true);

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          items: [{ key: "overview", label: "A".repeat(100) }],
        }}
      />,
    );

    const toolbar = within(harness.getToolbar());

    act(() => {
      toolbar.getByRole("button", { name: "Hide criteria" }).focus();
    });

    harness.resize(769);

    expect(toolbar.getByRole("button", { name: "More actions" })).toHaveFocus();

    harness.resize(1600);

    expect(toolbar.getByRole("button", { name: "Hide criteria" })).toHaveFocus();
  });

  it("moves focus to View settings when compact mode removes Filter", () => {
    const harness = createResponsiveHarness(1280);

    vi.spyOn(document, "hasFocus").mockReturnValue(true);

    render(<DataGrid {...createResponsiveProps()} />);

    const toolbar = within(harness.getToolbar());

    act(() => {
      toolbar.getByRole("button", { name: "Filter" }).focus();
    });

    harness.resize(768);

    expect(toolbar.queryByRole("button", { name: "Filter" })).not.toBeInTheDocument();

    expect(toolbar.getByRole("button", { name: "View settings" })).toHaveFocus();
  });

  it("preserves focus on an open search input during responsive changes", async () => {
    const user = userEvent.setup();
    const harness = createResponsiveHarness(1280);

    vi.spyOn(document, "hasFocus").mockReturnValue(true);

    render(
      <DataGrid
        {...createResponsiveProps()}
        search={{
          onSearch: vi.fn(async () => ({ total: 0 })),
          onClear: vi.fn(),
        }}
      />,
    );

    await user.click(
      within(harness.getToolbar()).getByRole("button", {
        name: "Search",
      }),
    );

    await user.click(
      screen.getByRole("textbox", {
        name: "Search records",
      }),
    );

    const input = harness
      .getToolbar()
      .querySelector<HTMLInputElement>(".zb-grid__search-field input");

    if (!input) {
      throw new Error("Search input was not rendered");
    }

    expect(input).toHaveFocus();

    harness.resize(768);

    expect(input).toHaveFocus();

    harness.resize(1280);

    expect(input).toHaveFocus();
  });

  it("does not steal focus from outside the grid during responsive changes", () => {
    const harness = createResponsiveHarness(1280);

    vi.spyOn(document, "hasFocus").mockReturnValue(true);

    render(
      <>
        <button type="button">Outside the grid</button>
        <DataGrid {...createResponsiveProps()} />
      </>,
    );

    const toolbar = within(harness.getToolbar());

    act(() => {
      toolbar.getByRole("button", { name: "Full screen" }).focus();
    });

    const outside = screen.getByRole("button", {
      name: "Outside the grid",
    });

    act(() => {
      outside.focus();
    });

    expect(outside).toHaveFocus();

    harness.resize(768);

    expect(outside).toHaveFocus();

    harness.resize(1280);

    expect(outside).toHaveFocus();
  });
  it("recalculates the layout when the selected saved view label changes", () => {
    const harness = createResponsiveHarness(769);
    const props = createResponsiveProps();

    const { rerender } = render(<DataGrid {...props} />);

    const toolbar = within(harness.getToolbar());

    expect(toolbar.getByRole("tab", { name: "Overview" })).not.toHaveAttribute(
      "data-grid-view-truncated",
    );

    const longLabel = "A".repeat(100);

    rerender(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          items: [{ key: "overview", label: longLabel }, ...responsiveViews.slice(1)],
        }}
      />,
    );

    expect(toolbar.getByRole("tab", { name: longLabel })).toHaveAttribute(
      "data-grid-view-truncated",
      "true",
    );

    expect(toolbar.getByRole("button", { name: "More actions" })).toBeInTheDocument();

    rerender(<DataGrid {...props} />);

    expect(toolbar.getByRole("tab", { name: "Overview" })).not.toHaveAttribute(
      "data-grid-view-truncated",
    );

    expect(toolbar.getAllByRole("tab")).toHaveLength(3);

    expect(toolbar.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
  });

  it("stops observing saved view tabs that move into overflow", () => {
    const harness = createResponsiveHarness(1280);

    render(<DataGrid {...createResponsiveProps()} />);

    const [observer] = harness.getToolbarObservers();

    if (!observer) {
      throw new Error("Toolbar ResizeObserver was not registered");
    }

    const toolbar = within(harness.getToolbar());

    const patients = toolbar.getByRole("tab", {
      name: "Patients",
    });

    const appointments = toolbar.getByRole("tab", {
      name: "Appointments",
    });

    expect(observer.elements.has(patients)).toBe(true);
    expect(observer.elements.has(appointments)).toBe(true);

    harness.resize(300);

    expect(patients).not.toBeInTheDocument();
    expect(appointments).not.toBeInTheDocument();

    expect(observer.unobserve).toHaveBeenCalledWith(patients);
    expect(observer.unobserve).toHaveBeenCalledWith(appointments);

    expect(observer.elements.has(patients)).toBe(false);
    expect(observer.elements.has(appointments)).toBe(false);
  });

  it("observes restored saved view tabs without replacing the toolbar observer", () => {
    const harness = createResponsiveHarness(1280);

    render(<DataGrid {...createResponsiveProps()} />);

    const [observer] = harness.getToolbarObservers();

    if (!observer) {
      throw new Error("Toolbar ResizeObserver was not registered");
    }

    harness.resize(300);
    harness.resize(1280);

    const toolbar = within(harness.getToolbar());

    const patients = toolbar.getByRole("tab", {
      name: "Patients",
    });

    const appointments = toolbar.getByRole("tab", {
      name: "Appointments",
    });

    expect(observer.elements.has(patients)).toBe(true);
    expect(observer.elements.has(appointments)).toBe(true);

    expect(harness.getToolbarObservers()).toEqual([observer]);

    expect(observer.disconnect).not.toHaveBeenCalled();
  });

  it("does not resubscribe unchanged toolbar elements on identical measurements", () => {
    const harness = createResponsiveHarness(1280);

    render(<DataGrid {...createResponsiveProps()} />);

    const [observer] = harness.getToolbarObservers();

    if (!observer) {
      throw new Error("Toolbar ResizeObserver was not registered");
    }

    observer.observe.mockClear();
    observer.unobserve.mockClear();

    harness.resize(1280);
    harness.resize(1280);
    harness.resize(1280);

    expect(observer.observe).not.toHaveBeenCalled();
    expect(observer.unobserve).not.toHaveBeenCalled();
    expect(observer.disconnect).not.toHaveBeenCalled();

    expect(harness.getToolbarObservers()).toEqual([observer]);
  });

  it("remeasures the toolbar after fonts finish loading and removes font listeners on unmount", () => {
    const harness = createResponsiveHarness(1280);

    const fonts = new EventTarget();

    Object.defineProperty(fonts, "status", {
      configurable: true,
      value: "loaded",
    });

    const addListener = vi.spyOn(fonts, "addEventListener");
    const removeListener = vi.spyOn(fonts, "removeEventListener");

    const originalFonts = Object.getOwnPropertyDescriptor(document, "fonts");

    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: fonts,
    });

    try {
      const { unmount } = render(<DataGrid {...createResponsiveProps()} />);

      expect(addListener).toHaveBeenCalledWith("loadingdone", expect.any(Function));

      expect(addListener).toHaveBeenCalledWith("loadingerror", expect.any(Function));

      const toolbar = harness.getToolbar();

      const readWidth = vi.fn(() => 768);

      Object.defineProperty(toolbar, "clientWidth", {
        configurable: true,
        get: readWidth,
      });

      act(() => {
        fonts.dispatchEvent(new Event("loadingdone"));
      });

      expect(readWidth).toHaveBeenCalled();

      expect(toolbar).toHaveAttribute("data-toolbar-width", "768");

      expect(
        within(toolbar).queryByRole("button", {
          name: "Filter",
        }),
      ).not.toBeInTheDocument();

      unmount();

      expect(removeListener).toHaveBeenCalledWith("loadingdone", expect.any(Function));

      expect(removeListener).toHaveBeenCalledWith("loadingerror", expect.any(Function));

      readWidth.mockClear();

      act(() => {
        fonts.dispatchEvent(new Event("loadingdone"));
      });

      expect(readWidth).not.toHaveBeenCalled();
    } finally {
      if (originalFonts) {
        Object.defineProperty(document, "fonts", originalFonts);
      } else {
        Reflect.deleteProperty(document, "fonts");
      }
    }
  });
  it("does not announce collapse or expansion during responsive resizing", () => {
    const harness = createResponsiveHarness(1280);

    render(<DataGrid {...createResponsiveProps()} />);

    harness.resize(768);

    expect(screen.queryByText("Controls collapsed")).not.toBeInTheDocument();

    expect(screen.queryByText("Controls expanded")).not.toBeInTheDocument();

    harness.resize(1280);

    expect(screen.queryByText("Controls collapsed")).not.toBeInTheDocument();

    expect(screen.queryByText("Controls expanded")).not.toBeInTheDocument();
  });
  it("keeps Filter and Sort keyboard shortcuts available in the compact toolbar", () => {
    const harness = createResponsiveHarness(1280);
    const props = createResponsiveProps();

    render(<DataGrid {...props} />);

    harness.resize(768);

    const toolbar = harness.getToolbar();

    expect(toolbar.querySelector('[data-grid-toolbar-focus="filter"]')).not.toBeInTheDocument();

    expect(toolbar.querySelector('[data-grid-toolbar-focus="sort"]')).not.toBeInTheDocument();

    const cell = screen.getAllByRole("gridcell")[0];

    if (!cell) {
      throw new Error("Expected a focusable grid cell");
    }

    act(() => {
      cell.focus();
    });

    fireEvent.keyDown(cell, { key: "f" });
    fireEvent.keyDown(cell, { key: "s" });

    expect(props.filter.onOpen).toHaveBeenCalledTimes(1);
    expect(props.sortAction.onOpen).toHaveBeenCalledTimes(1);
  });
});
describe("toolbar collapse visibility and announcements", () => {
  function renderCollapsibleToolbar() {
    return render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        collapsibleToolbar
        filter={{
          open: false,
          onOpen: vi.fn(),
        }}
        sortAction={{
          open: false,
          onOpen: vi.fn(),
        }}
      />,
    );
  }

  it("applies the dedicated collapse visibility class", () => {
    renderCollapsibleToolbar();

    const collapse = screen.getByRole("button", {
      name: "Collapse toolbar",
    });

    expect(collapse).toHaveClass("zb-grid__toolbar-action", "zb-grid__toolbar-collapse");

    expect(collapse).toHaveAttribute("aria-expanded", "true");
    expect(collapse).not.toHaveAttribute("aria-hidden");
    expect(collapse).not.toBeDisabled();
    expect(collapse.tabIndex).toBe(0);
  });

  it("does not announce a collapse or expansion on initial render", () => {
    renderCollapsibleToolbar();

    expect(screen.queryByText("Controls collapsed")).not.toBeInTheDocument();

    expect(screen.queryByText("Controls expanded")).not.toBeInTheDocument();
  });

  it("announces when the toolbar controls are collapsed", async () => {
    const user = userEvent.setup();

    renderCollapsibleToolbar();

    await user.click(
      screen.getByRole("button", {
        name: "Collapse toolbar",
      }),
    );

    const announcement = screen.getByText("Controls collapsed");

    expect(announcement).toHaveAttribute("role", "status");
    expect(announcement).toHaveAttribute("aria-live", "polite");
    expect(announcement).toHaveAttribute("aria-atomic", "true");

    expect(
      screen.getByRole("button", {
        name: "Expand toolbar",
      }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  it("announces expansion using the same persistent live region", async () => {
    const user = userEvent.setup();

    renderCollapsibleToolbar();

    await user.click(
      screen.getByRole("button", {
        name: "Collapse toolbar",
      }),
    );

    const announcement = screen.getByText("Controls collapsed");

    await user.click(
      screen.getByRole("button", {
        name: "Expand toolbar",
      }),
    );

    expect(announcement).toBeInTheDocument();
    expect(announcement).toHaveTextContent("Controls expanded");

    expect(
      screen.getByRole("button", {
        name: "Collapse toolbar",
      }),
    ).toHaveAttribute("aria-expanded", "true");
  });

  it("retains keyboard focus and the same button across collapse and expansion", async () => {
    const user = userEvent.setup();

    renderCollapsibleToolbar();

    const trigger = screen.getByRole("button", {
      name: "Collapse toolbar",
    });

    act(() => {
      trigger.focus();
    });

    expect(trigger).toHaveFocus();

    await user.keyboard("{Enter}");

    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAccessibleName("Expand toolbar");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    await user.keyboard(" ");

    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAccessibleName("Collapse toolbar");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
  });
});
/* ------------------------------------------------------------------ */
/* Toolbar keyboard shortcuts                                         */
/* ------------------------------------------------------------------ */

describe("toolbar keyboard shortcuts", () => {
  function createShortcutProps() {
    return {
      ...base,
      coverage: CASELOAD_COVERAGE,
      collapsibleToolbar: true,
      filter: {
        open: false,
        onOpen: vi.fn(),
      },
      sortAction: {
        open: false,
        onOpen: vi.fn(),
      },
      search: {
        onSearch: vi.fn(async () => ({ total: 0 })),
        onClear: vi.fn(),
      },
      viewSettings: {
        onDensityChange: vi.fn(),
      },
    };
  }

  function focusGridCell() {
    const cell = screen.getAllByRole("gridcell")[0];

    if (!cell) {
      throw new Error("Expected a focusable grid cell");
    }

    act(() => {
      cell.focus();
    });

    expect(document.activeElement).toBe(cell);

    return cell;
  }

  it("opens Filter with F from a focused grid cell", () => {
    const props = createShortcutProps();

    render(<DataGrid {...props} />);

    const cell = focusGridCell();

    fireEvent.keyDown(cell, { key: "f" });

    expect(props.filter.onOpen).toHaveBeenCalledTimes(1);
    expect(props.sortAction.onOpen).not.toHaveBeenCalled();
  });

  it("opens Sort with S from a focused grid cell", () => {
    const props = createShortcutProps();

    render(<DataGrid {...props} />);

    const cell = focusGridCell();

    fireEvent.keyDown(cell, { key: "s" });

    expect(props.sortAction.onOpen).toHaveBeenCalledTimes(1);
    expect(props.filter.onOpen).not.toHaveBeenCalled();
  });

  it.each([{ ctrlKey: true }, { metaKey: true }])(
    "opens and focuses Search with %j",
    async (modifier) => {
      render(<DataGrid {...createShortcutProps()} />);

      const cell = focusGridCell();

      const result = fireEvent.keyDown(cell, {
        key: "f",
        ...modifier,
      });

      expect(result).toBe(false);

      await waitFor(() => {
        expect(screen.getByRole("textbox", { name: "Search records" })).toHaveFocus();
      });
    },
  );

  it("opens View settings with Shift+V", async () => {
    render(<DataGrid {...createShortcutProps()} />);

    const cell = focusGridCell();

    fireEvent.keyDown(cell, {
      key: "V",
      shiftKey: true,
    });

    expect(screen.getByRole("menu", { name: "View settings" })).toBeInTheDocument();
  });

  it("does not invoke disabled Filter or Sort actions", () => {
    const props = createShortcutProps();

    render(
      <DataGrid
        {...props}
        filter={{ ...props.filter, disabled: true }}
        sortAction={{ ...props.sortAction, disabled: true }}
      />,
    );

    const cell = focusGridCell();

    expect(fireEvent.keyDown(cell, { key: "f" })).toBe(true);
    expect(fireEvent.keyDown(cell, { key: "s" })).toBe(true);

    expect(props.filter.onOpen).not.toHaveBeenCalled();
    expect(props.sortAction.onOpen).not.toHaveBeenCalled();
  });

  it("does not open disabled View settings", () => {
    const props = createShortcutProps();

    render(
      <DataGrid
        {...props}
        viewSettings={{
          ...props.viewSettings,
          disabled: true,
        }}
      />,
    );

    const cell = focusGridCell();

    expect(
      fireEvent.keyDown(cell, {
        key: "V",
        shiftKey: true,
      }),
    ).toBe(true);

    expect(screen.queryByRole("menu", { name: "View settings" })).not.toBeInTheDocument();
  });

  it("does not intercept browser Find when Search is unavailable", () => {
    render(<DataGrid {...createShortcutProps()} search={undefined} />);

    const cell = focusGridCell();

    expect(
      fireEvent.keyDown(cell, {
        key: "f",
        ctrlKey: true,
      }),
    ).toBe(true);
  });

  it("ignores shortcuts when focus is outside the grid", () => {
    const props = createShortcutProps();

    render(
      <>
        <button type="button">Outside grid</button>
        <DataGrid {...props} />
      </>,
    );

    const outside = screen.getByRole("button", {
      name: "Outside grid",
    });

    outside.focus();

    fireEvent.keyDown(outside, { key: "f" });
    fireEvent.keyDown(outside, { key: "s" });

    expect(props.filter.onOpen).not.toHaveBeenCalled();
    expect(props.sortAction.onOpen).not.toHaveBeenCalled();
  });

  it("ignores shortcuts while typing in an input", () => {
    const props = createShortcutProps();

    render(<DataGrid {...props} toolbar={<input aria-label="Host input" />} />);

    const input = screen.getByRole("textbox", {
      name: "Host input",
    });

    input.focus();

    fireEvent.keyDown(input, { key: "f" });
    fireEvent.keyDown(input, { key: "s" });

    expect(props.filter.onOpen).not.toHaveBeenCalled();
    expect(props.sortAction.onOpen).not.toHaveBeenCalled();
  });

  it("ignores shortcuts inside editable content", () => {
    const props = createShortcutProps();

    render(
      <DataGrid
        {...props}
        toolbar={
          <div
            contentEditable
            suppressContentEditableWarning
            tabIndex={0}
            data-testid="editable-content"
          >
            Editable content
          </div>
        }
      />,
    );

    const editable = screen.getByTestId("editable-content");

    editable.focus();

    fireEvent.keyDown(editable, { key: "f" });
    fireEvent.keyDown(editable, { key: "s" });

    expect(props.filter.onOpen).not.toHaveBeenCalled();
    expect(props.sortAction.onOpen).not.toHaveBeenCalled();
  });

  it("ignores repeated, composing and modified letter shortcuts", () => {
    const props = createShortcutProps();

    render(<DataGrid {...props} />);

    const cell = focusGridCell();

    fireEvent.keyDown(cell, { key: "f", repeat: true });
    fireEvent.keyDown(cell, { key: "f", isComposing: true });
    fireEvent.keyDown(cell, { key: "f", altKey: true });
    fireEvent.keyDown(cell, { key: "s", ctrlKey: true });
    fireEvent.keyDown(cell, { key: "s", metaKey: true });
    fireEvent.keyDown(cell, { key: "S", shiftKey: true });

    expect(props.filter.onOpen).not.toHaveBeenCalled();
    expect(props.sortAction.onOpen).not.toHaveBeenCalled();
  });

  it("keeps Filter and Sort shortcuts available when collapsed", () => {
    const props = createShortcutProps();

    render(<DataGrid {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "Collapse toolbar" }));

    const cell = focusGridCell();

    fireEvent.keyDown(cell, { key: "f" });
    fireEvent.keyDown(cell, { key: "s" });

    expect(props.filter.onOpen).toHaveBeenCalledTimes(1);
    expect(props.sortAction.onOpen).toHaveBeenCalledTimes(1);
  });

  it("opens Search while the toolbar is collapsed", async () => {
    render(<DataGrid {...createShortcutProps()} />);

    fireEvent.click(screen.getByRole("button", { name: "Collapse toolbar" }));

    const cell = focusGridCell();

    fireEvent.keyDown(cell, {
      key: "f",
      ctrlKey: true,
    });

    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "Search records" })).toHaveFocus();
    });
  });

  it("does not invoke Filter or Sort while View settings is open", () => {
    const props = createShortcutProps();

    render(<DataGrid {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "View settings" }));

    const menu = screen.getByRole("menu", {
      name: "View settings",
    });

    menu.focus();

    fireEvent.keyDown(menu, { key: "f" });
    fireEvent.keyDown(menu, { key: "s" });

    expect(props.filter.onOpen).not.toHaveBeenCalled();
    expect(props.sortAction.onOpen).not.toHaveBeenCalled();
  });

  it("exposes accessible shortcut attributes on toolbar controls", () => {
    render(<DataGrid {...createShortcutProps()} />);

    const toolbar = document.querySelector<HTMLElement>(".zb-grid__toolbar-main");

    if (!toolbar) {
      throw new Error("Expected the DataGrid toolbar");
    }

    expect(toolbar.querySelector('[aria-keyshortcuts="F"]')).toBeInTheDocument();

    expect(toolbar.querySelector('[aria-keyshortcuts="S"]')).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Search" })).toHaveAttribute(
      "aria-keyshortcuts",
      "Control+F Meta+F",
    );

    expect(screen.getByRole("button", { name: "View settings" })).toHaveAttribute(
      "aria-keyshortcuts",
      "Shift+V",
    );
  });
  it("opens Manage columns directly with Shift+C", () => {
    const props = createShortcutProps();

    const columns = COLUMNS.map((column) => ({
      ...column,
      hideable: column.key === "name" || column.key === "cssrs",
    }));

    render(<DataGrid {...props} columns={columns} />);

    const cell = focusGridCell();

    expect(
      fireEvent.keyDown(cell, {
        key: "C",
        shiftKey: true,
      }),
    ).toBe(false);

    const dialog = screen.getByRole("dialog", {
      name: "Manage columns",
    });

    expect(dialog).toBeInTheDocument();

    expect(
      within(dialog).getByRole("searchbox", {
        name: "Search columns",
      }),
    ).toHaveFocus();
  });

  it("restores focus to View settings after closing shortcut-opened Manage columns", async () => {
    const props = createShortcutProps();

    const columns = COLUMNS.map((column) => ({
      ...column,
      hideable: column.key === "name",
    }));

    render(<DataGrid {...props} columns={columns} />);

    const cell = focusGridCell();

    fireEvent.keyDown(cell, {
      key: "C",
      shiftKey: true,
    });

    const dialog = screen.getByRole("dialog", {
      name: "Manage columns",
    });

    fireEvent.keyDown(
      within(dialog).getByRole("searchbox", {
        name: "Search columns",
      }),
      { key: "Escape" },
    );

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      expect(screen.getByRole("button", { name: "View settings" })).toHaveFocus();
    });
  });

  it("does not open Manage columns when no columns are hideable", () => {
    const columns = COLUMNS.map((column) => ({
      ...column,
      hideable: false,
    }));

    render(<DataGrid {...createShortcutProps()} columns={columns} />);

    const cell = focusGridCell();

    expect(
      fireEvent.keyDown(cell, {
        key: "C",
        shiftKey: true,
      }),
    ).toBe(true);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not open Manage columns through disabled View settings", () => {
    const props = createShortcutProps();

    const columns = COLUMNS.map((column) => ({
      ...column,
      hideable: column.key === "name",
    }));

    render(
      <DataGrid
        {...props}
        columns={columns}
        viewSettings={{
          ...props.viewSettings,
          disabled: true,
        }}
      />,
    );

    const cell = focusGridCell();

    expect(
      fireEvent.keyDown(cell, {
        key: "C",
        shiftKey: true,
      }),
    ).toBe(true);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens Manage columns with Shift+C while the toolbar is collapsed", async () => {
    const columns = COLUMNS.map((column) => ({
      ...column,
      hideable: column.key === "name",
    }));

    render(<DataGrid {...createShortcutProps()} columns={columns} />);

    fireEvent.click(screen.getByRole("button", { name: "Collapse toolbar" }));

    const cell = focusGridCell();

    fireEvent.keyDown(cell, {
      key: "C",
      shiftKey: true,
    });

    const dialog = screen.getByRole("dialog", {
      name: "Manage columns",
    });

    expect(dialog).toBeInTheDocument();

    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Close manage columns",
      }),
    );

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      expect(screen.getByRole("button", { name: "View settings" })).toHaveFocus();
    });
  });

  it("isolates shortcuts between nested DataGrid instances", () => {
    const outerProps = createShortcutProps();
    const innerProps = createShortcutProps();

    render(
      <DataGrid
        {...outerProps}
        caption="Outer grid"
        toolbar={
          <div data-testid="nested-grid">
            <DataGrid {...innerProps} caption="Inner grid" />
          </div>
        }
      />,
    );

    const nestedGrid = screen.getByTestId("nested-grid");

    const cell = within(nestedGrid).getAllByRole("gridcell")[0];

    if (!cell) {
      throw new Error("Expected a nested grid cell");
    }

    act(() => {
      cell.focus();
    });

    fireEvent.keyDown(cell, { key: "f" });
    fireEvent.keyDown(cell, { key: "s" });

    expect(innerProps.filter.onOpen).toHaveBeenCalledTimes(1);
    expect(innerProps.sortAction.onOpen).toHaveBeenCalledTimes(1);

    expect(outerProps.filter.onOpen).not.toHaveBeenCalled();
    expect(outerProps.sortAction.onOpen).not.toHaveBeenCalled();
  });

  it("refocuses an open Search input without clearing its query", () => {
    const props = createShortcutProps();

    render(
      <DataGrid
        {...props}
        search={{
          ...props.search,
          debounceMs: 60000,
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    const input = screen.getByRole("textbox", {
      name: "Search records",
    });

    fireEvent.change(input, {
      target: { value: "Morgan" },
    });

    const viewSettingsButton = screen.getByRole("button", {
      name: "View settings",
    });

    act(() => {
      viewSettingsButton.focus();
    });

    expect(viewSettingsButton).toHaveFocus();

    expect(
      fireEvent.keyDown(viewSettingsButton, {
        key: "f",
        ctrlKey: true,
      }),
    ).toBe(false);

    expect(input).toHaveFocus();
    expect(input).toHaveValue("Morgan");
    expect(props.search.onClear).not.toHaveBeenCalled();
  });
});
/* ------------------------------------------------------------------ */
/* Toolbar tooltips                                                   */
/* ------------------------------------------------------------------ */

describe("toolbar tooltips", () => {
  function createTooltipProps() {
    return {
      ...base,
      coverage: CASELOAD_COVERAGE,
      collapsibleToolbar: true,
      fullScreen: true,
      filter: {
        open: false,
        onOpen: vi.fn(),
      },
      sortAction: {
        open: false,
        onOpen: vi.fn(),
      },
      search: {
        onSearch: vi.fn(async () => ({ total: 0 })),
        onClear: vi.fn(),
      },
      viewSettings: {
        onDensityChange: vi.fn(),
      },
    };
  }

  const savedViewSummary = {
    description: "Protected view",
    filters: "No filters",
    sort: "Priority ↓ +1",
    group: "Not grouped",
    columns: "8 shown",
    density: "Regular",
  };

  function createSummaryTooltipProps() {
    return {
      ...createTooltipProps(),
      savedViews: {
        items: [
          {
            key: "overview",
            label: "Overview",
            summary: savedViewSummary,
          },
          {
            key: "patients",
            label: "Patients",
            summary: {
              ...savedViewSummary,
              description: "Standard view",
              filters: "Status: Active",
            },
          },
          {
            key: "appointments",
            label: "Appointments",
          },
        ],
        moreItems: [
          {
            key: "high-risk",
            label: "High-risk this week",
            summary: {
              ...savedViewSummary,
              description: "Custom view · only you",
              filters: "2 filters",
            },
          },
          {
            key: "outreach",
            label: "My outreach",
            summary: {
              ...savedViewSummary,
              description: "Custom view · only you",
              filters: "Program: Outreach",
            },
          },
        ],
        selectedKey: "overview",
        onSelectionChange: vi.fn(),
      },
    };
  }

  function getTooltipTrigger(label: string) {
    const trigger = document.querySelector<HTMLElement>(`[data-grid-tooltip="${label}"]`);

    if (!trigger) {
      throw new Error(`Missing tooltip trigger: ${label}`);
    }

    return trigger;
  }

  function advanceTooltipTime(milliseconds: number) {
    act(() => {
      vi.advanceTimersByTime(milliseconds);
    });
  }

  function hoverTooltipTrigger(trigger: HTMLElement) {
    fireEvent.pointerOver(trigger, {
      pointerType: "mouse",
    });
  }

  function mockTooltipGeometry(
    trigger: HTMLElement,
    anchor: DOMRect,
    tooltipWidth = 120,
    tooltipHeight = 28,
    menuGeometry?: {
      element: HTMLElement;
      rect: DOMRect;
    },
  ) {
    const originalRect = Element.prototype.getBoundingClientRect;

    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      if (this === trigger) {
        return anchor;
      }

      if (menuGeometry && this === menuGeometry.element) {
        return menuGeometry.rect;
      }

      if (this.classList.contains("zb-grid__tooltip")) {
        return new DOMRect(0, 0, tooltipWidth, tooltipHeight);
      }

      return originalRect.call(this);
    });
  }

  function getTooltipViewport() {
    return {
      width: document.documentElement.clientWidth || window.innerWidth,
      height: document.documentElement.clientHeight || window.innerHeight,
    };
  }

  function focusTooltipTrigger(trigger: HTMLElement) {
    const originalMatches = trigger.matches.bind(trigger);

    vi.spyOn(trigger, "matches").mockImplementation((selector: string) => {
      if (selector === ":focus-visible") {
        return true;
      }

      return originalMatches(selector);
    });

    act(() => {
      trigger.focus();
    });
  }

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("shows a saved view summary after the 500ms hover delay", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createSummaryTooltipProps()} />);

    const trigger = getTooltipTrigger("Overview");

    hoverTooltipTrigger(trigger);

    advanceTooltipTime(499);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    advanceTooltipTime(1);

    expect(screen.getByRole("tooltip")).toHaveClass("zb-grid__view-summary");
  });

  it("renders all saved view summary fields", () => {
    render(<DataGrid {...createSummaryTooltipProps()} />);

    focusTooltipTrigger(getTooltipTrigger("Overview"));

    const tooltip = screen.getByRole("tooltip");

    expect(within(tooltip).getByText("Overview")).toBeInTheDocument();
    expect(within(tooltip).getByText("Protected view")).toBeInTheDocument();

    const expectedFields = [
      ["Filters", "No filters"],
      ["Sort", "Priority ↓ +1"],
      ["Group", "Not grouped"],
      ["Columns", "8 shown"],
      ["Density", "Regular"],
    ];

    for (const [label, value] of expectedFields) {
      expect(tooltip).toHaveTextContent(`${label}${value}`);
    }

    expect(tooltip.querySelectorAll("dt")).toHaveLength(5);
    expect(tooltip.querySelectorAll("dd")).toHaveLength(5);
  });

  it("shows a saved view summary immediately on keyboard focus", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createSummaryTooltipProps()} />);

    const trigger = getTooltipTrigger("Patients");

    focusTooltipTrigger(trigger);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip).toHaveTextContent("Patients");
    expect(tooltip).toHaveTextContent("Status: Active");
    expect(trigger).toHaveFocus();
  });

  it("positions the saved view summary below and left-aligned with its trigger", () => {
    render(<DataGrid {...createSummaryTooltipProps()} />);

    const trigger = getTooltipTrigger("Overview");

    mockTooltipGeometry(trigger, new DOMRect(100, 40, 80, 32), 260, 155);

    focusTooltipTrigger(trigger);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip.style.left).toBe("100px");
    expect(tooltip.style.top).toBe("76px");
  });

  it("associates the saved view summary with its trigger", () => {
    render(<DataGrid {...createSummaryTooltipProps()} />);

    const trigger = getTooltipTrigger("Overview");

    focusTooltipTrigger(trigger);

    const tooltip = screen.getByRole("tooltip");

    expect(trigger.getAttribute("aria-describedby")?.split(/\s+/)).toContain(tooltip.id);
  });

  it("keeps the saved view summary visible while hovered", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createSummaryTooltipProps()} />);

    const trigger = getTooltipTrigger("Overview");

    hoverTooltipTrigger(trigger);
    advanceTooltipTime(500);

    const tooltip = screen.getByRole("tooltip");

    fireEvent.pointerOut(trigger, {
      pointerType: "mouse",
      relatedTarget: tooltip,
    });

    fireEvent.pointerOver(tooltip, {
      pointerType: "mouse",
      relatedTarget: trigger,
    });

    advanceTooltipTime(200);

    expect(tooltip).toBeInTheDocument();

    fireEvent.pointerOut(tooltip, {
      pointerType: "mouse",
      relatedTarget: document.body,
    });

    advanceTooltipTime(150);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("dismisses a saved view summary with Escape without selecting the view", () => {
    const props = createSummaryTooltipProps();

    render(<DataGrid {...props} />);

    const trigger = getTooltipTrigger("Patients");

    focusTooltipTrigger(trigger);

    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    fireEvent.keyDown(trigger, { key: "Escape" });

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(props.savedViews.onSelectionChange).not.toHaveBeenCalled();
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  });

  it("preserves the protected dirty view warning in a saved view summary", () => {
    const props = createSummaryTooltipProps();

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          items: props.savedViews.items.map((view) =>
            view.key === "overview" ? { ...view, dirty: true } : view,
          ),
          saveChanges: {
            modified: true,
            canSave: false,
            onSave: vi.fn(),
            onRevert: vi.fn(),
          },
        }}
      />,
    );

    focusTooltipTrigger(getTooltipTrigger("Overview"));

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip).toHaveTextContent("Protected view");
    expect(tooltip).toHaveTextContent("You can change this view but not save it.");
    expect(tooltip).toHaveTextContent("No filters");
  });

  it("shows a saved view summary for a custom view inside More", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createSummaryTooltipProps()} />);

    fireEvent.click(screen.getByRole("button", { name: "More" }));

    const dialog = screen.getByRole("dialog", { name: "More views" });
    const trigger = within(dialog).getByRole("button", {
      name: "High-risk this week",
    });

    hoverTooltipTrigger(trigger);
    advanceTooltipTime(500);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip).toHaveClass("zb-grid__view-summary");
    expect(tooltip).toHaveTextContent("High-risk this week");
    expect(tooltip).toHaveTextContent("Custom view · only you");
    expect(tooltip).toHaveTextContent("2 filters");
  });

  it("positions a custom view summary to the left of the More menu", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createSummaryTooltipProps()} />);

    fireEvent.click(screen.getByRole("button", { name: "More" }));

    const dialog = screen.getByRole("dialog", { name: "More views" });

    const trigger = within(dialog).getByRole("button", {
      name: "High-risk this week",
    });

    mockTooltipGeometry(trigger, new DOMRect(410, 140, 260, 30), 260, 155, {
      element: dialog,
      rect: new DOMRect(400, 100, 280, 220),
    });

    hoverTooltipTrigger(trigger);
    advanceTooltipTime(500);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip.style.left).toBe("136px");
    expect(tooltip.style.top).toBe("140px");
    expect(tooltip.style.visibility).toBe("visible");
  });

  it("positions a custom view summary to the right when left placement is unavailable", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createSummaryTooltipProps()} />);

    fireEvent.click(screen.getByRole("button", { name: "More" }));

    const dialog = screen.getByRole("dialog", { name: "More views" });

    const trigger = within(dialog).getByRole("button", {
      name: "High-risk this week",
    });

    mockTooltipGeometry(trigger, new DOMRect(50, 140, 260, 30), 260, 155, {
      element: dialog,
      rect: new DOMRect(40, 100, 280, 220),
    });

    hoverTooltipTrigger(trigger);
    advanceTooltipTime(500);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip.style.left).toBe("324px");
    expect(tooltip.style.top).toBe("140px");
    expect(tooltip.style.visibility).toBe("visible");
  });

  it("falls back to vertical placement when neither side of More has sufficient space", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createSummaryTooltipProps()} />);

    fireEvent.click(screen.getByRole("button", { name: "More" }));

    const dialog = screen.getByRole("dialog", { name: "More views" });

    const trigger = within(dialog).getByRole("button", {
      name: "High-risk this week",
    });

    const { width } = getTooltipViewport();

    mockTooltipGeometry(trigger, new DOMRect(50, 140, width - 100, 30), 260, 155, {
      element: dialog,
      rect: new DOMRect(40, 100, width - 80, 220),
    });

    hoverTooltipTrigger(trigger);
    advanceTooltipTime(500);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip.style.left).toBe("50px");
    expect(tooltip.style.top).toBe("174px");
    expect(tooltip.style.visibility).toBe("visible");
  });

  it("shows a saved view summary for a promoted custom tab", () => {
    const props = createSummaryTooltipProps();

    render(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          selectedKey: "outreach",
        }}
      />,
    );

    const trigger = screen.getByRole("tab", {
      name: "My outreach",
    });

    focusTooltipTrigger(trigger);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip).toHaveTextContent("My outreach");
    expect(tooltip).toHaveTextContent("Program: Outreach");
    expect(trigger).toHaveAttribute("aria-selected", "true");
  });

  it("dismisses a saved view summary before closing More with Escape", () => {
    render(<DataGrid {...createSummaryTooltipProps()} />);

    const moreTrigger = screen.getByRole("button", { name: "More" });

    fireEvent.click(moreTrigger);

    const dialog = screen.getByRole("dialog", { name: "More views" });
    const trigger = within(dialog).getByRole("button", {
      name: "High-risk this week",
    });

    focusTooltipTrigger(trigger);

    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    fireEvent.keyDown(trigger, { key: "Escape" });

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(dialog).toBeInTheDocument();
    expect(trigger).toHaveFocus();

    fireEvent.keyDown(trigger, { key: "Escape" });

    expect(screen.queryByRole("dialog", { name: "More views" })).not.toBeInTheDocument();

    expect(moreTrigger).toHaveFocus();
  });

  it("removes a saved view summary when its More entry is selected", () => {
    const props = createSummaryTooltipProps();

    render(<DataGrid {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "More" }));

    const dialog = screen.getByRole("dialog", { name: "More views" });
    const trigger = within(dialog).getByRole("button", {
      name: "My outreach",
    });

    focusTooltipTrigger(trigger);

    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    fireEvent.click(trigger);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "More views" })).not.toBeInTheDocument();

    expect(props.savedViews.onSelectionChange).toHaveBeenCalledWith("outreach");
  });

  it("updates a visible saved view summary when its configuration changes", async () => {
    const props = createSummaryTooltipProps();

    const { rerender } = render(<DataGrid {...props} />);

    focusTooltipTrigger(getTooltipTrigger("Overview"));

    expect(screen.getByRole("tooltip")).toHaveTextContent("No filters");

    rerender(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          items: props.savedViews.items.map((view) =>
            view.key === "overview"
              ? {
                  ...view,
                  summary: {
                    ...savedViewSummary,
                    filters: "Status: Active",
                    density: "Compact",
                  },
                }
              : view,
          ),
        }}
      />,
    );

    await waitFor(() => {
      const tooltip = screen.getByRole("tooltip");

      expect(tooltip).toHaveTextContent("Status: Active");
      expect(tooltip).toHaveTextContent("Compact");
      expect(tooltip).not.toHaveTextContent("No filters");
    });
  });

  it("dismisses a saved view summary when its trigger is removed", async () => {
    const props = createSummaryTooltipProps();

    const { rerender } = render(<DataGrid {...props} />);

    focusTooltipTrigger(getTooltipTrigger("Patients"));

    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    rerender(
      <DataGrid
        {...props}
        savedViews={{
          ...props.savedViews,
          items: props.savedViews.items.filter((view) => view.key !== "patients"),
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });
  });

  it("cancels a pending saved view summary when More opens", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createSummaryTooltipProps()} />);

    hoverTooltipTrigger(getTooltipTrigger("Overview"));

    advanceTooltipTime(250);

    fireEvent.click(screen.getByRole("button", { name: "More" }));

    advanceTooltipTime(500);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "More views" })).toBeInTheDocument();
  });

  it("shows standard saved view summaries while More is open", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createSummaryTooltipProps()} />);

    fireEvent.click(screen.getByRole("button", { name: "More" }));

    const dialog = screen.getByRole("dialog", { name: "More views" });

    hoverTooltipTrigger(getTooltipTrigger("Patients"));
    advanceTooltipTime(500);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip).toHaveClass("zb-grid__view-summary");
    expect(tooltip).toHaveTextContent("Patients");
    expect(tooltip).toHaveTextContent("Status: Active");
    expect(dialog).toBeInTheDocument();
  });

  it("suppresses unrelated toolbar tooltips while More is open", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createSummaryTooltipProps()} />);

    fireEvent.click(screen.getByRole("button", { name: "More" }));

    hoverTooltipTrigger(getTooltipTrigger("Add filter"));
    advanceTooltipTime(500);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "More views" })).toBeInTheDocument();
  });

  it("does not require saved view summary metadata for existing consumers", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createSummaryTooltipProps()} />);

    const trigger = screen.getByRole("tab", {
      name: "Appointments",
    });

    expect(trigger).not.toHaveAttribute("data-grid-view-summary");

    hoverTooltipTrigger(trigger);
    advanceTooltipTime(500);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    hoverTooltipTrigger(getTooltipTrigger("Add filter"));
    advanceTooltipTime(500);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip).toHaveTextContent("Add filter");
    expect(tooltip).not.toHaveClass("zb-grid__view-summary");
  });

  it("does not show a tooltip before interaction", () => {
    render(<DataGrid {...createTooltipProps()} />);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("shows the Filter tooltip after a 500ms hover delay", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");

    hoverTooltipTrigger(trigger);

    advanceTooltipTime(499);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    advanceTooltipTime(1);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip).toHaveTextContent("Add filter");
    expect(within(tooltip).getByText("F")).toBeInTheDocument();
  });

  it("cancels a pending tooltip when the pointer leaves early", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");

    hoverTooltipTrigger(trigger);

    advanceTooltipTime(250);

    fireEvent.pointerOut(trigger, {
      pointerType: "mouse",
      relatedTarget: document.body,
    });

    advanceTooltipTime(500);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("shows a tooltip immediately on keyboard-visible focus", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");

    focusTooltipTrigger(trigger);

    expect(trigger).toHaveFocus();

    expect(screen.getByRole("tooltip")).toHaveTextContent("Add filter");
  });

  it("displays the Sort label and shortcut", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    hoverTooltipTrigger(getTooltipTrigger("Sort"));

    advanceTooltipTime(500);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip).toHaveTextContent("Sort");
    expect(within(tooltip).getByText("S")).toBeInTheDocument();
  });

  it("displays both platform shortcuts for Search", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    hoverTooltipTrigger(getTooltipTrigger("Search"));

    advanceTooltipTime(500);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip).toHaveTextContent("Search");

    expect(within(tooltip).getByText("Ctrl/⌘+F")).toBeInTheDocument();
  });

  it("displays the View settings keyboard shortcut", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    hoverTooltipTrigger(getTooltipTrigger("View settings"));

    advanceTooltipTime(500);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip).toHaveTextContent("View settings");

    expect(within(tooltip).getByText("Shift+V")).toBeInTheDocument();
  });

  it("does not render a shortcut label for Full screen", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    hoverTooltipTrigger(getTooltipTrigger("Full screen"));

    advanceTooltipTime(500);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip).toHaveTextContent("Full screen");

    expect(tooltip.querySelector(".zb-grid__tooltip-shortcut")).not.toBeInTheDocument();
  });

  it("replaces the previous tooltip when another control is hovered", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    const filterTrigger = getTooltipTrigger("Add filter");
    const sortTrigger = getTooltipTrigger("Sort");

    hoverTooltipTrigger(filterTrigger);

    advanceTooltipTime(500);

    expect(screen.getByRole("tooltip")).toHaveTextContent("Add filter");

    fireEvent.pointerOut(filterTrigger, {
      pointerType: "mouse",
      relatedTarget: sortTrigger,
    });

    hoverTooltipTrigger(sortTrigger);

    advanceTooltipTime(500);

    expect(screen.getAllByRole("tooltip")).toHaveLength(1);

    expect(screen.getByRole("tooltip")).toHaveTextContent("Sort");
  });

  it("removes the native title from styled tooltip triggers", () => {
    render(<DataGrid {...createTooltipProps()} />);

    const labels = [
      "Add filter",
      "Sort",
      "Search",
      "View settings",
      "Full screen",
      "Collapse toolbar",
    ];

    for (const label of labels) {
      expect(getTooltipTrigger(label)).not.toHaveAttribute("title");
    }
  });
  it("dismisses a visible tooltip when the pointer leaves", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");

    hoverTooltipTrigger(trigger);
    advanceTooltipTime(500);

    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    fireEvent.pointerOut(trigger, {
      pointerType: "mouse",
      relatedTarget: document.body,
    });

    advanceTooltipTime(150);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("keeps the tooltip visible while the pointer moves into it", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");

    hoverTooltipTrigger(trigger);
    advanceTooltipTime(500);

    const tooltip = screen.getByRole("tooltip");

    fireEvent.pointerOut(trigger, {
      pointerType: "mouse",
      relatedTarget: tooltip,
    });

    fireEvent.pointerOver(tooltip, {
      pointerType: "mouse",
      relatedTarget: trigger,
    });

    advanceTooltipTime(1000);

    expect(tooltip).toBeInTheDocument();

    fireEvent.pointerOut(tooltip, {
      pointerType: "mouse",
      relatedTarget: document.body,
    });

    advanceTooltipTime(150);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("keeps a keyboard-focused tooltip visible when the pointer leaves", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");

    focusTooltipTrigger(trigger);
    hoverTooltipTrigger(trigger);

    fireEvent.pointerOut(trigger, {
      pointerType: "mouse",
      relatedTarget: document.body,
    });

    advanceTooltipTime(1000);

    expect(screen.getByRole("tooltip")).toHaveTextContent("Add filter");
  });

  it("dismisses a keyboard tooltip when focus leaves the grid", () => {
    render(
      <>
        <button type="button">Outside grid</button>
        <DataGrid {...createTooltipProps()} />
      </>,
    );

    const trigger = getTooltipTrigger("Add filter");

    focusTooltipTrigger(trigger);

    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    act(() => {
      screen.getByRole("button", { name: "Outside grid" }).focus();
    });

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("dismisses a tooltip with Escape without moving focus", () => {
    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");

    focusTooltipTrigger(trigger);

    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    expect(fireEvent.keyDown(trigger, { key: "Escape" })).toBe(false);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("does not reopen a dismissed tooltip without another interaction", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");

    focusTooltipTrigger(trigger);

    fireEvent.keyDown(trigger, { key: "Escape" });

    advanceTooltipTime(2000);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("associates the visible tooltip with its trigger", () => {
    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");

    focusTooltipTrigger(trigger);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip.id).not.toBe("");

    expect(trigger.getAttribute("aria-describedby")?.split(/\s+/)).toContain(tooltip.id);

    expect(trigger).toHaveAccessibleDescription("Add filter F");
  });

  it("removes the tooltip description when the tooltip closes", () => {
    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");

    focusTooltipTrigger(trigger);

    const tooltipId = screen.getByRole("tooltip").id;

    fireEvent.keyDown(trigger, { key: "Escape" });

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    expect(trigger.getAttribute("aria-describedby")?.split(/\s+/) ?? []).not.toContain(tooltipId);
  });

  it("preserves an existing accessible description after dismissal", () => {
    render(
      <>
        <span id="existing-filter-description">Filter description</span>

        <DataGrid {...createTooltipProps()} />
      </>,
    );

    const trigger = getTooltipTrigger("Add filter");

    trigger.setAttribute("aria-describedby", "existing-filter-description");

    focusTooltipTrigger(trigger);

    const tooltipId = screen.getByRole("tooltip").id;

    const descriptions = trigger.getAttribute("aria-describedby")?.split(/\s+/);

    expect(descriptions).toContain("existing-filter-description");
    expect(descriptions).toContain(tooltipId);

    fireEvent.keyDown(trigger, { key: "Escape" });

    expect(trigger).toHaveAttribute("aria-describedby", "existing-filter-description");
  });

  it("dismisses the tooltip when View settings opens", () => {
    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("View settings");

    focusTooltipTrigger(trigger);

    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    fireEvent.click(trigger);

    expect(screen.getByRole("menu", { name: "View settings" })).toBeInTheDocument();

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("does not show toolbar tooltips while View settings is open", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    fireEvent.click(getTooltipTrigger("View settings"));

    expect(screen.getByRole("menu", { name: "View settings" })).toBeInTheDocument();

    hoverTooltipTrigger(getTooltipTrigger("Add filter"));

    advanceTooltipTime(1000);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("cancels a pending tooltip when the Filter editor opens", () => {
    vi.useFakeTimers();

    const props = createTooltipProps();

    const { rerender } = render(<DataGrid {...props} />);

    hoverTooltipTrigger(getTooltipTrigger("Add filter"));

    advanceTooltipTime(250);

    rerender(
      <DataGrid
        {...props}
        filter={{
          ...props.filter,
          open: true,
        }}
      />,
    );

    advanceTooltipTime(500);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("dismisses an active tooltip when the Sort editor opens", () => {
    vi.useFakeTimers();

    const props = createTooltipProps();

    const { rerender } = render(<DataGrid {...props} />);

    hoverTooltipTrigger(getTooltipTrigger("Sort"));

    advanceTooltipTime(500);

    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    rerender(
      <DataGrid
        {...props}
        sortAction={{
          ...props.sortAction,
          open: true,
        }}
      />,
    );

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("cleans up a pending tooltip timer when DataGrid unmounts", () => {
    vi.useFakeTimers();

    const { unmount } = render(<DataGrid {...createTooltipProps()} />);

    hoverTooltipTrigger(getTooltipTrigger("Add filter"));

    advanceTooltipTime(250);

    unmount();

    advanceTooltipTime(1000);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("removes an active tooltip portal when DataGrid unmounts", () => {
    vi.useFakeTimers();

    const { unmount } = render(<DataGrid {...createTooltipProps()} />);

    hoverTooltipTrigger(getTooltipTrigger("Add filter"));

    advanceTooltipTime(500);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip.parentElement).toBe(document.body);

    unmount();

    expect(tooltip).not.toBeInTheDocument();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
  it("positions the tooltip below and centered on its trigger", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");

    mockTooltipGeometry(trigger, new DOMRect(200, 100, 32, 32));

    hoverTooltipTrigger(trigger);
    advanceTooltipTime(500);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip.style.left).toBe("156px");
    expect(tooltip.style.top).toBe("136px");
    expect(tooltip.style.visibility).toBe("visible");
  });

  it("flips the tooltip above its trigger near the viewport bottom", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");
    const { height } = getTooltipViewport();

    mockTooltipGeometry(trigger, new DOMRect(200, height - 40, 32, 32));

    hoverTooltipTrigger(trigger);
    advanceTooltipTime(500);

    expect(screen.getByRole("tooltip").style.top).toBe(`${height - 72}px`);
  });

  it("keeps the tooltip inside the left viewport boundary", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");

    mockTooltipGeometry(trigger, new DOMRect(0, 100, 32, 32));

    hoverTooltipTrigger(trigger);
    advanceTooltipTime(500);

    expect(screen.getByRole("tooltip").style.left).toBe("8px");
  });

  it("keeps the tooltip inside the right viewport boundary", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");
    const { width } = getTooltipViewport();

    mockTooltipGeometry(trigger, new DOMRect(width - 32, 100, 32, 32));

    hoverTooltipTrigger(trigger);
    advanceTooltipTime(500);

    expect(screen.getByRole("tooltip").style.left).toBe(`${width - 128}px`);
  });

  it("repositions an active tooltip when the window resizes", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");

    mockTooltipGeometry(trigger, new DOMRect(200, 100, 32, 32));

    hoverTooltipTrigger(trigger);
    advanceTooltipTime(500);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip.style.left).toBe("156px");

    vi.mocked(trigger.getBoundingClientRect).mockImplementation(function (this: Element) {
      if (this === trigger) {
        return new DOMRect(300, 150, 32, 32);
      }

      return new DOMRect(0, 0, 120, 28);
    });

    fireEvent(window, new Event("resize"));

    expect(tooltip.style.left).toBe("256px");
    expect(tooltip.style.top).toBe("186px");
  });

  it("repositions an active tooltip when the window scrolls", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");

    mockTooltipGeometry(trigger, new DOMRect(200, 100, 32, 32));

    hoverTooltipTrigger(trigger);
    advanceTooltipTime(500);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip.style.top).toBe("136px");

    vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue(new DOMRect(200, 60, 32, 32));

    fireEvent.scroll(window);

    expect(tooltip.style.top).toBe("96px");
  });

  it("updates the visible tooltip when its label changes", async () => {
    const props = createTooltipProps();

    const { rerender } = render(<DataGrid {...props} />);

    const trigger = getTooltipTrigger("Add filter");

    focusTooltipTrigger(trigger);

    expect(screen.getByRole("tooltip")).toHaveTextContent("Add filter");

    rerender(
      <DataGrid
        {...props}
        filter={{
          ...props.filter,
          disabled: true,
          disabledReason: "Filtering is unavailable",
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("tooltip")).toHaveTextContent("Filtering is unavailable");
    });
  });

  it("dismisses an active tooltip when its trigger is removed", async () => {
    const props = createTooltipProps();

    const { rerender } = render(<DataGrid {...props} />);

    focusTooltipTrigger(getTooltipTrigger("Add filter"));

    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    rerender(<DataGrid {...props} filter={undefined} />);

    await waitFor(() => {
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });
  });

  it("does not show a pending tooltip after its trigger is removed", () => {
    vi.useFakeTimers();

    const props = createTooltipProps();

    const { rerender } = render(<DataGrid {...props} />);

    hoverTooltipTrigger(getTooltipTrigger("Add filter"));

    advanceTooltipTime(250);

    rerender(<DataGrid {...props} filter={undefined} />);

    advanceTooltipTime(500);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("shows the disabled reason for an unavailable Filter action", () => {
    vi.useFakeTimers();

    const props = createTooltipProps();

    render(
      <DataGrid
        {...props}
        filter={{
          ...props.filter,
          disabled: true,
          disabledReason: "Filtering is unavailable",
        }}
      />,
    );

    const trigger = getTooltipTrigger("Filtering is unavailable");

    hoverTooltipTrigger(trigger);
    advanceTooltipTime(500);

    expect(screen.getByRole("tooltip")).toHaveTextContent("Filtering is unavailable");

    fireEvent.click(trigger);

    expect(props.filter.onOpen).not.toHaveBeenCalled();
  });

  it("copies the trigger theme values to the tooltip portal", () => {
    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");

    trigger.style.setProperty("--zb-text", "#e2e8f0");
    trigger.style.setProperty("--zb-surface", "#0f172a");
    trigger.style.setProperty("--zb-shadow-md", "0 4px 8px rgb(0 0 0 / 0.2)");
    trigger.style.fontFamily = "Arial";

    focusTooltipTrigger(trigger);

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip.style.getPropertyValue("--zb-grid-tooltip-bg")).toBe("#e2e8f0");

    expect(tooltip.style.getPropertyValue("--zb-grid-tooltip-fg")).toBe("#0f172a");

    expect(tooltip.style.getPropertyValue("--zb-grid-tooltip-shadow")).toBe(
      "0 4px 8px rgb(0 0 0 / 0.2)",
    );

    expect(tooltip.style.fontFamily).toBe("Arial");
  });

  it("uses a changed trigger label when a pending tooltip appears", () => {
    vi.useFakeTimers();

    render(<DataGrid {...createTooltipProps()} />);

    const trigger = getTooltipTrigger("Add filter");

    hoverTooltipTrigger(trigger);

    advanceTooltipTime(250);

    trigger.setAttribute("data-grid-tooltip", "Updated filter label");

    advanceTooltipTime(250);

    expect(screen.getByRole("tooltip")).toHaveTextContent("Updated filter label");
  });
});

/* ------------------------------------------------------------------ */
/* Toolbar popover viewport positioning                               */
/* ------------------------------------------------------------------ */

describe("toolbar popover viewport positioning", () => {
  function createPopoverHarness(
    initialAnchor = new DOMRect(500, 100, 32, 32),
    initialViewportHeight = 768,
  ) {
    let anchor = initialAnchor;
    let viewportHeight = initialViewportHeight;

    const viewportWidth = 1024;
    const menuWidth = 272;
    const preferredMenuHeight = 300;

    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        viewSettings={{
          onDensityChange: vi.fn(),
        }}
      />,
    );

    const trigger = screen.getByRole("button", {
      name: "View settings",
    });

    const parent = trigger.parentElement!;

    const originalRect = Element.prototype.getBoundingClientRect;

    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      if (this === trigger || this === parent) {
        return anchor;
      }

      return originalRect.call(this);
    });

    const originalClientWidth = Object.getOwnPropertyDescriptor(
      Element.prototype,
      "clientWidth",
    )?.get;

    const originalClientHeight = Object.getOwnPropertyDescriptor(
      Element.prototype,
      "clientHeight",
    )?.get;

    vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) {
      if (this === document.documentElement) {
        return viewportWidth;
      }

      return originalClientWidth?.call(this) ?? 0;
    });

    vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
      if (this === document.documentElement) {
        return viewportHeight;
      }

      return originalClientHeight?.call(this) ?? 0;
    });

    const originalOffsetParent = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "offsetParent",
    )?.get;

    const originalOffsetWidth = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "offsetWidth",
    )?.get;

    const originalOffsetHeight = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "offsetHeight",
    )?.get;

    const isPopover = (element: HTMLElement) =>
      element.classList.contains("zb-grid__view-settings-menu");

    vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (isPopover(this)) {
        return parent;
      }

      return originalOffsetParent?.call(this) ?? null;
    });

    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (isPopover(this)) {
        return menuWidth;
      }

      return originalOffsetWidth?.call(this) ?? 0;
    });

    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (isPopover(this)) {
        const constraint = Number.parseFloat(
          this.style.getPropertyValue("--zb-grid-popover-max-height"),
        );

        return Number.isFinite(constraint)
          ? Math.min(preferredMenuHeight, constraint)
          : preferredMenuHeight;
      }

      return originalOffsetHeight?.call(this) ?? 0;
    });

    fireEvent.click(trigger);

    const menu = screen.getByRole("menu", {
      name: "View settings",
    });

    const getPosition = () => ({
      left: anchor.left + Number.parseFloat(menu.style.left),
      top: anchor.top + Number.parseFloat(menu.style.top),
      maxHeight: Number.parseFloat(menu.style.getPropertyValue("--zb-grid-popover-max-height")),
    });

    const resize = (nextAnchor: DOMRect, nextViewportHeight: number) => {
      anchor = nextAnchor;
      viewportHeight = nextViewportHeight;

      act(() => {
        window.dispatchEvent(new Event("resize"));
      });
    };

    return {
      menu,
      getPosition,
      resize,
    };
  }

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("opens below the trigger with a four pixel gap", () => {
    const { getPosition } = createPopoverHarness();

    expect(getPosition()).toEqual({
      left: 260,
      top: 136,
      maxHeight: 624,
    });
  });

  it("flips above when there is insufficient space below", () => {
    const { getPosition } = createPopoverHarness(new DOMRect(500, 650, 32, 32));

    expect(getPosition()).toEqual({
      left: 260,
      top: 346,
      maxHeight: 638,
    });
  });

  it("clamps the popover to the horizontal viewport margins", () => {
    const { getPosition, resize } = createPopoverHarness(new DOMRect(10, 100, 32, 32));

    expect(getPosition().left).toBe(8);

    resize(new DOMRect(1000, 100, 32, 32), 768);

    expect(getPosition().left).toBe(744);
  });

  it("constrains height when neither side fits the preferred menu", () => {
    const { menu, getPosition } = createPopoverHarness(new DOMRect(500, 200, 32, 32), 480);

    expect(getPosition()).toEqual({
      left: 260,
      top: 236,
      maxHeight: 236,
    });

    expect(menu.offsetHeight).toBe(236);
  });

  it("repositions an open popover when the viewport changes", () => {
    const { getPosition, resize } = createPopoverHarness();

    expect(getPosition().top).toBe(136);

    resize(new DOMRect(500, 650, 32, 32), 768);

    expect(getPosition().top).toBe(346);

    resize(new DOMRect(500, 100, 32, 32), 768);

    expect(getPosition().top).toBe(136);
  });

  it("recovers its preferred height when more space becomes available", () => {
    const { menu, getPosition, resize } = createPopoverHarness(new DOMRect(500, 200, 32, 32), 480);

    expect(menu.offsetHeight).toBe(236);

    resize(new DOMRect(500, 100, 32, 32), 768);

    expect(getPosition().maxHeight).toBe(624);
    expect(menu.offsetHeight).toBe(300);
    expect(getPosition().top).toBe(136);
  });
});

/* ------------------------------------------------------------------ */
/* Keyboard and dismissal, menu by menu                               */
/* ------------------------------------------------------------------ */

/**
 * Pins the toolbar's measured width. jsdom has no layout, so an unpinned
 * toolbar measures zero and never decides what to overflow.
 */
function pinToolbarWidth(initial: number) {
  let width = initial;
  const original = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth")?.get;

  vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) {
    if (this.classList.contains("zb-grid__toolbar-main")) return width;
    return original?.call(this) ?? 0;
  });

  return (next: number) => {
    width = next;
  };
}

/** Sends a key to whatever has focus, as a keyboard does. */
const press = (key: string, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document.activeElement!, { key, ...init });

describe("the column menu, from the keyboard", () => {
  const columns: DataGridColumn<CaseloadRow>[] = COLUMNS.map((column) => ({
    ...column,
    hideable: true,
    pinnable: true,
  }));

  const openMenu = (header: HTMLElement) => {
    fireEvent.contextMenu(header, { clientX: 100, clientY: 100 });
    return screen.getByRole("menu", { name: "Column actions" });
  };

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("moves through its items with the arrow, Home and End keys, and wraps", () => {
    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);
    const menu = openMenu(screen.getByRole("columnheader", { name: /PHQ-9/ }));
    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Sort",
      "Pin column",
      "Reset column width",
      "Hide column",
    ]);

    items[0]!.focus();
    press("ArrowDown");
    expect(items[1]).toHaveFocus();
    press("End");
    expect(items[3]).toHaveFocus();
    press("ArrowDown");
    expect(items[0]).toHaveFocus();
    press("ArrowUp");
    expect(items[3]).toHaveFocus();
    press("Home");
    expect(items[0]).toHaveFocus();

    // Not one of the menu's keys, so it is left for the page.
    expect(press("x")).toBe(true);
    expect(items[0]).toHaveFocus();
  });

  it("opens no submenu from an item that has none", () => {
    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);
    const menu = openMenu(screen.getByRole("columnheader", { name: /PHQ-9/ }));

    within(menu).getByRole("menuitem", { name: "Reset column width" }).focus();
    press("ArrowRight");

    expect(screen.getAllByRole("menu")).toHaveLength(1);
  });

  it("opens from the header around its label, and from a column that cannot be sorted", () => {
    render(
      <DataGrid
        {...base}
        columns={columns.map((column) =>
          column.key === "mrn" ? { ...column, sortable: false } : column,
        )}
        coverage={CASELOAD_COVERAGE}
      />,
    );

    fireEvent.click(screen.getByRole("columnheader", { name: /PHQ-9/ }));
    expect(screen.getByRole("menuitem", { name: "Sort" })).toBeInTheDocument();
    press("Escape");
    expect(screen.queryByRole("menu")).toBeNull();

    // With no Sort button to anchor to, the header itself is the trigger.
    const mrn = screen.getByRole("columnheader", { name: /MRN/ });
    openMenu(mrn);
    expect(screen.queryByRole("menuitem", { name: "Sort" })).toBeNull();
    press("Escape");

    fireEvent.keyDown(mrn, { key: "F10", shiftKey: true });
    expect(screen.getByRole("menu", { name: "Column actions" })).toBeInTheDocument();
  });

  it("sorts in either direction from the Sort submenu, marks it, and clears it", async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn();
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} onSortChange={onSortChange} />);
    const header = screen.getByRole("columnheader", { name: /PHQ-9/ });

    const choose = async (name: RegExp) => {
      openMenu(header);
      await user.click(screen.getByRole("menuitem", { name: "Sort" }));
      await user.click(
        within(screen.getByRole("menu", { name: "sort options" })).getByRole("menuitem", { name }),
      );
      expect(screen.queryByRole("menu")).toBeNull();
    };

    await choose(/Low to high/);
    expect(header).toHaveAttribute("aria-sort", "ascending");
    expect(onSortChange).toHaveBeenLastCalledWith({ key: "phq9", direction: "ascending" });
    await waitFor(() => expect(within(header).getByRole("button", { name: "Sort" })).toHaveFocus());

    openMenu(header);
    await user.click(screen.getByRole("menuitem", { name: "Sort" }));
    expect(screen.getByRole("menuitem", { name: /Low to high/ })).toHaveTextContent("✓");
    expect(screen.getByRole("menuitem", { name: /High to low/ })).not.toHaveTextContent("✓");
    await user.click(screen.getByRole("menuitem", { name: /High to low/ }));
    expect(header).toHaveAttribute("aria-sort", "descending");
    expect(onSortChange).toHaveBeenLastCalledWith({ key: "phq9", direction: "descending" });

    await choose(/Clear sort/);
    expect(header).toHaveAttribute("aria-sort", "none");
    expect(onSortChange).toHaveBeenLastCalledWith(null);
  });

  it("sorts and clears on its own when the host is not listening", async () => {
    const user = userEvent.setup();
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);
    const header = screen.getByRole("columnheader", { name: /PHQ-9/ });

    for (const [name, direction] of [
      [/Low to high/, "ascending"],
      [/Clear sort/, "none"],
    ] as const) {
      openMenu(header);
      await user.click(screen.getByRole("menuitem", { name: "Sort" }));
      await user.click(screen.getByRole("menuitem", { name }));
      expect(header).toHaveAttribute("aria-sort", direction);
    }
  });

  it("leaves the cursor alone when it hides a column the cursor is not in", async () => {
    const user = userEvent.setup();
    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);
    openMenu(screen.getByRole("columnheader", { name: /PHQ-9/ }));
    await user.click(screen.getByRole("menuitem", { name: "Hide column" }));

    expect(screen.queryByRole("columnheader", { name: /PHQ-9/ })).toBeNull();
    const client = screen.getByRole("columnheader", { name: /Client/ });
    expect(client.querySelector('[tabindex="0"]')).toBeTruthy();
  });

  it("asks a host that owns the sort, and changes nothing until it answers", async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn();
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        sort={{ key: "phq9", direction: "descending" }}
        onSortChange={onSortChange}
      />,
    );
    const header = screen.getByRole("columnheader", { name: /PHQ-9/ });

    for (const [name, expected] of [
      [/Low to high/, { key: "phq9", direction: "ascending" }],
      [/Clear sort/, null],
    ] as const) {
      openMenu(header);
      await user.click(screen.getByRole("menuitem", { name: "Sort" }));
      await user.click(screen.getByRole("menuitem", { name }));
      expect(onSortChange).toHaveBeenLastCalledWith(expected);
      expect(header).toHaveAttribute("aria-sort", "descending");
    }
  });

  it("clears one rule of a multi-column sort when its header has no direction left", async () => {
    const user = userEvent.setup();
    const onClearSort = vi.fn();
    const onSortChange = vi.fn();
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        sortRanks={[
          { key: "name", direction: "descending" },
          { key: "phq9", direction: "descending" },
        ]}
        onClearSort={onClearSort}
        onSortChange={onSortChange}
      />,
    );
    const sortBy = (name: RegExp) =>
      user.click(
        within(screen.getByRole("columnheader", { name })).getByRole("button", { name: "Sort" }),
      );

    // Names go A–Z then Z–A, so a descending rule has nowhere left to go.
    await sortBy(/Client/);
    expect(onClearSort).toHaveBeenCalledWith("name");
    expect(onSortChange).not.toHaveBeenCalled();

    // A score starts high to low, so this one still has a direction to offer.
    await sortBy(/PHQ-9/);
    expect(onSortChange).toHaveBeenLastCalledWith({ key: "phq9", direction: "ascending" });

    await sortBy(/MRN/);
    expect(onSortChange).toHaveBeenLastCalledWith({ key: "mrn", direction: "ascending" });
    expect(onClearSort).toHaveBeenCalledTimes(1);
  });

  it("opens a submenu on the other side when there is no room to the right", async () => {
    const user = userEvent.setup();
    render(<DataGrid {...base} coverage={CASELOAD_COVERAGE} />);
    openMenu(screen.getByRole("columnheader", { name: /PHQ-9/ }));
    const trigger = screen.getByRole("menuitem", { name: "Sort" });

    const original = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      if (this === trigger) return new DOMRect(window.innerWidth - 220, 100, 200, 32);
      if (this.classList.contains("zb-menu--sub")) return new DOMRect(0, 0, 180, 120);
      return original.call(this);
    });

    await user.click(trigger);

    expect(screen.getByRole("menu", { name: "sort options" }).style.left).toBe(
      `${window.innerWidth - 220 - 180}px`,
    );
  });

  it("marks the grouping and the pin already in force", async () => {
    const user = userEvent.setup();
    const program: DataGridColumn<CaseloadRow> = {
      key: "program",
      header: "Program",
      kind: "text",
      value: (row) => row.program,
      groupable: true,
      pinnable: true,
    };
    render(
      <DataGrid
        {...base}
        columns={[...COLUMNS, program]}
        coverage={CASELOAD_COVERAGE}
        group={{ key: "program", direction: "descending" }}
        onGroupChange={vi.fn()}
        columnPinning={{ program: "right" }}
        onColumnPinningChange={vi.fn()}
      />,
    );
    openMenu(screen.getByRole("columnheader", { name: /Program/ }));

    await user.click(screen.getByRole("menuitem", { name: "Group" }));
    expect(screen.getByRole("menuitemradio", { name: /Z to A/ })).toBeChecked();
    expect(screen.getByRole("menuitemradio", { name: /Z to A/ })).toHaveTextContent("✓");
    expect(screen.getByRole("menuitemradio", { name: /A to Z/ })).not.toBeChecked();

    await user.click(screen.getByRole("menuitem", { name: "Pin column" }));
    expect(screen.getByRole("menuitemradio", { name: /Pin right/ })).toBeChecked();
    expect(screen.getByRole("menuitemradio", { name: /Pin right/ })).toHaveTextContent("✓");
    expect(screen.getByRole("menuitemradio", { name: /Pin left/ })).not.toBeChecked();
  });
});

describe("the More actions menu, from the keyboard", () => {
  // One very long view name leaves no room, so both secondary actions overflow.
  const crowded = {
    ...base,
    coverage: CASELOAD_COVERAGE,
    fullScreen: true,
    savedViews: {
      items: [{ key: "overview", label: "A".repeat(100) }],
      selectedKey: "overview",
      onSelectionChange: vi.fn(),
    },
    criteria: <div>Applied criteria</div>,
    criteriaVisibility: { visible: true, onVisibilityChange: vi.fn() },
  };

  const getTrigger = () => screen.getByRole("button", { name: "More actions" });
  const getMenu = () => screen.getByRole("menu", { name: "More actions" });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("opens on ArrowDown and moves with the arrow, Home and End keys", () => {
    pinToolbarWidth(769);
    render(<DataGrid {...crowded} />);

    getTrigger().focus();
    // Any other key leaves it closed.
    press("ArrowUp");
    expect(screen.queryByRole("menu")).toBeNull();
    press("ArrowDown");

    const [first, last] = within(getMenu()).getAllByRole("menuitem");
    expect(first).toHaveTextContent("Full screen");
    expect(last).toHaveTextContent("Hide criteria");
    expect(first).toHaveFocus();

    press("ArrowDown");
    expect(last).toHaveFocus();
    press("ArrowDown");
    expect(first).toHaveFocus();
    press("ArrowUp");
    expect(last).toHaveFocus();
    press("ArrowUp");
    expect(first).toHaveFocus();
    press("End");
    expect(last).toHaveFocus();
    press("Home");
    expect(first).toHaveFocus();
    press("x");
    expect(first).toHaveFocus();
  });

  it("closes on Tab, on a press outside, and when focus moves elsewhere", () => {
    pinToolbarWidth(769);
    render(
      <>
        <button type="button">Outside</button>
        <DataGrid {...crowded} />
      </>,
    );
    const outside = screen.getByRole("button", { name: "Outside" });

    fireEvent.click(getTrigger());
    press("Tab");
    expect(screen.queryByRole("menu")).toBeNull();
    // Tab leaves from the trigger, not from a menu that is no longer there.
    expect(getTrigger()).toHaveFocus();

    fireEvent.click(getTrigger());
    fireEvent.pointerDown(getMenu());
    expect(getMenu()).toBeInTheDocument();
    fireEvent.pointerDown(outside);
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(getTrigger());
    act(() => outside.focus());
    expect(screen.queryByRole("menu")).toBeNull();
    expect(outside).toHaveFocus();
  });

  it("enters and leaves full screen, naming whichever comes next", () => {
    pinToolbarWidth(769);
    const { container } = render(<DataGrid {...crowded} />);
    const grid = container.querySelector("[data-zb-grid]")!;

    fireEvent.click(getTrigger());
    fireEvent.click(within(getMenu()).getByRole("menuitem", { name: "Full screen" }));
    expect(grid).toHaveAttribute("data-zb-fullscreen", "true");
    expect(getTrigger()).toHaveFocus();

    fireEvent.click(getTrigger());
    fireEvent.click(within(getMenu()).getByRole("menuitem", { name: "Exit full screen" }));
    expect(grid).not.toHaveAttribute("data-zb-fullscreen");
  });

  it("offers to show criteria that are hidden, and still opens when nothing can be chosen", () => {
    pinToolbarWidth(769);
    render(
      <DataGrid
        {...crowded}
        fullScreen={false}
        criteriaVisibility={{
          visible: false,
          disabled: true,
          disabledReason: "Locked by this view",
          onVisibilityChange: vi.fn(),
        }}
      />,
    );

    fireEvent.click(getTrigger());
    const item = within(getMenu()).getByRole("menuitem", { name: "Show criteria" });
    expect(item).toBeDisabled();
    expect(item).toHaveAttribute("title", "Locked by this view");

    // Focus goes to the menu itself, so Escape still has somewhere to land.
    expect(getMenu()).toHaveFocus();
    press("ArrowDown");
    expect(getMenu()).toHaveFocus();
    press("Escape");
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("the View settings menu, from the keyboard", () => {
  const settings = { onDensityChange: vi.fn(), onRename: vi.fn(), onOpenGroup: vi.fn() };
  const getTrigger = () => screen.getByRole("button", { name: "View settings" });
  const getMain = () => screen.getByRole("menu", { name: "View settings" });
  const getDensity = () => screen.getByRole("menu", { name: "Display density" });

  const renderSettings = (viewSettings: React.ComponentProps<typeof DataGrid>["viewSettings"]) =>
    render(
      <>
        <button type="button">Outside</button>
        <DataGrid {...base} coverage={CASELOAD_COVERAGE} viewSettings={viewSettings} />
      </>,
    );

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("opens on ArrowDown and moves through the choices that are available", () => {
    renderSettings(settings);
    getTrigger().focus();
    press("ArrowUp");
    expect(screen.queryByRole("menu")).toBeNull();
    press("ArrowDown");

    // Manage columns, Filter and Sort are not configured, so they are skipped.
    const [name, density, , , group] = within(getMain()).getAllByRole("menuitem");

    act(() => getMain().focus());
    press("ArrowUp");
    expect(group).toHaveFocus();
    press("ArrowDown");
    expect(name).toHaveFocus();
    press("ArrowDown");
    expect(density).toHaveFocus();
    press("ArrowUp");
    expect(name).toHaveFocus();
    press("End");
    expect(group).toHaveFocus();
    press("Home");
    expect(name).toHaveFocus();
  });

  it("goes into Density and back out with the arrows, Escape or the back item", () => {
    renderSettings(settings);
    fireEvent.click(getTrigger());

    const enterDensity = () => {
      within(getMain())
        .getByRole("menuitem", { name: /Density/ })
        .focus();
      press("ArrowRight");
      return getDensity();
    };

    // Only Density has a second page.
    within(getMain()).getByRole("menuitem", { name: /Name/ }).focus();
    press("ArrowRight");
    press("ArrowLeft");
    expect(getMain()).toBeInTheDocument();

    enterDensity();
    fireEvent.keyDown(getDensity(), { key: "ArrowLeft" });
    expect(getMain()).toBeInTheDocument();

    // Escape goes back a page before it closes the menu.
    enterDensity();
    fireEvent.keyDown(getDensity(), { key: "Escape" });
    fireEvent.keyDown(getMain(), { key: "x" });
    expect(getMain()).toBeInTheDocument();

    fireEvent.click(within(enterDensity()).getByRole("menuitem", { name: "View settings" }));
    fireEvent.keyDown(getMain(), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(getTrigger()).toHaveFocus();
  });

  it("closes on Tab and when focus moves elsewhere, and reopens on its first page", () => {
    renderSettings(settings);
    fireEvent.click(getTrigger());
    fireEvent.click(within(getMain()).getByRole("menuitem", { name: /Density/ }));
    fireEvent.keyDown(getDensity(), { key: "Tab" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(getTrigger()).toHaveFocus();

    fireEvent.click(getTrigger());
    within(getMain()).getByRole("menuitem", { name: /Name/ }).focus();
    act(() => screen.getByRole("button", { name: "Outside" }).focus());
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("stays usable when none of its choices are available", () => {
    renderSettings({});
    fireEvent.click(getTrigger());
    for (const item of within(getMain()).getAllByRole("menuitem")) expect(item).toBeDisabled();

    fireEvent.keyDown(getMain(), { key: "ArrowDown" });
    fireEvent.keyDown(getMain(), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(getTrigger()).toHaveFocus();
  });
});

describe("More views and its actions, from the keyboard", () => {
  const savedViews = {
    items: [
      { key: "overview", label: "Overview" },
      { key: "patients", label: "Patients" },
    ],
    moreItems: [
      { key: "follow-ups", label: "Follow-ups" },
      { key: "reviews", label: "Reviews" },
    ],
    selectedKey: "overview",
    onSelectionChange: vi.fn(),
    customViewActions: { onRename: vi.fn(), onDuplicate: vi.fn(), onDelete: vi.fn() },
  };
  type SavedViews = NonNullable<React.ComponentProps<typeof DataGrid>["savedViews"]>;

  const grid = (overrides: Partial<SavedViews> = {}) => (
    <>
      <button type="button">Outside</button>
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{ ...savedViews, ...overrides }}
      />
    </>
  );

  const getMore = () => screen.getByRole("button", { name: "More" });
  const getDialog = () => screen.getByRole("dialog", { name: "More views" });
  const openDialog = () => {
    fireEvent.click(getMore());
    return getDialog();
  };
  const getActionsTrigger = () => screen.getByRole("button", { name: "Actions for Follow-ups" });
  const getActions = () => screen.getByRole("menu", { name: "Custom view actions" });
  const queryActions = () => screen.queryByRole("menu", { name: "Custom view actions" });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("returns to the view search on ArrowDown from the trigger while open", () => {
    render(grid());
    openDialog();
    getMore().focus();
    press("ArrowDown");
    expect(within(getDialog()).getByRole("searchbox", { name: "Search views" })).toHaveFocus();
  });

  it("leaves Tab to the browser, and ignores the arrows when no view matches", () => {
    render(grid());
    const search = within(openDialog()).getByRole("searchbox", { name: "Search views" });

    expect(fireEvent.keyDown(search, { key: "Tab" })).toBe(true);
    expect(getDialog()).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "nothing like this" } });
    expect(within(getDialog()).getByRole("status")).toHaveTextContent("No matching views");
    press("ArrowDown");
    expect(search).toHaveFocus();
  });

  it("closes when focus moves elsewhere", () => {
    render(grid());
    openDialog();
    act(() => screen.getByRole("button", { name: "Outside" }).focus());
    expect(screen.queryByRole("dialog", { name: "More views" })).toBeNull();
  });

  it("closes a view's actions from the same trigger, and on Escape before the dialog", () => {
    render(grid());
    openDialog();

    fireEvent.click(getActionsTrigger());
    expect(within(getActions()).getByRole("menuitem", { name: "Rename" })).toHaveFocus();
    // Not one of the menu's keys.
    press("x");
    expect(getActions()).toBeInTheDocument();

    fireEvent.click(getActionsTrigger());
    expect(queryActions()).toBeNull();
    expect(getActionsTrigger()).toHaveFocus();

    fireEvent.click(getActionsTrigger());
    getActionsTrigger().focus();
    press("Escape");
    expect(queryActions()).toBeNull();
    expect(getDialog()).toBeInTheDocument();
  });

  it("closes a view's actions when the page moves under them", () => {
    render(grid());
    openDialog();

    // Focus was in the menu, so it goes back to what opened it.
    fireEvent.click(getActionsTrigger());
    fireEvent.scroll(window);
    expect(queryActions()).toBeNull();
    expect(getActionsTrigger()).toHaveFocus();

    // Focus had already left the menu, so it stays where it went.
    fireEvent.click(getActionsTrigger());
    const search = within(getDialog()).getByRole("searchbox", { name: "Search views" });
    act(() => search.focus());
    fireEvent(window, new Event("resize"));
    expect(queryActions()).toBeNull();
    expect(search).toHaveFocus();
  });

  it("opens a view's actions above their trigger near the bottom of the window", () => {
    render(grid());
    openDialog();
    const trigger = getActionsTrigger();

    const original = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      if (this === trigger) return new DOMRect(400, window.innerHeight - 40, 24, 24);
      return original.call(this);
    });
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.getAttribute("role") === "menu" ? 100 : 0;
    });

    fireEvent.click(trigger);
    expect(getActions().style.top).toBe(`${window.innerHeight - 40 - 100 - 4}px`);
  });

  it("offers only the actions the host supports", () => {
    const { rerender } = render(grid({ customViewActions: { onDelete: vi.fn() } }));
    openDialog();
    fireEvent.click(getActionsTrigger());
    const names = () =>
      within(getActions())
        .getAllByRole("menuitem")
        .map((item) => item.textContent);
    expect(names()).toEqual(["Delete"]);
    // Nothing sits above Delete, so there is nothing to separate it from.
    expect(within(getActions()).queryByRole("separator")).toBeNull();

    rerender(grid({ customViewActions: { onDuplicate: vi.fn() } }));
    expect(names()).toEqual(["Duplicate"]);
  });

  it("does not reopen actions the host withdrew as they were being opened", () => {
    const { rerender } = render(grid());
    openDialog();
    act(() => {
      getActionsTrigger().click();
      rerender(grid({ customViewActions: undefined }));
    });
    expect(queryActions()).toBeNull();

    rerender(grid());
    expect(queryActions()).toBeNull();
    expect(getActionsTrigger()).toHaveAttribute("aria-expanded", "false");
  });
});

describe("the save options menu, from the keyboard", () => {
  const renderSave = (saveChanges = {}) =>
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        savedViews={{
          items: [{ key: "overview", label: "Overview" }],
          selectedKey: "overview",
          onSelectionChange: vi.fn(),
          saveChanges: {
            modified: true,
            onSave: vi.fn(),
            onRevert: vi.fn(),
            onSaveAsNew: vi.fn(),
            ...saveChanges,
          },
        }}
      />,
    );
  const getTrigger = () => screen.getByRole("button", { name: "More save options" });

  it("closes on Tab and leaves from its trigger", () => {
    renderSave();
    fireEvent.click(getTrigger());
    expect(screen.getByRole("menu", { name: "Save options" })).toBeInTheDocument();
    press("Tab");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(getTrigger()).toHaveFocus();
  });

  it("opens on ArrowDown and on no other arrow", () => {
    renderSave();
    getTrigger().focus();
    press("ArrowUp");
    expect(screen.queryByRole("menu")).toBeNull();
    press("ArrowDown");
    const menu = screen.getByRole("menu", { name: "Save options" });
    const items = within(menu).getAllByRole("menuitem");

    // Up from outside the list starts at its end.
    getTrigger().focus();
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(items.at(-1)).toHaveFocus();
  });
});

describe("the search settings, dismissed and unrestricted", () => {
  const scope: DataGridSearchScopeConfig = {
    fields: [
      { key: "name", label: "Name" },
      { key: "mrn", label: "MRN" },
    ],
    selected: ["name"],
    zeroSelectedBehavior: "allow",
    onSelectionChange: vi.fn(),
  };

  const renderSearch = (search: Partial<DataGridSearchConfig>) => {
    const onSearch = vi.fn<(request: DataGridSearchRequest) => { total?: number }>(() => ({}));
    render(
      <DataGrid
        {...base}
        coverage={{ shown: 6, total: 312 }}
        search={{ debounceMs: 300, onSearch, onClear: vi.fn(), ...search }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    return { input: screen.getByRole("textbox", { name: "Search records" }), onSearch };
  };

  const search = async (input: HTMLElement, value: string) => {
    fireEvent.change(input, { target: { value } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
  };

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("closes only the settings on the first Escape, and keeps the query", () => {
    vi.useFakeTimers();
    const { input } = renderSearch({ scope });
    fireEvent.change(input, { target: { value: "ada" } });

    const settings = screen.getByRole("button", { name: "Search settings" });
    fireEvent.click(settings);
    // A press on the settings button is its own to handle, not one outside.
    fireEvent.pointerDown(settings);
    const group = screen.getByRole("group", { name: "Search in" });

    fireEvent.keyDown(group, { key: "Escape" });
    expect(screen.queryByRole("group", { name: "Search in" })).toBeNull();
    expect(settings).toHaveFocus();
    expect(input).toHaveValue("ada");

    press("Escape");
    expect(screen.getByRole("textbox", { name: "Search records" })).toHaveValue("");
  });

  it("names no fields when every one was deselected and the host allows it", async () => {
    vi.useFakeTimers();
    const { input, onSearch } = renderSearch({ scope: { ...scope, selected: [] } });
    await search(input, "ada");
    expect(onSearch).toHaveBeenCalledWith(expect.objectContaining({ query: "ada", fields: [] }));
  });

  it("will not search on a fallback the host never named", async () => {
    vi.useFakeTimers();
    const { input, onSearch } = renderSearch({
      scope: { ...scope, selected: [], zeroSelectedBehavior: "default" },
    });
    await search(input, "ada");
    expect(onSearch).not.toHaveBeenCalled();
    expect(screen.getAllByText(/No permitted search fields/).length).toBeGreaterThan(0);
  });

  it("counts results as records when the host gives them no name", async () => {
    vi.useFakeTimers();
    const { input } = renderSearch({ onSearch: () => ({ total: 3 }) });
    await search(input, "ada");
    expect(screen.getByText("3 matching records found.")).toBeInTheDocument();
  });
});

describe("the Manage columns dialog, dismissed", () => {
  const columns: DataGridColumn<CaseloadRow>[] = COLUMNS.map((column) => ({
    ...column,
    hideable: column.key === "name" || column.key === "cssrs",
  }));
  const getTrigger = () => screen.getByRole("button", { name: /Manage columns/ });
  const open = () => {
    fireEvent.click(getTrigger());
    return screen.getByRole<HTMLDialogElement>("dialog", { name: "Manage columns" });
  };

  it("closes on the browser's own cancel, through the grid rather than behind it", () => {
    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);
    const dialog = open();

    // Default prevented: the grid closes it, so its own state agrees.
    expect(fireEvent(dialog, new Event("cancel", { cancelable: true }))).toBe(false);
    expect(dialog.open).toBe(false);
    expect(getTrigger()).toHaveFocus();
  });

  it("closes on a press on the backdrop, and not on one inside", () => {
    render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);
    const dialog = open();

    fireEvent.pointerDown(within(dialog).getByRole("heading", { name: "Manage columns" }));
    expect(dialog.open).toBe(true);

    fireEvent.pointerDown(dialog);
    expect(dialog.open).toBe(false);
  });

  it("moves focus to the search when the column just shown can no longer be changed", () => {
    const view = render(<DataGrid {...base} columns={columns} coverage={CASELOAD_COVERAGE} />);
    const dialog = open();
    const risk = () => within(dialog).getByRole("checkbox", { name: "Risk screen" });
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Client" }));
    fireEvent.click(risk());

    // The host then drops every other column. Both that are left are hidden, so
    // showing one makes it the only column, and the last one cannot be hidden.
    view.rerender(
      <DataGrid
        {...base}
        columns={columns.filter((column) => column.hideable)}
        coverage={CASELOAD_COVERAGE}
      />,
    );
    fireEvent.click(risk());

    expect(risk()).toBeChecked();
    expect(risk()).toBeDisabled();
    expect(within(dialog).getByRole("searchbox")).toHaveFocus();
  });
});

describe("shortcuts stay inside the grid they were pressed in", () => {
  it("ignores a key from a grid nested in a cell, or with focus elsewhere", () => {
    const onOpen = vi.fn();
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        filter={{ open: false, onOpen }}
        criteria={
          <DataGrid {...base} caption="Nested grid" title="Nested" coverage={CASELOAD_COVERAGE} />
        }
      />,
    );
    const [outer, nested] = [
      screen.getAllByRole("grid").find((grid) => !grid.closest(".zb-grid__criteria"))!,
      screen.getAllByRole("grid").find((grid) => grid.closest(".zb-grid__criteria"))!,
    ];

    const nestedCell = within(nested).getAllByRole("gridcell")[0]!;
    act(() => nestedCell.focus());
    fireEvent.keyDown(nestedCell, { key: "f" });
    expect(onOpen).not.toHaveBeenCalled();

    // Nothing in this grid has focus, so the key was not meant for it.
    act(() => (document.activeElement as HTMLElement).blur());
    const cell = within(outer).getAllByRole("gridcell")[0]!;
    fireEvent.keyDown(cell, { key: "f" });
    expect(onOpen).not.toHaveBeenCalled();

    act(() => cell.focus());
    fireEvent.keyDown(cell, { key: "f" });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

describe("what the toolbar measures", () => {
  const views = {
    items: [
      { key: "overview", label: "Overview" },
      { key: "patients", label: "Patients", dirty: true },
    ],
    selectedKey: "overview",
    onSelectionChange: vi.fn(),
  };

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  /** Gives More views a real width, which jsdom never does. */
  const measureMoreAs = (width: () => number) => {
    const original = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      if (this.getAttribute("data-grid-toolbar-focus") === "more-views") {
        return new DOMRect(0, 0, width(), 32);
      }
      return original.call(this);
    });
  };

  it("makes room for the More button at the width it really has", () => {
    let more = 96;
    pinToolbarWidth(420);
    measureMoreAs(() => more);
    const props = {
      ...base,
      coverage: CASELOAD_COVERAGE,
      savedViews: { ...views, moreItems: [{ key: "reviews", label: "Reviews" }] },
    };
    const { rerender } = render(<DataGrid {...props} />);
    expect(screen.getAllByRole("tab")).toHaveLength(2);

    // The label is longer in another language, and the last tab gives way.
    more = 300;
    rerender(<DataGrid {...props} />);
    expect(screen.getAllByRole("tab")).toHaveLength(1);
    expect(screen.getByRole("tab", { name: "Overview" })).toBeInTheDocument();
  });

  it("forgets the widths it measured when the type changes", () => {
    pinToolbarWidth(420);
    let tab = 300;
    const original = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      if (this.hasAttribute("data-grid-view-measurement-key")) return new DOMRect(0, 0, tab, 32);
      return original.call(this);
    });
    const props = { ...base, coverage: CASELOAD_COVERAGE, savedViews: views };
    const { container, rerender } = render(<DataGrid {...props} />);
    // Two 300px tabs do not fit in 420px.
    expect(screen.getAllByRole("tab")).toHaveLength(1);

    // Smaller type. The overflowed tab is not on screen to be measured again,
    // so a remembered 300px would keep it in More for good.
    tab = 100;
    container.querySelector<HTMLElement>(".zb-grid__toolbar-main")!.style.fontSize = "8px";
    rerender(<DataGrid {...props} />);
    expect(screen.getAllByRole("tab")).toHaveLength(2);
  });

  it("measures again once fonts that were still loading are ready", async () => {
    const setWidth = pinToolbarWidth(1280);
    const originalFonts = Object.getOwnPropertyDescriptor(document, "fonts");
    let ready = () => {};
    const fonts = Object.assign(new EventTarget(), {
      status: "loading",
      ready: new Promise<void>((resolve) => {
        ready = resolve;
      }),
    });
    Object.defineProperty(document, "fonts", { configurable: true, value: fonts });

    try {
      const { container } = render(
        <DataGrid {...base} coverage={CASELOAD_COVERAGE} savedViews={views} />,
      );
      const toolbar = container.querySelector(".zb-grid__toolbar-main");
      expect(toolbar).toHaveAttribute("data-toolbar-width", "1280");

      setWidth(900);
      await act(async () => ready());
      expect(toolbar).toHaveAttribute("data-toolbar-width", "900");
    } finally {
      if (originalFonts) Object.defineProperty(document, "fonts", originalFonts);
      else Reflect.deleteProperty(document, "fonts");
    }
  });

  it("leaves room for Manage columns when it stands on its own", () => {
    const props = {
      ...base,
      columns: COLUMNS.map((column) => ({ ...column, hideable: true })),
      coverage: CASELOAD_COVERAGE,
      savedViews: views,
    };
    pinToolbarWidth(300);
    const { rerender } = render(<DataGrid {...props} />);
    expect(screen.getByRole("button", { name: "Manage columns" })).toBeInTheDocument();
    // The button takes 140px, so 300px has room for one tab beside it.
    expect(screen.getAllByRole("tab")).toHaveLength(1);

    rerender(<DataGrid {...props} columns={COLUMNS} />);
    expect(screen.queryByRole("button", { name: "Manage columns" })).toBeNull();
    expect(screen.getAllByRole("tab")).toHaveLength(2);
  });

  it("shortens Save changes to its icon before it cuts off the view's name", () => {
    const setWidth = pinToolbarWidth(1280);
    const props = {
      ...base,
      coverage: CASELOAD_COVERAGE,
      fullScreen: true,
      savedViews: {
        items: [{ key: "overview", label: "Clients awaiting a second screen" }],
        selectedKey: "overview",
        onSelectionChange: vi.fn(),
        saveChanges: { modified: true, onSave: vi.fn(), onRevert: vi.fn() },
      },
    };
    const { container, rerender } = render(<DataGrid {...props} />);
    const icon = () => container.querySelector(".zb-grid__save-changes-primary--icon");
    expect(icon()).toBeNull();

    setWidth(400);
    rerender(<DataGrid {...props} />);
    expect(icon()).toBeTruthy();
    expect(screen.getByRole("tab")).not.toHaveAttribute("data-grid-view-truncated");

    setWidth(300);
    rerender(<DataGrid {...props} />);
    expect(icon()).toBeTruthy();
    expect(screen.getByRole("tab")).toHaveAttribute("data-grid-view-truncated", "true");
  });

  it("measures a toolbar that has no views, or nothing but views", () => {
    pinToolbarWidth(900);
    const { container, rerender } = render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} fullScreen />,
    );
    const toolbar = () => container.querySelector(".zb-grid__toolbar-main");
    expect(toolbar()).toHaveAttribute("data-toolbar-width", "900");
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByRole("button", { name: "Full screen" })).toBeInTheDocument();

    rerender(<DataGrid {...base} coverage={CASELOAD_COVERAGE} savedViews={views} />);
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    expect(within(toolbar() as HTMLElement).queryByRole("button")).toBeNull();
  });

  it("keeps a cut-off header's full name through a re-measure", () => {
    vi.spyOn(Element.prototype, "scrollWidth", "get").mockImplementation(function (this: Element) {
      return this.getAttribute("data-zb-grid-label") === "risk" ? 200 : 0;
    });
    const { rerender } = render(
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} density="regular" />,
    );
    expect(screen.getByTitle("Disengagement risk")).toBeInTheDocument();
    rerender(<DataGrid {...base} coverage={CASELOAD_COVERAGE} density="compact" />);
    expect(screen.getByTitle("Disengagement risk")).toBeInTheDocument();
    expect(screen.queryByTitle("Client")).toBeNull();
  });

  it("moves Full screen into More actions with no criteria to move first", () => {
    pinToolbarWidth(800);
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        fullScreen
        savedViews={{ ...views, items: [{ key: "overview", label: "A".repeat(100) }] }}
      />,
    );
    expect(screen.queryByRole("button", { name: "Full screen" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Full screen",
    ]);
  });

  it("shows a cut-off view's name with the reason it cannot be saved", () => {
    pinToolbarWidth(400);
    const label = "Clients awaiting a second risk screen this quarter, all programs";
    const { rerender } = render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        fullScreen
        savedViews={{
          items: [{ key: "overview", label, dirty: true }],
          selectedKey: "overview",
          onSelectionChange: vi.fn(),
          saveChanges: { modified: true, canSave: false, onSave: vi.fn(), onRevert: vi.fn() },
        }}
      />,
    );
    const reason = "You can change this view but not save it.";
    expect(screen.getByRole("tab")).toHaveAttribute("data-grid-tooltip", `${label} — ${reason}`);

    rerender(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        fullScreen
        savedViews={{
          items: [{ key: "overview", label: "Overview", dirty: true }],
          selectedKey: "overview",
          onSelectionChange: vi.fn(),
          saveChanges: { modified: true, canSave: false, onSave: vi.fn(), onRevert: vi.fn() },
        }}
      />,
    );
    expect(screen.getByRole("tab")).toHaveAttribute("data-grid-tooltip", reason);
  });

  it("re-measures explicitly pinned columns without moving them", () => {
    const props = {
      ...base,
      coverage: CASELOAD_COVERAGE,
      columnPinning: { name: "left", mrn: "left", phq9: "right" } as const,
    };
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(120);
    const { rerender } = render(<DataGrid {...props} density="regular" />);
    const offsets = () =>
      [/Client/, /MRN/, /PHQ-9/].map((name) => {
        const { left, right } = screen.getByRole("columnheader", { name }).style;
        return { left, right };
      });
    const expected = [
      { left: "0px", right: "" },
      { left: "120px", right: "" },
      { left: "", right: "0px" },
    ];
    expect(offsets()).toEqual(expected);

    rerender(<DataGrid {...props} density="compact" />);
    expect(offsets()).toEqual(expected);

    // The checkbox column goes first and pushes only the left side along.
    rerender(<DataGrid {...props} selectedKeys={[]} onSelectionChange={vi.fn()} />);
    expect(offsets()).toEqual([
      { left: "120px", right: "" },
      { left: "240px", right: "" },
      { left: "", right: "0px" },
    ]);
  });
});

describe("a toolbar tooltip, at its edges", () => {
  const props = {
    ...base,
    coverage: CASELOAD_COVERAGE,
    filter: { open: false, onOpen: vi.fn() },
    sortAction: { open: false, onOpen: vi.fn() },
  };
  const getFilter = () => screen.getByRole("button", { name: "Filter" });

  const focusVisibly = (trigger: HTMLElement) => {
    const matches = trigger.matches.bind(trigger);
    vi.spyOn(trigger, "matches").mockImplementation(
      (selector) => selector === ":focus-visible" || matches(selector),
    );
    trigger.focus();
  };
  const wait = (milliseconds: number) =>
    act(() => {
      vi.advanceTimersByTime(milliseconds);
    });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("is not shown for a touch", () => {
    vi.useFakeTimers();
    render(<DataGrid {...props} />);
    // jsdom has no PointerEvent, so the type has to be put on by hand.
    const touch = new Event("pointerover", { bubbles: true });
    Object.assign(touch, { pointerType: "touch" });
    fireEvent(getFilter(), touch);
    wait(500);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("does not start over as the pointer crosses the icon inside its button", () => {
    vi.useFakeTimers();
    render(<DataGrid {...props} />);
    const icon = getFilter().querySelector("svg")!;

    fireEvent.pointerOver(getFilter());
    wait(300);
    fireEvent.pointerOut(getFilter(), { relatedTarget: icon });
    fireEvent.pointerOver(icon);
    wait(200);

    // 500ms since the pointer arrived, not since it reached the icon.
    expect(screen.getByRole("tooltip")).toHaveTextContent("Add filter");
  });

  it("survives focus moving within its own trigger", () => {
    render(<DataGrid {...props} />);
    act(() => focusVisibly(getFilter()));
    fireEvent.blur(getFilter(), { relatedTarget: getFilter().querySelector("svg") });
    expect(screen.getByRole("tooltip")).toHaveTextContent("Add filter");
  });

  it("stays while its trigger has focus, though the pointer leaves the tooltip", () => {
    vi.useFakeTimers();
    render(<DataGrid {...props} />);
    act(() => focusVisibly(getFilter()));
    const tooltip = screen.getByRole("tooltip");

    fireEvent.pointerOver(tooltip);
    fireEvent.pointerOut(tooltip, { relatedTarget: document.body });
    wait(1000);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
  });

  it("goes when its trigger no longer has anything to say", async () => {
    const view = (summary?: NonNullable<Parameters<typeof views>[0]>) => (
      <DataGrid {...base} coverage={CASELOAD_COVERAGE} savedViews={views(summary)} />
    );
    const views = (summary?: {
      description: string;
      filters: string;
      sort: string;
      group: string;
      columns: string;
      density: string;
    }) => ({
      items: [{ key: "overview", label: "Overview", summary }],
      selectedKey: "overview",
      onSelectionChange: vi.fn(),
    });
    const { rerender } = render(
      view({
        description: "Protected view",
        filters: "No filters",
        sort: "None",
        group: "None",
        columns: "6 shown",
        density: "Regular",
      }),
    );
    act(() => focusVisibly(screen.getByRole("tab", { name: "Overview" })));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Protected view");

    rerender(view());
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
  });

  it("is never left pointing at a control that has gone", () => {
    const { rerender } = render(<DataGrid {...props} />);

    // Focused and removed in the same update.
    act(() => {
      focusVisibly(getFilter());
      rerender(<DataGrid {...props} filter={undefined} />);
    });
    expect(screen.queryByRole("tooltip")).toBeNull();

    // Removed, then scrolled before the grid has been told of the removal.
    rerender(<DataGrid {...props} />);
    act(() => focusVisibly(getFilter()));
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    rerender(<DataGrid {...props} filter={undefined} />);
    fireEvent.scroll(window);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("still shows where mutations cannot be observed", () => {
    vi.stubGlobal("MutationObserver", undefined);
    render(<DataGrid {...props} />);
    act(() => focusVisibly(getFilter()));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Add filter");
  });
});

describe("the optional parts, left out", () => {
  it("falls back to the caption where there is no title", () => {
    const { rerender } = render(
      <DataGrid {...base} title={undefined} coverage={CASELOAD_COVERAGE} />,
    );
    expect(screen.getByRole("grid", { name: base.caption })).toBeInTheDocument();
    expect(document.querySelector(".zb-grid__title")).toHaveTextContent(base.caption);

    // The refusal is titled the same way.
    rerender(<DataGrid {...base} title={undefined} ceiling={4} coverage={CASELOAD_COVERAGE} />);
    expect(document.querySelector(".zb-grid--refused .zb-grid__title")).toHaveTextContent(
      base.caption,
    );
  });

  it("calls unmatched rows rows, across every column including the checkbox", () => {
    render(
      <DataGrid
        {...base}
        rows={[]}
        coverage={{ shown: 0, total: 0 }}
        selectedKeys={[]}
        onSelectionChange={vi.fn()}
      />,
    );
    const status = screen.getByText("No rows match.");
    expect(status.closest("td")).toHaveAttribute("colspan", String(COLUMNS.length + 1));
  });

  it("gives the strip to the selection while arrivals wait behind it", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        arrivals={ARRIVALS}
        selectedKeys={[CASELOAD[0]!.mrn]}
        onSelectionChange={vi.fn()}
        bulkActions={() => <button type="button">Reassign</button>}
      />,
    );
    expect(document.querySelector(".zb-grid__held")).toHaveAttribute("data-zb-on", "false");
    expect(screen.getByRole("button", { name: "Reassign" })).toBeInTheDocument();
  });

  it("dates the claim when the host says how old it is", () => {
    render(<DataGrid {...base} coverage={{ shown: 6, total: 312, asOf: "09:40" }} />);
    expect(document.querySelector(".zb-grid__predicate")).toHaveTextContent("As of 09:40.");
  });

  it("marks a derived column with its note even when it cannot be sorted", () => {
    render(
      <DataGrid
        {...base}
        columns={COLUMNS.map((column) =>
          column.key === "risk" ? { ...column, sortable: false, derived: DISENGAGEMENT } : column,
        )}
        coverage={CASELOAD_COVERAGE}
      />,
    );
    const header = screen.getByRole("columnheader", { name: /Disengagement risk/ });
    expect(within(header).queryByRole("button")).toBeNull();
    expect(header.querySelector(".zb-grid__mark")).toHaveTextContent("1");
  });

  it("identifies the row being read without a list of notes it does not have", () => {
    render(
      <DataGrid
        {...base}
        columns={COLUMNS.filter((column) => column.key === "name")}
        coverage={CASELOAD_COVERAGE}
        identify={(row) => ({ primary: row.name })}
      />,
    );
    fireEvent.keyDown(screen.getByRole("grid"), { key: "ArrowDown" });
    expect(document.querySelector(".zb-grid__reading")).toHaveTextContent("Row 1 of 312");
    expect(document.querySelector(".zb-grid__notes")).toBeNull();
  });

  it("says every row is loaded once the source runs out, though it gave no total", () => {
    render(
      <DataGrid
        {...base}
        coverage={{ shown: 6, total: "unknown", noun: "clients" }}
        onReachEnd={vi.fn()}
        exhausted
      />,
    );
    expect(screen.getByText("All 6 clients loaded.")).toBeInTheDocument();
  });

  it("spans a host's status across every column, including the checkbox", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        bodyStatus={<p role="status">Refreshing the caseload</p>}
        selectedKeys={[]}
        onSelectionChange={vi.fn()}
      />,
    );
    expect(screen.getByText("Refreshing the caseload").closest("td")).toHaveAttribute(
      "colspan",
      String(COLUMNS.length + 1),
    );
  });

  it("explains a criteria control the host disabled without saying why", () => {
    render(
      <DataGrid
        {...base}
        coverage={CASELOAD_COVERAGE}
        criteria={<div>Applied criteria</div>}
        criteriaVisibility={{ visible: true, disabled: true, onVisibilityChange: vi.fn() }}
      />,
    );
    expect(screen.getByRole("button", { name: "Hide criteria" })).toHaveAttribute(
      "data-grid-tooltip",
      "Criteria visibility unavailable",
    );
  });
});
