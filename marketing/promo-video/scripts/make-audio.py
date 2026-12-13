"""Synthesize an original 40-second instrumental and synchronized sound design."""

from pathlib import Path
import wave

import numpy as np

RATE = 48_000
DURATION = 40
ASSETS = Path(__file__).resolve().parents[1] / "assets"
SCORE = np.zeros((RATE * DURATION, 2), dtype=np.float64)
RNG = np.random.default_rng(92168)


def frequency(note):
    return 440 * 2 ** ((note - 69) / 12)


def envelope(t, duration, attack, release):
    return np.clip(t / attack, 0, 1) * np.clip((duration - t) / release, 0, 1)


def sound(start, duration, make_signal, pan=0.0, volume=1.0):
    first_sample = round(start * RATE)
    size = min(round(duration * RATE), len(SCORE) - first_sample)
    time = np.arange(size) / RATE
    voice = make_signal(time, duration) * volume
    angle = (pan + 1) * np.pi / 4
    SCORE[first_sample:first_sample + size, 0] += voice * np.cos(angle)
    SCORE[first_sample:first_sample + size, 1] += voice * np.sin(angle)


def pad(note):
    hz = frequency(note)

    def render(t, duration):
        phase = 2 * np.pi * hz * t
        body = (np.sin(phase) + 0.28 * np.sin(phase * 2.004 + 0.5)
                + 0.12 * np.sin(phase * 3.001))
        return body * (0.89 + 0.11 * np.sin(2 * np.pi * 0.23 * t)) * envelope(t, duration, 0.82, 1.08)

    return render


def bell(note, decay=4.2):
    hz = frequency(note)
    return lambda t, d: (
        np.sin(2 * np.pi * hz * t)
        + 0.20 * np.sin(2 * np.pi * hz * 2.01 * t)
        + 0.08 * np.sin(2 * np.pi * hz * 3.98 * t) * np.exp(-12 * t)
    ) * np.exp(-t * decay) * envelope(t, d, 0.013, 0.22)


def kick(t, duration):
    phase = 2 * np.pi * (47 * t + 6.4 * (1 - np.exp(-12 * t)))
    return np.sin(phase) * np.exp(-11 * t) * envelope(t, duration, 0.016, 0.07)


def tick(t, duration):
    noise = RNG.normal(0, 1, t.size + 1)
    bright = np.diff(noise) * 0.30
    return bright * np.exp(-40 * t) * envelope(t, duration, 0.008, 0.08)


def rise(t, duration):
    phase = 2 * np.pi * (170 * t + 175 * t * t)
    air = (np.sin(phase) + np.sin(phase * 1.507) * 0.24)
    return air * envelope(t, duration, 0.35, 0.21) ** 2


# Minor-to-major voicings, variable density, and a sparse four-note motif.
chords = [
    (45, 52, 55, 60, 64), (41, 48, 52, 55, 60), (48, 55, 59, 62, 64),
    (43, 50, 55, 57, 62), (45, 52, 57, 60, 67),
    (41, 48, 55, 60, 64), (48, 55, 59, 64, 67),
    (43, 50, 57, 59, 62), (41, 48, 55, 57, 64), (48, 55, 60, 64, 67),
]
for bar, chord in enumerate(chords):
    for index, (note, pan) in enumerate(zip(chord, (0, -0.58, 0.50, -0.36, 0.64))):
        sound(bar * 4 + index * 0.051, 5.1, pad(note), pan, 0.028 if index else 0.055)
    if bar in (1, 2, 3, 5, 6, 7, 8):
        for offset, note in zip((0.5, 1.25, 2.5, 3.25), (chord[3], chord[4], chord[2] + 12, chord[4])):
            pan = -0.45 if offset < 2 else 0.42
            sound(bar * 4 + offset, 0.9, bell(note + 12), pan, 0.032)
            sound(bar * 4 + offset + 0.24, 0.65, bell(note + 12), -pan, 0.010)
for beat in range(8, 72):
    if 29 <= beat < 41:
        continue
    if beat % 2 == 0:
        sound(beat / 2, 0.42, kick, volume=0.115 if beat % 4 == 0 else 0.078)
    sound(beat / 2 + 0.25, 0.12, tick, (-1) ** beat * 0.36, 0.020)

# Picture cues use the same time marks as the animation.
sound(0.16, 1.00, rise, volume=0.040)
sound(0.92, 1.65, bell(64, 2.2), volume=0.080)
sound(3.54, 0.65, bell(72, 6.3), volume=0.060)
sound(9.21, 0.40, bell(87, 12), 0.23, 0.115)
sound(11.52, 0.72, rise, 0.30, 0.063)
sound(12.23, 0.50, bell(69, 5.0), 0.34, 0.052)
sound(16.45, 0.80, bell(76, 4.9), -0.68, 0.104)
sound(18.95, 0.80, bell(79, 4.6), 0.68, 0.102)
sound(20.10, 0.50, rise, volume=0.060)
sound(20.56, 0.55, kick, volume=0.155)
for delay, midi, pan in [(0, 72, 0), (0.08, 76, -0.42), (0.16, 79, 0.45), (0.25, 84, 0.05)]:
    sound(20.56 + delay, 1.95, bell(midi, 2.2), pan, 0.090)
sound(34.52, 0.50, bell(79, 7.2), 0.53, 0.074)
sound(36.12, 0.92, rise, volume=0.062)
for delay, midi, pan in [(0, 60, 0), (0.08, 67, -0.25), (0.15, 76, 0.28)]:
    sound(36.72 + delay, 2.7, bell(midi, 1.72), pan, 0.073)

time = np.arange(len(SCORE)) / RATE
SCORE *= envelope(time, DURATION, 0.08, 0.67)[:, None]
SCORE *= 0.84 / np.max(np.abs(SCORE))
ASSETS.mkdir(exist_ok=True)
with wave.open(str(ASSETS / "soundtrack.wav"), "wb") as out:
    out.setnchannels(2)
    out.setsampwidth(2)
    out.setframerate(RATE)
    out.writeframes((SCORE * 32767).astype("<i2").tobytes())
