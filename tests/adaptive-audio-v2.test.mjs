import test from 'node:test';
import assert from 'node:assert/strict';
import {ForestAudio} from '../Chaua-Educa-main/js/audio.mjs';

function makeFakeContext() {
    const oscillators = [];
    const ctx = {
        sampleRate: 48000,
        currentTime: 1,
        state: 'running',
        bufferCalls: 0,
        oscillators,
        destination: {}
    };
    const param = (initial = 0) => ({
        value: initial,
        setValueAtTime(v) { this.value = v; },
        setTargetAtTime(v) { this.value = v; },
        cancelScheduledValues() {},
        linearRampToValueAtTime(v) { this.value = v; },
        exponentialRampToValueAtTime(v) { this.value = v; }
    });
    const node = () => {
        const n = {
            type: '',
            gain: param(0),
            frequency: param(0),
            Q: param(0),
            connect(next) { return next; },
            disconnect() {},
            start() {},
            stop() {}
        };
        return n;
    };
    ctx.createGain = node;
    ctx.createBiquadFilter = node;
    ctx.createBufferSource = node;
    ctx.createBuffer = (_ch, len) => {
        ctx.bufferCalls++;
        return {getChannelData: () => new Float32Array(len)};
    };
    ctx.createOscillator = () => {
        const o = node();
        oscillators.push(o);
        return o;
    };
    ctx.suspend = () => Promise.resolve();
    ctx.resume = () => Promise.resolve();
    return ctx;
}

function makeAudio() {
    const ctx = makeFakeContext();
    const audio = new ForestAudio(() => ctx, async () => ({ok: false}));
    audio.setEnabled(true);
    audio.ensure();
    return {audio, ctx};
}

test('rain bandpass layer reuses the single wind buffer and silences immediately on pause', () => {
    const {audio, ctx} = makeAudio();
    assert.equal(ctx.bufferCalls, 1, 'must reuse single wind buffer with no extra procedural AudioBuffer');
    assert.ok(audio.rainFilter && audio.rainGain);
    assert.equal(audio.rainFilter.type, 'bandpass');

    audio.update('playing', true, 10, 1, 0.85, 0.4, 0.6);
    assert.ok(audio.rainGain.gain.value > 0.05, 'rain layer rises during rain/storm');
    assert.ok(audio.rainFilter.frequency.value > 2500);

    audio.update('paused', true, 10, 1, 0.85, 0.4, 0.6);
    assert.equal(audio.rainGain.gain.value, 0, 'rain layer cuts immediately on pause');
    assert.equal(audio.ambient.gain.value, 0, 'ambient layer cuts immediately on pause');
});

test('seasonal wind profile and pepper turbo modulate filter frequency', () => {
    const {audio, ctx} = makeAudio();
    audio.update('playing', true, 5, 3, 0, 0, 0, {progress: 0.2, pepper: 0});
    const winterFreq = audio.filter.frequency.value;

    ctx.currentTime += 0.2;
    audio.update('playing', true, 5, 1, 0, 0, 0, {progress: 0.2, pepper: 0});
    const summerFreq = audio.filter.frequency.value;
    assert.ok(summerFreq > winterFreq, 'summer canopy sounds brighter than winter');

    ctx.currentTime += 0.2;
    audio.update('playing', true, 5, 1, 0, 0, 0, {progress: 0.2, pepper: 3});
    const turboFreq = audio.filter.frequency.value;
    assert.ok(turboFreq > summerFreq + 300, 'pepper turbo lifts wind filter brightness');
});

test('fruit combo pitch rises within window and resets after silence or beginFlight', () => {
    const {audio, ctx} = makeAudio();
    audio.play('fruit');
    const firstFreq = ctx.oscillators[0].frequency.value;

    ctx.currentTime += 0.5;
    audio.play('fruit');
    const secondFreq = ctx.oscillators.at(-2).frequency.value;
    assert.ok(secondFreq > firstFreq, 'consecutive fruit raises pitch subtly');

    ctx.currentTime += 3.0;
    audio.play('fruit');
    const resetFreq = ctx.oscillators.at(-2).frequency.value;
    assert.equal(resetFreq, firstFreq, 'pitch resets after 2.2s gap');

    ctx.currentTime += 0.5;
    audio.play('fruit');
    assert.ok(audio.fruitStreak > 0);
    audio.beginFlight();
    assert.equal(audio.fruitStreak, 0, 'beginFlight clears combo state');
});

test('ambient forest never synthesizes bird calls; seed-dispersed and shield-break cues enrich feedback', () => {
    const {audio, ctx} = makeAudio();
    audio.beginFlight();
    for (let t = 0; t < 40; t++) {
        ctx.currentTime = t;
        audio.update('playing', true, t, t % 5, 0, 0, 0, {progress: t / 40});
    }
    assert.equal(ctx.oscillators.length, 0, 'ambient loop stays free of synthesized bird calls');

    audio.play('seed-dispersed');
    assert.equal(ctx.oscillators.length, 4, 'seed-dispersed adds harmonic shimmer note');
    audio.play('shield-break');
    assert.equal(ctx.oscillators.length, 7, 'shield-break adds short low impact tone');
});

test('warning cues duck ambient and rain layers briefly', () => {
    const {audio, ctx} = makeAudio();
    audio.update('playing', true, 10, 1, 0.6, 0.2, 0.3);
    const baseAmbient = audio.ambient.gain.value;
    const baseRain = audio.rainGain.gain.value;

    ctx.currentTime += 0.2;
    audio.play('hawk-warning');
    audio.update('playing', true, 10.2, 1, 0.6, 0.2, 0.3);
    assert.ok(audio.ambient.gain.value < baseAmbient, 'ambient ducks for hawk warning');
    assert.ok(audio.rainGain.gain.value < baseRain, 'rain ducks for hawk warning');
});
