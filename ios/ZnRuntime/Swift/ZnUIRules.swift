// Small rules of the UI props that need only Foundation, so ios/tests/uirules checks them on the Mac against
// Android's: a Carousel's page width, a Text's line limit and auto-fit scale, a TextField's capitalization and
// autocorrect, the part of a focused field kept above the keyboard.
import Foundation

/// A Carousel page's width (ZnRenderer.kt ZnCarousel pageSize): a percent of the width inside the padding (the gap
/// not taken off, rounded, at least 1), else `itemWidth`, else that whole width.
func znCarouselPageWidth(width: CGFloat, padding: CGFloat, itemWidth: CGFloat?, percent: CGFloat?) -> CGFloat {
    let avail = max(width - padding, 0)
    if let percent { return max(1, (avail * percent / 100).rounded()) }
    return itemWidth ?? avail
}

/// numberOfLines as a line limit: 0 or less is no limit (React Native's meaning of 0), nil when not written.
func znTextLineLimit(_ n: Int?) -> Int? {
    guard let n, n > 0 else { return nil }
    return n
}

/// The smallest scale an auto-fit Text may shrink to (ZnRenderer.kt: minimumFontScale ?: 0.5, within 0.01...1), or 1
/// (no shrinking) when adjustsFontSizeToFit is off or there is no numberOfLines.
func znTextMinScale(autoFit: Bool, maxLines: Int?, minimumFontScale: CGFloat?) -> CGFloat {
    guard autoFit, maxLines != nil else { return 1 }
    return min(max(minimumFontScale ?? 0.5, 0.01), 1)
}

/// A TextField's capitalization (ZnTextField.kt KeyboardOptions), as a plain value for UIKit and SwiftUI to map.
enum ZnAutocap: Equatable { case none, sentences, words, characters }

enum ZnFieldRules {
    /// autoCapitalize (Registry.AutoCapitalize, -1 when not written). A written value is used as written, even with a
    /// keyboardType or on a secure field. Not written: none for a secure field or one with a keyboardType (numbers,
    /// email, phone, URL), else sentences, as Android (ZnTextFieldCaps.kt, A32). On a secure field iOS's keyboard
    /// starts in small letters whatever this says (UIKit and SwiftUI fields, simulator, 2026-11-28): this gives sentences
    /// and the field passes it on, but the keyboard doesn't use it there.
    static func autocap(_ written: Int, secure: Bool, keyboardType: Int) -> ZnAutocap {
        switch written {
        case Registry.AutoCapitalize.none: return .none
        case Registry.AutoCapitalize.sentences: return .sentences
        case Registry.AutoCapitalize.words: return .words
        case Registry.AutoCapitalize.characters: return .characters
        // Not written.
        default: return secure || keyboardType > 0 ? .none : .sentences
        }
    }

    /// Autocorrect (and spell checking) on: autoCorrect isn't false and the field isn't secure, as Android.
    static func autocorrect(_ autoCorrect: Bool, secure: Bool) -> Bool { autoCorrect && !secure }

    /// The part of a focused field's [box] (its own space) to keep in view when [room] points of height show: the
    /// whole box when it fits; else the cursor's line ([caret], same space) and the rest of the box under it, when they
    /// fit; else the cursor's line alone, as Compose keeps the cursor in view. A multiline field with no maxHeight grows
    /// past what shows as the user types: its top, as before, put the line being typed off the screen.
    static func partToShow(box: CGRect, caret: CGRect?, room: CGFloat) -> CGRect {
        guard box.height > room, let caret, caret.height > 0 else { return box }
        let under = CGRect(x: box.minX, y: caret.minY, width: box.width, height: box.maxY - caret.minY)
        return under.height <= room ? under : caret
    }

    /// What shows of a scroll view ([seen]: inside its insets) with the [keyboard] (the same space) cut off the side it
    /// covers: the bottom, or the top in a flipped (inverted) List. SwiftUI's ScrollView on iOS 17 takes no keyboard
    /// inset (seen 2026-11-29: its frame and insets stayed as with no keyboard; iOS 26 adds the keyboard to its bottom
    /// inset, so this cuts nothing more there).
    static func seenAbove(_ seen: CGRect, keyboard: CGRect) -> CGRect {
        guard keyboard.height > 0 else { return seen }
        if keyboard.minY > seen.minY && keyboard.minY < seen.maxY {
            return CGRect(x: seen.minX, y: seen.minY, width: seen.width, height: keyboard.minY - seen.minY)
        }
        if keyboard.maxY > seen.minY && keyboard.maxY < seen.maxY {
            return CGRect(x: seen.minX, y: keyboard.maxY, width: seen.width, height: seen.maxY - keyboard.maxY)
        }
        // All of it under the keyboard (or none): left as it is, the offset rules then do what they can.
        return seen
    }
}

/// How far a Pressable's touch area reaches past it on each side (top, start, bottom, end).
struct ZnTouchReach: Equatable {
    var top: CGFloat = 0, start: CGFloat = 0, bottom: CGFloat = 0, end: CGFloat = 0
}

enum ZnTouchRules {
    /// The smallest touch area of a Pressable, per axis: Apple's 44 pt guideline (decided 2026-11-24). Android
    /// gives Compose's 48 dp. An app may lower it, or set 0 to turn it off.
    nonisolated(unsafe) static var minSize: CGFloat = 44

    /// The hitSlop, grown on each axis until the whole area is at least [minSize], the growth split evenly so the area
    /// stays centred on the Pressable. hitSlop only ever adds. A Pressable not laid out yet (0 wide or tall) isn't grown,
    /// so it can't take taps where nothing shows.
    static func reach(width: CGFloat, height: CGFloat, slop: ZnTouchReach, minSize: CGFloat = ZnTouchRules.minSize) -> ZnTouchReach {
        var r = slop
        guard width > 0, height > 0, minSize > 0 else { return r }
        let w = width + r.start + r.end
        if w < minSize { let x = (minSize - w) / 2; r.start += x; r.end += x }
        let h = height + r.top + r.bottom
        if h < minSize { let y = (minSize - h) / 2; r.top += y; r.bottom += y }
        return r
    }

    /// How far [p] is from [r] (0 inside it): where two grown areas overlap, the nearer Pressable takes the touch.
    static func distance(_ p: CGPoint, to r: CGRect) -> CGFloat {
        let dx = max(r.minX - p.x, 0, p.x - r.maxX)
        let dy = max(r.minY - p.y, 0, p.y - r.maxY)
        return (dx * dx + dy * dy).squareRoot()
    }
}
