'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { todayLocal, addDays } from '@/lib/date';
import PageHeader from '@/frontend/components/PageHeader';
import GlassCard from '@/frontend/components/GlassCard';
import TimerRing from '@/frontend/components/TimerRing';
import DurationChips from '@/frontend/components/DurationChips';
import FocusComparison from '@/frontend/components/FocusComparison';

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

    const today = todayLocal();
    const yesterday = addDays(today, -1);
    const running = endAt !== null;

    const loadTotals = useCallback(async () => {
        const result = await fetchFocusTotals(today, yesterday);
        if (result.error) {
            setError(result.error);
            return;
        }
        setTodaySec(result.todaySec);
        setYesterdaySec(result.yesterdaySec);
    }, [today, yesterday]);

    useEffect(() => {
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
            if (seconds < 60) return; // ignore very short sessions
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
                saveSession(minutes * 60);
                reset();
            }
        }, 500);
        return () => clearInterval(id);
    }, [endAt, minutes, saveSession, reset]);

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
        <div>
            <PageHeader
                title="Focus Mode"
                subtitle="Stay in the zone, then beat yesterday"
            />

            {error && (
                <GlassCard className="mb-4 p-4">
                    <p className="text-sm" style={{ color: 'var(--text)' }}>
                        Error: {error}
                    </p>
                </GlassCard>
            )}

            <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
                {/* Timer */}
                <GlassCard className="flex flex-col items-center gap-6 p-6 text-center">
                    <TimerRing
                        remainingSeconds={remaining}
                        totalSeconds={minutes * 60}
                        running={running}
                        formatTime={fmt}
                    />

                    <DurationChips
                        options={OPTIONS}
                        selected={minutes}
                        disabled={running}
                        onSelect={pickMinutes}
                    />

                    <div>
                        {!running ? (
                            <button
                                type="button"
                                onClick={start}
                                aria-label="Start focus session"
                                className="btn-accent min-h-[44px] min-w-[140px] px-8 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent-soft)]"
                            >
                                Start
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={stopEarly}
                                aria-label="Stop focus session"
                                className="min-h-[44px] min-w-[140px] rounded-xl border px-8 text-base font-medium transition-all duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)] motion-reduce:transition-none motion-reduce:transform-none"
                                style={{
                                    background: 'var(--glass)',
                                    borderColor: 'var(--glass-border)',
                                    color: 'var(--text)',
                                }}
                            >
                                Stop
                            </button>
                        )}
                    </div>
                </GlassCard>

                {/* Comparison */}
                <FocusComparison
                    todayMin={todayMin}
                    yesterdayMin={yesterdayMin}
                    percent={pct}
                    message={message}
                />
            </div>
        </div>
    );
}
