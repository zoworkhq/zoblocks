"use client";

import { useState } from "react";
import { Wand2 } from "lucide-react";
import {
  ANCHOR_STEP,
  RAMP_STEPS,
  VISION_KINDS,
  VISION_LABELS,
  generateRamp,
  simulateVision,
  type VisionKind,
} from "@zoblocks/theme";
import { contrastBetween, hue, hueDistance, parseHex } from "@zoblocks/tokens/validate";
import { saveBrandAction } from "@/lib/actions";
import { ActionForm } from "@/components/action-form";
import {
  AxisGroup,
  Button,
  Callout,
  ColorField,
  Panel,
  SubmitButton,
  StatusChip,
  Verdict,
} from "@/components/ui";
import { cn } from "@/lib/utils";

type Ramp = Record<string, string>;

const STEP_USAGE: Record<number, string> = {
  50: "Light theme: subtle background and wash",
  100: "Light theme: muted background",
  200: "Light theme: accent border · Dark theme: button hover",
  300: "Dark theme: primary button and focus ring",
  400: "Supporting shade",
  500: "Supporting shade",
  600: "Your original brand colour · Light theme: focus ring",
  700: "Light theme: primary button",
  800: "Light theme: button hover",
  900: "Dark supporting shade",
  950: "Darkest shade",
};

type TextSize = "small" | "large";
type ContrastRating = "AA" | "AAA" | null;

function getContrastRating(ratio: number | undefined, size: TextSize): ContrastRating {
  if (ratio === undefined) return null;

  const aaaThreshold = size === "small" ? 7 : 4.5;
  const aaThreshold = size === "small" ? 4.5 : 3;

  if (ratio >= aaaThreshold) return "AAA";
  if (ratio >= aaThreshold) return "AA";

  return null;
}

/**
 * The brand ramp is generated from one original brand colour at step 600.
 * Every derived shade is read-only. The complete ramp is shown under different
 * colour-vision simulations, alongside the locked clinical status colours.
 */
