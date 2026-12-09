"""Compare raw model output against the 120 BPM grid and four target chords."""
import json
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import find_peaks, resample_poly
OUT = Path(__file__).resolve().parents[2]/".local/jam"
CHORDS = [(9,0,4),(5,9,0),(2,5,9),(4,8,11)]

def analyze(path):
    samples, sr = sf.read(path)
    assert sr == 48000 and len(samples) == 32*sr
    y = resample_poly(samples.mean(axis=1),1,4)
    # Spectral flux at 10 ms intervals. Ignore the first four seconds for startup.
    frames = np.lib.stride_tricks.sliding_window_view(y, 1024)[::120]
    spec = np.abs(np.fft.rfft(frames*np.hanning(1024)))
    flux = np.maximum(0,np.diff(np.log1p(20*spec),axis=0)).sum(axis=1)
    peaks = find_peaks(flux,distance=14,prominence=np.percentile(flux,70)*.45)[0]
    times = (peaks+1)*.01+512/12000
    times = times[times>=4]
    distances = abs((times+.25)%.5-.25)
    # Fraction of pitched peak energy matching the CURRENT triad, measured in
    # 0.25 s windows. Recompare against rotated chords as a control.
    chroma = []
    for i in range(16,128):
        x = y[i*3000:(i+1)*3000]
        a = abs(np.fft.rfft(x*np.hanning(len(x)),16384))
        f = np.fft.rfftfreq(16384,1/12000)
        k = find_peaks(a)[0]
        k = k[(f[k]>=80)&(f[k]<1000)]
        k = k[np.argsort(a[k])[-8:]]
        bins = np.rint(69+12*np.log2(f[k]/440)).astype(int)%12
        c = np.bincount(bins,weights=a[k]**2,minlength=12)
        chroma.append(c/(c.sum()+1e-12))
    match = [np.mean([c[list(CHORDS[((i+16)//8+offset)%4])].sum() for i,c in enumerate(chroma)]) for offset in range(4)]
    grid = abs(np.mean(np.exp(2j*np.pi*times/.5))) if len(times) else 0
    timing = np.array(json.loads(path.with_suffix(".json").read_text()))
    return dict(clip=path.stem,peak=float(abs(samples).max()),rms=float(np.sqrt(np.mean(samples**2))),
        compute_per_second=timing.sum()/32,chunk_p95_ms=np.percentile(timing,95)*1000,
        onsets=len(times),on_grid_pct=float(100*np.mean(distances<=.06)) if len(times) else None,
        pulse_coherence=float(grid),chord_pct=100*match[0],rotated_pct=100*np.mean(match[1:]))
if __name__ == "__main__":
    rows = [analyze(p) for p in sorted(OUT.glob("*.wav")) if p.stem[:-1] in ("mood","guided") and p.with_suffix(".json").exists()]
    print(json.dumps(rows,indent=2))
    (OUT/"measurements.json").write_text(json.dumps(rows,indent=2))
