# Changelog

## [Unreleased]

## [0.2.0-beta.2] — 2026-12-09

### Added

- The Mac app and local dashboard can follow all agents connected to [Turbella](https://github.com/NakliTechie/turbella). Codex logs remain the default.
- [Agent Jam](jam/SETUP.md) adds an optional backing part generated on Apple silicon. It follows the chords, tempo and agent activity. The model installs separately.
- Each preset saves controls for reverb, echo, brightness and how much the mix dips on each kick.

### Changed

- The browser demo uses the same mix effects with fictional events. Each build keeps its own files so cached pages load matching versions.

### Fixed

- Playback stops if the Turbella feed disconnects or freezes. Reconnecting waits for fresh activity.
- Cancelling clears lingering echoes. Normal completion fades the whole mix.

## [0.2.0-beta.1] — 2026-11-11

- The free Apple silicon Mac beta reads local Codex sessions directly. The ZIP includes the runtime and opens as a desktop app.
- The website includes first-open instructions and an interactive browser demo with the same music engine and fictional session events.
- The local browser server now returns HTTP 400 for a malformed request and continues serving the dashboard.

## [0.1.0] — 2026-11-09

### Added

- A local dashboard turns activity across Codex sessions into one live soundtrack.
- Ten bass melodies share a beat with keys, chords, drums and fills triggered by agent actions.
- Three presets include a mixer and per-action controls for sound, variation and phrase length.

### Changed

- Saved action lengths double once on upgrade. Normal completion fades sounding notes for up to 0.8 seconds.
