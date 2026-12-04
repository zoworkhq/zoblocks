# @zoblocks/bridge-antd

Theme bridge between [Ant Design 6](https://ant.design/) and ZoBlocks.

`@zoblocks/bridge-antd` connects the resolved Ant Design theme to ZoBlocks CSS custom properties, allowing ZoBlocks components to adopt the host application's design language. It also supports the reverse direction: applying a ZoBlocks brand to an Ant Design application.

Part of [ZoBlocks](https://zoblocks.design).

## Installation

```bash
npm install @zoblocks/bridge-antd antd
```

Compatibility:

| Dependency | Supported version      |
| ---------- | ---------------------- |
| `antd`     | `^6.0.0`               |
| `react`    | `^18.2.0 \|\| ^19.0.0` |
| Node.js    | `>=20.11.0`            |

The package depends on `@zoblocks/bridge-core`.

## Choose the direction

There are two ways to use the bridge:

| Integration           | Component              | Direction             |
| --------------------- | ---------------------- | --------------------- |
| Ant Design host theme | `AntdBridge`           | Ant Design → ZoBlocks |
| ZoBlocks brand        | `ZoBlocksAntdProvider` | ZoBlocks → Ant Design |

Use `AntdBridge` when ZoBlocks components should follow an existing Ant Design theme.

Use `ZoBlocksAntdProvider` when Ant Design components should follow a brand configured through ZoBlocks.

These are separate integration paths; choose the one that matches the theme you want to own the application.

## Ant Design → ZoBlocks

### AntdBridge

`AntdBridge` reads the resolved theme from Ant Design's `ConfigProvider` and applies the corresponding ZoBlocks CSS custom properties to a wrapper element.

```tsx
"use client";

import { ConfigProvider } from "antd";
import { AntdBridge } from "@zoblocks/bridge-antd";

export function App() {
  return (
    <ConfigProvider theme={{ token: { colorPrimary: "#087f6e" } }}>
      <AntdBridge>
        <YourZoBlocksComponents />
      </AntdBridge>
    </ConfigProvider>
  );
}
```

The bridge must be rendered inside an Ant Design `ConfigProvider` so it can read the resolved theme through `theme.useToken()`.

By default, the wrapper is a `div`. Use `as="span"` when a block element would break the surrounding layout.

```tsx
<AntdBridge as="span" className="clinical-panel">
  <YourZoBlocksComponents />
</AntdBridge>
```

The wrapper receives `data-zb-bridge="antd"`.

### When is AntdBridge necessary?

If your Ant Design application uses `ConfigProvider` with `cssVar` enabled, ZoBlocks' CSS fallback chain can already resolve matching values without a JavaScript bridge.

`AntdBridge` is useful when Ant Design's theme values exist only in JavaScript, such as the default theme without CSS variables.

It is also necessary for scoped integration when multiple UI frameworks coexist. CSS fallback chains cannot reliably determine which framework owns a subtree; a mounted bridge can.

### useAntdTokens

For applications that need to provide their own wrapper, `useAntdTokens()` exposes the resolved token patch.

```tsx
"use client";

import * as React from "react";
import { useAntdTokens } from "@zoblocks/bridge-antd";

export function CustomHost() {
  const patch = useAntdTokens();

  return <div style={patch as React.CSSProperties}>Your ZoBlocks content</div>;
}
```

Use this hook inside an Ant Design `ConfigProvider`.

## ZoBlocks → Ant Design

### ZoBlocksAntdProvider

`ZoBlocksAntdProvider` reads resolved ZoBlocks brand tokens and converts matching values into an Ant Design theme.

```tsx
"use client";

import { ZoBlocksAntdProvider } from "@zoblocks/bridge-antd";

export function App() {
  return (
    <ZoBlocksAntdProvider>
      <YourAntdApp />
    </ZoBlocksAntdProvider>
  );
}
```

Your Ant Design components receive the derived theme through an internal `ConfigProvider`.

The provider composes with an existing Ant Design `ConfigProvider`. Nested provider configuration allows existing settings such as `componentSize` and locale to remain in place.

### Provider options

| Option     | Description                                                                 |
| ---------- | --------------------------------------------------------------------------- |
| `fallback` | ZoBlocks token values used for server rendering and the first client render |
| `scope`    | React ref identifying the element whose brand tokens should be read         |
| `override` | Ant Design token values merged over the derived theme                       |

Example with a server-rendering fallback and a deliberate host override:

```tsx
<ZoBlocksAntdProvider
  fallback={{
    "--zb-accent": "#087f6e",
    "--zb-text": "#172b27",
    "--zb-surface": "#ffffff",
  }}
  override={{
    colorPrimary: "#075e50",
  }}
>
  <YourAntdApp />
</ZoBlocksAntdProvider>
```

Provide fallback values matching the brand being rendered on the server to avoid an initial flash of the default palette.

Use `scope` when the brand is applied to a subtree rather than the document root.

## Mapping coverage

The bridge maps values only where the framework token has a meaningful ZoBlocks counterpart. Unmapped values retain ZoBlocks' own stylesheet fallbacks rather than receiving approximate mappings.

### Ant Design → ZoBlocks

The forward mapping includes:

| Category   | Ant Design tokens                                                                                  | ZoBlocks tokens                |
| ---------- | -------------------------------------------------------------------------------------------------- | ------------------------------ |
| Brand      | `colorPrimary`, `colorPrimaryHover`, `colorPrimaryBg`, `colorPrimaryBorder`                        | Accent tokens                  |
| Focus      | `colorPrimary`                                                                                     | `--zb-focus-ring`              |
| Text       | `colorText`, `colorTextSecondary`, `colorTextTertiary`, `colorTextLightSolid`                      | Text tokens                    |
| Surfaces   | `colorBgLayout`, `colorBgContainer`, `colorBgElevated`, `colorFillQuaternary`, `colorFillTertiary` | Background and surface tokens  |
| Borders    | `colorBorder`                                                                                      | `--zb-border`                  |
| Shape      | `borderRadiusSM`, `borderRadius`, `borderRadiusLG`                                                 | Radius tokens                  |
| Typography | `fontFamily`, `fontFamilyCode`, `fontSize`                                                         | Font and base text tokens      |
| Motion     | `motionDurationFast`, `motionDurationMid`, `motionDurationSlow`, `motionEaseInOut`                 | Duration and easing tokens     |
| Elevation  | `boxShadowTertiary`, `boxShadowSecondary`, `boxShadow`                                             | Shadow tokens                  |
| Density    | `controlHeight`, `fontSize`                                                                        | Density target and font tokens |

Tabs also receive derived concentric geometry from the host's border radius.

### ZoBlocks → Ant Design

The inverse mapping writes matching values for:

- Primary and accent colours
- Text colours
- Background and surface colours
- Border colour
- Border radii
- Font families and base font size
- Motion duration and easing

The inverse mapping intentionally writes only tokens with an honest counterpart. It does not attempt to populate Ant Design's entire token set.

### Intentionally unmapped

Clinical status and identity signals are never mapped in either direction.

The following ZoBlocks tokens are explicitly unmapped:

- `--zb-status-critical`
- `--zb-status-high`
- `--zb-status-low`
- `--zb-status-normal`
- `--zb-status-unknown`
- `--zb-flag-deceased`
- `--zb-flag-restricted`
- `--zb-flag-provisional`
- `--zb-border-strong`

Ant Design's `colorError`, `colorWarning`, `colorSuccess`, and `colorInfo` are also deliberately excluded from the inverse mapping.

Clinical signals carry meaning and validated visual guarantees that framework semantic colours do not necessarily preserve. The bridge must not turn a host's validation colour into a clinical status, or a clinical status into a generic form-validation colour.

Locale is not bridged either. ZoBlocks internationalized content is owned by `@zoblocks/intl`.

## Safety and verification

Every resolved forward patch is checked through `assertBridgeOutput()` from `@zoblocks/bridge-core`.

A bridge attempting to write a non-bridgeable clinical token or an unknown ZoBlocks token throws rather than silently overriding it.

Contrast violations are reported separately by the core verification utilities. They identify host theme combinations that fall below the checked accessibility contrast thresholds; they do not cause the bridge to rewrite the host's palette.

## Entry points

| Import                             | Description                                                                       |
| ---------------------------------- | --------------------------------------------------------------------------------- |
| `@zoblocks/bridge-antd`            | `AntdBridge`, `useAntdTokens`, `ZoBlocksAntdProvider`, and public mapping exports |
| `@zoblocks/bridge-antd/definition` | `antdBridge` and `AntdTokens`                                                     |
| `@zoblocks/bridge-antd/inverse`    | `toAntdTheme`, `AntdThemeConfig`, and `NOT_PUSHED_TO_ANTD`                        |

## Next.js setup

For Next.js App Router and Pages Router examples, including Ant Design style registry setup and SSR configuration, see the [ZoBlocks UI library setup guide](https://zoblocks.design/docs).

## Development

From the ZoBlocks monorepo:

```bash
pnpm --filter @zoblocks/bridge-antd typecheck
pnpm --filter @zoblocks/bridge-antd test
pnpm --filter @zoblocks/bridge-antd build
```

## License

MIT
