import {CHAPTER_DISCOVERIES,OBSERVATION_DETAILS} from './chapter-learning.mjs';
import {SNAKE_ATTACK_ORDER,HAWK_ATTACK_ORDER,snakeAttack} from './attack-patterns.mjs';
import {challengeAt,challengeSpeedGain} from './challenge.mjs';
import {pickupHitsPlayer} from './pickup-geometry.mjs';
import {playerShapes,hawkShapes,shapesIntersect,shapesHitRect} from './collision.mjs';
import {snakeA2HitsPlayer,snakeA2FruitHasClearance,placeA2Fruit,snakeA2CollisionRects,snakeA2HeadRect} from './snake-a2.mjs';
import {livingWoodRects} from './forest-geometry.mjs';
import { createTutorial, advanceTutorial } from './tutorial.mjs';
import { JOURNEY, journeyLength, ARRIVAL_SECONDS, journeyStage } from './journey.mjs';
import { offerPower, POWER_BALANCE } from './powers.mjs';
import { advanceHawk, advanceSnake } from './animals.mjs';
import {normalizeCheckpoint} from './chapter-checkpoints.mjs';
import { planEncounter, seededRandom, attackAt } from './encounters.mjs';
import { FOODS } from './foods.mjs';
import { physicsWind, flightGust } from './weather.mjs';
import { activeProbe } from './perf-hooks.mjs';
import { QUESTIONS } from './questions.mjs';
import { ACTION_TIMINGS } from './action-states.mjs';
import {createSurfaceWeather,advanceSurfaceWeather} from './surface-weather.mjs';
import {spawnFruitBurst,spawnBurst,spawnLeafBurst,spawnFeatherBurst,pushParticle,spawnShieldBreak,spawnWoodBurst,spawnSnowImpact,spawnWaterImpact,advanceGameEffects} from './engine-fx.mjs';

export const WIDTH = 960;
export const HEIGHT = 640;
export const STEP = 1 / 120;
const ACTIVE_CLOCK_STATES = new Set(['playing', 'countdown', 'impact', 'arrival']);
export const FEATHER_SECONDS = 10;
export const CONTACT = Object.freeze({top:20, bottom:HEIGHT-25, recoveryMargin:36, grace:1.6});
export const QUIZ_INTERVAL = 30;
export const FLIGHT = Object.freeze({
    gravity: 900, fallLimit: 360, tapLift: 300,
    holdLift: 230, staminaLift: 50, flapInterval: .22, inputBuffer: .12,
    aventura: {speed:275,gap:150,minGap:115,interval:1.48,minInterval:1.16,ramp:.0038,speedGain:65,snakeAt:16,hawkAt:30,warning:1.5,snakeClearance:170,fruitMargin:34,clearance:260,actualSpeed:true,turnaround:.3,shiftRate:160,shiftLimit:60},
    tranquilo: {speed:205,gap:220,minGap:185,interval:2.1,minInterval:1.8,ramp:.0017,speedGain:30,snakeAt:32,hawkAt:55,warning:2.2},
});
export const STAGES = JOURNEY.map(s=>s.name);

export class FlightClock {
    constructor(game) { this.game = game; this.accumulator = 0; }
    reset() { this.accumulator = 0; }
    advance(seconds, beforeTick = null) {
        if (!ACTIVE_CLOCK_STATES.has(this.game.state)) return this.reset();
        this.accumulator += Math.min(.25, Math.max(0, seconds));
        while (this.accumulator + 1e-10 >= STEP) {
            beforeTick?.(this.game);
            this.game.tick(STEP);
            this.accumulator -= STEP;
            if (!ACTIVE_CLOCK_STATES.has(this.game.state)) { this.reset(); break; }
        }
    }
}

function hasApproachingDanger(entities, px) {
    for (let i = 0; i < entities.length; i++) {
        const e = entities[i];
        if ((e.kind === 'wood' && e.x + 85 > px - 36) ||
            (e.kind === 'hawk' && !e.harmless && e.x + 30 > px - 36)) return true;
    }
    return false;
}

// Only flight time advances physics, spawns, powers and warnings.
export class Game {
    /** @param {{random?: any, seed?: number, onEvent?: (event: any) => void}} [options] */
    constructor({ random = undefined, seed = Math.floor(Math.random()*4294967296), onEvent = () => {} } = {}) {
        this.width = WIDTH;
        this.reducedMotion = false;
        this.seed = seed >>> 0;
        this.randomOverride = random;
        this.onEvent = onEvent;
        this.reset();
    }

    snapshot() {
        const self = /** @type {any} */ (this);
        if (!self._prevEntityMap) {
            Object.defineProperty(this, '_prevEntityMap', { value: new Map(), writable: true, enumerable: false });
            Object.defineProperty(this, '_prevEntityList', { value: [], writable: true, enumerable: false });
            Object.defineProperty(this, '_prevEntityPool', { value: [], writable: true, enumerable: false });
            Object.defineProperty(this, '_previousObj', { value: {}, writable: true, enumerable: false });
        }
        for (let i = 0; i < self._prevEntityList.length; i++) {
            self._prevEntityPool.push(self._prevEntityList[i]);
        }
        self._prevEntityList.length = 0;
        self._prevEntityMap.clear();
        for (let i = 0; i < this.entities.length; i++) {
            const e = this.entities[i];
            const record = self._prevEntityPool.pop() || {};
            record.x = e.x;
            record.y = e.y;
            record.tumbleAngle = e.tumbleAngle;
            record.retreatTime = e.snake?.retreatTime;
            record.snakeAge = e.snake?.age;
            record.snakePhase = e.snake?.phase;
            record.snakePhaseAge = e.snake?.phaseAge;
            record.snakeWarningAge = e.snake?.warningAge;
            record.hawkRetreatTime = e.retreatTime;
            self._prevEntityList.push(record);
            self._prevEntityMap.set(e.id, record);
        }
        const prev = self._previousObj;
        prev.arrivalOffset = this.arrival?.offset || 0;
        prev.refugeX = this.refuge?.x;
        prev.y = this.y;
        prev.angle = this.angle;
        prev.distance = this.distance;
        prev.elapsed = this.elapsed;
        prev.sceneTime = this.sceneTime;
        prev.stage = this.stage;
        prev.stageAge = this.stageAge;
        prev.wing = this.wing;
        prev.flapImpulse = this.flapImpulse;
        prev.entities = self._prevEntityMap;
        this.previous = prev;
    }

