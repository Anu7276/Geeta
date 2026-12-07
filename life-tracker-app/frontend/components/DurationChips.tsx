'use client';

type DurationChipsProps = {
    options: number[];
    selected: number;
    disabled: boolean;
    onSelect: (minutes: number) => void;
};

export default function DurationChips({
    options,
    selected,
    disabled,
    onSelect,
}: DurationChipsProps) {
    return (
        <div className="flex flex-wrap justify-center gap-2">
            {options.map((m) => {
                const active = selected === m;
                return (
                    <button
                        key={m}
                        type="button"
                        disabled={disabled}
                        aria-pressed={active}
                        onClick={() => onSelect(m)}
                        className="min-h-[44px] rounded-full border px-4 text-sm font-medium transition-all duration-150 hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)] motion-reduce:transition-none motion-reduce:transform-none"
                        style={{
                            background: active ? 'var(--accent)' : 'var(--glass)',
                            borderColor: active
                                ? 'var(--accent-soft)'
                                : 'var(--glass-border)',
                            color: 'var(--text)',
                            boxShadow: active
                                ? '0 0 16px rgba(139, 92, 246, 0.5)'
                                : 'none',
                        }}
                    >
                        {m} min
                    </button>
                );
            })}
        </div>
    );
}
