// Pure visual regeneration state derived from persisted mission progress.
// Never changes hitboxes, physics or scoring.
export function sanctuaryState(progress) {
    const p = progress && typeof progress === 'object' ? progress : {};
    const seeds = Number.isFinite(p.seeds) ? Math.max(0, Math.floor(p.seeds)) : 0;
    const arrivals = Number.isFinite(p.arrivals) ? Math.max(0, Math.floor(p.arrivals)) : 0;
    const varieties = Array.isArray(p.varieties) ? p.varieties.length : 0;
    const questions = Array.isArray(p.questions) ? p.questions.length : 0;
    const score = seeds * 2 + arrivals * 3 + Math.floor(varieties / 3) + Math.floor(questions / 4);
    const level = score >= 12 ? 4 : score >= 8 ? 3 : score >= 5 ? 2 : score >= 2 ? 1 : 0;
    return Object.freeze({
        level,
        score,
        saplings: Math.min(3, seeds),
        extraSunbeams: level >= 2,
        floweringIpe: level >= 3,
        flockBonus: arrivals >= 1 ? 2 : 0,
        label: [
            'Mata em espera',
            'Primeiros brotos',
            'Clareira viva',
            'Ipês em flor',
            'Santuário pleno'
        ][level]
    });
}
