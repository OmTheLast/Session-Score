"""Local Agent Jam experiment. Run from the Session Score root on Apple silicon."""
import os, time, json
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / ".local/jam"
OUT.mkdir(parents=True, exist_ok=True)
os.environ.setdefault("MAGENTA_HOME", str(OUT / "models"))
import numpy as np
import soundfile as sf
from magenta_rt.mlx.system import MagentaRTSystemStdMlxfn
from magenta_rt.config import MUSICCOCA, PIANOROLL_WITH_ONSETS, DRUM_PIANOROLL

# Style cues from Chirag Patnaik's Agent Jam prototype.
MOODS = {
    "waiting": "calm ambient synth pads, slow, no drums",
    "reading": "soft sparse electric piano, gentle",
    "editing": "upbeat minimal techno with steady drums",
    "commands": "steady mid-tempo drum groove with bass",
    "busy": "fast driving drum and bass",
    "failed": "tense dark distorted drone, dissonant",
    "finished": "warm bright major chords, resolving, slow",
    "stuck": "uneasy slow rising drone, minimal, circling tension",
}
# Am, F, Dm, E. Inversions keep the upper voices close.
CHORDS = [(57,60,64),(57,60,65),(57,62,65),(56,59,64)]
RATE = 48000
FPS = 25

class Composer:
    def __init__(self):
        start = time.monotonic()
        self.model = MagentaRTSystemStdMlxfn(size="mrt2_small")
        self.styles = {k: np.asarray(self.model.embed_style(v), dtype=np.float32) for k,v in MOODS.items()}
        self.reset()
        print("Loaded and embedded styles in", round(time.monotonic()-start, 3), "seconds",flush=True)

    def reset(self):
        self.state = None
        self.current = self.styles["waiting"].copy()
        self.frame = 0
        self.last_blend = -FPS

    def chunk(self, mood, guided, count=10):
        audio = []
        end = self.frame + count
        while self.frame < end:
            f = self.frame
            if f - self.last_blend >= FPS:
                self.current = .6*self.current + .4*self.styles[mood]
                self.last_blend = f
                self.tokens = self.model.tokenize_style(self.current).tolist()
            cond = {MUSICCOCA.key: self.tokens}
            length = min(end-f, self.last_blend+FPS-f)
            if guided:
                # 120 BPM at 25 frames/s. Alternate 13 and 12 frames to avoid drift.
                beat = (f*2)//25
                onset = (beat*25+1)//2
                first = f == onset
                notes = [0]*128
                for pitch in CHORDS[(beat//4)%4]:
                    notes[pitch] = 2 if first and beat%4==0 else 1
                cond[PIANOROLL_WITH_ONSETS.key] = notes
                cond[DRUM_PIANOROLL.key] = [int(first)]
                length = min(length, 1 if first else ((beat+1)*25+1)//2-f)
            wav, self.state = self.model.generate(conditioning=cond, frames=length, state=self.state,
                cfg_scales={"notes":2.0,"drums":2.0} if guided else None)
            audio.append(wav.samples)
            self.frame += length
        samples = np.concatenate(audio)
        if samples.shape != (count*1920,2) or not np.isfinite(samples).all():
            raise ValueError("Invalid generated audio")
        return samples

if __name__ == "__main__":
    composer = Composer()
    sequences = [
        ["reading","editing","commands","busy"],
        ["commands","busy","reading","editing"],
        ["editing","reading","busy","commands"],
    ]
    for trial, sequence in enumerate(sequences):
        for guided in (False,True):
            composer.reset()
            label = ("guided" if guided else "mood") + str(trial+1)
            times = []
            with sf.SoundFile(OUT/(label+".wav"), "w", RATE, 2, subtype="FLOAT") as out:
                for mood in sequence:
                    for _ in range(20):
                        t = time.monotonic()
                        samples = composer.chunk(mood,guided)
                        times.append(time.monotonic()-t)
                        out.write(samples)
                    out.flush()
                    print(label,mood,round(sum(times),2),"s compute",flush=True)
            (OUT/(label+".json")).write_text(json.dumps(times))
