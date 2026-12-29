<h1 align="center">Session Score</h1>

**Hear what Codex is doing while you work. A bass line plays during a session, and each read, edit or command adds a part you can choose.**

[Try the browser demo](https://ompatnaik.com/projects/session-score/demo/) · [Session Score website and Mac downloads](https://ompatnaik.com/projects/session-score/) · [Listen to the 22-second Electronic sketch from the original prototype](https://raw.githubusercontent.com/OmTheLast/Session-Score/main/electronic.mp3)

Runs locally on Mac or in the browser. Follow Codex directly or connect more agents through Turbella. Prompts and tool output stay out of the dashboard feed.

Built by Om Patnaik in November 2026. [Mac beta v0.2.0-beta.2](https://github.com/OmTheLast/Session-Score/releases/tag/v0.2.0-beta.2)

![Session Score mixer showing the Undertow bass melody, the hold control, and separate levels for bass, keys, synth, chords and drums](guide/mixer.png)

## Install and hear your first session

| Platform | Install |
| --- | --- |
| Mac app | On Apple silicon with macOS 13 or later, use Homebrew below or [download the free ZIP](https://github.com/OmTheLast/Session-Score/releases/download/v0.2.0-beta.2/Session-Score-macOS-arm64.zip) and move the extracted app to Applications. |
| Browser dashboard | With Node.js 22 or later and Git, run `npx github:OmTheLast/Session-Score` to start the dashboard directly from GitHub. Open the printed address and keep the terminal running. |

Pass `--agents` after the GitHub package name to follow Turbella. For the optional Apple silicon model, run `npx github:OmTheLast/Session-Score setup-jam` after installing [uv](https://docs.astral.sh/uv/).

For Homebrew, add the project as a package source. The second command trusts only the Session Score cask. Skip that line if your version of Homebrew has no `trust` command.

```sh
brew tap omthelast/session-score https://github.com/OmTheLast/Session-Score.git
brew trust --cask omthelast/session-score/session-score
brew install --cask omthelast/session-score/session-score
```

Open **Session Score**. Apple has not notarized this ad hoc signed beta. If macOS blocks the first launch and you trust the download, use **System Settings → Privacy & Security → Open Anyway**. [Apple’s first-open instructions](https://support.apple.com/en-us/102445)

Turn on **Link all Codex** and send a prompt in Codex. Bass starts when a session works. A read, edit or command adds a part on the next bar.

The app saves its own settings. To bring over a browser preset, use **Export settings** in the dashboard, then **Import settings** in the app.

To explore the controls before installing, download the listener guide and open it in your browser. Its screenshots show a sample session. The website demo also uses fictional events; it cannot read your agents. [Download the listener guide](https://github.com/OmTheLast/Session-Score/raw/refs/heads/main/guide/index.html)

## Why

When you switch away from a long coding session, you lose track of whether the agent is searching, making changes or finished. Session Score follows the work across all your local Codex sessions. When the last one finishes, the music fades.

## Hear more agents through Turbella

[Turbella](https://github.com/NakliTechie/turbella) follows Claude Code, Codex, Copilot CLI, Cursor, Hermes, opencode, pi and omp, and draws their work as the visualizer next to the music. Install Turbella and start it. For the browser dashboard, run the second command from the Session Score checkout.

```sh
turbella start         # in the Turbella checkout, once
npm run dev:agents     # Session Score plays every agent Turbella sees
```

Claude Code and Codex tool names map to the same read, search, edit and command parts. Turbella sends names, statuses and hashes only, so prompts and tool output never reach the score. In the Mac app or dashboard, choose **Activity source → All agents through Turbella**, then enable **Link all agents**. Choose **Codex logs** to read Codex directly. If the feed stops, playback pauses until fresh work arrives.

## Choose what an action sounds like

Pick Classical, Electronic or Hyperpop. Under **Make the rules**, try assigning keys to file reads and a drum groove to commands. Each part enters on the next bar, so events that happen at irregular times share a beat. You can set each part to last one, two, four or eight bars.

Under **Shape the arrangement**, hold one bass melody or rotate through ten. The mixer controls how much of each part you hear. Under **Mix effects**, switch effects on or off and adjust reverb, echo, activity brightness and kick ducking. Use **Export settings** to save a preset or share it with another listener.

## Add a backing part with Agent Jam

On Apple silicon, [set up Agent Jam](jam/SETUP.md) to generate music locally from the current chords, tempo and agent activity. The optional model and tools need about 3 GB. Try Electronic at 120 BPM with Agent Jam at 60%.

## Notes from building it

I wanted to hear my own coding sessions as they happened. The early version could keep playing after Codex finished, so I tied playback to the start and end of a turn in the session log. Individual tool sounds still felt disconnected, so I gave them a shared bass melody and made them enter on bar boundaries.

## Commands

```sh
npm run setup:jam      # Install the optional backing part on Apple silicon with uv
npm run package:mac    # Build the Mac app and ZIP in dist/
npm run dev            # Start the dashboard on port 8787
npm run dev:agents     # The same, following every agent Turbella sees
PORT=8788 npm run dev  # Choose another port on macOS
npm test               # Run the checks
```

## Verify it yourself

```sh
npm test
```

The tests follow sample session logs through the local HTTP server, including overlapping sessions, cancellations and reconnects. They also check that action phrases stay on the beat and that saved presets keep their settings. To check a built app, run the packaged playback test with an isolated Codex log and app profile.

```sh
uv run --with playwright python desktop/smoke.py "dist/Session Score-darwin-arm64/Session Score.app"
uv run --with playwright python desktop/turbella-smoke.py "dist/Session Score-darwin-arm64/Session Score.app"
```

## Credits and license

[Turbella](https://github.com/NakliTechie/turbella) provides the optional visualizer and multi-agent feed. Chirag Patnaik contributed the multi-agent connection, initial mix effects and Agent Jam prototype. Session Score uses the browser’s Web Audio API to play the music.

Session Score is available under the [MIT License](LICENSE).

[Listener guide](guide/index.html) · [Action rules](ACTIONS.md) · [Earlier audio sketches](samples/README.md) · [Changelog](CHANGELOG.md) · [Sign and publish the Mac app](desktop/DISTRIBUTION.md)
