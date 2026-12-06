'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV_ITEMS = [
    { label: 'Dashboard', href: '/', icon: '🏠' },
    { label: 'Habits', href: '/today', icon: '✨' },
    { label: 'To-Do', href: '/todos', icon: '✓' },
    { label: 'Focus', href: '/focus', icon: '⏱' },
    { label: 'Settings', href: '/settings', icon: '⚙' },
];

function isActiveRoute(pathname: string, href: string) {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
}

export default function BottomNav() {
    const pathname = usePathname();

    return (
        <nav
            aria-label="Mobile navigation"
            className="fixed inset-x-3 bottom-3 z-50 flex items-center justify-around rounded-2xl border p-1.5 backdrop-blur-md md:hidden"
            style={{
                background: 'var(--glass)',
                borderColor: 'var(--glass-border)',
                boxShadow: 'var(--glass-glow)',
            }}
        >
            {NAV_ITEMS.map((item) => {
                const active = isActiveRoute(pathname, item.href);
                return (
                    <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? 'page' : undefined}
                        className="flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1 text-[11px] font-medium transition-all duration-150"
                        style={{
                            background: active ? 'var(--accent)' : 'transparent',
                            color: active ? 'var(--text)' : 'var(--muted)',
                            boxShadow: active ? '0 0 16px rgba(139, 92, 246, 0.5)' : 'none',
                        }}
                    >
                        <span aria-hidden="true" className="text-sm leading-none">
                            {item.icon}
                        </span>
                        <span>{item.label}</span>
                    </Link>
                );
            })}
        </nav>
    );
}
