'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';

type HabitRow = {
    id: string;
    name: string;
    icon: string | null;
    is_active: boolean;
};

export default function ManageHabitsPage() {
    const [habits, setHabits] = useState<HabitRow[]>([]);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        async function load() {
            const { data, error } = await supabase
                .from('habits')
                .select('id, name, icon, is_active')
                .order('created_at', { ascending: true });
            if (error) {
                setError(error.message);
                return;
            }
            setHabits((data ?? []) as HabitRow[]);
        }
        load();
    }, []);

    async function toggle(habit: HabitRow) {
        const next = !habit.is_active;

        // Update the screen immediately
        setHabits((prev) =>
            prev.map((h) => (h.id === habit.id ? { ...h, is_active: next } : h))
        );

        const { error } = await supabase
            .from('habits')
            .update({ is_active: next })
            .eq('id', habit.id);

        // If saving failed, undo the change on screen
        if (error) {
            setError(error.message);
            setHabits((prev) =>
                prev.map((h) =>
                    h.id === habit.id ? { ...h, is_active: habit.is_active } : h
                )
            );
        }
    }

    return (
        <main className="mx-auto max-w-md p-4">
            <Link href="/today" className="text-sm text-blue-600">
                ← Back to Today
            </Link>
            <h1 className="mb-1 mt-2 text-2xl font-bold">Manage habits</h1>
            <p className="mb-4 text-sm text-gray-500">
                Turn off habits you don&apos;t want to track. Your past logs and streaks are kept.
            </p>

            {error && <p className="mb-3 text-sm text-red-600">Error: {error}</p>}

            <div className="space-y-2">
                {habits.map((h) => (
                    <div
                        key={h.id}
                        className="flex items-center justify-between rounded-xl border p-3"
                    >
                        <span>
                            {h.icon} {h.name}
                        </span>
                        <button
                            onClick={() => toggle(h)}
                            aria-pressed={h.is_active}
                            className={`relative h-6 w-11 rounded-full transition ${h.is_active ? 'bg-blue-600' : 'bg-gray-300'
                                }`}
                        >
                            <span
                                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${h.is_active ? 'left-5' : 'left-0.5'
                                    }`}
                            />
                        </button>
                    </div>
                ))}
            </div>
        </main>
    );
}