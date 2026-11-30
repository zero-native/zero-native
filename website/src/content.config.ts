import { defineCollection } from "astro:content"
import { z } from "astro/zod"
import { docsLoader } from "@astrojs/starlight/loaders"
import { docsSchema } from "@astrojs/starlight/schema"

export const collections = {
  docs: defineCollection({
    loader: docsLoader(),
    // platforms: the badges under a page's title (plugins), from its package.json's zeroNative.platforms.
    schema: docsSchema({ extend: z.object({ platforms: z.array(z.enum(["android", "ios"])).optional() }) }),
  }),
}
