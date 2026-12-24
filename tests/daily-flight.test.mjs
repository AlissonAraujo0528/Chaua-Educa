import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyKey, dailyLabel, dailySeed, normalizeDailyRecord, advanceDailyRecord } from '../Chaua-Educa-main/js/daily-flight.mjs';

test('dailyKey and dailyLabel format local calendar dates consistently', () => {
    const key = dailyKey(new Date(2026, 11, 24));
    assert.equal(key, '2026-12-24');
    assert.equal(dailyLabel(key), '24/12/2026');
});

test('dailySeed is deterministic per date and differs across days', () => {
    const a = dailySeed('2026-12-24');
    const b = dailySeed('2026-12-24');
    const c = dailySeed('2026-12-25');
    assert.equal(a, b);
    assert.notEqual(a, c);
    assert.ok(Number.isInteger(a) && a >= 0 && a <= 0xffffffff);
});

test('advanceDailyRecord tracks best score per day and consecutive day streak', () => {
    let rec = normalizeDailyRecord(null);
    rec = advanceDailyRecord(rec, { key: '2026-12-22', score: 120, won: true });
    assert.equal(rec.streak, 1);
    assert.equal(rec.bestToday, 120);
    assert.equal(rec.totalCompleted, 1);

    // Same day retry updates bestToday without inflating streak.
    rec = advanceDailyRecord(rec, { key: '2026-12-22', score: 185, won: true });
    assert.equal(rec.streak, 1);
    assert.equal(rec.bestToday, 185);
    assert.equal(rec.totalCompleted, 1);

    // Next day completion increments streak.
    rec = advanceDailyRecord(rec, { key: '2026-12-23', score: 90, won: true });
    assert.equal(rec.streak, 2);
    assert.equal(rec.bestStreak, 2);
    assert.equal(rec.bestToday, 90);
    assert.equal(rec.totalCompleted, 2);

    // Gap day resets streak on next win while preserving bestStreak.
    rec = advanceDailyRecord(rec, { key: '2026-12-25', score: 210, won: true });
    assert.equal(rec.streak, 1);
    assert.equal(rec.bestStreak, 2);
    assert.equal(rec.totalCompleted, 3);
});
