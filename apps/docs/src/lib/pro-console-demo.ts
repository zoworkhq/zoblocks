import {
  contrastBetween,
  floorForPair,
  generateRamp,
  resolveTheme,
  type RampStep,
} from "@zoblocks/tokens/validate";
import { themeAsBrand, validateTheme } from "@zoblocks/theme";
import { tokenSourceFrom } from "../../../../scripts/gen/tokens/load";
import primitive from "@zoblocks/tokens/tokens/primitive.json";
import shared from "@zoblocks/tokens/tokens/semantic/shared.json";
import light from "@zoblocks/tokens/tokens/semantic/light.json";
import dark from "@zoblocks/tokens/tokens/semantic/dark.json";
import highContrast from "@zoblocks/tokens/tokens/semantic/high-contrast.json";
import density from "@zoblocks/tokens/tokens/density.json";
import component from "@zoblocks/tokens/tokens/component.json";

const source = tokenSourceFrom({
  primitive,
  shared,
  light,
  dark,
  highContrast,
  density,
  component,
});

const BRANDS = [
  { name: "Slate", seed: "#42597f" },
  { name: "Mauve", seed: "#7d5570" },
  { name: "Clay", seed: "#9a6048" },
  { name: "Basil", seed: "#4f8459" },
  { name: "Seafoam", seed: "#abe0d7" },
] as const;

const CHECKS = [
  { id: "action", label: "Primary button label", fg: "text-on-accent", bg: "accent", kind: "text" },
  {
    id: "hover",
    label: "Hovered button label",
    fg: "text-on-accent",
    bg: "accent-hover",
    kind: "text",
  },
  { id: "focus", label: "Focus ring on background", fg: "focus-ring", bg: "bg", kind: "ui" },
] as const;

function surface(tokens: ReadonlyMap<string, string>) {
  return {
    ground: tokens.get("bg")!,
    sunk: tokens.get("bg-muted")!,
    ink: tokens.get("text")!,
    muted: tokens.get("text-muted")!,
    rule: tokens.get("border")!,
    ruleStrong: tokens.get("border-strong")!,
    accent: tokens.get("accent")!,
    accentHover: tokens.get("accent-hover")!,
    focusRing: tokens.get("focus-ring")!,
    accentInk: tokens.get("text-on-accent")!,
    accentSoft: tokens.get("accent-muted")!,
  };
}

export type DemoSurface = ReturnType<typeof surface>;

export interface DemoResult {
  name: string;
  seed: string;
  ramp: Record<RampStep, string>;
  surfaces: Record<"light" | "dark", DemoSurface>;
  readings: Array<{
    id: string;
    label: string;
    ink: string;
    ground: string;
    ratio: number;
    floor: number;
    ok: boolean;
  }>;
  passes: boolean;
  problemCount: number;
  version?: number;
}

/** Build the interactive examples from the same token source and gate as the console. */
export const demoResults: readonly DemoResult[] = (() => {
  let version = 7;
  const now = new Date().toISOString();
  return BRANDS.map(({ name, seed }) => {
    const ramp = generateRamp(seed)!;
    const slug = name.toLowerCase();
    const tokens = { ref: { brand: ramp } };
    const brand = themeAsBrand(slug, tokens);
    const lightTokens = resolveTheme(source, "light", brand);
    const surfaces = {
      light: surface(lightTokens),
      dark: surface(resolveTheme(source, "dark", brand)),
    };
    const verdict = validateTheme(source, slug, tokens, now);
    const readings = CHECKS.map(({ id, label, fg, bg, kind }) => {
      const ink = lightTokens.get(fg)!;
      const ground = lightTokens.get(bg)!;
      const ratio = contrastBetween(ink, ground) ?? 0;
      const floor = floorForPair("light", kind);
      return { id, label, ink, ground, ratio, floor, ok: ratio >= floor };
    });
    return {
      name,
      seed,
      ramp,
      surfaces,
      readings,
      passes: verdict.ok,
      problemCount: verdict.problems.length,
      version: verdict.ok ? version++ : undefined,
    };
  });
})();
