# Hear Agent Jam while your agent works

Agent Jam generates a backing part on your Apple silicon Mac. Session Score sends the model a musical mood, tempo and chord position. Prompts, tool output and session names stay out of the model. It works with the local dashboard and the Mac app from v0.2.0-beta.2 onward.

## Set it up once

Install Node.js 22.12 or later and [uv](https://docs.astral.sh/uv/). Download and unzip the [matching source code](https://github.com/OmTheLast/Session-Score/archive/refs/tags/v0.2.0-beta.2.zip) or use your Session Score checkout. Open Terminal in that folder and run the following command. Allow about 3 GB for the Python environment, model and audio resources.

```sh
npm run setup:jam
```

The installer checks that the model loads and keeps the installation under `~/Library/Application Support/Session Score/Agent Jam`. The app starts its own helper when needed. The model weights stay outside the Mac ZIP.

## Listen

Open the updated Mac app or run `npm run dev` and open the printed address. Choose **Electronic** at **120 BPM**, turn on **Agent Jam** and link your sessions. Send a prompt. The bass starts with verified work and the generated part joins on a bar boundary once the model is ready. The switch and level are saved on this device. Start at 60% and adjust the level to taste.

Switch off Agent Jam to keep the regular arrangement playing. Disconnect audio to stop both. On normal completion, the remaining sound fades. A cancellation or a lost feed stops it. The helper releases the model after 30 seconds without requests.

The model follows Am, F, Dm and E and gets beat cues at the chosen tempo. It can still play accents between beats. The live mix adjusts gain gradually because future audio is unknown. The [listening experiment](../experiments/agent-jam/EXPERIMENT.md) measured a fixed 120 BPM arrangement and matched levels across complete clips.

Chirag Patnaik contributed the original Agent Jam concept, prototype and mood mapping. The app uses [Google Magenta RealTime](https://github.com/magenta/magenta-realtime) with the mrt2_small model via MLX. Its code uses Apache 2.0 and its model weights use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
