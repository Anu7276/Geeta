import GlassCard from '@/frontend/components/GlassCard';
import ProgressBar from '@/frontend/components/ProgressBar';

type FocusComparisonProps = {
    todayMin: number;
    yesterdayMin: number;
    percent: number;
    message: string;
};

export default function FocusComparison({
    todayMin,
    yesterdayMin,
    percent,
    message,
}: FocusComparisonProps) {
    return (
        <GlassCard className="p-5">
            <h2 className="text-base font-semibold" style={{ color: 'var(--text)' }}>
                Better than yesterday
            </h2>

            <div
                className="mt-3 flex justify-between text-sm"
                style={{ color: 'var(--muted)' }}
            >
                <span>Today: {todayMin} min</span>
                <span>Yesterday: {yesterdayMin} min</span>
            </div>

            <div className="mt-3">
                <ProgressBar
                    value={percent}
                    tone="teal"
                    label="Today vs yesterday"
                />
            </div>

            <p className="mt-4 text-sm font-medium" style={{ color: 'var(--text)' }}>
                {message}
            </p>
        </GlassCard>
    );
}
