import { ReactNode } from 'react';
import GlassCard from './GlassCard';
import ProgressBar from './ProgressBar';

type StatCardProps = {
    label: string;
    value: string | number;
    caption: string;
    icon: ReactNode;
    progress?: number;
};

export default function StatCard({
    label,
    value,
    caption,
    icon,
    progress,
}: StatCardProps) {
    return (
        <GlassCard interactive className="flex flex-col justify-between p-4">
            <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                    {label}
                </span>
                <span
                    aria-hidden="true"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border text-sm"
                    style={{
                        background: 'var(--glass)',
                        borderColor: 'var(--glass-border)',
                        color: 'var(--accent-soft)',
                    }}
                >
                    {icon}
                </span>
            </div>

            <div className="mt-2">
                <div
                    className="text-2xl font-bold tracking-tight"
                    style={{ color: 'var(--text)' }}
                >
                    {value}
                </div>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--muted)' }}>
                    {caption}
                </p>
            </div>

            {typeof progress === 'number' && (
                <div className="mt-3">
                    <ProgressBar value={progress} tone="violet" thin label={label} />
                </div>
            )}
        </GlassCard>
    );
}
