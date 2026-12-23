"use client";

import { useLayoutEffect, useState } from "react";
import { ZoBlocksHost, zoblocksPrimitives } from "@zoblocks/host-react";
import "@zoblocks/host-react/host.css";
import {
  Accordion,
  ClinicalStatus,
  DatePicker,
  Switch,
  Timeline,
  plainDate,
} from "@zoblocks/react";
import { VISION_KINDS, VISION_LABELS, simulateVision, type VisionKind } from "@zoblocks/theme";
import {
  AxisGroup,
  Callout,
  CopyButton,
  Panel,
  Preview,
  Select,
  StatusChip,
  Toolbar,
} from "@/components/ui";
import type { ThemeName } from "@/lib/token-editor";
import styles from "./playground.module.css";

type Density = "patient" | "standard" | "clinical";

const sampleVisitDate = plainDate(2026, 8, 26);
const sampleFollowUpDate = plainDate(2026, 8, 28);

export interface PlaygroundTheme {
  slug: string;
  name: string;
  liveVersion: number | null;
  stylesheet: string | null;
  /** Resolved semantic tokens per theme, and the component tokens they reach. */
  resolved: Record<ThemeName, Record<string, string>>;
  dependents: Record<string, string[]>;
}

/**
 * Every axis at once, over real components.
 *
 * The three axes are the ones the token system is actually built on — brand ×
 * theme × density — plus colour vision, which is not an axis of the system but
 * is the thing a reviewer most needs to check and cannot check by reading hex
 * values.
 *
 * The review uses the plain ZoBlocks host barrel so it adds no UI framework to the Playground.
 */
