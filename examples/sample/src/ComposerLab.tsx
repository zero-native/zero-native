// Composer lab (route /dev/composer, params {"mode": "..."}): a multiline field that grows while you type (ZeroBill's
// chat composer: flex 1, minHeight 44, maxHeight 120, in a Row aligned to the bottom with a 44 pt Send button) keeps
// its last line, its bottom and Send above the keyboard, as Android keeps the cursor in view. UI tests:
// ios/SamplePackage/ZnSampleUITests/ComposerTests.swift. One mode per launch:
//
//   scroll    the composer low in a Scroll (things above and below it)
//   tall      the same without maxHeight: it grows past what shows; the cursor line and the field's bottom stay up
//   end       the composer last in a Scroll, nothing under it (iOS 17: the Scroll can't scroll past its end there)
//   list      the composer in the last row of a List
//   inverted  the composer in the first row of an inverted List (at the bottom, a chat's newest row)
//   sheet     the composer in a Sheet (its content detent)
//   modal     the composer at the bottom of a transparent Modal (ZeroBill's review box)
//   pinned    the composer pinned under an inverted List, not in a scroll view (ZeroBill's chat screen)
//
// Tap the field and type six or more lines: the field grows a line at a time (to 120, then scrolls inside) and its
// last line and Send stay above the keyboard.
//   adb shell am start -a android.intent.action.VIEW -d 'zn://sample/dev/composer?mode=scroll' dev.zeronative.sample
import { Column, List, Modal, Pressable, Row, Scroll, Sheet, Text, TextField } from "@zeronative/ui"
import { nav, signal } from "@zeronative/core"
import { c } from "./tokens"

type Mode = "scroll" | "tall" | "end" | "list" | "inverted" | "sheet" | "modal" | "pinned"

const messages = Array.from({ length: 14 }, (_, i) => ({ id: `m${i + 1}`, text: `Message ${i + 1}` }))
const say = (text: string) => console.info(`composer ${text}`)

function ClComposer(props: { text: () => string; onText: (t: string) => void; capped: boolean }) {
  return (
    <Row testID="cl-row" style={{ alignItems: "flex-end", paddingHorizontal: 10, paddingVertical: 8, backgroundColor: c.white, borderTopWidth: 1, borderColor: c.border }}>
      <TextField
        testID="cl-field"
        value={props.text()}
        onChangeText={(t) => props.onText(t)}
        placeholder="Type your message here..."
        multiline
        maxLength={1000}
        fontSize={15}
        color={c.ink}
        style={{ flex: 1, minHeight: 44, maxHeight: props.capped ? 120 : 2000, borderRadius: 22, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 11, backgroundColor: c.pillBg, marginEnd: 8 }}
      />
      <Pressable testID="cl-send" onPress={() => say(`send ${props.text().split("\n").length} lines`)} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "#2563EB", alignItems: "center", justifyContent: "center" }}>
        <Text fontSize={16} color={c.white}>↑</Text>
      </Pressable>
    </Row>
  )
}

function ClBubble(props: { text: string }) {
  return (
    <Column style={{ paddingHorizontal: 12, paddingVertical: 4 }}>
      <Text fontSize={14} color={c.ink} style={{ padding: 10, borderRadius: 12, backgroundColor: c.white }}>
        {props.text}
      </Text>
    </Column>
  )
}

