package dev.zeronative.runtime

import androidx.compose.ui.text.input.KeyboardCapitalization

/**
 * TextField autoCapitalize (Registry.AutoCapitalize, -1 when not written) → the keyboard's capitalization. In its own
 * file so a JVM unit test can call it (ZnTextField.kt makes a main-thread Handler when it loads).
 */
internal fun keyboardCapitalization(written: Int, secure: Boolean, keyboardType: Int): KeyboardCapitalization = when (written) {
    Registry.AutoCapitalize.NONE -> KeyboardCapitalization.None
    Registry.AutoCapitalize.WORDS -> KeyboardCapitalization.Words
    Registry.AutoCapitalize.CHARACTERS -> KeyboardCapitalization.Characters
    // A written "sentences" is used as written, even with a keyboardType or on a secure field (A32).
    Registry.AutoCapitalize.SENTENCES -> KeyboardCapitalization.Sentences
    // Not written: none for a secure field or one with a keyboardType (numbers, email, phone, URL), else sentences.
    else -> if (secure || keyboardType > 0) KeyboardCapitalization.None else KeyboardCapitalization.Sentences
}
