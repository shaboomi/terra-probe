import { DEFAULTS, grid, validateSettings, readMesh, csv } from './mesh.mjs';
import { readForgeProfiles, exportTerraForge } from './terraforge.mjs';
const $ = id => document.getElementById(id);
let token, state = { phase: 'disconnected', samples: [] }, mesh = null, selected = null, localView = false, lastSave = '', pollTimer, pending = false;
let forgeProfiles = [], forgeMeshKey = '';
function clearForgeConfirmation() { $('forgeAligned').checked = false; $('forgeResult').textContent = ''; }
const settings = () => validateSettings(Object.fromEntries(Object.keys(DEFAULTS).map(k => [k, $(k).value.trim() ? Number($(k).value) : NaN])));
const message = error => { $('error').textContent = error?.message || String(error); $('error').hidden = false; };
async function api(action, data = {}) {
  const r = await fetch(`/api/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Session': token } : {}) }, body: JSON.stringify(data) });
  const value = await r.json(); if (!r.ok) throw Error(value.error); return value;
}
async function action(fn) { if (pending) return; pending = true; $('error').hidden = true; render(); try { await fn(); await refresh(); } catch (e) { message(e); } finally { pending = false; render(); } }
function download(name, text, type) {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type })); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function filename(ext) { return `terrapen-${mesh.source}-${mesh.complete ? 'mesh' : 'partial'}-${mesh.createdAt.slice(0, 10)}.${ext}`; }
function showLocal(value) {
  if (state.phase !== 'disconnected' || pending) throw Error('Disconnect the controller before opening a saved mesh.');
  mesh = readMesh(value); localView = true; selected = null;
  render();
}
$('theme').onclick = () => { document.body.classList.toggle('light'); $('theme').textContent = document.body.classList.contains('light') ? 'Dark mode' : 'Light mode'; draw(); };
$('connect').onclick = () => action(async () => { await api('connect', { source: 'hardware', address: $('address').value.trim() }); localView = false; mesh = null; selected = null; $('safe').checked = false; });
$('demo').onclick = () => action(async () => { await api('connect', { source: 'demo' }); localView = false; mesh = null; selected = null; $('safe').checked = false; });
$('disconnect').onclick = () => action(() => api('disconnect'));
$('checkSwitch').onclick = () => action(() => api('check-switch'));
$('home').onclick = () => action(() => api('home', { safeConfirmed: $('safe').checked }));
$('start').onclick = () => action(async () => { const s = settings(); localView = false; mesh = null; selected = null; document.querySelector('.map-panel').scrollIntoView({block:'start',behavior:'instant'}); await api('run', { settings: s }); });
$('stop').onclick = async () => { try { await api('stop'); await refresh(); } catch(e) { message(e); } };
$('headerStop').onclick = () => $('stop').click();
$('safe').onchange = render;
$('showValues').onchange = draw;
for (const key of Object.keys(DEFAULTS)) $(key).addEventListener('input', render);
$('exportJson').onclick = () => { try { download(filename('json'), JSON.stringify(readMesh(mesh), null, 2) + '\n', 'application/json'); } catch(e) { message(e); } };
$('exportCsv').onclick = () => { try { download(filename('csv'), csv(mesh), 'text/csv'); } catch(e) { message(e); } };
$('exportForge').onclick = () => { $('forgeExport').hidden = false; $('forgeExport').scrollIntoView({block:'start'}); };
$('forgeFile').onchange = async () => {
  clearForgeConfirmation();
  forgeProfiles = []; $('forgeProfile').replaceChildren(); $('forgeDownload').disabled = true;
  try {
    const file = $('forgeFile').files[0]; if (!file) return;
    if (file.size > 5000000) throw Error('Machine-config files must be under 5 MB.');
    forgeProfiles = readForgeProfiles(JSON.parse(await file.text()));
    $('forgeProfile').replaceChildren(...forgeProfiles.map((p,i)=>Object.assign(document.createElement('option'),{value:String(i),textContent:p.name})));
    $('forgeDownload').disabled = false; $('forgeError').textContent = '';
  } catch(e) { $('forgeError').textContent = e.message; }
};
$('forgeProfile').onchange = clearForgeConfirmation;
for (const id of ['forgeZeroX','forgeZeroY']) $(id).addEventListener('input',clearForgeConfirmation);
$('forgeDownload').onclick = () => {
  try {
    const num = id => $(id).value.trim() ? Number($(id).value) : NaN;
    const value = exportTerraForge(mesh,forgeProfiles[Number($('forgeProfile').value)],{zeroX:num('forgeZeroX'),zeroY:num('forgeZeroY'),aligned:$('forgeAligned').checked,id:crypto.randomUUID()});
    download('terraforge-terraprobe-machine-config.json',JSON.stringify(value,null,2)+'\n','application/json');
    const p=value.configs[0], first=p.bedMesh.points[0];
    $('forgeError').textContent = '';
    $('forgeResult').textContent = `Saved profile: ${p.name}. In terraForge import this JSON, then select that profile. Set pen Z zero on the board at work X ${first.x}, Y ${first.y} mm before enabling compensation. All ${p.bedMesh.points.length} points are included. Measured work bounds: X ${p.bedMesh.xMinMM} to ${p.bedMesh.xMinMM+p.bedMesh.widthMM}, Y ${p.bedMesh.yMinMM} to ${p.bedMesh.yMinMM+p.bedMesh.heightMM} mm.`;
  } catch(e) { $('forgeError').textContent=e.message; }
};
$('openMesh').onclick = () => $('meshFile').click();
$('meshFile').onchange = async () => {
  try { const f = $('meshFile').files[0]; if (!f) return; if (f.size > 1000000) throw Error('Mesh files must be under 1 MB.'); showLocal(JSON.parse(await f.text())); } catch (e) { message(e); } finally { $('meshFile').value = ''; }
};
$('restore').onclick = () => { try { showLocal(JSON.parse(localStorage.getItem('terrapen.lastMesh.v1'))); } catch(e) { message(e); } };
try { $('restore').hidden = !localStorage.getItem('terrapen.lastMesh.v1'); } catch { /* Export remains available when browser storage is disabled. */ }
async function refresh() {
  state = await api('state');
  if (!localView && state.mesh) {
    mesh = state.mesh;
    const saved = JSON.stringify(mesh);
    if (saved !== lastSave) { try { localStorage.setItem('terrapen.lastMesh.v1', saved); $('restore').hidden = false; lastSave = saved; } catch { $('exportHint').textContent = 'Browser storage is unavailable. Download your measurements before closing this tab.'; } }
  }
  render();
}
function render() {
  const running = ['probing', 'homing'].includes(state.phase), connected = !['disconnected'].includes(state.phase), fault = state.phase === 'fault';
  document.body.classList.toggle('motion-active', running);
  $('headerStop').hidden = !running;
  $('headerStop').textContent = state.source === 'demo' ? 'Demo: stop' : 'Stop / reset';
  let s; try { s = settings(); $('gridCount').textContent = `${s.nx * s.ny} points`; $('spacing').textContent = `${((s.xMax-s.xMin)/(s.nx-1)).toFixed(1)} × ${((s.yMax-s.yMin)/(s.ny-1)).toFixed(1)} mm spacing`; } catch { $('gridCount').textContent = 'Check grid settings'; $('spacing').textContent = 'Values outside limits'; }
  $('settings').disabled = running || pending;
  $('address').disabled = connected || pending;
  $('connect').disabled = connected || pending || !token;
  $('demo').disabled = connected || pending || !token;
  $('disconnect').disabled = !connected || pending;
  $('checkSwitch').disabled = !connected || running || fault || state.switchStage === 3 || pending;
  $('home').disabled = !connected || running || fault || state.switchStage !== 3 || !$('safe').checked || pending;
  $('home').textContent = state.homed ? 'X / Y homed ✓' : state.phase === 'homing' ? 'Homing X / Y…' : 'Home X / Y';
  $('safe').disabled = running;
  $('start').disabled = localView || !connected || !state.homed || running || fault || !s || pending || !$('safe').checked;
  $('stop').disabled = !connected || fault;
  $('openMesh').disabled = connected || pending; $('restore').disabled = connected || pending;
  $('openMesh').title = $('restore').title = connected ? 'Disconnect before viewing saved measurements.' : '';
  $('exportJson').disabled = !mesh?.points.length; $('exportCsv').disabled = !mesh?.points.length;
  $('exportForge').disabled = !mesh?.complete || mesh.source !== 'hardware' || running;
  $('forgeDownload').disabled = $('exportForge').disabled || !forgeProfiles.length;
  const nextForgeKey = mesh ? `${mesh.createdAt}:${mesh.source}:${mesh.complete}:${mesh.points.length}` : '';
  if (nextForgeKey !== forgeMeshKey) { clearForgeConfirmation(); forgeMeshKey = nextForgeKey; }
  $('exportForge').title = 'Requires a complete hardware mesh; demo and partial meshes are excluded.';
  const n = state.switchStage || 0;
  $('checkSwitch').textContent = ['Check released switch', 'Check pressed switch', 'Check released switch', 'Switch checked ✓'][n];
  $('switchPrompt').textContent = n === 3 ? 'Released → pressed → released. Check passed.' : n === 1 ? 'Press and hold the switch, then check.' : n === 2 ? 'Release the switch, then check.' : 'Release the switch, then check. Demo simulates each action.';
  $('connectionBadge').textContent = !connected ? 'OFFLINE' : state.source === 'demo' ? 'DEMO' : fault ? 'FAULT' : 'WI-FI';
  const source = mesh?.source || (connected ? state.source : null);
  $('sourceBadge').textContent = source === 'demo' ? 'DEMO · SYNTHETIC' : source === 'hardware' ? 'HARDWARE' : 'NO DATA';
  $('sourceBadge').style.color = source === 'demo' ? 'var(--accent)' : '';
  $('mapTitle').textContent = mesh?.complete ? (source === 'demo' ? 'A sample surface, fully mapped.' : 'Your surface, measured.') : mesh?.points.length ? 'Building a picture of your bed.' : 'A surface, waiting to be measured.';
  const points = mesh?.points || [], total = mesh ? mesh.settings.nx * mesh.settings.ny : s ? s.nx * s.ny : 0;
  $('measured').replaceChildren(document.createTextNode(`${points.length} `), Object.assign(document.createElement('small'), { textContent: `/ ${total}` }));
  const zs = points.map(p => p.deltaZ).filter(v => v !== null), low = zs.length ? Math.min(...zs) : 0, high = zs.length ? Math.max(...zs) : 0;
  $('range').textContent = zs.length ? `${(high-low).toFixed(3)} mm` : '— mm';
  $('extremes').textContent = zs.length ? `${low.toFixed(3)} / ${high.toFixed(3)}` : '— / — mm';
  $('low').textContent = zs.length ? low.toFixed(3) : '−'; $('high').textContent = zs.length ? high.toFixed(3) : '+';
  const names = { disconnected: 'Ready when you are', connected: 'Prepare the probe', homing: 'Homing X / Y', ready: 'Ready to measure', probing: 'Measuring the surface', complete: 'Mesh complete', fault: 'Stopped — setup required' };
  $('phase').textContent = localView ? `Saved ${mesh.source} mesh · ${mesh.complete ? 'complete' : 'partial'}` : `${state.source === 'demo' && connected ? 'Demo · ' : ''}${names[state.phase] || state.phase}`;
  $('status').textContent = localView ? 'Viewing a saved file. This does not move the plotter or restore homing.' : state.message;
  $('statusDot').className = `status-dot ${fault ? 'fault' : connected ? 'active' : ''}`;
  const progress = localView ? points.length / total : state.progress || 0;
  $('progress').value = progress; $('percent').textContent = `${Math.round(progress*100)}%`;
  $('exportHint').textContent = mesh ? `${mesh.source === 'demo' ? 'Synthetic demo data — not a calibration for your plotter. ' : ''}${mesh.complete ? 'Complete mesh. ' : 'Partial mesh: missing points are not filled in. ' }JSON includes units, machine coordinates and relative heights. terraForge export creates a compatible machine profile.` : 'JSON includes coordinates, units and provenance. Use Export to terraForge for a compatible machine profile. The lineApart importer remains separate.';
  $('tableCount').textContent = `${points.length} points`;
  $('rows').replaceChildren(...points.map(p => { const tr = document.createElement('tr'); for (const value of [`${p.ix + 1}.${p.iy + 1}`, p.x.toFixed(3), p.y.toFixed(3), p.z.toFixed(3), p.deltaZ?.toFixed(3) ?? '—']) { const td = document.createElement('td'); td.textContent = value; tr.append(td); } return tr; }));
  $('log').textContent = state.log?.join('\n') || 'No controller connected.';
  renderReadout(); draw();
}
function renderReadout() {
  const p = mesh?.points.find(p => p.ix === selected?.ix && p.iy === selected?.iy);
  $('pointReadout').textContent = p ? `Point ${p.ix+1}.${p.iy+1} · X ${p.x.toFixed(2)} / Y ${p.y.toFixed(2)} · Z ${p.z.toFixed(3)} · Δ ${p.deltaZ?.toFixed(3)??'—'} mm` : 'Select a measured point to inspect its height.';
}
function heat(t, low, high) {
  const f = Math.max(0, Math.min(1, t));
  return low.map((v, k) => Math.round(v + (high[k] - v) * f));
}
let geometry;
function draw() {
  const canvas = $('map'), rect = canvas.getBoundingClientRect();
  if (!rect.width) return;
  const dpr = Math.min(devicePixelRatio || 1, 3); canvas.width = Math.round(rect.width*dpr); canvas.height = Math.round(rect.height*dpr);
  const c = canvas.getContext('2d'); c.scale(dpr,dpr);
  const css = getComputedStyle(document.body), ink = css.getPropertyValue('--ink'), muted = css.getPropertyValue('--muted'), line = css.getPropertyValue('--line'), accent = css.getPropertyValue('--accent');
  const rgbToken = name => css.getPropertyValue(name).trim().match(/[a-f0-9]{2}/gi).map(v => parseInt(v, 16));
  const heatLow = rgbToken('--heat-low'), heatHigh = rgbToken('--heat-high');
  const margin = rect.width < 400 ? 32 : 42, w = Math.min(rect.width-margin*2, (rect.height-55)*594/420), h = w*420/594, ox=(rect.width-w)/2, oy=12;
  geometry = { ox, oy, w, h };
  const X = x => ox+x/594*w, Y = y => oy+h-y/420*h;
  c.fillStyle=css.getPropertyValue('--field'); c.fillRect(ox,oy,w,h);
  let s = mesh?.settings; if (!s) { try { s=settings(); } catch { s=DEFAULTS; } }
  const pts = mesh?.points || [], zs=pts.map(p=>p.deltaZ).filter(z=>z!==null), lo=zs.length?Math.min(...zs):0, hi=zs.length?Math.max(...zs):0;
  const values=new Map(pts.map(p=>[`${p.ix},${p.iy}`,p]));
  // Bilinear fill only where all four actual measured corners are present.
  if (pts.length) {
    const image=c.createImageData(Math.ceil(w),Math.ceil(h));
    for(let py=0;py<image.height;py++) for(let px=0;px<image.width;px++) {
      const x=px/w*594, y=(1-py/h)*420, gx=(x-s.xMin)/(s.xMax-s.xMin)*(s.nx-1), gy=(y-s.yMin)/(s.yMax-s.yMin)*(s.ny-1);
      if(gx<0||gy<0||gx>s.nx-1||gy>s.ny-1) continue;
      const ix=Math.min(s.nx-2,Math.floor(gx)), iy=Math.min(s.ny-2,Math.floor(gy)), corners=[[ix,iy],[ix+1,iy],[ix,iy+1],[ix+1,iy+1]].map(([a,b])=>values.get(`${a},${b}`));
      if(corners.some(p=>!p||p.deltaZ===null)) continue;
      const u=gx-ix,v=gy-iy,z=(1-v)*((1-u)*corners[0].deltaZ+u*corners[1].deltaZ)+v*((1-u)*corners[2].deltaZ+u*corners[3].deltaZ);
      const rgb=heat(hi-lo<.000001?.5:(z-lo)/(hi-lo),heatLow,heatHigh), at=(py*image.width+px)*4;
      image.data.set([...rgb,235],at);
    }
    const temp=document.createElement('canvas');temp.width=image.width;temp.height=image.height;temp.getContext('2d').putImageData(image,0,0);c.drawImage(temp,ox,oy,w,h);
  }
  c.strokeStyle=line;c.lineWidth=.6;
  for(let x=0;x<=594;x+=99){c.beginPath();c.moveTo(X(x),oy);c.lineTo(X(x),oy+h);c.stroke();}
  for(let y=0;y<=420;y+=70){c.beginPath();c.moveTo(ox,Y(y));c.lineTo(ox+w,Y(y));c.stroke();}
  c.strokeStyle=muted;c.lineWidth=1;c.strokeRect(ox,oy,w,h);
  c.font='10px Consolas,monospace';c.fillStyle=muted;c.textAlign='center';
  for(const x of [0,198,396,594])c.fillText(String(x),X(x),oy+h+18);
  c.textAlign='right';for(const y of [0,140,280,420])c.fillText(String(y),ox-8,Y(y)+3);
  c.textAlign='center';c.fillText('X / mm',ox+w/2,oy+h+36);
  c.save();c.translate(ox-28,oy+h/2);c.rotate(-Math.PI/2);c.fillText('Y / mm',0,0);c.restore();
  const targets=grid(s);
  for(const t of targets){
    const p=values.get(`${t.ix},${t.iy}`), x=X(t.x), y=Y(t.y), isSelected=selected?.ix===t.ix&&selected?.iy===t.iy;
    c.beginPath();c.arc(x,y,s.nx>16?2:3.6,0,Math.PI*2);c.fillStyle=p?'#0d1117':css.getPropertyValue('--field');c.fill();c.strokeStyle=p?'#ffffff':muted;c.lineWidth=1;c.stroke();
    if(isSelected){c.beginPath();c.arc(x,y,8,0,Math.PI*2);c.strokeStyle=ink;c.stroke();}
    if($('showValues').checked&&p&&s.nx<=10&&s.ny<=10&&w>380){c.fillStyle=ink;c.font='10px Consolas,monospace';c.textAlign='center';c.fillText(p.deltaZ?.toFixed(2)??'—',x, y+(t.iy===s.ny-1?16:-10));}
  }
  if(!pts.length){
    const boxW=Math.min(w-28,290);c.fillStyle=css.getPropertyValue('--panel');c.fillRect(ox+w/2-boxW/2,oy+h/2-36,boxW,72);
    c.fillStyle=ink;c.textAlign='center';c.font='14px Segoe UI,sans-serif';c.fillText(`${s.nx} × ${s.ny} measurement grid`,ox+w/2,oy+h/2-5);
    c.fillStyle=muted;c.font='11px Segoe UI,sans-serif';c.fillText('Your measurements will appear here',ox+w/2,oy+h/2+17);
  }
  if(state.current&&state.phase==='probing'&&!localView){c.strokeStyle=accent;c.lineWidth=2;c.beginPath();c.arc(X(state.current.x),Y(state.current.y),10,0,Math.PI*2);c.stroke();}
}
$('map').addEventListener('click', event => {
  if(!geometry||!mesh?.points.length)return;
  const r=$('map').getBoundingClientRect(),{ox,oy,w,h}=geometry,x=(event.clientX-r.left-ox)/w*594,y=(1-(event.clientY-r.top-oy)/h)*420;
  selected=[...mesh.points].sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];
  renderReadout(); draw();
});
new ResizeObserver(draw).observe($('map'));
window.addEventListener('beforeunload', event => { if(['probing','homing'].includes(state.phase)){event.preventDefault();event.returnValue='';} });
window.addEventListener('pagehide', () => { if(token) fetch('/api/release', { method:'POST', headers:{'Content-Type':'application/json','X-Session':token}, body:'{}', keepalive:true }).catch(()=>{}); });
async function poll(){ try{await refresh();}catch(e){message(Error(`${e.message} If motion continues, use the physical stop.`));clearTimeout(pollTimer);return;}pollTimer=setTimeout(poll,750); }
try { token=(await api('acquire')).token; await poll(); } catch(e) { message(e); render(); }
