// iOS's small UI rules (ZnUIRules.swift), on the Mac: tools/ios-unit-test.ts builds this with Registry.swift
// (sources.txt). The cases follow android/runtime: ZnRenderer.kt ZnCarousel's pageSize and the TEXT branch's
// TextAutoSize, ZnTextField.kt's KeyboardOptions (capitalization, autoCorrectEnabled).
import CoreGraphics
import Foundation

var failures = 0
var count = 0

func check<T: Equatable>(_ name: String, _ got: T, _ want: T, line: Int = #line) {
    count += 1
    if got != want {
        failures += 1
        print("FAIL \(name) (line \(line)): got \(got), want \(want)")
    }
}

// Carousel pages: a percent of the width inside the padding (gap not taken off), rounded, at least 1.
check("80% of 393 - 24", znCarouselPageWidth(width: 393, padding: 24, itemWidth: nil, percent: 80), 295)
check("percent wins over itemWidth", znCarouselPageWidth(width: 300, padding: 0, itemWidth: 120, percent: 50), 150)
check("itemWidth", znCarouselPageWidth(width: 300, padding: 20, itemWidth: 120, percent: nil), 120)
check("full width", znCarouselPageWidth(width: 300, padding: 20, itemWidth: nil, percent: nil), 280)
check("tiny percent is 1", znCarouselPageWidth(width: 100, padding: 0, itemWidth: nil, percent: 0.1), 1)
check("no room", znCarouselPageWidth(width: 10, padding: 30, itemWidth: nil, percent: nil), 0)

// numberOfLines: 0 or less is no limit (React Native's 0), as not written.
check("lines 3", znTextLineLimit(3), 3)
check("lines 1", znTextLineLimit(1), 1)
check("lines 0 is no limit", znTextLineLimit(0), nil)
check("lines -1 is no limit", znTextLineLimit(-1), nil)
check("lines not written", znTextLineLimit(nil), nil)
// Auto-fit with numberOfLines 0: no limit, so no shrinking.
check("auto-fit, lines 0", znTextMinScale(autoFit: true, maxLines: znTextLineLimit(0), minimumFontScale: 0.3), 1)

// Auto-fit: only with numberOfLines; minimumFontScale 0.5 when not written, within 0.01...1.
check("off", znTextMinScale(autoFit: false, maxLines: 1, minimumFontScale: 0.3), 1)
check("no numberOfLines", znTextMinScale(autoFit: true, maxLines: nil, minimumFontScale: 0.3), 1)
check("default 0.5", znTextMinScale(autoFit: true, maxLines: 1, minimumFontScale: nil), 0.5)
check("written", znTextMinScale(autoFit: true, maxLines: 2, minimumFontScale: 0.8), 0.8)
check("clamped low", znTextMinScale(autoFit: true, maxLines: 1, minimumFontScale: 0), 0.01)
check("clamped high", znTextMinScale(autoFit: true, maxLines: 1, minimumFontScale: 3), 1)

// Capitalization: a written value as written; not written: none for secure or a keyboardType (A32, as Android).
typealias A = Registry.AutoCapitalize
typealias K = Registry.KeyboardType
check("none", ZnFieldRules.autocap(A.none, secure: false, keyboardType: 0), .none)
check("words", ZnFieldRules.autocap(A.words, secure: false, keyboardType: 0), .words)
check("characters", ZnFieldRules.autocap(A.characters, secure: false, keyboardType: 0), .characters)
check("characters on a number pad", ZnFieldRules.autocap(A.characters, secure: false, keyboardType: K.numberPad), .characters)
check("not written", ZnFieldRules.autocap(-1, secure: false, keyboardType: 0), .sentences)
check("not written, secure", ZnFieldRules.autocap(-1, secure: true, keyboardType: 0), .none)
check("not written, email", ZnFieldRules.autocap(-1, secure: false, keyboardType: K.emailAddress), .none)
check("sentences", ZnFieldRules.autocap(A.sentences, secure: false, keyboardType: 0), .sentences)
check("sentences on a phone pad", ZnFieldRules.autocap(A.sentences, secure: false, keyboardType: K.phonePad), .sentences)
check("sentences, email", ZnFieldRules.autocap(A.sentences, secure: false, keyboardType: K.emailAddress), .sentences)
check("sentences, secure", ZnFieldRules.autocap(A.sentences, secure: true, keyboardType: 0), .sentences)

// Autocorrect: on unless written false, never on a secure field.
check("autocorrect default", ZnFieldRules.autocorrect(true, secure: false), true)
check("autocorrect off", ZnFieldRules.autocorrect(false, secure: false), false)
check("autocorrect secure", ZnFieldRules.autocorrect(true, secure: true), false)

