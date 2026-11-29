// The second screen (route "about"). Its params come from nav.push("about", { from }) or from a link's query.
import { Pressable, StatusBar, Text, View } from "@zeronative/ui"
import { nav, scheme } from "@zeronative/core"
import { dark, light, s } from "./theme"

export function AboutScreen(props: { from?: string }) {
  return (
    <View style={{ ...s.screen, backgroundColor: scheme(light.bg, dark.bg) }}>
      <StatusBar barStyle={scheme("dark-content", "light-content")} />
      <Text style={s.title} color={scheme(light.ink, dark.ink)}>Second screen</Text>
      <Text style={s.body} color={scheme(light.muted, dark.muted)}>Opened from: {props.from ?? "nowhere"}</Text>
      <Text style={s.body} color={scheme(light.muted, dark.muted)}>
        Back (the system's back, or the button) returns to the first screen.
      </Text>
      <Pressable onPress={() => nav.back()} style={s.button}>
        <Text style={s.buttonText}>Back</Text>
      </Pressable>
    </View>
  )
}
