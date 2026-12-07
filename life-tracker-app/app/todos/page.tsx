'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { todayLocal } from '@/lib/date';
import PageHeader from '@/frontend/components/PageHeader';
import GlassCard from '@/frontend/components/GlassCard';
import TodoComposer from '@/frontend/components/TodoComposer';
import TodoItem from '@/frontend/components/TodoItem';

type Todo = {
    id: string;
    title: string;
    is_done: boolean;
    due_date: string | null;
};

async function fetchTodos() {
    const { data, error } = await supabase
        .from('todos')
        .select('id, title, is_done, due_date')
        .order('created_at', { ascending: false });
    if (error) {
        return { error: error.message, todos: [] as Todo[] };
    }
    return { error: null, todos: (data ?? []) as Todo[] };
}

export default function TodosPage() {
    const [todos, setTodos] = useState<Todo[]>([]);
    const [title, setTitle] = useState('');
    const [dueDate, setDueDate] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const today = todayLocal();

    async function load() {
        const result = await fetchTodos();
        if (result.error) {
            setError(result.error);
            setLoading(false);
            return;
        }
        setTodos(result.todos);
        setLoading(false);
    }

    useEffect(() => {
        let cancelled = false;
        fetchTodos().then((result) => {
            if (cancelled) return;
            if (result.error) {
                setError(result.error);
                setLoading(false);
                return;
            }
            setTodos(result.todos);
            setLoading(false);
        });
        return () => {
            cancelled = true;
        };
    }, []);

    async function addTodo() {
        const text = title.trim();
        if (!text) return;
        const { error } = await supabase
            .from('todos')
            .insert({ title: text, due_date: dueDate || null });
        if (error) {
            setError(error.message);
            return;
        }
        setTitle('');
        setDueDate('');
        load();
    }

    async function toggleDone(todo: Todo) {
        const next = !todo.is_done;
        setTodos((prev) =>
            prev.map((t) => (t.id === todo.id ? { ...t, is_done: next } : t))
        );
        const { error } = await supabase
            .from('todos')
            .update({
                is_done: next,
                completed_at: next ? new Date().toISOString() : null,
            })
            .eq('id', todo.id);
        if (error) {
            setError(error.message);
            load();
        }
    }

    async function removeTodo(id: string) {
        setTodos((prev) => prev.filter((t) => t.id !== id));
        const { error } = await supabase.from('todos').delete().eq('id', id);
        if (error) {
            setError(error.message);
            load();
        }
    }

    const open = todos.filter((t) => !t.is_done);
    const done = todos.filter((t) => t.is_done);

    return (
        <div className="mx-auto max-w-2xl">
            <PageHeader
                title="To-Do List"
                subtitle="One-off tasks, separate from your daily habits"
            />

            {error && (
                <GlassCard className="mb-4 p-4">
                    <p className="text-sm" style={{ color: 'var(--text)' }}>
                        Error: {error}
                    </p>
                </GlassCard>
            )}

            <TodoComposer
                title={title}
                dueDate={dueDate}
                onTitleChange={setTitle}
                onDueDateChange={setDueDate}
                onAdd={addTodo}
            />

            {loading && !error ? (
                <GlassCard className="p-4">
                    <p className="text-sm" style={{ color: 'var(--muted)' }}>
                        Loading your tasks...
                    </p>
                </GlassCard>
            ) : (
                <>
                    <section className="mb-6">
                        <h2
                            className="mb-2.5 text-sm font-semibold"
                            style={{ color: 'var(--text)' }}
                        >
                            To do ({open.length})
                        </h2>
                        <div className="space-y-2.5">
                            {open.length === 0 && (
                                <GlassCard className="p-4">
                                    <p className="text-sm" style={{ color: 'var(--muted)' }}>
                                        Nothing left. Nice work! 🌟
                                    </p>
                                </GlassCard>
                            )}
                            {open.map((t) => (
                                <TodoItem
                                    key={t.id}
                                    todo={t}
                                    today={today}
                                    onToggle={() => toggleDone(t)}
                                    onDelete={() => removeTodo(t.id)}
                                />
                            ))}
                        </div>
                    </section>

                    <section>
                        <h2
                            className="mb-2.5 text-sm font-semibold"
                            style={{ color: 'var(--text)' }}
                        >
                            Done ({done.length})
                        </h2>
                        <div className="space-y-2.5">
                            {done.map((t) => (
                                <TodoItem
                                    key={t.id}
                                    todo={t}
                                    today={today}
                                    onToggle={() => toggleDone(t)}
                                    onDelete={() => removeTodo(t.id)}
                                />
                            ))}
                        </div>
                    </section>
                </>
            )}
        </div>
    );
}
