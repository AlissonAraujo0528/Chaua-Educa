import {LESSONS, tutorialInstruction} from './tutorial.mjs';
import {STAGES} from './engine.mjs';
import {journeyProgress} from './journey.mjs';
import {getWeatherMode, setWeatherMode} from './weather.mjs';

export const WEATHER_MODES = Object.freeze([
    { id: 'auto', label: 'Automático 🍃', icon: '🌤️' },
    { id: 'summer', label: 'Sol de Verão ☀️', icon: '☀️' },
    { id: 'storm', label: 'Tempestade & Relâmpagos ⚡', icon: '⚡' },
    { id: 'rain', label: 'Chuva da Mata 🌧️', icon: '🌧️' },
    { id: 'winter', label: 'Inverno & Neve ❄️', icon: '❄️' },
    { id: 'autumn', label: 'Outono & Vento 🍂', icon: '🍂' },
    { id: 'spring', label: 'Primavera & Flores 🌸', icon: '🌸' }
]);

/** Wires weather mode quick button + settings selector and keeps UI synced. */
export function initWeatherControls($, {onDirty, onToast}) {
    const btnWeather = $('#btn-weather-quick');
    const weatherSelect = $('#weather-mode');

    function updateWeatherUI() {
        const cur = getWeatherMode();
        const m = WEATHER_MODES.find(w => w.id === cur) || WEATHER_MODES[0];
        if (btnWeather) {
            btnWeather.textContent = m.icon;
            btnWeather.title = `Clima atual: ${m.label} (clique para alternar)`;
        }
        if (weatherSelect) weatherSelect.value = cur;
        onDirty?.();
    }

    if (btnWeather) {
        btnWeather.addEventListener('click', () => {
            const cur = getWeatherMode();
            const idx = WEATHER_MODES.findIndex(w => w.id === cur);
            const next = WEATHER_MODES[(idx + 1) % WEATHER_MODES.length];
            setWeatherMode(next.id);
            updateWeatherUI();
            onToast?.(`Clima: ${next.label}`);
        });
    }

    if (weatherSelect) {
        weatherSelect.addEventListener('change', event => {
            setWeatherMode(event.target.value);
            updateWeatherUI();
        });
    }

    updateWeatherUI();
    return updateWeatherUI;
}

/** Creates a memoized HUD DOM updater avoiding unchanged attribute/text writes. */
export function createHudDom($) {
    const hudNodes = new Map();
    let lastHudProgress;
    const hud = selector => {
        if (!hudNodes.has(selector)) hudNodes.set(selector, $(selector));
        return hudNodes.get(selector);
    };
    const hudText = (selector, value) => {
        const node = hud(selector), text = String(value);
        if (node.textContent !== text) node.textContent = text;
    };
    const hudAttribute = (selector, name, value) => {
        const node = hud(selector), text = String(value);
        if (node.getAttribute(name) !== text) node.setAttribute(name, text);
    };
    const hudValue = (selector, value) => {
        const node = hud(selector);
        if (node.value !== value) node.value = value;
    };
    const hudClass = (selector, name, active) => {
        const node = hud(selector);
        if (node.classList.contains(name) !== active) node.classList.toggle(name, active);
    };

    function updateMetrics(game, {mobileDevice, toastUntil, pointsUntil}) {
        hudText('#score', game.score);
        hudText('#stage-name', game.tutorial ? (LESSONS[game.tutorial.step]?.title || 'Treino concluído') : STAGES[game.stage]);
        const progress = game.tutorial ? game.tutorial.step / LESSONS.length * 100 : Math.min(100, journeyProgress(game) * 100);
        hudText('#journey-destination', game.tutorial ? tutorialInstruction(game.tutorial, {touch: mobileDevice}) : game.refuge ? 'Alinhe o voo com o bando' : `Abrigo · ${Math.floor(progress)}%`);
        const barProgress = Math.round(progress * 10) / 10;
        if (barProgress !== lastHudProgress) {
            hud('#progress-fill').style.transform = `scaleX(${barProgress / 100})`;
            lastHudProgress = barProgress;
        }
        hudAttribute('#progress-track', 'aria-valuenow', Math.floor(progress));
        hudAttribute('#progress-track', 'aria-label', game.tutorial ? 'Etapas do treino' : 'Caminho até o abrigo');
        hudValue('#energy', game.stamina);
        hudClass('.energy', 'low', game.stamina < 0.22);
        const hideHint = !game.tutorial && game.elapsed > 5;
        hudClass('.flight-help', 'hint-quiet', hideHint);
        if (hud('.flight-help > span:first-child')) hudAttribute('.flight-help > span:first-child', 'aria-hidden', hideHint);
        hudClass('#shield-status', 'active', game.shield);
        hudText('#shield-status span', game.shield ? 'Escudo pronto' : 'Sem escudo');
        hudClass('#feather-status', 'golden', game.feather > 0);
        hudClass('#feather-status', 'active', game.feather > 0);
        hudText('#feather-status span', game.feather > 0 ? `×2 · ${Math.ceil(game.feather)}s` : 'Pena ×2');
        hudValue('#feather-status progress', game.feather);
        const pepperChip = hud('#pepper-status');
        if (pepperChip) {
            hudClass('#pepper-status', 'spicy', game.pepper > 0);
            hudClass('#pepper-status', 'active', game.pepper > 0);
            if (hud('#pepper-status span')) hudText('#pepper-status span', game.pepper > 0 ? `Turbo · ${Math.ceil(game.pepper)}s` : 'Pimenta turbo');
            if (hud('#pepper-status progress')) hudValue('#pepper-status progress', game.pepper);
        }
        const seedChip = hud('#seed-status');
        if (seedChip) {
            const seeds = game.carryingSeed || 0;
            hudClass('#seed-status', 'active', seeds > 0);
            if (hud('#seed-status span')) hudText('#seed-status span', `Sementes ${seeds}/3`);
        }
        if (toastUntil < game.elapsed) hudClass('#toast', 'visible', false);
        if (pointsUntil < game.elapsed) hudText('#score-bonus', '');
    }

    return {hud, hudText, hudAttribute, hudValue, hudClass, updateMetrics};
}
