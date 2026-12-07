'use client';

import { addDays } from '@/lib/date';
import GlassCard from '@/frontend/components/GlassCard';

export type TodoItemData = {
    title: string;
    is_done: boolean;
    due_date: string | null;
};

type TodoItemProps = {
    todo: TodoItemData;
    today: string;
    onToggle: () => void;
    onDelete: () => void;
};

function formatShortDate(dateStr: string): string {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
    });
}

function getDueInfo(dueDate: string, today: string) {
    const tomorrow = addDays(today, 1);
    if (dueDate === today) {
        return { text: 'Due Today', overdue: false };
    }
    if (dueDate === tomorrow) {
        return { text: 'Due Tomorrow', overdue: false };
    }
    if (dueDate < today) {
        return { text: `Overdue · ${formatShortDate(dueDate)}`, overdue: true };
    }
    return { text: `Due ${formatShortDate(dueDate)}`, overdue: false };
}

export default function TodoItem({
    todo,
    today,
    onToggle,
    onDelete,
}: TodoItemProps) {
    const dueInfo =
        todo.due_date && today ? getDueInfo(todo.due_date, today) : null;

    return (
        <div className="fade-in">
            <GlassCard
                interactive
                className={`flex items-center gap-3 p-3.5 transition-opacity duration-200 motion-reduce:transition-none ${
                    todo.is_done ? 'opacity-70' : ''
                }`}
            >
                <button
                    type="button"
                    role="checkbox"
                    aria-checked={todo.is_done}
                    aria-label={
                        todo.is_done
                            ? `Mark '${todo.title}' as not done`
                            : `Mark '${todo.title}' as done`
                    }
                    onClick={onToggle}
                    className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
                >
                    <span
                        className="flex h-6 w-6 items-center justify-center rounded-full border text-xs font-bold transition-all duration-200 motion-reduce:transition-none"
                        style={{
                            background: todo.is_done ? 'var(--accent)' : 'transparent',
                            borderColor: todo.is_done
                                ? 'var(--accent-soft)'
                                : 'var(--glass-border)',
                            color: 'var(--text)',
                            boxShadow: todo.is_done
                                ? '0 0 12px rgba(139, 92, 246, 0.55)'
                                : 'none',
                        }}
                    >
                        {todo.is_done ? '✓' : ''}
                    </span>
                </button>

                <div className="min-w-0 flex-1">
                    <div
                        className={`flex items-center gap-1.5 text-sm font-medium ${
                            todo.is_done ? 'line-through' : ''
                        }`}
                        style={{ color: todo.is_done ? 'var(--muted)' : 'var(--text)' }}
                    >
                        <span className="truncate">{todo.title}</span>
                        {todo.is_done && (
                            <span
                                aria-hidden="true"
                                className="shrink-0 animate-pulse text-sm motion-reduce:animate-none"
                            >
                                ✨
                            </span>
                        )}
                    </div>
                    {dueInfo && (
                        <div
                            className="mt-0.5 text-xs font-medium"
                            style={{
                                color: dueInfo.overdue
                                    ? 'var(--glow-magenta)'
                                    : 'var(--muted)',
                            }}
                        >
                            {dueInfo.text}
                        </div>
                    )}
                </div>

                <button
                    type="button"
                    onClick={onDelete}
                    aria-label={`Delete '${todo.title}'`}
                    className="min-h-[40px] shrink-0 rounded-xl border px-3 text-xs font-medium transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)] motion-reduce:transition-none"
                    style={{
                        background: 'var(--glass)',
                        borderColor: 'var(--glass-border)',
                        color: 'var(--muted)',
                    }}
                >
                    Delete
                </button>
            </GlassCard>
        </div>
    );
}
