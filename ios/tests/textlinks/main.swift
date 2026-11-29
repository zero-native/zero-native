// Where a Text's span links are drawn (ZnTextLinkRects.swift), on the Mac: tools/ios-unit-test.ts builds this with
// AppKit's TextKit, the same layout code as UIKit's. A Pressable around the Text leaves taps in these pieces to the
// links (ZnText.swift ZnSpanLinkBoxes), as Android's LinkAnnotation takes the taps on its link's own lines.
import AppKit
import Foundation

var failures = 0
var count = 0

func check(_ name: String, _ ok: Bool, _ detail: @autoclosure () -> String = "", line: Int = #line) {
    count += 1
    if !ok {
        failures += 1
        print("FAIL \(name) (line \(line)) \(detail())")
    }
}

let font = NSFont.systemFont(ofSize: 14)

/// A piece of the text: plain words, or a link with its span index.
enum Part {
    case plain(String)
    case link(String, Int)
}

func text(_ parts: [Part]) -> NSAttributedString {
    let out = NSMutableAttributedString()
    for p in parts {
        switch p {
        case .plain(let s): out.append(NSAttributedString(string: s, attributes: [.font: font]))
        case .link(let s, let i): out.append(NSAttributedString(string: s, attributes: [.font: font, znSpanLinkKey: i]))
        }
    }
    return out
}

func laid(_ t: NSAttributedString, align: ZnSpanLinkAlign = .leading, rtl: Bool = false, spacing: CGFloat = 0) -> NSAttributedString {
    znSpanLinkParagraphs(t, align: align, rtl: rtl, lineSpacing: spacing)
}

func width(_ s: String) -> CGFloat { (s as NSString).size(withAttributes: [.font: font]).width }

// Two links on one line: one piece each, in order, where their words are.
let agree = text([.plain("I agree to the "), .link("terms", 1), .plain(" and "), .link("privacy", 3)])
let two = znSpanLinkRects(laid(agree), width: 300, maxLines: nil)
check("two links: two pieces", two.count == 2, "\(two)")
if two.count == 2 {
    check("terms first", two[0].span == 1 && two[1].span == 3, "\(two)")
    check("terms starts after 'I agree to the '", abs(two[0].rect.minX - width("I agree to the ")) < 1, "\(two[0].rect)")
    check("terms is as wide as its word", abs(two[0].rect.width - width("terms")) < 1, "\(two[0].rect)")
    check("privacy after ' and '", abs(two[1].rect.minX - width("I agree to the terms and ")) < 1, "\(two[1].rect)")
    check("one line", two[0].rect.minY == 0 && two[1].rect.minY == 0, "\(two)")
    check("a line's height", two[0].rect.height > 14 && two[0].rect.height < 22, "\(two[0].rect)")
}

// No link, or no room: nothing.
check("no link", znSpanLinkRects(laid(text([.plain("just words")])), width: 300, maxLines: nil).isEmpty)
check("no width", znSpanLinkRects(laid(agree), width: 0, maxLines: nil).isEmpty)

// A link that wraps: a piece at the end of the first line and one at the start of the second.
let wrap = text([.plain("Before the link: "), .link("read the whole refund policy", 1), .plain(" after.")])
let w = (width("Before the link: read the whole") + 4).rounded()
let wrapped = znSpanLinkRects(laid(wrap), width: w, maxLines: nil)
check("wrapped: two pieces", wrapped.count == 2, "\(wrapped)")
if wrapped.count == 2 {
    let a = wrapped[0].rect, b = wrapped[1].rect
    check("both the same span", wrapped[0].span == 1 && wrapped[1].span == 1)
    check("first piece after 'Before the link: '", abs(a.minX - width("Before the link: ")) < 1, "\(a)")
    check("second piece on the next line", b.minY >= a.maxY - 0.5, "\(a) \(b)")
    check("second piece at the line's start", b.minX < 1, "\(b)")
    check("second piece is 'refund policy'", abs(b.width - width("refund policy")) < 1, "\(b)")
}

// lineHeight's extra spacing moves the second line down by it.
let spaced = znSpanLinkRects(laid(wrap, spacing: 10), width: w, maxLines: nil)
if spaced.count == 2, wrapped.count == 2 {
    check("line spacing moves line 2", abs((spaced[1].rect.minY - wrapped[1].rect.minY) - 10) < 1, "\(spaced) \(wrapped)")
} else {
    check("spaced: two pieces", false, "\(spaced)")
}

// numberOfLines={1}: the second line isn't drawn, so the link keeps only what shows of its first piece.
let one = znSpanLinkRects(laid(wrap), width: w, maxLines: 1)
check("one line: no piece on line 2", one.allSatisfy { $0.rect.minY < 1 }, "\(one)")

// A right-to-left layout: "start" is the right edge, so a short line's link sits at the right.
let rtl = znSpanLinkRects(laid(text([.plain("a "), .link("link", 0)]), rtl: true), width: 300, maxLines: nil)
check("rtl: one piece", rtl.count == 1, "\(rtl)")
if let r = rtl.first { check("rtl: at the right edge", r.rect.maxX > 290, "\(r.rect)") }
// Centred: in the middle.
let mid = znSpanLinkRects(laid(text([.link("link", 0)]), align: .center), width: 300, maxLines: nil)
if let r = mid.first { check("centred", abs(r.rect.midX - 150) < 1, "\(r.rect)") } else { check("centred: a piece", false) }
// End in a left-to-right layout: at the right.
let end = znSpanLinkRects(laid(text([.link("link", 0)]), align: .trailing), width: 300, maxLines: nil)
if let r = end.first { check("end", r.rect.maxX > 299, "\(r.rect)") } else { check("end: a piece", false) }

// Two links side by side (no space between them): two pieces, not one.
let side = znSpanLinkRects(laid(text([.link("Terms", 0), .link("Privacy", 1)])), width: 300, maxLines: nil)
check("side by side: two pieces", side.count == 2 && side.first?.span == 0 && side.last?.span == 1, "\(side)")

print("textlinks: \(count - failures) of \(count) passed")
exit(failures == 0 ? 0 : 1)
