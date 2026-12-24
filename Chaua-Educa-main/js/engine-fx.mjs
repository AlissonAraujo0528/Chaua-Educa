import {ACTION_TIMINGS} from './action-states.mjs';
import {activeProbe} from './perf-hooks.mjs';

const FRUIT_PALETTES = Object.freeze([
    Object.freeze(['#e0536c', '#f58ea1', '#85bb57', '#ffe894']),
    Object.freeze(['#d4a366', '#a16e38', '#ffe596', '#7bb850']),
    Object.freeze(['#ffb03a', '#ff7824', '#ffdc69', '#66bb46']),
    Object.freeze(['#ff7b2b', '#ffa245', '#332219', '#ffe27d']),
    Object.freeze(['#6ea644', '#99cf64', '#557d38', '#ffd875']),
    Object.freeze(['#ffdf40', '#ffe875', '#c8ae32', '#6fb846']),
    Object.freeze(['#ffcc22', '#ffe666', '#7ec850', '#ffffff'])
]);
const SEED_BURST_COLORS = Object.freeze(['#c87a32', '#9e4a22', '#522b13', '#d99438', '#b85e28', '#8a4218']);
const LEAF_BURST_COLORS = Object.freeze(['#6da855', '#4c8a45', '#9abf68', '#386334']);
const WOOD_BURST_COLORS = Object.freeze(['#3e2723', '#8d6e63', '#a1887f', '#4e342e', '#9aba67']);

/** Appends a particle to the bounded particle ring buffer. */
export function pushParticle(game, p) {
    if (game.particles.length >= 96) {
        game.particles.copyWithin(0, 1);
        game.particles.pop();
    }
    p.prevX = p.x;
    p.prevY = p.y;
    if (Number.isFinite(p.rotation)) p.prevRotation = p.rotation;
    game.particles.push(p);
}

/** Emits fruit collection sparkles and seed dispersal particles. */
export function spawnFruitBurst(game, x, y, variety, multiplier = 1) {
    const probe = activeProbe, burstAt = probe ? probe.begin('vfx.fruitBurst') : 0;
    const colors = FRUIT_PALETTES[(variety ?? 0) % FRUIT_PALETTES.length];
    const count = 12;
    for (let i = 0; i < count; i++) {
        const a = i * Math.PI * 2 / count;
        const speed = 65 + (i * 31) % 85;
        pushParticle(game, {
            x, y,
            vx: Math.cos(a) * speed,
            vy: Math.sin(a) * speed - 30,
            life: .55, maxLife: .55,
            color: multiplier >= 2 ? '#ffe39a' : colors[i % colors.length],
            spark: true,
            size: 2.2 + (i % 3) * 1.2
        });
    }
    const seedCount = 5;
    const random = game.cosmeticRandom ?? Math.random;
    for (let s = 0; s < seedCount; s++) {
        const seedAngle = (s * 0.45 - 0.9) + (random() - 0.5) * 0.35;
        pushParticle(game, {
            x: x + (random() - 0.5) * 12,
            y: y + (random() - 0.5) * 10,
            vx: Math.sin(seedAngle) * (30 + random() * 40) - 20,
            vy: random() * 30 + 15,
            life: 1.0 + random() * 0.4,
            maxLife: 1.4,
            color: SEED_BURST_COLORS[s % SEED_BURST_COLORS.length],
            spark: true, seed: true, delay: ACTION_TIMINGS.biteOpen,
            size: 6.5 + random() * 1.5,
            rotation: random() * Math.PI * 2,
            spin: (random() - 0.5) * 9
        });
    }
    pushParticle(game, {
        x, y, vx: 0, vy: 0,
        life: .24, maxLife: .24,
        color: multiplier >= 2 ? '#ffe990cc' : '#fffbe0aa',
        spark: true, puff: true,
        size: multiplier >= 2 ? 15 : 11
    });
    for (let j = 0; j < (multiplier >= 2 ? 5 : 3); j++) {
        const angle = -Math.PI * 0.5 + (j - (multiplier >= 2 ? 2 : 1)) * 0.55;
        pushParticle(game, {
            x: x + (j - 1) * 6, y: y - 5,
            vx: Math.cos(angle) * (multiplier >= 2 ? 50 : 35),
            vy: Math.sin(angle) * (multiplier >= 2 ? 60 : 45) - 20,
            life: .65, maxLife: .65,
            color: '#fff9cf',
            spark: true,
            size: multiplier >= 2 ? 3.5 : 3
        });
    }
    if (probe) probe.end('vfx.fruitBurst', burstAt, {particlesCreated: 21});
}

/** Emits a symmetric radial spark burst. */
export function spawnBurst(game, x, y, color, count) {
    for (let i = 0; i < count; i++) {
        const a = i * Math.PI * 2 / count, speed = 55 + (i * 29) % 85;
        pushParticle(game, {x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 25, life: .6, maxLife: .6, color, spark: true});
    }
}

/** Emits falling canopy leaves on impact or breeze events. */
export function spawnLeafBurst(game, x, y, count = 10) {
    for (let i = 0; i < count; i++) {
        const a = (i * 1.8) + (i % 2 ? 0.3 : -0.3);
        const speed = 40 + (i * 23) % 70;
        pushParticle(game, {
            x: x + (i % 3 - 1) * 20,
            y: y + (i % 2) * 15,
            vx: Math.cos(a) * speed - 60,
            vy: Math.abs(Math.sin(a)) * speed + 30,
            life: 0.9,
            maxLife: 0.9,
            color: LEAF_BURST_COLORS[i % LEAF_BURST_COLORS.length]
        });
    }
}

