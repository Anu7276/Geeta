type ProgressBarProps = {
    value: number;
    tone?: 'violet' | 'teal';
    label?: string;
    thin?: boolean;
};

export default function ProgressBar({
    value,
    tone = 'violet',
    label,
    thin = false,
}: ProgressBarProps) {
    const pct = Math.max(0, Math.min(100, Math.round(value)));
    const barColor = tone === 'teal' ? 'var(--sage)' : 'var(--accent)';
    const glowColor = tone === 'teal' ? 'var(--sage)' : 'var(--accent-soft)';

    return (
        <div className="w-full">
            {label && (
                <div
                    className="mb-1.5 flex items-center justify-between text-xs"
                    style={{ color: 'var(--muted)' }}
                >
                    <span>{label}</span>
                    <span>{pct}%</span>
                </div>
            )}
            <div
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={label ?? 'Progress'}
                className={`w-full overflow-hidden rounded-full ${thin ? 'h-1.5' : 'h-2.5'}`}
                style={{ background: 'var(--glass-border)' }}
            >
                <div
                    className="h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none"
                    style={{
                        width: `${pct}%`,
                        background: barColor,
                        boxShadow: `0 0 12px ${glowColor}`,
                    }}
                />
            </div>
        </div>
    );
}
