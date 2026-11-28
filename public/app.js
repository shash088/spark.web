const page = document.querySelector('#page');
const dialog = document.querySelector('#dialog');
const toastBox = document.querySelector('#toast');
const DAYS = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const MEALS = ['Breakfast','Lunch','Snacks','Dinner'];
const PORTAL = 'https://sp.srmist.edu.in/srmiststudentportal/students/loginManager/youLogin.jsp';
const themes = {orbit:'Night Signal',coast:'Deep Current',ember:'Redshift'};
const tabs = ['home','attendance','classes','mess','circle','settings'];
const key = 'spark-workspace-v1';
const now = new Date();
const today = new Intl.DateTimeFormat('en-IN',{weekday:'long',timeZone:'Asia/Kolkata'}).format(now);
const initial = {theme:'orbit', attendance:[], classes:[], mess:[]};
let data = structuredClone(initial);
try { data = {...data, ...JSON.parse(localStorage.getItem(key))}; } catch {}
let profile = null;
let social = {friends:[],groups:[]};
let tab = 'home';
let day = today;
let stream;
let scanTimer;
let scanGeneration = 0;
let toastTimer;
document.documentElement.dataset.theme = data.theme;

const esc = text => String(text ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct = (p,n) => n ? `${(100*p/n).toFixed(1)}%` : '—';
const opt = (values,value) => values.map(x=>`<option${x === value ? ' selected' : ''}>${esc(x)}</option>`).join('');
const input = (name, label, attrs='required') => `<label>${label}<input name="${name}" ${attrs}></label>`;
const empty = text => `<p class="muted">${text}</p>`;
const panel = (title,content) => `<section class="panel"><div class="panel-head"><h2>${title}</h2></div>${content}</section>`;
const heading = (title,sub) => `<h1>${title}</h1><p class="sub">${sub}</p>`;
const action = (value,label,extra='') => `<button type="button" data-action="${value}" ${extra}>${label}</button>`;
const form = (id,fields,label) => `<form class="fields" data-form="${id}">${fields}<button>${label}</button></form>`;

function notify(message) {
  clearTimeout(toastTimer);
  toastBox.classList.remove('pop');
  toastBox.textContent = message;
  requestAnimationFrame(() => toastBox.classList.add('pop'));
  toastTimer = setTimeout(() => { toastBox.textContent = ''; }, 3800);
}
function persist() {
  try { localStorage.setItem(key,JSON.stringify(data)); }
  catch { notify('Browser storage is unavailable. Changes will last for this session.'); }
}
async function api(route,payload) {
  const options = payload === undefined ? {} : { method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload) };
  const result = await fetch(`/api/${route}`,options);
  const value = await result.json();
  if (!result.ok) throw new Error(value.error);
  return value;
}
async function refreshSocial() { if (profile) social = await api('social'); }
function attendanceMargin({present,total,target}) {
  if (!total) return {label:'No classes recorded',className:'muted'};
  const distance = present*100-total*target;
  if (distance >= 0) return {label:`${Math.floor(distance/target)} can miss`,className:'margin'};
  return {label:target === 100 ? '100% is out of reach' : `${Math.ceil(-distance/(100-target))} to attend`,className:'short'};
}


