# @zeronative/charts

Line and bar charts for zero-native apps, with **react-native-chart-kit's props**, so a React Native chart screen ports with
few changes. Each chart is one native `<Canvas>`: no SVG, no WebView, no extra native library.

**JS only.** No Kotlin, no Swift, no Gradle line, no `register` call. It ships in the bundle like app code, so an OTA
update can change it. It needs registry 25 (zero-native 0.1.1 or newer).

> Not published yet: the package is private in this repo until its first release. In this repo, add
> `"@zeronative/charts": "workspace:*"` to an app's `package.json`.

## Use it

```tsx
import { LineChart, compactIndian } from "@zeronative/charts"

<LineChart
  data={{
    labels: ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    datasets: [
      { data: [42000, 51000, 38000, 61000, 72000], color: (o = 1) => `rgba(37, 99, 235, ${o})`, strokeWidth: 3, withDots: false },
      // This month's projection: drawn dashed over the past months, ending at the projected value.
      { data: [42000, 51000, 38000, 61000, 72000, 90000], color: "#0EA5E9", strokeDashArray: [5, 5] },
    ],
  }}
  height={210}
  bezier
  fromZero
  yAxisLabel="₹"
  formatYLabel={(v) => compactIndian(Number(v))}   // ₹25k, ₹1.5L, ₹3.4Cr
  getDotColor={(_v, i) => (i === 5 ? "#16A34A" : "#2563EB")}
  chartConfig={{
    labelColor: (o = 1) => `rgba(100, 116, 139, ${o})`,
    propsForDots: { r: "4.5", strokeWidth: "2", stroke: "#FFFFFF" },
    propsForBackgroundLines: { strokeDasharray: "4 4", stroke: "#E2E8F0" },
    fillShadowGradientFrom: "#3B82F6",
    fillShadowGradientFromOpacity: 0.18,
  }}
  onDataPointClick={({ index, value }) => console.log(index, value)}
/>
```

A bar chart:

```tsx
import { BarChart, compactIndian } from "@zeronative/charts"

<BarChart
  data={{ labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], datasets: [{ data: [12400, 18200, 9100, 22300, 30500, 41800, 27600] }] }}
  height={220}
  yAxisLabel="₹"
  formatYLabel={(v) => compactIndian(Number(v))}
  showValuesOnTopOfBars
  chartConfig={{ color: "#3B82F6", barPercentage: 0.6 }}
/>
```

The sample app's **Charts package** screen (`examples/sample/src/ChartsLab.tsx`) shows seven charts.

## Coming from react-native-chart-kit

The same as there:
- `data` `{ labels, datasets: [{ data, color, strokeWidth, strokeDashArray, withDots }] }`. A colour is a string or
  chart-kit's `(opacity) => string`.
- `width`, `height`, `bezier`, `fromZero`, `segments`, `yAxisLabel`, `yAxisSuffix`, `formatYLabel` (gets the value as
  text), `formatXLabel`, `getDotColor`, `getDotProps`, `hidePointsAtIndex`, `onDataPointClick`
  (`{ index, value, dataset, x, y, getColor }`).
- `withDots`, `withShadow` (the fill), `withInnerLines`, `withOuterLines`, `withVerticalLines`,
  `withHorizontalLines`, `withHorizontalLabels`, `withVerticalLabels`.
- `chartConfig`: `color`, `labelColor`, `strokeWidth`, `decimalPlaces`, `backgroundColor`,
  `backgroundGradientFrom` / `To` (+ `Opacity`), `fillShadowGradientFrom` / `To` (+ `Opacity`), `propsForDots`,
  `propsForBackgroundLines`, `propsForLabels` (`fontSize`, `fontWeight`).

Different, on purpose:
- **Point j of every dataset sits at label j.** A shorter dataset ends early instead of being stretched. So a solid
  "past months" line and a dashed "past months + projection" line meet exactly.
- **`null` leaves a gap** in the line (a day with no data).
- **No `width`: the chart fills its parent's width.** It measures itself and draws one frame later. Give `width` for
  a fixed size.