    visual(alpha) {
        if ((this.state !== 'playing' && this.state !== 'arrival') || !this.previous) return this;
        const self = /** @type {any} */ (this);
        const lerp = (a,b) => a + (b-a) * Math.max(0, Math.min(1, alpha));
        if (!self._visualObj) {
            Object.defineProperty(this, '_visualObj', { value: Object.create(this), writable: true, enumerable: false });
            Object.defineProperty(this, '_visualRefuge', { value: {}, writable: true, enumerable: false });
            Object.defineProperty(this, '_visualArrival', { value: {}, writable: true, enumerable: false });
        }
        const view = self._visualObj;
        if(this.refuge&&Number.isFinite(this.previous.refugeX)){
            const vr=self._visualRefuge;
            Object.assign(vr,this.refuge);
            vr.x=lerp(this.previous.refugeX,this.refuge.x);
            view.refuge=vr;
        }else{
            view.refuge=this.refuge;
        }
        if(this.arrival){
            const va=self._visualArrival;
            Object.assign(va,this.arrival);
            va.offset=lerp(this.previous.arrivalOffset,this.arrival.offset);
            view.arrival=va;
        }else{
            view.arrival=this.arrival;
        }
        view.y = lerp(this.previous.y, this.y);
        view.angle = lerp(this.previous.angle, this.angle);
        view.flapImpulse = lerp(this.previous.flapImpulse || 0, this.flapImpulse || 0);
        view.distance = lerp(this.previous.distance, this.distance);
        view.elapsed = lerp(this.previous.elapsed, this.elapsed);
        view.sceneTime = lerp(this.previous.sceneTime, this.sceneTime);
        view.stageAge = this.previous.stage === this.stage ? lerp(this.previous.stageAge,this.stageAge) : this.stageAge;
        // A new impulse starts a beat; only interpolate decay within that beat.
        view.wing = this.wing > this.previous.wing ? this.wing : lerp(this.previous.wing,this.wing);
        view.pepper = this.pepper;
        view.shakeTime = this.shakeTime;
        view.shakeDuration = this.shakeDuration;
        view.shakeIntensity = this.shakeIntensity;

        if (!self._visualEntities) {
            Object.defineProperty(this, '_visualEntities', { value: [], writable: true, enumerable: false });
            Object.defineProperty(this, '_visualEntityMap', { value: new Map(), writable: true, enumerable: false });
            Object.defineProperty(this, '_visualSnakeMap', { value: new Map(), writable: true, enumerable: false });
        }
        const out = self._visualEntities;
        const entityMap = self._visualEntityMap;
        const snakeMap = self._visualSnakeMap;
        out.length = this.entities.length;
        for (let i = 0; i < this.entities.length; i++) {
            const e = this.entities[i];
            const old = this.previous.entities.get(e.id);
            if (!old) {
                out[i] = e;
                continue;
            }
            let entity = entityMap.get(e.id);
            if (!entity) {
                entity = {};
                entityMap.set(e.id, entity);
            }
            Object.assign(entity, e);
            entity.x = lerp(old.x, e.x);
            entity.y = lerp(old.y, e.y);
            if (Number.isFinite(e.tumbleAngle)) entity.tumbleAngle = lerp(old.tumbleAngle ?? 0, e.tumbleAngle);
            if (Number.isFinite(e.retreatTime)) entity.retreatTime = lerp(old.hawkRetreatTime ?? 0, e.retreatTime);
            if (e.snake) {
                let snake = snakeMap.get(e.id);
                if (!snake) {
                    snake = {};
                    snakeMap.set(e.id, snake);
                }
                Object.assign(snake, e.snake);
                snake.phaseAge = old.snakePhase === e.snake.phase ? lerp(old.snakePhaseAge ?? 0, e.snake.phaseAge ?? 0) : e.snake.phaseAge;
                snake.warningAge = lerp(old.snakeWarningAge ?? 0, e.snake.warningAge ?? 0);
                snake.age = lerp(old.snakeAge ?? 0, e.snake.age ?? 0);
                snake.retreatTime = lerp(old.retreatTime ?? 0, e.snake.retreatTime ?? 0);
                entity.snake = snake;
            } else {
                entity.snake = undefined;
            }
            out[i] = entity;
        }
        if (entityMap.size > this.entities.length) {
            for (const id of entityMap.keys()) {
                if (!this.previous.entities.has(id)) {
                    entityMap.delete(id);
                    snakeMap.delete(id);
                }
            }
        }
        view.entities = out;
        // 120Hz simulation vs 180/240Hz monitors: interpolate VFX as well
        // as obstacles, using reusable visual buffers (no per-frame allocation).
        if(!self._visualParticles){
            Object.defineProperty(this,'_visualParticles',{value:[],enumerable:false});
            Object.defineProperty(this,'_visualPopups',{value:[],enumerable:false});
        }
        const effects=self._visualParticles;
        effects.length=this.particles.length;
        for(let i=0;i<this.particles.length;i++){
            const src=this.particles[i],dst=effects[i]||{};
            // Clear optional tags before reusing this slot: an expired feather
            // must not turn the next leaf, chip or spark into another species.
            dst.feather=false;dst.chip=false;dst.splinter=false;
            dst.seed=false;dst.puff=false;dst.spark=false;dst.rotation=undefined;
            dst.waterImpact=false;dst.shieldShard=false;dst.snowDust=false;dst.delay=0;
            Object.assign(dst,src);
            dst.x=lerp(src.prevX??src.x,src.x);
            dst.y=lerp(src.prevY??src.y,src.y);
            if(Number.isFinite(src.rotation))
                dst.rotation=lerp(src.prevRotation??src.rotation,src.rotation);
            effects[i]=dst;
        }
        const labels=self._visualPopups;
        labels.length=this.popups.length;
        for(let i=0;i<this.popups.length;i++){
            const src=this.popups[i],dst=labels[i]||{};
            Object.assign(dst,src);
            dst.y=lerp(src.prevY??src.y,src.y);
            labels[i]=dst;
        }
        view.particles=effects;
        view.popups=labels;
        return view;
    }

    reset(mode = 'aventura') {
        this.random = this.randomOverride ?? seededRandom(this.seed ^ 0x9e3779b9);
        this.encounterRandom = this.randomOverride ?? seededRandom(this.seed);
        this.powerRandom = this.randomOverride ?? seededRandom(this.seed ^ 0x85ebca6b);
        this.surfaceWeather = createSurfaceWeather();
        this.chapterDiscoveries = [];
        this.chapterDiscovery = /** @type {any} */ (null);
        this.observationOpen = false;
        this.observedDetails = [];
        this.resumed = false;
        this.chapterEntry = false;
        this.routeHintShown = false;
        this.tutorial = /** @type {any} */ (null);
        this.won = false;
        this.impactContact = /** @type {any} */ (null);
        this.endCause = /** @type {any} */ (null);
        this.stageAge = 0;
        this.refuge = /** @type {any} */ (null);
        this.arrival = /** @type {any} */ (null);
        this.afterCountdown = 'playing';
        this.medal = false;
        this.scoreBreakdown = { passage: 0, fruit: 0, quiz: 0, route: 0 };
        this.routes = new Map();
        this.powerSchedule = { nextAny: 8, nextShield: 14, nextFeather: 24, nextPepper: 36 };
        this.mode = mode;
        this.state = 'menu';
        this.elapsed = 0;
        this.sceneTime = 0;
        this.distance = 0;
        this.score = 0;
        this.fruits = 0;
        this.carryingSeed = 0;
        this.dispersedSeeds = 0;
        this.quietCount = 0;
        this.correct = 0;
        this.shield = false;
        this.feather = 0;
        this.pepper = 0;
        this.invincible = 0;
        this.held = false;
        this.holdAge = 0;
        this.flapCooldown = 0;
        this.pendingTap = 0;
        this.stamina = 1;
        this.wing = 0;
        this.flapImpulse = 0;
        this.angle = 0;
        this.y = HEIGHT * .48;
        this.vy = 0;
        this.countdown = 2.4;
        this.entities = /** @type {any[]} */ ([]);
        this.particles = /** @type {any[]} */ ([]);
        this.popups = /** @type {any[]} */ ([]);
        this.collectPulse = 0;
        this.featherFade = 0;
        this.pepperFade = 0;
        this.nextSpawn = 1.5;
        this.sequence = 0;
        this.snakeSequence = 0;
        this.hawkSequence = 0;
        this.postHawkRecovery = false;
        this.foodSequence = 0;
        this.lastGap = 320;
        this.lastPattern = /** @type {any} */ (null);
        this.encounterHistory = [];
        this.question = /** @type {any} */ (null);
        this.questionPool = [];
        this.answerResult = /** @type {any} */ (null);
        this.quizPending = false;
        this.nextQuizAt = QUIZ_INTERVAL;
        this.reviewIds = [];
        this.reason = '';
        this.stage = 0;
        this.nextId = 1;
        this.hit = /** @type {any} */ (null);
        this.impactRemaining = 0;
        this.shakeTime = 0;
        this.shakeDuration = 0;
        this.shakeIntensity = 0;
        this.snapshot();
    }

