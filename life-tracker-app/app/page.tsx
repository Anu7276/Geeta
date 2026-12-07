'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { addDays } from '@/lib/date';
import { useTodayLocal } from '@/lib/useTodayLocal';
import { calcStreak } from '@/lib/streak';
import { buildWeekDays } from '@/frontend/lib/week';
import PageHeader from '@/frontend/components/PageHeader';
import StatCard from '@/frontend/components/StatCard';
import WeekStrip from '@/frontend/components/WeekStrip';
import GlassCard from '@/frontend/components/GlassCard';
import ProgressBar from '@/frontend/components/ProgressBar';

type HabitSummary = {
    id: string;
    name: string;
    type: 'count' | 'duration' | 'boolean' | 'hours';
    target: number;
    unit: string | null;
    icon: string | null;
};

type DashboardData = {
    greeting: string;
    streak: number;
    habitsDone: number;
    habitsTotal: number;
    openTasks: number;
    dueTodayTasks: number;
    todaySec: number;
    yesterdaySec: number;
    completedDates: Set<string>;
    previewHabits: Array<{
        habit: HabitSummary;
        value: number;
        done: boolean;
    }>;
};

function getGreeting(): string {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
}

export default function DashboardPage() {
    const today = useTodayLocal();
    const [data, setData] = useState<DashboardData | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!today) return;
        let cancelled = false;
        const yesterday = addDays(today, -1);

        async function load(currentDate: string) {
            const [habitsRes, todayLogsRes, completedLogsRes, todosRes, focusRes] =
                await Promise.all([
                    supabase
                        .from('habits')
                        .select('id, name, type, target, unit, icon')
                        .eq('is_active', true)
                        .order('created_at', { ascending: true }),
                    supabase
                        .from('habit_logs')
                        .select('habit_id, value, completed')
                        .eq('date', currentDate),
                    supabase
                        .from('habit_logs')
                        .select('date')
                        .eq('completed', true),
                    supabase
                        .from('todos')
                        .select('id, due_date')
                        .eq('is_done', false),
                    supabase
                        .from('focus_sessions')
                        .select('date, duration_seconds')
                        .in('date', [currentDate, yesterday]),
                ]);

            if (cancelled) return;

            const err =
                habitsRes.error ||
                todayLogsRes.error ||
                completedLogsRes.error ||
                todosRes.error ||
                focusRes.error;
            if (err) {
                setError(err.message);
                return;
            }

            const habits = (habitsRes.data ?? []) as HabitSummary[];
            const todayLogs = todayLogsRes.data ?? [];
            const completedDates = new Set(
                (completedLogsRes.data ?? []).map((row) => row.date as string)
            );

            const valueMap: Record<string, number> = {};
            let habitsDone = 0;
            todayLogs.forEach((log) => {
                valueMap[log.habit_id] = Number(log.value);
                if (log.completed) habitsDone++;
            });

            const openTodos = todosRes.data ?? [];
            const dueTodayTasks = openTodos.filter(
                (t) => t.due_date === currentDate
            ).length;

            let todaySec = 0;
            let yesterdaySec = 0;
            (focusRes.data ?? []).forEach((s) => {
                if (s.date === currentDate) todaySec += s.duration_seconds;
                else yesterdaySec += s.duration_seconds;
            });

            const previewHabits = habits.slice(0, 3).map((habit) => {
                const value = valueMap[habit.id] ?? 0;
                return {
                    habit,
                    value,
                    done: value >= habit.target,
                };
            });

            setError(null);
            setData({
                greeting: getGreeting(),
                streak: calcStreak(completedDates, currentDate),
                habitsDone,
                habitsTotal: habits.length,
                openTasks: openTodos.length,
                dueTodayTasks,
                todaySec,
                yesterdaySec,
                completedDates,
                previewHabits,
            });
        }

        load(today);
        return () => {
            cancelled = true;
        };
    }, [today]);

    if (error) {
        return (
            <div className="space-y-6">
                <PageHeader title="Dashboard" subtitle="Here's your day at a glance" />
                <GlassCard className="p-6">
                    <p className="text-sm" style={{ color: 'var(--text)' }}>
                        Could not load your dashboard right now: {error}
                    </p>
                </GlassCard>
            </div>
        );
    }

    if (!today || !data) {
        return (
            <div className="space-y-6">
                <PageHeader title="Welcome" subtitle="Here's your day at a glance" />
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {[1, 2, 3, 4].map((i) => (
                        <GlassCard key={i} className="h-28 animate-pulse p-4">
                            <span className="sr-only">Loading...</span>
                        </GlassCard>
                    ))}
                </div>
                <GlassCard className="p-6">
                    <p className="text-sm" style={{ color: 'var(--muted)' }}>
                        Loading your day...
                    </p>
                </GlassCard>
            </div>
        );
    }

    const habitsPct =
        data.habitsTotal > 0
            ? Math.round((data.habitsDone / data.habitsTotal) * 100)
            : 0;

    const todayMin = Math.floor(data.todaySec / 60);
    const yesterdayMin = Math.floor(data.yesterdaySec / 60);
    const diffSec = data.todaySec - data.yesterdaySec;
    const diffMin = Math.round(diffSec / 60);

    let focusCaption: string;
    if (data.yesterdaySec === 0) {
        focusCaption = 'no focus yesterday';
    } else if (diffMin === 0) {
        focusCaption = 'same as yesterday';
    } else if (diffMin > 0) {
        focusCaption = `+${diffMin} min vs yesterday`;
    } else {
        focusCaption = `${diffMin} min vs yesterday`;
    }

    let focusMessage: string;
    if (data.yesterdaySec === 0) {
        focusMessage =
            data.todaySec > 0
                ? 'No focus time yesterday, so every minute today is a win. 🎉'
                : 'No focus time yesterday. Start a session to set your bar.';
    } else if (diffSec > 0) {
        focusMessage = `${Math.round(diffSec / 60)} min more than yesterday. Better than yesterday! 🎉`;
    } else if (diffSec === 0) {
        focusMessage = 'Exactly the same as yesterday. One more session to beat it!';
    } else {
        focusMessage = `${Math.ceil(-diffSec / 60)} min to beat yesterday.`;
    }

    const focusPct =
        data.yesterdaySec > 0
            ? Math.min(100, Math.round((data.todaySec / data.yesterdaySec) * 100))
            : 0;

    const weekDays = buildWeekDays(today, data.completedDates);

    return (
        <div className="space-y-6">
            <PageHeader
                title={data.greeting}
                subtitle="Here's your day at a glance"
                action={
                    <Link
                        href="/todos"
                        className="btn-accent inline-flex min-h-[40px] items-center px-4 text-sm"
                    >
                        + Add Task
                    </Link>
                }
            />

            {/* Four StatCards */}
            <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard
                    label="Current Streak"
                    value={`${data.streak} ${data.streak === 1 ? 'Day' : 'Days'}`}
                    caption="Keep the momentum going"
                    icon="🔥"
                />
                <StatCard
                    label="Habits Done Today"
                    value={`${data.habitsDone} / ${data.habitsTotal}`}
                    caption={
                        data.habitsTotal > 0 ? `${habitsPct}% complete` : 'No active habits'
                    }
                    icon="✓"
                    progress={habitsPct}
                />
                <StatCard
                    label="Open Tasks"
                    value={data.openTasks}
                    caption={`${data.dueTodayTasks} due today`}
                    icon="📝"
                />
                <StatCard
                    label="Focus Today"
                    value={`${todayMin} min`}
                    caption={focusCaption}
                    icon="⏱"
                />
            </section>

            {/* Week strip + Better than yesterday + Today's habits preview */}
            <section className="grid gap-4 lg:grid-cols-3">
                <WeekStrip days={weekDays} />

                <GlassCard className="flex flex-col justify-between p-4">
                    <div>
                        <h2
                            className="text-sm font-semibold"
                            style={{ color: 'var(--text)' }}
                        >
                            Better than yesterday
                        </h2>
                        <div
                            className="mt-3 flex justify-between text-xs"
                            style={{ color: 'var(--muted)' }}
                        >
                            <span>Today: {todayMin} min</span>
                            <span>Yesterday: {yesterdayMin} min</span>
                        </div>
                        <div className="mt-2">
                            <ProgressBar
                                value={focusPct}
                                tone="teal"
                                label="Focus vs yesterday"
                            />
                        </div>
                    </div>
                    <p className="mt-3 text-sm font-medium" style={{ color: 'var(--text)' }}>
                        {focusMessage}
                    </p>
                </GlassCard>

                <GlassCard className="p-4">
                    <div className="mb-3 flex items-center justify-between">
                        <h2
                            className="text-sm font-semibold"
                            style={{ color: 'var(--text)' }}
                        >
                            Today&apos;s habits
                        </h2>
                        <Link
                            href="/today"
                            className="text-xs font-medium transition-opacity hover:opacity-80"
                            style={{ color: 'var(--accent-soft)' }}
                        >
                            View all →
                        </Link>
                    </div>

                    {data.previewHabits.length === 0 ? (
                        <p className="text-sm" style={{ color: 'var(--muted)' }}>
                            No active habits yet.
                        </p>
                    ) : (
                        <div className="space-y-2.5">
                            {data.previewHabits.map(({ habit, value, done }) => {
                                const pct =
                                    habit.target > 0
                                        ? Math.min(100, Math.round((value / habit.target) * 100))
                                        : 0;
                                return (
                                    <div
                                        key={habit.id}
                                        className="rounded-xl border p-2.5"
                                        style={{
                                            background: 'var(--glass)',
                                            borderColor: 'var(--glass-border)',
                                        }}
                                    >
                                        <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                                            <span
                                                className="truncate font-medium"
                                                style={{ color: 'var(--text)' }}
                                            >
                                                {habit.icon} {habit.name}
                                            </span>
                                            <span
                                                className="flex shrink-0 items-center gap-1"
                                                style={{
                                                    color: done ? 'var(--sage)' : 'var(--muted)',
                                                }}
                                            >
                                                {habit.type === 'boolean'
                                                    ? done
                                                        ? 'Done'
                                                        : 'Not done'
                                                    : `${value} / ${habit.target}${habit.unit ? ` ${habit.unit}` : ''}`}
                                                {done && (
                                                    <span aria-label="Completed">✓ ✨</span>
                                                )}
                                            </span>
                                        </div>
                                        <ProgressBar
                                            value={pct}
                                            tone={done ? 'teal' : 'violet'}
                                            thin
                                        />
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </GlassCard>
            </section>
        </div>
    );
}
