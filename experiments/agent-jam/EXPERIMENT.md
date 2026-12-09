# Agent Jam listening experiment

9 December 2026

Google Magenta RealTime’s small model followed Session Score’s chords when given explicit notes. It did not reliably place its own accents on the beat. Keep the app in charge of the bass and drums. The strongest use to explore is a quiet generated pad or upper melody.

This experiment adapts Chirag Patnaik’s Agent Jam idea and mood mapping. It uses Google Magenta RealTime 3.0.0 with the mrt2_small MLX export on Apple silicon. The model package lists Apache 2.0 for code and CC BY 4.0 for weights. Model files, captures and session measurements stay under the ignored .local/jam directory. The experiment runs separately from the shipped app.

## What changed

The prototype pushed audio as fast as it could generate it. Here, the browser requests 400 ms at a time only when it has at most 400 ms left. Every work interval gets its own generation state and output gain. A late answer from a previous interval is discarded. Normal completion fades the existing audio. Cancellation, disconnect and stale evidence silence the player. No new music is generated just to finish a turn.

## Music test

Three paired 32-second sequences covered reading, editing, commands and dense work in different orders. Each mood lasted eight seconds. Identical repeated inputs gave identical waveforms on this export, so the three sequences use different orders. The mood-only baseline uses Chirag’s prompts and 40% style blending each second. The guided version also supplies the notes of Am, F, Dm and E, with a drum cue every quarter note at 120 BPM. At 25 model frames per second, beat intervals alternate between 13 and 12 frames. The generated waveform is free to deviate.

| Measure, mean over three sequences | Mood only | Guided |
| --- | ---: | ---: |
| Prominent pitched energy matching the current chord | 26.4% | 83.5% |
| Same measure with the target chords shifted to the wrong bars | 26.2% | 28.6% |
| Detected attacks within 60 ms of a quarter-note beat | 26.7% | 34.0% |
| Compute seconds per second of generated audio | 0.282 | 0.281 |

The analysis uses generated audio alone and skips the first four seconds. It groups the eight strongest spectral peaks from 80 to 1,000 Hz by pitch class every quarter second. Harmonics can count as pitches. The timing measure finds changes in the spectrum, including subdivisions and intentional syncopation. A uniform spread would put about 24% of attacks inside these windows. Neither measure is a listener rating or proof of a perfect tempo lock.

The listening pair uses the first sequence with the same Session Score Electronic arrangement, identical 130 Hz low cut and equal average generated-layer power. The final 0.8 seconds fade. The one-minute live recording is separate. It uses real Codex activity through the local SessionGroup reader, plus the normal bass and action engine and the guided player. Live mood changes depend on the activity that actually occurred. The test browser is muted at the speakers and captures only its own audio graph.

In the final 60-second Codex capture, the two layers started on the same audio clock. The player scheduled 151 blocks with no detected gaps. It queued at most 0.68 seconds, and the median request-to-scheduled-start wait was 389 ms. Real activity was limited to commands and tool returns. Controlled cancellation and disconnect measured silence after 90 ms. Completion measured silence after 500 ms, and a stalled feed was silent at 2.4 seconds. Two late blocks were discarded during lifecycle tests. The recording ends with a short export fade because the real session was still working.

## Repeat on this Mac

Run from the Session Score root. The installed environment, model and shared resources are in .local/jam. Close other test runs first. Use an active Codex session for the live test.

```sh
.local/jam/venv/bin/python experiments/agent-jam/model.py
.local/jam/venv/bin/python experiments/agent-jam/analyze.py
.local/jam/venv/bin/python experiments/agent-jam/mix.py
.local/jam/venv/bin/python experiments/agent-jam/live.py
```

The live test measures scheduling gaps, queue depth and request-to-scheduled-start time. A request wait does not measure when a listener first perceives a mood change. The style itself blends once per second. Controlled end states run after the real session capture. These checks cover short runs on this Mac at 120 BPM. They do not establish long-session stability, other tempos or other agents.

## Install on a fresh Apple silicon checkout

The experiment needs Chrome, FFmpeg, Node.js and uv. These commands install the runtime and model locally. The download is about 1.8 GB for model files and shared resources, plus the Python environment.

```sh
uv venv --python 3.12 .local/jam/venv
uv pip install --python .local/jam/venv/bin/python 'magenta-rt[mlx]==3.0.0' scipy soundfile playwright
MAGENTA_HOME="$PWD/.local/jam/models" .local/jam/venv/bin/mrt models init
MAGENTA_HOME="$PWD/.local/jam/models" .local/jam/venv/bin/mrt models download mrt2_small
```
