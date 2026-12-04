# @zoblocks/bridge-core

The framework-independent contract behind ZoBlocks theme bridges.

`@zoblocks/bridge-core` defines how a UI framework's resolved theme becomes ZoBlocks CSS custom properties. It provides the shared mapping contract, token validation, token-reading utilities, and an optional React hook for keeping inverse theme mappings synchronized.

Framework-specific implementations are provided separately:

- [`@zoblocks/bridge-antd`](https://www.npmjs.com/package/@zoblocks/bridge-antd)
- [`@zoblocks/bridge-mui`](https://www.npmjs.com/package/@zoblocks/bridge-mui)

Part of [ZoBlocks](https://zoblocks.design).

## Installation

```bash
npm install @zoblocks/bridge-core
```

The package depends on `@zoblocks/tokens`. React is an optional peer dependency, required only when using `useZoBlocksTokens`.

## What it does

A bridge reads a framework's resolved theme and produces a patch of ZoBlocks CSS custom properties.

```text
Framework theme
      |
      v
  Bridge mapping
      |
      v
  TokenPatch
      |
      v
ZoBlocks CSS custom properties
```

The contract deliberately operates on CSS custom properties rather than framework components. It does not replace components, remap component props, or restrict component capabilities to a shared framework interface.

## Public API

### Bridge contract

| Export             | Purpose                                                          |
| ------------------ | ---------------------------------------------------------------- |
| `BridgeDefinition` | Type describing a framework bridge                               |
| `TokenPatch`       | CSS custom-property declarations produced by a bridge            |
| `resolvePatch()`   | Combines semantic mappings and component-specific derived values |
| `compact()`        | Removes undefined and empty values                               |
| `MIN_TARGET_PX`    | Minimum 44px interaction target                                  |
| `targetFloor()`    | Clamps a host-provided target to at least 44px                   |
| `concentric()`     | Calculates related outer and inner radii                         |

A `BridgeDefinition` describes the framework, supported version, mapping function, optional component-specific geometry, and explicitly unmapped tokens.

```ts
import { resolvePatch, type BridgeDefinition } from "@zoblocks/bridge-core";

interface HostTheme {
  primary: string;
  borderRadius: number;
}

const bridge: BridgeDefinition<HostTheme> = {
  id: "example",
  framework: "Example UI",
  supports: "1",
  unmapped: [],

  map(theme) {
    return {
      "--zb-accent": theme.primary,
    };
  },

  components: {
    tabs: (theme) => ({
      "--zb-tabs-track-radius": `${theme.borderRadius + 2}px`,
      "--zb-tabs-thumb-radius": `${theme.borderRadius}px`,
    }),
  },
};

const patch = resolvePatch(bridge, {
  primary: "#087f6e",
  borderRadius: 6,
});

// Apply the returned patch to a wrapper element's style.
```

The example illustrates the contract; production framework integrations should use their corresponding published bridge package.

### Token verification

| Export                 | Purpose                                                         |
| ---------------------- | --------------------------------------------------------------- |
| `verifyPatch()`        | Reports clinical, unknown, and contrast violations              |
| `assertBridgeOutput()` | Throws when a patch writes forbidden clinical or unknown tokens |
| `clinicalViolations()` | Identifies tokens that must not be overridden                   |
| `unknownTokens()`      | Identifies tokens outside the published surface                 |
| `contrastViolations()` | Reports checked foreground/background contrast failures         |

```ts
import { verifyPatch, assertBridgeOutput } from "@zoblocks/bridge-core";

const patch = {
  "--zb-accent": "#087f6e",
  "--zb-text": "#222222",
};

const result = verifyPatch(patch);

if (!result.ok) {
  console.error(result.clinical, result.unknown);
}

// Throws if the bridge writes clinical or unknown tokens.
assertBridgeOutput("example", patch);

// Host contrast issues are reported separately.
// They do not make result.ok false.
console.log(result.contrast);
```

**Clinical token protection:** Framework semantic colours must not overwrite ZoBlocks clinical status and identity signals. These tokens are classified as non-bridgeable in the generated token surface.

Contrast violations are reported separately because they depend on the host's chosen theme. The bridge does not treat them as a defect in its own mapping.

### Reading resolved ZoBlocks tokens

`resolveZoBlocksTokens()` reads computed CSS custom properties from an element.

```ts
import { resolveZoBlocksTokens, toPx, toMs } from "@zoblocks/bridge-core";

const tokens = resolveZoBlocksTokens();

const scopedTokens = resolveZoBlocksTokens(document.querySelector("[data-zb-brand='northwind']"));

const radius = toPx(tokens["--zb-radius"]);
const duration = toMs(tokens["--zb-duration"]);
```

Reading is scoped to the supplied element, allowing multiple brands to coexist on the same page.

The readable token set is exposed through `READABLE_TOKENS` and `ReadableToken`. It contains semantic theme tokens, not clinical status or identity tokens.

`resolveZoBlocksTokens()` returns an empty object when no browser DOM is available.

### React hook

`useZoBlocksTokens()` is the optional React integration for applications that need to keep a framework theme synchronized with resolved ZoBlocks tokens.

```tsx
"use client";

import { useZoBlocksTokens } from "@zoblocks/bridge-core";

export function HostThemeSync() {
  const tokens = useZoBlocksTokens({
    fallback: {
      "--zb-accent": "#087f6e",
    },
  });

  // Use the resolved values to configure your host framework theme.
  return <div data-accent={tokens["--zb-accent"]}>Theme synchronized</div>;
}
```

Options:

| Option     | Description                                                                   |
| ---------- | ----------------------------------------------------------------------------- |
| `fallback` | Initial token values used during server rendering and the first client render |
| `scope`    | Optional React ref to read tokens from a specific brand subtree               |

The hook observes theme attributes and stylesheet changes, including stylesheets loaded after hydration. It merges resolved values over the supplied fallback.

The hook requires React and a browser environment for live updates. Its initial fallback supports consistent server and client rendering.

## Compatibility

| Requirement                  | Supported range                   |
| ---------------------------- | --------------------------------- |
| Node.js                      | `>=20.11.0`                       |
| React peer dependency        | `^18.2.0 \|\| ^19.0.0` (optional) |
| Runtime framework dependency | None                              |

React is only required when importing the React hook. The core contract, token utilities, and verification functions do not require React.

Framework-specific version compatibility belongs to the corresponding bridge package.

## Entry points

| Import                               | Description                                                |
| ------------------------------------ | ---------------------------------------------------------- |
| `@zoblocks/bridge-core`              | Public contract, validation, token reading, and React hook |
| `@zoblocks/bridge-core/package.json` | Package metadata                                           |

## Development

From the ZoBlocks monorepo:

```bash
pnpm --filter @zoblocks/bridge-core typecheck
pnpm --filter @zoblocks/bridge-core test
pnpm --filter @zoblocks/bridge-core build
```

## License

MIT
