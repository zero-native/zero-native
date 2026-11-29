// Colours and shared styles. Module-level values: the compiler folds them into the templates at build time.
//
// The app follows the phone's light or dark setting, as a new React Native app does: each colour that changes is
// written in the screen as scheme(light.x, dark.x), which follows the setting while the app runs (docs/guide-notes.md
// §37). A border can't follow it yet, so it is one see-through grey that reads on both.
export const light = {
  bg: "#F8FAFC",
  card: "#FFFFFF",
  ink: "#0F172A",
  muted: "#64748B",
}

export const dark = {
  bg: "#0B1120",
  card: "#151E2E",
  ink: "#F1F5F9",
  muted: "#94A3B8",
}

export const c = {
  border: "#94A3B84D",
  primary: "#4F46E5",
  white: "#FFFFFF",
}

// The parts that don't change with the setting.
export const s = {
  screen: { flex: 1, padding: 24, gap: 16 },
  title: { fontSize: 28, fontWeight: 700 },
  body: { fontSize: 15 },
  card: { padding: 20, borderRadius: 16, borderWidth: 1, borderColor: c.border, gap: 12 },
  button: { height: 48, borderRadius: 12, backgroundColor: c.primary, justifyContent: "center", alignItems: "center" },
  buttonText: { fontSize: 16, fontWeight: 600, color: c.white },
  outline: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: c.border, justifyContent: "center", alignItems: "center" },
  outlineText: { fontSize: 16, fontWeight: 600 },
} as const