function overview() {
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone:'Asia/Kolkata', hour:'2-digit', minute:'2-digit', hourCycle:'h23'
  }).format(new Date());

  const date = new Intl.DateTimeFormat('en-IN', {
    timeZone:'Asia/Kolkata', weekday:'long', day:'numeric', month:'long'
  }).format(new Date());

  const classes = data.classes.filter(c => c.day === today)
    .sort((a,b) => a.start.localeCompare(b.start));
  const next = classes.find(c => c.end > clock);
  const total = data.attendance.reduce((n,r) => n+r.total,0);
  const present = data.attendance.reduce((n,r) => n+r.present,0);
  const below = data.attendance.filter(r =>
    r.total > 0 && r.present*100 < r.target*r.total).length;

  const summary = (href,label,value,detail) => `
    <a class="tile" href="#${href}">
      <span>${esc(label)}</span><strong>${esc(value)}</strong>
      <small>${esc(detail)}</small>
    </a>`;

  const upcoming = next
    ? `<div class="next-class"><span>${next.start <= clock ? 'In class now' : 'Up next'}</span>
         <h2>${esc(next.subject)}</h2>
         <p>${esc(next.start)} – ${esc(next.end)}${next.room ? ' · '+esc(next.room) : ''}</p></div>`
    : `<div class="next-class"><span>Class timetable</span>
         <h2>${classes.length ? 'Classes finished for today' : 'No classes listed for today'}</h2>
         <a href="#classes">Open weekly timetable</a></div>`;

  return `<section class="hero">
    <p class="meta">${esc(date)} · Ghaziabad</p>
    <h1>${profile ? 'Hi, '+esc(profile.name) : 'My campus'}</h1>
    ${upcoming}
  </section>
  <div class="grid dashboard-stats">
    ${summary('attendance','Attendance',pct(present,total),
      data.attendance.length ? `${below} below target` : 'Add subjects')}
    ${summary('classes','Classes',String(classes.length),'Today')}
    ${summary('circle','Groups',String(social.groups.length),'My groups')}
  </div>
  ${panel('Today’s mess', rows('mess',today,false))}
  ${panel('Today’s classes', rows('classes',today,false))}`;
}

function attendance() {
  const cards = data.attendance.map((row,index) => {
    const margin = attendanceMargin(row);
    return `<article class="panel"><div class="panel-head"><h3>${esc(row.name)}</h3><strong class="${margin.className}">${margin.label}</strong></div><p>${pct(row.present,row.total)} · ${row.present} present / ${row.total} held</p><progress class="progress" max="100" value="${row.total ? 100*row.present/row.total : 0}" aria-label="Attendance for ${esc(row.name)}"></progress>
    <form data-form="target" data-index="${index}" class="edit-target"><label class="inline">Target % <input name="target" type="number" value="${row.target}" min="1" max="100" required></label><button class="secondary">Save target</button>${action(`edit-att:${index}`,'Edit','class="secondary"')}</form></article>`;
  }).join('');
  return heading('Attendance','Set a separate target for each subject. “Can miss” assumes all upcoming classes are missed consecutively.') +
    panel('Add a subject',attendanceForm()) + (cards ? `<div class="cards">${cards}</div>` : `<p class="info">Add your first subject. The default target is 75%.</p>`);
}
function attendanceForm(row = {name:'',present:'',total:'',target:75},index) {
  return `<form class="fields" data-form="subject" ${index === undefined ? '' : `data-index="${index}"`}>${input('name','Subject',`maxlength="90" value="${esc(row.name)}" required`)}${input('present','Present',`type="number" min="0" max="10000" value="${row.present}" required`)}${input('total','Held',`type="number" min="0" max="10000" value="${row.total}" required`)}${input('target','Target %',`type="number" min="1" max="100" value="${row.target}" required`)}<button>${index === undefined ? 'Add subject' : 'Save changes'}</button>${index === undefined ? '' : action(`remove:attendance:${index}`,'Remove','class="secondary"')}</form>`;
}
function rows(kind,selected,removable = true) {
  const entries = data[kind].map((r,i)=>({...r,i})).filter(r=>r.day===selected);
  entries.sort((a,b)=> kind==='classes' ? a.start.localeCompare(b.start) : MEALS.indexOf(a.meal)-MEALS.indexOf(b.meal));
  if (!entries.length) return empty(kind==='classes' ? 'No classes set for this day.' : 'No Ghaziabad mess menu added for this day.');
  return `<div class="rows">${entries.map(r=>`<div class="row"><div><strong>${esc(kind==='classes' ? r.subject : r.meal)}</strong><small>${esc(kind==='classes' ? `${r.start}–${r.end}${r.room ? ` · ${r.room}` : ''}` : r.menu)}</small></div>${removable ? action(`remove:${kind}:${r.i}`,'Remove','class="secondary"') : ''}</div>`).join('')}</div>`;
}
function schedules(kind) {
  const classes = kind === 'classes';
  const daySelect = `<label>Day <select name="day">${opt(DAYS,day)}</select></label>`;
  const fields = classes ? `${daySelect}${input('subject','Subject','required maxlength="90"')}${input('start','Start','required type="time"')}${input('end','End','required type="time"')}${input('room','Room','maxlength="60"')}` : `${daySelect}<label>Meal<select name="meal">${opt(MEALS)}</select></label>${input('menu','Menu','required maxlength="250"')}`;
  const link = `<a class="button secondary" href="${PORTAL}" target="_blank" rel="noopener noreferrer">Official SRM portal</a>`;
  return heading(classes ? 'Class timetable' : 'Mess timetable',classes ? 'Ghaziabad · Add your section’s actual timings or import them from a CSV.' : 'Ghaziabad · Add your hostel’s weekly menu or import it from a CSV.') +
    `<div class="panel"><div class="panel-head"><h2>${esc(day)}</h2><label>View day<select id="day">${opt(DAYS,day)}</select></label></div>${rows(kind,day)}</div>` +
    panel(classes ? 'Add a class' : 'Add a meal',form(kind,fields,classes ? 'Add class' : 'Add meal')) +
    panel('Import schedule',`<div class="tools"><label>CSV file<input type="file" id="csv" accept=".csv,text/csv"></label>${action(`sample:${kind}`,'Download CSV template','class="secondary"')}${classes ? link : ''}</div>${classes ? '<p class="info">Live SRM sync is unavailable. Use your Ghaziabad section’s schedule to fill the CSV.</p>' : ''}`);
}