- **Round y steps** (0, 25k, 50k...), not the data's min and max split evenly. With `decimalPlaces`, steps a label can
  show exactly (with 1 decimal: 4.0, 4.2, 4.4, never 4.15 shown as 4.2).
- **`bezier` never overshoots:** the curve never goes above the highest point or below the lowest (a monotone curve),
  so it never dips under 0 between two small values.
- Default look: no background (the chart shows the card behind it), light dashed grid lines, a fill that fades to
  nothing.
- No `style` prop: put margins on a `<Box>` around the chart. For rounded background corners use `radius`.
- Not there yet: `PieChart`, `ProgressChart`, `StackedBarChart`, `decorator`, `renderDotContent`,
  `verticalLabelRotation`, `yLabelsOffset`, `xLabelsOffset`, `transparent`.

### BarChart

The same as react-native-chart-kit: `data` (the first dataset is drawn), `width`, `height`, `yAxisLabel`,
`yAxisSuffix`, `formatYLabel`, `formatXLabel`, `fromZero`, `segments`, `showValuesOnTopOfBars`, `showBarTops`,
`withCustomBarColorFromData` (with `datasets[0].colors`, one colour per bar), `flatColor`, `withInnerLines`,
`withHorizontalLabels`, `withVerticalLabels`, and `chartConfig` (`color`, `labelColor`, `decimalPlaces`,
`barPercentage`, `barRadius`, background, `fillShadowGradientFrom` / `To` for bars that fade toward the base,
`propsForBackgroundLines`, `propsForLabels`).

Different:
- Bars start from 0 by default (`fromZero={false}` starts the axis near the lowest bar). A negative value hangs under
  the 0 line; `null` draws no bar.
- A bar is at most 48 dp wide; the value end is rounded (`barRadius`, default 6), the base is square.
- The values over the bars are written as the y labels are (`yAxisLabel` + `formatYLabel` + `yAxisSuffix`).
- Tap or drag picks a bar: the others dim and a bubble shows its value. `onDataPointClick` gets
  `{ index, value, x, y, getColor }`. On the first draw the bars rise from the base.

## zero-native extras

- **Tap or drag to see values.** A tap picks the nearest label; a sideways drag follows the finger, label by label
  (a light haptic each step). The chart shows a line, rings on the points and a bubble with the label and values
  ("Oct · ₹61,000"), as wide as its text. A second tap on the same label clears it. A vertical drag still scrolls
  the page.
  - `formatTooltip(label, points)` writes the bubble's text; `tooltipBackground`, `tooltipColor` colour it.
  - `onSelectionChange(index | null)` hears every change (show the value elsewhere on the screen).
  - `interactive={false}` turns touch off. Do this inside a sideways pager, where a sideways drag should turn the page.
- **First-draw animation.** The lines draw themselves, then the fill and the dots fade in (750 ms). It runs natively,
  with no JS per frame, and is skipped with the phone's "Remove animations". `animate={false}` turns it off. New data
  later redraws at once.
- **`dotStyle: "hollow"`** on a dataset: a ring with the background inside (a month that is still running).
- **`withFill`** on a dataset: the fill for that dataset only (`false` for a dashed projection).
- **TalkBack / VoiceOver** read `accessibilityLabel`, or by default "Line chart: Jul ₹42000, Aug ₹51000, ...".
- **Helpers:** `compactIndian(150000)` → `"1.5L"` (`k`, `L`, `Cr`), `formatIndian(125000)` → `"1,25,000"`,
  `niceScale` for round axis steps.
- **Lower level:** `lineLayout` / `barLayout` give every point's or bar's place for a size, and `lineCommands` /
  `barCommands` the `<Canvas>` commands, for a chart of your own on the same maths. `useSlotTouch` gives the same
  tap and drag.

## Good to know

- Labels are placed with an estimate of their width (Canvas can't measure text from JS). Very long labels may come
  close to each other; the x labels thin out (every 2nd, 3rd...) and the last one always shows.
- One `<Canvas>` per chart: a change of data sends one new command list (well under 200 commands for 12 points and
  2 lines). Motion (the first draw) never sends a new list.
- A component in an app can't be named `LineChart` or `BarChart` too, for now: zero-native component names must be unique in an
  app.
