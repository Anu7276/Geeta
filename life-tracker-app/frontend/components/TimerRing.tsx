'use client';

type TimerRingProps = {
    remainingSeconds: number;
    totalSeconds: number;
    running: boolean;
    formatTime: (seconds: number) => string;
};

export default function TimerRing({
    remainingSeconds,
    totalSeconds,
    running,
    formatTime,
}: TimerRingProps) {
    const radius = 92;
    const circumference = 2 * Math.PI * radius;
    const progress =
        totalSeconds > 0
            ? Math.max(0, Math.min(1, remainingSeconds / totalSeconds))
            : 0;
    const dashOffset = circumference * (1 - progress);

    return (
        <div className="relative mx-auto flex h-56 w-56 items-center justify-center sm:h-64 sm:w-64">
            {/* Orbit ring + slowly moving star while running */}
            <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 rounded-full border ${
                    running
                        ? 'animate-spin [animation-duration:14s] motion-reduce:animate-none'
                        : ''
                }`}
                style={{
                    borderColor: 'var(--glass-border)',
                    boxShadow: running
                        ? '0 0 36px rgba(139, 92, 246, 0.35)'
                        : '0 0 18px rgba(139, 92, 246, 0.14)',
                }}
            >
                <span
                    className="absolute -top-2 left-1/2 -translate-x-1/2 text-sm"
                    style={{
                        color: 'var(--accent-soft)',
                        textShadow: '0 0 10px var(--accent)',
                    }}
                >
                    ✦
                </span>
            </div>

            {/* Planet-style SVG progress ring */}
            <svg
                viewBox="0 0 220 220"
                className="h-full w-full -rotate-90"
                aria-hidden="true"
            >
                <defs>
                    <radialGradient id="planetGlow" cx="50%" cy="50%" r="50%">
                        <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
                        <stop offset="100%" stopColor="var(--bg)" stopOpacity="0.05" />
                    </radialGradient>
                </defs>
                <circle
                    cx="110"
                    cy="110"
                    r={radius}
                    fill="url(#planetGlow)"
                    stroke="var(--glass-border)"
                    strokeWidth="10"
                />
                <circle
                    cx="110"
                    cy="110"
                    r={radius}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    className="transition-[stroke-dashoffset] duration-500 ease-linear motion-reduce:transition-none"
                    style={{
                        filter: 'drop-shadow(0 0 8px var(--accent))',
                    }}
                />
            </svg>

            {/* Center time */}
            <div
                role="timer"
                aria-live="off"
                className="absolute inset-0 flex flex-col items-center justify-center"
            >
                <span
                    className="text-4xl font-bold tabular-nums tracking-tight sm:text-5xl"
                    style={{ color: 'var(--text)' }}
                >
                    {formatTime(remainingSeconds)}
                </span>
                <span
                    className="mt-1 text-xs uppercase tracking-widest"
                    style={{ color: 'var(--muted)' }}
                >
                    {running ? 'Focusing' : 'Ready'}
                </span>
            </div>
        </div>
    );
}
