import {CHECKPOINT_KEY,normalizeCheckpoint} from './chapter-checkpoints.mjs';
import {DAILY_STORAGE_KEY,normalizeDailyRecord,advanceDailyRecord} from './daily-flight.mjs';
import {FOOD_IDS} from './foods.mjs';
import { normalizeProgress, advanceProgress } from './missions.mjs';
import { activeProbe } from './perf-hooks.mjs';
import { ENTRIES, INITIAL_ENTRIES } from './collection.mjs';
export const RULES_VERSION = 'floresta-v14';
export default class DB {
    static dbName = `db-chaua-${RULES_VERSION}`;
    static storageAvailable = true;
    static memory = new Map();
    static unsavedKeys = new Set();
    static onStorageChange = null;
    static setStorageAvailable(value) {
        if(this.storageAvailable===value)return;
        this.storageAvailable=value;
        try{this.onStorageChange?.(value);}catch{}
    }
    static invalidateStorage(key) {
        // Storage events only evict durable cache entries; unsaved session data survive.
        for(const cached of key===null?[...this.memory.keys()]:[key])
            if(!this.unsavedKeys.has(cached))this.memory.delete(cached);
    }
    static normalizePlayerName(player) {
        return typeof player === 'string' ? player.trim() : '';
    }
    static findPlayerRow(rows, player) {
        if (!Array.isArray(rows)) return null;
        const name = this.normalizePlayerName(player);
        if (!name) return null;
        const exact = rows.find(r => r?.player === name);
        if (exact) return exact;
        const lower = name.toLowerCase();
        return rows.find(r => typeof r?.player === 'string' && r.player.trim().toLowerCase() === lower) || null;
    }
    static safeWrite(key, value) {
        this.memory.set(key, value);
        try { this._writeJSON(key, value); return true; }
        catch { this.setStorageAvailable(false); return false; }
    }
    static writeObject(key, value) {
        return this.safeWrite(key, value);
    }
    // Keep persistence synchronous and reliable until profiling establishes
    // whether these calls cause actual stutters. Measure without recording data
    // values, player names or personal history.
    static _readRaw(key) {
        const probe=activeProbe,t=probe?probe.begin('storage.read'):0;
        try{return localStorage.getItem(key);}
        catch(error){this.setStorageAvailable(false);throw error;}
        finally{if(probe)probe.end('storage.read',t,{key});}
    }
    static _writeJSON(key,data) {
        const probe=activeProbe;
        let t=probe?probe.begin('storage.serialize'):0;
        const serialized=JSON.stringify(data);
        if(probe)probe.end('storage.serialize',t,{key,bytes:serialized.length});
        t=probe?probe.begin('storage.write'):0;
        try{localStorage.setItem(key,serialized);this.unsavedKeys.delete(key);if(!this.unsavedKeys.size)this.setStorageAvailable(true);}
        catch(error){this.unsavedKeys.add(key);this.setStorageAvailable(false);throw error;}
        finally{if(probe)probe.end('storage.write',t,{key,bytes:serialized.length});}
    }

    static get(legacy = false) {
        const key = legacy ? 'db-chaua' : this.dbName;
        const rows=this.readObject(key,[]);
        return (Array.isArray(rows)?rows:[]).filter(p=>p&&typeof p.playerName==='string'&&Number.isFinite(p.score_val)&&p.score_val>=0);
    }

    static readObject(key, fallback) {
        if (this.memory.has(key)) return this.memory.get(key);
        try {
            const value=JSON.parse(this._readRaw(key)??'null')??fallback;
            this.memory.set(key,value);return value;
        } catch { return fallback; }
    }

    static previousScores() {
        const data = this.readObject('chaua-educa-v2', {});
        const archived=['floresta-v2','floresta-v3','floresta-v4','floresta-v5','floresta-v6','floresta-v7','floresta-v8','floresta-v9','floresta-v10','floresta-v11','floresta-v12','floresta-v13'].flatMap(ruleset=>{
            const forest=this.readObject(`db-chaua-${ruleset}`,[]);
            return (Array.isArray(forest)?forest:[]).filter(s=>s && typeof s.playerName==='string' && Number.isFinite(s.score_val) && s.score_val>=0).map(s=>({...s,ruleset}));
        });
        return (Array.isArray(data?.scores) ? data.scores : [])
            .filter(s => s && typeof s.name === 'string' && Number.isFinite(s.score) && s.score >= 0)
            .map(s => ({playerName:s.name, score_val:s.score, mode:s.mode, ruleset:s.ruleset})).concat(archived);
    }

    static unlocked() {
        const old = this.readObject('chaua-educa-v2', {});
        const current = this.readObject('chaua-floresta-collection', []);
        // Versioned, non-destructive migration: retired discoveries remain in
        // the original save, but cannot unlock a different new food or artwork.
        if(this.readObject('chaua-food-catalog-version',0)!==2){
            this.safeWrite('chaua-food-catalog-version',2);
        }
        return [...new Set([...(Array.isArray(old?.unlocked) ? old.unlocked : []), ...(Array.isArray(current) ? current : [])].filter(id => FOOD_IDS.has(id)))];
    }

    static unlock(id) {
        // Avoid synchronously re-writing an already persisted fruit.
        const stored=this.readObject('chaua-floresta-collection',[]);
        if(Array.isArray(stored)&&stored.includes(id))return;
        if(!FOOD_IDS.has(id))return;
        const data = [...new Set([...(Array.isArray(stored)?stored:[]),...this.unlocked(), id])];
        this.safeWrite('chaua-floresta-collection',data);
    }

