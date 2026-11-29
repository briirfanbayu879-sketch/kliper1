const $ = s => document.querySelector(s);
const videoInput = $('#videoInput'), dropZone = $('#dropZone'), workspace = $('#workspace');
const previewVideo = $('#previewVideo');
let sourceFile = null, sourceURL = null, selectedMoment = null, clipDuration = 30, scanBusy = false, generatedURL = null, activeFilter = 'all';
const state = { moments: [], allMoments: [] };

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const fmt=sec=>{sec=Math.max(0,Math.floor(sec||0));const h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=sec%60;return h?`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`:`${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(window.__toast);window.__toast=setTimeout(()=>el.classList.remove('show'),2600)}
function escapeHTML(s){return String(s).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}
function updateProgress(p,msg){$('#scanPercent').textContent=Math.round(p)+'%';$('#progressBar').style.width=Math.round(p)+'%';$('#scanMessage').textContent=msg}

function captionFor(m){
  const d={
    'Jumpscare':'Jumpscare mendadak bikin suasana langsung berubah. Reaksi pemainnya justru bikin momen ini makin pecah.',
    'Terkejut':'Kejadian tidak terduga datang tiba-tiba dan langsung memancing reaksi pemain.',
    'Panik':'Situasi makin tegang sampai pemain mulai panik dan kehilangan kontrol.',
    'Dikejar':'Tensi naik saat pemain dikejar dan harus bereaksi cepat menghadapi situasi berbahaya.',
    'Mati / Gagal':'Semuanya terlihat aman sampai keputusan terakhir malah berujung gagal total.',
    'Reaksi Emosi':'Reaksi pemain menjadi bagian paling kuat dari momen ini setelah kejadian di dalam game.',
    'Kejadian Mengejutkan':'Ada perubahan mendadak yang membuat momen ini jauh lebih menarik daripada gameplay biasa.',
    'Lucu / Punchline':'Kejadian dan reaksi di bagian ini punya timing yang pas untuk jadi punchline.',
    'Gameplay Menarik':'Bagian ini memiliki kombinasi kejadian dan intensitas yang lebih kuat dibanding gameplay biasa.'
  };return d[m.category]||d['Gameplay Menarik'];
}
function hashtags(m){
  const base=['#gaming','#shorts','#tiktokgaming','#reels'];
  if(/jumpscare|surprise/i.test(m.category))base.push('#jumpscare','#gamehoror');
  else if(/funny|reaction/i.test(m.category))base.push('#lucu','#gamingreaction');
  else if(/chase|danger/i.test(m.category))base.push('#horror','#gaming');
  return [...new Set(base)].join(' ');
}
function classifyMoment(s){
  // Evidence-gated labels: audio/visual spikes alone are not enough to call a scene a jumpscare.
  const a=s.audio||0, aj=s.audioJump||0, v=s.visualJump||0, motion=s.motion||0;
  const event=s.event||0, build=s.build||0, react=s.reaction||0, novelty=s.novelty||0;
  if(aj>.42 && event>.34 && react>.38 && (v>.16 || motion>.30)) return 'Jumpscare';
  if(aj>.30 && react>.48 && event>.28) return 'Terkejut';
  if(build>.40 && a>.30 && (react>.48 || event>.40)) return 'Panik';
  if(motion>.48 && build>.30 && event>.32) return 'Dikejar';
  if(event>.48 && a<.30 && motion>.28) return 'Mati / Gagal';
  if(react>.62 && (a>.30 || aj>.20)) return 'Reaksi Emosi';
  if(novelty>.55 && event>.38) return 'Kejadian Mengejutkan';
  if(react>.48 && event>.36) return 'Lucu / Punchline';
  return 'Gameplay Menarik';
}
function categoryKey(cat){
  return ({'Jumpscare':'jumpscare','Terkejut':'surprise','Panik':'panic','Dikejar':'chase','Mati / Gagal':'death','Reaksi Emosi':'angry','Kejadian Mengejutkan':'surprise','Lucu / Punchline':'funny','Gameplay Menarik':'funny'})[cat]||'all';
}
function categoryScore(s,key){
  const vals={
    jumpscare:s.audioJump*.38+s.visualJump*.22+s.event*.20+s.reaction*.20,
    surprise:s.audioJump*.30+s.event*.30+s.reaction*.25+s.novelty*.15,
    panic:s.audio*.28+s.build*.28+s.reaction*.25+s.event*.19,
    chase:s.motion*.38+s.build*.25+s.event*.22+s.audio*.15,
    death:s.event*.35+s.visualJump*.20+(1-s.audio)*.10+s.reaction*.20+s.novelty*.15,
    angry:s.audio*.25+s.reaction*.35+s.build*.15+s.event*.25,
    funny:s.reaction*.30+s.novelty*.25+s.event*.25+s.audioJump*.20
  };
  return clamp((vals[key]||s.score/100)*100,0,100);
}

$('#chooseBtn').onclick=()=>videoInput.click();
$('#changeVideoBtn').onclick=()=>videoInput.click();
videoInput.onchange=e=>{if(e.target.files[0])loadVideo(e.target.files[0])};
['dragenter','dragover'].forEach(ev=>dropZone.addEventListener(ev,e=>{e.preventDefault();dropZone.classList.add('drag')}));
['dragleave','drop'].forEach(ev=>dropZone.addEventListener(ev,e=>{e.preventDefault();dropZone.classList.remove('drag')}));
dropZone.addEventListener('drop',e=>{const f=e.dataTransfer.files[0];if(f?.type.startsWith('video/'))loadVideo(f);else toast('Pilih file video yang valid.')});

function loadVideo(file){
  sourceFile=file;if(sourceURL)URL.revokeObjectURL(sourceURL);sourceURL=URL.createObjectURL(file);
  $('#fileName').textContent=file.name;$('#sizeLabel').textContent=(file.size/1024/1024).toFixed(1)+' MB';workspace.classList.remove('hidden');dropZone.classList.add('hidden');
  const v=document.createElement('video');v.preload='metadata';v.src=sourceURL;v.onloadedmetadata=()=>{$('#durationLabel').textContent=fmt(v.duration);$('#resolutionLabel').textContent=`${v.videoWidth}×${v.videoHeight}`;previewVideo.src=sourceURL;previewVideo.load()};
  $('#resultsSection').classList.add('hidden');state.moments=[];state.allMoments=[];selectedMoment=null;activeFilter='all';document.querySelectorAll('#momentFilters button').forEach(b=>b.classList.toggle('active',b.dataset.filter==='all')); $('#makeClipBtn').disabled=true;$('#downloadBtn').classList.add('hidden');$('#captionCard').innerHTML='<div class="caption-empty">Jalankan Smart Scan untuk menemukan momen.</div>';$('#scanTitle').textContent='Siap mencari momen';$('#scanMessage').textContent='Klik mulai untuk memindai video.';updateProgress(0,'Klik mulai untuk memindai video.');toast('Video siap dianalisis.');window.scrollTo({top:workspace.offsetTop-80,behavior:'smooth'});
}

function seek(v,t){return new Promise((resolve,reject)=>{const done=()=>{cleanup();resolve()};const err=()=>{cleanup();reject(v.error||new Error('Seek gagal'))};const cleanup=()=>{v.removeEventListener('seeked',done);v.removeEventListener('error',err)};v.addEventListener('seeked',done,{once:true});v.addEventListener('error',err,{once:true});v.currentTime=clamp(t,0,Math.max(0,v.duration-.05))})}
function getVideoInfo(url){return new Promise((resolve,reject)=>{const v=document.createElement('video');v.preload='metadata';v.muted=true;v.src=url;v.onloadedmetadata=()=>resolve(v);v.onerror=reject})}

async function sampleAudio(video,t,analyser,ac){
  try{
    await seek(video,t);video.muted=false;video.volume=0;await video.play();
    const started=performance.now();let peak=0,sum=0,n=0;const buf=new Uint8Array(analyser.fftSize);
    while(performance.now()-started<170){analyser.getByteTimeDomainData(buf);let rms=0;for(let i=0;i<buf.length;i++){const x=(buf[i]-128)/128;rms+=x*x}rms=Math.sqrt(rms/buf.length);peak=Math.max(peak,rms);sum+=rms;n++;await wait(20)}
    video.pause();return clamp((peak*.75+(n?sum/n:0)*.25)*2.2,0,1);
  }catch{return 0}
}

function frameMetrics(data,prev){
  let sum=0,diff=0,brightPixels=0;const vals=[];
  for(let p=0;p<data.length;p+=16){const r=data[p],g=data[p+1],b=data[p+2],lum=(r+g+b)/765;sum+=lum;vals.push(lum);if(lum>.78)brightPixels++;if(prev)diff+=Math.abs(lum-prev[p/16]);}
  const count=vals.length;return {brightness:sum/count,motion:prev?clamp(diff/count*3,0,1):0,flash:brightPixels/count,vals};
}

function detectCandidates(samples,duration){
  const out=[];
  for(let i=0;i<samples.length;i++){
    const s=samples[i], prev=samples[i-1], next=samples[i+1];
    const prevAudio=prev?.audio||0, nextAudio=next?.audio||0;
    const audioJump=clamp((s.audio-prevAudio)*1.8,0,1);
    const visualJump=clamp((s.motion-(prev?.motion||0))*1.7,0,1);
    const audioRise=clamp((s.audio-prevAudio)*2,0,1);
    const reaction=clamp(s.audio*.48+audioJump*.34+s.motion*.18,0,1);
    const event=clamp(visualJump*.30+audioJump*.28+s.motion*.16+s.flash*.08+s.novelty*.18,0,1);
    const novelty=clamp(visualJump*.50+audioJump*.30+Math.abs(s.brightness-(prev?.brightness||s.brightness))*.20,0,1);
    const build=prev?clamp(prev.audio*.38+prev.motion*.18+s.audio*.12+(prevAudio<s.audio?audioRise*.32:0),0,1):0;
    const repetitive=(prev&&next)?clamp(1-Math.abs(next.motion-prev.motion)-Math.abs(next.audio-prev.audio)*.5,0,1):0;
    const boring=(s.motion<.035 && s.audio<.045 && s.flash<.20) ? 1 : 0;
    let score=100*(
      reaction*.25 + event*.20 + audioRise*.12 + novelty*.10 + build*.10 + s.motion*.08 + s.audio*.05 + s.flash*.03 + (1-repetitive)*.02
    );
    if(audioJump>.30 && visualJump>.12) score+=14;
    if(audioJump>.24 && s.motion>.30) score+=8;
    if(build>.45 && event>.35 && reaction>.35) score+=7;
    if(boring) score-=28;
    if(repetitive>.85) score-=12;
    if(i<2 || i>samples.length-3) score-=3;
    score=Math.round(clamp(score,0,100));
    out.push({...s,score,signals:{reaction,event,build,novelty,audioJump,visualJump,audioRise,boring,repetitive}});
  }
  out.sort((a,b)=>b.score-a.score);return out;
}
function makeWindow(c,samples,duration){
  // Keep the event and its context, but avoid stretching a short moment into a 75–120s clip.
  const category=c.category||classifyMoment(c);
  let before=12, after=18;
  if(category==='Jumpscare' || category==='Terkejut'){before=14;after=16;}
  else if(category==='Panik' || category==='Dikejar'){before=18;after=22;}
  else if(category==='Lucu / Punchline' || category==='Reaksi Emosi'){before=12;after=20;}
  const eventPos=clamp(c.time,0,duration);
  let start=Math.max(0,eventPos-before), end=Math.min(duration,eventPos+after);
  // Expand only when the source is too close to a boundary; hard cap remains 120 seconds.
  if(end-start<12){const missing=12-(end-start);start=Math.max(0,start-missing/2);end=Math.min(duration,end+missing/2);}
  if(end-start>120) end=start+120;
  return {start,duration:end-start,sourceDuration:end-start,autoDuration:true};
}
function chooseAdaptiveWindow(c,samples,duration){return makeWindow(c,samples,duration)}

async function decodeAudioEnergy(file,duration){
  try{
    updateProgress(8,'Menganalisis track audio...');
    const buf=await file.arrayBuffer();
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC) return null;
    const ac=new AC();
    const audio=await ac.decodeAudioData(buf.slice(0));
    const ch=audio.numberOfChannels, sr=audio.sampleRate;
    const hop=Math.max(1,Math.floor(sr*.5));
    const values=[];
    for(let i=0;i<audio.length;i+=hop){
      let sum=0,count=0;
      const end=Math.min(audio.length,i+hop);
      for(let c=0;c<ch;c++){const data=audio.getChannelData(c);for(let j=i;j<end;j+=8){const x=data[j];sum+=x*x;count++;}}
      values.push({time:i/sr,audio:count?Math.sqrt(sum/count):0});
    }
    await ac.close();
    const sorted=values.map(x=>x.audio).sort((a,b)=>a-b);
    const p95=sorted[Math.min(sorted.length-1,Math.floor(sorted.length*.95))]||.001;
    const floor=sorted[Math.min(sorted.length-1,Math.floor(sorted.length*.20))]||0;
    const range=Math.max(.001,p95-floor);
    // Robust normalization prevents one isolated loud peak from flattening all other events.
    values.forEach(x=>x.audio=clamp((x.audio-floor)/range,0,1));
    return values;
  }catch(e){console.warn('Audio decode fallback:',e);return null}
}
function audioAt(audioMap,t){
  if(!audioMap?.length)return 0;
  const i=clamp(Math.floor(t/.5),0,audioMap.length-1);return audioMap[i]?.audio||0;
}
async function scanVideo(){
  if(!sourceURL||scanBusy)return;scanBusy=true;$('#scanBtn').disabled=true;$('#scanBtn').textContent='⏳ Menganalisis...';$('#scanTitle').textContent='AI Smart Scan berjalan';$('#resultsSection').classList.remove('hidden');$('#momentGrid').innerHTML='';$('#topResult').innerHTML='';
  try{
    const v=await getVideoInfo(sourceURL),duration=v.duration;
    const audioMap=await decodeAudioEnergy(sourceFile,duration);
    updateProgress(18,'Membagi video menjadi scene analysis...');
    // Sampling density adapts to duration. Audio is already decoded globally, so video seeks are the expensive part.
    const step=duration>5400?4:duration>3600?3:duration>1800?2.5:duration>900?2:duration>300?1.5:1;
    const total=Math.ceil(duration/step);
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});canvas.width=320;canvas.height=180;
    let prev=null;const samples=[];
    for(let i=0;i<total;i++){
      const t=Math.min(Math.max(0,duration-.08),i*step);
      await seek(v,t);ctx.drawImage(v,0,0,320,180);
      const fm=frameMetrics(ctx.getImageData(0,0,320,180).data,prev);prev=fm.vals;
      samples.push({time:t,...fm,audio:audioAt(audioMap,t)});
      const pct=20+((i+1)/total)*50;updateProgress(pct,`Memahami scene: ${fmt(t)} / ${fmt(duration)}`);
      if(i%3===0) await wait(0);
    }
    updateProgress(72,'Menggabungkan audio + visual + konteks...');
    // Add local audio/visual context and novelty to each sample before scoring.
    for(let i=0;i<samples.length;i++){
      const s=samples[i],p=samples[i-1],n=samples[i+1];
      s.audioJump=p?clamp((s.audio-p.audio)*1.8,0,1):0;
      s.visualJump=p?clamp((s.motion-p.motion)*1.7,0,1):0;
      s.novelty=clamp(s.audioJump*.5+s.visualJump*.35+Math.abs(s.brightness-(p?.brightness||s.brightness))*.15,0,1);
      s.event=clamp(s.visualJump*.35+s.audioJump*.30+s.motion*.15+s.novelty*.20,0,1);
      s.reaction=clamp(s.audio*.50+s.audioJump*.30+s.motion*.20,0,1);
      s.build=p?clamp(p.audio*.40+p.motion*.20+s.audio*.12+s.audioJump*.18,0,1):0;
    }
    updateProgress(80,'Mencari kandidat dengan nilai hiburan tinggi...');
    const candidates=detectCandidates(samples,duration);
    const picked=[];const minGap=Math.max(18,Math.min(30,duration/20));
    for(const c of candidates){
      if(picked.some(x=>Math.abs(x.time-c.time)<minGap))continue;
      const cat=classifyMoment(c);
      // Discard low-evidence candidates instead of filling the list with weak false positives.
      if(c.score<24 || (cat==='Gameplay Menarik' && c.score<38)) continue;
      const key=categoryKey(cat);
      // Re-score by category fit so a loud chase does not automatically become a jumpscare.
      const fit=categoryScore(c,key);
      c.score=Math.round(clamp(c.score*.62+fit*.38,0,100));
      const w=chooseAdaptiveWindow(c,samples,duration);
      picked.push({...c,...w,category:cat,title:cat,categoryKey:key});
      if(picked.length>=14)break;
    }
    picked.sort((a,b)=>b.score-a.score);
    // Diversity pass: do not return 8 nearly identical categories/events.
    const diverse=[];const counts={};
    for(const c of picked){const k=c.categoryKey;counts[k]=(counts[k]||0)+1;if(counts[k]<=2)diverse.push(c);}
    diverse.sort((a,b)=>b.score-a.score);
    state.allMoments=diverse;state.moments=diverse;
    updateProgress(92,'Membuat alasan, caption, dan hashtag per momen...');
    state.moments.forEach((m,i)=>m.title=`${m.category} #${i+1}`);
    updateProgress(100,`Selesai — ${state.moments.length} kandidat terbaik ditemukan.`);await wait(120);renderResults();
  }catch(err){console.error(err);toast('Smart Scan gagal: '+(err.message||'browser tidak dapat membaca video ini.'));$('#scanMessage').textContent='Scan gagal. Coba video lain atau browser Chromium terbaru.'}
  finally{scanBusy=false;$('#scanBtn').disabled=false;$('#scanBtn').textContent='↻ Scan Lagi'}
}

