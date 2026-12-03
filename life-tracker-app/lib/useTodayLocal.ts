'use client';

import { useSyncExternalStore } from 'react';
import { todayLocal } from './date';

const emptySubscribe = () => () => {};

/**
 * Returns today's local YYYY-MM-DD string on the client, and null during SSR/prerender
 * so Cache Components does not flag `new Date()` in Client Components.
 */
export function useTodayLocal(): string | null {
    return useSyncExternalStore(
        emptySubscribe,
        () => todayLocal(),
        () => null
    );
}
