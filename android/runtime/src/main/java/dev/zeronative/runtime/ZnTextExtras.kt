package dev.zeronative.runtime

import android.content.res.Resources
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.unit.dp

// Registry 25, from the rn-vs-exact-chat port (G4, G7; 2026-12-03). Their own file, so ZnTemplate's lambdas keep the
// names its baseline profile lists.

/**
 * RN textShadowColor / textShadowOffset / textShadowRadius → a Compose text shadow; null when no shadow is written. As
 * RN, the colour is needed for a shadow, and the offset and radius default to 0. Offset and radius are in dp; Compose
 * wants pixels, so they are scaled by the phone's density.
 */
internal fun znTextShadow(p: Map<Int, Any?>): Shadow? {
    val color = (p[Registry.Prop.TEXT_SHADOW_COLOR] as ZnColor?) ?: return null
    // Templates are read outside composition (no LocalDensity): the screen's density, as the app's resources have it.
    val density = Resources.getSystem().displayMetrics.density
    val dx = ((p[Registry.Prop.TEXT_SHADOW_DX] as Number?)?.toFloat() ?: 0f) * density
    val dy = ((p[Registry.Prop.TEXT_SHADOW_DY] as Number?)?.toFloat() ?: 0f) * density
    val blur = ((p[Registry.Prop.TEXT_SHADOW_RADIUS] as Number?)?.toFloat() ?: 0f) * density
    return Shadow(Color(color.argb), Offset(dx, dy), blur)
}

/**
 * The borderTopWidth / borderBottomWidth lines when one has its own colour (RN borderTopColor / borderBottomColor),
 * solid, dashed or dotted, as ZnTemplate draws them with one colour.
 */
internal fun Modifier.znEdgeLines(s: ZnNodeSpec): Modifier {
    val topW = s.borderTopWidth
    val bottomW = s.borderBottomWidth
    val top = s.borderTopColor ?: s.borderColor
    val bottom = s.borderBottomColor ?: s.borderColor
    val dashed = s.borderDashed
    val style = s.borderStyle
    return drawBehind {
        if (topW > 0f) {
            val h = topW.dp.toPx()
            if (dashed) drawLine(top, Offset(0f, h / 2), Offset(size.width, h / 2), h, pathEffect = borderDashes(style, h))
            else drawRect(top, Offset.Zero, Size(size.width, h))
        }
        if (bottomW > 0f) {
            val h = bottomW.dp.toPx()
            if (dashed) {
                val y = size.height - h / 2
                drawLine(bottom, Offset(0f, y), Offset(size.width, y), h, pathEffect = borderDashes(style, h))
            } else drawRect(bottom, Offset(0f, size.height - h), Size(size.width, h))
        }
    }
}