function renderResults(){
  const all=state.allMoments.length?state.allMoments:state.moments;
  const m=activeFilter==='all'?all:all.filter(x=>x.categoryKey===activeFilter);
  state.moments=m;
  $('#resultCount').textContent=`${m.length} momen`;
  $('#resultSummary').textContent=m.length?`Menampilkan kandidat ${activeFilter==='all'?'semua jenis':activeFilter}. Skor menggabungkan audio, visual, build-up, kejutan, reaksi, dan penalti bagian monoton.`:'Tidak ada kandidat kuat untuk jenis momen ini.';
  if(!m.length){$('#topResult').innerHTML='<div class="caption-empty" style="padding:30px">Belum menemukan kandidat yang cukup kuat.</div>';return}
  const top=m[0];$('#topResult').innerHTML=`<div class="top-inner"><div class="top-video"><canvas id="topCanvas" width="540" height="960"></canvas><div class="render-badge">9:16 · AI CUT</div></div><div class="top-info"><div class="score">${top.score}<small>/100</small></div><span class="tag">${escapeHTML(top.category)}</span><h3>${escapeHTML(top.title)}</h3><p>${escapeHTML(captionFor(top))}</p><p><b>${fmt(top.start)} → ${fmt(top.start+top.duration)}</b> · <b>${Math.round(top.duration)} detik</b></p><p class="reason"><b>Kenapa dipilih:</b> ${reasonFor(top)}</p><div class="mini-actions"><button class="primary" data-select-top>▶ Preview & Pilih</button><button class="secondary" data-top-clip>✂ Buat Klip</button></div></div></div>`;
  startRenderedMomentPreview(top,'topCanvas'); $('[data-select-top]').onclick=()=>selectMoment(top);$('[data-top-clip]').onclick=()=>{selectMoment(top);makeClip()};
  $('#momentGrid').innerHTML=m.slice(1).map((x,i)=>`<article class="moment-card"><div class="thumb"><video muted playsinline preload="metadata" src="${sourceURL}#t=${x.start},${x.start+Math.min(x.duration,4)}"></video><div class="rating">⭐ ${x.score}</div></div><div class="moment-body"><h3>${escapeHTML(x.title)}</h3><p>${fmt(x.start)} · ${escapeHTML(x.category)}</p><div class="moment-actions"><button class="small-btn" data-i="${i}">▶ Preview</button><button class="small-btn" data-clip="${i}">✂ Buat Klip</button></div></div></article>`).join('');
  $('#momentGrid').querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>selectMoment(m[+b.dataset.i+1]));$('#momentGrid').querySelectorAll('[data-clip]').forEach(b=>b.onclick=()=>{selectMoment(m[+b.dataset.clip+1]);makeClip()});selectMoment(top);
}
function reasonFor(m){const s=m.signals||{};const parts=[];if(s.audioJump>.18)parts.push('lonjakan audio');if(s.event>.42)parts.push('indikasi kejadian mendadak');if(s.motion>.35)parts.push('aktivitas visual tinggi');if(s.reaction>.5)parts.push('reaksi/intensitas tinggi');if(s.visualJump>.15)parts.push('perubahan visual');if(s.build>.4)parts.push('ada build-up sebelum kejadian');return parts.length?parts.join(', ')+'.':'kombinasi sinyal visual dan audio paling kuat di sekitar timestamp ini.'}
function selectMoment(m){selectedMoment={...m,duration:m.sourceDuration||m.duration};$('#previewOverlay').textContent=`${selectedMoment.title} · ⭐ ${selectedMoment.score}/100 · ${fmt(selectedMoment.start)} · ${Math.round(selectedMoment.duration)} detik · 9:16`;$('#selectedInfo').innerHTML=`<b>${escapeHTML(selectedMoment.title)}</b><br>⭐ ${selectedMoment.score}/100 · ${escapeHTML(selectedMoment.category)}<br>${fmt(selectedMoment.start)} → ${fmt(selectedMoment.start+selectedMoment.duration)} · <b>${Math.round(selectedMoment.duration)} detik</b><br><small>${escapeHTML(reasonFor(selectedMoment))}</small>`;$('#makeClipBtn').disabled=false;$('#captionCard').innerHTML=`<div class="caption-title">${escapeHTML(selectedMoment.title)} · ⭐ ${selectedMoment.score}/100</div><div class="caption-text">${escapeHTML(captionFor(selectedMoment))}</div><div class="hashtags">${hashtags(selectedMoment)}</div>`;renderStudioPreview(selectedMoment)}
document.querySelectorAll('#momentFilters button').forEach(btn=>btn.onclick=()=>{activeFilter=btn.dataset.filter;document.querySelectorAll('#momentFilters button').forEach(b=>b.classList.toggle('active',b===btn));if(state.allMoments.length)renderResults()});
$('#scanBtn').onclick=scanVideo;

