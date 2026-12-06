import { ReactNode } from 'react';
import TopNav from './TopNav';
import BottomNav from './BottomNav';

export default function AppShell({ children }: { children: ReactNode }) {
    return (
        <>
            <div className="space-bg" aria-hidden="true" />
            <TopNav />
            <main className="fade-in mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-4 md:px-6 md:pb-10 md:pt-6">
                {children}
            </main>
            <BottomNav />
        </>
    );
}
