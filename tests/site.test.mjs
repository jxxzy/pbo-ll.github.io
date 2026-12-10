import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
const read=p=>readFile(p,'utf8');
const exists=async p=>(await stat(p)).isFile();
test('all 14 built chapters have valid metadata, projects and PDFs',async()=>{
  const meta=JSON.parse(await read('content/chapters/chapters.json'));
  const labs=JSON.parse(await read('dist/playground/manifest.json'));
  assert.deepEqual(meta.map(x=>x.chapter),Array.from({length:14},(_,i)=>i+1));
  assert.deepEqual(labs.map(x=>x.chapter),meta.map(x=>x.chapter));
  for(const lab of labs){
    assert.ok(lab.files.includes('Program.cs'));
    assert.ok(lab.files.some(x=>x.endsWith('.csproj')));
    const dir='dist/praktikum/bab-'+String(lab.chapter).padStart(2,'0');
    for(const file of lab.files){assert.ok(!file.includes('..'));assert.ok(!/\.db(?:-|$)/.test(file));assert.ok(await exists(path.join(dir,file)));}
    const html=await read('dist/bab-'+lab.chapter+'/index.html');
    assert.match(html,/playground\/\?bab=/);assert.doesNotMatch(html,/\{\{[A-Z_]+\}\}/);
    const chapter=JSON.parse(await read('content/chapters/chapter-'+lab.chapter+'.json'));
    assert.ok(chapter.practice.steps.length>0);assert.ok(chapter.assessments.pretest.essay.length>0);assert.ok(chapter.assessments.posttest.essay.length>0);
    const entry=meta.find(x=>x.chapter===lab.chapter);
    try { const pdf=await readFile('dist/'+entry.file); assert.equal(pdf.subarray(0,4).toString(),'%PDF'); }
    catch(e){ if(e.code!=='ENOENT'||!entry.sourcePending)throw e; assert.match(html,/PDF asli belum/); }
  }
});
test('native Bab 11 dashboard and health assets are present',async()=>{
  assert.ok(await exists('dist/praktikum/bab-11/wwwroot/index.html'));
  const src=await read('praktikum/bab-11/Program.cs');
  assert.match(src,/MapOpenApi/);assert.match(src,/UseSwaggerUI/);assert.match(src,/MapGet\("\/health"/);
});

test('Bab 12 has Windows project, ESP32 and simulator assets',async()=>{assert.match(await read('dist/praktikum/bab-12/PraktikumBab12.csproj'),/net8\.0-windows/);assert.match(await read('dist/praktikum/bab-12/esp32/esp32.ino'),/Serial\.begin\(9600\)/);assert.match(await read('dist/playground/serial-lab.js'),/PBOSerialLab/);const bank=JSON.parse(await read('content/chapters/assessment-12.json'));assert.deepEqual(bank.pretest.map(x=>x.answer),[1,2]);assert.deepEqual(bank.posttest.map(x=>x.answer),[2]);});

test('Bab 12 physical ESP32 guide and checklist',async()=>{const page=await read('dist/bab-12/index.html');assert.match(page,/Praktik fisik 8/);assert.match(page,/id="hardware-checklist"/);assert.equal((page.match(/class="recall-box hardware-case"/g)||[]).length,13);assert.match(await read('dist/praktikum/bab-12/esp32_uat/esp32_uat.ino'),/Suhu: 39\.99/);assert.ok(await exists('dist/praktikum/bab-12/LAPORAN-UAT-ESP32.md'));assert.doesNotMatch(await read('dist/bab-11/index.html'),/id="hardware-checklist"/);});

test('Bab 12 advanced lab, WPF, sensor and evidence instructions',async()=>{const page=await read('dist/bab-12/index.html');assert.match(page,/playground\/esp32.html/);assert.match(await read('dist/playground/esp32-live.js'),/navigator.serial.requestPort/);assert.match(await read('dist/praktikum/bab-12/wpf/GudangMonitorWpf.csproj'),/<UseWPF>true/);assert.match(await read('dist/praktikum/bab-12/esp32_sensor/esp32_sensor.ino'),/DallasTemperature/);assert.match(await read('dist/praktikum/bab-12/evidence/README.md'),/belum diuji/);});

test('Imported VS Code project and original sketch included',async()=>{const root='dist/praktikum/bab-12/vscode/';assert.match(await read(root+'GudangMonitorApp/Form1.cs'),/DangerTemperature = 37\.5/);assert.match(await read(root+'GudangMonitorApp/Form1.Designer.cs'),/btnStartLogging/);assert.match(await read(root+'esp32_suhu/esp32_suhu.ino'),/float suhu = 36\.2/);assert.match(await read('dist/bab-12/index.html'),/Project VS Code \/ Copilot pengguna/);});

 test('Bab 13–14 native sources and dataset',async()=>{const data=(await read('dist/praktikum/bab-13/temperature_data.csv')).trim().split(/\r?\n/);assert.equal(data.length,201);assert.equal(data.filter(x=>x.endsWith(',Normal')).length,103);assert.equal(data.filter(x=>x.endsWith(',Danger')).length,97);assert.match(await read('dist/praktikum/bab-13/Program.cs'),/SdcaMaximumEntropy/);assert.match(await read('dist/praktikum/bab-14/Program.cs'),/FAN_OFF/);assert.match(await read('dist/praktikum/bab-14/esp32/esp32.ino'),/ledcAttach/);for(const n of [13,14]){const b=JSON.parse(await read('content/chapters/assessment-'+n+'.json'));assert.equal(b.pretest.length,2);assert.equal(b.posttest.length,1);}});