let previewRAF=null, previewVideoEl=null, previewPlaying=false;
function stopRenderedPreview(){if(previewRAF)cancelAnimationFrame(previewRAF);previewRAF=null;previewPlaying=false;if(previewVideoEl){previewVideoEl.pause();previewVideoEl.src='';previewVideoEl=null;}}
function drawFrameToCanvas(ctx,v,canvas){drawVertical(ctx,v,canvas.width,canvas.height);}
async function startRenderedMomentPreview(m,canvasId){
  const canvas=document.getElementById(canvasId);if(!canvas)return;
  const ctx=canvas.getContext('2d');const v=document.createElement('video');v.src=sourceURL;v.muted=true;v.playsInline=true;v.preload='auto';
  await new Promise((res,rej)=>{v.onloadedmetadata=res;v.onerror=rej});
  try{facecamRegion=await detectFacecamRegion(v)}catch(e){facecamRegion=null}
  try{await seek(v,m.start)}catch{}
  previewVideoEl=v;previewPlaying=true;
  const end=Math.min(v.duration,m.start+m.duration);
  const loop=()=>{if(!previewPlaying)return;drawFrameToCanvas(ctx,v,canvas);if(v.currentTime>=end-.05){v.currentTime=m.start;}previewRAF=requestAnimationFrame(loop)};
  loop();
  canvas.onclick=()=>{if(!previewPlaying)return; if(v.paused)v.play();else v.pause()};
  await v.play().catch(()=>{});
}
function renderStudioPreview(m){
  stopRenderedPreview();
  const box=document.querySelector('.preview-box');
  box.innerHTML='<canvas id="studioCanvas" width="540" height="960" aria-label="Preview klip 9:16"></canvas><div class="preview-overlay" id="previewOverlay"></div>';
  $('#previewOverlay').textContent=`${m.title} · ⭐ ${m.score}/100 · ${fmt(m.start)} · ${Math.round(m.duration)} detik · 9:16`;
  startRenderedMomentPreview(m,'studioCanvas');
}

