// Client-side Guardian Card generator (1200×630 PNG). Runs only on user click.
import { completedMissions, MISSIONS, normalizeProgress, progressTitle } from './missions.mjs';
import { FOODS } from './foods.mjs';
import { dailyLabel } from './daily-flight.mjs';
import { sanctuaryState } from './sanctuary-progress.mjs';

/** @param {{player?: string, progress?: any, score?: number, seedsRun?: number, dailyKey?: string, won?: boolean}} [options] */
export function buildGuardianCardData({ player = '', progress = null, score = 0, seedsRun = 0, dailyKey = '', won = false } = {}) {
    const cleanName = String(player || 'Guardião da Mata').replace(/[<>\r\n]/g, '').trim().slice(0, 24) || 'Guardião da Mata';
    const safeProgress = normalizeProgress(progress);
    const done = completedMissions(safeProgress).length;
    const foodsFound = safeProgress.varieties.filter(id => FOODS.some(f => f.id === id)).length;
    const sanctuary = sanctuaryState(safeProgress);
    return {
        player: cleanName,
        title: progressTitle(safeProgress),
        missionsDone: done,
        missionsTotal: MISSIONS.length,
        foodsFound,
        foodsTotal: FOODS.length,
        seedsTotal: Number.isFinite(progress?.seeds) ? Math.max(0, Math.floor(progress.seeds)) : 0,
        seedsRun: Number.isFinite(seedsRun) ? Math.max(0, Math.floor(seedsRun)) : 0,
        score: Number.isFinite(score) ? Math.max(0, Math.floor(score)) : 0,
        sanctuaryLabel: sanctuary.label,
        sanctuaryLevel: sanctuary.level,
        dailyText: dailyKey ? `Voo do Dia · ${dailyLabel(dailyKey)}` : '',
        statusText: won ? 'Chegou ao refúgio com o bando' : 'Explorando a Mata Atlântica'
    };
}

export function renderGuardianCardCanvas(data, canvas = null) {
    const target = canvas || document.createElement('canvas');
    target.width = 1200;
    target.height = 630;
    const ctx = target.getContext('2d');
    if (!ctx) return null;

    // Deep Atlantic Forest editorial gradient.
    const bg = ctx.createLinearGradient(0, 0, 1200, 630);
    bg.addColorStop(0, '#0f2d22');
    bg.addColorStop(0.55, '#194a36');
    bg.addColorStop(1, '#2a6b48');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1200, 630);

    // Subtle warm sunbeam & frame.
    const glow = ctx.createRadialGradient(980, 120, 40, 980, 120, 460);
    glow.addColorStop(0, 'rgba(244, 211, 94, 0.24)');
    glow.addColorStop(1, 'rgba(244, 211, 94, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1200, 630);

    ctx.strokeStyle = 'rgba(244, 211, 94, 0.55)';
    ctx.lineWidth = 4;
    ctx.strokeRect(36, 36, 1128, 558);

    // Header
    ctx.fillStyle = '#f4d35e';
    ctx.font = '700 24px system-ui, -apple-system, sans-serif';
    ctx.fillText('CHAUÁ EDUCA · CARTÃO DO GUARDIÃO', 82, 108);

    if (data.dailyText) {
        ctx.fillStyle = '#e7f5ec';
        ctx.font = '600 22px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(data.dailyText, 1118, 108);
        ctx.textAlign = 'left';
    }

    // Player name & title
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 62px system-ui, -apple-system, sans-serif';
    ctx.fillText(data.player, 82, 206);

    ctx.fillStyle = '#bde5cb';
    ctx.font = '600 30px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${data.title} · ${data.sanctuaryLabel}`, 82, 258);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.font = '500 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(data.statusText, 82, 298);

    // 4 stat pills
    const stats = [
        ['PONTOS', String(data.score)],
        ['SELOS', `${data.missionsDone}/${data.missionsTotal}`],
        ['ALIMENTOS', `${data.foodsFound}/${data.foodsTotal}`],
        ['SEMENTES', String(data.seedsTotal)]
    ];
    stats.forEach(([label, value], i) => {
        const x = 82 + i * 262;
        const y = 358;
        ctx.fillStyle = 'rgba(10, 32, 24, 0.52)';
        ctx.fillRect(x, y, 238, 146);
        ctx.strokeStyle = 'rgba(189, 229, 203, 0.35)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, 238, 146);
        ctx.fillStyle = '#bde5cb';
        ctx.font = '700 18px system-ui, -apple-system, sans-serif';
        ctx.fillText(label, x + 22, y + 44);
        ctx.fillStyle = '#f4d35e';
        ctx.font = '800 48px system-ui, -apple-system, sans-serif';
        ctx.fillText(value, x + 22, y + 108);
    });

    // Footer
    ctx.fillStyle = 'rgba(231, 245, 236, 0.78)';
    ctx.font = '500 18px system-ui, -apple-system, sans-serif';
    ctx.fillText('Amazona rhodocorytha · Mata Atlântica · Conheça, voe e ajude a preservar.', 82, 560);
    return target;
}

export async function downloadGuardianCard(options) {
    const data = buildGuardianCardData(options);
    const canvas = renderGuardianCardCanvas(data);
    if (!canvas) return false;
    const url = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.download = `chaua-guardiao-${data.player.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'voo'}.png`;
    link.href = url;
    link.click();
    return true;
}