/** Emits circling feather particles from the player position. */
export function spawnFeatherBurst(game, colors, count) {
    for (let i = 0; i < count; i++) {
        const angle = i * Math.PI * 2 / count, speed = 125 + (i * 37) % 95;
        pushParticle(game, {
            x: game.x, y: game.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 55,
            life: .48, maxLife: .48, color: colors[i % colors.length], feather: true, rotation: angle, spin: i % 2 ? 9 : -7
        });
    }
}

/** Emits shattering radial shield shards when a protection breaks. */
export function spawnShieldBreak(game) {
    for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, dx = Math.cos(a), dy = Math.sin(a);
        const life = .30, speed = 110;
        pushParticle(game, {
            x: game.x + 42 * dx, y: game.y + 42 * dy, vx: dx * speed, vy: dy * speed,
            life, maxLife: life, shieldShard: true, rotation: a, size: 12
        });
    }
}

/** Emits wood chips and sawdust splinters when breaking fragile obstacles. */
export function spawnWoodBurst(game, x, y, nx = -1, ny = 0) {
    for (let i = 0; i < 18; i++) {
        const a = (i / 17 - .5) * 2.6;
        const dust = i % 4 === 0;
        const life = dust ? .36 : .7;
        pushParticle(game, {
            x, y,
            vx: (nx * Math.cos(a) - ny * Math.sin(a)) * (100 + i * 5),
            vy: (ny * Math.cos(a) + nx * Math.sin(a)) * (100 + i * 5),
            life, maxLife: life,
            color: dust ? '#c7a77d' : WOOD_BURST_COLORS[i % WOOD_BURST_COLORS.length],
            chip: !dust, puff: dust,
            splinter: !dust && i % 2 === 0, size: dust ? 4 + i % 3 : 3 + i % 5, rotation: a, spin: i % 2 ? 8 : -10
        });
    }
}

/** Emits compacted snow dust puffs when brushing winter caps. */
export function spawnSnowImpact(game, x, y, nx, ny) {
    for (let i = 0; i < 10; i++) {
        const angle = (i / 9 - .5) * 2.9;
        const life = .32 + (i % 4) * .06;
        const speed = 48 + i * 6;
        pushParticle(game, {
            x, y,
            vx: (nx * Math.cos(angle) - ny * Math.sin(angle)) * speed,
            vy: (ny * Math.cos(angle) + nx * Math.sin(angle)) * speed,
            life, maxLife: life,
            color: i % 2 ? '#e6f3fa' : '#f8fdff', size: 2 + i % 4, puff: true, snowDust: true
        });
    }
}

/** Emits rain droplet splash particles when grazing wet obstacles. */
export function spawnWaterImpact(game, x, y, nx, ny) {
    for (let i = 0; i < 8; i++) {
        const spread = (i - 3.5) / 3.5;
        const life = .27 + (i % 3) * .06;
        pushParticle(game, {
            x, y, vx: nx * 90 - ny * spread * 90, vy: ny * 91 + nx * spread * 90,
            life, maxLife: life, size: 4 + i % 3, waterImpact: true
        });
    }
}

/** Steps score popups, camera shake, wood cracks, and particles in-place. */
export function advanceGameEffects(game, dt) {
    game.collectPulse = Math.max(0, game.collectPulse - dt);
    game.featherFade = Math.max(0, game.featherFade - dt);
    game.pepperFade = Math.max(0, game.pepperFade - dt);
    game.flapImpulse = Math.max(0, game.flapImpulse - dt * 5.0);
    if (game.shakeTime > 0) {
        game.shakeTime = Math.max(0, game.shakeTime - dt);
        if (game.shakeTime === 0) { game.shakeDuration = 0; game.shakeIntensity = 0; }
    }
    let deadPopups = false;
    for (let i = 0; i < game.popups.length; i++) {
        const p = game.popups[i];
        p.prevY = p.y;
        p.life -= dt;
        if (!game.reducedMotion) p.y -= 24 * dt;
        if (!(p.life > 0)) deadPopups = true;
    }
    if (deadPopups) {
        let write = 0;
        for (let read = 0; read < game.popups.length; read++) {
            if (game.popups[read].life > 0) {
                if (write !== read) game.popups[write] = game.popups[read];
                write++;
            }
        }
        game.popups.length = write;
    }
    for (let i = 0; i < game.entities.length; i++) {
        const e = game.entities[i];
        if (e.breakFx) {
            e.breakFx.age += dt;
            if (e.breakFx.age >= .36) e.breakFx = undefined;
        }
    }
    if (game.hit) {
        game.hit.age += dt;
        if (game.hit.age >= .3) game.hit = null;
    }
    let deadParticles = false;
    for (let i = 0; i < game.particles.length; i++) {
        const p = game.particles[i];
        if (p.delay > 0) {
            p.delay = Math.max(0, p.delay - dt);
            if (p.delay > 0) continue;
        }
        p.prevX = p.x; p.prevY = p.y;
        if (Number.isFinite(p.rotation)) p.prevRotation = p.rotation;
        p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
        if (p.snowDust) p.vy += 155 * dt;
        if (p.waterImpact) p.vy += 380 * dt;
        if (p.feather || p.chip || p.seed) {
            p.vy += (p.chip ? 380 : p.seed ? 320 : 210) * dt;
            p.rotation += p.spin * dt;
        }
        if (!(p.life > 0)) deadParticles = true;
    }
    if (deadParticles) {
        let write = 0;
        for (let read = 0; read < game.particles.length; read++) {
            if (game.particles[read].life > 0) {
                if (write !== read) game.particles[write] = game.particles[read];
                write++;
            }
        }
        game.particles.length = write;
    }
}
