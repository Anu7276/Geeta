'use client';

import GlassCard from '@/frontend/components/GlassCard';

type TodoComposerProps = {
    title: string;
    dueDate: string;
    onTitleChange: (value: string) => void;
    onDueDateChange: (value: string) => void;
    onAdd: () => void;
};

export default function TodoComposer({
    title,
    dueDate,
    onTitleChange,
    onDueDateChange,
    onAdd,
}: TodoComposerProps) {
    return (
        <GlassCard className="mb-6 p-4">
            <div className="space-y-3">
                <input
                    type="text"
                    value={title}
                    onChange={(e) => onTitleChange(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && onAdd()}
                    placeholder="Add a task..."
                    aria-label="Task title"
                    className="min-h-[44px] w-full rounded-xl border px-3.5 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
                    style={{
                        background: 'var(--glass)',
                        borderColor: 'var(--glass-border)',
                        color: 'var(--text)',
                    }}
                />
                <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                        type="date"
                        value={dueDate}
                        onChange={(e) => onDueDateChange(e.target.value)}
                        aria-label="Due date"
                        className="min-h-[44px] flex-1 rounded-xl border px-3.5 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
                        style={{
                            colorScheme: 'dark',
                            background: 'var(--glass)',
                            borderColor: 'var(--glass-border)',
                            color: 'var(--text)',
                        }}
                    />
                    <button
                        type="button"
                        onClick={onAdd}
                        className="btn-accent min-h-[44px] px-5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent-soft)]"
                    >
                        + Add
                    </button>
                </div>
            </div>
        </GlassCard>
    );
}
