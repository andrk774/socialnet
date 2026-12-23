// Large deviations need a seek. Smaller deviations can be corrected without a visible jump.
export function watchCorrection(local, position, playing, updated, now, duration = Infinity) {
    if (![local, position, updated, now].every(Number.isFinite))
        return { position: null, rate: 1 };
    const limit = Number.isFinite(duration) && duration > 0 ? duration : Infinity;
    const target = Math.min(limit, Math.max(0, position + (playing ? Math.max(0, now - updated) / 1000 : 0)));
    const drift = target - local;
    const seek = Math.abs(drift) > (playing ? 1.5 : 0.1);
    return { position: seek ? target : null, rate: playing && !seek && Math.abs(drift) > 0.2 ? 1 + Math.sign(drift) * 0.05 : 1 };
}
