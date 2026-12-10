'use strict';
(()=>{
 const q=id=>document.getElementById(id);
 const bab=new URLSearchParams(location.search).get('bab')==='14'?14:13;
 q('v-title').textContent='Bab '+bab+' — ML & ESP32 Virtual Lab';
 q('v-studio').href='./?bab='+bab;
 try{const theme=localStorage.getItem('ruang-kelas-theme');if(['light','dark'].includes(theme))document.documentElement.dataset.theme=theme;}catch{}
 q('v-theme').onclick=()=>{const next=document.documentElement.dataset.theme==='light'?'dark':'light';document.documentElement.dataset.theme=next;try{localStorage.setItem('ruang-kelas-theme',next)}catch{}};
 let dataset=null,model=null,connected=false,auto=false,timer=null,pwm=0,alarm=false,rows=[],logs=[],history=[];
 const sigmoid=x=>1/(1+Math.exp(-x));
 function parseCsv(text){
   const lines=text.trim().split(/\r?\n/);if(lines.shift()!=='Temperature,Label')throw Error('Header dataset tidak cocok');
   const data=lines.map(line=>{const [v,l,...rest]=line.split(',');const temp=Number(v);if(!v||!Number.isFinite(temp)||temp< -50||temp>150||!['Normal','Danger'].includes(l)||rest.length)throw Error('Baris dataset tidak valid');return [temp,l==='Danger'?1:0]});
   if(data.length!==200||data.filter(x=>x[1]===0).length!==103)throw Error('Jumlah/label dataset asli tidak cocok');return data;
 }
 function fit(train){
   const mean=train.reduce((s,r)=>s+r[0],0)/train.length;
   const scale=Math.sqrt(train.reduce((s,r)=>s+(r[0]-mean)**2,0)/train.length)||1;
   let w=0,b=0;for(let i=0;i<1800;i++){let dw=0,db=0;for(const [v,y] of train){const x=(v-mean)/scale,e=sigmoid(w*x+b)-y;dw+=e*x;db+=e;}w-=.15*(dw/train.length+.0005*w);b-=.15*db/train.length;}
   return {mean,scale,w,b};
 }
 const predict=(m,v)=>sigmoid(m.w*(v-m.mean)/m.scale+m.b);
 function train(){
   const train=[],test=[];
   for(const y of [0,1]){const group=dataset.filter(x=>x[1]===y);for(let i=group.length-1;i>0;i--){const j=((i*1664525+1013904223)>>>0)%(i+1);[group[i],group[j]]=[group[j],group[i]];}const n=Math.round(group.length*.2);test.push(...group.slice(0,n));train.push(...group.slice(n));}
   const evaluated=fit(train),cm=[0,0,0,0];for(const [v,y] of test)cm[y*2+(predict(evaluated,v)>=.5?1:0)]++;
   model=fit(dataset);
   q('v-report').textContent='Dataset asli: 200 sampel (103 Normal / 97 Danger)\nTraining: '+train.length+' | Holdout: '+test.length+'\nTN / FP / FN / TP: '+cm.join(' / ')+'\nAkurasi holdout: '+((cm[0]+cm[3])/test.length*100).toFixed(1)+'%\nModel akhir dilatih ulang pada 200 sampel. Regresi logistik browser, bukan SDCA ML.NET.';
   controls();
 }
 function log(msg){if(logs.length>=2000)logs.shift();logs.push(new Date().toISOString()+' [virtual_browser] '+msg);q('v-log').textContent=logs.slice(-100).join('\n');q('v-log').scrollTop=q('v-log').scrollHeight;controls();}
 function controls(){
   q('v-start').disabled=!dataset||connected;q('v-train').disabled=!dataset||connected;q('v-connect').disabled=!model||connected;q('v-disconnect').disabled=!connected;
   for(const id of ['v-send','v-cycle','v-auto'])q(id).disabled=!connected;
   for(const id of ['v-on','v-off','v-buzzer','v-apply','v-command-send','v-pwm','v-command'])q(id).disabled=!connected||auto;
   q('v-auto').checked=auto;q('v-cycle').textContent=timer?'Hentikan demo otomatis':'Mulai demo otomatis';
   q('v-export').disabled=!rows.length;q('v-export-log').disabled=!logs.length;
   q('v-fan').textContent=pwm+' / 255';q('v-alarm').textContent=alarm?'ON':'OFF';q('v-meter').value=pwm;q('v-duty').textContent=(pwm/255*100).toFixed(1)+'% duty cycle (bukan RPM)';
 }
 function command(raw){
   if(!connected)return;const cmd=raw.trim();log('TX '+cmd);
   if(cmd==='FAN_ON'){pwm=255;alarm=false;}
   else if(cmd==='FAN_OFF'){pwm=0;alarm=false;}
   else if(cmd==='ALARM'){pwm=255;alarm=true;}
   else if(cmd.startsWith('PWM:')){const s=cmd.slice(4);if(!/^\d{1,3}$/.test(s)||Number(s)>255){log('RX ERR:PWM');return;}pwm=Number(s);alarm=false;}
   else{log('RX ERR:COMMAND');return;}
   log('RX ACK:'+cmd);controls();
 }
 function sample(){
   if(!connected||!model)return;
   const field=q('v-temp'),v=Number(field.value);
   if(field.value===''||!field.checkValidity()||!Number.isFinite(v)||v< -50||v>150){log('RX ERR:TEMP');return;}
   log('RX Suhu: '+v);
   const p=predict(model,v),label=p>=.5?'Danger':'Normal';
   q('v-label').textContent=v+' °C — '+label;q('v-probability').textContent='Probabilitas Danger: '+(p*100).toFixed(1)+'% (model browser)';
   if(auto)command(label==='Danger'?'ALARM':'FAN_OFF');
   if(rows.length>=10000){q('v-status').textContent='Dataset penuh; ekspor sebelum reset.';return;}
   rows.push([new Date().toISOString(),v,label,p.toFixed(6),auto?'auto':'manual',pwm,alarm?'ON':'OFF','virtual_browser']);
   history.push(v);if(history.length>60)history.shift();const low=Math.min(...history)-1,high=Math.max(...history)+1;
   q('v-chart').setAttribute('points',history.map((n,i)=>(36+584*i/Math.max(1,history.length-1))+','+(135-120*(n-low)/(high-low))).join(' '));
   q('v-range').textContent='Min '+Math.min(...history)+' °C · Max '+Math.max(...history)+' °C';controls();
 }
 function stopCycle(){if(timer)clearInterval(timer);timer=null;}
 function disconnect(){stopCycle();if(connected)command('FAN_OFF');connected=auto=false;pwm=0;alarm=false;q('v-status').textContent='Terputus';controls();}
 function download(text,name,type){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
 function connect(){if(!model||connected)return;connected=true;q('v-status').textContent='Terhubung ke COM virtual 9600 baud';log('CONNECT virtual COM 9600');}
 q('v-train').onclick=train;q('v-connect').onclick=connect;q('v-start').onclick=()=>{if(!dataset||connected)return;if(!model)train();connect();};
 q('v-disconnect').onclick=disconnect;q('v-send').onclick=sample;
 q('v-auto').onchange=()=>{if(!connected)return;auto=q('v-auto').checked;command('FAN_OFF');controls();};
 q('v-cycle').onclick=()=>{if(!connected)return;if(timer)stopCycle();else{let i=0;const samples=[26,32.5,36,40.5,44,29.5];const tick=()=>{q('v-temp').value=String(samples[i++%samples.length]);sample();};tick();timer=setInterval(tick,2000);}controls();};
 q('v-on').onclick=()=>command('FAN_ON');q('v-off').onclick=()=>command('FAN_OFF');q('v-buzzer').onclick=()=>command('ALARM');
 q('v-apply').onclick=()=>command('PWM:'+q('v-pwm').value);q('v-command-send').onclick=()=>command(q('v-command').value);
 q('v-export').onclick=()=>download(['timestamp,temperature,label,probability_danger,mode,pwm,alarm,source',...rows.map(r=>r.join(','))].join('\r\n')+'\r\n','pbo-virtual-bab-'+bab+'.csv','text/csv');
 q('v-export-log').onclick=()=>download(logs.join('\n')+'\n','pbo-virtual-serial.txt','text/plain');
 q('v-clear').onclick=()=>{if((rows.length||logs.length)&&!confirm('Reset eksperimen? Ekspor hasil terlebih dahulu.'))return;disconnect();rows=[];logs=[];history=[];q('v-log').textContent='';q('v-label').textContent='Belum ada prediksi';q('v-probability').textContent='';q('v-chart').setAttribute('points','');q('v-range').textContent='';controls();};
 window.addEventListener('pagehide',disconnect);
 controls();
 async function loadDataset(){
   q('v-retry').hidden=true;q('v-report').textContent='Memuat dataset asli…';
   try{
     const embedded=q('v-dataset')?.textContent?.trim();
     if(embedded){dataset=parseCsv(embedded);}
     else{const response=await fetch('../praktikum/bab-13/temperature_data.csv',{cache:'no-cache'});if(!response.ok)throw Error('HTTP '+response.status);dataset=parseCsv(await response.text());}
     q('v-report').textContent='Dataset asli 200 sampel siap. Klik Mulai praktikum virtual atau Latih model browser.';
   }catch(e){dataset=null;q('v-report').textContent='Dataset gagal dimuat: '+e.message+'. Coba muat ulang dataset.';q('v-retry').hidden=false;}
   controls();
 }
 q('v-retry').onclick=loadDataset;void loadDataset();
})();