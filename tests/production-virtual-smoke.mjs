import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base='https://jxxzy.github.io/pbo-ll.github.io/';
const expected=process.env.GITHUB_SHA;
assert.match(expected||'',/^[a-f0-9]{40}$/);
let verified=false;
for(let attempt=0;attempt<12;attempt++){
  try{
    const response=await fetch(base+'release.json?sha='+expected+'&attempt='+attempt,{cache:'no-store',signal:AbortSignal.timeout(15000)});
    if(response.ok&&(await response.json()).sha===expected){verified=true;break;}
  }catch(e){console.log('Public release not reachable yet: '+e.message);}
  await new Promise(resolve=>setTimeout(resolve,10000));
}
assert.ok(verified,'Public Pages has not served the expected release SHA');
const browser=await chromium.launch({headless:true,...(process.env.PBO_CHROME?{executablePath:process.env.PBO_CHROME}:{})});
try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const n of [13,14]){
    const response=await page.goto(base+'bab-'+n+'/?release='+expected);
    assert.ok(response?.ok(),'Public lesson unavailable: '+n);
    const link=page.locator('a[href*="virtual-esp32.html?bab='+n+'"]').first();
    await link.waitFor();await link.click();
    await page.waitForURL('**/virtual-esp32.html?bab='+n);
    await page.locator('#v-start:enabled').waitFor({timeout:30000});
    await page.click('#v-start');
    assert.match(await page.locator('#v-status').textContent(),/Terhubung ke COM virtual/);
    await page.check('#v-auto');await page.fill('#v-temp','44');await page.click('#v-send');
    assert.match(await page.locator('#v-label').textContent(),/Danger/);
    assert.equal(await page.locator('#v-fan').textContent(),'255 / 255');
    await page.fill('#v-temp','26');await page.click('#v-send');
    assert.match(await page.locator('#v-label').textContent(),/Normal/);
    assert.equal(await page.locator('#v-fan').textContent(),'0 / 255');
    await page.click('#v-disconnect');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
    console.log('PASS public deployed virtual lab Bab '+n+' at '+page.url());
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
