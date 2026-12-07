import { ReactNode } from 'react';

type GlassCardProps = {
    children: ReactNode;
    className?: string;
    interactive?: boolean;
};

export default function GlassCard({
    children,
    className = '',
    interactive = false,
}: GlassCardProps) {
    if (interactive) {
        return <div className={`glass ${className}`}>{children}</div>;
    }

    return (
        <div
            className={`rounded-[1.125rem] border backdrop-blur-md ${className}`}
            style={{
                background: 'var(--glass)',
                borderColor: 'var(--glass-border)',
                boxShadow: 'var(--glass-glow)',
            }}
        >
            {children}
        </div>
    );
}
