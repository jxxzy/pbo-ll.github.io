import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
const host='http://127.0.0.1:8765';
const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
let browser;
try{
  for(let i=0;i<50;i++){try{if((await fetch(host)).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
  browser=await chromium.launch({headless:true,...(process.env.PBO_CHROME?{executablePath:process.env.PBO_CHROME}:{})});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log('BROWSER',m.type(),m.text());});
  page.on('pageerror',e=>console.log('PAGE ERROR',e.message));
  page.on('requestfailed',req=>console.log('REQUEST FAILED',req.url(),req.failure()?.errorText));
  page.on('response',r=>{if(r.status()>=400)console.log('HTTP ERROR',r.status(),r.url());});
  const expected=['Karton','Validasi berhasil','Biskuit','Risiko:','Dictionary:','Kode barang sudah digunakan','Pemindai Barcode'];
  for(let chapter=1;chapter<=14;chapter++){
    await page.goto(host+'/bab-'+chapter+'/',{waitUntil:'domcontentloaded'});
    await page.locator('.practice-download a[href*="playground/?bab="]').waitFor({state:'attached'});
  }
  await page.goto(host+'/bab-12/');
  await page.fill('#hardware-board','CI test board');
  await page.selectOption('[data-test-id="board"] select','PASS');
  await page.fill('[data-test-id="board"] textarea','CI synthetic UI check, not physical test');
  await page.reload();
  assert.equal(await page.inputValue('#hardware-board'),'CI test board');
  assert.equal(await page.inputValue('[data-test-id="board"] select'),'PASS');
  assert.match(await page.locator('#hardware-summary').textContent(),/1 PASS/);
  const [uat]=await Promise.all([page.waitForEvent('download'),page.click('#hardware-export')]);
  assert.equal(uat.suggestedFilename(),'laporan-uat-esp32.txt');
  assert.match(await readFile(await uat.path(),'utf8'),/CI synthetic UI check/);
  page.once('dialog',d=>d.accept());await page.click('#hardware-reset');
  assert.match(await page.locator('#hardware-summary').textContent(),/13 belum diuji/);
  console.log('PASS hardware checklist UI persistence and export');
  await page.goto(host+'/');
  await page.locator('#academy-chapters details').first().waitFor();
  assert.equal(await page.locator('#academy-chapters details').count(),14);
  await page.fill('#cx-name','TesObjek');await page.click('#cx-create');assert.match(await page.locator('#cx-object').textContent(),/TesObjek/);
  await page.fill('#cx-new-stock','-1');await page.click('#cx-update');assert.match(await page.locator('#cx-enc').textContent(),/ArgumentException/);
  await page.selectOption('#academy-bookmark-chapter','11');await page.click('#academy-bookmark-add');assert.match(await page.locator('#academy-bookmarks').textContent(),/Bab 11/);
  await page.selectOption('#academy-note-chapter','11');await page.fill('#academy-note','CI note');await page.click('#academy-note-save');assert.equal(await page.evaluate(()=>localStorage.getItem('pbo-notes-v2:11')),'CI note');
  assert.equal(await page.locator('#academy-scores tr').count(),14);
  await page.click('#academy-start');await page.click('#academy-pause');assert.match(await page.locator('#academy-timer-status').textContent(),/Dijeda/);
  await page.goto(host+'/bab-11/');await page.locator('#academy-search').fill('REST API');await page.locator('#academy-search-results a').first().waitFor();assert.match(await page.locator('#academy-search-results').textContent(),/Bab 11/);await page.locator('#academy-bookmark-this').waitFor();assert.match(await page.locator('#academy-bookmark-this').textContent(),/tersimpan/);
  console.log('PASS academy navigation, concept lab, bookmarks, notes, assessment and timer');
  await page.goto(host+'/playground/?bab=1&debug=1');
  await page.locator('#run:enabled').waitFor({timeout:30000});
  await page.locator('#monaco-editor .monaco-editor').waitFor({timeout:30000});
  const failures=[];
  for(let chapter=1;chapter<=7;chapter++){
    try{
    await page.selectOption('#chapter',String(chapter));
    await page.locator('#run:enabled').waitFor({timeout:30000});
    await page.click('#run');
    // Fail promptly and print the actual accumulated boot-stage diagnostics.
    try{await page.locator('#run:enabled').waitFor({timeout:90000});}catch(e){console.error('Compiler startup trace:',await page.locator('#output').textContent());throw e;}
    const state=await page.locator('#state').textContent(), output=await page.locator('#output').textContent();
    assert.match(state,/Eksekusi selesai/,'Bab '+chapter+': '+output);
    assert.ok(output.includes(expected[chapter-1]),'Bab '+chapter+': '+output);
    if(chapter===6)assert.ok(output.includes('BRG002\tLabel\t75'),'Bab 6: file read/write not demonstrated');
    console.log('PASS browser C# Bab '+chapter);
    }catch(e){failures.push('Bab '+chapter+': '+e.message);console.error('FAIL browser C#',chapter,e.message);await page.goto(host+'/playground/?bab='+chapter);await page.locator('#run:enabled').waitFor({timeout:30000});}
  }
  for(let chapter=8;chapter<=11;chapter++){
    await page.selectOption('#chapter',String(chapter));
    await page.locator('#run:enabled').waitFor();
    await page.click('#run');await page.locator('#web-lab table').waitFor({timeout:30000});
    if(chapter===8)assert.match(await page.locator('#web-lab').textContent(),/Box Kardus/);
    if(chapter===9||chapter===10){
      for(const [name,value] of Object.entries({kodeBarang:'CI001',namaBarang:'BrowserCI',jumlahStok:'5',kategori:'Testing'}))await page.locator('#web-lab input[name="'+name+'"]').fill(value);
      await page.locator('#web-lab button[type=submit]').click();assert.match(await page.locator('#web-lab tbody').textContent(),/BrowserCI/);
    }
    if(chapter===11){
      await page.selectOption('#method','POST');
      await page.fill('#body',JSON.stringify({kodeBarang:'CI001',namaBarang:'BrowserAPI',jumlahStok:3,kategori:'Testing'}));
      await page.click('#send');assert.match(await page.locator('#response').textContent(),/201/);
      await page.selectOption('#method','GET');await page.click('#send');assert.match(await page.locator('#response').textContent(),/BrowserAPI/);
      await page.selectOption('#method','PUT');await page.fill('#endpoint','/api/barangapi/1');await page.fill('#body',JSON.stringify({kodeBarang:'CI001',namaBarang:'BrowserEdit',jumlahStok:4,kategori:'Testing'}));await page.click('#send');assert.match(await page.locator('#response').textContent(),/204/);
      await page.selectOption('#method','DELETE');await page.click('#send');assert.match(await page.locator('#response').textContent(),/204/);
    }
    console.log('PASS browser SQLite Bab '+chapter);
  }
  await page.selectOption('#chapter','12');await page.locator('#run:enabled').waitFor();await page.click('#run');
  await page.click('#serial-connect');await page.click('#serial-log');await page.click('#serial-send');
  assert.match(await page.locator('#serial-value').textContent(),/NORMAL/);
  await page.fill('#serial-temp','40');await page.click('#serial-send');assert.match(await page.locator('#serial-value').textContent(),/BAHAYA/);
  await page.click('#serial-invalid');assert.match(await page.locator('#serial-count').textContent(),/2 baris/);
  await page.click('#serial-log');await page.click('#serial-send');assert.match(await page.locator('#serial-count').textContent(),/2 baris/);
  await page.click('#serial-auto');await page.waitForTimeout(2100);await page.click('#serial-auto');
  assert.match(await page.locator('#serial-count').textContent(),/2 baris/);
  const [csv]=await Promise.all([page.waitForEvent('download'),page.click('#serial-export')]);assert.equal(csv.suggestedFilename(),'data_suhu_simulasi.csv');const csvContent=await readFile(await csv.path(),'utf8');assert.match(csvContent,/timestamp,suhu_celsius,label,ambang_celsius,sumber/);assert.match(csvContent,/36\.2,normal,40,simulasi/);assert.match(csvContent,/40\.0,bahaya,40,simulasi/);
  await page.click('#serial-connect');await page.selectOption('#serial-baud','115200');await page.click('#serial-connect');await page.click('#serial-send');assert.match(await page.locator('#serial-status').textContent(),/Baud tidak cocok/);
  await page.click('#serial-connect');await page.click('#stop');console.log('PASS browser serial simulator Bab 12');
  await page.setViewportSize({width:390,height:844});await page.reload();
  await page.locator('#run:enabled').waitFor();
  const overflow=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:window.innerWidth,elements:[...document.querySelectorAll('body *')].filter(el=>!el.closest('.monaco-editor,.table-scroll')&&el.getBoundingClientRect().right>window.innerWidth+2).slice(0,12).map(el=>({tag:el.tagName,id:el.id,cls:String(el.className).slice(0,80),width:Math.round(el.getBoundingClientRect().width)}))}));
  assert.ok(overflow.width<=overflow.viewport+2,'Mobile horizontal overflow: '+JSON.stringify(overflow));
  console.log('PASS mobile smoke');
  await page.setViewportSize({width:1280,height:900});
  await page.goto(host+'/playground/esp32.html');
  await page.click('#ml-train');assert.match(await page.locator('#ml-report').textContent(),/Holdout: 8/);
  await page.fill('#ml-input','55');await page.click('#ml-predict');assert.match(await page.locator('#ml-result').textContent(),/BAHAYA/);
  await page.click('#live-demo');assert.match(await page.locator('#live-value').textContent(),/36.2/);assert.notEqual(await page.locator('#live-line').getAttribute('points'),'');
  const [liveCsv]=await Promise.all([page.waitForEvent('download'),page.click('#live-export')]);assert.match(await readFile(await liveCsv.path(),'utf8'),/demo_sintetis/);
  await page.click('#live-disconnect');assert.match(await page.locator('#live-status').textContent(),/Terputus/);
  const mock=await browser.newPage();
  await mock.addInitScript(()=>{const fake=new EventTarget();const port=new EventTarget();port.open=async()=>{port.readable=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('Suhu: 39.'));c.enqueue(new TextEncoder().encode('99\nBAD\nSuhu: 40\n'));}});};port.close=async()=>{};fake.requestPort=async()=>port;Object.defineProperty(navigator,'serial',{value:fake,configurable:true});});
  await mock.goto(host+'/playground/esp32.html');await mock.click('#live-connect');
  await mock.waitForFunction(()=>document.querySelector('#live-stats').textContent.includes('2 baris CSV'));
  assert.match(await mock.locator('#live-value').textContent(),/BAHAYA/);assert.match(await mock.locator('#live-stats').textContent(),/1 data ditolak/);
  await mock.click('#live-disconnect');await mock.waitForFunction(()=>document.querySelector('#live-status').textContent==='Terputus');await mock.close();
  console.log('PASS advanced live lab demo, ML, CSV and mocked Web Serial (no physical hardware)');

 // Workspace theme must follow the application even when OS preference differs.
 {
 const themed=await browser.newPage({viewport:{width:1280,height:900},colorScheme:'dark'});
 try{
   await themed.goto(host);
   const theme=themed.locator('#theme-toggle');
   const launcher=themed.locator('.academy-unified-tools > button');
   const dialog=themed.locator('.academy-unified-tools dialog');
   const mode=()=>themed.locator('html').getAttribute('data-theme');
   const scheme=()=>dialog.evaluate(node=>getComputedStyle(node).colorScheme);
   await theme.waitFor();
   if(await mode()!=='light')await theme.click();
   assert.equal(await mode(),'light');
   await launcher.click();await dialog.waitFor();
   assert.equal(await scheme(),'light','Workspace must respect application light theme');
   await themed.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
   await themed.emulateMedia({colorScheme:'light'});
   await theme.click();
   assert.equal(await mode(),'dark');
   await launcher.click();await dialog.waitFor();
   assert.equal(await scheme(),'dark','Workspace must respect application dark theme');
   await themed.reload();await launcher.click();await dialog.waitFor();
   assert.equal(await mode(),'dark');assert.equal(await scheme(),'dark');
   await themed.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
 }finally{await themed.close()}
 console.log('PASS workspace application theme overrides OS preference and persists');
 }

 // Bab 13–14 are real source projects, not browser ML.NET or WinForms runtimes.
 {
 const projects=await browser.newPage({viewport:{width:1280,height:900}});
 try{
   for(const n of [13,14]){
     await projects.goto(host+'/playground/?bab='+n);
     await projects.locator('#run:enabled').waitFor();
     assert.equal(await projects.locator('#chapter').inputValue(),String(n));
     assert.match(await projects.locator('#state').textContent(),/lab virtual/);
     assert.match(await projects.locator('#run').textContent(),/Buka Lab Virtual/);
     const [zip]=await Promise.all([projects.waitForEvent('download'),projects.click('#project-export')]);
     assert.equal(zip.suggestedFilename(),'praktikum-bab-'+n+'.zip');
     const encoded=(await readFile(await zip.path())).toString('base64');
     const names=await projects.evaluate(async encoded=>Object.values((await JSZip.loadAsync(encoded,{base64:true})).files).filter(f=>!f.dir).map(f=>f.name),encoded);
     assert.ok(names.includes('Program.cs')&&names.includes('README.md'));
     for(const name of n===13?['temperature_data.csv','MonitorLatih.csproj','Gui/GudangMonitorApp.csproj']:['GudangMonitorApp.csproj','esp32/esp32.ino'])assert.ok(names.includes(name),name+' missing');
     await Promise.all([projects.waitForURL('**/virtual-esp32.html?bab='+n),projects.click('#run')]);
     await projects.locator('#v-train:enabled').waitFor();
   }
 }finally{await projects.close()}
 console.log('PASS Bab 13–14 editor, native-only mode and full ZIP export');
 }

 // Virtual ESP32: original dataset, real browser training, simulated serial and actuators.
 {
 const virtual=await browser.newPage({viewport:{width:390,height:844}});
 try{
   await virtual.route('**/praktikum/bab-13/temperature_data.csv',route=>route.abort());
   await virtual.goto(host+'/playground/virtual-esp32.html?bab=14');
   await virtual.locator('#v-train:enabled').waitFor();
   await virtual.click('#v-train');
   assert.match(await virtual.locator('#v-report').textContent(),/200 sampel/);
   await virtual.click('#v-connect');
   await virtual.check('#v-auto');
   await virtual.fill('#v-temp','44');
   await virtual.click('#v-send');
   assert.match(await virtual.locator('#v-label').textContent(),/Danger/);
   assert.equal(await virtual.locator('#v-fan').textContent(),'255 / 255');
   assert.equal(await virtual.locator('#v-alarm').textContent(),'ON');
   await virtual.fill('#v-temp','26');await virtual.click('#v-send');
   assert.match(await virtual.locator('#v-label').textContent(),/Normal/);
   assert.equal(await virtual.locator('#v-fan').textContent(),'0 / 255');
   assert.equal(await virtual.locator('#v-alarm').textContent(),'OFF');
   await virtual.uncheck('#v-auto');
   await virtual.fill('#v-pwm','128');await virtual.click('#v-apply');
   assert.equal(await virtual.locator('#v-fan').textContent(),'128 / 255');
   await virtual.fill('#v-command','PWM:999');await virtual.click('#v-command-send');
   assert.match(await virtual.locator('#v-log').textContent(),/ERR:PWM/);
   assert.equal(await virtual.locator('#v-fan').textContent(),'128 / 255');
   const [csv]=await Promise.all([virtual.waitForEvent('download'),virtual.click('#v-export')]);
   const evidence=await readFile(await csv.path(),'utf8');
   assert.match(evidence,/virtual_browser/);assert.match(evidence,/44,Danger/);assert.match(evidence,/26,Normal/);
   await virtual.click('#v-disconnect');assert.equal(await virtual.locator('#v-fan').textContent(),'0 / 255');
   await virtual.reload();await virtual.click('#v-start');assert.match(await virtual.locator('#v-report').textContent(),/200 sampel/);assert.match(await virtual.locator('#v-status').textContent(),/Terhubung ke COM virtual/);
   assert.equal(await virtual.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
 }finally{await virtual.close()}
 console.log('PASS virtual Bab 13–14 training, classification, automatic/manual actuator, invalid PWM and CSV');
 }

 // Shared Academy workspace: actual user interactions, persistence and mobile layout.
 {
 const shared=await browser.newPage({viewport:{width:390,height:844}});
 await shared.goto(host);const launcher=shared.locator('.academy-unified-tools > button');
 await launcher.click();const dialog=shared.locator('.academy-unified-tools dialog');
 await dialog.getByLabel('Catatan',{exact:true}).fill('Catatan CI Academy');
 await shared.reload();await launcher.click();
 assert.equal(await dialog.getByLabel('Catatan',{exact:true}).inputValue(),'Catatan CI Academy');
 await dialog.getByRole('button',{name:'Checklist',exact:true}).click();
 await dialog.getByLabel('Target',{exact:true}).fill('Latihan CI');
 await dialog.getByRole('button',{name:'Tambah target',exact:true}).click();
 await dialog.getByLabel('Latihan CI',{exact:true}).check();
 assert.match(await dialog.textContent(),/1 \/ 1 selesai/);
 await dialog.getByRole('button',{name:'Flashcard',exact:true}).click();
 await dialog.getByLabel('Pertanyaan',{exact:true}).fill('2+2?');
 await dialog.getByLabel('Jawaban',{exact:true}).fill('4');
 await dialog.getByRole('button',{name:'Tambah kartu',exact:true}).click();
 await dialog.getByRole('button',{name:'Lihat jawaban',exact:true}).click();
 assert.equal(await dialog.locator('.academy-flashcard').textContent(),'4');
 await dialog.getByRole('button',{name:'Fokus',exact:true}).click();
 await dialog.getByLabel('Menit (1–120)',{exact:true}).fill('1');
 await dialog.getByRole('button',{name:'Mulai fokus',exact:true}).click();
 await dialog.getByRole('button',{name:'Jeda',exact:true}).click();
 await dialog.getByRole('button',{name:'Lanjutkan',exact:true}).click();
 await dialog.getByRole('button',{name:'Reset timer',exact:true}).click();
 await dialog.getByRole('button',{name:'Backup',exact:true}).click();
 const download=shared.waitForEvent('download');await dialog.getByRole('button',{name:'Ekspor JSON',exact:true}).click();
 assert.equal((await download).suggestedFilename(),'academy-workspace.json');
 await dialog.getByLabel('Impor backup JSON',{exact:true}).setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{}')});
 await dialog.getByRole('status').getByText('Backup tidak valid; data lama tidak berubah').waitFor();
 assert.equal(await shared.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
 await shared.keyboard.press('Escape');assert.equal(await dialog.isVisible(),false);
 await shared.close();console.log('PASS shared Academy workspace interactions and persistence');
 }
  assert.equal(failures.length,0,failures.join('\n'));
}finally{await browser?.close();server.kill();}