    get x() { return 220 + (this.arrival?.offset || 0); }
    get speed() {
        const p = FLIGHT[this.mode];
        const gain = this.mode === 'aventura' ? challengeSpeedGain(this.elapsed) : Math.min(p.speedGain, this.elapsed * 0.45);
        const wind = physicsWind(this.distance, this.mode, this.tutorial);
        return (p.speed + gain) * (this.pepper > 0 ? 1.35 : 1) * (1 + wind * .06);
    }
    start(mode = 'aventura', reviewIds = [], seed = Math.floor(Math.random()*4294967296)) { this.seed=seed>>>0; this.reset(mode); this.reviewIds = [...reviewIds]; this.state = 'countdown'; }

    resumeChapter(value,reviewIds=[]){
        const checkpoint=normalizeCheckpoint(value);if(!checkpoint)return false;
        this.start('tranquilo',reviewIds,checkpoint.seed);
        for(const key of ['distance','elapsed','stage','sequence','snakeSequence','hawkSequence','foodSequence'])this[key]=checkpoint[key];
        this.sceneTime=this.elapsed;this.resumed=true;this.chapterEntry=true;this.postHawkRecovery=true;
        this.y=320;this.vy=0;this.nextSpawn=2.2;this.nextQuizAt=this.elapsed+QUIZ_INTERVAL;
        this.powerSchedule={nextAny:this.elapsed+8,nextShield:this.elapsed+14,nextFeather:this.elapsed+24,nextPepper:this.elapsed+36};
        advanceSurfaceWeather(this,0);this.snapshot();return true;
    }

    startTutorial() {
        this.start('tranquilo');this.tutorial=createTutorial(320);this.y=320;this.snapshot();
    }

    press() {
        if (!['playing', 'countdown'].includes(this.state) || this.held) return;
        this.held = true;
        this.holdAge = 0;
        if (this.state === 'countdown') return;
        if (this.flapCooldown <= 0) this.flap(true);
        else if (this.flapCooldown <= FLIGHT.inputBuffer) this.pendingTap = FLIGHT.inputBuffer;
    }

    cancelInput() { this.release(); this.pendingTap = 0; }

    release() { this.held = false; this.holdAge = 0; }

    flap(tap = false) {
        if (this.flapCooldown > 0) return;
        // Avoid repeating upward thrusts into the ceiling bounce loop under shield grace.
        if (this.invincible > 0 && !tap && this.y <= CONTACT.top + CONTACT.recoveryMargin + 4) return;
        // Every wingbeat restores upward velocity, including when tired or falling.
        // Fatigue softens sustained climbing while quick taps still expend stamina.
        this.vy = -(tap ? FLIGHT.tapLift : FLIGHT.holdLift + FLIGHT.staminaLift * this.stamina);
        if (tap) this.stamina = Math.max(.08, this.stamina - .03);
        this.flapCooldown = FLIGHT.flapInterval;
        this.pendingTap = 0;
        this.wing = 1;
        this.flapImpulse = 1.0;
        if (!this.reducedMotion && this.state === 'playing') {
            for(let i=0;i<3;i++) {
                const angle = Math.PI * 0.65 + (i - 1) * 0.25;
                this.particle({
                    x: this.x - 12 + (i - 1) * 8,
                    y: this.y + 16,
                    vx: -Math.cos(angle) * (50 + i * 20),
                    vy: Math.sin(angle) * (60 + i * 15),
                    life: .28, maxLife: .28,
                    color: '#e4f4d270',
                    puff: true,
                    size: 3 + i * 1.5
                });
            }
        }
        this.onEvent({type:'flap'});
    }

    triggerShake(intensity, duration) {
        if (this.reducedMotion) return;
        this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
        this.shakeDuration = Math.max(this.shakeDuration, duration);
        this.shakeTime = Math.max(this.shakeTime, duration);
    }

    pause() {
        if (!['playing', 'countdown','arrival'].includes(this.state)) return;
        this.beforePause = this.state;
        this.state = 'paused';
        this.cancelInput();
    }
    resume() { if (this.state === 'paused') { this.afterCountdown=this.beforePause==='arrival'?'arrival':this.beforePause==='countdown'?this.afterCountdown:'playing'; this.countdown = Math.max(1.5, this.beforePause === 'countdown' ? this.countdown : 0); this.state = 'countdown'; this.snapshot(); } }

    // Apply the existing power combination consistently to every score source.
    get scoreMultiplier() { return (this.feather > 0 ? 2 : 1) * (this.pepper > 0 ? 2 : 1); }

    addScore(value, multiplier = this.scoreMultiplier, source = 'passage') {
        this.score += value * multiplier;
        this.scoreBreakdown[source] += value * multiplier;
        this.onEvent({ type: 'points', value: value * multiplier });
        this.popups.push({x:this.x+28,y:this.y-30,prevY:this.y-30,
            text:`+${value*multiplier}`,gold:multiplier>=2,life:.85});
        if(this.popups.length>6){this.popups.copyWithin(0,1);this.popups.pop();}
    }

    power(kind) {
        if (kind === 'shield' && this.shield) { this.onEvent({type:'shield-kept'}); return; }
        const renewed=(kind==='feather' && this.feather>0) || (kind==='pepper' && this.pepper>0);
        if (kind === 'shield') this.shield = true;
        if (kind === 'feather') {this.feather = FEATHER_SECONDS;this.featherFade=0;}
        if (kind === 'pepper') {this.pepper = 6.0;this.triggerShake(5, 0.16);this.pepperFade=0;}
        this.onEvent({ type: kind, renewed });
        this.burst(this.x, this.y, kind==='pepper'?'#ff7b36':kind==='shield'?'#aedf8d':'#ffd76b',12);
    }

    recover(host, boundary) {
        // Keep the visual interpolation from drawing a rescue through solid wood.
        if (Number.isFinite(host?.top) && Number.isFinite(host?.bottom)) {
            this.y = (host.top + host.bottom) / 2;
            this.vy = 0;
        } else if (boundary) {
            this.y = boundary === 'top' ? CONTACT.top + CONTACT.recoveryMargin : CONTACT.bottom - CONTACT.recoveryMargin;
            this.vy = boundary === 'top' ? 120 : -180;
        } else {
            // Damp steep plunge/climb velocity after mid-air predator shield rebounds.
            this.vy = Math.max(-180, Math.min(180, this.vy * .45));
        }
        this.previous.y = this.y;
    }

