# Numbers we measured

Release builds only. Each table says on what phone, and how the time was taken.

## The same chat app in React Native and zero-native (Android)
A public React Native chat benchmark ([magrinj/rn-vs-exact-chat](https://github.com/magrinj/rn-vs-exact-chat)) rebuilt
in zero-native with the same screen, data, images and paging, and measured side by side on one mid-range Android phone
(Android 14, 720×1600) in the same sitting. Scripts and raw data: the
[zero-native fork](https://github.com/p2pdops/rn-vs-exact-vs-zn-chat) (`ZN-REPORT.md`, `bench/android/`).

| Measure | React Native | zero-native | Sample |
|---|---|---|---|
| APK size (arm64) | 34.7 MB | **16.9 MB** | both carry the same 10.7 MB of photos and waveforms |
| JS in the APK | 3.79 MB | **1.11 MB** | both include the 10,000 rows |
| Start from no process, first frame | 268 ms | **203 ms** | median of 10 (`am start -W`) |
| Start from no process, messages shown | 656 ms | **457 ms** | median of 10, from a screen recording |
| Idle CPU (60 s, 1 message/s) | 31.0% of one core | **10.5%** | 1 run per app |
| Idle memory (PSS), at start | 114.5 MB | **69.1 MB** | 1 run per app |
| Robot flings to reach message 1 | 157 | **25** | the same fling; zn travels about 6 times further per fling |
| Frame time over 20 flings, p50 / p95 / p99 | **9 / 17 / 22 ms** | 9 / 26–28 / 48–53 ms | zero-native's slowest frames are worse (it also goes through 6 times more rows) |

## A production app moved from React Native (Android)
On a Lava Blaze 2 5G (Android 14, MediaTek Dimensity 6020, 4 GB). The two apps were not measured side by side in one
script, so read the notes.

| What | React Native | zero-native | Notes |
|---|---|---|---|
| Play download | 14.88 MB | 6.42 MB | zn: the v0 shell (Compose, Hermes, ML Kit, Firebase, no screens). RN with its packaging fixed is about 13.0 MB |
| Cold start of the full app | 1,147 ms | 501-510 ms | `am start` TotalTime, release builds, measured on different days; zn's first frame is at about 345 ms |
| JS in the app | 4.38 MB bundle | 1.63 MB bytecode + 0.19 MB templates | the same app |
| Native libraries | 27, 25.8 MB raw | 9-15, 10-12 MB raw | arm64 part of the APK |
| OTA update size | ~5 MB full, ~100 KB patch | ~824 KB full, 3-93 KB patch | Android; zn patches measured on six real app changes |
| Tap to screen update | not measured | p50 0.97 ms, p95 2.08 ms | v0 renderer experiment, release |

On a slow Android 9 phone (Infinix Hot 8), the 500-row transaction list scrolls smoothly from the first fling when the
app comes from Google Play (the runtime ships a baseline profile).

## iOS: the sample app on an iPhone 11
Release, arm64, release Hermes.

| What | zero-native | Notes |
|---|---|---|
| App Store size | 4.9 MB download, 13.4 MB installed | Xcode's App Thinning Size Report, with Firebase linked |
| Without Firebase or Lottie | 7.2 MB installed, 2.8 MB zipped | every binary stripped by hand: app 2.8 MB, Hermes 2.9 MB, JS bytecode 1.3 MB. Xcode leaves 1.3 MB of symbols in Hermes |
| Cold start, first frame | 176 ms (Firebase off), 156 ms (on) | median of 15 cold launches (off) or 10 (on), timed from the kernel's process start |
| Cold start, first screens up | 197 ms (off), 178 ms (on) | the screens the JS put up; the OTA check fails fast because the sample's server is localhost |

The first launch after an install takes about 200-600 ms more (iOS sets the app up once); it is left out of the
medians. The sample is small, so a full app starts later.

## How to measure
The rules (release builds only, where the clock starts and stops, what to leave out) are in
[startup-and-performance.md §2](startup-and-performance.md#2-measurement-rules).