function circle() {
  if (!profile) return heading('Friends & groups','Create a SPARK profile to share your ID and join study groups.') + panel('Create a profile',form('profile',input('name','Display name','required maxlength="44" autocomplete="nickname"'),'Create profile'));
  const people = social.friends.map(p=>`<div class="row"><div><strong>${esc(p.name)}</strong><small>${p.id} · ${p.accepted ? 'Friend' : p.incoming ? 'Incoming request' : 'Request sent'}</small></div><div class="tools">${!p.accepted && p.incoming ? action(`accept:${p.id}`,'Accept') : ''}${action(`unfriend:${p.id}`,p.accepted ? 'Remove' : p.incoming ? 'Decline' : 'Cancel','class="secondary"')}</div></div>`).join('');
  const groups = social.groups.map(g=>`<div class="row"><div><strong>${esc(g.name)}</strong><small>${g.id} · ${g.size} ${g.size===1 ? 'member' : 'members'}</small></div>${g.invite ? action(`invite:${g.id}`,'Invite','class="secondary"') : ''}</div>`).join('');
  return heading('Friends & groups','Find a student by ID or QR. Use a private invite to join a group.') +
    panel('Your SPARK profile',`<div class="row"><div><strong>${esc(profile.name)}</strong><small>${profile.id}</small></div>${action('my-qr','My QR')}</div>`) +
    `<div class="grid split">${panel('Friends',form('find',input('id','Student ID','required maxlength="6" placeholder="I12345"'),'Find student') + `<div class="rows">${people || empty('No friends or requests yet.')}</div>`)}${panel('Study groups',form('group',input('name','Group name','required maxlength="44"'),'Create group') + `<div class="rows">${groups || empty('No groups yet.')}</div>`)}</div>` +
    panel('Join a group',form('join-text',input('code','Invite link or code','required maxlength="340"'),'Review invite'));
}
function settings() {
  return heading('Settings','Choose how SPARK looks on this device.') + panel('Appearance',form('theme',`<label>Theme<select name="theme">${Object.entries(themes).map(([code,label])=>`<option value="${code}"${code===data.theme ? ' selected' : ''}>${label}</option>`).join('')}</select></label>`,'Apply theme')) + panel('Campus','<p>SRMIST Delhi-NCR · Ghaziabad</p><p class="muted">Classes, attendance and mess menus are stored in this browser. Friends and groups are shared by profiles on the same SPARK server.</p>');
}

