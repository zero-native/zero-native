// The start screen (route "/"): a counter, and a button to the second screen.
import { Pressable, StatusBar, Text, View } from "@zeronative/ui"
import { nav, scheme, signal } from "@zeronative/core"
import { dark, light, s } from "./theme"

export function HomeScreen() {
  // A signal: when it changes, only the text that reads it is drawn again.
  const count = signal(0)

  return (
    // scheme(light, dark): the colour follows the phone's light or dark setting, also while the app runs.
    <View style={{ ...s.screen, backgroundColor: scheme(light.bg, dark.bg) }}>
      {/* The status bar's icons: dark on the light screen, light on the dark one. */}
      <StatusBar barStyle={scheme("dark-content", "light-content")} />
      <Text style={s.title} color={scheme(light.ink, dark.ink)}>__APP_TITLE__</Text>
      <Text style={s.body} color={scheme(light.muted, dark.muted)}>Edit app/src/HomeScreen.tsx, then build again.</Text>
      <View style={{ ...s.card, backgroundColor: scheme(light.card, dark.card) }}>
        <Text style={s.body} color={scheme(light.muted, dark.muted)}>You pressed the button</Text>
        <Text style={s.title} color={scheme(light.ink, dark.ink)}>{count()} times</Text>
        <Pressable onPress={() => count.set(count() + 1)} style={s.button}>
          <Text style={s.buttonText}>Press me</Text>
        </Pressable>
      </View>
      <Pressable onPress={() => nav.push("about", { from: "home" })} style={s.outline}>
        <Text style={s.outlineText} color={scheme(light.ink, dark.ink)}>Open the second screen</Text>
      </Pressable>
    </View>
  )
}
