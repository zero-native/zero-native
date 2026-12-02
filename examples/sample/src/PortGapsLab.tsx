// Port gaps lab (route /dev/port-gaps): the fixes from the rn-vs-exact-chat port (an RN chat rebuilt on zn), one screen.
//   G1  StyleSheet.create at module level (with hairlineWidth): before 0.1.1 the screen threw ReferenceError at start.
//   G4  borderTopColor / borderBottomColor: the header has a 3 dp blue top line and a 1 dp red bottom line.
//   G7  textShadow* on white text over a dark photo box; fontVariant: "11111" and "00000" are as wide as each other
//       with tabular-nums (pg-tab-1 / pg-tab-0), and not with proportional-nums (pg-prop-1 / pg-prop-0; Roboto's
//       digits are tabular by default, so turning it off is what shows the feature reaches the font).
//   G5  onStartReached on an inverted List: scroll up (older), then back down: "port start reached" in logcat, once.
//   G6  keyboardDismissMode "interactive": with no field focused, a drag doesn't ask the keyboard to show or hide
//       (no ImeTracker lines in logcat); with the field focused, a drag down pushes the keyboard away.
//   adb shell am start -a android.intent.action.VIEW -d 'zn://sample/dev/port-gaps' dev.zeronative.sample
import { Column, List, Pressable, Row, Stack, StyleSheet, Text, TextField } from "@zeronative/ui"
import { nav, signal } from "@zeronative/core"

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F5F6F8" },
  header: { gap: 8, alignItems: "center", paddingHorizontal: 16, paddingVertical: 10, backgroundColor: "#FFFFFF", borderTopWidth: 3, borderTopColor: "#2563EB", borderBottomWidth: 1, borderBottomColor: "#DC2626" },
  title: { fontSize: 18, fontWeight: 700, color: "#111827" },
  photo: { height: 90, marginHorizontal: 16, marginTop: 12, borderRadius: 12, backgroundColor: "#1F2937" },
  shadowed: { color: "#FFFFFF", fontSize: 22, fontWeight: 700, textShadowColor: "rgba(0,0,0,0.9)", textShadowOffset: { width: 0, height: 3 }, textShadowRadius: 4 },
  tab: { fontSize: 20, color: "#111827", fontVariant: ["tabular-nums"] },
  // Roboto's digits are tabular already, so the feature shows by turning it off: proportional digits differ in width.
  prop: { fontSize: 20, color: "#111827", fontVariant: ["proportional-nums"] },
  bubble: { marginHorizontal: 12, marginVertical: 3, padding: 10, borderRadius: 12, backgroundColor: "#FFFFFF", borderWidth: StyleSheet.hairlineWidth, borderColor: "#D1D5DB" },
  composer: { paddingHorizontal: 10, paddingVertical: 8, backgroundColor: "#FFFFFF", borderTopWidth: 1, borderTopColor: "#E5E7EB" },
})

const rows = Array.from({ length: 120 }, (_, i) => ({ id: `r${i}`, text: `Message ${120 - i}` }))
const say = (text: string) => console.info(`port ${text}`)

export function PortGapsLabScreen() {
  const text = signal("")
  let starts = 0
  return (
    <Column style={s.screen}>
      <Row testID="pg-header" style={s.header}>
        <Pressable onPress={() => nav.back()} style={{ paddingHorizontal: 8, paddingVertical: 4 }}>
          <Text style={s.title}>←</Text>
        </Pressable>
        <Text testID="pg-title" style={s.title}>Port gaps</Text>
      </Row>
      <Stack style={s.photo}>
        <Text testID="pg-shadow" style={[s.shadowed, { position: "absolute", end: 12, bottom: 10 }]}>12:05</Text>
      </Stack>
      <Row style={{ gap: 16, paddingHorizontal: 16, paddingTop: 10 }}>
        <Column style={{ alignItems: "flex-start" }}>
          <Text testID="pg-tab-1" style={s.tab}>11111</Text>
          <Text testID="pg-tab-0" style={s.tab}>00000</Text>
        </Column>
        <Column style={{ alignItems: "flex-start" }}>
          <Text testID="pg-prop-1" style={s.prop}>11111</Text>
          <Text testID="pg-prop-0" style={s.prop}>00000</Text>
        </Column>
      </Row>
      <List
        testID="pg-list"
        inverted
        data={rows}
        key={(r) => r.id}
        row={(r) => <Text style={s.bubble}>{r.text}</Text>}
        keyboardDismissMode="interactive"
        onStartReached={() => say(`start reached ${++starts}`)}
        onEndReached={() => say("end reached")}
        style={{ flex: 1, marginTop: 8 }}
      />
      <Row style={s.composer}>
        <TextField
          testID="pg-field"
          value={text()}
          onChangeText={(t) => text.set(t)}
          placeholder="Message"
          fontSize={15}
          style={{ flex: 1, height: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: "#F3F4F6" }}
        />
      </Row>
    </Column>
  )
}