function render() {
  const fragment = location.hash.slice(1);
  if (fragment === 'main') return;
  tab = tabs.includes(fragment) ? fragment : 'home';
  for (const link of document.querySelectorAll('[data-tab]')) {
    if (link.dataset.tab === tab) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  const views = {home:overview,attendance,classes:()=>schedules('classes'),mess:()=>schedules('mess'),circle,settings};
  page.innerHTML = `<div class="enter">${views[tab]()}</div>`;
}

function csvRows(text) {
  const result = [];
  let row = [], value = '', quoted = false;
  for (let i=0;i<text.length;i++) {
    const char=text[i];
    if (quoted && char==='"' && text[i+1]==='"') { value+='"'; i++; }
    else if (char==='"') quoted=!quoted;
    else if (!quoted && char===',') { row.push(value.trim()); value=''; }
    else if (!quoted && (char==='\n' || char==='\r')) {
      if (char==='\r' && text[i+1]==='\n') i++;
      row.push(value.trim()); if (row.some(Boolean)) result.push(row); row=[]; value='';
    } else value+=char;
  }
  if (quoted) throw new Error('A CSV field is missing its closing quote.');
  row.push(value.trim());
  if (row.some(Boolean)) result.push(row);
  return result;
}
const headers = {classes:['day','subject','start','end','room'],mess:['day','meal','menu']};
function validateSchedule(kind,record) {
  if (!DAYS.includes(record.day)) throw new Error('Use a full weekday name such as Monday.');
  if (kind==='classes') {
    if (!record.subject || record.subject.length>90 || record.room.length>60) throw new Error('Check the subject and room.');
    const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
    if (!clock.test(record.start) || !clock.test(record.end) || record.end<=record.start) throw new Error('Use 24-hour HH:MM times, with end after start.');
  } else if (!MEALS.includes(record.meal) || !record.menu || record.menu.length>250) throw new Error('Check the meal type and menu text.');
}
async function importSchedule(kind,file) {
  if (file.size>250000) throw new Error('Choose a CSV smaller than 250 KB.');
  const [head,...rows] = csvRows(await file.text());
  if (head?.map(x=>x.toLowerCase()).join(',') !== headers[kind].join(',') || !rows.length || rows.length>500) throw new Error('Use the CSV template and add 1–500 rows.');
  const incoming = rows.map((line,index)=>{
    if (line.length!==head.length) throw new Error(`Row ${index+2} has the wrong number of fields.`);
    const record=Object.fromEntries(headers[kind].map((name,i)=>[name,line[i]]));
    try { validateSchedule(kind,record); } catch (e) { throw new Error(`Row ${index+2}. ${e.message}`); }
    return record;
  });
  const signatures = new Set(data[kind].map(x=>JSON.stringify(x)));
  let count = 0;
  for (const record of incoming) {
    const signature=JSON.stringify(record);
    if (!signatures.has(signature)) { data[kind].push(record); signatures.add(signature); count++; }
  }
  persist(); render(); notify(`${count} new entries imported.`);
}

function openDialog(title,contents) {
  stopScan();
  dialog.innerHTML = `<div class="panel-head"><h2>${title}</h2>${action('close','Close','class="secondary"')}</div>${contents}`;
  if (!dialog.open) dialog.showModal();
}
function showQR(title,value,link='') {
  openDialog(title,`<img class="qr" src="/api/qr?value=${encodeURIComponent(value)}" alt="SPARK QR code"><p>${esc(value.startsWith('spark:') ? value.split(':')[1] : value)}</p>${link ? `<label>Invite link<input value="${esc(link)}" readonly></label>${action('copy','Copy invite link')}` : ''}`);
}
function joinCode(value) {
  const cleaned = String(value).trim();
  const direct = /^spark:(S\d{5}):([\w-]{32})$/.exec(cleaned);
  if (direct) return {id:direct[1],invite:direct[2]};
  try {
    const params = new URL(cleaned).searchParams;
    const id = params.get('group'), invite = params.get('invite');
    if (/^S\d{5}$/.test(id || '') && /^[\w-]{32}$/.test(invite || '')) return {id,invite};
  } catch {}
  return null;
}
function reviewGroup(value) {
  const code = joinCode(value);
  if (!code) throw new Error('Enter a valid SPARK group invite.');
  openDialog('Join study group',`<p>Join group ${code.id}?</p>${action(`join:${code.id}:${code.invite}`,'Join group')}`);
}
async function findPerson(id) {
  const found = await api(`find?id=${encodeURIComponent(id.toUpperCase().trim())}`);
  openDialog('Student found',`<p><strong>${esc(found.name)}</strong> · ${found.id}</p>${action(`friend:${found.id}`,'Send friend request')}`);
}
async function scanned(value) {
  if (!value) throw new Error('No QR found. Try a clearer image or better lighting.');
  if (/^I\d{5}$/i.test(value.trim())) return findPerson(value);
  reviewGroup(value);
}
function stopScan() {
  scanGeneration++;
  clearTimeout(scanTimer);
  stream?.getTracks().forEach(track=>track.stop());
  stream = undefined;
}
function scanner() {
  if (!profile) { location.hash='circle'; notify('Create a profile to scan a SPARK code.'); return; }
  openDialog('Scan a SPARK QR','<p>Scan a student QR or a group invite. You can also upload a QR image.</p><div class="tools">'+action('camera','Open camera')+'<label>QR image<input id="qr-image" type="file" accept="image/*"></label></div><video autoplay playsinline muted hidden></video><div id="camera-controls"></div>');
}
async function decodeImage(blob) {
  if (window.BarcodeDetector) {
    try {
      const detector = new BarcodeDetector({formats:['qr_code']});
      const bitmap = await createImageBitmap(blob);
      try { const [result] = await detector.detect(bitmap); if (result) return result.rawValue; }
      finally { bitmap.close(); }
    } catch {}
  }

  if (!window.jsQR) throw new Error('QR decoder unavailable. Enter the student ID or paste the group invite.');
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d', {willReadFrequently:true});
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const pixels = ctx.getImageData(0,0,canvas.width,canvas.height);
    return window.jsQR(pixels.data,pixels.width,pixels.height)?.data || '';
  } finally { bitmap.close(); }

}
async function camera() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access needs HTTPS or localhost. Upload a QR image instead.');
  if (stream) return;
  const generation = scanGeneration;
  const captured = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
  if (generation!==scanGeneration) { captured.getTracks().forEach(track=>track.stop()); return; }
  stream=captured;
  const video=dialog.querySelector('video');
  video.srcObject=stream; video.hidden=false;
  dialog.querySelector('#camera-controls').innerHTML=action('capture','Scan current frame','class="secondary"');
  if (!window.BarcodeDetector) return;
  let detector;
  try { detector = new BarcodeDetector({formats:['qr_code']}); } catch { return; }
  async function next() {
    if (generation!==scanGeneration || !stream) return;
    let result;
    if (video.readyState>=2) {
      try { [result]=await detector.detect(video); } catch { return; }
    }
    if (generation!==scanGeneration) return;
    if (result) { try { await scanned(result.rawValue); return; } catch (e) { notify(e.message); } }
    scanTimer=setTimeout(next,430);
  }
  next();
}
async function capture() {
  const video=dialog.querySelector('video');
  if (!video?.videoWidth) throw new Error('Wait for the camera to start.');
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,900/video.videoWidth);
  canvas.width=Math.round(video.videoWidth*scale); canvas.height=Math.round(video.videoHeight*scale);
  canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.85));
  if (!blob) throw new Error('Could not capture the camera image.');
  await scanned(await decodeImage(blob));
}

