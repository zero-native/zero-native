package dev.zeronative.runtime

import androidx.compose.ui.text.input.KeyboardCapitalization
import org.junit.Assert.assertEquals
import org.junit.Test

/** TextField autoCapitalize (A32): a written value is used as written; only "not written" (-1) depends on the field. */
class ZnTextFieldCapsTest {
    private val A = Registry.AutoCapitalize
    private val K = Registry.KeyboardType

    @Test
    fun writtenValuesAreUsedAsWritten() {
        assertEquals(KeyboardCapitalization.None, keyboardCapitalization(A.NONE, secure = false, keyboardType = 0))
        assertEquals(KeyboardCapitalization.Words, keyboardCapitalization(A.WORDS, secure = false, keyboardType = 0))
        assertEquals(KeyboardCapitalization.Characters, keyboardCapitalization(A.CHARACTERS, secure = false, keyboardType = K.NUMBER_PAD))
        assertEquals(KeyboardCapitalization.Sentences, keyboardCapitalization(A.SENTENCES, secure = false, keyboardType = 0))
    }

    @Test
    fun writtenSentencesCapitalisesWithAKeyboardTypeOrSecure() {
        assertEquals(KeyboardCapitalization.Sentences, keyboardCapitalization(A.SENTENCES, secure = false, keyboardType = K.EMAIL_ADDRESS))
        assertEquals(KeyboardCapitalization.Sentences, keyboardCapitalization(A.SENTENCES, secure = false, keyboardType = K.PHONE_PAD))
        assertEquals(KeyboardCapitalization.Sentences, keyboardCapitalization(A.SENTENCES, secure = true, keyboardType = 0))
    }

    @Test
    fun notWrittenKeepsTheOldDefault() {
        assertEquals(KeyboardCapitalization.Sentences, keyboardCapitalization(-1, secure = false, keyboardType = 0))
        assertEquals(KeyboardCapitalization.None, keyboardCapitalization(-1, secure = true, keyboardType = 0))
        assertEquals(KeyboardCapitalization.None, keyboardCapitalization(-1, secure = false, keyboardType = K.EMAIL_ADDRESS))
    }
}
