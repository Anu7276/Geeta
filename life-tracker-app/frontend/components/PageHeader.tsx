import { ReactNode } from 'react';

type PageHeaderProps = {
    title: string;
    subtitle?: string;
    action?: ReactNode;
};

export default function PageHeader({ title, subtitle, action }: PageHeaderProps) {
    return (
        <header className="fade-in mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
                <h1
                    className="text-2xl font-bold tracking-tight sm:text-3xl"
                    style={{ color: 'var(--text)' }}
                >
                    {title}
                </h1>
                {subtitle && (
                    <p className="mt-1 text-sm" style={{ color: 'var(--muted)' }}>
                        {subtitle}
                    </p>
                )}
            </div>
            {action && <div className="shrink-0">{action}</div>}
        </header>
    );
}
