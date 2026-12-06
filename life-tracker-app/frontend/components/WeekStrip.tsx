import GlassCard from './GlassCard';

export type WeekDayItem = {
    label: string;
    date: number;
    isToday: boolean;
    completed: boolean;
};

type WeekStripProps = {
    days: WeekDayItem[];
};

export default function WeekStrip({ days }: WeekStripProps) {
    return (
        <GlassCard className="p-4">
            <h2 className="mb-3 text-sm font-semibold" style={{ color: 'var(--text)' }}>
                Week Strip
            </h2>
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                {days.map((day) => (
                    <div
                        key={`${day.label}-${day.date}`}
                        className="flex flex-col items-center gap-1.5"
                    >
                        <div
                            className="flex w-full flex-col items-center justify-center rounded-xl border py-2 transition-transform duration-150 motion-reduce:transition-none"
                            style={{
                                background: day.isToday ? 'var(--accent)' : 'var(--glass)',
                                borderColor: day.isToday
                                    ? 'var(--accent-soft)'
                                    : 'var(--glass-border)',
                                color: day.isToday ? 'var(--text)' : 'var(--muted)',
                                boxShadow: day.isToday
                                    ? '0 0 18px rgba(139, 92, 246, 0.55)'
                                    : 'none',
                            }}
                        >
                            <span className="text-[10px] font-medium uppercase tracking-wider">
                                {day.label}
                            </span>
                            <span
                                className="mt-0.5 text-sm font-bold"
                                style={{ color: 'var(--text)' }}
                            >
                                {day.date}
                            </span>
                        </div>
                        <span
                            aria-label={day.completed ? `${day.label} completed` : undefined}
                            className="h-1.5 w-1.5 rounded-full"
                            style={{
                                background: day.completed ? 'var(--sage)' : 'transparent',
                                boxShadow: day.completed ? '0 0 8px var(--sage)' : 'none',
                            }}
                        />
                    </div>
                ))}
            </div>
        </GlassCard>
    );
}
