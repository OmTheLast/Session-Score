"""Local Agent Jam experiment. Run from the Session Score root on Apple silicon."""
import os, time, json
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / ".local/jam"
OUT.mkdir(parents=True, exist_ok=True)
os.environ.setdefault("MAGENTA_HOME", str(OUT / "models"))
import sys
sys.path.insert(0, str(ROOT / "jam"))
from composer import Composer, MOODS, RATE, FPS, CHORDS
import soundfile as sf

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