    boundaryContact(side) {
        if (this.invincible > 0) { this.triggerShake(4, 0.14); for(const r of this.routes.values())r.failed=true; this.recover(null, side); return; }
        this.collide({kind:'boundary', side});
    }

    collide(entity, animal = false, host = entity) {
        if (this.state !== 'playing') return;
        const route=this.routes.get(host.route);if(route)route.failed=true;
        if(entity.kind==='boundary')for(const r of this.routes.values())r.failed=true;
        if(this.invincible>0){
            // Grace prevents repeated damage, not contact with solid wood.
            if(!animal && host.kind==='wood'){host.contacted=true;this.recover(host);}
            return;
        }
        const boundary = entity.kind === 'boundary' ? entity.side : null;
        this.hit = boundary ? null : {id:host.id, age:0,attackType:entity.kind==='snake'?host.snake?.attackType:undefined};
        let surfaceImpact=false;
        if (!animal && !boundary && host.kind === 'wood') {
            const top=host.hitSide==='top';
            const edge=top?host.top:host.bottom;
            const rect=host.hitRect;
            const left=rect?.x??host.x, right=left+(rect?.w??170);
            const wall=this.x<=(left+right)*.5?left:right;
            const surface=rect?(top?rect.y+rect.h:rect.y):edge;
            const sideImpact=rect&&Math.abs(this.x-wall)<Math.abs(this.y-surface);
            const nx=sideImpact?(wall===left?-1:1):0, ny=sideImpact?0:top?1:-1;
            const x=sideImpact?wall:Math.max(left,Math.min(right,this.x));
            const y=sideImpact?Math.max(rect.y,Math.min(rect.y+rect.h,this.y)):surface;
            const snowyContact=!this.reducedMotion&&(this.surfaceWeather?.snow??0)>=1/15&&
                (host.hitPart==='living-branch'||Math.abs(this.y-edge)<45);
            const wetContact=!this.reducedMotion&&(this.surfaceWeather?.wet??0)>.25;
            surfaceImpact=snowyContact||wetContact;
            if(snowyContact)this.snowImpact(x,y,nx,ny);
            else if(wetContact)this.waterImpact(x,y,nx,ny);
            this.hit.side = host.hitSide;
            if (host.fragileSide === host.hitSide && host.fragileSide) {
                host.broken = true;
                host.brokenSide = host.hitSide;
                host.breakFx = { age: 0 };
                if (!this.reducedMotion) this.woodBurst(x,y,nx,ny);
            }
        }
        if (this.shield) {
            this.shield = false;
            this.invincible = CONTACT.grace;
            if (host.kind === 'wood') host.contacted = true;
            if (animal) {
                entity.phase = 'retreat';
                entity.retreat = true;
                entity.retreatTime = 0;
                entity.harmless = true;
                entity.retreatY = entity.y < this.y ? -180 : 180;
                if (entity.kind === 'hawk') {
                    entity.dazed = true;
                    entity.tumbleAngle = 0;
                    entity.spin = 13.5;
                    entity.fallVy = -170;
                    this.featherBurst(['#4a2c17', '#6b4122', '#9c663b', '#fffaf0'], 20);
                } else {
                    entity.dazed = true;
                    this.leafBurst(this.x, host.bottom || this.y, 10);
                }
            } else if (!boundary) {
                // Only the dry protruding branch breaks; living trunks remain intact.
                if (entity.hitPart === 'dry-branch') {
                    entity.dryBranchBroken = true;
                    if(!this.reducedMotion)this.woodBurst(host.hitRect?.x??this.x,host.hitRect?.y??this.y,-1,0);
                    if(!surfaceImpact)this.leafBurst(this.x,host.bottom||this.y,8);
                } else if (!host.broken&&!surfaceImpact) {
                    this.burst(this.x, this.y, '#9aba67', 8);
                    this.leafBurst(this.x, entity.hitSide === 'top' ? host.top : host.bottom, 10);
                }
            }
            if(!this.reducedMotion){this.shieldBreak();this.triggerShake(7,.18);this.hitstopRemaining=.04;}
            this.featherBurst(['#d6edb0','#7ead5a','#e9f4ca'],12);
            this.recover(host, boundary);
            this.onEvent({ type: 'shield-break', animal, boundary });
        } else {
            const reason = boundary ? (boundary === 'top' ? 'Você voou acima da copa. Solte para descer.' : 'Você chegou ao chão da floresta. Uma batida de asas ajuda!')
                : animal ? (entity.kind === 'hawk' ? 'Um gavião cruzou seu caminho.' : 'Você encostou na cobra.') : 'Você esbarrou na madeira.';
            this.endCause=boundary || (animal ? (entity.kind==='hawk'?'hawk':'snake') : 'wood');
            if(!animal&&!boundary && (!host.broken || host.brokenSide!==host.hitSide)){
                const solids=this.woodRects(host);
                this.impactContact={...(host.hitRect??solids.reduce((a,b)=>Math.abs(b.y-this.y)<Math.abs(a.y-this.y)?b:a,solids[0]))};
            }
            this.triggerShake(14, 0.35);
            this.end(false, reason, true);
        }
    }

    end(won, reason, collision = false) {
        if (['ended','impact'].includes(this.state)) return;
        this.impactRemaining = collision && !this.reducedMotion ? ACTION_TIMINGS.parrotImpact : 0;
        this.state = this.impactRemaining > 0 ? 'impact' : 'ended';
        if(collision) this.featherBurst(['#48965b','#7db852','#3c8b91','#d7b85b'],18);
        this.won = won;
        if (won && !this.medal) { this.medal = true; this.onEvent({type:'medal'}); }
        this.reason = reason;
        this.cancelInput();
        this.onEvent({ type: won ? 'win' : 'lose' });
    }

    answer(value) {
        if (this.state !== 'quiz' || this.answerResult !== null || this.observationOpen) return;
        const right = value === this.question.answer;
        this.answerResult = right;
        if (right) { this.correct++; this.addScore(2, this.quizMultiplier, 'quiz'); }
        this.onEvent({ type: right ? 'correct' : 'incorrect', questionId:this.question.id });
        this.reviewIds = this.reviewIds.filter(id=>id!==this.question.id);
        if (!right) this.reviewIds.push(this.question.id);
    }

    continueQuiz() {
        if (this.state !== 'quiz' || this.answerResult === null || this.observationOpen) return;
        this.nextQuizAt = this.elapsed + QUIZ_INTERVAL;
        if (!this.answerResult && this.mode !== 'tranquilo') { this.endCause='quiz'; this.end(false, 'Esta resposta não estava correta. Vamos aprender e tentar de novo?'); }
        else { this.state = 'countdown'; this.countdown = 1.5; this.cancelInput(); this.snapshot(); }
    }