// Touch area: at least 44 per axis, centred; hitSlop only adds; nothing for a Pressable not laid out.
let none = ZnTouchReach()
check("36 icon grows 4 each side", ZnTouchRules.reach(width: 36, height: 36, slop: none), ZnTouchReach(top: 4, start: 4, bottom: 4, end: 4))
check("big row unchanged", ZnTouchRules.reach(width: 300, height: 56, slop: none), none)
check("wide but short", ZnTouchRules.reach(width: 120, height: 20, slop: none), ZnTouchReach(top: 12, start: 0, bottom: 12, end: 0))
check("slop counts toward 44", ZnTouchRules.reach(width: 24, height: 24, slop: ZnTouchReach(top: 4, start: 4, bottom: 4, end: 4)),
      ZnTouchReach(top: 10, start: 10, bottom: 10, end: 10))
check("big slop kept", ZnTouchRules.reach(width: 24, height: 24, slop: ZnTouchReach(top: 20, start: 20, bottom: 20, end: 20)),
      ZnTouchReach(top: 20, start: 20, bottom: 20, end: 20))
check("uneven slop: growth split evenly", ZnTouchRules.reach(width: 20, height: 44, slop: ZnTouchReach(top: 0, start: 10, bottom: 0, end: 0)),
      ZnTouchReach(top: 0, start: 17, bottom: 0, end: 7))
check("not laid out", ZnTouchRules.reach(width: 0, height: 0, slop: none), none)
check("turned off", ZnTouchRules.reach(width: 10, height: 10, slop: none, minSize: 0), none)
check("distance inside", ZnTouchRules.distance(CGPoint(x: 5, y: 5), to: CGRect(x: 0, y: 0, width: 10, height: 10)), 0)
check("distance right", ZnTouchRules.distance(CGPoint(x: 13, y: 5), to: CGRect(x: 0, y: 0, width: 10, height: 10)), 3)
check("distance corner", ZnTouchRules.distance(CGPoint(x: 13, y: 14), to: CGRect(x: 0, y: 0, width: 10, height: 10)), 5)

// A focused field kept in view as it grows (ZnFieldFocus.reveal): the whole box when it fits; else the cursor's line
// and the box under it; else the cursor's line alone.
let tallBox = CGRect(x: 0, y: 0, width: 300, height: 450)
check("box fits", ZnFieldRules.partToShow(box: CGRect(x: 0, y: 0, width: 300, height: 120), caret: CGRect(x: 10, y: 90, width: 2, height: 18), room: 400),
      CGRect(x: 0, y: 0, width: 300, height: 120))
check("tall box, typing at the end", ZnFieldRules.partToShow(box: tallBox, caret: CGRect(x: 10, y: 421, width: 2, height: 18), room: 400),
      CGRect(x: 0, y: 421, width: 300, height: 29))
check("tall box, cursor near the top: its line alone", ZnFieldRules.partToShow(box: tallBox, caret: CGRect(x: 10, y: 11, width: 2, height: 18), room: 400),
      CGRect(x: 10, y: 11, width: 2, height: 18))
check("tall box, no cursor", ZnFieldRules.partToShow(box: tallBox, caret: nil, room: 400), tallBox)
check("tall box, empty cursor", ZnFieldRules.partToShow(box: tallBox, caret: .zero, room: 400), tallBox)

// What shows of a scroll view with the keyboard: its bottom cut off (iOS 17's ScrollView has no keyboard inset), the
// top in a flipped List, nothing more when the insets already leave it out (iOS 26).
let seen = CGRect(x: 0, y: 100, width: 393, height: 707)
check("no keyboard", ZnFieldRules.seenAbove(seen, keyboard: .zero), seen)
check("keyboard over the bottom", ZnFieldRules.seenAbove(seen, keyboard: CGRect(x: 0, y: 571, width: 393, height: 336)),
      CGRect(x: 0, y: 100, width: 393, height: 471))
check("keyboard over the top (flipped)", ZnFieldRules.seenAbove(seen, keyboard: CGRect(x: 0, y: -100, width: 393, height: 336)),
      CGRect(x: 0, y: 236, width: 393, height: 571))
check("keyboard below what shows (an inset leaves it out)", ZnFieldRules.seenAbove(seen, keyboard: CGRect(x: 0, y: 807, width: 393, height: 336)), seen)
check("keyboard over all of it", ZnFieldRules.seenAbove(seen, keyboard: CGRect(x: 0, y: 0, width: 393, height: 900)), seen)

print(failures == 0 ? "ios ui rules: \(count) checks passed" : "ios ui rules: \(failures) of \(count) checks failed")
exit(failures == 0 ? 0 : 1)
