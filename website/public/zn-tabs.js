// <zn-tabs data-key="platform"> with <div data-tab="Android"> children (made by scripts/sync-docs.ts from a
// `<!-- tabs: platform -->` block). The reader's pick is remembered, and every block with the same key follows it.
const store = (key) => `zn-tab:${key}`
class ZnTabs extends HTMLElement {
  connectedCallback() {
    if (this.bar) return
    this.panes = [...this.children].filter((c) => c.dataset.tab)
    this.bar = document.createElement("div")
    this.bar.className = "zn-tabs-bar"
    this.bar.setAttribute("role", "tablist")
    for (const pane of this.panes) {
      const b = document.createElement("button")
      b.type = "button"
      b.setAttribute("role", "tab")
      b.textContent = pane.dataset.tab
      b.addEventListener("click", () => {
        try { localStorage.setItem(store(this.dataset.key), pane.dataset.tab) } catch {}
        for (const t of document.querySelectorAll(`zn-tabs[data-key="${this.dataset.key}"]`)) t.show(pane.dataset.tab)
      })
      this.bar.append(b)
    }
    this.prepend(this.bar)
    let pick = null
    try { pick = localStorage.getItem(store(this.dataset.key)) } catch {}
    this.show(pick)
  }
  show(label) {
    const i = Math.max(0, this.panes.findIndex((p) => p.dataset.tab === label))
    this.panes.forEach((p, j) => (p.hidden = i !== j))
    ;[...this.bar.children].forEach((b, j) => b.setAttribute("aria-selected", String(i === j)))
  }
}
customElements.define("zn-tabs", ZnTabs)
