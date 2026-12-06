'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const items = [
    { href: '/today', label: 'Habits', icon: '✅' },
    { href: '/todos', label: 'To-Do', icon: '📝' },
    { href: '/focus', label: 'Focus', icon: '🎯' },
    { href: '/habits', label: 'Manage', icon: '⚙️' },
];

export default function BottomNav() {
    const pathname = usePathname();

    return (
        <nav className="fixed inset-x-0 bottom-3 z-10 mx-auto max-w-md px-3">
            <div className="glass flex">
                {items.map((item) => {
                    const active = pathname === item.href;
                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            className={`flex flex-1 flex-col items-center py-2 text-xs transition ${active ? 'font-semibold' : 'opacity-70'
                                }`}
                            style={{ color: active ? 'var(--accent)' : 'var(--muted)' }}
                        >
                            <span className="text-xl">{item.icon}</span>
                            {item.label}
                            <span
                                className="mt-1 h-1 w-6 rounded-full"
                                style={{
                                    background: active ? 'var(--accent)' : 'transparent',
                                    boxShadow: active ? '0 0 8px var(--accent)' : 'none',
                                }}
                            />
                        </Link>
                    );
                })}
            </div>
        </nav>
    );
}