async function submit(event) {
  const form = event.target;
  if (!form.matches('[data-form]')) return;
  event.preventDefault();
  const button = event.submitter;
  if (button) button.disabled=true;
  const values = Object.fromEntries(Array.from(new FormData(form),([k,v])=>[k,v.trim()]));
  const kind = form.dataset.form;
  const index = Number(form.dataset.index);
  try {
    if (kind==='subject') {
      const {name}=values, present=Number(values.present), total=Number(values.total), target=Number(values.target);
      if (!name || present>total) throw new Error('Enter a subject and a present count no higher than held classes.');
      const row={name,present,total,target};
      if (Number.isInteger(index)) data.attendance[index]=row; else data.attendance.push(row);
      if (dialog.open) dialog.close();
      persist(); render(); notify('Attendance saved.');
    } else if (kind==='target') {
      data.attendance[index].target=Number(values.target);
      persist(); render(); notify('Target updated.');
    } else if (kind==='classes' || kind==='mess') {
      validateSchedule(kind,values);
      data[kind].push(values); day=values.day;
      persist(); render(); notify('Schedule updated.');
    } else if (kind==='theme') {
      if (!Object.hasOwn(themes,values.theme)) return;
      data.theme=values.theme; document.documentElement.dataset.theme=data.theme;
      persist(); render(); notify('Theme applied.');
    } else if (kind==='profile') {
      profile=await api('profile',values);
      await refreshSocial(); render(); notify(`Your SPARK ID is ${profile.id}.`);
      const code=joinCode(location.href); if (code) reviewGroup(`spark:${code.id}:${code.invite}`);
    } else if (kind==='find') {
      await findPerson(values.id);
    } else if (kind==='group') {
      const group=await api('group',values);
      await refreshSocial(); render(); inviteGroup(group); notify('Group created.');
    } else if (kind==='join-text') reviewGroup(values.code);
  } catch (e) { notify(e.message); }
  finally { if (button) button.disabled=false; }
}

