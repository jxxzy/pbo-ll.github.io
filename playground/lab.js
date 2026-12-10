'use strict';
const $ = id => document.getElementById(id);
let labs=[], current=null, sources={}, originals={}, activeFile='', connected=false, busy=false, loading=false, job=null, generation=0;
let browserAvailable=false, browserWorker=null, browserTimer=null;
let webAvailable=false, webLab=null;
const canBrowser=()=>browserAvailable&&current?.chapter<=7;
const canWebLab=()=>webAvailable&&current?.chapter>=8&&current?.chapter<=11;
const canSerial=()=>current?.chapter===12&&!!window.PBOSerialLab;
function closeWebLab(){
  if(webLab){webLab.dispose();webLab=null;}
  $('web-lab').hidden=true;
}
const key = chapter => 'pbo2-playground-v1:'+chapter;
const local = location.origin === 'http://127.0.0.1:8787';
const privateCloud=/^https:\/\/[a-z0-9-]+-8787\.app\.github\.dev$/.test(location.origin);
let sessionCode='';
try{sessionCode=sessionStorage.getItem('pbo-private-session')||'';}catch{}
$('private-session').hidden=!privateCloud;
$('session-code').value=sessionCode;
$('session-connect').onclick=()=>{sessionCode=$('session-code').value.trim();try{sessionStorage.setItem('pbo-private-session',sessionCode);}catch{}location.reload();};
function recordPractice(mode){try{localStorage.setItem('pbo-practice-v2:'+current.chapter,JSON.stringify({mode,at:new Date().toISOString()}));}catch{}}
function updateCloudLink(){
  const name=$('cloud-name').value.trim().toLowerCase();
  const valid=/^[a-z0-9][a-z0-9-]{2,95}$/.test(name)&&current?.chapter>=8&&current?.chapter<=11;
  $('cloud-preview').hidden=!valid;
  if(valid)$('cloud-preview').href='https://'+name+'-'+(5000+current.chapter)+'.app.github.dev/'+(current.chapter===8?'Barang':'');
}
try{$('cloud-name').value=localStorage.getItem('pbo-cloud-name')||'';}catch{}
$('cloud-name').oninput=()=>{try{localStorage.setItem('pbo-cloud-name',$('cloud-name').value.trim());}catch{}updateCloudLink();};
$('notes').oninput=()=>{if(current)try{localStorage.setItem('pbo-notes-v2:'+current.chapter,$('notes').value);}catch{}};
function downloadBlob(blob,name){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
$('export-output').onclick=()=>downloadBlob(new Blob([$('output').textContent+'\n\n'+$('response').textContent],{type:'text/plain'}),'pbo-bab-'+(current?.chapter||'lab')+'-output.txt');
async function exportProject(){
  if(!current||loading)return;
  const chapter=current.chapter;
  try{if(!window.JSZip)throw Error('ZIP library belum dimuat');const zip=new JSZip();for(const [name,code] of Object.entries(sources))zip.file(name,code);downloadBlob(await zip.generateAsync({type:'blob'}),'praktikum-bab-'+chapter+'.zip');}catch(e){$('state').textContent=e.message;}
}
$('project-export').onclick=exportProject;
$('project-import').onclick=()=>$('project-file').click();
$('project-file').onchange=async()=>{const input=$('project-file'), file=input.files[0], target=current, targetSources=sources;if(!file)return;try{
  if(!target||loading||busy)throw Error('Pilih bab yang siap terlebih dahulu.');
  if(!window.JSZip||file.size>1024*1024)throw Error('ZIP harus di bawah 1 MB.');
  const zip=await JSZip.loadAsync(file);const names=Object.values(zip.files).filter(x=>!x.dir).map(x=>x.name);
  if(names.length!==target.files.length||names.some(n=>!target.files.includes(n)))throw Error('ZIP harus memiliki daftar file project bab saat ini; gunakan ZIP hasil export.');
  const next={};let total=0;
  for(const name of names){const entry=zip.file(name);const originalName=entry.unsafeOriginalName??name;if(originalName!==name)throw Error('Path ZIP tidak aman.');const data=await entry.async('string');total+=data.length;if(total>512*1024)throw Error('Source terlalu besar.');next[name]=data;}
  if(current!==target||sources!==targetSources||loading||busy)throw Error('Bab atau draft berubah; ulangi impor ZIP.');
  if(!confirm('Ganti draft saat ini dengan isi ZIP?'))return;sources=next;persist();showFile(activeFile);$('state').textContent='Project diimpor';
}catch(e){$('state').textContent=e.message;}finally{input.value='';}};
$('save-snapshot').onclick=()=>{try{localStorage.setItem(key(current.chapter)+':snapshot',JSON.stringify({at:new Date().toISOString(),files:sources}));$('state').textContent='Snapshot tersimpan';}catch(e){$('state').textContent='Snapshot gagal: '+e.message;}};
$('restore-snapshot').onclick=()=>{try{const snap=JSON.parse(localStorage.getItem(key(current.chapter)+':snapshot')||'null');if(!snap)throw Error('Belum ada snapshot.');if(!confirm('Pulihkan snapshot '+snap.at+'?'))return;for(const name of current.files)if(typeof snap.files[name]==='string')sources[name]=snap.files[name];persist();showFile(activeFile);$('state').textContent='Snapshot dipulihkan';}catch(e){$('state').textContent=e.message;}};
$('open-fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('workspace').requestFullscreen();}catch(e){$('state').textContent='Fullscreen tidak tersedia.';}};
$('editor-font').onchange=()=>window.PBOEditor?.setFont(Number($('editor-font').value));
$('editor-format').onclick=()=>window.PBOEditor?.format();
$('lab-theme').onclick=()=>{const next=document.documentElement.dataset.theme==='light'?'dark':'light';document.documentElement.dataset.theme=next;window.PBOEditor?.theme(next);try{localStorage.setItem('ruang-kelas-theme',next);}catch{}};
try{const theme=localStorage.getItem('ruang-kelas-theme');if(['light','dark'].includes(theme))document.documentElement.dataset.theme=theme;}catch{}
window.addEventListener('pbo:editor-ready',()=>{if(activeFile)window.PBOEditor.show(activeFile,sources[activeFile],current.chapter);controls();window.PBOEditor.theme(document.documentElement.dataset.theme||'dark');});
const endpoint = path => '/lab-api/'+path;
async function request(path, data) {
  const headers=privateCloud?{'X-PBO-Session':sessionCode}:{};
  if(data!==undefined)headers['Content-Type']='application/json';
  const res=await fetch(endpoint(path),data===undefined?{cache:'no-store',headers}:{method:'POST',headers,body:JSON.stringify(data)});
  const result=await res.json();
  if(!res.ok) throw Error(result.error||'HTTP '+res.status);
  return result;
}
function controls(){
  window.PBOEditor?.setReadOnly(loading||!activeFile);
  $('project-export').disabled=!current||loading;
  $('project-import').disabled=!current||loading||busy;
  $('save-snapshot').disabled=!current||loading;
  $('restore-snapshot').disabled=!current||loading||busy;
  $('run').disabled=busy||loading||!current||(current.chapter<13&&!connected&&!canBrowser()&&!canWebLab()&&!canSerial());
  $('stdin-label').hidden=!current||current.chapter>7||(!connected&&canBrowser());
  $('run').title=current?.chapter>=13?'Buka lab virtual; source asli tersedia lewat Export ZIP':canSerial()?'Buka simulator serial (bukan WinForms asli)':connected?'Jalankan project .NET asli dengan Docker':canBrowser()?'Jalankan C# melalui WebAssembly':canWebLab()?'Buka praktikum browser (bukan kompilasi ASP.NET)':'Runner tidak tersedia';
  $('stop').disabled=!webLab&&((!connected&&!browserWorker)||!busy);
  $('chapter').disabled=busy||loading||!labs.length;
  for(const id of ['reset','copy','download','editor']) $(id).disabled=loading||!activeFile;
  $('send').disabled=!(current?.chapter===11&&(webLab||(job?.ready&&job?.running)));
  $('run').textContent=current?.chapter>=13?'▶ Buka Lab Virtual':canSerial()?'▶ Buka Simulator Serial':!connected&&current?.chapter>=8?'▶ Buka Lab Web':'▶ Run';
  $('web-notice').hidden=!current||current.chapter<8||current.chapter>11||connected;
  $('virtual-notice').hidden=!current||current.chapter<13;
  if(current?.chapter>=13)$('virtual-link').href='virtual-esp32.html?bab='+current.chapter;
}
function persist(){try{localStorage.setItem(key(current.chapter),JSON.stringify(sources));}catch(e){$('state').textContent='Penyimpanan browser tidak tersedia';}}
function showFile(file){
  activeFile=file; $('filename').textContent=file; $('mode').textContent=file.split('.').pop();
  $('editor').value=sources[file];window.PBOEditor?.show(file,sources[file],current?.chapter);
  for(const b of $('files').children) b.setAttribute('aria-current',String(b.dataset.file===file));
  controls();
}
async function load(chapter){
  if(busy||loading)return;
  closeWebLab(); loading=true; controls(); $('preview').hidden=true; job=null; $('output').textContent='Belum ada eksekusi.'; $('response').textContent='Jalankan Bab 11 terlebih dahulu.';
  try{
    const next=labs.find(x=>x.chapter===chapter); if(!next) throw Error('Bab tidak ditemukan');
    const id=String(chapter).padStart(2,'0');
    const pairs=await Promise.all(next.files.map(async file=>{
      const r=await fetch('../praktikum/bab-'+id+'/'+file.split('/').map(encodeURIComponent).join('/'));
      if(!r.ok) throw Error('Gagal membuka '+file);
      return [file,await r.text()];
    }));
    originals=Object.fromEntries(pairs); sources={...originals}; current=next;
    try{const saved=JSON.parse(localStorage.getItem(key(chapter))||'{}');for(const file of next.files)if(typeof saved[file]==='string') sources[file]=saved[file];}catch{}
    $('files').replaceChildren();
    for(const file of next.files){const b=document.createElement('button');b.type='button';b.textContent=file;b.dataset.file=file;b.onclick=()=>showFile(file);$('files').append(b);}
    $('lesson').href='../bab-'+chapter+'/'; $('api').hidden=chapter!==11; $('stdin-label').hidden=chapter>7;
    $('chapter').value=String(chapter);history.replaceState(null,'','?bab='+chapter);
    showFile('Program.cs');
    $('cloud-command').textContent='bash scripts/run-cloud-lab.sh '+chapter;
    $('cloud-preview').hidden=chapter<8;updateCloudLink();
    try{$('notes').value=localStorage.getItem('pbo-notes-v2:'+chapter)||'';}catch{$('notes').value='';}
    $('state').textContent=chapter>=13?'Siap • lab virtual tanpa hardware; unduh ZIP untuk project asli':canSerial()?'Siap • simulator serial; project asli hanya Windows':connected?(privateCloud?'Siap • Codespaces privat':'Siap • Docker lokal'):canBrowser()?'Siap • Compiler browser (WASM)':canWebLab()?'Siap • Lab web interaktif (SQLite WASM)':'Runner belum tersedia';
  }catch(e){current=null;activeFile='';$('files').replaceChildren();$('editor').value='';window.PBOEditor?.show('','',chapter);$('output').textContent=e.message;}
  finally{loading=false;controls();}
}
$('editor').addEventListener('input',()=>{if(activeFile){sources[activeFile]=$('editor').value;persist();}});
$('editor').addEventListener('keydown',e=>{if(e.key==='Tab'&&!e.shiftKey){e.preventDefault();const ed=e.target;ed.setRangeText('    ',ed.selectionStart,ed.selectionEnd,'end');ed.dispatchEvent(new Event('input'));}if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();if(!$('run').disabled)$('run').click();}});
$('chapter').onchange=()=>load(Number($('chapter').value));
$('reset').onclick=()=>{if(confirm('Kembalikan seluruh file bab ini ke source asli?')){sources={...originals};persist();showFile(activeFile);}};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(sources[activeFile]);$('state').textContent='Disalin';}catch{$('editor').select();$('state').textContent='Pilih Ctrl+C untuk menyalin';}};
$('download').onclick=()=>{const u=URL.createObjectURL(new Blob([sources[activeFile]],{type:'text/plain'}));const a=document.createElement('a');a.href=u;a.download=activeFile.split('/').pop();a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
async function poll(g){
  if(g!==generation)return;
  try{
    job=await request('status');
    if(g!==generation)return;
    $('output').textContent=job.output||'Menunggu output compiler…';
    $('state').textContent=job.state;
    busy=job.running;
    if(job.ready||(!job.running&&job.state==='Exit code 0'))recordPractice('Docker: '+job.state);
    if(job.ready&&job.running){$('preview').href=job.url;$('preview').hidden=false;}else $('preview').hidden=true;
    controls();if(busy)setTimeout(()=>poll(g),600);
  }catch(e){$('state').textContent='Koneksi runner terputus: '+e.message;busy=false;job=null;controls();}
}
function endBrowser(state,output){
  clearTimeout(browserTimer);browserWorker?.terminate();browserWorker=null;
  busy=false;$('state').textContent=state;
  if(output!==undefined)$('output').textContent=output;
  controls();
}
function runBrowser(){
  busy=true;$('preview').hidden=true;$('state').textContent='Memuat compiler WebAssembly…';
  $('output').textContent='Unduhan runtime pertama mungkin membutuhkan waktu.';
  try{
    const workerUrl=new URL('./browser-runner.js',location.href);
    browserWorker=new Worker(workerUrl);
    const worker=browserWorker;
    browserTimer=setTimeout(()=>endBrowser('Timeout','Compiler tidak siap dalam 180 detik.\n'+$('output').textContent),180000);
    worker.onmessage=({data})=>{
      if(browserWorker!==worker)return;
      if(data.type==='progress'){$('output').textContent+= '\n'+data.message;return;}
      if(data.type==='ready'){
        clearTimeout(browserTimer);browserTimer=setTimeout(()=>endBrowser('Timeout','Eksekusi dihentikan setelah 30 detik.'),30000);
        $('state').textContent='Compile / run (WASM)…';return;
      }
      if(data.type==='result'){
        const result=data.result;
        const diagnostics=(result.diagnostics||[]).map(d=>d.id+' '+d.severity+': '+d.message).join('\n');
        window.PBOEditor?.diagnostics('Program.cs',result.diagnostics||[],current.chapter,data.prefixLength||0);
        const success=result.success&&!result.stdErr?.trim();
        if(success)recordPractice('C# WASM: program selesai');
        endBrowser(success?'Eksekusi selesai (WASM)':result.success?'Runtime error / stderr':'Kompilasi gagal',[result.stdOut,result.stdErr,diagnostics].filter(Boolean).join('\n')||'(Tidak ada output)');
      }else if(data.type==='error')endBrowser('Eksekusi gagal',data.message);
    };
    worker.onerror=e=>endBrowser('Compiler gagal dimuat',e.message||('Worker gagal: '+(e.filename||workerUrl.href)+':'+(e.lineno||0)));
    worker.postMessage({code:sources['Program.cs'],debug:new URLSearchParams(location.search).has('debug')});controls();
  }catch(e){endBrowser('Compiler tidak tersedia',e.message);}
}
$('run').onclick=async()=>{
  if(current?.chapter>=13){location.assign('virtual-esp32.html?bab='+current.chapter);return;}
  if(canSerial()){if(webLab){$('web-lab').scrollIntoView({block:'nearest'});return;}closeWebLab();webLab=window.PBOSerialLab.open($('web-lab'),()=>recordPractice('Simulator serial sintetis'));$('state').textContent='Simulator serial aktif (bukan WinForms asli)';$('output').textContent='Data virtual 9600 baud. Jalankan project WinForms pada Windows untuk COM fisik.';controls();return;}
  if(!connected&&canBrowser()){runBrowser();return;}
  if(!connected&&canWebLab()){
    closeWebLab();busy=true;controls();
    try{webLab=await window.PBOBrowserLab.open(current.chapter,$('web-lab'),()=>recordPractice('Latihan SQLite browser (bukan ASP.NET)'));$('state').textContent='Lab web aktif (bukan ASP.NET runtime)';$('output').textContent='Lab browser aktif. SQLite berjalan nyata di WebAssembly; source C# tidak dikompilasi pada Bab 8–11. Untuk menjalankan perubahan C# asli gunakan Codespaces atau runner lokal.';}catch(e){$('output').textContent=e.message;$('state').textContent='Lab web gagal';}finally{busy=false;controls();}return;
  }
  busy=true;const g=++generation;controls();$('preview').hidden=true;$('output').textContent='Mengirim source ke Docker…';
  try{await request('run',{chapter:current.chapter,files:sources,stdin:$('stdin').value});await poll(g);}
  catch(e){busy=false;$('state').textContent='Gagal';$('output').textContent=e.message;controls();}
};
$('stop').onclick=async()=>{if(webLab){closeWebLab();$('state').textContent=canSerial()?'Simulator ditutup; dataset disimpan pada sesi browser':'Lab web ditutup';$('response').textContent='Buka lab lagi untuk memulai.';controls();return;}if(browserWorker){endBrowser('Dihentikan','Eksekusi browser dihentikan.');return;}try{await request('stop',{});}catch(e){$('state').textContent=e.message;}};
$('send').onclick=async()=>{try{const method=$('method').value;const payload={method,path:$('endpoint').value,body:['POST','PUT'].includes(method)?$('body').value:undefined};
  const started=performance.now();const result=webLab?webLab.request(payload):await request('api',payload);
  $('api-time').textContent=Math.round(performance.now()-started)+' ms';
  if(result.status>=200&&result.status<300)recordPractice(webLab?'Lab SQLite browser':'HTTP API asli');
  $('response').textContent=(webLab?'Respons lab (bukan HTTP server) ':'HTTP ')+result.status+'\n'+result.body;}catch(e){$('response').textContent=e.message;}};
(async()=>{
  try{const r=await fetch('manifest.json');if(!r.ok)throw Error('Manifest belum dibangun. Jalankan npm run build.');labs=await r.json();
    for(const lab of labs){const o=document.createElement('option');o.value=lab.chapter;o.textContent='Bab '+lab.chapter+' — '+lab.title;$('chapter').append(o);}
    if(local||privateCloud){try{const health=await request('health');connected=health.available;$('connection').textContent=connected?(privateCloud?'Codespaces privat • runtime .NET asli':'Runner lokal terhubung • Docker siap'):'Runner aktif, tetapi image Docker belum tersedia';if(connected)$('private-session').hidden=true;}catch(e){$('connection').textContent='Runner tidak tersedia: '+e.message;}}
    if(!connected){
      try{
        const asset=await fetch('./vendor/wasmsharp/index.js',{method:'HEAD',cache:'no-store'});
        browserAvailable=asset.ok&&!(asset.headers.get('content-type')||'').includes('text/html')&&typeof Worker!=='undefined'&&typeof WebAssembly!=='undefined';
      }catch{}
      webAvailable=typeof window.initSqlJs==='function'&&!!window.PBOBrowserLab;
      if(!privateCloud)$('connection').textContent='Mode online: '+(browserAvailable?'Bab 1–7 compiler C# WASM. ':'Compiler C# belum tersedia. ')+(webAvailable?'Bab 8–11 lab web interaktif SQLite WASM. ':'Lab web belum tersedia. ')+'Eksekusi ASP.NET asli melalui Codespaces atau runner lokal.';
    }
    $('setup').open=!connected&&!browserAvailable;
    const selection=Number(new URLSearchParams(location.search).get('bab'));
    let running=null;if(connected)try{running=await request('status');}catch{}
    const selected=running?.running&&labs.some(l=>l.chapter===running.chapter)?running.chapter:labs.some(l=>l.chapter===selection)?selection:labs[0].chapter;
    await load(selected);if(running?.running){busy=true;controls();await poll(++generation);}
  }catch(e){$('connection').textContent=e.message;controls();}
})();