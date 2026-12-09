"""Private pipe protocol. One 400 ms stereo block per request."""
import base64
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from composer import Composer, np

composer = Composer()
owner = None
expected = 0
for line in sys.stdin:
    request = json.loads(line)
    if request.get("warm"):
        print("ready", flush=True)
        continue
    if request["seq"] == 0:
        owner = request["id"]
        expected = 0
        composer.reset(request["bpm"], request["bar"])
    if owner != request["id"] or request["seq"] != expected:
        print("expired", flush=True)
        continue
    samples = composer.chunk(request["mood"], True)
    expected += 1
    pcm = (np.clip(samples, -1, 1) * 32767).astype("<i2")
    print(base64.b64encode(pcm.tobytes()).decode("ascii"), flush=True)
