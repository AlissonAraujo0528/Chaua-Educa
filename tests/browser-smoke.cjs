const assert = require('node:assert/strict');
const { existsSync, mkdirSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { installWebglHarness } = require('./helpers/pixi-webgl.cjs');
const baseURL = process.env.GAME_URL || 'http://127.0.0.1:5501/';
const failures = [];
async function inspect(page) {
    page.on('pageerror', e => failures.push(e.message));
    page.on('response', r => { if (r.status() >= 400) failures.push(`${r.status()} ${r.url()}`); });
    await page.goto(baseURL, { waitUntil: 'networkidle' });
}
async function model(page, callback) {
    return page.evaluate(async source => {
        const { game } = await import('/js/script.js');
        return Function('game', `return (${source})(game)`)(game);
    }, callback.toString());
}
async function playing(page) {
    await page.waitForFunction(() => document.querySelector('#app').dataset.state === 'playing', null, {timeout: 20000});
}
async function begin(page, name = 'Guardião da mata') {
    await page.locator('#inputPlayer').fill(name);
    await page.locator('#btnStart').click();
    await playing(page);
}
(async () => {
    const executablePath = process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : (existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe') ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : undefined));
    const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
    try {
        const context = await browser.newContext({ viewport: { width:1440, height:960 } });
        const page = await context.newPage(); await installWebglHarness(page); await inspect(page);
        await page.locator('#start-training:not([disabled])').waitFor({timeout:25000});
        // Test actual authored art in BOTH flight and perched states; no fake
        // sheet and no query-param bypass to an obsolete implementation.
        assert.deepEqual(await page.evaluate(async()=>{
            const {loadAssets}=await import('/js/assets.mjs');
            const {hasActionSheet,preloadActionSheets}=await import('/js/action-sheets.mjs');
            await Promise.all([loadAssets(),preloadActionSheets()]);
            const canvas=document.createElement('canvas');canvas.width=300;canvas.height=300;
            const {stage,extractRGBA,dispose}=await window.createTestWebglRenderer(canvas,{width:300,height:300,background:false});
            try{
                const check=perched=>{
                    stage.beginFrame(300,300,1);
                    stage.worldActorsContainer.visible=true;
                    stage.worldActorsInner.position.set(0,0);
                    stage.worldActorsInner.scale.set(1,1);
                    stage.drawBirdLayer({x:150,y:150,wing:.8,perched,time:1},stage.birdPair,stage.birdHolder,stage.birdBlinkHolder,stage.birdBlinkEye,stage.birdBlinkMask,stage.birdFxGfx,stage.birdReactionSp1,stage.birdReactionSp2,stage.birdReactionNote,0,false);
                    stage.finishFrame();
                    const data=extractRGBA(300,300);
                    let filled=0;for(let i=3;i<data.length;i+=4)if(data[i]>0)filled++;
                    return filled>100;
                };
                return [hasActionSheet('parrot-flight'),check(false),check(true)];
            }finally{dispose();}
        }),[true,true,true]);
        for (const viewport of [{width:1366,height:638},{width:1280,height:600},{width:1024,height:600},{width:768,height:600}]) {
            await page.setViewportSize(viewport);
            const layout = await page.evaluate(() => {
                const footer = document.querySelector('.home-footer').getBoundingClientRect();
                const links = document.querySelector('.home-links').getBoundingClientRect();
                const controls = ['#inputPlayer','#btnStart','#start-training','#open-settings','#open-credits'];
                return {
                    scrolls: document.scrollingElement.scrollHeight > innerHeight,
                    overlapsFooter: links.bottom > footer.top,
                    clipped: controls.filter(selector => {
                        const {top,bottom,left,right} = document.querySelector(selector).getBoundingClientRect();
                        return top < 0 || bottom > innerHeight || left < 0 || right > innerWidth;
                    })
                };
            });
            assert.deepEqual(layout,{scrolls:false,overlapsFooter:false,clipped:[]},`Compact menu at ${viewport.width}×${viewport.height}`);
        }
        await page.setViewportSize({width:1366,height:638});
        // Optional practice works before entering a name and never records a ranked flight.
        await page.locator('#start-training:not([disabled])').click();
        await playing(page);
        assert.equal(await page.evaluate(()=>document.scrollingElement.scrollHeight<=innerHeight),true,'Notebook flight must fit the viewport');
        await page.keyboard.down('Space');
        await page.waitForFunction(()=>document.querySelector('#stage-name').textContent.startsWith('2 ·'));
        await page.keyboard.up('Space');
        await page.keyboard.down('Space');
        await page.waitForFunction(()=>document.querySelector('#stage-name').textContent.startsWith('3 ·'));
        assert.equal(await model(page,g=>g.held),true);
        await page.keyboard.up('Space');
        await page.waitForFunction(()=>document.querySelector('#stage-name').textContent.startsWith('4 ·'));
        await page.evaluate(async()=>{
            const {game:g}=await import('/js/script.js');
            for(let i=0;i<180*120&&!g.tutorial.done;i++){
                const e=g.entities[0];let target=320;
                if(e?.kind==='wood')target=e.snake?235:328;
                if(e?.kind==='hawk'&&e.targetLocked)target=e.targetY>=320?145:495;
                if(g.y>target+20&&g.vy>0&&g.flapCooldown<=0){g.press();g.release();}
                g.tick(1/120);
            }
            if(!g.tutorial.done)throw Error('Safe encounter practice was not completable');
        });
        await page.locator('#training-dialog').waitFor({state:'visible'});
        assert.equal(await model(page,g=>g.score),0);
        assert.equal(await page.evaluate(()=>localStorage.getItem('chaua-missions-v1')),null);
        await page.locator('#training-home').click();
        await page.setViewportSize({width:1440,height:960});
        await page.locator('#home').waitFor({state:'visible'});
        assert.equal(await page.locator('#start-training').textContent(),'Repetir treino de voo');
        assert.equal(await page.locator('#inputPlayer').evaluate(el=>el===document.activeElement),true);
        console.log('PASS practice: real input, three lessons, no mission progress, return to home');
        await page.evaluate(() => localStorage.setItem('db-chaua', JSON.stringify([{playerName:'Pioneiro', score_val:777}])));
        assert.equal(await page.locator('#btnStart').isDisabled(), true);
        await page.locator('#inputPlayer').fill('   ');
        assert.equal(await page.locator('#btnStart').isDisabled(), true);
        await page.locator('#open-guide').click(); await page.locator('#guide-dialog').waitFor({state:'visible'});
        await page.keyboard.press('Escape'); assert.equal(await page.locator('#guide-dialog').isVisible(),false);
        await page.locator('#inputPlayer').fill('Guardião da mata');
        await page.locator('input[name=mode][value=aventura]').check();
        // Click, verify repeated submits cannot reset countdown, and verify Space held into playing with zero IPC latency.
        const startFlight=await page.evaluate(async()=>{
            const {game}=await import('/js/script.js');
            document.querySelector('#btnStart').click();
            const stateAfterClick=game.state;
            const before=JSON.stringify([game.seed,game.countdown,game.mode,game.y]);
            for(let i=0;i<10;i++)document.querySelector('#start-form').dispatchEvent(new Event('submit',{cancelable:true}));
            const submitUnchanged=before===JSON.stringify([game.seed,game.countdown,game.mode,game.y]);
            window.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true}));
            const heldAtStart=game.held;
            const deadline=performance.now()+20000;
            while(game.state==='countdown'&&performance.now()<deadline){
                await new Promise(r=>setTimeout(r,16));
            }
            const snap={stateAfterClick,submitUnchanged,heldAtStart,state:game.state,held:game.held,vy:game.vy,y:game.y};
            window.dispatchEvent(new KeyboardEvent('keyup',{key:' ',code:'Space',bubbles:true}));
            return snap;
        });
        assert.equal(startFlight.stateAfterClick,'countdown',JSON.stringify(startFlight));
        assert.equal(startFlight.submitUnchanged,true,JSON.stringify(startFlight));
        assert.equal(startFlight.heldAtStart,true,JSON.stringify(startFlight));
        assert.equal(startFlight.state,'playing',JSON.stringify(startFlight));
        assert.equal(startFlight.held && startFlight.vy < 0,true,JSON.stringify(startFlight));
        // Actual keyboard events, including release and glide (zero IPC gap so SwiftShader cannot hit floor/ceiling).
        const kb=await page.evaluate(async()=>{
            const {game}=await import('/js/script.js');
            game.entities=[];game.y=320;game.vy=0;
            window.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true}));
            const down=game.held;
            window.dispatchEvent(new KeyboardEvent('keyup',{key:' ',code:'Space',bubbles:true}));
            return {down,up:game.held};
        });
        assert.equal(kb.down,true);
        assert.equal(kb.up,false);
        await model(page,g=>{g.entities=[];g.y=300;g.vy=0;g.invincible=0;g.power('feather');g.power('shield');document.querySelector('#pause-button').click();});
        const frozen = await model(page,g=>[g.y,g.feather,g.elapsed]);
        await page.waitForTimeout(350);
        assert.deepEqual(await model(page,g=>[g.y,g.feather,g.elapsed]), frozen);
        await page.keyboard.press('Escape'); await playing(page);
        // Collision through the real simulation and result through the real UI.
        await model(page,g=>{g.y=300;g.vy=0;g.invincible=0;g.nextSpawn=Infinity;if(!g.shield)g.power('shield');const wood={kind:'wood',x:g.x-10,top:350,bottom:550,variant:'plain'};window.__smokeWood=wood;g.entities=[wood];});
        await page.waitForFunction(()=>document.querySelector('#shield-status span').textContent === 'Sem escudo');
        assert.equal(await page.evaluate(()=>Boolean(window.__smokeWood?.contacted && !window.__smokeWood?.broken)),true);
        await model(page,g=>{g.entities=[];g.y=300;g.vy=0;g.fruits=1;g.feather=2;g.collect({kind:'fruit',x:g.x,y:g.y});g.elapsed=g.nextQuizAt;g.maybeOpenQuiz();});
        await page.locator('#quiz-dialog').waitFor({state:'visible'});
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#quiz-dialog').isVisible(),true);
        assert.equal(await model(page,g=>g.state),'quiz');
        assert.equal(await page.locator('#quiz-continue').isVisible(),false);
        assert.match(await page.locator('#quiz-bonus').innerText(),/garantido/);
        const quizTime = await model(page,g=>g.feather); await page.waitForTimeout(250);
        assert.equal(await model(page,g=>g.feather),quizTime);
        const right = await model(page,g=>g.question.answer);
        await page.keyboard.press(right ? 'v' : 'f');
        assert.match(await page.locator('#answer-feedback').innerText(),/\+4/);
        const explanation=await page.locator('#answer-feedback').innerText();
        const answerScore=await model(page,g=>g.score);
        await page.keyboard.press(right ? 'v' : 'f');
        assert.equal(await page.locator('#answer-feedback').innerText(),explanation);
        assert.equal(await model(page,g=>g.score),answerScore);
        await page.locator('#quiz-continue').click(); await playing(page);
        await model(page,g=>{g.state='playing';g.y=300;g.vy=0;g.score=42;g.end(false,'Você encostou na cobra do galho.');});
        await page.locator('#result-dialog').waitFor({state:'visible'});
        assert.match(await page.locator('#result-reason').innerText(),/cobra/);
        await page.waitForFunction(()=>document.querySelector('#result-score')?.textContent==='42');
        await page.locator('#result-ranking').click();
        assert.match(await page.locator('#ranking-body').innerText(),/Guardião da mata/);
        await page.locator('[data-board=legacy]').click();
        assert.match(await page.locator('#ranking-body').innerText(),/Pioneiro/);
        await page.locator('[data-board=tranquilo]').click(); assert.equal(await page.locator('#ranking-empty').isVisible(),true);
        await page.keyboard.press('Escape'); await page.locator('#result-dialog').waitFor({state:'visible'});
        await page.locator('#restart-button').click(); await playing(page);
        const resetStats=await model(page,g=>{
            const stats=[g.score,g.feather,g.shield,g.fruits,g.correct];
            g.state='playing';g.score=508;g.distance=g.mode==='tranquilo'?84000:140000;g.entities=[];g.quizPending=false;g.refuge={x:330,y:320};g.y=320;g.vy=0;g.advanceJourney(1/120);
            return stats;
        });
        assert.deepEqual(resetStats,[0,0,false,0,0]);
        await page.waitForFunction(()=>document.querySelector('#result-dialog')?.open && /celebra/.test(document.querySelector('#result-title')?.textContent||''));
        assert.match(await page.locator('#result-title').innerText(),/celebra/);
        assert.equal(await page.locator('#restart-button').isEnabled(),true);
        await page.locator('#result-dialog .back-home').click();
        // Local record survives reload and the old record is untouched.
        await page.reload({waitUntil:'networkidle'});
        assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('db-chaua'))[0].score_val),777);
        assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('db-chaua-floresta-v14'))[0].score_val),508);
        console.log('PASS desktop: keyboard, pause, shield, quiz, multiplier, defeat, victory, immediate restart, isolated ranking, persistence');

        await context.close();
        const mobile = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
        const touch = await mobile.newPage(); await inspect(touch);
        assert.equal(await touch.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
        await touch.locator('#inputPlayer').fill('Asas pequenas'); await touch.locator('input[value=tranquilo]').check();
        const session = await mobile.newCDPSession(touch);
        await touch.locator('#btnStart').tap();
        const flap=touch.locator('#flap-button');
        await flap.waitFor({state:'visible'});
        const box=await flap.boundingBox(), point={x:box.x+box.width/2,y:box.y+box.height/2};
        // Begin during the countdown while the bird is still safe.
        await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
        await touch.waitForFunction(()=>document.querySelector('#flap-button').classList.contains('is-held'),null,{timeout:5000});
        await playing(touch);
        assert.equal(await model(touch,g=>g.mode==='tranquilo'&&g.held),true);
        assert.equal(await touch.locator('.power-bar').evaluate(bar=>[...bar.children].every(chip=>{
            const r=chip.getBoundingClientRect();return r.x>=0&&r.right<=innerWidth;
        })),true);
        await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        assert.equal(await model(touch,g=>g.held),false);
        // Canceled touch clears held state; no sticky automatic flight.
        await model(touch,g=>{g.y=320;g.vy=0;g.entities=[];g.nextSpawn=Infinity;});
        await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
        await session.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
        assert.equal(await model(touch,g=>g.held),false);
        if(await touch.evaluate(()=>!!document.fullscreenElement)){
            // Chromium cannot change window bounds while the game is fullscreen.
            await model(touch,g=>{g.state='playing';g.y=320;g.vy=0;g.entities=[];document.exitFullscreen();});
            await touch.locator('#pause-dialog').waitFor({state:'visible'});
            await touch.locator('#resume-button').tap();
            await playing(touch);
        }
        await model(touch,g=>{g.y=300;g.vy=0;g.feather=7;});
        await touch.setViewportSize({width:844,height:390});
        await touch.locator('#pause-dialog').waitFor({state:'visible'});
        const rotated=await model(touch,g=>[g.y,g.feather,g.elapsed]);
        await touch.waitForTimeout(150);
        assert.deepEqual(await model(touch,g=>[g.y,g.feather,g.elapsed]),rotated);
        assert.equal(await model(touch,g=>g.held),false);
        await touch.setViewportSize({width:390,height:844});
        await touch.locator('#resume-button').tap();
        assert.equal(await model(touch,g=>g.state),'countdown');
        await playing(touch);
        await model(touch,g=>{g.y=300;g.vy=0;g.end(false,'Fim do teste de toque.');});
        await touch.locator('#result-dialog').waitFor({state:'visible'});
        await touch.locator('#result-dialog .back-home').tap();
        assert.equal(await touch.locator('#home-title span').evaluate(el=>getComputedStyle(el).animationName),'none');
        if (process.env.SCREENSHOT_DIR) {
            mkdirSync(process.env.SCREENSHOT_DIR,{recursive:true});
            await touch.screenshot({path:path.join(process.env.SCREENSHOT_DIR,'verified-mobile.png'),fullPage:true});
        }
        console.log('PASS touch: pointer hold/release/cancel, calm mode, responsive layout, reduced motion');
        // Tiny phones and small landscape windows must still expose the dialogs.
        for (const viewport of [{width:320,height:568},{width:844,height:390},{width:768,height:1024}]) {
            await touch.setViewportSize(viewport); await touch.locator('#open-guide').click();
            assert.equal(await touch.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
            await touch.locator('#guide-dialog .primary').scrollIntoViewIfNeeded();
            await touch.locator('#guide-dialog .primary').click();
            if(viewport.width===320){
                await begin(touch,'Voo compacto');
                await model(touch,g=>{g.y=320;g.vy=0;g.entities=[];g.nextSpawn=Infinity;g.invincible=99;});
                assert.equal(await touch.locator('.power-bar').evaluate(bar=>[...bar.children].every(chip=>{
                    const r=chip.getBoundingClientRect();return r.x>=0&&r.right<=innerWidth;
                })),true);
                assert.equal(await touch.locator('.orientation-hint').evaluate(hint=>getComputedStyle(hint).display==='none'||hint.getBoundingClientRect().top>=document.querySelector('.power-bar').getBoundingClientRect().bottom),true);
                await model(touch,g=>{g.state='playing';g.y=320;g.vy=0;g.entities=[];});
                await touch.locator('#pause-button').tap();await touch.locator('#pause-dialog .back-home').tap();
            }
        }
        await touch.setViewportSize({width:844,height:390}); await begin(touch,'Voo de lado');
        await model(touch,g=>{g.y=320;g.vy=0;g.entities=[];g.nextSpawn=Infinity;g.invincible=99;});
        const flapBounds=await touch.locator('#flap-button').boundingBox();
        assert.ok(flapBounds.y+flapBounds.height<=390 && flapBounds.x+flapBounds.width<=844);
        assert.equal(await touch.evaluate(()=>document.documentElement.scrollHeight<=innerHeight),true);
        await model(touch,g=>{g.state='playing';g.y=320;g.vy=0;g.entities=[];});
        await touch.locator('#pause-button').tap(); await touch.locator('#pause-dialog').waitFor({state:'visible'});
        console.log('PASS layout: 320×568, 390×844, 768×1024, 844×390, 1440×960');
        assert.deepEqual(failures, []);
        console.log('PASS no JavaScript errors or failed HTTP resources');
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
