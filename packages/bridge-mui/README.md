# @zoblocks/bridge-mui

Theme bridge between [Material UI 9](https://mui.com/material-ui/) and ZoBlocks.

`@zoblocks/bridge-mui` connects the resolved Material UI theme to ZoBlocks CSS custom properties, allowing ZoBlocks components to adopt the host application's design language. It also supports the reverse direction: applying a ZoBlocks brand to a Material UI application.

Part of [ZoBlocks](https://zoblocks.design).

## Installation

```bash
npm install @zoblocks/bridge-mui @mui/material
```

Compatibility:

| Dependency      | Supported version      |
| --------------- | ---------------------- |
| `@mui/material` | `^9.0.0`               |
| `react`         | `^18.2.0 \|\| ^19.0.0` |
| Node.js         | `>=20.11.0`            |

The package depends on `@zoblocks/bridge-core`.

## Choose the direction

There are two ways to use the bridge:

| Integration            | Component             | Direction              |
| ---------------------- | --------------------- | ---------------------- |
| Material UI host theme | `MuiBridge`           | Material UI → ZoBlocks |
| ZoBlocks brand         | `ZoBlocksMuiProvider` | ZoBlocks → Material UI |

Use `MuiBridge` when ZoBlocks components should follow an existing Material UI theme.

Use `ZoBlocksMuiProvider` when Material UI components should follow a brand configured through ZoBlocks.

Choose the integration that matches the theme you want to own the application.

## Material UI → ZoBlocks

### MuiBridge

`MuiBridge` reads the resolved theme from Material UI's `ThemeProvider` and applies the corresponding ZoBlocks CSS custom properties to a wrapper element.

```tsx
"use client";

import { createTheme, ThemeProvider } from "@mui/material/styles";
import { MuiBridge } from "@zoblocks/bridge-mui";

const theme = createTheme({
  palette: {
    primary: { main: "#087f6e" },
  },
});

export function App() {
  return (
    <ThemeProvider theme={theme}>
      <MuiBridge>
        <YourZoBlocksComponents />
      </MuiBridge>
    </ThemeProvider>
  );
}
```

The bridge must be rendered inside a Material UI `ThemeProvider` so it can read the resolved theme through `useTheme()`.

By default, the wrapper is a `div`. Use `as="span"` when a block element would break the surrounding layout.

```tsx
<MuiBridge as="span" className="clinical-panel">
  <YourZoBlocksComponents />
</MuiBridge>
```

The wrapper receives `data-zb-bridge="mui"`.

### useMuiTokens

For applications that need to provide their own wrapper, `useMuiTokens()` exposes the resolved token patch.

```tsx
"use client";

import * as React from "react";
import { useMuiTokens } from "@zoblocks/bridge-mui";

export function CustomHost() {
  const patch = useMuiTokens();

  return <div style={patch as React.CSSProperties}>Your ZoBlocks content</div>;
}
```

Use this hook inside a Material UI `ThemeProvider`.

## ZoBlocks → Material UI

### ZoBlocksMuiProvider

`ZoBlocksMuiProvider` reads resolved ZoBlocks brand tokens and converts matching values into a Material UI theme.

```tsx
"use client";

import { ZoBlocksMuiProvider } from "@zoblocks/bridge-mui";

export function App() {
  return (
    <ZoBlocksMuiProvider>
      <YourMuiApp />
    </ZoBlocksMuiProvider>
  );
}
```

Your Material UI components receive the derived theme through an internal `ThemeProvider`.

The provider composes with an existing Material UI theme. It preserves host configuration such as spacing, breakpoints and deliberate typography variant customizations while deriving the supported palette, shape and typography values from ZoBlocks.

### Provider options

| Option     | Description                                                                 |
| ---------- | --------------------------------------------------------------------------- |
| `fallback` | ZoBlocks token values used for server rendering and the first client render |
| `scope`    | React ref identifying the element whose brand tokens should be read         |
| `override` | Material UI theme options merged over the derived theme                     |

Example with a server-rendering fallback and a deliberate host override:

```tsx
<ZoBlocksMuiProvider
  fallback={{
    "--zb-accent": "#087f6e",
    "--zb-text": "#172b27",
    "--zb-surface": "#ffffff",
  }}
  override={{
    palette: {
      primary: {
        main: "#075e50",
      },
    },
  }}
>
  <YourMuiApp />
</ZoBlocksMuiProvider>
```

Provide fallback values matching the brand being rendered on the server to avoid an initial flash of the default palette.

Use `scope` when the brand is applied to a subtree rather than the document root.

## Mapping coverage

The bridge maps values only where the framework token has a meaningful ZoBlocks counterpart. Unmapped values retain ZoBlocks' own stylesheet fallbacks rather than receiving approximate mappings.

### Material UI → ZoBlocks

The forward mapping includes:

| Category   | Material UI tokens                                                        | ZoBlocks tokens                                 |
| ---------- | ------------------------------------------------------------------------- | ----------------------------------------------- |
| Brand      | `palette.primary.main`, `dark`, `light`, `contrastText`                   | Accent, hover, subtle and text-on-accent tokens |
| Focus      | `palette.primary.main`                                                    | `--zb-focus-ring`                               |
| Text       | `palette.text.primary`, `secondary`, `disabled`                           | Text tokens                                     |
| Surfaces   | `palette.background.default`, `paper`                                     | Background, surface, raised and overlay tokens  |
| Borders    | `palette.divider`                                                         | `--zb-border`                                   |
| Shape      | `shape.borderRadius`                                                      | `--zb-radius`                                   |
| Typography | `typography.fontFamily`, `fontSize`                                       | Sans font and base text size                    |
| Motion     | `transitions.duration.shorter`, `standard`, `complex`, `easing.easeInOut` | Duration and easing tokens                      |
| Elevation  | `shadows[1]`, `shadows[4]`, `shadows[8]`                                  | Small, default and large shadow tokens          |

Tabs also receive derived concentric geometry from the host's border radius.

Some mappings are deliberate approximations. For example, MUI's `palette.text.disabled` supplies ZoBlocks' subtle text value because MUI does not define a separate tertiary text colour. MUI's `palette.primary.light` supplies the accent-subtle value, although it is a lighter brand shade rather than a background wash.

### ZoBlocks → Material UI

The inverse mapping writes matching values for:

- Primary palette colours, when `--zb-accent` is available
- Text colours
- Background and surface colours
- Divider colour
- Base border radius
- Font family and base font size

The inverse mapping intentionally writes only tokens with an honest counterpart. It does not attempt to populate Material UI's entire theme.

### Intentionally unmapped

Material UI has several theme concepts that do not have direct ZoBlocks counterparts. These values remain unmapped rather than being inferred.

The following ZoBlocks tokens are explicitly unmapped:

- Clinical status: `--zb-status-critical`, `--zb-status-high`, `--zb-status-low`, `--zb-status-normal`, `--zb-status-unknown`
- Identity flags: `--zb-flag-deceased`, `--zb-flag-restricted`, `--zb-flag-provisional`
- Background scale: `--zb-bg-subtle`, `--zb-bg-muted`
- Radius scale: `--zb-radius-sm`, `--zb-radius-lg`
- Border strength: `--zb-border-strong`
- Density: `--zb-density-target`, `--zb-density-font`
- Typography: `--zb-font-mono`
- Brand border: `--zb-accent-border`

These limitations reflect differences in the frameworks:

- **Background scale:** MUI provides `background.default` and `background.paper`, but no intermediate background scale.
- **Radius scale:** MUI provides one global `shape.borderRadius`, so only the base radius is mapped.
- **Density:** MUI sizes controls individually rather than exposing one global hit-target token.
- **Typography:** MUI's theme does not provide a dedicated monospace font token.
- **Brand border:** MUI's primary palette does not provide a corresponding primary border step.

Clinical status and identity signals are never mapped in either direction.

Material UI's `palette.error`, `palette.warning`, `palette.success`, and `palette.info` are deliberately excluded from the inverse mapping.

Clinical signals carry meaning and validated visual guarantees that framework semantic colours do not necessarily preserve. The bridge must not turn a host's validation colour into a clinical status, or a clinical status into a generic form-validation colour.

## Safety and verification

Every resolved forward patch is checked through `assertBridgeOutput()` from `@zoblocks/bridge-core`.

A bridge attempting to write a non-bridgeable clinical token or an unknown ZoBlocks token throws rather than silently overriding it.

Contrast violations are reported separately by the core verification utilities. They identify host theme combinations that fall below the checked accessibility contrast thresholds; they do not cause the bridge to rewrite the host's palette.

## Entry points

| Import                            | Description                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------ |
| `@zoblocks/bridge-mui`            | `MuiBridge`, `useMuiTokens`, `ZoBlocksMuiProvider`, and public mapping exports |
| `@zoblocks/bridge-mui/definition` | `muiBridge` and `MuiTheme`                                                     |
| `@zoblocks/bridge-mui/inverse`    | `toMuiTheme`, `MuiThemeOptions`, and `NOT_PUSHED_TO_MUI`                       |

## Next.js setup

For Next.js App Router and Pages Router examples, including Material UI cache provider setup and SSR configuration, see the [ZoBlocks UI library setup guide](https://zoblocks.design/docs).

## Development

From the ZoBlocks monorepo:

```bash
pnpm --filter @zoblocks/bridge-mui typecheck
pnpm --filter @zoblocks/bridge-mui test
pnpm --filter @zoblocks/bridge-mui build
```

## License

MIT
