// A dev screen for @zeronative/charts. Log lines start with "charts-lab" (a phone test can read them).
// 1. Sales: a solid line for past months, a dashed one to this month's projection, ₹ labels in k / L, the last dot
//    green. Fills the card's width (no `width`). Tap or drag it.
// 2. Visits: whole numbers, this month as a hollow ring (still running).
// 3. Ratings: a fixed width, no touch (interactive={false}), dots with a white middle.
// 4. 31 days: x labels thin out; a gap (null) in the line; straight lines (no bezier).
// 5. Live data: the button changes the values; the chart redraws with no new animation.
// 6. Bars: a week of sales, values on top, the best day in green (custom colours). Tap or drag a bar.
// 7. Bars with a loss: a negative value hangs under the 0 line; a missing day (null) has no bar.
import { signal } from "@zeronative/core"
import { BarChart, LineChart, compactIndian } from "@zeronative/charts"
import { Column, Pressable, Row, Scroll, Text, type Children } from "@zeronative/ui"
import { c } from "./tokens"

const log = (msg: string) => console.log(`charts-lab ${msg}`)

const MONTHS = ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const SALES = [42000, 51000, 38000, 61000, 72000]
const PROJECTED = 90000
const VISITS = [120, 164, 141, 188, 205]
const RATINGS = [4.1, 4.2, 4.2, 4.4, 4.5, 4.6]

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const WEEK = [12400, 18200, 9100, 22300, 30500, 41800, 27600]
const BEST = WEEK.indexOf(Math.max(...WEEK))

const blue = (o = 1) => `rgba(37, 99, 235, ${o})`
const sky = (o = 1) => `rgba(14, 165, 233, ${o * 0.9})`
const slate = (o = 1) => `rgba(100, 116, 139, ${o})`
const grid = { strokeDasharray: "4 4", stroke: "rgba(226, 232, 240, 0.9)" }

function ChartCard(p: { title: string; note: string; children?: Children }) {
  return (
    <Column style={{ backgroundColor: c.white, borderRadius: 16, padding: 16, gap: 4 }}>
      <Text style={{ fontSize: 16, fontWeight: 700, color: c.ink }}>{p.title}</Text>
      <Text style={{ fontSize: 12, color: c.muted }}>{p.note}</Text>
      <Column style={{ marginTop: 8 }}>{p.children}</Column>
    </Column>
  )
}

