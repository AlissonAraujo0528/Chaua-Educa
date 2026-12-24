import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGuardianCardData } from '../Chaua-Educa-main/js/guardian-card.mjs';

test('buildGuardianCardData sanitizes player names and summarizes progress safely', () => {
    const data = buildGuardianCardData({
        player: '  <Chauá>\nAluno  ',
        progress: {
            seeds: 2,
            arrivals: 1,
            varieties: ['Goiaba', 'Manga', 'Milho'],
            questions: ['q1']
        },
        score: 245,
        seedsRun: 1,
        dailyKey: '2026-12-24',
        won: true
    });
    assert.equal(data.player, 'ChauáAluno');
    assert.equal(data.foodsFound, 2, 'historical retired food Milho excluded from current foods count');
    assert.equal(data.seedsTotal, 2);
    assert.equal(data.score, 245);
    assert.equal(data.dailyText, 'Voo do Dia · 24/12/2026');
    assert.equal(data.statusText, 'Chegou ao refúgio com o bando');
});

test('buildGuardianCardData falls back gracefully on empty player name', () => {
    const data = buildGuardianCardData({ player: '   ', progress: null });
    assert.equal(data.player, 'Guardião da Mata');
    assert.equal(data.score, 0);
    assert.equal(data.dailyText, '');
});
