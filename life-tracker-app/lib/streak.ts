import { addDays } from './date';

export function calcStreak(completedDates: Set<string>, today: string): number {
    if (!today) return 0;
    // If today isn't done yet, start counting from yesterday
    let day = completedDates.has(today) ? today : addDays(today, -1);
    let count = 0;

    while (completedDates.has(day)) {
        count++;
        day = addDays(day, -1);
    }
    return count;
}