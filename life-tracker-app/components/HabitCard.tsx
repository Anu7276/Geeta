'use client';

import { useState } from 'react';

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
    value: number;
    streak: number;
    onChange: (value: number) => void;
};

function NumberInput({
    value,
    step,
    placeholder,
    onChange,
}: {
    value: number;
    step: number;
    placeholder: string;
    onChange: (value: number) => void;
}) {
    const [draft, setDraft] = useState(String(value));
    const [prevValue, setPrevValue] = useState(value);

    if (prevValue !== value) {
        setPrevValue(value);
        setDraft(String(value));
    }

    function commit() {
        const parsed = Number(draft);
        const next = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
        setDraft(String(next));
        if (next !== value) {
            onChange(next);
        }
    }

    return (
        <input
            type="number"
            min={0}
            step={step}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
                if (e.key === 'Enter') commit();
            }}
            className="w-28 rounded-lg border px-2 py-1"
            placeholder={placeholder}
        />
    );
}

export default function HabitCard({ habit, value, streak, onChange }: Props) {
    const pct = habit.target > 0 ? Math.min(100, Math.round((value / habit.target) * 100)) : 0;
    const done = value >= habit.target;

    return (
        <div className="rounded-xl border p-4 shadow-sm">
            <div className="flex items-center justify-between">
                <div className="font-semibold">
                    {habit.icon} {habit.name} {done && '✅'}
                </div>
                <div className="text-sm text-gray-500">
                    {habit.type === 'boolean'
                        ? done ? 'Done' : 'Not done'
                        : `${value} / ${habit.target} ${habit.unit ?? ''}`}
                </div>
            </div>

            <div className="mt-3 h-2 w-full rounded-full bg-gray-200">
                <div
                    className="h-2 rounded-full"
                    style={{ width: `${pct}%`, backgroundColor: habit.color ?? '#3b82f6' }}
                />
            </div>

            <div className="mt-2 text-xs text-gray-500">
                {streak > 0 ? `🔥 ${streak}-day streak` : 'Start your streak today'}
            </div>

            <div className="mt-3">
                {habit.type === 'count' && (
                    <div className="flex gap-2">
                        <button
                            className="rounded-lg border px-4 py-1"
                            onClick={() => onChange(value - 1)}
                        >
                            −
                        </button>
                        <button
                            className="rounded-lg bg-blue-600 px-4 py-1 text-white"
                            onClick={() => onChange(value + 1)}
                        >
                            +1
                        </button>
                    </div>
                )}

                {habit.type === 'boolean' && (
                    <button
                        className="rounded-lg bg-blue-600 px-4 py-1 text-white"
                        onClick={() => onChange(done ? 0 : 1)}
                    >
                        {done ? 'Undo' : 'Mark done'}
                    </button>
                )}

                {(habit.type === 'duration' || habit.type === 'hours') && (
                    <NumberInput
                        value={value}
                        step={habit.type === 'hours' ? 0.5 : 5}
                        placeholder={habit.unit ?? ''}
                        onChange={onChange}
                    />
                )}
            </div>
        </div>
    );
}