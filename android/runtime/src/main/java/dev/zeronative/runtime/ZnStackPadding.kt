package dev.zeronative.runtime

/**
 * A Stack's own padding in dp (static, or read from its slots when it changes at runtime), for its absolute children:
 * their insets are measured from the padding box around the content box, as in RN (A141). Read while measuring, so a
 * padding from a slot re-measures without a recomposition. Its own file, so ZnRenderer's hot functions keep their
 * profile names.
 */
internal fun stackPadding(s: ZnNodeSpec, inst: ZnInstance): () -> Edges =
    if (s.hasDynamicPadding) {
        { s.mixedEdges(s.paddingProps, s.paddingSlots) { inst.finiteNum(it) } }
    } else {
        val fixed = s.padding ?: NO_PADDING
        { fixed }
    }

private val NO_PADDING = Edges(0f, 0f, 0f, 0f)
