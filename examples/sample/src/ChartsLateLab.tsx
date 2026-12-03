// A chart that mounts late, partly on screen, in a Scroll with pull-to-refresh: as on a home screen whose charts come
// with the first fetch. Taps on it must show the bubble at once (before, the gesture could reach native after the
// chart's first draw, and the chart took no touch until its data changed). Log lines start with "charts-late".
import { setTimeout, signal } from "@zeronative/core"
import { LineChart } from "@zeronative/charts"
import { Box, Column, Scroll, Text } from "@zeronative/ui"
import { c } from "./tokens"

const log = (msg: string) => console.log(`charts-late ${msg}`)
const MONTHS = ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

export function ChartsLateLabScreen() {
  const data = signal<number[] | null>(null)
  const refreshing = signal(true)
  const load = () => {
    refreshing.set(true)
    // A fetch: the data and the chart arrive together, a moment after the screen.
    setTimeout(() => {
      data.set([42, 51, 38, 61, 72, 90].map((v) => v * 1000 + Math.round(Math.random() * 900)))
      refreshing.set(false)
      log("data")
    }, 600)
  }
  load()

  return (
    <Scroll style={{ flex: 1, backgroundColor: c.bg }} refreshing={refreshing()} onRefresh={load}>
      <Column style={{ padding: 16, gap: 16 }}>
        <Box style={{ height: 470, borderRadius: 16, backgroundColor: c.pillBg, padding: 16 }}>
          <Text style={{ fontSize: 16, fontWeight: 700, color: c.ink }}>Late chart</Text>
          <Text style={{ fontSize: 12, color: c.muted }}>The chart below mounts with the data, its top on screen. Tap it.</Text>
        </Box>
        {data() ? (
          <Column style={{ backgroundColor: c.white, borderRadius: 16, padding: 16 }}>
            <LineChart
              data={{ labels: MONTHS, datasets: [{ data: data() ?? [], color: "#2563EB" }] }}
              height={200}
              bezier
              fromZero
              yAxisLabel="₹"
              onSelectionChange={(i) => log(`selection ${i}`)}
            />
          </Column>
        ) : null}
        <Box style={{ height: 600 }} />
      </Column>
    </Scroll>
  )
}