export function ChartsLabScreen() {
  const picked = signal("Tap or drag the sales chart")
  const days = Array.from({ length: 31 }, (_, i) => `${i + 1}`)
  const daily = days.map((_, i) => (i === 12 || i === 13 ? null : Math.round(800 + 600 * Math.sin(i / 3) + i * 40)))
  const live = signal([3, 7, 4, 9, 6])

  return (
    <Scroll style={{ flex: 1, backgroundColor: c.bg }}>
      <Column style={{ padding: 16, gap: 16 }}>
        <ChartCard title="Sales" note="Past months solid, this month's projection dashed">
          <LineChart
            data={{
              labels: MONTHS,
              datasets: [
                { data: SALES, color: blue, strokeWidth: 3, withDots: false },
                { data: [...SALES, PROJECTED], color: sky, strokeWidth: 2.2, strokeDashArray: [5, 5] },
              ],
            }}
            height={210}
            bezier
            fromZero
            yAxisLabel="₹"
            formatYLabel={(v) => compactIndian(Number(v))}
            getDotColor={(_v, i) => (i === MONTHS.length - 1 ? "#16A34A" : "#2563EB")}
            chartConfig={{
              color: blue,
              labelColor: slate,
              propsForDots: { r: "4.5", strokeWidth: "2", stroke: "#FFFFFF" },
              propsForBackgroundLines: grid,
              fillShadowGradientFrom: "#3B82F6",
              fillShadowGradientFromOpacity: 0.18,
              fillShadowGradientToOpacity: 0.02,
            }}
            withVerticalLines={false}
            onDataPointClick={(pt) => {
              picked.set(`${MONTHS[pt.index]}: ₹${pt.value}`)
              log(`click index=${pt.index} value=${pt.value}`)
            }}
            onSelectionChange={(i) => log(`selection ${i}`)}
          />
          <Text style={{ fontSize: 12, color: c.muted, marginTop: 8 }}>{picked()}</Text>
        </ChartCard>

        <ChartCard title="Visits" note="Whole numbers; this month is a hollow ring">
          <LineChart
            data={{
              labels: MONTHS,
              datasets: [
                { data: VISITS, color: "#9333EA", withDots: false },
                { data: [null, null, null, null, VISITS[4], 132], color: "#9333EA", strokeDashArray: [5, 5], dotStyle: "hollow", withFill: false },
              ],
            }}
            height={190}
            bezier
            fromZero
            chartConfig={{ decimalPlaces: 0, labelColor: slate, propsForBackgroundLines: grid, propsForDots: { r: 4.5 } }}
            withVerticalLines={false}
          />
        </ChartCard>

        <ChartCard title="Ratings" note="Fixed width 280, no touch, white dots">
          <LineChart
            data={{ labels: MONTHS, datasets: [{ data: RATINGS, color: "#F59E0B", strokeWidth: 2 }] }}
            width={280}
            height={160}
            bezier
            interactive={false}
            chartConfig={{
              decimalPlaces: 1,
              labelColor: slate,
              propsForDots: { r: "3.5", strokeWidth: "1.5", stroke: "#F59E0B", fill: "#FFFFFF" },
              propsForBackgroundLines: grid,
            }}
          />
        </ChartCard>

        <ChartCard title="31 days" note="Labels thin out, a two-day gap, straight lines">
          <LineChart
            data={{ labels: days, datasets: [{ data: daily, color: "#059669" }] }}
            height={180}
            withDots={false}
            yAxisLabel="₹"
            formatYLabel={(v) => compactIndian(Number(v))}
            chartConfig={{ labelColor: slate, propsForBackgroundLines: grid }}
            withVerticalLines={false}
          />
        </ChartCard>

        <ChartCard title="Live data" note="New values redraw the chart">
          <LineChart
            data={{ labels: ["Mon", "Tue", "Wed", "Thu", "Fri"], datasets: [{ data: live(), color: "#DC2626" }] }}
            height={170}
            bezier
            fromZero
            chartConfig={{ decimalPlaces: 0, labelColor: slate, propsForBackgroundLines: grid }}
          />
          <Row style={{ marginTop: 8 }}>
            <Pressable
              onPress={() => {
                const next = live().map((v) => Math.max(0, v + Math.round(Math.random() * 6 - 3)))
                live.set(next)
                log(`live ${next.join(",")}`)
              }}
              style={{ backgroundColor: c.primary, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 }}
            >
              <Text style={{ color: "#FFFFFF", fontWeight: 700 }}>New values</Text>
            </Pressable>
          </Row>
        </ChartCard>

        <ChartCard title="Bars: this week" note="Values on top, the best day green; tap or drag a bar">
          <BarChart
            data={{ labels: DAYS, datasets: [{ data: WEEK, colors: WEEK.map((_, i) => (i === BEST ? "#16A34A" : "#3B82F6")) }] }}
            height={220}
            yAxisLabel="₹"
            formatYLabel={(v) => compactIndian(Number(v))}
            showValuesOnTopOfBars
            withCustomBarColorFromData
            chartConfig={{ labelColor: slate, propsForBackgroundLines: grid, barPercentage: 0.62 }}
            onDataPointClick={(b) => log(`bar click index=${b.index} value=${b.value}`)}
            onSelectionChange={(i) => log(`bar selection ${i}`)}
          />
        </ChartCard>

        <ChartCard title="Bars: profit" note="A loss hangs under 0; Thursday has no data">
          <BarChart
            data={{ labels: ["Mon", "Tue", "Wed", "Thu", "Fri"], datasets: [{ data: [3200, -1800, 2400, null, 4100], color: "#7C3AED" }] }}
            height={190}
            yAxisLabel="₹"
            formatYLabel={(v) => compactIndian(Number(v))}
            chartConfig={{ labelColor: slate, propsForBackgroundLines: grid, fillShadowGradientFrom: "#7C3AED", fillShadowGradientToOpacity: 0.55 }}
          />
        </ChartCard>
      </Column>
    </Scroll>
  )
}
