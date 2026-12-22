import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/components/data-grid");
});

test("@framework keeps criteria accessible without a horizontal scrollbar", async ({ page }) => {
  const bar = page.locator(".zb-grid__criteria-bar");
  await expect(bar).toBeVisible();

  // Exercise the grid’s own container width as the docs props panel does.
  await page.addStyleTag({
    content: ".zb-grid:has(.zb-grid__criteria-bar) { inline-size: 330px }",
  });

  const row = bar.locator(".zb-grid__criteria-row").first();
  const more = bar.getByRole("button", { name: /more criteria/ });
  await expect(more).toBeVisible();
  await expect
    .poll(() => row.evaluate((element) => element.scrollWidth - element.clientWidth))
    .toBe(0);
  await expect(bar.getByRole("button", { name: "Add filter" })).toBeVisible();
  await expect(bar.getByRole("button", { name: "Clear all" })).toBeVisible();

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
