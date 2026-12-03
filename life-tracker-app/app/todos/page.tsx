'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';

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
    const [error, setError] = useState<string | null>(null);

    async function load() {
        const result = await fetchTodos();
        if (result.error) {
            setError(result.error);
            return;
        }
        setTodos(result.todos);
    }

    useEffect(() => {
        let cancelled = false;
        fetchTodos().then((result) => {
            if (cancelled) return;
            if (result.error) {
                setError(result.error);
                return;
            }
            setTodos(result.todos);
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

    function Row({ todo }: { todo: Todo }) {
        return (
            <div className="flex items-center gap-3 rounded-xl border p-3">
                <input
                    type="checkbox"
                    checked={todo.is_done}
                    onChange={() => toggleDone(todo)}
                    className="h-5 w-5"
                />
                <div className="flex-1">
                    <div className={todo.is_done ? 'text-gray-400 line-through' : ''}>
                        {todo.title}
                    </div>
                    {todo.due_date && (
                        <div className="text-xs text-gray-500">Due {todo.due_date}</div>
                    )}
                </div>
                <button
                    onClick={() => removeTodo(todo.id)}
                    className="text-sm text-red-600"
                >
                    Delete
                </button>
            </div>
        );
    }

    return (
        <main className="mx-auto max-w-md p-4">
            <Link href="/today" className="text-sm text-blue-600">
                ← Back to Today
            </Link>
            <h1 className="mb-4 mt-2 text-2xl font-bold">To-Do List</h1>

            {error && <p className="mb-3 text-sm text-red-600">Error: {error}</p>}

            <div className="mb-6 space-y-2">
                <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addTodo()}
                    placeholder="Add a task..."
                    className="w-full rounded-lg border px-3 py-2"
                />
                <div className="flex gap-2">
                    <input
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="flex-1 rounded-lg border px-3 py-2"
                    />
                    <button
                        onClick={addTodo}
                        className="rounded-lg bg-blue-600 px-4 py-2 text-white"
                    >
                        Add
                    </button>
                </div>
            </div>

            <h2 className="mb-2 font-semibold">To do ({open.length})</h2>
            <div className="mb-6 space-y-2">
                {open.length === 0 && (
                    <p className="text-sm text-gray-500">Nothing left. Nice work!</p>
                )}
                {open.map((t) => (
                    <Row key={t.id} todo={t} />
                ))}
            </div>

            <h2 className="mb-2 font-semibold">Done ({done.length})</h2>
            <div className="space-y-2">
                {done.map((t) => (
                    <Row key={t.id} todo={t} />
                ))}
            </div>
        </main>
    );
}