    collect(entity) {
        if(this.state!=='playing' || entity.collected)return;
        entity.collected = true;
        if (entity.kind !== 'fruit') return this.power(entity.kind);
        const multiplier = this.scoreMultiplier;
        if(activeProbe)activeProbe.event('fruit:collect',{gameSeconds:Math.round(this.elapsed*100)/100,stage:this.stage,variety:entity.variety});
        this.fruits++;
        this.carryingSeed = Math.min(3, this.carryingSeed + 1);
        this.addScore(3, multiplier, 'fruit');
        const route=this.routes.get(entity.route);
        if(route && !route.failed && !route.awarded) {
            route.collected++;
            if(route.collected===route.total) {
                route.awarded=true;
                const bonus=route.optional?POWER_BALANCE.optionalRouteBonus:POWER_BALANCE.routeBonus;
                this.addScore(bonus,multiplier,'route');
                this.onEvent({type:'route-complete',points:bonus*multiplier});
            }
        }
        this.onEvent({ type: 'fruit', fruit: FOODS[entity.variety ?? 0].id });
        this.collectPulse=ACTION_TIMINGS.fruitReaction;
        this.fruitBurst(entity.x, entity.y, entity.variety ?? 0, multiplier);
        this.quizPending = true; // One pending discovery, regardless of fruit count.
    }

    get quizDue() { return this.quizPending && this.elapsed >= this.nextQuizAt; }

    maybeOpenQuiz() {
        if (this.state !== 'playing' || !this.quizDue || this.refuge) return false;
        // Drain existing encounters before the pause; nothing dangerous remains ahead.
        const danger = hasApproachingDanger(this.entities, this.x);
        if (danger || this.y < 120 || this.y > HEIGHT - 120 || Math.abs(this.vy) > 160) return false;
        if (!this.questionPool.length) this.questionPool = QUESTIONS.map((_,i)=>i);
        const review = this.questionPool.find(i=>this.reviewIds.includes(QUESTIONS[i].id));
        const themed=this.questionPool.filter(i=>QUESTIONS[i].chapters.includes(this.stage));
        const candidates=themed.length?themed:this.questionPool;
        const index=review===undefined?this.questionPool.indexOf(candidates[Math.floor(this.random()*candidates.length)]):this.questionPool.indexOf(review);
        this.question = QUESTIONS[this.questionPool.splice(index,1)[0]];
        // Capture the power at the actual discovery, then freeze it with the flight.
        this.quizMultiplier = this.scoreMultiplier;
        this.quizPending = false;
        this.answerResult = null;
        this.state = 'quiz';
        this.cancelInput();
        this.nextSpawn = Math.max(this.nextSpawn, 1.5);
        this.chapterDiscovery=this.chapterDiscoveries.includes(this.stage)?null:CHAPTER_DISCOVERIES[this.stage];
        if(this.chapterDiscovery){this.chapterDiscoveries.push(this.stage);this.onEvent({type:'chapter-discovery',stage:this.stage});}
        return true;
    }

    openObservation(){
        if(this.state!=='quiz'||this.observationOpen||this.answerResult!==null)return false;
        this.observationOpen=true;this.cancelInput();return true;
    }
    observeDetail(id){
        if(this.state!=='quiz'||!this.observationOpen||!Object.hasOwn(OBSERVATION_DETAILS,id))return false;
        if(!this.observedDetails.includes(id)){
            this.observedDetails.push(id);this.onEvent({type:'observation',detail:id,stage:this.stage});
        }
        return true;
    }
    closeObservation(){
        if(!this.observationOpen)return false;
        this.observationOpen=false;return true;
    }

    fruitBurst(x, y, variety, multiplier = 1) { return spawnFruitBurst(this, x, y, variety, multiplier); }
    burst(x, y, color, count) { return spawnBurst(this, x, y, color, count); }
    leafBurst(x, y, count = 10) { return spawnLeafBurst(this, x, y, count); }
    featherBurst(colors, count) { return spawnFeatherBurst(this, colors, count); }
    particle(p) { return pushParticle(this, p); }
    shieldBreak() { return spawnShieldBreak(this); }
    woodBurst(x,y,nx=-1,ny=0) { return spawnWoodBurst(this,x,y,nx,ny); }
    snowImpact(x,y,nx,ny) { return spawnSnowImpact(this,x,y,nx,ny); }
    waterImpact(x,y,nx,ny) { return spawnWaterImpact(this,x,y,nx,ny); }
    advanceEffects(dt) { return advanceGameEffects(this, dt); }

    woodRects(entity) {
        const self = /** @type {any} */ (this);
        if(!self._woodRectsBuffer)Object.defineProperty(this,'_woodRectsBuffer',{value:[],writable:true,enumerable:false});
        return livingWoodRects(entity,HEIGHT,self._woodRectsBuffer);
    }

    snakeRects(entity) {
        if (!entity.snake || entity.snake.retreat) return [];
        const head=snakeA2HeadRect(entity,this.reducedMotion);
        return head?[head,...snakeA2CollisionRects(entity,this.reducedMotion)]:[];
    }

