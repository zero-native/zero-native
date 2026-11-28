package dev.zeronative.runtime

import androidx.compose.ui.semantics.Role
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** A tappable Text's TalkBack role (A50): "link", "text" and "none" get no role; everything else stays a button. */
class ZnPressRoleTest {
    private val R = Registry.AccessibilityRole

    @Test
    fun linkTextAndNoneGetNoRole() {
        assertNull(znTextPressRole(R.LINK))
        assertNull(znTextPressRole(R.TEXT))
        assertNull(znTextPressRole(R.NONE))
    }

    @Test
    fun otherRolesStayAButtonAsBefore() {
        assertEquals(Role.Button, znTextPressRole(null))
        assertEquals(Role.Button, znTextPressRole(R.BUTTON))
        assertEquals(Role.Button, znTextPressRole(R.HEADER))
        assertEquals(Role.Button, znTextPressRole(R.IMAGE))
        assertEquals(Role.Button, znTextPressRole(R.SWITCH))
        assertEquals(Role.Button, znTextPressRole(R.CHECKBOX))
    }
}
