import type { Metadata } from 'next';
import './globals.css';
import BottomNav from '@/components/BottomNav';

export const metadata: Metadata = {
  title: 'Life Tracker',
  description: 'Habits, to-dos and focus in one place',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <div className="space-bg" />
        <div className="mx-auto max-w-md pb-28">{children}</div>
        <BottomNav />
      </body>
    </html>
  );
}