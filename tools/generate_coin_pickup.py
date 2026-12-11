"""Synthesizes the three coin pickup sound effects (coin-pickup.wav, coin-pickup-2.wav, coin-pickup-3.wav).

Run by hand only when the sounds should change; the generated .wav files are committed. No arguments.
Each sound is three short bell-like notes (a sine plus two decaying overtones and a little noise), 0.44 s, mono
16-bit 44.1 kHz. The files go to both runtime/sound and android/web/sound.
"""

from pathlib import Path
import math, random, struct, wave

ROOT = Path(__file__).resolve().parents[1]
RATE = 44100
DURATION = 0.44
# One list per sound: (start in seconds, frequency in Hz, loudness) per note; three rising notes spanning an octave
# (E6 A6 E7, G6 C7 G7, D6 A6 D7).
PATTERNS = [
    [(0, 1318.51, 0.72), (0.085, 1760, 0.62), (0.165, 2637.02, 0.36)],
    [(0, 1567.98, 0.68), (0.065, 2093, 0.57), (0.145, 3135.96, 0.30)],
    [(0, 1174.66, 0.64), (0.09, 1760, 0.64), (0.175, 2349.32, 0.40)],
]


def generate():
    """Writes the three .wav files. The noise is seeded, so the output is the same every run."""
    for index, notes in enumerate(PATTERNS, 1):
        rng = random.Random(25 + index)
        samples = [0.0] * int(RATE * DURATION)
        for onset, freq, strength in notes:
            for i in range(int(onset * RATE), len(samples)):
                t = i / RATE - onset
                attack = min(1.0, t / 0.0015)
                tone = (
                    math.sin(math.tau * freq * t) * math.exp(-t * 20)
                    # Overtones at 2.76x and 4.07x (not whole multiples) give the metallic, bell-like ring.
                    + 0.34 * math.sin(math.tau * freq * 2.76 * t) * math.exp(-t * 42)
                    + 0.12 * math.sin(math.tau * freq * 4.07 * t) * math.exp(-t * 65)
                )
                samples[i] += strength * attack * (tone + rng.uniform(-1, 1) * 0.13 * math.exp(-t * 200))
        peak = max(map(abs, samples))
        # Normalized to 85% of full scale, with a 25 ms fade-out at the end.
        frames = b''.join(
            struct.pack('<h', round(x / peak * 0.85 * min(1.0, (len(samples) - 1 - i) / (RATE * 0.025)) * 32767))
            for i, x in enumerate(samples)
        )
        name = 'coin-pickup' + ('' if index == 1 else '-' + str(index)) + '.wav'
        for target in [ROOT / 'runtime/sound' / name, ROOT / 'android/web/sound' / name]:
            with wave.open(str(target), 'wb') as output:
                output.setparams((1, 2, RATE, len(samples), 'NONE', 'not compressed'))
                output.writeframes(frames)
    print('Generated three 0.44s matched-level coin pickup sounds')


if __name__ == '__main__':
    generate()