    spawn() {
        const n = this.sequence++;
        const profile=FLIGHT[this.mode];
        const challenge=this.mode==='aventura'?challengeAt(this.elapsed):null;
        const soloHawk = !this.chapterEntry && this.elapsed > profile.hawkAt && n % (challenge?.hawkEvery??3) === 1;
        // Reserve the first encounters: finish the preceding wood before a
        // solo hawk, and let that hawk leave before presenting another trunk.
        let waitingForSolo = false;
        let woodAhead = false;
        const px = this.x;
        for (let i = 0; i < this.entities.length; i++) {
            const e = this.entities[i];
            if (!waitingForSolo && e.kind === 'hawk' && e.solo && !e.harmless && e.x > px - 100) waitingForSolo = true;
            if (!woodAhead && e.kind === 'wood' && e.x + 85 > px - 40) woodAhead = true;
            if (waitingForSolo && woodAhead) break;
        }
        if (waitingForSolo || (soloHawk && woodAhead)) {
            this.sequence--; this.nextSpawn = .4; return;
        }
        if (!this.chapterEntry && n > 0 && n % (challenge?.quietEvery??6) === (challenge?.quietEvery??6)-1) {
            this.quietCount++;
            if (this.stage >= 1 && this.quietCount % 2 === 1) {
                const self = /** @type {any} */ (this);
                const clearingX = Math.max(this.width, self.viewWidth || this.width) + 40;
                this.entities.push({
                    id: this.nextId++,
                    kind: 'clearing',
                    x: clearingX,
                    y: HEIGHT - 54,
                    width: 190,
                    seeded: false,
                    sproutProgress: 0
                });
            }
            this.nextSpawn = 2.8;
            this.onEvent({ type: 'quiet' });
            return;
        }
        const self = /** @type {any} */ (this);
        const spawnWidth = Math.max(this.width, self.viewWidth || this.width);
        const margin = self.viewWidth ? 180 : 80;
        const x = spawnWidth + margin;
        // The widest pickup glow reaches 42 units before scaling. Leave
        // room for its pulse and first simulation step without visual shake drift.
        const pickupEntryX = spawnWidth + 56;
        const travel = (x - this.x) / this.speed;
        const plan=planEncounter({sequence:n,elapsed:this.elapsed,lastCenter:this.lastGap,lastPattern:this.lastPattern,profile,speed:this.speed,stage:this.stage,random:this.encounterRandom,recentPatterns:this.encounterHistory.map(e=>e.pattern)});
        const recovery=!soloHawk&&this.postHawkRecovery;
        if(recovery){
            // A marked predator can send the player to either edge of the sky.
            // Offer one central, wide passage before resuming narrow hazards.
            plan.center=this.mode==='tranquilo'?280:320;plan.gap=Math.max(plan.gap,340);
            plan.fruits=[{x:15,y:plan.center}];plan.optional=false;plan.variant='plain';
            this.postHawkRecovery=false;this.chapterEntry=false;
        }
        const prevCenter = this.lastGap;
        let {gap,center}=plan;
        if(this.stage===2)plan.interval+=.15;
        if(this.stage===3)plan.interval+=.1;
        this.lastPattern = plan.id;
        this.encounterHistory.push({sequence:n,pattern:soloHawk?'hawk':plan.id,center,gap,elapsed:this.elapsed});
        if(this.encounterHistory.length>12){this.encounterHistory.copyWithin(0,1);this.encounterHistory.pop();}
        const hawkAlone = soloHawk;
        let hasSnake = false, encounterGap = gap;
        if (hawkAlone) {
            this.postHawkRecovery=true;
            const lane=Math.max(160,Math.min(480,this.y+(this.encounterRandom()-.5)*70));
            // Each encounter alternates a complete curved attack. The target
            // is marked once during warning; it never homes during the charge.
            const attackKind=attackAt(HAWK_ATTACK_ORDER,this.hawkSequence++,this.seed,0x51f15e);
            const dive=attackKind==='mergulho',ascent=attackKind==='rasante';
            const y=ascent?535:105;
            this.entities.push({ id:this.nextId++,kind:'hawk',solo:true,x,y,startX:x,
                targetX:this.x-60,startY:y,targetY:lane,
                warning:Math.max(profile.warning,travel*.25),phase:'warning',
                age:0,dive,ascent,attackKind,attackX:this.x,targetLocked:false,gentle:this.mode==='tranquilo',lockWarning:this.mode==='tranquilo'?1.5:1.1,boost:challenge?.hawkBoost??50 });
        } else {
            const variants = ['plain', 'branch', 'plain'];
            const variant = plan.variant ?? (this.stage===1 && n%2===0?'branch':this.elapsed > 17 ? variants[n % variants.length] : 'plain');
            hasSnake=!recovery&&this.elapsed>profile.snakeAt&&(n%2===0||variant==='branch');
            const attackType=hasSnake?attackAt(SNAKE_ATTACK_ORDER,this.snakeSequence,this.seed,0xa271):null;
            const gentle=this.mode==='tranquilo';
            encounterGap=gap+(hasSnake?Math.max(profile.snakeClearance??180,snakeAttack({attackType}).clearance):0);
            // Widen below the planned safe flight line. Gently guide center up
            // within the per-obstacle shift limit so snakes appear reliably in Tranquilo.
            if(hasSnake && center-85+encounterGap>HEIGHT-35){
                const maxSnakeCenter=HEIGHT-35-encounterGap+85;
                const minReachable=Math.max(200,prevCenter-55);
                if(minReachable<=maxSnakeCenter){
                    center=Math.min(center,Math.max(minReachable,maxSnakeCenter));
                }else{
                    hasSnake=false;encounterGap=gap;
                    center=minReachable;
                }
            }
            const top=hasSnake?center-85:center-gap/2;
            const bottom=top+encounterGap;
            if(hasSnake)this.snakeSequence++;
            this.encounterHistory.at(-1).center=center;
            this.encounterHistory.at(-1).gap=encounterGap;
            const wood = { id: this.nextId++, kind: 'wood', x, y: 0, top, bottom, variant, recovery, scored: false, route:n, encounter:plan.id };
            if (this.stage >= 1 && !hasSnake && variant === 'plain') {
                wood.fragileSide = Math.floor(n / 2) % 2 ? 'top' : 'bottom';
                wood.fragileKind = Math.floor(n / 4) % 2 ? 'hollow' : 'rot';
            }
            if (!hasSnake && variant === 'plain' && n % 3 !== 0) {
                wood.decorSide = wood.fragileSide === 'bottom' ? 'top' : 'bottom';
                wood.decorKind = Math.floor(n / 3) % 2 ? 'moss' : 'vine';
            }
            if (hasSnake) {
                wood.snake = {kind:'snake',branch:variant==='branch',phase:'watching',retreat:false,attackType,gentle};
                if(activeProbe)activeProbe.event('snake:spawn',{
                    gameSeconds:Math.round(this.elapsed*100)/100,id:wood.id,positionX:Math.round(x),
                    branch:variant==='branch'});
            }
            this.entities.push(wood);
        }
        this.lastGap = center;
        const fruits=hawkAlone?[{x:15,y:center}]:plan.fruits;
        self._nearbySnakesBuffer ??= [];
        const nearbySnakes = self._nearbySnakesBuffer;
        nearbySnakes.length = 0;
        for (let i = 0; i < this.entities.length; i++) {
            const ent = this.entities[i];
            if (ent.kind === 'wood' && ent.snake) nearbySnakes.push(ent);
        }
        const placedFruits=[];
        const corridorTop = (hasSnake?center-85:center-gap/2) + 55;
        const corridorBottom = (hasSnake?center-85:center-gap/2) + encounterGap - (hasSnake ? 218 : 55);
        for(let fIdx=0; fIdx<fruits.length; fIdx++) {
            const point = fruits[fIdx];
            let fy = point.y, fx=Math.max(pickupEntryX,x+point.x);
            if (hasSnake) {
                // Center the entire fruit route directly in the clear flight corridor above the snake
                const corridorCenter = (corridorTop + corridorBottom) / 2;
                fy = corridorCenter + (point.y - center) * 0.35;
                fy = Math.max(corridorTop, Math.min(fy, corridorBottom));
            }
            for (let sIdx = 0; sIdx < nearbySnakes.length; sIdx++) {
                const s = nearbySnakes[sIdx];
                if (Math.abs(fx - (s.x + 29)) < 110) {
                    const safeLimit = Math.min(corridorBottom, s.bottom - 218);
                    if (fy > safeLimit) fy = safeLimit;
                    fy = Math.max(corridorTop, fy);
                }
            }
            let lacksClearance = false;
            for (let sIdx = 0; sIdx < nearbySnakes.length; sIdx++) {
                if (!snakeA2FruitHasClearance(nearbySnakes[sIdx], fx, fy)) {
                    lacksClearance = true;
                    break;
                }
            }
            if (lacksClearance) {
                const probe=activeProbe,placeAt=probe?probe.begin('snake.placeFruit'):0;
                const placed = placeA2Fruit(nearbySnakes,fx,fy,corridorTop,corridorBottom,placedFruits,pickupEntryX);
                if(probe)probe.end('snake.placeFruit',placeAt,{nearbySnakes:nearbySnakes.length});
                if (!placed) continue;
                fx=placed.x;fy=placed.y;
            }
            placedFruits.push({x:fx,y:fy});
            this.entities.push({ id: this.nextId++, kind:'fruit', x:fx, y:fy,
                variety:this.foodSequence++%FOODS.length, route:n, optional:!hawkAlone&&plan.optional });
        }
        if(placedFruits.length>1){
            this.routes.set(n,{total:placedFruits.length,collected:0,awarded:false,failed:false,optional:!hawkAlone&&plan.optional});
            if(plan.optional&&!this.routeHintShown){this.routeHintShown=true;this.onEvent({type:'route-offer',points:POWER_BALANCE.optionalRouteBonus});}
        }
        const firstFruit = placedFruits[0];
        const kind=hawkAlone||!firstFruit?null:offerPower({elapsed:this.elapsed,shield:this.shield,feather:this.feather,pepper:this.pepper,entities:this.entities,schedule:this.powerSchedule,opportunity:placedFruits.length>1,random:this.powerRandom});
        // Powers normally lead the fruit route. If that slot is already on
        // screen, put the power behind the route with the same separation.
        if(kind){
            let leftmost=firstFruit, rightmost=firstFruit;
            for(const fruit of placedFruits){
                if(fruit.x<leftmost.x)leftmost=fruit;
                if(fruit.x>rightmost.x)rightmost=fruit;
            }
            const leading=leftmost.x-125>=pickupEntryX;
            const anchor=leading?leftmost:rightmost;
            this.entities.push({id:this.nextId++,kind,x:anchor.x+(leading?-125:125),y:anchor.y});
        }
        this.nextSpawn = plan.interval;
    }