export function Playground({ themes }: { themes: readonly PlaygroundTheme[] }) {
  const [slug, setSlug] = useState(themes[0]?.slug ?? "");
  const [theme, setTheme] = useState<ThemeName>("light");
  const [settling, setSettling] = useState(true);

  /*
   * Open on the mode the reader is already in.
   *
   * The preview is a light card by default, so someone working in the dark app
   * met a white panel and had to change it on every visit — the one axis of
   * four whose starting value was certainly wrong for them.
   *
   * `useLayoutEffect`, not `useEffect`, and the difference is the whole point.
   * The server cannot read the choice: it lives in `localStorage`, which is why
   * `layout.tsx` corrects the document in a blocking script rather than in
   * React. So this component must render light and then move — and where it
   * moves decides whether anyone sees it. A passive effect lands after paint,
   * which shows the reader a white card that turns dark, and leaves the panel
   * briefly holding one theme's surface under the other's text. The audit in
   * `app-a11y.spec.ts` caught exactly that and reported a contrast failure at
   * a ratio that measures 7.61:1 once settled — a phantom, and its own comment
   * warns about this trap in the same words.
   *
   * A layout effect runs before the browser paints, so there is no first frame
   * to catch and nothing composited across a half-applied theme.
   *
   * Runs once. After this the reader's own choice stands: following the app
   * afterwards would silently overwrite a deliberate switch to "high contrast",
   * which the app's own toggle cannot even express.
   */
  useLayoutEffect(() => {
    if (document.documentElement.classList.contains("dark")) setTheme("dark");
    /*
     * Transitions off for the first paint, back on one frame later.
     *
     * The components inside animate `background` over 180ms, which is right
     * when a reader presses "Dark" and wrong here: there is nothing to animate
     * *from*, because the light card was never a state anyone chose. Left
     * running, the preview cross-fades on arrival and — for those 180ms —
     * holds the light surface under the dark theme's text. The audit sampled
     * inside that window and reported 2.43:1 on a pair that settles at 7.61:1.
     *
     * `requestAnimationFrame` fires after the paint this render produces, so
     * the frame that would have animated is the one that has transitions
     * disabled, and every deliberate change after it still animates.
     */
    const frame = requestAnimationFrame(() => setSettling(false));
    return () => cancelAnimationFrame(frame);
  }, []);
  const [density, setDensity] = useState<Density>("standard");
  const [vision, setVision] = useState<VisionKind | "none">("none");

  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);

  const active = themes.find((entry) => entry.slug === slug) ?? themes[0];
  if (!active) return null;

  /*
   * The full token set, then its dependants, then the simulation.
   *
   * Order matters. Simulating first and then deriving component tokens would
   * simulate a colour twice wherever a component token falls through to a
   * semantic one — visibly wrong on any saturated brand.
   */
  const tokens: Record<string, string> = { ...active.resolved[theme] };
  for (const [semantic, names] of Object.entries(active.dependents)) {
    const value = tokens[semantic];
    if (value) for (const name of names) tokens[name] = value;
  }
  if (vision !== "none") {
    for (const [name, value] of Object.entries(tokens)) {
      tokens[name] = simulateVision(value, vision) ?? value;
    }
  }

  const snippet = active.stylesheet ? setupSnippet(active.stylesheet, theme, density) : null;
  const draft =
    active.liveVersion === null ? "Draft · unpublished" : `Draft · live is v${active.liveVersion}`;
  const { Button, Input, Tabs } = zoblocksPrimitives;

  return (
    <div className="space-y-5">
      <Toolbar>
        <label className="block min-w-0">
          <span className="eyebrow mb-1.5 block text-[0.5625rem] text-graphite-soft">Theme</span>
          <Select
            value={active.slug}
            onChange={(event) => setSlug(event.target.value)}
            className="h-[2.375rem] py-0 focus:border-rule-strong focus:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {themes.map((entry) => (
              <option key={entry.slug} value={entry.slug}>
                {entry.name}
              </option>
            ))}
          </Select>
        </label>
        <AxisGroup
          label="Mode"
          value={theme}
          onChange={setTheme}
          options={[
            { value: "light" as const, label: "Light" },
            { value: "dark" as const, label: "Dark" },
            { value: "high-contrast" as const, label: "High contrast" },
          ]}
        />
        <AxisGroup
          label="Density"
          value={density}
          onChange={setDensity}
          options={[
            { value: "patient" as const, label: "Patient" },
            { value: "standard" as const, label: "Standard" },
            { value: "clinical" as const, label: "Clinical" },
          ]}
        />
        <AxisGroup
          // Five options against everyone else's three, so it takes the row.
          className="sm:col-span-3"
          label="Vision"
          value={vision}
          onChange={setVision}
          options={[
            { value: "none" as const, label: "Normal" },
            ...VISION_KINDS.map((kind) => ({ value: kind, label: VISION_LABELS[kind].label })),
          ]}
        />
      </Toolbar>

      {vision !== "none" && (
        <Callout tone="info" title={VISION_LABELS[vision].note}>
          A review simulation, not a diagnosis — dichromacy, which is about a quarter of
          colour-vision deficiency. The clinical status colours are simulated here too, which is the
          point: they are the ones that must stay distinguishable.
        </Callout>
      )}

      <p className="body-sm">{draft}</p>
      <Preview
        label={`${active.name} — ${theme}, ${density} density · ${draft}`}
        tokens={tokens}
        theme={theme}
        density={density}
        className={settling ? "zb-settling" : undefined}
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section
            aria-labelledby="pg-review"
            className="min-w-0 space-y-3 rounded-lg border border-[var(--zb-border)] bg-[var(--zb-surface)] p-4"
          >
            <h3 id="pg-review" className="text-[0.8125rem] font-semibold">
              Patient review
            </h3>
            <ZoBlocksHost mode={theme === "dark" ? "dark" : "light"} className={styles.sample}>
              <Tabs
                aria-label="Patient review"
                className="[&_[role=tabpanel]]:min-h-40"
                items={[
                  {
                    key: "note",
                    label: "Review note",
                    children: (
                      <div className="space-y-3">
                        <p className="text-sm">
                          Check <a href="#pg-detail">observation details</a> before adding a note.
                        </p>
                        <Input
                          label="Review note"
                          className={styles.focusExample}
                          value={note}
                          onChange={(event) => {
                            setNote(event.target.value);
                            setSaved(false);
                          }}
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <Button type="primary" onClick={() => setSaved(true)}>
                            Save sample note
                          </Button>
                          <Button
                            onClick={() => {
                              setNote("");
                              setSaved(false);
                            }}
                          >
                            Clear note
                          </Button>
                          {saved && <span role="status">Sample note saved in this preview.</span>}
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: "summary",
                    label: "History",
                    children: (
                      <Timeline
                        aria-label="Admission history"
                        items={[
                          { key: "admit", content: "Admitted to ward 4B" },
                          { key: "review", content: "Consultant review" },
                          { key: "discharge", content: "Discharge planned" },
                        ]}
                      />
                    ),
                  },
                ]}
              />
            </ZoBlocksHost>
          </section>

          <section
            aria-labelledby="pg-detail"
            className="min-w-0 space-y-3 rounded-lg border border-[var(--zb-border)] bg-[var(--zb-surface)] p-4"
          >
            <h3 id="pg-detail" className="text-[0.8125rem] font-semibold">
              Detail
            </h3>
            <Accordion
              items={[
                {
                  key: "obs",
                  label: "Observations",
                  // `summary` is the slot that makes a collapsed row worth
                  // reading: a header saying only "Observations" costs an
                  // interaction to learn anything.
                  summary: "K⁺ 5.9 mmol/L · high",
                  children: (
                    <p className="flex flex-wrap items-center gap-2">
                      Serum potassium 5.9 mmol/L · reference 3.5–5.1
                      <ClinicalStatus scale="criticality" step="high" />
                    </p>
                  ),
                },
                {
                  key: "meds",
                  label: "Medications",
                  summary: "None active",
                  children: "No active prescriptions",
                },
              ]}
            />
          </section>

          <section
            aria-labelledby="pg-follow-up"
            className="min-w-0 space-y-3 rounded-lg border border-[var(--zb-border)] bg-[var(--zb-surface)] p-4"
          >
            <h3 id="pg-follow-up" className="text-[0.8125rem] font-semibold">
              Follow-up date
            </h3>
            <div className="overflow-x-auto p-1">
              <DatePicker
                variant="calendar"
                defaultValue={sampleFollowUpDate}
                now={sampleVisitDate}
              />
            </div>
          </section>

          <section
            aria-labelledby="pg-flags"
            className="min-w-0 space-y-3 rounded-lg border border-[var(--zb-border)] bg-[var(--zb-surface)] p-4"
          >
            <h3 id="pg-flags" className="text-[0.8125rem] font-semibold">
              Flags
            </h3>
            {/*
              A flex column, not `space-y`. `Switch` is inline-level, so three
              of them flowed onto one line and the labels ran into the next
              control — `space-y` adds a top margin, which does nothing to
              separate boxes that are sharing a line. The third value is the
              component's whole clinical contribution: a binary control cannot
              tell "no" from "nobody asked".
            */}
            <div className="flex flex-col items-start gap-3">
              <Switch id="pg-precautions" label="Contact precautions" value={true} />
              <Switch id="pg-directive" label="Advance directive" value="unknown" />
              <Switch id="pg-consent" label="Research consent" value={false} />
            </div>
          </section>
        </div>
      </Preview>

      <Panel
        title="Use this theme"
        description="Link the live stylesheet and set the selected mode and density on your document."
        actions={snippet ? <CopyButton value={snippet}>Copy setup</CopyButton> : undefined}
      >
        {snippet ? (
          <pre className="instrument overflow-x-auto p-4 font-mono text-[0.6875rem] leading-relaxed">
            {snippet}
          </pre>
        ) : (
          <p className="body-sm flex flex-wrap items-center gap-2 text-graphite">
            {active.liveVersion === null && <StatusChip tone="warn">draft</StatusChip>}
            {active.liveVersion === null
              ? "Publish this theme to get its stylesheet URL."
              : "The stylesheet URL is unavailable."}
          </p>
        )}
      </Panel>
    </div>
  );
}

function setupSnippet(url: string, theme: ThemeName, density: Density): string {
  return [
    "<!doctype html>",
    `<html lang="en" data-zb-theme="${theme}" data-zb-density="${density}">`,
    "  <head>",
    '    <meta charset="utf-8">',
    "    <title>ZoBlocks theme</title>",
    `    <link rel="stylesheet" href="${url}">`,
    "  </head>",
    "  <body></body>",
    "</html>",
  ].join("\n");
}
