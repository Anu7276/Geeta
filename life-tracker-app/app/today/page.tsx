'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useTodayLocal } from '@/lib/useTodayLocal';
import { calcStreak } from '@/lib/streak';
import HabitCard, { Habit } from '@/components/HabitCard';

export default function TodayPage() {
    const [habits, setHabits] = useState<Habit[]>([]);
    const [values, setValues] = useState<Record<string, number>>({});
    const [completed, setCompleted] = useState<Record<string, Set<string>>>({});
    const [error, setError] = useState<string | null>(null);
    const date = useTodayLocal();

    useEffect(() => {
        if (!date) return;
        let cancelled = false;

        async function load(currentDate: string) {
            const [
                { data: h, error: e1 },
                { data: todayLogs, error: e2 },
                { data: doneLogs, error: e3 },
            ] = await Promise.all([
                supabase
                    .from('habits')
                    .select('*')
                    .eq('is_active', true)
                    .order('created_at', { ascending: true }),
                supabase
                    .from('habit_logs')
                    .select('habit_id, value')
                    .eq('date', currentDate),
                supabase
                    .from('habit_logs')
                    .select('habit_id, date')
                    .eq('completed', true),
            ]);

            if (cancelled) return;

            const err = e1 || e2 || e3;
            if (err) {
                setError(err.message);
                return;
            }

            setError(null);
            setHabits((h ?? []) as Habit[]);

            const valueMap: Record<string, number> = {};
            (todayLogs ?? []).forEach((l) => {
                valueMap[l.habit_id] = Number(l.value);
            });
            setValues(valueMap);

            const doneMap: Record<string, Set<string>> = {};
            (doneLogs ?? []).forEach((l) => {
                if (!doneMap[l.habit_id]) doneMap[l.habit_id] = new Set();
                doneMap[l.habit_id].add(l.date);
            });
            setCompleted(doneMap);
        }

        load(date);
        return () => {
            cancelled = true;
        };
    }, [date]);

    async function saveValue(habit: Habit, value: number) {
        if (!date) return;
        const v = Math.max(0, value);
        const isDone = v >= habit.target;
        const prevValues = values;
        const prevCompleted = completed;

        setError(null);
        setValues((prev) => ({ ...prev, [habit.id]: v }));
        setCompleted((prev) => {
            const set = new Set(prev[habit.id] ?? []);
            if (isDone) set.add(date);
            else set.delete(date);
            return { ...prev, [habit.id]: set };
        });

        const { error } = await supabase.from('habit_logs').upsert(
            { habit_id: habit.id, date, value: v, completed: isDone },
            { onConflict: 'habit_id,date' }
        );
        if (error) {
            setError(error.message);
            setValues(prevValues);
            setCompleted(prevCompleted);
        }
    }

    return (
        <main className="mx-auto max-w-md p-4">
            <h1 className="mb-1 text-2xl font-bold">Today</h1>
            <div className="mb-4 flex items-center justify-between">
                <p className="text-sm text-gray-500">{date ?? '\u00A0'}</p>
                <div className="flex gap-3">
                    <Link href="/todos" className="text-sm text-blue-600">
                        To-Do
                    </Link>
                    <Link href="/focus" className="text-sm text-blue-600">
                        Focus
                    </Link>
                    <Link href="/habits" className="text-sm text-blue-600">
                        Manage habits
                    </Link>
                </div>
            </div>

            {error && <p className="mb-3 text-sm text-red-600">Error: {error}</p>}

            <div className="space-y-3">
                {habits.map((h) => (
                    <HabitCard
                        key={h.id}
                        habit={h}
                        value={values[h.id] ?? 0}
                        streak={calcStreak(completed[h.id] ?? new Set(), date ?? '')}
                        onChange={(v) => saveValue(h, v)}
                    />
                ))}
            </div>
        </main>
    );
}