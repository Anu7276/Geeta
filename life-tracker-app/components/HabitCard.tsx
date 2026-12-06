'use client';

export type Habit = {
    id: string;
    name: string;
    type: 'count' | 'duration' | 'boolean' | 'hours';
    target: number;
    unit: string | null;
    icon: string | null;
    color: string | null;
};

type Props = {
    habit: Habit;
    index: number;
    value: number;
    streak: number;
    onChange: (value: number) => void;
};

export default function HabitCard({
    habit,
    index,
    value,
    streak,
    onChange,
}: Props) {
    const pct = Math.min(100, Math.round((value / habit.target) * 100));
    const done = value >= habit.target;
    const barColor = done ? 'var(--sage)' : 'var(--accent)';

    const pill =
        'rounded-lg border border-white/15 bg-white/10 px-3 py-1 text-sm transition active:scale-95';

    return (
        <div className="glass relative p-4">
            {/* Sparkle + check when completed */}
            {done && (
                <>
                    <span className="absolute -right-1 -top-2 text-lg">✨</span>
                    <span
                        className="absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full text-sm"
                        style={{ background: 'var(--sage)', color: '#1a120d' }}
                    >
                        ✓
                    </span>
                </>
            )}

            {/* Title row */}
            <div className="flex items-start justify-between pr-8">
                <div className="text-lg font-semibold">
                    {index}. {habit.name} {habit.icon}
                </div>

                {/* Controls */}
                <div>
                    {habit.type === 'count' && (
                        <div className="flex gap-2">
                            <button className={pill} onClick={() => onChange(value - 1)}>
                                −
                            </button>
                            <button className={pill} onClick={() => onChange(value + 1)}>
                                +1
                            </button>
                        </div>
                    )}

                    {habit.type === 'boolean' && (
                        <button
                            className={pill}
                            onClick={() => onChange(done ? 0 : 1)}
                        >
                            {done ? 'Undo' : 'Mark done'}
                        </button>
                    )}

                    {(habit.type === 'duration' || habit.type === 'hours') && (
                        <input
                            type="number"
                            min={0}
                            step={habit.type === 'hours' ? 0.5 : 5}
                            defaultValue={value}
                            key={value}
                            onBlur={(e) => onChange(Number(e.target.value) || 0)}
                            className="w-20 rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-right text-sm outline-none focus:border-[color:var(--accent)]"
                            placeholder={habit.unit ?? ''}
                        />
                    )}
                </div>
            </div>

            {/* Value */}
            <div
                className="mt-1 flex justify-between text-sm"
                style={{ color: 'var(--muted)' }}
            >
                <span>{habit.unit ? habit.unit : 'Daily goal'}</span>
                <span>
                    {habit.type === 'boolean'
                        ? done
                            ? 'Done'
                            : 'Not done'
                        : `${value} / ${habit.target} ${habit.unit ?? ''}`}
                </span>
            </div>

            {/* Glowing progress bar */}
            <div className="mt-2 flex items-center gap-2">
                <div className="h-2 flex-1 rounded-full bg-white/10">
                    <div
                        className="h-2 rounded-full transition-all duration-500"
                        style={{
                            width: `${pct}%`,
                            background: barColor,
                            boxShadow: `0 0 10px ${barColor}`,
                        }}
                    />
                </div>
                <span className="text-xs" style={{ color: 'var(--muted)' }}>
                    {pct}%
                </span>
            </div>

            {/* Streak */}
            <div
                className="mt-2 text-right text-xs"
                style={{ color: streak > 0 ? 'var(--accent-soft)' : 'var(--muted)' }}
            >
                {streak > 0 ? `🔥 ${streak}-day streak` : 'Start your streak today'}
            </div>
        </div>
    );
}