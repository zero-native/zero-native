import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { compileModule } from "../../../compiler/src/compile"

describe("components compile", () => {
  test.each([["LineChart"], ["BarChart"]])("%s is one component with no native view of its own", (name) => {
    const path = join(import.meta.dir, `../src/${name}.tsx`)
    const templates: unknown[] = []
    const views: string[] = []
    const out = compileModule(readFileSync(path, "utf8"), path, {
      reserveTemplate: () => templates.push(null) - 1,
      defineTemplate: (id, spec) => void (templates[id] = spec),
      nativeView: (name) => void views.push(name),
    })
    expect(Object.keys(out.components).sort()).toEqual([name])
    expect(out.warnings).toEqual([])
    expect(views).toEqual([])
  })
})
