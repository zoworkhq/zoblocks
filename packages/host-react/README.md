# @zoblocks/host-react

Framework-neutral host primitives for ZoBlocks demos and application composition. A single component source can render using ZoBlocks reference controls, real Ant Design components, or real Material UI components.

Part of [ZoBlocks](https://zoblocks.design).

```bash
npm install @zoblocks/host-react
```

## What it provides

The package exposes six shared primitives:

- `Button`
- `Input`
- `Switch`
- `Checkbox`
- `Select`
- `Tabs`

The common API follows Ant Design's prop vocabulary. The Ant Design adapter is mostly a pass-through; the Material UI adapter translates differences between the two frameworks.

The package has three host implementations:

| Host        | Provider       | Implementation                                            |
| ----------- | -------------- | --------------------------------------------------------- |
| ZoBlocks    | `ZoBlocksHost` | ZoBlocks reference primitives styled with `--zb-*` tokens |
| Ant Design  | `AntdHost`     | Real Ant Design components                                |
| Material UI | `MuiHost`      | Real Material UI components                               |

Host selection is explicit. Import and mount the host you want; the package does not detect the framework automatically.

## Installation and compatibility

React is required. Ant Design and Material UI are optional peer dependencies: install the framework whose host you intend to use.

| Dependency  | Supported version      | Requirement              |
| ----------- | ---------------------- | ------------------------ |
| Node.js     | `>=20.11.0`            | Required                 |
| React       | `^18.2.0` or `^19.0.0` | Peer dependency          |
| Ant Design  | `^6.0.0`               | Optional peer dependency |
| Material UI | `^9.0.0`               | Optional peer dependency |

The Material UI host also relies on MUI's Emotion styling dependencies, which are installed with the normal Material UI setup.

## Choose a host

All hosts accept the same provider props: `mode`, `children`, and optional `className`.

### ZoBlocks

```tsx
"use client";

import { ZoBlocksHost } from "@zoblocks/host-react";

export function DemoPage() {
  return (
    <ZoBlocksHost mode="light">
      <MyDemo />
    </ZoBlocksHost>
  );
}
```

`ZoBlocksHost` uses ZoBlocks reference primitives and does not import Ant Design or Material UI. Its `mode` prop is accepted for API consistency but is not used to configure a separate theme.

Import the reference-host stylesheet in your application:

```tsx
import "@zoblocks/host-react/host.css";
```

The stylesheet provides structure and geometry. Colours, radii, focus rings, and motion are driven by `--zb-*` tokens, with literal fallbacks when tokens are unavailable.

### Ant Design

Install Ant Design if it is not already in your application:

```bash
npm install antd
```

Mount the Ant Design host:

```tsx
"use client";

import { AntdHost } from "@zoblocks/host-react/antd";

export function DemoPage() {
  return (
    <AntdHost mode="light">
      <MyDemo />
    </AntdHost>
  );
}
```

`AntdHost` configures Ant Design's `ConfigProvider` using its default or dark theme algorithm, then mounts `AntdBridge` and provides the Ant Design primitives.

It uses real Ant Design controls, including the button wave effect, rather than reproductions.

### Material UI

Install Material UI and its Emotion dependencies if they are not already in your application:

```bash
npm install @mui/material @emotion/react @emotion/styled
```

Mount the Material UI host:

```tsx
"use client";

import { MuiHost } from "@zoblocks/host-react/mui";

export function DemoPage() {
  return (
    <MuiHost mode="light">
      <MyDemo />
    </MuiHost>
  );
}
```

`MuiHost` creates a Material UI theme for the requested mode, then mounts `MuiBridge` and provides the Material UI primitives.

The adapter uses real Material UI controls, including the native button ripple behavior.

## Write a host-independent demo

Use `useHost()` to obtain the active primitive set. The same component source works under all three hosts:

```tsx
"use client";

import { useHost } from "@zoblocks/host-react";

export function MyDemo() {
  const { Button, Input, Switch, Checkbox, Select, Tabs } = useHost();

  return (
    <>
      <Tabs
        aria-label="Sections"
        items={[
          {
            key: "overview",
            label: "Overview",
            children: <p>Overview content</p>,
          },
          {
            key: "details",
            label: "Details",
            children: <p>Details content</p>,
          },
        ]}
      />

      <Button type="primary">Acknowledge</Button>

      <Input label="Note" placeholder="Add a note" />

      <Switch
        aria-label="Contact precautions"
        defaultChecked
        onChange={(checked) => console.log(checked)}
      />

      <Checkbox defaultChecked>Reviewed</Checkbox>

      <Select
        label="Ward"
        defaultValue="ward-a"
        options={[
          { value: "ward-a", label: "Ward A" },
          { value: "ward-b", label: "Ward B" },
        ]}
      />
    </>
  );
}
```

The host supplies the implementation through React context. A component can call `useHost()` without a host wrapper: the context defaults to the ZoBlocks primitives.

Use `useHostId()` when a demo needs to identify the active implementation:

```tsx
import { useHostId } from "@zoblocks/host-react";

function HostLabel() {
  const host = useHostId();
  return <span>Rendering with: {host}</span>;
}
```

The returned identifiers are `zoblocks`, `antd`, and `mui`.

## Shared component API

The contract deliberately stays small. It covers the controls that can be translated honestly between the supported hosts.

| Primitive  | Shared props                                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------------------------------- |
| `Button`   | `type`, `danger`, `disabled`, `size`, `htmlType`, `onClick`, `className`, `children`                                 |
| `Input`    | `value`, `defaultValue`, `placeholder`, `disabled`, `size`, `status`, `onChange`, `label`, `aria-label`, `className` |
| `Switch`   | `checked`, `defaultChecked`, `disabled`, `size`, `onChange`, `aria-label`, `className`                               |
| `Checkbox` | `checked`, `defaultChecked`, `indeterminate`, `disabled`, `onChange`, `className`, `children`                        |
| `Select`   | `value`, `defaultValue`, `options`, `disabled`, `size`, `onChange`, `label`, `aria-label`, `className`               |
| `Tabs`     | `items`, `activeKey`, `defaultActiveKey`, `onChange`, `className`, `aria-label`                                      |

### Buttons

- `type`: `primary`, `default`, or `text`.
- `size`: `small`, `middle`, or `large`.
- `htmlType`: `button`, `submit`, or `reset`.
- `danger` and `disabled` are supported.

The MUI adapter maps `primary` to `contained`, `default` to `outlined`, and `text` to `text`. It maps `danger` to MUI's `error` colour.

### Inputs

- Supports controlled `value` and uncontrolled `defaultValue`.
- `label` provides an associated field label.
- `status` accepts `error` or `warning`.
- `onChange` receives the input change event in every host.

Ant Design has no Material-style notched label, so its adapter places the label above the input. Material UI uses its outlined field label. The ZoBlocks implementation renders a conventional label above the field.

### Switches and checkboxes

Switches and checkboxes support controlled and uncontrolled values.

Both normalize their change callback to the next boolean value:

```tsx
<Switch
  checked={enabled}
  onChange={(nextEnabled) => setEnabled(nextEnabled)}
  aria-label="Enable feature"
/>
```

The callback does not receive a framework-specific event.

Checkboxes also support `indeterminate` and optional label content through `children`.

### Select

Options use a shared, deliberately narrow shape:

```tsx
const options = [
  { value: "ward-a", label: "Ward A" },
  { value: "ward-b", label: "Ward B", disabled: true },
];
```

`onChange` receives the selected value as a string. The adapters translate the option array into each framework's native representation.

### Tabs

Tabs use an array of items:

```tsx
const items = [
  { key: "overview", label: "Overview", children: <p>Overview</p> },
  { key: "history", label: "History", children: <p>History</p> },
];
```

- `activeKey` makes the tabs controlled.
- `defaultActiveKey` sets the initial selection when uncontrolled.
- `onChange` receives the selected key.
- An item can be disabled.
- `children` supplies the item's panel content.

The MUI adapter renders the panel because Material UI's `Tabs` component provides the tab strip, not the panel.

## Framework differences

The shared contract follows Ant Design's API. The MUI adapter translates the differences rather than exposing framework-specific props to the calling component.

| Shared contract     | Ant Design                  | Material UI                                  |
| ------------------- | --------------------------- | -------------------------------------------- |
| `type="primary"`    | Primary button              | `variant="contained"`                        |
| `type="default"`    | Default button              | `variant="outlined"`                         |
| `type="text"`       | Text button                 | `variant="text"`                             |
| `danger`            | Danger button               | `color="error"`                              |
| `size="middle"`     | `middle`                    | `medium`                                     |
| `htmlType`          | `htmlType`                  | `type`                                       |
| Switch `onChange`   | `(checked)`                 | `(event, checked)` translated to `(checked)` |
| Checkbox `onChange` | Event translated to boolean | `(event, checked)` translated to `(checked)` |
| Select `options`    | `options` prop              | `MenuItem` children                          |
| Tabs `items`        | `items` prop                | `Tab` children and an active panel           |

Some visual differences are intentional. For example, Ant Design places an input label above the field, while Material UI uses its outlined notched label. The adapter preserves each framework's recognizable rendering rather than drawing a false approximation.

## Scope and boundaries

This package is for the surrounding interface controls used by demos and composition layers. It is not a replacement for ZoBlocks clinical components.

The shared contract intentionally does not include Modal, Tooltip, DatePicker, or Table. ZoBlocks already owns clinical components such as DatePicker and DataGrid, while overlays have framework-specific focus-management behavior that does not fit this shared contract.

The ZoBlocks primitives are reference controls at the composition layer, not registry components. They are not installed through `zoblocks add`, and clinical components must not import this package.

Keep `@zoblocks/host-react` at the application composition layer. Do not import it from ZoBlocks component packages.

## Entry points

| Import                          | Purpose                                            |
| ------------------------------- | -------------------------------------------------- |
| `@zoblocks/host-react`          | Shared contract, context, hooks, and ZoBlocks host |
| `@zoblocks/host-react/antd`     | Ant Design host                                    |
| `@zoblocks/host-react/mui`      | Material UI host                                   |
| `@zoblocks/host-react/host.css` | ZoBlocks reference-host styles                     |

The root entry does not import either UI framework. Importing the Ant Design or Material UI subpath is what introduces that framework's adapter.

## Verification

The package tests cover:

- One shared demo rendered under all three hosts.
- Actual Ant Design and Material UI component rendering.
- Shared prop variants, sizes, controlled and uncontrolled behavior.
- Normalized switch and checkbox callbacks.
- Select options, disabled states, and tab panel rendering.
- Host markers and bridge token behavior.
- ZoBlocks and Material UI tab keyboard navigation, including disabled-tab skipping, wrapping, Home and End, and manual activation.

Run the package checks from the repository root:

```bash
pnpm --filter @zoblocks/host-react typecheck
pnpm --filter @zoblocks/host-react test
pnpm --filter @zoblocks/host-react build
```

## License

MIT