function inviteGroup(group) {
  if (!group?.invite) throw new Error('Invite is unavailable.');
  const url=new URL('/',location.origin);
  url.searchParams.set('group',group.id); url.searchParams.set('invite',group.invite);
  url.hash='circle';
  showQR(`Invite to ${esc(group.name)}`,`spark:${group.id}:${group.invite}`,url.href);
}
async function clicking(event) {
  const button=event.target.closest('[data-action]');
  if (!button) return;
  const [mode,arg,extra]=button.dataset.action.split(':');
  button.disabled=true;
  try {
    if (mode==='close') dialog.close();
    else if (mode==='edit-att') openDialog('Edit attendance',attendanceForm(data.attendance[arg],Number(arg)));
    else if (mode==='remove') {
      data[arg].splice(Number(extra),1); persist(); if(dialog.open) dialog.close(); render(); notify('Entry removed.');
    } else if (mode==='my-qr') showQR('Your student QR',profile.id);
    else if (mode==='invite') inviteGroup(social.groups.find(g=>g.id===arg));
    else if (mode==='copy') {
      const field=dialog.querySelector('input');
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(field.value);
      else { field.select(); if (!document.execCommand('copy')) throw new Error('Select and copy the invite link.'); }
      notify('Invite link copied.');
    } else if (['friend','accept','unfriend'].includes(mode)) {
      await api('friend',{id:arg,accept:mode==='accept',remove:mode==='unfriend'});
      await refreshSocial(); if(dialog.open) dialog.close(); render();
      notify({friend:'Friend request sent.',accept:'Friend added ✦',unfriend:'Connection removed.'}[mode]);
    } else if (mode==='join') {
      const group=await api('join',{id:arg,invite:extra});
      history.replaceState(null,'','/#circle');
      await refreshSocial(); dialog.close(); render(); notify(`Joined ${group.name}.`);
    } else if (mode==='camera') await camera();
    else if (mode==='capture') await capture();
    else if (mode==='sample') {
      const sample=arg==='classes' ? 'Monday,Example class,09:00,09:50,Room A' : 'Monday,Breakfast,"Example menu, replace this"';
      const url=URL.createObjectURL(new Blob([`${headers[arg].join(',')}\n${sample}\n`],{type:'text/csv'}));
      const link=document.createElement('a'); link.href=url; link.download=`spark-${arg}-template.csv`; link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
  } catch (e) { notify(e.message); }
  finally { button.disabled=false; }
}

document.addEventListener('submit',submit);
document.addEventListener('click',clicking);
document.querySelector('#scan').addEventListener('click',scanner);
dialog.addEventListener('close',stopScan);
window.addEventListener('hashchange',()=>{ render(); if(tab==='circle') refreshSocial().then(()=>{if(tab==='circle') render();}).catch(e=>notify(e.message)); });
document.addEventListener('change',async event=>{
  const field=event.target;
  if (field.id==='day') { day=field.value; render(); }
  if (field.id==='csv' && field.files[0]) { try { await importSchedule(tab,field.files[0]); } catch(e) { field.value=''; notify(e.message); } }
  if (field.id==='qr-image' && field.files[0]) { try { await scanned(await decodeImage(field.files[0])); } catch(e) { field.value=''; notify(e.message); } }
});

render();
(async()=>{
  try {
    profile=await api('me');
    await refreshSocial(); render();
    const code=joinCode(location.href);
    if (code && profile) reviewGroup(`spark:${code.id}:${code.invite}`);
    else if (code) { location.hash='circle'; notify('Create a profile to accept the group invite.'); }
  } catch(e) { notify(e.message || 'Could not connect to SPARK.'); }
})();
