# Changelog

## [Unreleased]

- [Agent Jam](jam/SETUP.md) adds an optional, locally generated backing part to the Mac app and dashboard. The model follows the current chord, tempo and real agent activity. A saved switch and volume control let you blend it with your existing mix.

- The Mac app and browser now share a Turbella reader, with an activity-source selector. Source loss or a frozen daemon pauses playback; old reconnect backlog cannot restart it.
- Saved per-preset effects controls adjust reverb, beat-matched echoes, activity brightness and kick ducking. Disconnect and cancellation clear effect tails; normal completion fades the full mix.
- The fictional browser demo uses the same effects engine and clearly explains that it does not read real agent sessions.
- Updated desktop packaging dependencies; added packaged multi-agent, effects lifecycle and source-loss regression checks.

- The browser dashboard can play the score for every agent a local Turbella daemon follows (Claude Code, Codex, Copilot CLI, Cursor, Hermes, opencode, pi and omp), not only Codex. Start it with `npm run dev:agents`; Codex logs stay the default source.
- The mix gains space and movement: a reverb, a dotted-eighth delay, a low-pass filter that opens as work gets busier and rings when actions repeat, and a duck on every kick. Drums stay dry and the bass stays out of the reverb.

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
