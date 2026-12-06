import type { Metadata } from 'next';
import './globals.css';
import AppShell from '@/frontend/components/AppShell';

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
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}