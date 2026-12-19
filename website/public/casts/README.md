# Terminal recordings

`leaktrail-ui.cast` is a real `leaktrail` session in asciicast v2 format, replayed on the site
by asciinema-player (text, not video). Not used by any page now (the site shows the iOS one);
kept up to date with the terminal UI. Re-recorded 2026-12-18 in a 100×24 pseudo-terminal:
`leaktrail ui --port 8092 --no-open` against the repository's test app (examples/fixture-app) on an Android
emulator (Pixel 9 Pro Fold, unfolded, API 36), with the app's tabs tapped through adb (timer ×3,
clean ×1, listener ×2), then `c` (check now) and `s` (confirm). The file ends where `q` was
pressed (the exit screen is cut). Nothing else was edited: the taps and keys were sent on a fixed
schedule from the recording script, so there are no long idle stretches to shorten.

`leaktrail-no-metro.cast`: `leaktrail ui --port 8099 --no-open` with nothing on that port (100×16),
about 7 s, then `q`.

`leaktrail-ui-ios.cast`: the same session on an iOS simulator (iPhone 18 Pro, iOS 27.0), recorded
2026-12-17 in a 100×24 pseudo-terminal: `leaktrail ui --port 8092 --no-open --udid <simulator>`,
the same taps (timer ×3, clean ×1, listener ×2) made with argent, then `c` and `s`. Re-recorded
after the `checked` line was changed to say a GC ran ("checked  after a GC: 3 freed · 3 still
held"). Two stretches were shortened, because the taps and keys came from separate tool calls:
the idle time between "connected" and the first tap (63 s → 4 s) and between the last automatic
check and `c` (25 s → 2.5 s). No output was removed or reordered, only those timestamps moved.
The exit screen is cut, as above. The landing page (`Story.astro`) maps scrolling to this
recording's replay time, so its step times (`T`, `END`) must be updated when it is re-recorded.

`leaktrail-choose.cast`: `leaktrail ui --port 8092 --device iphone --no-open` while only the
Android test app was on Metro (100×16, about 7 s, then `q`; the exit screen is cut). Recorded
2026-12-16 after the chooser was changed to say why it asks.
