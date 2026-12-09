import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { ImportForm } from "@/app/(app)/themes/[slug]/transfer/ImportForm";
import { createSession } from "@/lib/auth";
import { baseTokens } from "@/lib/base-tokens";
import { createTheme, publishTheme, saveDraft } from "@/lib/themes";
import { actingAs, seedOrg, storedTokens } from "../harness";

describe("import preview", () => {
  it.each(["passing", "failing"] as const)(
    "previews the %s replacement draft before Apply",
    async (result) => {
      const auth = await actingAs(await seedOrg("Northwind", "northwind"));
      const { id } = await createTheme(auth, { name: "Clinical", brandColour: "#1d63c9" });
      const original = storedTokens(await auth.data.themes.findOne({ _id: id }));
      await saveDraft(auth, id, {
        ref: { ...original.ref, cyan: { "700": "#0e7490" } },
        semantic: { light: { text: "#f2f4f7" } },
        component: { light: { "--zb-accordion-header-bg": "#eef3f1" } },
      });
      const before = await auth.data.themes.findOne({ _id: id });
      await createSession(new ObjectId(auth.member.id));

      // The passing import excludes the existing low-contrast text override.
      const brand =
        result === "passing" ? original.ref.brand : { "600": "#cfeee6", "700": "#d6f2ea" };
      if (!brand) throw new Error("The seeded theme is missing its brand ramp.");
      const payload = {
        ref: {
          brand: Object.fromEntries(
            Object.entries(brand).map(([step, value]) => [step, { $value: value }]),
          ),
        },
      };

      const user = userEvent.setup();
      render(<ImportForm themeId={id.toHexString()} />);
      await user.click(screen.getByRole("textbox", { name: "File contents" }));
      await user.paste(JSON.stringify(payload));
      await user.click(screen.getByRole("button", { name: "Preview import" }));

      const apply = await screen.findByRole("button", { name: "Apply" });
      expect(screen.getByText(/replaces the draft’s entire token set/)).toHaveTextContent(
        "clears existing semantic and component overrides",
      );
      const warning = screen.queryByText(
        /cannot publish it until the validation problems are fixed/,
      );
      if (result === "passing") {
        expect(warning).not.toBeInTheDocument();
      } else {
        expect(warning).toBeVisible();
        expect(screen.getAllByRole("listitem").length).toBeGreaterThan(0);
      }
      expect(await auth.data.themes.findOne({ _id: id })).toEqual(before);

      await user.click(apply);
      await screen.findByText(/Imported \d+ palette step\(s\) into the draft/);

      const saved = storedTokens(await auth.data.themes.findOne({ _id: id }));
      expect(saved).toEqual({
        ref: { brand },
        semantic: { light: {}, dark: {}, "high-contrast": {} },
        component: { light: {}, dark: {}, "high-contrast": {} },
      });
      const publish = publishTheme(auth, await baseTokens(), id);
      if (result === "passing") {
        await expect(publish).resolves.toMatchObject({ version: 1 });
      } else {
        await expect(publish).rejects.toThrow("cannot be published");
      }
    },
  );
});
