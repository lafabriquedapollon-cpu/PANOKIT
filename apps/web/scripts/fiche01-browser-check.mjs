import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chromium, webkit } from 'file:///tmp/panokit-playwright/node_modules/playwright/index.mjs';

const origin = 'http://127.0.0.1:3000';
const models = ['lettres-frontales','lettres-retroeclairees','caisson-rectangulaire','neon-led-flexible'];
const languages = ['fr','ar'];
const widths = [320,390,1440];
const evidence = process.env.FICHE_EVIDENCE || 'proof/fiche01';
await fs.mkdir(evidence, { recursive:true });
const engine = process.env.FICHE_BROWSER || 'chromium';
assert.ok(engine === 'chromium' || engine === 'webkit', 'supported browser');
const browser = await ({chromium,webkit}[engine]).launch({headless:true});
let assertions = 0;
const results = [];
const errors = [];
const equal = (a,b,m) => { assertions++; assert.equal(a,b,m); };
const ok = (a,m) => { assertions++; assert.ok(a,m); };
try {
  for (const lang of languages) {
    for (const width of widths) {
      for (const model of models) {
        const page = await browser.newPage({viewport:{width,height:844},hasTouch:width<600});
        const key = lang+'-'+width+'-'+model;
        page.on('pageerror', e=>errors.push(key+': '+e.message));
        const response = await page.goto(origin+'/catalogue/enseignes/lumineuses/'+model+'?lang='+lang,{waitUntil:'networkidle'});
        equal(response?.status(),200,key+' actual route');
        const doc = page.getByTestId('product-documentation');
        equal(await doc.count(),1,key+' documentation present');
        ok(await doc.isVisible(),key+' documentation visible');
        equal(await doc.getAttribute('dir'),lang==='ar'?'rtl':'ltr',key+' direction');
        equal(await doc.getAttribute('lang'),lang,key+' language');
        ok((await doc.innerText()).includes(lang==='ar'?'الوثائق التقنية':'Documentation technique'),key+' localized heading');
        equal(await doc.locator('a, input, button').count(),0,key+' no unpublished contact or file');
        equal(await page.getByTestId('industrial-documentation').count(),0,key+' admin not exposed');
        ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),key+' page width');
        ok(await doc.evaluate(el=>el.scrollWidth<=el.clientWidth+1),key+' document width');
        await page.locator('input[value="liberal"]').check();
        await page.locator('.j03-activity-select').selectOption('chirurgien-dentiste');
        const next = page.locator('.j03-action');
        if (width === 1440) {
          await next.focus();
          ok(await next.evaluate(el=>document.activeElement===el),key+' keyboard focus');
          await next.press('Enter');
        } else {
          await next.tap();
        }
        await page.locator('.j03-no-format').waitFor({state:'visible'});
        equal(await page.locator('.j03-no-format').count(),1,key+' factory gate closed');
        equal(await page.locator('.j03-form-panel a[href*="studio"],.j03-form-panel a[href*="devis"]').count(),0,key+' no quote or Studio bypass');
        equal(await doc.locator('a, input, button').count(),0,key+' no private data after activity');
        if(model==='caisson-rectangulaire')await page.screenshot({path:evidence+'/'+key+'.png',fullPage:true});
        results.push(key);
        await page.close();
      }
    }
  }
  equal(errors.length,0,'no browser runtime errors');
  console.log('FICHE01 PASS '+results.length+' configurations '+assertions+' assertions');
}finally{
  await fs.writeFile(evidence+'/report.json',JSON.stringify({sha:process.env.GITHUB_SHA,engine,assertions,results,errors,expectedConfigurations:24,scope:'actual public catalogue route only; admin route not available'},null,2));
  await browser.close();
}