export function BrandEditor({
  themeId,
  ramp: saved,
  /** Resolved status colours, so the simulation can make the clinical point. */
  status,
  canWrite,
  reason,
}: {
  themeId: string;
  ramp: Ramp;
  status: Record<string, string>;
  canWrite: boolean;
  reason?: string;
}) {
  const [ramp, setRamp] = useState<Ramp>(saved);
  const [vision, setVision] = useState<VisionKind | "none">("none");
  const [brandColourInput, setBrandColourInput] = useState(saved[String(ANCHOR_STEP)] ?? "#1d63c9");
  const [brandColourError, setBrandColourError] = useState("");
  const dirty = JSON.stringify(ramp) !== JSON.stringify(saved);

  const setBrandColour = (value: string) => {
    setBrandColourInput(value);
    setBrandColourError("");
  };

  const regenerate = () => {
    const value = brandColourInput.trim();
    const next = generateRamp(value);

    if (!next) {
      setBrandColourError("Enter a valid HEX colour, for example #1D63C9.");
      return;
    }

    setRamp(Object.fromEntries(Object.entries(next)));
    setBrandColourInput(next[ANCHOR_STEP] ?? value.toUpperCase());
    setBrandColourError("");
  };

  const show = (hex: string) => (vision === "none" ? hex : (simulateVision(hex, vision) ?? hex));

  return (
    <ActionForm
      action={saveBrandAction}
      className="space-y-5"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3 pt-5">
          <p className="body-sm text-graphite">
            {dirty ? "Unsaved changes." : "Saved."} Step {ANCHOR_STEP} is your brand colour; the
            rest are derived.
          </p>

          <div className="flex items-center gap-2">
            <SubmitButton reason={reason} pendingLabel="Checking…">
              Save ramp
            </SubmitButton>
          </div>
        </div>
      }
    >
      <input type="hidden" name="themeId" value={themeId} />
      <input type="hidden" name="ramp" value={JSON.stringify(ramp)} />

      <div className="space-y-5">
        <div className="space-y-3">
          <AxisGroup
            label="Colour vision"
            value={vision}
            onChange={setVision}
            options={[
              { value: "none" as const, label: "Normal" },
              ...VISION_KINDS.map((kind) => ({
                value: kind,
                label: VISION_LABELS[kind].label,
              })),
            ]}
          />
          {vision !== "none" && (
            <Callout tone="info" title={VISION_LABELS[vision].note}>
              A simulation for review, not a diagnosis. It models <em>dichromacy</em> — a cone
              absent — which is about a quarter of colour-vision deficiency; the commoner anomalous
              forms sit between this and the original. A palette that still reads here reads for
              everyone.
            </Callout>
          )}
        </div>
        <Panel
          title="Brand ramp"
          description="Eleven steps. Every pair they take part in is checked in light, dark and high contrast before this theme can be published. High-contrast mode uses dedicated accent colours rather than the brand ramp."
        >
          {/* Brand Information */}
          <div className="space-y-2 pt-1 pb-3">
            {/* Brand Information table */}
            <div className="grid grid-cols-1 md:grid-cols-2">
              {/* Table headings */}
              <div className="bg-surface px-2 py-2">
                <h3 className="text-sm font-semibold text-ink">Brand Information</h3>
              </div>

              <div className="bg-surface px-2 py-2">
                <h3 className="text-sm font-semibold text-ink">Brand Color</h3>
              </div>

              {/* Brand Information cell */}
              <div className="px-2 py-2">
                <p className="text-sm text-graphite">
                  Enter your original brand colour, then select Regenerate from 600 to generate the
                  remaining ten shades.
                </p>
              </div>
              {/* Brand Color cell */}
              <div className="px-2 py-2">
                <ColorField
                  id="brand-colour"
                  label="Brand colour"
                  value={brandColourInput}
                  onChange={setBrandColour}
                  disabled={!canWrite}
                  invalid={Boolean(brandColourError)}
                  describedBy={brandColourError ? "brand-colour-error" : undefined}
                />

                {brandColourError && (
                  <p id="brand-colour-error" className="mt-2 text-sm text-danger" role="alert">
                    {brandColourError}
                  </p>
                )}
              </div>
            </div>

            {/* Regenerate button aligned to the right */}
            <div className="flex justify-end">
              <Button type="button" variant="secondary" onClick={regenerate} reason={reason}>
                <Wand2 aria-hidden="true" className="size-3.5" />
                Regenerate from {ANCHOR_STEP}
              </Button>
            </div>
          </div>

          {/* Horizontal colour ramp preview */}
          <div className="preview-region space-y-4 px-2 pt-2 pb-4">
            <div
              className="flex overflow-hidden rounded-lg border border-rule-strong"
              role="img"
              aria-label={
                vision === "none"
                  ? "The brand ramp, light to dark"
                  : `The brand ramp under ${VISION_LABELS[vision].label}`
              }
            >
              {RAMP_STEPS.map((step) => {
                const value = ramp[String(step)];

                return (
                  <span
                    key={step}
                    title={`${step} · ${value ?? "—"}`}
                    className={cn(
                      "h-11 flex-1",
                      step === ANCHOR_STEP && "ring-2 ring-inset ring-ink",
                    )}
                    style={{
                      background: value ? show(value) : "transparent",
                    }}
                  />
                );
              })}
            </div>

            {/* Ramp details table */}
            <div className="rounded-lg border border-rule">
              <table className="w-full table-fixed border-collapse text-left">
                <thead>
                  <tr className="border-b border-rule bg-surface">
                    <th className="w-[7%] px-2 py-3 text-xs font-semibold text-ink">Step</th>

                    <th className="w-[13%] px-2 py-3 text-xs font-semibold text-ink">HEX Value</th>

                    <th className="w-[35%] px-2 py-3 text-xs font-semibold text-ink">Definition</th>

                    <th className="w-[45%] px-2 py-3 text-xs font-semibold text-ink">
                      Colour Information
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {RAMP_STEPS.map((step) => {
                    const value = ramp[String(step)];

                    if (!value) return null;

                    const whiteRatio = contrastBetween("#FFFFFF", value);
                    const blackRatio = contrastBetween("#000000", value);

                    return (
                      <tr key={step} className="border-b border-rule last:border-b-0">
                        {/* Step */}
                        <td className="px-4 py-3">
                          <div className="flex flex-col items-start gap-1">
                            <span className="font-mono text-sm font-semibold text-ink">{step}</span>

                            {step === ANCHOR_STEP && (
                              <StatusChip tone="accent">
                                <span className="-ml-2">Brand</span>
                              </StatusChip>
                            )}
                          </div>
                        </td>

                        {/* HEX Value - read only for every step, including 600 */}
                        <td className="px-4 py-3">
                          <code className="font-mono text-xs text-graphite">
                            {value.toUpperCase()}
                          </code>
                        </td>

                        {/* Existing ZoBlocks definition */}
                        <td className="px-4 py-3 text-xs text-graphite">{STEP_USAGE[step]}</td>
                        {/* Colour Information */}
                        <td className="px-4 py-3">
                          <div
                            className="mr-1 rounded-md p-3"
                            style={{ backgroundColor: show(value) }}
                          >
                            <div className="grid grid-cols-[1rem_minmax(0,1fr)] items-center gap-x-3">
                              {/* Brand colour marker */}
                              <div className="flex items-center justify-center">
                                {step === ANCHOR_STEP && (
                                  <span
                                    aria-label="Original brand colour"
                                    title="Original brand colour"
                                    className="size-4 rounded-[2px] border-2 border-white ring-1 ring-black/20"
                                  />
                                )}
                              </div>

                              {/* White and black text information */}
                              <div className="space-y-2">
                                {/* White text row */}
                                <div className="flex items-center justify-end gap-x-6">
                                  <div
                                    className="flex items-center gap-x-3"
                                    style={{ color: "#FFFFFF" }}
                                  >
                                    {(["small", "large"] as const).map((size) => {
                                      const rating = getContrastRating(whiteRatio, size);

                                      return rating ? (
                                        <span
                                          key={size}
                                          className={cn(
                                            "font-semibold",
                                            size === "small" ? "text-[0.625rem]" : "text-xs",
                                          )}
                                        >
                                          {rating}
                                        </span>
                                      ) : null;
                                    })}
                                  </div>

                                  <span
                                    className="font-mono text-xs leading-5 tracking-normal tabular-nums whitespace-nowrap"
                                    style={{ color: "#FFFFFF" }}
                                  >
                                    {whiteRatio !== undefined ? whiteRatio.toFixed(2) : "—"}
                                  </span>
                                </div>

                                {/* Black text row */}
                                <div className="flex items-center justify-end gap-x-6">
                                  <div
                                    className="flex items-center gap-x-3"
                                    style={{ color: "#000000" }}
                                  >
                                    {(["small", "large"] as const).map((size) => {
                                      const rating = getContrastRating(blackRatio, size);

                                      return rating ? (
                                        <span
                                          key={size}
                                          className={cn(
                                            "font-semibold",
                                            size === "small" ? "text-[0.625rem]" : "text-xs",
                                          )}
                                        >
                                          {rating}
                                        </span>
                                      ) : null;
                                    })}
                                  </div>

                                  <span
                                    className="font-mono text-xs leading-5 tracking-normal tabular-nums whitespace-nowrap"
                                    style={{ color: "#000000" }}
                                  >
                                    {blackRatio !== undefined ? blackRatio.toFixed(2) : "—"}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </Panel>

        <StatusUnderVision status={status} vision={vision} />
      </div>
    </ActionForm>
  );
}

/**
 * The clinical colours, under the same simulation.
 *
 * Not editable and deliberately on this screen. A customer looking at their own
 * ramp under deuteranopia is exactly the moment the rule "you may not change
 * what critical looks like" stops sounding like a limitation and starts
 * sounding like the reason they bought a clinical design system.
 */
function StatusUnderVision({
  status,
  vision,
}: {
  status: Record<string, string>;
  vision: VisionKind | "none";
}) {
  const entries = Object.entries(status);
  if (entries.length === 0) return null;

  const show = (hex: string) => (vision === "none" ? hex : (simulateVision(hex, vision) ?? hex));

  /*
   * High against low, measured two ways, because one of them is not enough.
   *
   * The first version of this reported the contrast ratio alone and claimed
   * that "when hue stops being reliable, lightness still carries the
   * direction". Running it proved that wrong: under deuteranopia ZoBlocks's
   * `high` becomes an olive and `low` a blue — clearly different — while their
   * *luminance* ratio is 1.27:1, which is nothing. The pair survives red-green
   * deficiency by hue, not by lightness, because 60° of separation puts them on
   * the blue-yellow axis that red-green deficiency leaves intact. That is the
   * actual mechanism, and it is a better story than the one that was written.
   *
   * Both numbers are shown. Hue distance is what the 60° rule is about; the
   * contrast ratio is what is left when hue goes entirely, and it is honestly
   * small — which is why no ZoBlocks component has ever used colour alone.
   */
  const high = status["status.high"];
  const low = status["status.low"];
  const pair =
    high && low
      ? {
          hue: hueDistance(hue(parseHex(show(high))!), hue(parseHex(show(low))!)),
          contrast: contrastBetween(show(high), show(low)),
        }
      : undefined;

  return (
    <Panel
      title="Clinical status, for comparison"
      description="Locked to every theme and every framework bridge. Shown here under the same simulation, because this is what the lock is for."
    >
      <ul className="flex flex-wrap gap-x-6 gap-y-3">
        {entries.map(([path, hex]) => (
          <li key={path} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-5 shrink-0 rounded ring-1 ring-rule-strong"
              style={{ background: show(hex) }}
            />
            <span className="text-[0.75rem]">
              <code className="font-mono text-[0.6875rem] text-graphite">
                {path.replace("status.", "")}
              </code>
              {vision !== "none" && (
                <span className="tabular ml-1.5 font-mono text-[0.625rem] text-graphite-soft">
                  {show(hex).toUpperCase()}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>

      {pair && (
        <div className="mt-4 space-y-2 border-t border-rule pt-3">
          <p className="eyebrow text-graphite-soft">
            High against low
            {vision === "none"
              ? " as drawn"
              : ` under ${VISION_LABELS[vision].label.toLowerCase()}`}
          </p>

          <dl className="flex flex-wrap gap-x-8 gap-y-2">
            <div className="flex items-baseline gap-2">
              <dt className="text-[0.75rem] text-graphite">Hue apart</dt>
              <dd className="tabular font-mono text-[0.8125rem] font-medium">
                {pair.hue.toFixed(0)}°
              </dd>
              <dd>
                <Verdict ok={pair.hue >= 60}>{pair.hue >= 60 ? "clears 60°" : "below 60°"}</Verdict>
              </dd>
            </div>
            {pair.contrast !== undefined && (
              <div className="flex items-baseline gap-2">
                <dt className="text-[0.75rem] text-graphite">Luminance</dt>
                <dd className="tabular font-mono text-[0.8125rem] font-medium">
                  {pair.contrast.toFixed(2)}:1
                </dd>
              </div>
            )}
          </dl>

          <p className="body-sm text-graphite">
            The 60° floor is what makes this pair survive red-green deficiency: it puts{" "}
            <em>high</em> and <em>low</em> on the blue-yellow axis, which protanopia and
            deuteranopia leave intact. Their <em>luminance</em> difference is small and always was —
            which is why no ZoBlocks component signals severity with colour alone. Every status also
            carries a word.
          </p>
        </div>
      )}
    </Panel>
  );
}
