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
    value: number;
    onChange: (value: number) => void;
};

export default function HabitCard({ habit, value, onChange }: Props) {
    const pct = Math.min(100, Math.round((value / habit.target) * 100));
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
                    <input
                        type="number"
                        min={0}
                        step={habit.type === 'hours' ? 0.5 : 5}
                        defaultValue={value}
                        key={value}
                        onBlur={(e) => onChange(Number(e.target.value) || 0)}
                        className="w-28 rounded-lg border px-2 py-1"
                        placeholder={habit.unit ?? ''}
                    />
                )}
            </div>
        </div>
    );
}