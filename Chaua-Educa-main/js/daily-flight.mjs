// Deterministic daily flight seed and local streak tracking (100% client-side).
export const DAILY_STORAGE_KEY = 'chaua-daily-v1';

export function dailyKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function dailyLabel(key = dailyKey()) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key));
    if (!match) return key;
    return `${match[3]}/${match[2]}/${match[1]}`;
}

export function dailySeed(key = dailyKey()) {
    // FNV-1a 32-bit hash — identical seed on every browser for the same calendar date.
    let hash = 0x811c9dc5;
    for (let i = 0; i < key.length; i++) {
        hash ^= key.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
}

function previousDayKey(key) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key));
    if (!match) return '';
    const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    d.setDate(d.getDate() - 1);
    return dailyKey(d);
}

export function normalizeDailyRecord(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const validKey = typeof r.lastKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.lastKey) ? r.lastKey : '';
    const completedKey = typeof r.completedKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.completedKey) ? r.completedKey : '';
    const count = (v, max = 999999) => (Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);
    return {
        version: 1,
        lastKey: validKey,
        completedKey,
        bestToday: count(r.bestToday),
        streak: count(r.streak, 3650),
        bestStreak: count(r.bestStreak, 3650),
        totalCompleted: count(r.totalCompleted, 99999)
    };
}

export function advanceDailyRecord(previous, { key = dailyKey(), score = 0, won = false } = {}) {
    const state = normalizeDailyRecord(previous);
    const safeScore = Number.isFinite(score) ? Math.max(0, Math.floor(score)) : 0;
    const isSameDay = state.lastKey === key;
    const bestToday = isSameDay ? Math.max(state.bestToday, safeScore) : safeScore;
    let streak = state.streak;
    let completedKey = state.completedKey;
    let totalCompleted = state.totalCompleted;

    if (won && completedKey !== key) {
        streak = completedKey === previousDayKey(key) ? streak + 1 : 1;
        completedKey = key;
        totalCompleted += 1;
    }

    return {
        version: 1,
        lastKey: key,
        completedKey,
        bestToday,
        streak,
        bestStreak: Math.max(state.bestStreak, streak),
        totalCompleted
    };
}
