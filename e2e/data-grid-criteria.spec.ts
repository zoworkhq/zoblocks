import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/components/data-grid");
});

test("@framework keeps Add filter highlighted while its picker is open", async ({ page }) => {
  const add = page.locator(".zb-grid__criteria-bar").getByRole("button", { name: "Add filter" });
  const picker = page.locator(".zb-grid__criteria-picker");
  const resting = await add.evaluate((button) => getComputedStyle(button).backgroundColor);
  await add.hover();
  const hovered = await add.evaluate((button) => getComputedStyle(button).backgroundColor);
  expect(hovered).not.toBe(resting);

  await add.click();
  await expect(picker).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(add).toHaveAttribute("aria-expanded", "true");
  await expect(add).toHaveCSS("background-color", hovered);

  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await expect(add).toHaveAttribute("aria-expanded", "false");
  await expect(add).toHaveCSS("background-color", resting);
});

test("@framework keeps criteria accessible without a horizontal scrollbar", async ({ page }) => {
  const bar = page.locator(".zb-grid__criteria-bar");
  await expect(bar).toBeVisible();

  const row = bar.locator(".zb-grid__criteria-row").first();
  const more = bar.getByRole("button", { name: /more criteria/ });
  // Exercise the grid's own container width as the docs props panel does.
  for (const width of [220, 275, 330]) {
    await page.addStyleTag({
      content: `.zb-grid:has(.zb-grid__criteria-bar) { inline-size: ${width}px }`,
    });
    await expect(more).toHaveText(/^\+[1-9]\d*$/);
    await expect(more).toHaveCSS("border-radius", "999px");
    await expect
      .poll(() => row.evaluate((element) => element.scrollWidth - element.clientWidth))
      .toBe(0);
    await expect(bar.getByRole("button", { name: "Add filter" })).toBeVisible();
    await expect(bar.getByRole("button", { name: "Clear all" })).toBeVisible();
  }

  await more.focus();
  await page.keyboard.press("Enter");
  const overflow = bar.getByRole("region", { name: "More criteria" });
  await expect(overflow).toBeVisible();
  await expect(overflow.getByRole("button", { name: /Edit Status/ })).toBeVisible();
  await expect(overflow.getByRole("button", { name: /Remove Status/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(overflow).toBeHidden();
  await expect(more).toBeFocused();
});

test("@framework applies, discards, and restores criteria against the committed results", async ({
  page,
}) => {
  const bar = page.locator(".zb-grid__criteria-bar");
  const grid = page.locator(".zb-grid").filter({ has: bar });
  await expect(bar).toBeVisible();
  await page.addStyleTag({
    content: ".zb-grid:has(.zb-grid__criteria-bar) { inline-size: 940px }",
  });

  const count = grid.locator(".zb-grid__criteria-coverage");
  const originalCount = await count.innerText();
  const status = bar.getByRole("button", { name: "Edit Status: Active" });
  await status.click();

  const editor = grid.getByRole("region", { name: "Filter editor", exact: true });
  await expect(editor.getByRole("button", { name: "Apply", exact: true })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await editor.getByRole("checkbox", { name: "Active", exact: true }).uncheck();
  await editor.getByRole("checkbox", { name: "Inactive", exact: true }).check();
  await expect(count).toHaveText(originalCount);
  await expect(status).toBeVisible();
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();

  const guard = page.getByRole("alertdialog", { name: "Discard your filter changes?" });
  await expect(guard.getByRole("button", { name: "Keep editing" })).toBeFocused();
  await guard.getByRole("button", { name: "Keep editing" }).click();
  await expect(editor.getByRole("button", { name: "Inactive", exact: true })).toBeVisible();
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await guard.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(status).toBeVisible();

  await status.click();
  await editor.getByRole("checkbox", { name: "Active", exact: true }).uncheck();
  await editor.getByRole("checkbox", { name: "Inactive", exact: true }).check();
  await editor.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(bar.getByRole("button", { name: "Edit Status: Inactive" })).toBeVisible();

  await bar.getByRole("button", { name: "Remove Status: Inactive" }).click();
  await expect(bar.getByRole("button", { name: "Edit Status: Inactive" })).toBeHidden();
  await expect(count).not.toHaveText(originalCount);

  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeVisible();
  await undo.click();
  await expect(bar.getByRole("button", { name: "Edit Status: Inactive" })).toBeVisible();
});

test("@framework stacks three undo notices and replaces the oldest on the fourth removal", async ({
  page,
}) => {
  const bar = page.locator(".zb-grid__criteria-bar");
  const grid = page.locator(".zb-grid").filter({ has: bar });
  await page.addStyleTag({
    content: ".zb-grid:has(.zb-grid__criteria-bar) { inline-size: 940px }",
  });
  await grid.getByRole("button", { name: "View settings", exact: true }).click();
  await grid.getByRole("menuitem", { name: /^Group/ }).press("Enter");
  await grid.getByRole("combobox", { name: "Group field" }).selectOption("program");
  await grid.getByRole("button", { name: "Apply", exact: true }).click();

  const notices = page.locator(".zb-grid__criteria-undo");
  await bar.getByRole("button", { name: "Remove Group: Program" }).click();
  await bar.getByRole("button", { name: /^Remove Sort:/ }).click();
  await bar.getByRole("button", { name: /^Remove Advanced:/ }).click();
  await expect(notices).toHaveCount(3);
  await bar.getByRole("button", { name: "Remove Status: Active" }).click();
  await expect(notices.getByRole("status")).toHaveText([
    /^Removed: Sort:/,
    /^Removed: Advanced:/,
    "Filter removed: Status: Active.",
  ]);
  await expect
    .poll(() =>
      notices.last().evaluate((toast) => getComputedStyle(toast, "::before").backgroundColor),
    )
    .toBe("rgb(153, 246, 228)");
  await page.keyboard.press("F8");
  await expect(notices.last().getByRole("button", { name: "Undo" })).toBeFocused();
  await notices
    .filter({ hasText: "Filter removed: Status: Active." })
    .getByRole("button", { name: "Undo" })
    .click();
  await expect(bar.getByRole("button", { name: "Edit Status: Active" })).toBeVisible();
  await notices
    .filter({ hasText: "Removed: Sort:" })
    .getByRole("button", { name: "Dismiss notification" })
    .click();
  await expect(notices).toHaveCount(2);
  await expect(notices.filter({ hasText: "Removed: Advanced:" })).toBeVisible();
});

test("@framework sizes Undo notices to their message and keeps them until dismissed", async ({
  page,
}) => {
  const bar = page.locator(".zb-grid__criteria-bar");
  await page.addStyleTag({
    content: ".zb-grid:has(.zb-grid__criteria-bar) { inline-size: 940px }",
  });
  await page.clock.install();
  await bar.getByRole("button", { name: /^Remove Sort:/ }).click();
  const sort = page.locator(".zb-grid__criteria-undo").filter({ hasText: "Removed: Sort:" });
  await bar.getByRole("button", { name: "Clear all" }).click();
  const cleared = page
    .locator(".zb-grid__criteria-undo")
    .filter({ hasText: "2 criteria cleared." });
  await expect(sort).toBeVisible();
  await expect(cleared).toBeVisible();

  const measure = (element: Element) => {
    const { width, right } = element.getBoundingClientRect();
    return { width, right };
  };
  const longer = await sort.evaluate(measure);
  const shorter = await cleared.evaluate(measure);
  expect(shorter.width).toBeLessThan(longer.width);
  expect(longer.width).toBeLessThanOrEqual(360);
  expect(shorter.right).toBeCloseTo(longer.right);

  await page.clock.fastForward(60_000);
  await expect(sort).toBeVisible();
  await expect(cleared).toBeVisible();
  await sort.getByRole("button", { name: "Dismiss notification" }).click();
  await expect(sort).toBeHidden();
  await expect(cleared).toBeVisible();
  await cleared.getByRole("button", { name: "Dismiss notification" }).click();
  await expect(cleared).toBeHidden();
});
