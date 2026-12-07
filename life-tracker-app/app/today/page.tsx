'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { todayLocal } from '@/lib/date';
import { calcStreak } from '@/lib/streak';
import HabitCard, { Habit } from '@/frontend/components/HabitCard';
import PageHeader from '@/frontend/components/PageHeader';
import GlassCard from '@/frontend/components/GlassCard';

function prettyDate(dateStr: string) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
    });
}

export default function TodayPage() {
    const [habits, setHabits] = useState<Habit[]>([]);
    const [values, setValues] = useState<Record<string, number>>({});
    const [completed, setCompleted] = useState<Record<string, Set<string>>>({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const date = todayLocal();

    useEffect(() => {
        async function load() {
            const { data: h, error: e1 } = await supabase
                .from('habits')
                .select('*')
                .eq('is_active', true)
                .order('created_at', { ascending: true });
            const { data: todayLogs, error: e2 } = await supabase
                .from('habit_logs')
                .select('habit_id, value')
                .eq('date', date);
            const { data: doneLogs, error: e3 } = await supabase
                .from('habit_logs')
                .select('habit_id, date')
                .eq('completed', true);

            const err = e1 || e2 || e3;
            if (err) {
                setError(err.message);
                setLoading(false);
                return;
            }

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
            setLoading(false);
        }
        load();
    }, [date]);

    async function saveValue(habit: Habit, value: number) {
        const v = Math.max(0, value);
        const isDone = v >= habit.target;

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
        if (error) setError(error.message);
    }

    const doneCount = habits.filter((h) => (values[h.id] ?? 0) >= h.target).length;

    return (
        <div>
            <PageHeader
                title="Today"
                subtitle={prettyDate(date)}
                action={
                    <Link
                        href="/habits"
                        className="inline-flex min-h-[40px] items-center rounded-xl border px-3.5 text-sm font-medium transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)] motion-reduce:transition-none"
                        style={{
                            background: 'var(--glass)',
                            borderColor: 'var(--glass-border)',
                            color: 'var(--accent-soft)',
                        }}
                    >
                        Manage habits
                    </Link>
                }
            />

            {!loading && !error && habits.length > 0 && (
                <p className="mb-4 text-sm" style={{ color: 'var(--muted)' }}>
                    {doneCount} of {habits.length} habits done today
                </p>
            )}

            {error && (
                <GlassCard className="mb-4 p-4">
                    <p className="text-sm" style={{ color: 'var(--text)' }}>
                        Error: {error}
                    </p>
                </GlassCard>
            )}

            {loading && !error && (
                <GlassCard className="p-4">
                    <p className="text-sm" style={{ color: 'var(--muted)' }}>
                        Loading your habits...
                    </p>
                </GlassCard>
            )}

            {!loading && !error && habits.length === 0 && (
                <GlassCard className="p-5">
                    <p className="text-sm" style={{ color: 'var(--muted)' }}>
                        No active habits. Turn some on in{' '}
                        <Link
                            href="/habits"
                            className="underline"
                            style={{ color: 'var(--accent-soft)' }}
                        >
                            Manage
                        </Link>
                        .
                    </p>
                </GlassCard>
            )}

            <div className="grid gap-4 md:grid-cols-2">
                {habits.map((h, i) => (
                    <HabitCard
                        key={h.id}
                        habit={h}
                        index={i + 1}
                        value={values[h.id] ?? 0}
                        streak={calcStreak(completed[h.id] ?? new Set(), date)}
                        onChange={(v) => saveValue(h, v)}
                    />
                ))}
            </div>
        </div>
    );
}