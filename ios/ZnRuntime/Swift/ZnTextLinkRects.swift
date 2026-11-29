// Where a Text's span links (nested <Text onPress>, registry 16) are drawn, so a Pressable around the Text leaves a tap
// on a link's words to the link and keeps a tap on the other words (ZnText.swift ZnSpanLinkBoxes, ZnPress.swift
// ZnTouchControl.hitTest). Android's links do this by themselves: Compose's LinkAnnotation puts a clickable on each
// link's own shape (its laid-out lines), inside the Pressable's clickable, and the innermost one takes the tap.
// SwiftUI's Text keeps its link taps to itself and tells nobody where the links are, so the same text is laid out
// again here with TextKit (the same fonts, sizes, letter spacing, line spacing, alignment and line limit) and each
// link's line pieces are read from that layout: a link that wraps gets one piece per line, and a right-to-left text's
// lines sit on the right as SwiftUI draws them. TextKit only: ios/tests/textlinks checks it on the Mac (AppKit's
// TextKit is the same code).
import Foundation
#if canImport(UIKit)
import UIKit
#else
import AppKit
#endif

/// Marks a span link's characters in the layout copy (ZnSpanLinkBoxes): the span's index.
let znSpanLinkKey = NSAttributedString.Key("znSpanLink")

/// A Text's alignment as written (textAlign: start, center, end), for the layout copy.
enum ZnSpanLinkAlign { case leading, center, trailing }

/// [text] with the paragraph settings SwiftUI's Text draws it with: [align] ("start" is the right edge in a right-to-left
/// layout, as SwiftUI's leading), [rtl] the layout's direction (the paragraph's base direction, as SwiftUI takes it from
/// the layout direction), [lineSpacing] the extra space between lines (SwiftUI's lineSpacing, ZnText.swift's lineHeight).
func znSpanLinkParagraphs(_ text: NSAttributedString, align: ZnSpanLinkAlign, rtl: Bool, lineSpacing: CGFloat) -> NSAttributedString {
    let p = NSMutableParagraphStyle()
    switch align {
    case .leading: p.alignment = rtl ? .right : .left
    case .center: p.alignment = .center
    case .trailing: p.alignment = rtl ? .left : .right
    }
    p.baseWritingDirection = rtl ? .rightToLeft : .leftToRight
    p.lineSpacing = max(lineSpacing, 0)
    // As SwiftUI's Text and UILabel break lines (not TextKit's plain default).
    p.lineBreakStrategy = .standard
    let out = NSMutableAttributedString(attributedString: text)
    out.addAttribute(.paragraphStyle, value: p, range: NSRange(location: 0, length: out.length))
    return out
}

/// Each span link's pieces in a box [width] wide, one per line it is on (in the box's own space, x from the left), in
/// text order: (the span's index, the piece). [maxLines] (nil: no limit) cuts the text as SwiftUI's lineLimit does, with
/// "…": a link cut off has no piece past the last line. The box is the Text's frame: SwiftUI's Text is as wide as its
/// longest line, so the layout gets half a point more, or a line that just fits could wrap here and not there.
func znSpanLinkRects(_ text: NSAttributedString, width: CGFloat, maxLines: Int?) -> [(span: Int, rect: CGRect)] {
    guard width > 0, text.length > 0 else { return [] }
    var links: [(Int, NSRange)] = []
    text.enumerateAttribute(znSpanLinkKey, in: NSRange(location: 0, length: text.length)) { value, range, _ in
        if let i = value as? Int, range.length > 0 { links.append((i, range)) }
    }
    guard !links.isEmpty else { return [] }
    let storage = NSTextStorage(attributedString: text)
    let manager = NSLayoutManager()
    let container = NSTextContainer(size: CGSize(width: width + 0.5, height: .greatestFiniteMagnitude))
    container.lineFragmentPadding = 0
    container.maximumNumberOfLines = max(maxLines ?? 0, 0)
    container.lineBreakMode = maxLines == nil ? .byWordWrapping : .byTruncatingTail
    manager.addTextContainer(container)
    storage.addLayoutManager(manager)
    manager.ensureLayout(for: container)
    let used = manager.usedRect(for: container)
    // The glyphs laid out: past the line limit there are none (TextKit gives such glyphs an empty rect at the end).
    var shown = manager.glyphRange(for: container)
    // The words the last line's "…" stands for are not drawn either.
    if maxLines != nil, shown.length > 0 {
        let cut = manager.truncatedGlyphRange(inLineFragmentForGlyphAt: NSMaxRange(shown) - 1)
        if cut.location != NSNotFound, cut.location >= shown.location {
            shown.length = cut.location - shown.location
        }
    }
    var out: [(span: Int, rect: CGRect)] = []
    for (i, range) in links {
        let glyphs = NSIntersectionRange(manager.glyphRange(forCharacterRange: range, actualCharacterRange: nil), shown)
        guard glyphs.length > 0 else { continue }
        let none = NSRange(location: NSNotFound, length: 0)
        manager.enumerateEnclosingRects(forGlyphRange: glyphs, withinSelectedGlyphRange: none, in: container) { r, _ in
            // In the Text's frame: never past its edges (the extra half point, a line's trailing space).
            let piece = r.intersection(CGRect(x: 0, y: 0, width: width, height: max(used.maxY, r.maxY)))
            if !piece.isNull, piece.width >= 1, piece.height >= 1 { out.append((i, piece)) }
        }
    }
    return out
}