let facecamRegion=null;
function skinScore(ctx,x,y,w,h){const d=ctx.getImageData(x,y,w,h).data;let hit=0,total=d.length/4;for(let i=0;i<d.length;i+=4){const r=d[i],g=d[i+1],b=d[i+2];const skin=r>80&&g>35&&b>20&&r>g*1.15&&g>b*1.05&&(r-g)>15; if(skin)hit++;}return hit/total}
async function detectFacecamRegion(v){
  const c=document.createElement('canvas'),x=c.getContext('2d',{willReadFrequently:true});c.width=640;c.height=360;
  const regions=[{name:'tl',x:0,y:0,w:.38,h:.42},{name:'tr',x:.62,y:0,w:.38,h:.42},{name:'bl',x:0,y:.58,w:.38,h:.42},{name:'br',x:.62,y:.58,w:.38,h:.42}];
  const totals=Object.fromEntries(regions.map(r=>[r.name,0]));
  const points=[Math.min(.5,v.duration*.15),Math.min(v.duration*.5,Math.max(.5,v.duration*.5)),Math.max(.5,v.duration*.85)];
  let valid=0;
  for(const t of points){
    try{await seek(v,Math.min(t,Math.max(0,v.duration-.1)));x.drawImage(v,0,0,c.width,c.height);valid++;}
    catch{continue;}
    for(const r of regions){
      const score=skinScore(x,Math.round(r.x*c.width),Math.round(r.y*c.height),Math.round(r.w*c.width),Math.round(r.h*c.height));
      totals[r.name]+=score;
    }
  }
  if(!valid)return null;
  const ranked=regions.map(r=>({...r,score:totals[r.name]/valid})).sort((a,b)=>b.score-a.score);
  const best=ranked[0],second=ranked[1];
  // A persistent corner signal is more likely to be a facecam than a one-frame hand/skin patch.
  return best.score>.055 && best.score>second.score*1.12 ? best : null;
}
function drawVertical(ctx,v,w,h){
  ctx.fillStyle='#05070b';ctx.fillRect(0,0,w,h);
  const vw=v.videoWidth||16,vh=v.videoHeight||9;
  const topH=Math.round(h*.70),bottomH=h-topH;
  const topPad=8,sidePad=8;
  // Gameplay dibuat memenuhi bagian atas 9:16. Jika facecam terdeteksi di sudut bawah sumber,
  // bagian tersebut dikeluarkan dari crop gameplay agar tidak muncul dua kali.
  let gx=0,gy=0,gw=vw,gh=vh;
  if(facecamRegion && facecamRegion.y>.45){
    const cropBottom=Math.min(vh,facecamRegion.y*vh+facecamRegion.h*vh*.15);
    gh=Math.max(vh*.55,cropBottom); // sisakan gameplay, kurangi area facecam bawah
  }
  const scale=Math.max((w-sidePad*2)/gw,(topH-topPad*2)/gh);
  const dw=gw*scale,dh=gh*scale;
  const sx=(dw>w-sidePad*2)?(dw-(w-sidePad*2))/2/scale:0;
  const sy=0;
  ctx.drawImage(v,gx+sx,gy+sy,gw-(sx*2),gh,sidePad,topPad,w-sidePad*2,topH-topPad*2);

  if(facecamRegion){
    const fx=facecamRegion.x*vw,fy=facecamRegion.y*vh,fw=facecamRegion.w*vw,fh=facecamRegion.h*vh;
    const targetW=w-sidePad*2,targetH=bottomH-12;
    const scaleF=Math.max(targetW/fw,targetH/fh);const sw=targetW/scaleF,sh=targetH/scaleF;
    const centerX=fx+fw/2,centerY=fy+fh/2;
    const cropX=clamp(centerX-sw/2,0,vw-sw),cropY=clamp(centerY-sh/2,0,vh-sh);
    ctx.drawImage(v,cropX,cropY,sw,sh,sidePad,topH+6,targetW,targetH);
  }else{
    // Fallback jika facecam tidak terdeteksi: tampilkan source penuh pada area bawah, tanpa klaim facecam.
    const scaleF=Math.max((w-sidePad*2)/vw,(bottomH-12)/vh);const dwF=vw*scaleF,dhF=vh*scaleF;
    ctx.drawImage(v,(dwF-(w-sidePad*2))/2/scaleF,Math.max(0,(dhF-(bottomH-12))/2/scaleF),vw,Math.min(vh,(bottomH-12)/scaleF),sidePad,topH+6,w-sidePad*2,bottomH-12);
  }
}