export function ComposerLabScreen(props: { mode?: Mode }) {
  const mode = props.mode ?? "scroll"
  const chat = signal("")
  const open = signal(false)
  const onText = (t: string) => chat.set(t)
  const composerRows = [{ id: "composer", text: "" }]

  return (
    <Column style={{ flex: 1, backgroundColor: c.bg }}>
      <Row style={{ gap: 8, alignItems: "center", paddingHorizontal: 16, paddingVertical: 10 }}>
        <Pressable onPress={() => nav.back()} style={{ paddingHorizontal: 8, paddingVertical: 4 }}>
          <Text fontSize={20} fontWeight={700} color={c.ink}>
            ←
          </Text>
        </Pressable>
        <Text testID="cl-title" fontSize={18} fontWeight={700} color={c.ink}>
          {`Composer: ${mode}`}
        </Text>
      </Row>

      {(mode === "scroll" || mode === "tall") && (
        <Scroll testID="cl-scroll" style={{ flex: 1, paddingHorizontal: 16, gap: 14 }}>
          <Text fontSize={13} color={c.muted} style={{ height: 600, padding: 12, borderRadius: 8, backgroundColor: "#E0E7FF" }}>
            Above the composer. Tap the field below and type six or more lines.
          </Text>
          <ClComposer text={() => chat()} onText={onText} capped={mode === "scroll"} />
          <Text testID="cl-under" fontSize={13} color={c.muted} style={{ height: 400, padding: 12, borderRadius: 8, backgroundColor: "#FEF3C7" }}>
            Under the composer.
          </Text>
        </Scroll>
      )}

      {mode === "end" && (
        <Scroll testID="cl-scroll" style={{ flex: 1, paddingHorizontal: 16, gap: 14 }}>
          <Text fontSize={13} color={c.muted} style={{ height: 900, padding: 12, borderRadius: 8, backgroundColor: "#E0E7FF" }}>
            Above the composer, the last thing in this Scroll.
          </Text>
          <ClComposer text={() => chat()} onText={onText} capped />
        </Scroll>
      )}

      {mode === "list" && (
        <List
          testID="cl-list"
          data={[...messages, { id: "composer", text: "" }]}
          key={(m) => m.id}
          style={{ flex: 1 }}
          row={(m) => (m.id === "composer" ? <ClComposer text={() => chat()} onText={onText} capped /> : <ClBubble text={m.text} />)}
        />
      )}

      {mode === "inverted" && (
        <List
          testID="cl-list"
          inverted
          data={[...composerRows, ...messages]}
          key={(m) => m.id}
          style={{ flex: 1 }}
          row={(m) => (m.id === "composer" ? <ClComposer text={() => chat()} onText={onText} capped /> : <ClBubble text={m.text} />)}
        />
      )}

      {(mode === "sheet" || mode === "modal") && (
        <Column style={{ flex: 1, padding: 16, gap: 12 }}>
          <Pressable testID="cl-open" onPress={() => open.set(true)} style={{ padding: 12, borderRadius: 8, backgroundColor: c.pillBg, alignItems: "center" }}>
            <Text fontSize={14} color={c.ink}>{mode === "sheet" ? "Open the sheet" : "Open the modal"}</Text>
          </Pressable>
        </Column>
      )}
      {mode === "sheet" && (
        <Sheet visible={open()} onDismiss={() => open.set(false)} style={{ paddingBottom: 8, gap: 8 }}>
          <Text fontSize={16} fontWeight={700} color={c.ink} style={{ paddingHorizontal: 16 }}>
            Message the store
          </Text>
          <ClComposer text={() => chat()} onText={onText} capped />
        </Sheet>
      )}
      {mode === "modal" && (
        <Modal visible={open()} transparent animationType="fade" onRequestClose={() => open.set(false)}>
          <Column justifyContent="flex-end" style={{ flex: 1, backgroundColor: "#00000080" }}>
            <Column style={{ backgroundColor: c.white, paddingTop: 16, gap: 8, borderTopLeftRadius: 16, borderTopRightRadius: 16 }}>
              <Text fontSize={16} fontWeight={700} color={c.ink} style={{ paddingHorizontal: 16 }}>
                Review
              </Text>
              <ClComposer text={() => chat()} onText={onText} capped />
            </Column>
          </Column>
        </Modal>
      )}

      {mode === "pinned" && (
        <Column style={{ flex: 1 }}>
          <List testID="cl-list" inverted data={messages} key={(m) => m.id} style={{ flex: 1 }} row={(m) => <ClBubble text={m.text} />} />
          <ClComposer text={() => chat()} onText={onText} capped />
        </Column>
      )}
    </Column>
  )
}
