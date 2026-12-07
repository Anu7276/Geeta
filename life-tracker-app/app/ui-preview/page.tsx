// TEMPORARY UI PREVIEW PAGE — delete before the final version.

import GlassCard from '@/frontend/components/GlassCard';
import PageHeader from '@/frontend/components/PageHeader';
import ProgressBar from '@/frontend/components/ProgressBar';
import StatCard from '@/frontend/components/StatCard';
import WeekStrip, { WeekDayItem } from '@/frontend/components/WeekStrip';

const SAMPLE_WEEK: WeekDayItem[] = [
    { label: 'MON', date: 7, isToday: true, completed: true },
    { label: 'TUE', date: 8, isToday: false, completed: true },
    { label: 'WED', date: 9, isToday: false, completed: true },
    { label: 'THU', date: 10, isToday: false, completed: false },
    { label: 'FRI', date: 11, isToday: false, completed: true },
    { label: 'SAT', date: 12, isToday: false, completed: false },
    { label: 'SUN', date: 13, isToday: false, completed: false },
];

export default function UiPreviewPage() {
    return (
        <div className="space-y-6">
            <PageHeader
                title="UI Components Preview"
                subtitle="Temporary preview of shared Step 3 components"
                action={
                    <button type="button" className="btn-accent min-h-[40px] px-4 text-sm">
                        + Sample Action
                    </button>
                }
            />

            <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard
                    label="Current Streak"
                    value="5 Days"
                    caption="Keep the momentum going"
                    icon="🔥"
                />
                <StatCard
                    label="Habits Done Today"
                    value="6 / 9"
                    caption="67% complete"
                    icon="✓"
                    progress={67}
                />
                <StatCard
                    label="Open Tasks"
                    value={3}
                    caption="2 due today"
                    icon="📝"
                />
                <StatCard
                    label="Focus Today"
                    value="45 min"
                    caption="+15 min vs yesterday"
                    icon="⏱"
                />
            </section>

            <section className="grid gap-4 md:grid-cols-2">
                <GlassCard className="space-y-4 p-4">
                    <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                        Progress Bars
                    </h2>
                    <ProgressBar value={60} tone="violet" label="Violet progress" />
                    <ProgressBar value={85} tone="teal" label="Teal completed" />
                </GlassCard>

                <WeekStrip days={SAMPLE_WEEK} />
            </section>

            <GlassCard interactive className="p-4">
                <p className="text-sm" style={{ color: 'var(--text)' }}>
                    Interactive GlassCard — hover to see the lift and stronger violet glow.
                </p>
            </GlassCard>
        </div>
    );
}