async function makeClip(){
  if(!selectedMoment||!sourceURL)return;
  $('#makeClipBtn').disabled=true;
  $('#exportStatus').textContent='Menyiapkan klip dan memeriksa jalur audio...';
  if(generatedURL)URL.revokeObjectURL(generatedURL);
  let v=null,canvasStream=null,audioCaptureStream=null,rec=null,frameTimer=null,ac=null,raf=0;
  try{
    v=document.createElement('video');
    v.src=sourceURL;v.muted=false;v.volume=1;v.playsInline=true;v.preload='auto';
    await new Promise((res,rej)=>{v.onloadedmetadata=res;v.onerror=()=>rej(v.error||new Error('Video tidak dapat dibaca'))});
    await new Promise((res,rej)=>{
      if(v.readyState>=2)return res();
      v.oncanplay=()=>res();v.onerror=()=>rej(v.error||new Error('Frame video tidak dapat dimuat'));
      v.load();
    });
    facecamRegion=null;
    try{facecamRegion=await detectFacecamRegion(v)}catch(e){console.warn('Facecam detection unavailable',e)}

    const start=clamp(Number(selectedMoment.start)||0,0,Math.max(0,v.duration-.05));
    const requested=Math.min(120,Math.max(1,Number(selectedMoment.duration||selectedMoment.sourceDuration)||30));
    const end=Math.min(v.duration,start+requested);
    const total=Math.max(.1,end-start);
    await seek(v,start);

    const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;
    const ctx=canvas.getContext('2d',{alpha:false,desynchronized:true});
    if(!ctx)throw new Error('Canvas tidak tersedia');

    // Manual frame capture: gambar diambil pada interval tetap, bukan setiap repaint layar.
    canvasStream=canvas.captureStream(0);
    let canvasTrack=canvasStream.getVideoTracks()[0];
    if(!canvasTrack)throw new Error('Browser tidak menyediakan video track dari canvas');
    // Browser tanpa requestFrame memakai captureStream(30) sebagai fallback.
    if(typeof canvasTrack.requestFrame!=='function'){
      canvasStream.getTracks().forEach(t=>t.stop());
      canvasStream=canvas.captureStream(30);
      canvasTrack=canvasStream.getVideoTracks()[0];
    }

    // Ambil audio langsung dari elemen video agar clock audio tetap mengikuti sumber.
    const captureFn=v.captureStream||v.mozCaptureStream;
    if(captureFn){
      try{audioCaptureStream=captureFn.call(v)}catch(e){console.warn('Direct audio capture failed',e)}
    }
    let audioTracks=audioCaptureStream?audioCaptureStream.getAudioTracks().filter(t=>t.readyState==='live') : [];

    // Fallback AudioContext hanya jika browser tidak menyediakan captureStream audio.
    if(!audioTracks.length){
      const AC=window.AudioContext||window.webkitAudioContext;
      if(AC){
        ac=new AC();
        const src=ac.createMediaElementSource(v),dest=ac.createMediaStreamDestination();
        src.connect(dest);
        audioTracks=dest.stream.getAudioTracks().filter(t=>t.readyState==='live');
        if(ac.state==='suspended')await ac.resume();
        audioCaptureStream=dest.stream;
      }
    }
    if(!audioTracks.length)throw new Error('Audio track tidak berhasil dibuat. Export dihentikan agar tidak menghasilkan video tanpa suara.');
    audioTracks.forEach(t=>{t.enabled=true;canvasStream.addTrack(t)});

    const mimeCandidates=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'];
    const mime=mimeCandidates.find(t=>MediaRecorder.isTypeSupported(t));
    if(!mime)throw new Error('Browser tidak mendukung format rekaman WebM');
    rec=new MediaRecorder(canvasStream,{mimeType:mime,videoBitsPerSecond:5_000_000,audioBitsPerSecond:160_000});
    const chunks=[];
    rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};
    const stopped=new Promise((resolve,reject)=>{
      rec.addEventListener('stop',resolve,{once:true});
      rec.addEventListener('error',e=>reject(e.error||new Error('MediaRecorder mengalami error')),{once:true});
    });

    const drawFrame=()=>{
      drawVertical(ctx,v,canvas.width,canvas.height);
      if(canvasTrack.requestFrame)canvasTrack.requestFrame();
    };
    drawFrame();
    rec.start(1000);
    const fps=30,frameInterval=1000/fps;
    let lastProgress=-1;
    frameTimer=setInterval(()=>{
      if(!v||v.readyState<2)return;
      drawFrame();
      const progress=Math.min(100,Math.max(0,Math.round(((v.currentTime-start)/total)*100)));
      if(progress!==lastProgress){lastProgress=progress;$('#exportStatus').textContent=`Membuat video 9:16 + audio sinkron... ${progress}%`}
      if(v.currentTime>=end-.025){
        clearInterval(frameTimer);frameTimer=null;
        v.pause();
        // Beri MediaRecorder waktu mengirim frame/audio terakhir sebelum ditutup.
        setTimeout(()=>{if(rec&&rec.state!=='inactive')rec.stop()},250);
      }
    },frameInterval);

    await v.play();
    // Timeout pengaman jika currentTime macet karena decoder/browser.
    const watchdogTimer=setTimeout(()=>{
      if(frameTimer){clearInterval(frameTimer);frameTimer=null}
      if(v&&!v.paused)v.pause();
      if(rec&&rec.state!=='inactive')rec.stop();
    },Math.ceil(total*1000)+15000);
    await stopped;
    clearTimeout(watchdogTimer);
    if(!chunks.length)throw new Error('File hasil rekaman kosong');

    const blob=new Blob(chunks,{type:rec.mimeType||'video/webm'});
    if(blob.size<50000)throw new Error('Hasil export terlalu kecil; rekaman kemungkinan tidak lengkap');
    generatedURL=URL.createObjectURL(blob);
    $('#downloadBtn').href=generatedURL;
    $('#downloadBtn').download=`AI-CLIP-${selectedMoment.title.replace(/[^a-z0-9]+/gi,'-').toLowerCase()}.webm`;
    $('#downloadBtn').classList.remove('hidden','disabled');
    $('#downloadBtn').setAttribute('aria-disabled','false');
    $('#downloadNote').textContent='Klip WebM siap diunduh. Durasi target '+Math.round(total)+' detik.';
    $('#exportStatus').textContent=facecamRegion?'Klip selesai — video 30 FPS, audio disertakan, dan facecam terdeteksi.':'Klip selesai — video 30 FPS dan audio disertakan. Facecam belum terdeteksi dengan yakin.';
    toast('Klip selesai dibuat. Periksa audio dan kelancaran sebelum digunakan.');
  }catch(e){
    console.error(e);
    $('#exportStatus').textContent='Export gagal: '+(e.message||'browser tidak mendukung perekaman.');
    toast('Export gagal.');
  }finally{
    if(frameTimer)clearInterval(frameTimer);
    if(raf)cancelAnimationFrame(raf);
    if(v){try{v.pause();v.src='';}catch{}}
    if(canvasStream)canvasStream.getTracks().forEach(t=>t.stop());
    if(audioCaptureStream)audioCaptureStream.getTracks().forEach(t=>t.stop());
    if(ac)try{await ac.close()}catch{}
    $('#makeClipBtn').disabled=false;
  }
}
$('#makeClipBtn').onclick=makeClip;
