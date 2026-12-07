'use client';

import GlassCard from '@/frontend/components/GlassCard';
import ProgressBar from '@/frontend/components/ProgressBar';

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
    const pct =
        habit.target > 0
            ? Math.min(100, Math.round((value / habit.target) * 100))
            : 0;
    const done = value >= habit.target;

    const pillClass =
        'inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border px-3 text-sm font-medium transition-all duration-150 hover:-translate-y-0.5 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)] motion-reduce:transition-none motion-reduce:transform-none';

    return (
        <div
            className="fade-in"
            style={{ animationDelay: `${Math.min(index - 1, 8) * 50}ms` }}
        >
            <GlassCard interactive className="relative p-4">
                {/* Completed badge & sparkle */}
                {done && (
                    <>
                        <span
                            aria-hidden="true"
                            className="absolute -right-1 -top-2 animate-pulse text-lg motion-reduce:animate-none"
                        >
                            ✨
                        </span>
                        <span
                            aria-label="Completed"
                            className="absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold"
                            style={{
                                background: 'var(--sage)',
                                color: 'var(--bg)',
                                boxShadow: '0 0 12px var(--sage)',
                            }}
                        >
                            ✓
                        </span>
                    </>
                )}

                {/* Title row + controls */}
                <div className="flex items-start justify-between gap-3 pr-8">
                    <div
                        className="text-base font-semibold sm:text-lg"
                        style={{ color: 'var(--text)' }}
                    >
                        {index}. {habit.name} {habit.icon}
                    </div>

                    <div className="shrink-0">
                        {habit.type === 'count' && (
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    aria-label={`Decrease ${habit.name}`}
                                    className={pillClass}
                                    style={{
                                        background: 'var(--glass)',
                                        borderColor: 'var(--glass-border)',
                                        color: 'var(--text)',
                                    }}
                                    onClick={() => onChange(value - 1)}
                                >
                                    −
                                </button>
                                <button
                                    type="button"
                                    aria-label={`Increase ${habit.name} by 1`}
                                    className={pillClass}
                                    style={{
                                        background: 'var(--accent)',
                                        borderColor: 'var(--accent-soft)',
                                        color: 'var(--text)',
                                        boxShadow: '0 0 14px rgba(139, 92, 246, 0.4)',
                                    }}
                                    onClick={() => onChange(value + 1)}
                                >
                                    +1
                                </button>
                            </div>
                        )}

                        {habit.type === 'boolean' && (
                            <button
                                type="button"
                                className={pillClass}
                                style={{
                                    background: done ? 'var(--glass)' : 'var(--accent)',
                                    borderColor: done
                                        ? 'var(--glass-border)'
                                        : 'var(--accent-soft)',
                                    color: 'var(--text)',
                                }}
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
                                aria-label={habit.unit ?? habit.name}
                                onBlur={(e) => onChange(Number(e.target.value) || 0)}
                                className="min-h-[40px] w-20 rounded-xl border px-2.5 py-1 text-right text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
                                style={{
                                    background: 'var(--glass)',
                                    borderColor: 'var(--glass-border)',
                                    color: 'var(--text)',
                                }}
                                placeholder={habit.unit ?? ''}
                            />
                        )}
                    </div>
                </div>

                {/* Unit & value summary */}
                <div
                    className="mt-2 flex justify-between text-xs sm:text-sm"
                    style={{ color: 'var(--muted)' }}
                >
                    <span>{habit.unit ? habit.unit : 'Daily goal'}</span>
                    <span style={{ color: done ? 'var(--sage)' : 'var(--muted)' }}>
                        {habit.type === 'boolean'
                            ? done
                                ? 'Done'
                                : 'Not done'
                            : `${value} / ${habit.target} ${habit.unit ?? ''}`}
                    </span>
                </div>

                {/* Glowing progress bar */}
                <div className="mt-2.5 flex items-center gap-2.5">
                    <div className="flex-1">
                        <ProgressBar value={pct} tone={done ? 'teal' : 'violet'} />
                    </div>
                    <span
                        className="w-9 text-right text-xs font-medium"
                        style={{ color: done ? 'var(--sage)' : 'var(--muted)' }}
                    >
                        {pct}%
                    </span>
                </div>

                {/* Streak line */}
                <div
                    className="mt-2 text-right text-xs font-medium"
                    style={{ color: streak > 0 ? 'var(--accent-soft)' : 'var(--muted)' }}
                >
                    {streak > 0 ? `🔥 ${streak}-day streak` : 'Start your streak today'}
                </div>
            </GlassCard>
        </div>
    );
}
