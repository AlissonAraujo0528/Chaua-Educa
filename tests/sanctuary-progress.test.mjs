import test from 'node:test';
import assert from 'node:assert/strict';
import { sanctuaryState } from '../Chaua-Educa-main/js/sanctuary-progress.mjs';

test('sanctuaryState starts at level 0 with no progress', () => {
    const s = sanctuaryState({});
    assert.equal(s.level, 0);
    assert.equal(s.saplings, 0);
    assert.equal(s.floweringIpe, false);
    assert.equal(s.extraSunbeams, false);
    assert.equal(s.flockBonus, 0);
});

test('sanctuaryState progresses deterministically from seeds, arrivals, foods, and questions', () => {
    const l1 = sanctuaryState({ seeds: 1 });
    assert.equal(l1.level, 1);
    assert.equal(l1.saplings, 1);

    const l2 = sanctuaryState({ seeds: 2, varieties: ['Goiaba', 'Manga', 'Mamao'] });
    assert.equal(l2.level, 2);
    assert.equal(l2.extraSunbeams, true);

    const l3 = sanctuaryState({ seeds: 3, varieties: ['Goiaba', 'Manga', 'Mamao', 'Banana', 'Caju', 'Caja'] });
    assert.equal(l3.level, 3);
    assert.equal(l3.floweringIpe, true);

    const l4 = sanctuaryState({
        seeds: 3,
        arrivals: 1,
        varieties: ['Goiaba', 'Manga', 'Mamao', 'Banana', 'Caju', 'Caja'],
        questions: ['q1', 'q2', 'q3', 'q4']
    });
    assert.equal(l4.level, 4);
    assert.equal(l4.flockBonus, 2);
    assert.equal(l4.label, 'Santuário pleno');
});
