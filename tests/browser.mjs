// Drives an isolated election. Never reuses the classroom election.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { Wallet, ZeroHash } from 'ethers';
import { signedVote } from '../src/chain.mjs';
import { context, events } from '../src/ledger.mjs';
import { json, newCandidateKey, nominationPayload, signing } from '../src/protocol.mjs';
import { unlock } from '../src/vault.mjs';
const existing = process.argv.includes('--existing');
if (existing && !process.env.BLOCKVOTE_DATA) throw Error('--existing için test veri klasörünü BLOCKVOTE_DATA ile açıkça belirtin.');
const data = existing ? path.resolve(process.env.BLOCKVOTE_DATA) : fs.mkdtempSync(path.resolve('.browser-test-'));
const env = { ...process.env, BLOCKVOTE_DATA: data, BLOCKVOTE_PORT: '4274', BLOCKVOTE_RPC_PORT: '8646' };
const origin = 'http://127.0.0.1:4274', rpcUrl = 'http://127.0.0.1:8646';
const clean = process.argv.includes('--clean'), backups = new Map();
let log = '', browser;
function start(script, args = []) {
    const proc = spawn(process.execPath, [script, ...args], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const pipe of [proc.stdout, proc.stderr]) pipe.on('data', b => log += String(b));
    return proc;
}
async function finish(proc) { return new Promise(resolve => proc.once('exit', resolve)); }
const command = (s, a) => finish(start(s, a));
const load = name => JSON.parse(fs.readFileSync(path.join(data, name + '.json'), 'utf8'));
async function state() { const r = await fetch(origin + '/api/state'); if (!r.ok) throw Error('Web durumu alınamadı.'); return r.json(); }
async function wait(fn) { for (let i = 0; i < 300; i++) { try { if (await fn()) return; } catch { } await delay(250); } throw Error('Servis hazır olma süresini aştı.'); }
async function post(endpoint, body) { const r = await fetch(origin + '/api/' + endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: json(body) }); return { status: r.status, data: await r.json() }; }
const errors = [], castBodies = [];
const click = (p, name) => p.getByRole('button', { name, exact: true }).click();
async function pageFor(card, mobile = false) {
    const cx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1340, height: 900 }, acceptDownloads: true });
    const page = await cx.newPage(); page.setDefaultTimeout(16000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (r.url().endsWith('/api/cast')) castBodies.push(r.postDataJSON()); });
    await page.goto(origin); await page.getByRole('heading', { name: 'Seçim merkezi' }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Yatay taşma');
    if (card) {
        await page.getByRole('link', { name: 'Kayıt ve oturum' }).click();
        if (clean) {
            await page.locator('[data-action="yol-yedek"]').click();
            await page.setInputFiles('#backupFile', backups.get(card.rol)); await page.fill('#importPass', card.parola); await click(page, 'Yedeği aç');
        } else {
            await page.selectOption('#identity', card.rol); await page.fill('#demoPass', card.parola); await page.locator('[data-action="demo-login"]').click();
        }
        await page.getByRole('button', { name: 'Şifreli anahtarı indir' }).waitFor();
    }
    return page;
}
let processWeb, matched = false;
try {
    // Build step is shared with the clean delivery and can also run standalone.
    if (!existing) processWeb = start('scripts/start.mjs', clean ? ['--clean'] : []);
    await wait(async () => !!(await state()).d);
    const cards = load('cards'), ctx = load('election'), vaults = load('vaults');
    const remote = await (await fetch(origin + '/api/meta')).json();
    assert.equal(remote.contract, ctx.contract); assert.equal(remote.chain, ctx.chain);
    assert.equal(remote.mode, clean ? 'clean' : 'demo');
    assert.ok(!('yönetici' in cards));
    assert.equal(cards.kartlar.length, 5);
    assert.equal((await post('admin', { action: 'close' })).status, 400);
    matched = true;
    assert.equal(await command('scripts/control.mjs', ['reset']), 1);
    assert.equal((await state()).d.contract, ctx.contract);
    const malformed = await fetch(origin + '/api/cast', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'invalid-private-input' });
    assert.equal(malformed.status, 400);
    assert.deepEqual(await malformed.json(), { error: 'JSON biçimi geçersiz.' });
    const exe = process.env.CHROME_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
    browser = await chromium.launch({ executablePath: exe, headless: true });
    const observer = await pageFor(null), voters = [];
    if (clean) {
        const people = [];
        for (const [i, card] of cards.kartlar.entries()) {
            const page = await pageFor(null);
            card.parola = 'test-only-' + crypto.randomUUID();
            await page.getByRole('link', { name: 'Kayıt ve oturum' }).click();
            await page.fill('#invite', card.davet); await page.fill('#password', card.parola);
            if (i === 0) {
                await page.route('**/api/register', async route => {
                    assert.equal((await route.fetch()).status(), 200); await route.abort('connectionreset');
                }, { times: 1 });
                await click(page, 'Anahtar üret ve kaydol'); await page.getByText(/Bağlantı kesildi/).waitFor();
                await page.reload(); await page.fill('#invite', card.davet); await page.fill('#password', card.parola);
            }
            await click(page, 'Anahtar üret ve kaydol');
            await page.getByRole('button', { name: 'Şifreli anahtarı indir' }).waitFor();
            if (i >= 3) {
                const dl = page.waitForEvent('download'); await click(page, 'Şifreli anahtarı indir');
                const dest = path.join(data, 'anahtar-' + i + '.json'); await (await dl).saveAs(dest);
                backups.set(card.rol, dest); vaults[card.rol] = JSON.parse(fs.readFileSync(dest, 'utf8'));
            }
            people.push(page);
        }
        async function advanceClock() {
            await observer.goto(origin + '/#home'); await observer.reload(); await click(observer, 'Demo saatini ilerlet');
            await click(observer, 'Evet, ilerlet');
            await observer.getByText('Zincir durumu güncellendi.').waitFor();
        }
        await advanceClock();
        const before = (await state()).d;
        const cand0Key = newCandidateKey();
        const dl0 = people[0].waitForEvent('download'); await click(people[0], 'Şifreli anahtarı indir');
        const tmp0 = path.join(data, 'anahtar-0-pre.json'); await (await dl0).saveAs(tmp0);
        const who0 = await unlock(JSON.parse(fs.readFileSync(tmp0, 'utf8')), cards.kartlar[0].parola);
        const w0 = new Wallet(who0.key), badSig = await w0.signMessage(signing({ ...context(before), digest: ZeroHash }, 'nominate', nominationPayload('Deniz Arın', cand0Key.public)));
        assert.equal((await post('nominate', { address: w0.address, name: 'Farklı Aday', key: cand0Key.public, sig: badSig })).status, 400);
        for (const [i, name] of ['Deniz Arın', 'Ekin Yalın', 'Meriç Işık'].entries()) {
            const page = people[i]; await page.getByRole('link', { name: 'Seçim merkezi' }).click();
            await page.getByRole('heading', { name: 'Seçim merkezi' }).waitFor();
            await page.getByRole('link', { name: 'Kayıt ve oturum' }).click();
            await page.fill('#name', name);
            if (i === 0) {
                await page.route('**/api/nominate', async route => {
                    assert.equal((await route.fetch()).status(), 200); await route.abort('connectionreset');
                }, { times: 1 });
                await click(page, 'Başvuruyu imzala'); await page.getByText(/Bağlantı kesildi/).waitFor();
                await page.reload(); await page.fill('#savedPass', cards.kartlar[i].parola); await click(page, 'Anahtarımı aç');
            } else {
                await click(page, 'Başvuruyu imzala');
            }
            await page.getByText(/İmzalı başvurunuz ve aday şifreleme anahtarınız zincirde kayıtlı/).waitFor();
            const dl = page.waitForEvent('download'); await click(page, 'Şifreli anahtarı indir');
            const dest = path.join(data, 'anahtar-' + i + '.json'); await (await dl).saveAs(dest);
            backups.set(cards.kartlar[i].rol, dest); vaults[cards.kartlar[i].rol] = JSON.parse(fs.readFileSync(dest, 'utf8'));
            assert.ok((await unlock(vaults[cards.kartlar[i].rol], cards.kartlar[i].parola)).secret, 'Aday yedeğinde şifreleme anahtarı eksik.');
        }
        assert.equal((await post('nominate', { address: w0.address, name: 'Deniz Arın', key: cand0Key.public, sig: badSig })).status, 400);
        await advanceClock();
        await observer.getByText('Oy verme açık').waitFor();
        for (const page of people) await page.context().close();
        await observer.goto(origin + '/#home'); await observer.getByRole('heading', { name: 'Seçim merkezi' }).waitFor();
    }
    await observer.screenshot({ path: path.join(data, 'desktop.png') });
    for (let i = 0; i < 5; i++) {
        const page = await pageFor(cards.kartlar[i], i === 1); voters.push(page);
        await page.getByRole('link', { name: 'Oy pusulası' }).click();
        if (i === 1) { await page.getByRole('radio').first().waitFor(); await page.screenshot({ path: path.join(data, 'mobile.png') }); }
        const pick = [0, 1, 0, 2, 1][i];
        await page.getByRole('radio').nth(pick).check(); await click(page, 'Şifreli pusulayı hazırla');
        if (i === 0) {
            const download = page.waitForEvent('download'); await click(page, 'Bu pusulayı denetle'); const dl = await download;
            await dl.saveAs(path.join(data, 'audit.json'));
            assert.equal(await command('scripts/verify.mjs', ['--audit', path.join(data, 'audit.json')]), 0);
            await page.getByRole('radio').nth(pick).check(); await click(page, 'Şifreli pusulayı hazırla');
            // Two independent, valid requests for the same unused authorization race the relay.
            const who = await unlock(vaults[cards.kartlar[0].rol], cards.kartlar[0].parola), d = (await state()).d;
            const w = new Wallet(who.key), other = await signedVote(d, w, pick);
            let responses;
            await page.route('**/api/cast', async route => {
                const first = route.request().postDataJSON();
                responses = await Promise.all([post('cast', first), post('cast', { address: w.address, ballot: other.ballot, sig: other.sig })]);
                await route.fulfill({ status: responses[0].status, json: responses[0].data });
            }, { times: 1 });
            await click(page, 'Oyumu gönder'); await wait(() => !!responses);
            assert.deepEqual(responses.map(r => r.status).sort(), [200, 400]);
            await page.reload();
        } else if (i === 1) {
            let saved;
            await page.route('**/api/cast', async route => {
                const response = await route.fetch();
                assert.equal(response.status(), 200);
                saved = await response.json();
                await route.abort('connectionreset');
            }, { times: 1 });
            await click(page, 'Oyumu gönder');
            await page.getByText(/Bağlantı kesildi/).waitFor();
            await click(page, 'Oyumu gönder');
            await page.getByRole('heading', { name: 'Oyunuz kaydedildi' }).waitFor();
            assert.equal((await state()).casts.filter(r => r.tx === saved.tx).length, 1);
        } else if (i === 3) {
            // Dördüncü seçmenin hazır pusulası beşinci seçmenin oturumunu bekler.
            continue;
        } else if (i === 4) {
            await Promise.all([voters[3], page].map(p => click(p, 'Oyumu gönder')));
            for (const p of [voters[3], page]) await p.getByRole('heading', { name: 'Oyunuz kaydedildi' }).waitFor();
        } else await click(page, 'Oyumu gönder');
        await wait(async () => (await state()).casts.length === i + 1);
        if (i === 2) {
            await page.getByRole('link', { name: 'Kayıt ve oturum' }).click();
            await click(page, 'Çıkış yap');
            await page.getByRole('link', { name: 'Oy pusulası' }).click();
            await page.getByRole('heading', { name: 'Seçmen oturumu gerekli' }).waitFor();
            await page.reload(); await page.getByRole('heading', { name: 'Seçmen oturumu gerekli' }).waitFor();
            assert.equal(await page.evaluate(() => localStorage.length), 0);
        }
        if (i === 0) {
            const code = (await state()).casts[0].code; await observer.getByRole('link', { name: 'Makbuz takibi' }).click(); await observer.fill('#code', code); await click(observer, 'Kaydı bul'); await observer.getByText(/Kayıt bulundu/).waitFor();
            await observer.fill('#code', 'gecersiz'); await click(observer, 'Kaydı bul'); await observer.getByText(/eşleşen kabul kaydı bulunamadı/).waitFor();
        }
    }
    assert.equal(castBodies.length, 6);
    assert.deepEqual(castBodies[1], castBodies[2]);
    for (const request of castBodies) {
        assert.deepEqual(Object.keys(request).sort(), ['address', 'ballot', 'sig']);
        assert.ok(!/"(?:randomness|answer|privateKey|secret|choice|index)"\s*:/.test(json(request)));
    }
    const duplicate = castBodies[1]; const prior = (await post('cast', duplicate)).data;
    const original = await state(); assert.equal(prior.tx, original.casts[1].tx);
    assert.equal(new Set(original.casts.map(r => r.voter)).size, 5);
    assert.deepEqual(new Set(original.casts.map(r => r.voter)), new Set(castBodies.map(b => b.address)));
    await observer.getByRole('link', { name: 'Seçim merkezi' }).click(); await click(observer, 'Demo saatini ilerlet');
    await click(observer, 'Evet, ilerlet');
    await wait(() => fs.existsSync(path.join(data, 'anchor.json')));
    const firstAnchor = load('anchor');
    fs.renameSync(path.join(data, 'anchor.json'), path.join(data, 'saved-anchor.json'));
    await observer.getByRole('link', { name: 'Sonuçlar' }).click(); await observer.reload();
    await wait(() => fs.existsSync(path.join(data, 'anchor.json')));
    assert.deepEqual(load('anchor'), firstAnchor);
    assert.equal((await state()).logs.filter(r => r.type === 'Closed').length, 1);
    for (const [seat, card] of cards.kartlar.slice(0, 3).entries()) {
        const page = await pageFor(card);
        await page.getByRole('link', { name: 'Sonuçlar' }).click();
        if (seat === 0) {
            let request, original;
            await page.route('**/api/share', async route => {
                request = route.request().postDataJSON();
                const res = await route.fetch(); assert.equal(res.status(), 200); original = await res.json(); await route.abort('connectionreset');
            }, { times: 1 });
            await click(page, 'Kapanışı doğrula ve katkı sun'); await page.getByText(/Bağlantı kesildi/).waitFor();
            const retry = await post('share', request); assert.equal(retry.status, 200); assert.equal(retry.data.tx, original.tx);
        }
        await click(page, 'Kapanışı doğrula ve katkı sun');
        if (seat < 2) {
            await page.locator('main').getByText(/Katkınız kaydedildi/).waitFor();
            const partial = await state();
            assert.equal(partial.shares.length, seat + 1);
            assert.equal(partial.result, null);
        }
        else await page.getByText(/Beraberlik/).waitFor();
    }
    await wait(async () => (await state()).result?.join() === '2,2,1');
    await observer.getByRole('link', { name: 'Sonuçlar' }).click(); await observer.reload(); await observer.getByText(/Beraberlik/).waitFor();
    await click(observer, 'Zincirden doğrula'); await observer.getByText(/5 pusulanın yetkisi/).waitFor();
    await observer.route('**/api/state', async route => {
        const real = await route.fetch(), fake = await real.json(); fake.result = [3, 1, 1]; await route.fulfill({ json: fake });
    }, { times: 1 });
    await observer.reload(); await click(observer, 'Zincirden doğrula'); await observer.getByText(/Ekrandaki sonuç zincirle uyuşmuyor/).waitFor();
    await observer.reload();
    const dl = observer.waitForEvent('download'); await click(observer, 'Denetim paketini indir'); const out = path.join(data, 'package.json'); await (await dl).saveAs(out);
    const altered = JSON.parse(fs.readFileSync(out, 'utf8')); events(altered, 'Result')[0].args[0] = '[3,1,1]';
    const bad = path.join(data, 'tampered.json'); fs.writeFileSync(bad, json(altered));
    const bom = path.join(data, 'powershell-utf8.json'); fs.writeFileSync(bom, '\uFEFF' + fs.readFileSync(out, 'utf8'));
    assert.equal(await command('scripts/verify.mjs', ['--package', bom, '--anchor', path.join(data, 'anchor.json')]), 0);
    assert.equal(await command('scripts/verify.mjs', ['--package', out, '--anchor']), 2);
    assert.equal(await command('scripts/control.mjs', ['stop-web']), 0);
    assert.equal(await command('scripts/verify.mjs', ['--anchor', path.join(data, 'anchor.json')]), 0);
    assert.equal(await command('scripts/verify.mjs', ['--package', bad]), 2);
    assert.equal(await command('scripts/verify.mjs', ['--package', out]), 0);
    processWeb = start('scripts/server.mjs'); await wait(async () => Boolean((await state()).result));
    assert.equal((await post('cast', duplicate)).data.tx, prior.tx);
    const clock = load('operator').clock;
    await fetch(rpcUrl, { method: 'POST', headers: { 'x-clock-token': clock }, body: json({ jsonrpc: '2.0', id: 1, method: 'blockvote_stop' }) });
    await delay(600);
    assert.equal((await post('cast', duplicate)).status, 400);
    start('scripts/node.mjs'); await wait(async () => Boolean((await state()).result));
    assert.equal(await command('scripts/control.mjs', ['stop']), 0); await delay(900);
    processWeb = start('scripts/start.mjs'); await wait(async () => Boolean((await state()).result));
    assert.equal((await post('cast', duplicate)).data.tx, prior.tx);
    assert.deepEqual(errors, []);
    for (const body of castBodies) { assert.ok(!log.includes(body.sig)); assert.ok(!log.includes(json(body.ballot))); }
    console.log('PASS · 5 tarayıcı seçmeni (3 aday 3/3, yöneticisiz otomatik akış), beraberlik, yarış, denetim, makbuz, bağımsız CLI, çevrimdışı değişiklik, yeniden başlatma. Görseller:', data);
} catch (e) { console.error('Tarayıcı hataları:', errors); console.error(log.slice(-2500)); throw e; }
finally { await browser?.close(); if (matched) await command('scripts/control.mjs', ['stop']); processWeb?.kill(); }

