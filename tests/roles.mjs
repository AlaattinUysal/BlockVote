import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
import {unlock} from '../src/vault.mjs';

const origin='http://127.0.0.1:4376';
const button=(page,action)=>page.locator('[data-action="'+action+'"]');
const state=async()=>{const r=await fetch(origin+'/api/state');assert.equal(r.status,200);return r.json();};

async function matrix(cards,vaults){
    // Yalnız bu testin oluşturduğu yedi yerel şifreli kasayı sınar.
    let opened=0,denied=0;
    for(const [i,card] of cards.entries()){
        for(const [j,passwordCard] of cards.entries()){
            const attempt=unlock(vaults[card.rol],passwordCard.parola);
            if(i===j){
                const account=await attempt;
                assert.equal(account.role,i<5?'voter':'trustee');
                if(i>=5)assert.equal(account.seat,i-5);
                opened++;
            }else{await assert.rejects(attempt,/Anahtar açılamadı/);denied++;}
        }
    }
    assert.deepEqual([opened,denied],[7,42]);
    console.log('PASS · 49 yerel kart/parola eşleşmesi: 7 kabul, 42 ret');
}

async function newPage(browser){
    const page=await browser.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(origin+'/#account');
    await page.locator('#identity').waitFor();
    return page;
}
async function login(browser,card){
    const page=await newPage(browser);
    await page.selectOption('#identity',card.rol);
    await page.fill('#demoPass',card.parola);
    await button(page,'demo-login').click();
    await button(page,'backup').waitFor();
    return page;
}
async function nav(page,key,title){
    await page.locator('nav a[href="#'+key+'"]').click();
    await page.getByRole('heading',{name:title,exact:true}).waitFor();
}
async function prepare(page,index){
    await nav(page,'vote','Oy pusulası');
    await page.getByRole('radio').nth(index).check();
    await button(page,'prepare').click();
    await button(page,'cast').waitFor();
}
async function cast(page){
    await button(page,'cast').click();
    await page.getByRole('heading',{name:'Oyunuz kaydedildi'}).waitFor();
    return (await page.locator('main code').first().innerText()).trim();
}
async function track(page,receipt){
    await nav(page,'track','Makbuz takibi');
    await page.fill('#code',receipt.code);await button(page,'lookup').click();
    await page.getByText('Kayıt bulundu · Blok '+receipt.height+' · Kabul edildi',{exact:true}).waitFor();
    assert.equal(await page.locator('main code').innerText(),receipt.tx);
}