    advanceJourney(dt) {
        if(this.distance<journeyLength(this.mode))return;
        const danger=hasApproachingDanger(this.entities, this.x);
        if(danger || (this.quizDue&&!this.refuge))return;
        const self = /** @type {any} */ (this);
        if(!this.refuge){this.refuge={x:Math.max(this.width,self.viewWidth||this.width)+220,y:320};this.onEvent({type:'refuge'});}
        this.refuge.x=Math.max(330,this.refuge.x-this.speed*dt);
        if(this.refuge.x<=330 && Math.abs(this.y-this.refuge.y)<=60) {
            this.state='arrival';this.arrival={age:0,offset:0,fromY:this.y};this.cancelInput();this.snapshot();
        }
    }

    _getPlayerBody(pose) {
        const self = /** @type {any} */ (this);
        const px = this.x, py = this.y, pa = this.angle;
        if (!self._cachedPlayerBody || self._cachedPX !== px || self._cachedPY !== py || self._cachedPA !== pa) {
            self._cachedPX = px; self._cachedPY = py; self._cachedPA = pa;
            pose.x = px; pose.y = py; pose.angle = pa;
            self._cachedPlayerBody = playerShapes(px, py, pa, pose, self._playerShapesBuffer);
        }
        return self._cachedPlayerBody;
    }

