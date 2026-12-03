'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { addDays } from '@/lib/date';
import { useTodayLocal } from '@/lib/useTodayLocal';

const OPTIONS = [1, 15, 25, 45];

function fmt(totalSeconds: number) {
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

async function fetchFocusTotals(today: string, yesterday: string) {
    const { data, error } = await supabase
        .from('focus_sessions')
        .select('date, duration_seconds')
        .in('date', [today, yesterday]);
    if (error) {
        return { error: error.message, todaySec: 0, yesterdaySec: 0 };
    }
    let todaySec = 0;
    let yesterdaySec = 0;
    (data ?? []).forEach((s) => {
        if (s.date === today) todaySec += s.duration_seconds;
        else yesterdaySec += s.duration_seconds;
    });
    return { error: null, todaySec, yesterdaySec };
}

export default function FocusPage() {
    const [minutes, setMinutes] = useState(25);
    const [startedAt, setStartedAt] = useState<number | null>(null);
    const [endAt, setEndAt] = useState<number | null>(null);
    const [remaining, setRemaining] = useState(25 * 60);
    const [todaySec, setTodaySec] = useState(0);
    const [yesterdaySec, setYesterdaySec] = useState(0);
    const [error, setError] = useState<string | null>(null);

    const today = useTodayLocal();
    const yesterday = today ? addDays(today, -1) : null;
    const running = endAt !== null;

    const loadTotals = useCallback(async () => {
        if (!today || !yesterday) return;
        const result = await fetchFocusTotals(today, yesterday);
        if (result.error) {
            setError(result.error);
            return;
        }
        setTodaySec(result.todaySec);
        setYesterdaySec(result.yesterdaySec);
    }, [today, yesterday]);

    useEffect(() => {
        if (!today || !yesterday) return;
        let cancelled = false;

        fetchFocusTotals(today, yesterday).then((result) => {
            if (cancelled) return;
            if (result.error) {
                setError(result.error);
                return;
            }
            setTodaySec(result.todaySec);
            setYesterdaySec(result.yesterdaySec);
        });

        return () => {
            cancelled = true;
        };
    }, [today, yesterday]);

    const saveSession = useCallback(
        async (seconds: number) => {
            if (!today || seconds < 60) return; // ignore very short sessions
            const { error } = await supabase
                .from('focus_sessions')
                .insert({ date: today, duration_seconds: seconds });
            if (error) {
                setError(error.message);
                return;
            }
            loadTotals();
        },
        [today, loadTotals]
    );

    const reset = useCallback(() => {
        setStartedAt(null);
        setEndAt(null);
        setRemaining(minutes * 60);
    }, [minutes]);

    // Countdown: uses the end time, so it stays correct even if the tab is in the background
    useEffect(() => {
        if (endAt === null) return;
        const id = setInterval(() => {
            const left = Math.max(0, Math.round((endAt - Date.now()) / 1000));
            setRemaining(left);
            if (left === 0) {
                clearInterval(id);
                const duration =
                    startedAt !== null ? Math.round((endAt - startedAt) / 1000) : minutes * 60;
                saveSession(duration);
                reset();
            }
        }, 500);
        return () => clearInterval(id);
    }, [endAt, startedAt, minutes, saveSession, reset]);

    function start() {
        const now = Date.now();
        setStartedAt(now);
        setEndAt(now + minutes * 60 * 1000);
        setRemaining(minutes * 60);
    }

    function stopEarly() {
        if (startedAt !== null) {
            const elapsed = Math.round((Date.now() - startedAt) / 1000);
            saveSession(elapsed);
        }
        reset();
    }

    function pickMinutes(m: number) {
        setMinutes(m);
        setRemaining(m * 60);
    }

    // "Better than yesterday" message
    const todayMin = Math.floor(todaySec / 60);
    const yesterdayMin = Math.floor(yesterdaySec / 60);
    const diffSec = todaySec - yesterdaySec;
    let message: string;
    if (yesterdaySec === 0) {
        message =
            todaySec > 0
                ? 'No focus time yesterday, so every minute today is a win. 🎉'
                : 'No focus time yesterday. Start a session to set your bar.';
    } else if (diffSec > 0) {
        message = `${Math.round(diffSec / 60)} min more than yesterday. Better than yesterday! 🎉`;
    } else if (diffSec === 0) {
        message = 'Exactly the same as yesterday. One more session to beat it!';
    } else {
        message = `${Math.ceil(-diffSec / 60)} min to beat yesterday.`;
    }
    const pct =
        yesterdaySec > 0 ? Math.min(100, Math.round((todaySec / yesterdaySec) * 100)) : 0;

    return (
        <main className="mx-auto max-w-md p-4">
            <Link href="/today" className="text-sm text-blue-600">
                ← Back to Today
            </Link>
            <h1 className="mb-4 mt-2 text-2xl font-bold">Focus Mode</h1>

            {error && <p className="mb-3 text-sm text-red-600">Error: {error}</p>}

            {/* Timer */}
            <div className="rounded-xl border p-6 text-center shadow-sm">
                <div className="text-6xl font-bold tabular-nums">{fmt(remaining)}</div>

                {!running && (
                    <div className="mt-4 flex justify-center gap-2">
                        {OPTIONS.map((m) => (
                            <button
                                key={m}
                                onClick={() => pickMinutes(m)}
                                className={`rounded-lg border px-3 py-1 ${minutes === m ? 'bg-blue-600 text-white' : ''
                                    }`}
                            >
                                {m} min
                            </button>
                        ))}
                    </div>
                )}

                <div className="mt-4">
                    {!running ? (
                        <button
                            onClick={start}
                            className="rounded-lg bg-blue-600 px-6 py-2 text-white"
                        >
                            Start
                        </button>
                    ) : (
                        <button onClick={stopEarly} className="rounded-lg border px-6 py-2">
                            Stop
                        </button>
                    )}
                </div>
            </div>

            {/* Comparison */}
            <div className="mt-4 rounded-xl border p-4 shadow-sm">
                <div className="flex justify-between text-sm text-gray-500">
                    <span>Today: {todayMin} min</span>
                    <span>Yesterday: {yesterdayMin} min</span>
                </div>
                {yesterdaySec > 0 && (
                    <div className="mt-2 h-2 w-full rounded-full bg-gray-200">
                        <div
                            className="h-2 rounded-full bg-green-500"
                            style={{ width: `${pct}%` }}
                        />
                    </div>
                )}
                <p className="mt-3 font-medium">{message}</p>
            </div>
        </main>
    );
}