async function election(winner){
    const data=await fs.mkdtemp(path.resolve('.browser-test-roles-'));
    const env={...process.env,BLOCKVOTE_DATA:data,BLOCKVOTE_PORT:'4376',BLOCKVOTE_RPC_PORT:'8748'};
    const load=async name=>JSON.parse(await fs.readFile(path.join(data,name+'.json'),'utf8'));
    const server=spawn(process.execPath,['scripts/start.mjs'],{env,stdio:'ignore',windowsHide:true});
    let chrome,edge,matched=false;
    try{
        for(let i=0;i<100;i++){
            try{const own=await load('election');const m=await (await fetch(origin+'/api/meta')).json();matched=own.contract===m.contract;}catch{}
            if(matched || server.exitCode!==null)break;
            await delay(250);
        }
        assert.ok(matched,'Ayrı test seçimi başlatılamadı.');
        const {kartlar:cards,yönetici:admin}=await load('cards');
        if(winner===1)await matrix(cards,await load('vaults'));
        chrome=await chromium.launch({channel:'chrome'});
        edge=await chromium.launch({channel:'msedge'});
        const first=await login(chrome,cards[0]),second=await login(edge,cards[1]);
        const signer=await first.locator('main code').innerText();
        const official=await login(edge,cards[5]);
        await nav(first,'trustee','Görevli işlemleri');
        await first.getByText('Görevli anahtarınızla oturum açın.').waitFor();
        assert.equal(await button(first,'share').count(),0);
        await nav(official,'vote','Oy pusulası');
        await official.getByRole('heading',{name:'Seçmen oturumu gerekli'}).waitFor();
        assert.equal(await button(official,'prepare').count(),0);
        const denied=await fetch(origin+'/api/admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'close',key:''})});
        assert.equal(denied.status,400);assert.match((await denied.json()).error,/Yönetici anahtarı/);
        const before=await state();assert.equal(before.closed,null);assert.equal(before.casts.length,0);assert.ok(before.time<before.d.end);

        const rival=await login(edge,cards[0]);
        await prepare(rival,0);await prepare(first,winner);
        const firstCode=await cast(first);
        await button(rival,'cast').click();await rival.getByText(/Bu yetkiyle oy zaten kaydedildi/).waitFor();
        const [receipt]=(await state()).casts;
        assert.equal((await state()).casts.length,1);assert.equal(receipt.code,firstCode);
        await track(second,receipt);
        await prepare(second,winner);const secondCode=await cast(second);
        const both=(await state()).casts;
        assert.equal(both.length,2);assert.notEqual(firstCode,secondCode);
        assert.equal(new Set(both.map(r=>r.voter)).size,2);
        await track(first,both.find(r=>r.code===secondCode));

        await nav(first,'account','Oturumunuz');
        const download=first.waitForEvent('download');await button(first,'backup').click();
        const backup=path.join(data,'voter-backup.json');await (await download).saveAs(backup);
        const restored=await newPage(edge);
        await button(restored,'yol-yedek').click();
        await restored.setInputFiles('#backupFile',backup);await restored.fill('#importPass',cards[1].parola);
        await button(restored,'restore').click();await restored.getByText(/Anahtar açılamadı/).waitFor();
        assert.equal(await button(restored,'backup').count(),0);
        await restored.fill('#importPass',cards[0].parola);await button(restored,'restore').click();
        await restored.getByRole('heading',{name:'Oturumunuz'}).waitFor();
        assert.equal(await restored.locator('main code').innerText(),signer);
        await nav(restored,'vote','Oy pusulası');await restored.getByRole('heading',{name:'Oyunuz kaydedildi'}).waitFor();
        assert.equal(await restored.locator('main code').first().innerText(),firstCode);
        assert.equal(await restored.getByRole('radio').count(),0);
        assert.equal((await state()).casts.length,2);
        const third=await login(chrome,cards[2]);await prepare(third,winner-1);await cast(third);
        const adminPage=await newPage(chrome);await nav(adminPage,'admin','Seçim yönetimi');
        await adminPage.fill('#adminKey',admin);await button(adminPage,'admin-advance').click();await button(adminPage,'admin-confirm').click();await button(adminPage,'admin-close').click();await button(adminPage,'admin-confirm').click();
        await adminPage.getByRole('heading',{name:'Sayım',exact:true}).waitFor();
        // Kapalı sandıkta bir seçmen hâlâ yalnızca görevli oturumu açma ekranını görür.
        await nav(first,'trustee','Görevli işlemleri');await first.getByText('Görevli anahtarınızla oturum açın.').waitFor();
        assert.equal(await button(first,'share').count(),0);assert.deepEqual((await state()).shares,[]);
        for(const [i,browser] of [chrome,edge].entries()){
            const trustee=await login(browser,cards[i+5]);await button(trustee,'share').click();
            await trustee.getByText(/Katkınız kaydedildi/).waitFor();
        }
        await adminPage.reload();await adminPage.fill('#adminKey',admin);await button(adminPage,'admin-publish').click();await button(adminPage,'admin-confirm').click();
        await adminPage.getByRole('heading',{name:'Sonuç açıklandı'}).waitFor();
        const expected=winner===1?[1,2,0]:[0,1,2];
        const names=['Deniz Arın','Ekin Yalın','Meriç Işık'];
        await nav(adminPage,'result','Seçim sonuçları');
        await adminPage.getByText('En yüksek oy · '+names[winner],{exact:true}).waitFor();
        assert.deepEqual(await adminPage.locator('.results b').allTextContents(),names);
        assert.deepEqual((await adminPage.locator('.results span').allTextContents()).map(s=>parseInt(s,10)),expected);
        await button(adminPage,'verify').click();await adminPage.getByText(/3 pusulanın yetkisi/).waitFor();
        const cli=spawnSync(process.execPath,['scripts/verify.mjs','--anchor',path.join(data,'anchor.json')],{env,encoding:'utf8',windowsHide:true});
        assert.equal(cli.status,0);
        names.forEach((name,i)=>assert.ok(cli.stdout.split(/\r?\n/).includes(name+' '+expected[i])));
        console.log('PASS · Chrome '+chrome.version()+' / Edge '+edge.version()+' · makbuz, tek oy, rol sınırı ve yedek · '+names[winner]+' '+expected.join('/'));
    }finally{
        await Promise.all([chrome?.close(),edge?.close()]);
        if(matched)assert.equal(spawnSync(process.execPath,['scripts/control.mjs','stop'],{env,stdio:'ignore',windowsHide:true}).status,0);
        server.kill();
    }
}
await election(1);
await election(2);
