import { addDays } from '@/lib/date';
import type { WeekDayItem } from '@/frontend/components/WeekStrip';

const DAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

/**
 * Builds the Monday-to-Sunday week containing `today` (YYYY-MM-DD),
 * marking `isToday` and whether any habit was completed on each date.
 */
export function buildWeekDays(
    today: string,
    completedDates: Set<string>
): WeekDayItem[] {
    const [y, m, d] = today.split('-').map(Number);
    const dayOfWeek = new Date(y, m - 1, d).getDay(); // 0 = Sun, 1 = Mon, ...
    const offsetToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = addDays(today, offsetToMonday);

    return DAY_LABELS.map((label, i) => {
        const dateStr = addDays(monday, i);
        const dayNum = Number(dateStr.split('-')[2]);
        return {
            label,
            date: dayNum,
            isToday: dateStr === today,
            completed: completedDates.has(dateStr),
        };
    });
}
