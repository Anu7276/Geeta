'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV_ITEMS = [
    { label: 'Dashboard', href: '/' },
    { label: 'Habits', href: '/today' },
    { label: 'To-Do', href: '/todos' },
    { label: 'Focus', href: '/focus' },
    { label: 'Settings', href: '/settings' },
];

function isActiveRoute(pathname: string, href: string) {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
}

export default function TopNav() {
    const pathname = usePathname();

    return (
        <header className="sticky top-0 z-40 hidden px-4 pt-3 md:block">
            <nav
                aria-label="Primary navigation"
                className="mx-auto flex max-w-5xl items-center justify-between rounded-2xl border px-5 py-2.5 backdrop-blur-md"
                style={{
                    background: 'var(--glass)',
                    borderColor: 'var(--glass-border)',
                    boxShadow: 'var(--glass-glow)',
                }}
            >
                {/* Left: Glowing logo + title */}
                <Link
                    href="/"
                    className="flex min-h-[40px] items-center gap-2.5 transition-opacity hover:opacity-90"
                >
                    <span
                        aria-hidden="true"
                        className="flex h-7 w-7 items-center justify-center rounded-full"
                        style={{
                            background: 'radial-gradient(circle, var(--accent-soft) 0%, var(--accent) 65%, transparent 100%)',
                            boxShadow: '0 0 16px var(--accent)',
                        }}
                    >
                        <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ background: 'var(--text)' }}
                        />
                    </span>
                    <span className="text-base font-semibold tracking-tight" style={{ color: 'var(--text)' }}>
                        Life Tracker
                    </span>
                </Link>

                {/* Center: Nav links */}
                <div className="flex items-center gap-1">
                    {NAV_ITEMS.map((item) => {
                        const active = isActiveRoute(pathname, item.href);
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                aria-current={active ? 'page' : undefined}
                                className="relative flex min-h-[40px] items-center px-3.5 text-sm font-medium transition-all duration-150 hover:-translate-y-0.5"
                                style={{
                                    color: active ? 'var(--accent-soft)' : 'var(--muted)',
                                }}
                            >
                                {item.label}
                                {active && (
                                    <span
                                        aria-hidden="true"
                                        className="absolute inset-x-3 -bottom-0.5 h-0.5 rounded-full"
                                        style={{
                                            background: 'var(--accent)',
                                            boxShadow: '0 0 10px var(--accent)',
                                        }}
                                    />
                                )}
                            </Link>
                        );
                    })}
                </div>

                {/* Right: Streak badge, bell icon, avatar */}
                <div className="flex items-center gap-2">
                    <span
                        className="flex min-h-[40px] items-center gap-1 rounded-xl border px-3 text-sm font-medium"
                        style={{
                            background: 'var(--glass)',
                            borderColor: 'var(--glass-border)',
                            color: 'var(--text)',
                        }}
                    >
                        <span aria-hidden="true">🔥</span>
                        <span>0</span>
                    </span>

                    <button
                        type="button"
                        aria-label="Notifications"
                        className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border transition-transform duration-150 hover:-translate-y-0.5"
                        style={{
                            background: 'var(--glass)',
                            borderColor: 'var(--glass-border)',
                            color: 'var(--muted)',
                        }}
                    >
                        <svg
                            width="18"
                            height="18"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                        >
                            <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                            <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
                        </svg>
                    </button>

                    <div
                        aria-label="Profile avatar S"
                        className="flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold"
                        style={{
                            background: 'linear-gradient(135deg, var(--accent), var(--glow-magenta))',
                            color: 'var(--text)',
                            boxShadow: '0 0 14px rgba(139, 92, 246, 0.45)',
                        }}
                    >
                        S
                    </div>
                </div>
            </nav>
        </header>
    );
}