    static discoveredEntries() {
        const stored=this.readObject('chaua-nature-discoveries',[]);
        const ids=Array.isArray(stored)?stored:[];
        return [...new Set([...INITIAL_ENTRIES,...(this.unlocked().length?['alimentos']:[]),...ids.filter(id=>ENTRIES.some(entry=>entry.id===id))])];
    }

    static discoverEntries(ids) {
        const valid=(Array.isArray(ids)?ids:[]).filter(id=>ENTRIES.some(entry=>entry.id===id));
        if(!valid.length)return;
        const stored=this.readObject('chaua-nature-discoveries',[]);
        if(Array.isArray(stored)&&valid.every(id=>stored.includes(id)))return;
        const data=[...new Set([...this.discoveredEntries(),...valid])];
        this.safeWrite('chaua-nature-discoveries',data);
    }

    static tutorialCompleted(){return this.readObject('chaua-tutorial-v1',false)===true;}
    static completeTutorial(){
        this.safeWrite('chaua-tutorial-v1',true);
    }

    static missionProgress(player) {
        const stored=this.readObject('chaua-missions-v1',[]);
        const row=this.findPlayerRow(stored,player);
        return normalizeProgress(row?.progress);
    }

    static advanceMissions(player,event) {
        const name=this.normalizePlayerName(player);
        if(name.length<3 || name.length>24)return normalizeProgress(null);
        const previous=this.missionProgress(name);
        const progress=advanceProgress(previous,event);
        if(JSON.stringify(previous)===JSON.stringify(progress))return progress;
        const stored=this.readObject('chaua-missions-v1',[]),lower=name.toLowerCase();
        const records=(Array.isArray(stored)?stored:[]).filter(r=>r && typeof r.player==='string' && r.player.trim().toLowerCase()!==lower);
        records.push({player:name,progress});
        this.safeWrite('chaua-missions-v1',records);
        return progress;
    }

    static reviewTopics(player) {
        const records = this.readObject('chaua-discoveries', []);
        const row = this.findPlayerRow(records, player);
        return Array.isArray(row?.mistakes) ? row.mistakes.filter(id=>typeof id==='string') : [];
    }

    static recordDiscovery(player, id, right) {
        const name = this.normalizePlayerName(player);
        if (name.length < 3 || name.length > 24 || typeof id !== 'string') return;
        const stored = this.readObject('chaua-discoveries', []), lower = name.toLowerCase();
        const records = Array.isArray(stored) ? stored.filter(r => r && typeof r.player === 'string' && r.player.trim().toLowerCase() !== lower) : [];
        const mistakes = this.reviewTopics(name).filter(topic => topic !== id);
        if (!right) mistakes.push(id);
        records.push({player: name, mistakes});
        this.safeWrite('chaua-discoveries', records);
    }

    static chapterCheckpoint(player){
        const rows=this.readObject(CHECKPOINT_KEY,[]);
        return normalizeCheckpoint(this.findPlayerRow(rows,player)?.checkpoint);
    }
    static saveChapterCheckpoint(player,value){
        const name=this.normalizePlayerName(player);
        if(name.length<3||name.length>24)return;
        const checkpoint=normalizeCheckpoint(value),lower=name.toLowerCase();
        const stored=this.readObject(CHECKPOINT_KEY,[]);
        const rows=(Array.isArray(stored)?stored:[]).filter(r=>r&&typeof r.player==='string'&&r.player.trim().toLowerCase()!==lower);
        if(checkpoint)rows.push({player:name,checkpoint});
        this.safeWrite(CHECKPOINT_KEY,rows);
    }

    static dailyRecord(player) {
        const stored = this.readObject(DAILY_STORAGE_KEY, []);
        const row = this.findPlayerRow(stored, player);
        return normalizeDailyRecord(row?.daily);
    }

    /** @param {string} player @param {{key?: string, score?: number, won?: boolean}} [options] */
    static recordDailyFlight(player, { key = '', score = 0, won = false } = {}) {
        const name = this.normalizePlayerName(player);
        if (name.length < 3 || name.length > 24 || typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) {
            return normalizeDailyRecord(null);
        }
        const stored = this.readObject(DAILY_STORAGE_KEY, []);
        const lower = name.toLowerCase();
        const rows = (Array.isArray(stored) ? stored : []).filter(
            r => r && typeof r.player === 'string' && r.player.trim().toLowerCase() !== lower
        );
        const next = advanceDailyRecord(this.dailyRecord(name), { key, score, won });
        rows.push({ player: name, daily: next });
        this.safeWrite(DAILY_STORAGE_KEY, rows);
        return next;
    }

    static upsertPlayerScore(playerName, score, mode = 'aventura') {
        const name = this.normalizePlayerName(playerName);
        if(name.length<3||name.length>24||!Number.isSafeInteger(score)||score<0||!['aventura','tranquilo'].includes(mode))return false;
        const data = this.get();
        const previous = data.find(p => p.playerName === name && p.mode === mode);
        const record = !previous || score > previous.score_val;
        if (previous) previous.score_val = Math.max(previous.score_val, score);
        else data.push({ playerName: name, score_val: score, mode });
        data.sort((a, b) => b.score_val - a.score_val);
        this.safeWrite(this.dbName, data);
        return record;
    }
}
