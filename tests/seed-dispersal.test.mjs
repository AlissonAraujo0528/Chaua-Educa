import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, HEIGHT, STEP } from '../Chaua-Educa-main/js/engine.mjs';

function activeGame(events = []) {
 const g = new Game({ seed: 42, onEvent: e => events.push(e) });
 g.start('aventura', [], 42);
 g.state = 'playing';
 g.y = 300;
 g.vy = 0;
 g.nextSpawn = 99;
 return g;
}

test('collecting fruits carries up to 3 seeds without altering scoreBreakdown keys', () => {
 const g = activeGame();
 for (let i = 0; i < 4; i++) {
  g.collect({ id: i + 1, kind: 'fruit', x: g.x, y: g.y, variety: i });
 }
 assert.equal(g.carryingSeed, 3);
 assert.deepEqual(Object.keys(g.scoreBreakdown), ['passage', 'fruit', 'quiz', 'route']);
});

test('flying over a clearing with a carried seed disperses it, awards route bonus and grows sapling', () => {
 const events = [];
 const g = activeGame(events);
 g.carryingSeed = 2;
 g.feather = 10; // x2 multiplier
 const clearing = { id: 99, kind: 'clearing', x: g.x - 10, y: HEIGHT - 54, width: 190, seeded: false, sproutProgress: 0 };
 g.entities.push(clearing);

 g.tick(STEP);

 assert.equal(clearing.seeded, true);
 assert.ok(clearing.dropTimer > 0);
 assert.equal(clearing.sproutProgress, 0);
 assert.equal(g.carryingSeed, 1);
 assert.equal(g.dispersedSeeds, 1);
 assert.equal(g.scoreBreakdown.route, 4);
 assert.ok(events.some(e => e.type === 'seed-dispersed' && e.total === 1 && e.carrying === 1));

 // Sprout starts after dropTimer elapses and never double-counts on subsequent ticks.
 for (let i = 0; i < 180; i++) {
  g.y = 300; g.vy = 0;
  g.tick(STEP);
 }
 assert.equal(clearing.dropTimer, 0);
 assert.equal(g.dispersedSeeds, 1);
 assert.ok(clearing.sproutProgress > 0.9);
});

test('flying over a clearing without carried seeds does not seed or award points', () => {
 const events = [];
 const g = activeGame(events);
 g.carryingSeed = 0;
 const clearing = { id: 100, kind: 'clearing', x: g.x - 10, y: HEIGHT - 54, width: 190, seeded: false, sproutProgress: 0 };
 g.entities.push(clearing);

 g.tick(STEP);

 assert.equal(clearing.seeded, false);
 assert.equal(g.dispersedSeeds, 0);
 assert.equal(g.scoreBreakdown.route, 0);
 assert.equal(events.some(e => e.type === 'seed-dispersed'), false);
});

test('clearings never trigger damage or block quizzes', () => {
 const g = activeGame();
 g.carryingSeed = 1;
 const clearing = { id: 101, kind: 'clearing', x: g.x + 20, y: HEIGHT - 54, width: 190, seeded: false, sproutProgress: 0 };
 g.entities.push(clearing);
 g.quizPending = true;
 g.nextQuizAt = 0;

 const opened = g.maybeOpenQuiz();
 assert.equal(opened, true);
 assert.equal(g.state, 'quiz');
});
