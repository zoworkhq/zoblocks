import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ActionForm } from "./action-form";
import type { ActionResult } from "@/lib/actions";

describe("ActionForm", () => {
  it("blocks a second submission while the first action is pending", async () => {
    let resolveAction!: (result: ActionResult) => void;

    const action = vi.fn(
      () =>
        new Promise<ActionResult>((resolve) => {
          resolveAction = resolve;
        }),
    );

    render(
      <ActionForm action={action} footer={<button type="submit">Save</button>}>
        <input name="name" defaultValue="Northwind" />
      </ActionForm>,
    );

    const form = screen.getByRole("button", { name: "Save" }).closest("form");

    expect(form).not.toBeNull();

    await act(async () => {
      fireEvent.submit(form!);
      fireEvent.submit(form!);
    });

    await waitFor(() => {
      expect(action).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      resolveAction({ ok: true, message: "Saved." });
    });

    expect(action).toHaveBeenCalledTimes(1);
  });
});
