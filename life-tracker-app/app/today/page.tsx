'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { todayLocal } from '@/lib/date';
import HabitCard, { Habit } from '@/components/HabitCard';

export default function TodayPage() {
    const [habits, setHabits] = useState<Habit[]>([]);
    const [values, setValues] = useState<Record<string, number>>({});
    const [error, setError] = useState<string | null>(null);
    const date = todayLocal();

    useEffect(() => {
        async function load() {
            const { data: h, error: e1 } = await supabase
                .from('habits')
                .select('*')
                .eq('is_active', true);
            const { data: logs, error: e2 } = await supabase
                .from('habit_logs')
                .select('habit_id, value')
                .eq('date', date);

            if (e1 || e2) {
                setError((e1 || e2)!.message);
                return;
            }
            setHabits((h ?? []) as Habit[]);
            const map: Record<string, number> = {};
            (logs ?? []).forEach((l) => {
                map[l.habit_id] = Number(l.value);
            });
            setValues(map);
        }
        load();
    }, [date]);

    async function saveValue(habit: Habit, value: number) {
        const v = Math.max(0, value);
        setValues((prev) => ({ ...prev, [habit.id]: v }));

        const { error } = await supabase.from('habit_logs').upsert(
            {
                habit_id: habit.id,
                date,
                value: v,
                completed: v >= habit.target,
            },
            { onConflict: 'habit_id,date' }
        );
        if (error) setError(error.message);
    }

    if (error) return <p className="p-6">Error: {error}</p>;

    return (
        <main className="mx-auto max-w-md p-4">
            <h1 className="mb-1 text-2xl font-bold">Today</h1>
            <div className="mb-4 flex items-center justify-between">
                <p className="text-sm text-gray-500">{date}</p>
                <Link href="/habits" className="text-sm text-blue-600">
                    Manage habits
                </Link>
            </div>
            <div className="space-y-3">
                {habits.map((h) => (
                    <HabitCard
                        key={h.id}
                        habit={h}
                        value={values[h.id] ?? 0}
                        onChange={(v) => saveValue(h, v)}
                    />
                ))}
            </div>
        </main>
    );
}