    tick(dt) {
        this.snapshot();
        if(this.state==='playing'||this.state==='arrival'||this.state==='impact')this.sceneTime+=dt;
        if(this.state==='arrival') {
            const before=this.arrival.age;
            this.arrival.age=this.reducedMotion?ARRIVAL_SECONDS:Math.min(ARRIVAL_SECONDS,before+dt);
            const t=this.arrival.age/ARRIVAL_SECONDS, ease=t*t*(3-2*t);
            this.arrival.offset=110*ease;this.y=this.arrival.fromY+(320-this.arrival.fromY)*ease;
            this.angle=0;this.advanceEffects(dt);
            if(!this.reducedMotion&&before<ARRIVAL_SECONDS*.8&&t>=.8)this.onEvent({type:'flock-greeting'});
            if(t>=1)this.end(true,'Você chegou ao abrigo e reencontrou o bando!');
            return;
        }
        if(this.state==='impact') {
            // Fatal damage freezes all flight physics and score. Only harmless
            // particles/stars animate until the result dialog becomes visible.
            this.advanceEffects(dt);
            this.impactRemaining=Math.max(0,this.impactRemaining-dt);
            if(this.impactRemaining<=1e-10 || this.reducedMotion){
                this.impactRemaining=0;
                this.state='ended';
            }
            return;
        }
        if (this.state === 'countdown') {
            this.countdown -= dt;
            if (this.countdown <= 1e-10) {
                this.state = this.afterCountdown;
                // A fresh held command starts immediately; old cooldown must not delay resume.
                if (this.held && this.state==='playing') { this.flapCooldown = 0; this.flap(true); }
            }
            return;
        }
        if (this.state !== 'playing') return;
        this.elapsed += dt;
        advanceSurfaceWeather(this,dt);
        const speed = this.speed;
        if(!this.tutorial)this.distance = Math.min(journeyLength(this.mode),this.distance+speed*dt);
        const nextStage=journeyStage(this.distance,this.mode);
        if(nextStage!==this.stage){this.stage=nextStage;this.stageAge=0;this.onEvent({type:'stage',stage:this.stage,message:JOURNEY[this.stage].message});}
        this.stageAge+=dt;
        const previousFeather=this.feather;
        this.feather = Math.max(0, this.feather - dt);
        if(previousFeather>0 && this.feather===0){this.featherFade=ACTION_TIMINGS.featherFade;this.onEvent({type:'feather-end'});}
        const previousPepper=this.pepper;
        this.pepper=Math.max(0,this.pepper-dt);
        if(!this.reducedMotion&&this.pepper>0&&Math.floor(this.pepper*18)!==Math.floor(previousPepper*18)){
            this.particle({x:this.x-26,y:this.y+6+(this.pepper*73%12-6),vx:-130,vy:(this.pepper*41%30-15),life:.26,maxLife:.26,color:Math.floor(this.pepper*18)%2?'#ff7034':'#ffd269',spark:true,size:2.6});
        }
        if(previousPepper>0 && this.pepper===0){this.pepperFade=ACTION_TIMINGS.pepperFade;this.onEvent({type:'pepper-end'});}
        this.invincible = Math.max(0, this.invincible - dt);
        this.flapCooldown = Math.max(0, this.flapCooldown - dt);
        this.wing = Math.max(0, this.wing - dt * 4);
        this.stamina = Math.max(.08, Math.min(1, this.stamina + (this.held ? -.44 : .65) * dt));
        if (this.pendingTap > 0 && this.flapCooldown === 0) this.flap(true);
        this.pendingTap = Math.max(0, this.pendingTap - dt);
        if (this.held) { this.holdAge += dt; this.flap(); }
        const gust = flightGust(this.distance,this.mode,this.tutorial);
        const gustAcceleration = gust * (this.mode==='tranquilo'?28:36);
        this.vy = Math.min(FLIGHT.fallLimit, this.vy + (FLIGHT.gravity + gustAcceleration) * dt);
        this.y += this.vy * dt;
        const targetAngle = Math.max(-.23, Math.min(.28, this.vy / 750));
        this.angle += (targetAngle - this.angle) * (1 - Math.exp(-8 * dt));
        if(this.tutorial){
            this.y=Math.max(CONTACT.top+36,Math.min(CONTACT.bottom-36,this.y));
            if(advanceTutorial(this.tutorial,this,dt)){
                if(this.tutorial.step!==2)this.cancelInput();
                this.y=320;this.vy=0;this.snapshot();
                this.onEvent({type:'tutorial-step'});
                if(this.tutorial.done){this.state='trained';this.onEvent({type:'tutorial-complete'});}
            }
            this.advanceEffects(dt);return;
        }
        const self = /** @type {any} */ (this);
        if(!self._playerShapesBuffer){
            Object.defineProperty(this,'_playerShapesBuffer',{value:[],writable:true,enumerable:false});
            Object.defineProperty(this,'_hawkShapesBuffer',{value:[],writable:true,enumerable:false});
            Object.defineProperty(this,'_poseScratch',{value:{time:0,wing:0,flapImpulse:0,reduced:false,x:0,y:0,angle:0},writable:true,enumerable:false});
        }
        const boundaryX=this.x,boundaryY=this.y,boundaryAngle=this.angle;
        const pose=self._poseScratch;
        pose.time=this.sceneTime;pose.wing=this.wing;pose.flapImpulse=this.flapImpulse;pose.reduced=this.reducedMotion;
        pose.x=boundaryX;pose.y=boundaryY;pose.angle=boundaryAngle;
        const boundaryBody=playerShapes(boundaryX,boundaryY,boundaryAngle,pose,self._playerShapesBuffer);
        let bodyTop=Infinity,bodyBottom=-Infinity;
        for(let i=0;i<boundaryBody.length;i++){
            const polygon=boundaryBody[i];
            for(let j=0;j<polygon.length;j++){
                const py=polygon[j].y;
                if(py<bodyTop)bodyTop=py;
                if(py>bodyBottom)bodyBottom=py;
            }
        }
        if (bodyTop<CONTACT.top || bodyBottom>CONTACT.bottom) {
            this.boundaryContact(bodyTop<CONTACT.top?'top':'bottom');
            if (this.state !== 'playing') return;
        }
        this.nextSpawn -= dt;
        if (this.nextSpawn <= 0 && !this.quizDue && this.distance<journeyLength(this.mode)) {
            const probe=activeProbe,spawnAt=probe?probe.begin('engine.spawn'):0;
            this.spawn();
            if(probe)probe.end('engine.spawn',spawnAt);
        }

        // Lazy evaluation of player collision polygons, automatically invalidated if recover() repositions the bird.
        self._cachedPX = boundaryX; self._cachedPY = boundaryY; self._cachedPA = boundaryAngle;
        self._cachedPlayerBody = boundaryBody;

        for (let i = 0; i < this.entities.length; i++) {
            const e = this.entities[i];
            if (this.state !== 'playing') break;
            const px = this.x;
            if (e.kind === 'hawk') {
                advanceHawk(e,dt,speed,px,this.y);
                if (e.phase !== 'warning' && !e.harmless && Math.abs(e.x-px)<180 && Math.abs(e.y-this.y)<140 && shapesIntersect(this._getPlayerBody(pose),hawkShapes(e,this.sceneTime,this.reducedMotion,self._hawkShapesBuffer))) this.collide(e, true);
                continue;
            }
            e.x -= speed * dt;
            if (e.kind === 'wood') {
                advanceSnake(e,dt,px,speed);
                if (e.snake && !e.snake.retreat && Math.abs(e.x-px)<230) {
                    const player=this._getPlayerBody(pose);
                    const hit=snakeA2HitsPlayer(e,player,this.reducedMotion);
                    if(hit)this.collide(e.snake,true,e);
                }
                // Broad-phase horizontal check: livingWoodRects span at most [e.x - 73, e.x + 108]
                // while player beak/head shapes extend through px + 46.8.
                if (e.x + 115 >= px - 32 && e.x - 80 <= px + 50) {
                    if (!e.grazed && !this.reducedMotion && this.state === 'playing') {
                        if (Math.abs(this.y - e.top) < 60 || Math.abs(this.y - e.bottom) < 60) {
                            e.grazed = true;
                            this.leafBurst(this.x, this.y > (e.top + e.bottom)/2 ? e.bottom : e.top, 3);
                        }
                    }
                    const pBody = this._getPlayerBody(pose);
                    const rects = this.woodRects(e);
                    let woodHit = null;
                    for (let ri = 0; ri < rects.length; ri++) {
                        if (shapesHitRect(pBody, rects[ri])) {
                            woodHit = rects[ri];
                            break;
                        }
                    }
                    if (woodHit) { e.hitRect=woodHit; e.hitPart = woodHit.part; e.hitSide = woodHit.y >= e.bottom ? 'bottom' : 'top'; this.collide(e); }
                }
                if (this.state !== 'playing') break;
                if (!e.scored && e.x + 85 < px - 20) { e.scored = true; if (!e.broken && !e.contacted) this.addScore(1); }
            } else if (e.kind === 'clearing') {
                if (e.seeded) {
                    if (e.dropTimer > 0) {
                        e.dropTimer = Math.max(0, e.dropTimer - dt);
                    }
                    if (e.dropTimer <= 0) {
                        if (e.burstPending) {
                            e.burstPending = false;
                            if (!this.reducedMotion) this.burst(e.x + e.width * 0.5, e.y - 6, '#9ed96f', 8);
                        }
                        if (e.sproutProgress < 1) {
                            e.sproutProgress = Math.min(1, e.sproutProgress + dt * 1.1);
                        }
                    }
                } else if (this.carryingSeed > 0 && e.x <= px + 24 && e.x + e.width >= px - 24) {
                    e.seeded = true;
                    e.dropTimer = this.reducedMotion ? 0 : Math.max(0.18, Math.min(0.6, (e.y - this.y) / 760));
                    e.burstPending = !this.reducedMotion;
                    this.carryingSeed--;
                    this.dispersedSeeds++;
                    this.addScore(2, this.scoreMultiplier, 'route');
                    this.onEvent({ type: 'seed-dispersed', total: this.dispersedSeeds, carrying: this.carryingSeed });
                    if (!this.reducedMotion) {
                        this.particle({
                            x: px, y: this.y + 12,
                            vx: -speed * 0.15, vy: 85,
                            life: Math.max(0.45, e.dropTimer + 0.15), maxLife: Math.max(0.45, e.dropTimer + 0.15),
                            color: '#c87a32', spark: true, seed: true, size: 7,
                            rotation: 0, spin: 5
                        });
                    }
                }
            } else if (!e.collected && Math.abs(e.x-px)<100 && Math.abs(e.y-this.y)<90 && pickupHitsPlayer(e,this._getPlayerBody(pose),this.elapsed,this.reducedMotion)) this.collect(e);
        }
        const minBound = (self.viewLeft !== undefined ? self.viewLeft : 0) - 260;
        const maxBound = Math.max(this.width, self.viewWidth || this.width) + 800;
        let deadEntities=false;
        for(let i=0;i<this.entities.length;i++){
            const e=this.entities[i];
            if(!(e.x > minBound && e.x < maxBound && !e.collected && !e.finished)){deadEntities=true;break;}
        }
        if (deadEntities) {
            let write=0;
            for(let read=0;read<this.entities.length;read++){
                const e=this.entities[read];
                if(e.x > minBound && e.x < maxBound && !e.collected && !e.finished){
                    if(write!==read)this.entities[write]=e;
                    write++;
                }
            }
            this.entities.length=write;
        }
        if ((deadEntities || this.entities.length === 0) && this.routes.size > 0) {
            for (const id of this.routes.keys()) {
                let hasFruit = false;
                for (let k = 0; k < this.entities.length; k++) {
                    const ent = this.entities[k];
                    if (ent.kind === 'fruit' && ent.route === id) {
                        hasFruit = true;
                        break;
                    }
                }
                if (!hasFruit) this.routes.delete(id);
            }
        }
        this.advanceEffects(dt);
        this.maybeOpenQuiz();
        if(this.state==='playing')this.advanceJourney(dt);
    }
}
