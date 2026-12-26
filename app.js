const today = new Date();
const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const addDays = n => { const d = new Date(today); d.setDate(d.getDate()+n); return d; };

const demoTasks = () => [
  {id:1,name:'סקירת סקיצות לאתר',duration:'1h 30m',date:iso(today),time:'09:30',priority:'High',due:iso(today),notes:'',done:false},
  {id:2,name:'הכנת הצעת מחיר ללקוח',duration:'2h',date:iso(today),time:'11:00',priority:'Medium',due:iso(today),notes:'',done:false},
  {id:3,name:'פגישת צוות',duration:'45m',date:iso(today),time:'14:00',priority:'Low',due:iso(addDays(1)),notes:'',done:false},
  {id:4,name:'עדכון דוח נתונים',duration:'1h',date:iso(addDays(-1)),time:'10:00',priority:'High',due:iso(addDays(-1)),notes:'',done:false},
  {id:5,name:'שליחת חשבוניות ינואר',duration:'30m',date:iso(addDays(-2)),time:'16:00',priority:'Medium',due:iso(addDays(-2)),notes:'',done:false},
  {id:6,name:'פגישה על האתר',duration:'1h',date:iso(addDays(1)),time:'11:00',priority:'High',due:iso(addDays(2)),notes:'',done:false},
  {id:7,name:'תכנון רבעוני',duration:'3h',date:iso(addDays(3)),time:'09:00',priority:'Medium',due:iso(addDays(5)),notes:'',done:true}
];
const demoPayments = () => [
  {id:1,customer:'Northstar Studio',amount:3200,date:'2026-01-18',status:'Paid',note:'INV-1048'},
  {id:2,customer:'Ava Mitchell',amount:1450,date:'2026-01-17',status:'Paid',note:'מקדמה לאתר'},
  {id:3,customer:'Atlas Coffee',amount:2800,date:'2026-01-16',status:'Pending',note:'INV-1052'},
  {id:4,customer:'Northstar Studio',amount:1800,date:'2026-01-12',status:'Pending',note:'שלב ב׳'},
  {id:5,customer:'Greenhouse Labs',amount:2200,date:'2026-01-10',status:'Paid',note:'ייעוץ'},
  {id:6,customer:'Ava Mitchell',amount:1030,date:'2026-01-08',status:'Pending',note:''}
];

const currencySymbols={ILS:'₪',USD:'$',EUR:'€',GBP:'£'};
let currency='ILS';

const $=s=>document.querySelector(s);

// ---------- Hebrew labels ----------
// Saved data keeps English values (High, Paid, Rent & office…); only what's on screen is in Hebrew.
const PRIORITY_HE={High:'גבוהה',Medium:'בינונית',Low:'נמוכה'};
const STATUS_HE={Paid:'שולם',Pending:'ממתין'};
const CATEGORY_HE={'Rent & office':'שכירות ומשרד','Software & subscriptions':'תוכנה ומנויים','Equipment':'ציוד','Suppliers & materials':'ספקים וחומרים','Marketing':'שיווק','Travel & car':'נסיעות ורכב','Salaries & freelancers':'משכורות ופרילנסרים','Taxes & fees':'מסים ואגרות','Other':'אחר'};
const priorityHe=p=>PRIORITY_HE[p]||p;
const statusHe=s=>STATUS_HE[s]||s;
const categoryHe=c=>CATEGORY_HE[c]||c;
// Durations: "1h 30m" (or "1ש 30ד", "שעה וחצי") → "1:30 ש׳" style text
function durationHe(text){
  if(!text)return '—';
  const mins=parseDuration(text),h=Math.floor(mins/60),m=mins%60;
  if(!h)return `${m} דק׳`;
  if(!m)return h===1?'שעה':h===2?'שעתיים':`${h} שעות`;
  return `${h}:${String(m).padStart(2,'0')} שע׳`;
}
const HE_DATE=(d,opts)=>d.toLocaleDateString('he-IL',opts);
const $$=s=>[...document.querySelectorAll(s)];

// ---------- Signed-in user and their data ----------
const GOOGLE_CLIENT_ID=(window.ORBIT_CONFIG&&window.ORBIT_CONFIG.googleClientId)||'';
let currentUser=null;
let tasks=[],payments=[];

// Each Google account gets its own saved tasks and payments on this device.
const userKey=name=>`orbit${name}:${currentUser.sub}`;
const saveTasks=()=>localStorage.setItem(userKey('Tasks'),JSON.stringify(tasks));
const savePayments=()=>localStorage.setItem(userKey('Payments'),JSON.stringify(payments));
const readJson=key=>{try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}};

function loadUserData(){
  tasks=readJson(userKey('Tasks'));
  payments=readJson(userKey('Payments'));
  // The first account to sign in takes over data saved before login existed.
  // Sample data is only for testing on this computer; a new user on the website starts empty.
  const cloud=window.OrbitCloud&&OrbitCloud.enabled;
  if(!tasks){tasks=readJson('orbitTasks')||(cloud?[]:demoTasks());localStorage.removeItem('orbitTasks');saveTasks()}
  if(!payments){payments=readJson('orbitPayments')||(cloud?[]:demoPayments());localStorage.removeItem('orbitPayments');savePayments()}

  // Companies: everything saved before companies existed goes to the first one.
  companies=readJson(userKey('Companies'))||[];
  if(!companies.length){companies=[{id:newCompanyId(),name:'החברה שלי',color:COMPANY_COLORS[0]}];saveCompanies()}
  const ids=new Set(companies.map(c=>c.id));
  let fixed=false;
  for(const item of [...tasks,...payments])if(!ids.has(item.companyId)){item.companyId=companies[0].id;fixed=true}
  if(fixed){saveTasks();savePayments()}
  // Customer lists: the first time, each company gets the customers it already has
  // (hourly rates, meetings and income payments), so nothing has to be typed again.
  let imported=false;
  for(const c of companies){
    if(Array.isArray(c.customers))continue;
    c.customers=[];imported=true;
    Object.values(c.rates||{}).forEach(r=>ensureCustomer(c.id,r.name,{rate:Number(r.rate)||0},false));
    tasks.filter(t=>t.companyId===c.id&&t.customer).forEach(t=>ensureCustomer(c.id,t.customer,{},false));
    payments.filter(p=>p.companyId===c.id&&!isExpense(p)).forEach(p=>ensureCustomer(c.id,p.customer,{},false));
    delete c.rates;
  }
  if(imported)saveCompanies();
  activeCompany=localStorage.getItem(userKey('ActiveCompany'))||'all';
  if(activeCompany!=='all'&&!ids.has(activeCompany))activeCompany='all';
  if(companies.length===1)activeCompany=companies[0].id;
}

// ---------- Companies ----------
const COMPANY_COLORS=['#665cf6','#16a34a','#e9a23b','#df6868','#0ea5e9','#db2777','#64748b'];
let companies=[],activeCompany='all';
const saveCompanies=()=>localStorage.setItem(userKey('Companies'),JSON.stringify(companies));
const newCompanyId=()=>'c'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const companyById=id=>companies.find(c=>c.id===id);
const inCompany=item=>activeCompany==='all'||item.companyId===activeCompany;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// Small coloured company label, shown on rows only in the "All companies" view.
function companyTag(id){
  if(activeCompany!=='all'||companies.length<2)return '';
  const c=companyById(id);
  return c?`<span class="company-tag"><i style="background:${c.color}"></i>${esc(c.name)}</span>`:'';
}

function renderCompanyBar(){
  const chip=(id,name,color)=>`<button type="button" class="company-chip ${activeCompany===id?'active':''}" data-company="${id}" aria-pressed="${activeCompany===id}">${color?`<i style="background:${color}"></i>`:''}${esc(name)}</button>`;
  $('#companyBar').innerHTML=(companies.length>1?chip('all','כל החברות',''):'')
    +companies.map(c=>chip(c.id,c.name,c.color)).join('')
    +'<button type="button" class="company-chip manage" data-company="manage">✎ ניהול חברות</button>';
}

function renderAll(){renderCompanyBar();renderTasks();renderPayments();if(window.renderCustomersView)window.renderCustomersView()}

function setActiveCompany(id){
  activeCompany=id;
  localStorage.setItem(userKey('ActiveCompany'),id);
  renderAll();
}

// The "Manage companies" dialog edits a copy, and nothing changes until Save.
let draftCompanies=[];
const companyCounts=id=>({tasks:tasks.filter(t=>t.companyId===id).length,payments:payments.filter(p=>p.companyId===id).length});
// Hebrew counts: count(1,'משימה אחת','משימות') → 'משימה אחת', count(3,…) → '3 משימות'
const plural=(n,one,many)=>n===1?one:`${n} ${many}`;

function renderCompanyRows(){
  $('#companyRows').innerHTML=draftCompanies.filter(c=>!c.deleted).map(c=>{
    const n=companyCounts(c.id);
    return `<div class="company-row" data-id="${c.id}"><i class="company-dot" style="background:${c.color}"></i><input class="company-name" value="${esc(c.name)}" placeholder="שם החברה" maxlength="40" aria-label="שם החברה"><small>${plural(n.tasks,'משימה אחת','משימות')} · ${plural(n.payments,'תשלום אחד','תשלומים')}</small><button type="button" class="row-menu delete-company" aria-label="מחיקת החברה" title="מחיקת החברה">×</button></div>`;
  }).join('');
}

function openCompanyModal(){
  draftCompanies=companies.map(c=>({...c}));
  $('#companyError').hidden=true;
  renderCompanyRows();
  $('#companyBackdrop').classList.add('open');
}
function closeCompanyModal(){$('#companyBackdrop').classList.remove('open')}

function addCompanyRow(){
  const used=new Set(draftCompanies.filter(c=>!c.deleted).map(c=>c.color));
  const color=COMPANY_COLORS.find(c=>!used.has(c))||COMPANY_COLORS[draftCompanies.length%COMPANY_COLORS.length];
  draftCompanies.push({id:newCompanyId(),name:'',color});
  renderCompanyRows();
  const inputs=$$('#companyRows input');inputs[inputs.length-1].focus();
}

function deleteCompanyRow(id){
  const left=draftCompanies.filter(c=>!c.deleted);
  if(left.length<=1){showToast('צריכה להישאר לפחות חברה אחת');return}
  const c=draftCompanies.find(x=>x.id===id),n=companyCounts(id);
  if(n.tasks||n.payments){
    const what=[n.tasks&&plural(n.tasks,'משימה אחת','משימות'),n.payments&&plural(n.payments,'תשלום אחד','תשלומים')].filter(Boolean).join(' ו');
    const ok=confirm(`למחוק את "${c.name||'החברה הזו'}" יחד עם ${what}?\n\nהם יימחקו מהאפליקציה כשתלחצו על שמירה. אי אפשר לבטל את זה.`);
    if(!ok)return;
  }
  c.deleted=true;
  renderCompanyRows();
}

function saveCompanyModal(e){
  e.preventDefault();
  const kept=draftCompanies.filter(c=>!c.deleted).map(({deleted,meetingPrice,...c})=>({...c,name:c.name.trim()})); // keeps each company's customer rates
  const error=msg=>{const el=$('#companyError');el.textContent=msg;el.hidden=false};
  if(kept.some(c=>!c.name))return error('לכל חברה צריך להיות שם.');
  const names=kept.map(c=>c.name.toLowerCase());
  if(new Set(names).size!==names.length)return error('יש שתי חברות עם אותו שם.');
  const removed=new Set(draftCompanies.filter(c=>c.deleted).map(c=>c.id));
  if(removed.size){
    tasks=tasks.filter(t=>!removed.has(t.companyId));
    payments=payments.filter(p=>!removed.has(p.companyId));
    saveTasks();savePayments();
  }
  companies=kept;saveCompanies();
  if(activeCompany!=='all'&&!companyById(activeCompany))activeCompany='all';
  if(companies.length===1)activeCompany=companies[0].id;
  localStorage.setItem(userKey('ActiveCompany'),activeCompany);
  closeCompanyModal();
  renderAll();
  showToast('החברות נשמרו');
}

function greeting(){
  const h=new Date().getHours();
  const part=h<5?'לילה טוב':h<12?'בוקר טוב':h<18?'צהריים טובים':'ערב טוב';
  return currentUser&&currentUser.firstName?`${part}, ${currentUser.firstName}`:part;
}

function showProfile(){
  $('#profileName').textContent=currentUser.name||currentUser.email;
  $('#profileEmail').textContent=currentUser.email||'';
  const avatar=$('#profileAvatar');
  avatar.textContent='';
  if(currentUser.picture){
    const img=document.createElement('img');
    img.src=currentUser.picture;img.alt='';img.referrerPolicy='no-referrer';
    avatar.appendChild(img);
  }else{
    avatar.textContent=(currentUser.name||currentUser.email||'?').split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase();
  }
}

function startSession(user){
  currentUser=user;
  OrbitAccounts.remember(user);
  loadUserData();
  showProfile();
  document.body.classList.remove('signed-out');
  $$('.nav-item[data-view="tasks"]')[0].click();
  renderAll();renderRequests();
}

// ---------- Sign in with Google ----------
function showLoginError(text){const el=$('#loginError');el.textContent=text;el.hidden=!text}

// Reads the profile inside the ID token Google returns. There is no server here,
// so this only decides whose data to show on this device; it is not a security check.
function decodeJwt(token){
  const part=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
  const bytes=atob(part);
  const json=decodeURIComponent(bytes.split('').map(c=>'%'+c.charCodeAt(0).toString(16).padStart(2,'0')).join(''));
  return JSON.parse(json);
}

// ---------- Cloud (the website) ----------
const cloudOn=()=>!!(window.OrbitCloud&&OrbitCloud.enabled);
const LOGIN_NOTE_LOCAL='המשימות והתשלומים נשמרים במכשיר הזה, בנפרד לכל חשבון Google.';
const LOGIN_NOTE_CLOUD='הנתונים נשמרים בחשבון שלך, וזמינים מכל מחשב שתיכנסו ממנו.';
function setLoginBusy(text){
  const note=$('.login-note');note.textContent=text||(cloudOn()?LOGIN_NOTE_CLOUD:LOGIN_NOTE_LOCAL);
  note.classList.toggle('busy',!!text);$('#googleButton').style.visibility=$('#loginAccounts').style.visibility=text?'hidden':'';
}
// Signs in to the cloud, brings this user's data into the browser, then opens the app.
async function openFromCloud(user,idToken){
  setLoginBusy('טוען את הנתונים שלך…');showLoginError('');
  try{
    if(idToken)await OrbitCloud.signIn(idToken,user.sub);
    else if(!(await OrbitCloud.resume(user.sub))){
      // This account's session has ended: it has to sign in with Google again.
      localStorage.removeItem('orbitUser');OrbitAccounts.forget(user.sub);OrbitAccounts.renderLogin();
      setLoginBusy('');showLoginError(`צריך להיכנס שוב עם ${user.email||'חשבון Google'}.`);return false}
    await OrbitCloud.pull(user.sub);
  }catch(err){
    setLoginBusy('');
    showLoginError('לא הצלחנו לטעון את הנתונים מהענן: '+(err&&err.message||err)+'. נסו שוב.');
    return false;
  }
  setLoginBusy('');
  localStorage.setItem('orbitUser',JSON.stringify(user));
  startSession(user);
  return true;
}

function handleCredential(response){
  let p;
  try{p=decodeJwt(response.credential)}catch{showLoginError('התשובה מ-Google לא הייתה קריאה. נסו שוב.');return}
  if(p.aud!==GOOGLE_CLIENT_ID||!p.sub){showLoginError('הכניסה הזו לא הונפקה עבור האפליקציה הזו.');return}
  const user={sub:p.sub,email:p.email||'',name:p.name||'',firstName:p.given_name||(p.name||'').split(' ')[0],picture:p.picture||''};
  if(currentUser){OrbitAccounts.add(user,response.credential);return} // another account is open
  if(cloudOn()){openFromCloud(user,response.credential).then(ok=>{if(ok)showToast(`נכנסת בתור ${user.email||user.name}`)});return}
  localStorage.setItem('orbitUser',JSON.stringify(user));
  showLoginError('');
  startSession(user);
  showToast(`נכנסת בתור ${user.email||user.name}`);
}

function initGoogleLogin(){
  google.accounts.id.initialize({client_id:GOOGLE_CLIENT_ID,callback:handleCredential,ux_mode:'popup',auto_select:false});
  google.accounts.id.renderButton($('#googleButton'),{theme:'outline',size:'large',shape:'pill',text:'signin_with',width:280,locale:'he'});
  if(!currentUser&&!readJson('orbitUser')&&!OrbitAccounts.list().length)google.accounts.id.prompt();
}

// ---------- Google Calendar ----------
const CALENDAR_SCOPE='https://www.googleapis.com/auth/calendar.events';
const GMAIL_READ_SCOPE='https://www.googleapis.com/auth/gmail.readonly';
const GMAIL_SEND_SCOPE='https://www.googleapis.com/auth/gmail.send';
let calendarToken=null; // Google access token {value, expiresAt, scopes}, kept in memory only (used for Calendar and Gmail)

// "1h 30m", "45m", "2h", "1.5h", "90" → minutes (30 if empty or unreadable)
function parseDuration(text){
  const s=String(text||'').toLowerCase();
  if(/^\s*(שעה|שעתיים)(\s*וחצי)?\s*$/.test(s))return (s.includes('שעתיים')?120:60)+(s.includes('וחצי')?30:0);
  if(/^\s*חצי\s*שעה\s*$/.test(s))return 30;
  const hm=s.match(/^\s*(\d+):(\d{2})\s*$/);if(hm)return Number(hm[1])*60+Number(hm[2]);
  const h=s.match(/(\d+(?:\.\d+)?)\s*(?:h|ש)/),m=s.match(/(\d+)\s*(?:m|ד)/);
  let mins=(h?parseFloat(h[1])*60:0)+(m?parseInt(m[1],10):0);
  if(!h&&!m&&/^\s*\d+\s*$/.test(s))mins=parseInt(s,10);
  return mins>0?Math.round(mins):30;
}

// True when the current Google token is still valid and covers these scopes.
const hasToken=scopes=>!!calendarToken&&calendarToken.expiresAt>Date.now()+60000&&scopes.every(s=>calendarToken.scopes.has(s));
const SCOPE_NAMES={[CALENDAR_SCOPE]:'יומן Google',[GMAIL_READ_SCOPE]:'קריאת מיילים ב-Gmail',[GMAIL_SEND_SCOPE]:'שליחת מיילים ב-Gmail'};

// Must be called straight from a click/submit, so the browser allows Google's permission popup.
// Asks for the given scopes, plus any the app already had, so one token serves Calendar and Gmail.
function getGoogleToken(scopes){
  if(hasToken(scopes))return Promise.resolve(calendarToken.value);
  const wanted=[...new Set([...scopes,...(calendarToken?calendarToken.scopes:[])])];
  return new Promise((resolve,reject)=>{
    if(!(window.google&&google.accounts&&google.accounts.oauth2)){reject(new Error('אין חיבור ל-Google'));return}
    const client=google.accounts.oauth2.initTokenClient({
      client_id:GOOGLE_CLIENT_ID,scope:wanted.join(' '),include_granted_scopes:true,
      callback:r=>{
        if(r.error){reject(new Error(r.error_description||r.error));return}
        const missing=scopes.filter(s=>!google.accounts.oauth2.hasGrantedAllScopes(r,s));
        if(missing.length){reject(new Error(`לא ניתנה הרשאה ל${missing.map(s=>SCOPE_NAMES[s]).join(' ול')}. סמנו את כל התיבות כש-Google שואל`));return}
        calendarToken={value:r.access_token,expiresAt:Date.now()+Number(r.expires_in||3600)*1000,scopes:new Set(String(r.scope||wanted.join(' ')).split(' '))};
        resolve(r.access_token);
      },
      error_callback:e=>reject(new Error(e&&e.type==='popup_closed'?'חלון Google נסגר':e&&e.type==='popup_failed_to_open'?'הדפדפן חסם את החלון של Google':'ההרשאה מ-Google נכשלה'))
    });
    client.requestAccessToken(currentUser&&currentUser.email?{hint:currentUser.email}:{});
  });
}
const getCalendarToken=()=>getGoogleToken([CALENDAR_SCOPE]);

const localDateTime=d=>`${iso(d)}T${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}:00`;

const EVENTS_URL='https://www.googleapis.com/calendar/v3/calendars/primary/events';

function calendarEventBody(task){
  const start=new Date(`${task.date}T${task.time}:00`);
  const end=new Date(start.getTime()+parseDuration(task.duration)*60000);
  const timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  const company=companyById(task.companyId);
  const description=[task.notes,task.customer&&`לקוח: ${task.customer}`,company&&`חברה: ${company.name}`,`עדיפות: ${priorityHe(task.priority)}`,`תאריך יעד: ${task.due.split('-').reverse().join('.')}`,'נוסף מ-Orbit'].filter(Boolean).join('\n');
  return {summary:task.name,description,start:{dateTime:localDateTime(start),timeZone},end:{dateTime:localDateTime(end),timeZone}};
}

// A request to a Google API (Calendar or Gmail), with readable error messages.
async function calendarRequest(method,url,token,body){
  const api=/gmail\.googleapis/.test(url)?'Gmail':'Google Calendar';
  const apiHe=api==='Gmail'?'Gmail':'יומן Google';
  const res=await fetch(url,{method,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
  if(res.ok)return res.status===204?null:res.json();
  if(res.status===401)calendarToken=null;
  let msg=`שגיאה ב${apiHe} (${res.status})`;
  try{const j=await res.json();if(j.error&&j.error.message)msg=j.error.message}catch{}
  if(/has not been used|is disabled/i.test(msg))msg=`צריך להפעיל את ה-${api} API ב-Google Cloud Console`;
  else if(/insufficient authentication scopes/i.test(msg)){calendarToken=null;msg=`לאפליקציה עדיין אין הרשאה ל${apiHe}. נסו שוב ואשרו גישה`}
  const err=new Error(msg);err.status=res.status;throw err;
}

// Adds the task to Google Calendar, or updates its event if it already has one.
async function syncTaskToCalendar(task,tokenPromise){
  const token=await tokenPromise;
  const body=calendarEventBody(task);
  if(task.calendarEventId){
    try{return await calendarRequest('PATCH',`${EVENTS_URL}/${encodeURIComponent(task.calendarEventId)}`,token,body)}
    catch(err){if(err.status!==404&&err.status!==410)throw err} // the event was deleted in Google Calendar: add it again
  }
  return calendarRequest('POST',EVENTS_URL,token,body);
}

async function deleteCalendarEvent(eventId,tokenPromise){
  const token=await tokenPromise;
  try{await calendarRequest('DELETE',`${EVENTS_URL}/${encodeURIComponent(eventId)}`,token)}
  catch(err){if(err.status!==404&&err.status!==410)throw err} // already gone
}

function setupGoogleLogin(){
  if(location.protocol==='file:'){showLoginError('הכניסה עם Google לא עובדת כשפותחים את הקובץ ישירות. הפעילו שרת מקומי בתיקייה (למשל: npx serve .) ופתחו את http://localhost.');return}
  if(!GOOGLE_CLIENT_ID||GOOGLE_CLIENT_ID.startsWith('YOUR_CLIENT_ID')){showLoginError('הכניסה עם Google עדיין לא מוגדרת. הוסיפו את ה-Client ID של Google בקובץ config.js.');return}
  if(window.google&&google.accounts&&google.accounts.id){initGoogleLogin();return}
  const script=$('#gsiScript');
  script.addEventListener('load',initGoogleLogin);
  script.addEventListener('error',()=>showLoginError('אין חיבור ל-Google. בדקו את החיבור לאינטרנט וטענו את הדף מחדש.'));
}

$('#todayLabel').textContent=HE_DATE(today,{weekday:'long',day:'numeric',month:'long'});

let toastTimer,toastAction=null;
// action (optional): {label, onClick}, shown as a button in the message, e.g. Undo.
function showToast(text,ms=2200,action=null){
  const el=$('#toast'),btn=$('#toastAction');
  $('#toastText').textContent=text;
  toastAction=action;btn.hidden=!action;if(action)btn.textContent=action.label;
  el.classList.add('show');clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{el.classList.remove('show');toastAction=null},ms);
}
$('#toastAction').addEventListener('click',()=>{const a=toastAction;toastAction=null;$('#toast').classList.remove('show');if(a)a.onClick()});

function formatDate(isoDate){const d=new Date(isoDate+'T12:00:00');const current=iso(today);const diff=isoDate.localeCompare(current);if(diff===0)return 'היום';if(isoDate===iso(addDays(1)))return 'מחר';if(isoDate===iso(addDays(-1)))return 'אתמול';return HE_DATE(d,{day:'numeric',month:'short'})}

// When a task or payment was created: saved as createdAt; older items get it from their id (made from the time).
function createdOf(item){
  if(item.createdAt)return item.createdAt;
  const id=Number(item.id)||0,ms=id>1e14?Math.floor(id/100):id>1e12?id:0;
  return ms>1e12&&ms<=Date.now()+864e5?ms:null;
}
const createdIso=item=>{const ms=createdOf(item);return ms?iso(new Date(ms)):null};
// A payment's due date; older payments without one are due on their date.
const paymentDue=p=>p.due||p.date;
const paymentLate=p=>!isPaid(p)&&paymentDue(p)<iso(today);
// The "יעד … · נוצר …" line under a row's name.
function rowDates(due,item,{late=false,dueToday=false,done=false}={}){
  const created=createdIso(item);
  const dueText=`<span class="${late?'late':dueToday?'due-today':''}" title="תאריך יעד">יעד: ${formatDate(due)}${late?' · באיחור':dueToday&&!done?' · היום':''}</span>`;
  return `<div class="row-dates">${dueText}${created?`<span title="תאריך יצירה">נוצר: ${formatDate(created)}</span>`:''}</div>`;
}

// ---------- Filter tasks by customer ----------
// The picker lists the customers of the company you're looking at (all companies: everyone),
// plus any customer name used on a task that isn't in a list. The value is the name's key (case and spaces ignored).
let taskCustomerFilter='';
function fillTaskCustomerFilter(scoped){
  const sel=$('#taskCustomer');if(!sel)return;
  const names=new Map(); // key -> {name, count}
  const add=n=>{const k=rateKey(n);if(k&&!names.has(k))names.set(k,{name:n.trim(),count:0})};
  for(const c of companies)if(activeCompany==='all'||c.id===activeCompany)customersOf(c.id).forEach(x=>add(x.name));
  for(const t of scoped)if(t.customer){add(t.customer);names.get(rateKey(t.customer)).count++}
  if(taskCustomerFilter&&!names.has(taskCustomerFilter))taskCustomerFilter=''; // e.g. after switching company
  const list=[...names].sort((a,b)=>a[1].name.localeCompare(b[1].name,'he'));
  sel.innerHTML='<option value="">כל הלקוחות</option>'+list.map(([k,v])=>`<option value="${esc(k)}">${esc(v.name)} (${v.count})</option>`).join('');
  sel.value=taskCustomerFilter;
  sel.classList.toggle('active',!!taskCustomerFilter);
}
// Open Tasks showing every task of one customer (used by the Customers tab).
function showCustomerTasks(companyId,name){
  taskCustomerFilter=rateKey(name);
  $('#taskSearch').value='';
  $$('#taskTabs .tab').forEach(t=>t.classList.toggle('active',t.dataset.filter==='all'));
  if(companyId&&activeCompany!=='all'&&activeCompany!==companyId)setActiveCompany(companyId);
  $('.nav-item[data-view="tasks"]').click();
  renderTasks();
}
window.showCustomerTasks=showCustomerTasks;

function renderTasks(){
  const active=$('#taskTabs .tab.active')?.dataset.filter||'upcoming';
  const search=$('#taskSearch').value.toLowerCase();
  const sort=$('#taskSort').value;
  const scoped=tasks.filter(inCompany);
  fillTaskCustomerFilter(scoped);
  let list=scoped.filter(t=>(t.name+' '+t.notes+' '+(t.description||'')+' '+(t.customer||'')).toLowerCase().includes(search));
  if(taskCustomerFilter)list=list.filter(t=>rateKey(t.customer)===taskCustomerFilter);
  if(active==='meetings')list=list.filter(isMeeting);
  $('#meetingSummary').hidden=active!=='meetings';
  if(active==='meetings')renderMeetingSummary();
  if(active==='today')list=list.filter(t=>t.date===iso(today));
  if(active==='upcoming')list=list.filter(t=>t.date>=iso(today)&&!t.done);
  if(active==='done')list=list.filter(t=>t.done);
  if(sort==='priority'){const rank={High:0,Medium:1,Low:2};list.sort((a,b)=>rank[a.priority]-rank[b.priority])}
  else if(sort==='due')list.sort((a,b)=>a.due.localeCompare(b.due));
  else list.sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
  $('#taskList').innerHTML=list.length?list.map(t=>{
    const overdue=!t.done&&t.due<iso(today); const dueToday=t.due===iso(today)&&!t.done;
    return `<div class="task-row" data-id="${t.id}"><button class="check-button ${t.done?'done':''}" aria-label="סימון כהושלמה"></button><div class="task-main"><strong class="${t.done?'done-title':''}" title="לחיצה כפולה להצגת כל הפרטים">${esc(t.name)}</strong><div class="task-meta">${t.description?'<span class="desc-mark" title="יש תיאור מלא">☰ תיאור</span>':''}<span>⌁ ${durationHe(t.duration)}</span><span>${t.time||''}</span>${t.calendarEventId?'<span class="cal-mark" title="ביומן Google">✓ יומן Google</span>':''}${meetingBadge(t)}${companyTag(t.companyId)}</div>${rowDates(t.due,t,{late:overdue,dueToday,done:t.done})}</div><span class="priority ${t.priority.toLowerCase()}">${priorityHe(t.priority)}</span><div class="task-date"><strong>${formatDate(t.date)}</strong>${t.time?`<span class="task-time">${esc(t.time)}</span>`:''}</div><div class="duration">${esc(durationHe(t.duration))}</div><button class="row-menu" aria-label="תפריט משימה" aria-haspopup="menu">•••</button></div>`
  }).join('<div style="height:1px"></div>'):'<div style="padding:50px;text-align:center;color:#929bab">'+(active==='meetings'?'אין פגישות עם לקוחות. הוסיפו לקוח ומחיר למשימה.':'לא נמצאו משימות')+'</div>';
  const open=scoped.filter(t=>!t.done); const todayTasks=scoped.filter(t=>t.date===iso(today));
  const nowMins=new Date().getHours()*60+new Date().getMinutes();
  const leftMins=todayTasks.filter(t=>!t.done).reduce((sum,t)=>{const [h,m]=(t.time||'00:00').split(':').map(Number),start=h*60+m,len=parseDuration(t.duration);return sum+Math.max(0,Math.min(len,start+len-nowMins))},0);
  $('#timeLeft').textContent=leftMins?durationHe(`${leftMins}m`):'אין'; $('#completedToday').textContent=`${todayTasks.filter(t=>t.done).length} מתוך ${todayTasks.length}`;
  $('#highPriority').textContent=`${open.filter(t=>t.priority==='High').length} פתוחות`;
  $('#overdueCount').textContent=plural(open.filter(t=>t.due<iso(today)).length,'משימה אחת','משימות');
}

// Payments are income (money in) or expenses (money out); older ones without a type are income.
const isExpense=p=>p.type==='expense';
const sumOf=list=>list.reduce((s,p)=>s+p.amount,0);
const isPaid=p=>p.status==='Paid';

// ---------- Meetings with customers: hourly rate and charging ----------
// Each customer has an hourly rate, per company (the same customer can pay differently in two companies).
// A meeting is charged: rate × length. For example 1.25 hours × ₪100 = ₪125.
// Charging adds a pending income payment, linked to the meeting, so you can follow it in Payments.
// Each company keeps its own customer list: {id, name, email, phone, rate (per hour), notes}.
const rateKey=name=>String(name||'').trim().toLowerCase();
const customersOf=companyId=>((companyById(companyId)||{}).customers)||[];
const findCustomer=(companyId,name)=>customersOf(companyId).find(c=>rateKey(c.name)===rateKey(name))||null;
const newCustomerId=()=>'cu'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
// Adds the customer to the company's list if it isn't there yet.
function ensureCustomer(companyId,name,extra={},save=true){
  name=String(name||'').trim();
  const company=companyById(companyId);
  if(!name||!company)return null;
  let c=findCustomer(companyId,name);
  if(!c){c={id:newCustomerId(),name,email:'',phone:'',rate:0,notes:'',...extra};company.customers=[...customersOf(companyId),c];if(save)saveCompanies()}
  return c;
}
function customerRate(companyId,name){const c=findCustomer(companyId,name);return c?Number(c.rate)||0:0}
function setCustomerRate(companyId,name,rate){
  const c=ensureCustomer(companyId,name,{},false);if(!c)return;
  c.rate=Number(rate)>0?Number(rate):0;
  saveCompanies();
}
const round2=n=>Math.round(n*100)/100;
const meetingHours=t=>parseDuration(t.duration)/60;
// A meeting's own rate (t.rate) if it was set differently, otherwise the customer's current rate.
const meetingRate=t=>t.customer?(Number(t.rate)>0?Number(t.rate):customerRate(t.companyId,t.customer)):0;
const meetingPrice=t=>{const r=meetingRate(t);return r?round2(r*meetingHours(t)):Number(t.price)||0};
const isMeeting=t=>!!t.customer||Number(t.price)>0;
const linkedPayment=t=>t.paymentId?payments.find(p=>p.id===t.paymentId)||null:null;
const fmtMoney=n=>currencySymbols[currency]+Number(n).toLocaleString(undefined,{maximumFractionDigits:2});
const fmtHours=h=>`${Number(h.toFixed(2))} ${h===1?'שעה':'שעות'}`;
const calcText=t=>{const r=meetingRate(t);return r?`${fmtHours(meetingHours(t))} × ${fmtMoney(r)} לשעה`:''};
// "ל-Toshiba" but "לדנה"
const toName=n=>`ל${/^[\u0590-\u05FF]/.test(n)?'':'-'}${n}`;
let idSeq=0;
const newId=()=>Date.now()*100+(idSeq++%100);

function chargeMeeting(t,quiet=false){
  if(!meetingPrice(t)||linkedPayment(t))return null;
  const calc=calcText(t);
  const p={id:newId(),createdAt:Date.now(),due:t.date,type:'income',category:'',customer:t.customer||t.name,amount:meetingPrice(t),date:t.date,status:'Pending',note:`פגישה: ${t.name}${calc?` (${calc})`:''}`,companyId:t.companyId,meetingId:t.id};
  payments.unshift(p);t.paymentId=p.id;
  if(!quiet){saveTasks();savePayments();renderAll();showToast(`נוסף חיוב של ${fmtMoney(p.amount)} ${toName(p.customer)}${calc?` · ${calc}`:''}`,4000)}
  return p;
}

// ---------- A task and its payment stay in step ----------
// After a task was edited or moved. hadPrice: whether it had a price before the change.
// - its payment is still pending: follows the new details, or goes away if the task no longer has a price
// - no payment, and it has just been given a price: the payment is added
// - paid payments never change; a payment the user deleted isn't added again by a later edit
function syncTaskPayment(t,hadPrice){
  const p=linkedPayment(t),price=meetingPrice(t);
  if(!p)return !hadPrice&&chargeMeeting(t,true)?'added':null;
  if(isPaid(p))return null;
  if(!price){removePendingCharge(t);return 'removed'}
  const calc=calcText(t),changed=p.amount!==price;
  if(paymentDue(p)===p.date)p.due=t.date;
  p.amount=price;p.customer=t.customer||t.name;p.date=t.date;p.companyId=t.companyId;
  p.note=`פגישה: ${t.name}${calc?` (${calc})`:''}`;
  return changed?'updated':null;
}
// Takes a task's unpaid payment out of the list. Returns {payment,index} so it can be put back, or null.
function removePendingCharge(t){
  const p=linkedPayment(t);if(!p||isPaid(p))return null;
  const index=payments.indexOf(p);payments.splice(index,1);
  return {payment:p,index};
}

// Charges every meeting of the company that already took place and wasn't charged yet.
function chargeCompanyMeetings(companyId){
  const due=tasks.filter(t=>t.companyId===companyId&&meetingPrice(t)>0&&!linkedPayment(t)&&t.date<=iso(today));
  if(!due.length)return;
  const sum=round2(due.reduce((a,t)=>a+meetingPrice(t),0));
  const lines=due.map(t=>`• ${t.customer||t.name}: ${calcText(t)||'מחיר קבוע'} = ${fmtMoney(meetingPrice(t))}`).join('\n');
  if(!confirm(`לחייב ${plural(due.length,'פגישה אחת','פגישות')} של ${companyById(companyId).name}, בסך ${fmtMoney(sum)}?\n\n${lines}\n\nלכל פגישה יירשם תשלום ממתין בעמוד התשלומים.`))return;
  due.forEach(t=>chargeMeeting(t,true));
  saveTasks();savePayments();renderAll();
  showToast(`${plural(due.length,'פגישה אחת חויבה','פגישות חויבו')} · ${fmtMoney(sum)}`);
}

// Label on a meeting row: customer, and a charge button or its charge status.
function meetingBadge(t){
  const who=t.customer?`<span class="meeting-customer">👤 ${esc(t.customer)}</span>`:'';
  const p=linkedPayment(t);
  if(p)return who+(isPaid(p)?`<span class="charge-chip paid">שולם ${fmtMoney(p.amount)}</span>`:`<span class="charge-chip charged">חויב ${fmtMoney(p.amount)} · ממתין</span>`);
  const price=meetingPrice(t);
  if(!price)return who+(t.customer?`<span class="charge-chip none" title="אין תעריף לשעה ללקוח הזה. אפשר להוסיף אותו בעריכת הפגישה או בלשונית פגישות וחיובים">אין תעריף</span>`:'');
  const calc=calcText(t);
  return who+`<button type="button" class="charge-chip" data-charge title="${esc(calc?calc+' · ':'')}רישום החיוב כתשלום ממתין">חיוב ${fmtMoney(price)}</button>${calc?`<span class="charge-calc">${esc(calc)}</span>`:''}`;
}

// Customers of a company: those with a rate, in its meetings, or paying it.
const companyCustomers=companyId=>customersOf(companyId).map(c=>c.name);

// The "פגישות וחיובים" tab: totals per company, and each customer's hourly rate.
function renderMeetingSummary(){
  const box=$('#meetingSummary'),money=fmtMoney,sym=currencySymbols[currency];
  const shown=activeCompany==='all'?companies:companies.filter(c=>c.id===activeCompany);
  const rows=shown.map(c=>{
    const ms=tasks.filter(t=>t.companyId===c.id&&(meetingPrice(t)>0||linkedPayment(t)));
    const amount=t=>{const p=linkedPayment(t);return p?p.amount:meetingPrice(t)};
    const sum=list=>round2(list.reduce((a,t)=>a+amount(t),0));
    const charged=ms.filter(t=>linkedPayment(t)),paid=charged.filter(t=>isPaid(linkedPayment(t)));
    const open=ms.filter(t=>!linkedPayment(t)),due=open.filter(t=>t.date<=iso(today));
    return {c,count:ms.length,hours:ms.reduce((a,t)=>a+meetingHours(t),0),total:sum(ms),charged:sum(charged),paid:sum(paid),open:sum(open),due};
  });
  const totals=rows.reduce((a,r)=>({count:a.count+r.count,hours:a.hours+r.hours,total:a.total+r.total,charged:a.charged+r.charged,paid:a.paid+r.paid,open:a.open+r.open}),{count:0,hours:0,total:0,charged:0,paid:0,open:0});
  const hrs=h=>Number(h.toFixed(2));
  const chargeAll=r=>r.due.length?`<button type="button" class="secondary-button charge-all" data-charge-company="${r.c.id}">חיוב ${r.due.length===1?'פגישה שהתקיימה':`${r.due.length} פגישות שהתקיימו`}</button>`:'';
  const line=r=>`<tr><th scope="row"><i style="background:${r.c.color}"></i>${esc(r.c.name)}</th><td>${r.count}</td><td>${hrs(r.hours)}</td><td><b>${money(r.total)}</b></td><td>${money(r.charged)}</td><td class="success-text">${money(r.paid)}</td><td class="amber-text">${money(r.open)}</td><td>${chargeAll(r)}</td></tr>`;
  const foot=rows.length>1?`<tfoot><tr><th scope="row">כל החברות</th><td>${totals.count}</td><td>${hrs(totals.hours)}</td><td><b>${money(round2(totals.total))}</b></td><td>${money(round2(totals.charged))}</td><td class="success-text">${money(round2(totals.paid))}</td><td class="amber-text">${money(round2(totals.open))}</td><td></td></tr></tfoot>`:'';
  const table=`<div class="meeting-table-wrap"><table class="meeting-table"><thead><tr><th>חברה</th><th>פגישות בתשלום</th><th>שעות</th><th>סה״כ</th><th>חויב</th><th>שולם</th><th>טרם חויב</th><th></th></tr></thead><tbody>${rows.map(line).join('')}</tbody>${foot}</table></div>`;
  const rateRow=(c,n)=>`<label class="rate-row"><span>${esc(n)}</span><input type="number" min="0" step="any" class="rate-input" data-name="${esc(n)}" value="${customerRate(c.id,n)||''}" placeholder="אין תעריף" aria-label="תעריף לשעה של ${esc(n)}"><small>${sym} לשעה</small></label>`;
  const companyRates=c=>`<div class="rates-company" data-company-id="${c.id}"><strong><i style="background:${c.color}"></i>${esc(c.name)}</strong>${companyCustomers(c.id).map(n=>rateRow(c,n)).join('')}<div class="rate-row rate-new"><input class="rate-new-name" list="customerNames" placeholder="לקוח" aria-label="שם הלקוח"><input type="number" min="0" step="any" class="rate-new-value" placeholder="${sym} לשעה" aria-label="תעריף לשעה"><button type="button" class="secondary-button" data-rate-add>הוספה</button></div></div>`;
  const rates=`<div class="rates-panel"><h4>תעריף לשעה לפי לקוח</h4><p class="meeting-hint">החיוב על פגישה = התעריף של הלקוח × משך הפגישה. שינוי תעריף משפיע רק על פגישות שעוד לא חויבו.</p><div class="rates-grid">${shown.map(companyRates).join('')}</div></div>`;
  box.innerHTML=table+(totals.count?'':'<p class="meeting-hint">עדיין אין פגישות לחיוב. בפגישה עם לקוח שיש לו תעריף לשעה, החיוב מחושב לבד לפי משך הפגישה.</p>')+rates;
}
$('#meetingSummary').addEventListener('click',e=>{
  const b=e.target.closest('[data-charge-company]');if(b){chargeCompanyMeetings(b.dataset.chargeCompany);return}
  if(e.target.closest('[data-rate-add]')){
    const box=e.target.closest('.rates-company'),name=box.querySelector('.rate-new-name').value.trim(),rate=Number(box.querySelector('.rate-new-value').value);
    if(!name||!(rate>0)){showToast('הזינו שם לקוח ותעריף לשעה');return}
    setCustomerRate(box.dataset.companyId,name,rate);renderTasks();
    showToast(`התעריף של ${name} נשמר: ${fmtMoney(rate)} לשעה`);
  }
});
$('#meetingSummary').addEventListener('change',e=>{
  if(!e.target.matches('.rate-input'))return;
  const companyId=e.target.closest('.rates-company').dataset.companyId,name=e.target.dataset.name,rate=Number(e.target.value);
  setCustomerRate(companyId,name,rate);renderTasks();
  showToast(rate>0?`התעריף של ${name} עודכן: ${fmtMoney(rate)} לשעה`:`התעריף של ${name} נמחק`);
});

function renderPayments(){
  const filter=$('#paymentTabs .tab.active')?.dataset.filter||'all'; const search=$('#paymentSearch').value.toLowerCase();
  const scoped=payments.filter(inCompany);
  let list=scoped.filter(p=>(p.customer+' '+p.note+' '+(p.description||'')+' '+(p.category||'')+' '+categoryHe(p.category||'')).toLowerCase().includes(search));
  if(filter==='income')list=list.filter(p=>!isExpense(p));
  else if(filter==='expense')list=list.filter(isExpense);
  else if(filter!=='all')list=list.filter(p=>p.status.toLowerCase()===filter);
  const sym=currencySymbols[currency];
  const money=n=>(n<0?'−':'')+sym+Math.abs(n).toLocaleString();
  $('#paymentList').innerHTML=list.length?list.map(p=>{
    const out=isExpense(p);
    const detail=out?esc([categoryHe(p.category||'Other'),p.note].filter(Boolean).join(' · ')):esc(p.note||'תשלום');
    return `<div class="payment-row" data-id="${p.id}"><div class="customer-name"><strong title="לחיצה כפולה להצגת כל הפרטים">${esc(p.customer)}${p.description?' <span class="desc-mark" title="יש תיאור מלא">☰</span>':''}</strong><small>${detail}</small>${companyTag(p.companyId)}${rowDates(paymentDue(p),p,{late:paymentLate(p),dueToday:!isPaid(p)&&paymentDue(p)===iso(today),done:isPaid(p)})}</div><div class="amount ${out?'out':''}">${out?'−':''}${sym}${p.amount.toLocaleString()}</div><div class="task-meta">${HE_DATE(new Date(p.date+'T12:00'),{day:'numeric',month:'short',year:'numeric'})}</div><button class="payment-status ${p.status.toLowerCase()}" title="שינוי סטטוס">${statusHe(p.status)}</button><button class="row-menu" aria-label="${out?'תפריט הוצאה':'תפריט תשלום'}" aria-haspopup="menu">•••</button></div>`;
  }).join(''):`<div style="padding:50px;text-align:center;color:#929bab">${filter==='expense'?'עדיין אין הוצאות. לחצו על "+ הוצאה חדשה" כדי לרשום אחת.':'לא נמצאו תשלומים'}</div>`;

  // Totals for the company (or all companies) you're looking at
  const income=scoped.filter(p=>!isExpense(p)),expenses=scoped.filter(isExpense);
  const incomeTotal=sumOf(income),incomePending=sumOf(income.filter(p=>!isPaid(p)));
  const expenseTotal=sumOf(expenses),expensePending=sumOf(expenses.filter(p=>!isPaid(p)));
  const net=incomeTotal-expenseTotal;
  $('#statIncome').textContent=money(incomeTotal);
  $('#statIncomeSub').textContent=`${money(incomeTotal-incomePending)} התקבלו`;
  $('#statExpenses').textContent=money(expenseTotal);
  $('#statExpensesSub').textContent=!expenses.length?'עדיין אין הוצאות':expensePending?`${money(expensePending)} עוד לשלם`:'הכול שולם';
  $('#statNet').textContent=money(net);
  $('#statNet').className=net<0?'red-text':'success-text';
  $('#statPending').textContent=money(incomePending);
  $('#statPendingSub').textContent=`לקבל · ${money(expensePending)} לשלם`;

  // Side panel: expense categories on the Expenses tab, otherwise customers (income only).
  if(filter==='expense'){
    const cats=[...new Set(expenses.map(p=>p.category||'Other'))].map(name=>{const ps=expenses.filter(p=>(p.category||'Other')===name);return {name,total:sumOf(ps),count:ps.length,due:sumOf(ps.filter(p=>!isPaid(p)))}}).sort((a,b)=>b.total-a.total);
    $('#sidePanelTitle').textContent='הוצאות לפי קטגוריה';
    $('#customerList').innerHTML=cats.length?cats.map(c=>`<div class="customer-card"><strong>${esc(categoryHe(c.name))}</strong><span>${money(c.total)} · ${plural(c.count,'הוצאה אחת','הוצאות')}${c.due?' · '+money(c.due)+' לשלם':''}</span></div>`).join(''):'<div class="customer-card"><span>עדיין אין הוצאות</span></div>';
    return;
  }
  // A customer belongs to a company: the same name in two companies counts as two customers.
  const customers=[];
  for(const p of income)if(!customers.some(c=>c.name===p.customer&&c.companyId===p.companyId))customers.push({name:p.customer,companyId:p.companyId});
  $('#sidePanelTitle').textContent=`לקוחות · ${customers.length}`;
  $('#customerList').innerHTML=customers.length?customers.map(c=>{const ps=income.filter(p=>p.customer===c.name&&p.companyId===c.companyId),paid=sumOf(ps.filter(isPaid)),due=sumOf(ps.filter(p=>!isPaid(p)));return `<div class="customer-card"><strong>${c.name}</strong><span>${sym}${(paid+due).toLocaleString()} · ${paid?sym+paid.toLocaleString()+' שולמו':''}${paid&&due?' · ':''}${due?sym+due.toLocaleString()+' ממתינים':''}</span>${companyTag(c.companyId)}</div>`}).join(''):'<div class="customer-card"><span>עדיין אין לקוחות</span></div>';
}

// The Requests tab lives in requests.js, which loads after this file.
function renderRequests(){if(window.renderRequestsView)window.renderRequestsView()}

$$('.nav-item[data-view]').forEach(btn=>btn.addEventListener('click',()=>{
  $$('.nav-item').forEach(b=>b.classList.remove('active'));btn.classList.add('active');const view=btn.dataset.view;
  $$('.view').forEach(v=>v.classList.remove('active'));$('#'+view+'View').classList.add('active');
  $('#pageTitle').textContent=view==='tasks'?greeting():view==='payments'?'תשלומים':view==='customers'?'לקוחות':'בקשות מלקוחות';
  if(view==='customers'&&window.renderCustomersView)window.renderCustomersView();
  if(view==='requests')renderRequests();
  $('#addButton').innerHTML=view==='tasks'?'<span>+</span> משימה חדשה':view==='payments'?paymentAddLabel():view==='customers'?'<span>+</span> לקוח חדש':'';
  $('#addButton').style.visibility=view==='requests'?'hidden':'visible';
  $('#companyBar').hidden=view==='requests';
}));

$('#companyBar').addEventListener('click',e=>{
  const chip=e.target.closest('.company-chip');if(!chip)return;
  if(chip.dataset.company==='manage')openCompanyModal();else setActiveCompany(chip.dataset.company);
});
$('#companyRows').addEventListener('input',e=>{const row=e.target.closest('.company-row');const c=draftCompanies.find(x=>x.id===row.dataset.id);if(!c)return;c.name=e.target.value});
$('#companyRows').addEventListener('click',e=>{if(e.target.matches('.delete-company'))deleteCompanyRow(e.target.closest('.company-row').dataset.id)});
$('#addCompanyRow').addEventListener('click',addCompanyRow);
$('#companyForm').addEventListener('submit',saveCompanyModal);
$('#closeCompanyModal').addEventListener('click',closeCompanyModal);$('#cancelCompanyModal').addEventListener('click',closeCompanyModal);
$('#companyBackdrop').addEventListener('click',e=>{if(e.target===e.currentTarget)closeCompanyModal()});

$$('.tabs').forEach(container=>container.addEventListener('click',e=>{if(!e.target.matches('.tab'))return;container.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));e.target.classList.add('active');if(container.id==='taskTabs'){renderTasks();return}if(container.id==='requestTabs'){renderRequests();return}renderPayments();$('#addButton').innerHTML=paymentAddLabel()}));
// On the Expenses tab, the add button records an expense.
const onExpensesTab=()=>$('#paymentTabs .tab.active')?.dataset.filter==='expense';
function paymentAddLabel(){return onExpensesTab()?'<span>+</span> הוצאה חדשה':'<span>+</span> תשלום חדש'}
$('#taskSearch').addEventListener('input',renderTasks);$('#taskCustomer').addEventListener('change',e=>{taskCustomerFilter=e.target.value;renderTasks()}); $('#taskSort').addEventListener('change',renderTasks);
$('#paymentSearch').addEventListener('input',renderPayments); $('#currencySelect').addEventListener('change',e=>{currency=e.target.value;renderTasks();renderPayments();if(window.renderCustomersView)window.renderCustomersView()});

$('#taskList').addEventListener('click',e=>{const row=e.target.closest('.task-row');if(!row)return;const id=Number(row.dataset.id);if(e.target.closest('[data-charge]')){const t=tasks.find(x=>x.id===id);if(t)chargeMeeting(t);return}if(e.target.matches('.check-button')){const t=tasks.find(x=>x.id===id);t.done=!t.done;saveTasks();renderTasks();showToast(t.done?'המשימה הושלמה':'המשימה נפתחה מחדש')}if(e.target.matches('.row-menu'))openRowMenu(e.target,'task',id)});
$('#paymentList').addEventListener('click',e=>{const row=e.target.closest('.payment-row');if(!row)return;if(e.target.matches('.payment-status')){const p=payments.find(x=>x.id===Number(row.dataset.id));p.status=p.status==='Paid'?'Pending':'Paid';savePayments();renderPayments();showToast('הסטטוס עודכן')}if(e.target.matches('.row-menu'))openRowMenu(e.target,'payment',Number(row.dataset.id))});

// ---------- ••• menu on each task and payment: Edit, Delete, Move to company ----------
let rowMenuTarget=null; // {kind:'task'|'payment', id}
const ICON_EDIT='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/></svg>';
const ICON_DELETE='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>';

function openRowMenu(button,kind,id){
  if(rowMenuTarget&&rowMenuTarget.kind===kind&&rowMenuTarget.id===id){closeRowMenu();return}
  const item=(kind==='task'?tasks:payments).find(x=>x.id===id);if(!item)return;
  rowMenuTarget={kind,id};
  const menu=$('#rowMenu');
  menu.innerHTML=`<button type="button" role="menuitem" data-action="details">☰ כל הפרטים</button><button type="button" role="menuitem" data-action="edit">${ICON_EDIT}עריכה</button>`
    +(kind==='task'&&meetingPrice(item)&&!linkedPayment(item)?`<button type="button" role="menuitem" data-action="charge">₪ חיוב הפגישה</button>`:'')
    +`<button type="button" role="menuitem" data-action="delete" class="danger">${ICON_DELETE}מחיקה</button><hr>`
    +'<p class="row-popup-title">העברה לחברה</p>'+(companies.length>1
    ?companies.map(c=>{const here=c.id===item.companyId;return `<button type="button" role="menuitem" data-company="${c.id}" ${here?'disabled':''}><i style="background:${c.color}"></i>${esc(c.name)}${here?'<small>נוכחית</small>':''}</button>`}).join('')
    :'<p class="row-popup-empty">יש לך רק חברה אחת.</p><button type="button" role="menuitem" data-company="manage">✎ הוספת חברה</button>');
  menu.hidden=false;
  // Open under the ••• button, or above it when there's no room below.
  const r=button.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight;
  const top=r.bottom+6+h>innerHeight-8?r.top-h-6:r.bottom+6;
  menu.style.left=Math.max(8,Math.min(r.left,innerWidth-w-8))+'px';
  menu.style.top=Math.max(8,top)+'px';
  const first=menu.querySelector('button:not([disabled])');if(first)first.focus();
}

function closeRowMenu(){$('#rowMenu').hidden=true;rowMenuTarget=null}

function moveToCompany({kind,id},companyId){
  const item=(kind==='task'?tasks:payments).find(x=>x.id===id);if(!item)return;
  item.companyId=companyId;
  // A task's unpaid payment moves with it.
  if(kind==='task'){const p=linkedPayment(item);if(p&&!isPaid(p)){p.companyId=companyId;savePayments()}}
  // The customer comes along to the other company's list.
  if(kind==='task'?item.customer:!isExpense(item))ensureCustomer(companyId,item.customer);
  if(kind==='task')saveTasks();else savePayments();
  renderAll();
  showToast(`${kind==='task'?'המשימה הועברה':'התשלום הועבר'} ל${companyById(companyId).name}`);
}

// Deleting: the item disappears at once, and Undo brings it back for a few seconds.
// A task's Google Calendar event is deleted only once Undo is no longer offered.
let pendingDelete=null;

function deleteItem({kind,id}){
  commitPendingDelete();
  const list=kind==='task'?tasks:payments;
  const index=list.findIndex(x=>x.id===id);if(index<0)return;
  const [item]=list.splice(index,1);
  // The task's payment goes too, unless it was already paid.
  const charge=kind==='task'?removePendingCharge(item):null;
  if(kind==='task'){saveTasks();if(charge)savePayments()}else savePayments();
  renderAll();
  let tokenPromise=null;
  if(kind==='task'&&item.calendarEventId){
    tokenPromise=getCalendarToken(); // asked now, while the click still lets Google open its window
    tokenPromise.catch(()=>{});
  }
  pendingDelete={kind,item,index,charge,tokenPromise,timer:setTimeout(commitPendingDelete,7000)};
  const label=kind==='task'?(tokenPromise||charge?`המשימה נמחקה, יחד עם ${[charge&&`התשלום הממתין (${fmtMoney(charge.payment.amount)})`,tokenPromise&&'האירוע ביומן Google'].filter(Boolean).join(' ועם ')}`:'המשימה נמחקה'):isExpense(item)?'ההוצאה נמחקה':'התשלום נמחק';
  showToast(label,7000,{label:'ביטול',onClick:undoDelete});
}

function undoDelete(){
  if(!pendingDelete)return;
  clearTimeout(pendingDelete.timer);
  const {kind,item,index,charge}=pendingDelete;pendingDelete=null;
  const list=kind==='task'?tasks:payments;
  list.splice(Math.min(index,list.length),0,item);
  if(charge)payments.splice(Math.min(charge.index,payments.length),0,charge.payment);
  if(kind==='task'){saveTasks();if(charge)savePayments()}else savePayments();
  renderAll();
  showToast(kind==='task'?'המשימה שוחזרה':'התשלום שוחזר');
}

function commitPendingDelete(){
  if(!pendingDelete)return;
  clearTimeout(pendingDelete.timer);
  const {item,tokenPromise}=pendingDelete;pendingDelete=null;
  if(tokenPromise)return deleteCalendarEvent(item.calendarEventId,tokenPromise)
    .catch(err=>showToast(`המשימה נמחקה, אבל האירוע ביומן Google לא נמחק: ${err.message}`,6000));
}

$('#rowMenu').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||b.disabled||!rowMenuTarget)return;
  const target=rowMenuTarget;closeRowMenu();
  if(b.dataset.action==='details'){closeRowMenu();if(window.showDetails)window.showDetails(target.kind,target.id);return}
  if(b.dataset.action==='edit'){const item=(target.kind==='task'?tasks:payments).find(x=>x.id===target.id);if(item)openModal(target.kind,item);return}
  if(b.dataset.action==='delete'){deleteItem(target);return}
  if(b.dataset.action==='charge'){const t=tasks.find(x=>x.id===target.id);if(t)chargeMeeting(t);return}
  if(b.dataset.company==='manage')openCompanyModal();else if(b.dataset.company)moveToCompany(target,b.dataset.company);
});
document.addEventListener('click',e=>{if(!$('#rowMenu').hidden&&!e.target.closest('#rowMenu')&&!e.target.closest('.row-menu'))closeRowMenu()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#rowMenu').hidden)closeRowMenu()});
window.addEventListener('scroll',closeRowMenu,true);
window.addEventListener('resize',closeRowMenu);

// item: the task or payment to edit; leave it out to add a new one.
function openModal(type,item=null){
  const form=$('#itemForm');
  form.reset();
  form.dataset.type=type;
  setFormTab('details');
  form.dataset.editId=item?item.id:'';

  const taskFields=$('#taskFormFields');
  const paymentFields=$('#paymentFormFields');
  taskFields.hidden=type==='payment';
  paymentFields.hidden=type==='task';

  taskFields.querySelectorAll('input,select,textarea').forEach(field=>field.disabled=type==='payment');
  paymentFields.querySelectorAll('input,select,textarea').forEach(field=>field.disabled=type==='task');

  $('#modalBackdrop').classList.add('open');
  $('#modalEyebrow').textContent=type==='task'?'משימה חדשה':'תשלום חדש';
  $('#modalTitle').textContent=type==='task'?'הוספת משימה':'רישום תשלום';
  $('#saveModal').textContent=type==='task'?'שמירת משימה':'שמירת תשלום';
  if(type==='task'){
    form.elements.date.value=iso(today);form.elements.due.value=iso(today);
    form.elements.addToCalendar.checked=localStorage.getItem('orbitCalendarSync')!=='off';
  }else{
    form.elements.paymentDate.value=iso(today);form.elements.paymentDue.value=iso(today);
    delete form.dataset.pdfNames;
    setPaymentKind(item?(isExpense(item)?'expense':'income'):(onExpensesTab()?'expense':'income'));
  }
  $('#pdfHint').hidden=true;
  // New items go to the company you're looking at (the first one in "All companies").
  const options=companies.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('');
  const preset=activeCompany!=='all'?activeCompany:companies[0].id;
  for(const name of ['taskCompany','paymentCompany']){form.elements[name].innerHTML=options;form.elements[name].value=preset}
  fillCustomerList(preset);
  form.elements.rate.dataset.auto='1';
  $('#calendarLabel').textContent='הוספה ליומן Google';

  form.elements.description.value=item&&item.description||'';updateDescriptionDot();
  if(!item){updateChargePreview();return}
  // Editing: fill in the saved values.
  const el=form.elements;
  $('#modalEyebrow').textContent=type==='task'?'עריכת משימה':'עריכת תשלום';
  $('#modalTitle').textContent=type==='task'?item.name:item.customer;
  $('#saveModal').textContent='שמירת השינויים';
  if(type==='task'){
    el.taskCompany.value=item.companyId;fillCustomerList(item.companyId);el.name.value=item.name;el.date.value=item.date;el.time.value=item.time;el.due.value=item.due||item.date;
    el.duration.value=item.duration||'';el.priority.value=item.priority;el.notes.value=item.notes||'';
    el.taskCustomer.value=item.customer||'';el.rate.value=meetingRate(item)||'';el.rate.dataset.auto=Number(item.rate)>0?'':'1';
    el.addToCalendar.checked=!!item.calendarEventId;
    if(item.calendarEventId)$('#calendarLabel').textContent='עדכון האירוע ביומן Google';
    updateChargePreview();
  }else{
    el.paymentCompany.value=item.companyId;fillCustomerList(item.companyId);el.customer.value=item.customer;el.amount.value=item.amount;
    el.paymentDate.value=item.date;el.paymentDue.value=paymentDue(item);el.status.value=item.status;el.paymentNote.value=item.note||'';
    if(isExpense(item))el.category.value=item.category||'Other';
    $('#modalEyebrow').textContent=isExpense(item)?'עריכת הוצאה':'עריכת תשלום';
  }
}

// The message after saving: says where the item went if that's a company you're not looking at.
// Income or expense in the payment form: changes the labels and shows the category.
function setPaymentKind(kind){
  const form=$('#itemForm'),el=form.elements,expense=kind==='expense';
  el.paymentKind.value=kind;
  $('#partyLabel').textContent=expense?'שולם ל':'לקוח';
  el.customer.placeholder=expense?'ספק, שירות או אדם':'שם הלקוח';
  if(expense)el.customer.removeAttribute('list');else el.customer.setAttribute('list','customerNames');
  $('#categoryField').hidden=!expense;
  if(!form.dataset.editId){
    $('#modalEyebrow').textContent=expense?'הוצאה חדשה':'תשלום חדש';
    $('#modalTitle').textContent=expense?'רישום הוצאה':'רישום תשלום';
    $('#saveModal').textContent=expense?'שמירת הוצאה':'שמירת תשלום';
  }
  // From a PDF: an expense is paid to whoever issued the document, income comes from who it's addressed to.
  const names=form.dataset.pdfNames&&JSON.parse(form.dataset.pdfNames);
  if(names){
    const from=expense?names.customer:names.issuer,to=expense?names.issuer:names.customer;
    if(el.customer.value===(from||''))el.customer.value=to||'';
  }
}
$('#itemForm').addEventListener('change',e=>{if(e.target.name==='paymentKind')setPaymentKind(e.target.value)});
// The due date follows the date until it's changed by hand (or when it would be before the date).
{
  const el=$('#itemForm').elements;
  const follow=(dateField,dueField)=>{
    let last=el[dateField].value;
    el[dateField].addEventListener('focus',()=>{last=el[dateField].value});
    el[dateField].addEventListener('change',()=>{const due=el[dueField];if(!due.value||due.value===last||due.value<el[dateField].value)due.value=el[dateField].value;last=el[dateField].value});
  };
  follow('date','due');follow('paymentDate','paymentDue');
}
// Meeting charge in the task form: the customer's hourly rate fills in, and the charge is worked out from the length.
function updateChargePreview(){
  const el=$('#itemForm').elements;
  const customer=el.taskCustomer.value.trim(),company=el.taskCompany.value,saved=customerRate(company,customer);
  if(el.rate.dataset.auto==='1')el.rate.value=customer&&saved?saved:'';
  const rate=Number(el.rate.value)||0,hours=parseDuration(el.duration.value)/60;
  const preview=$('#chargePreview'),saveField=$('#saveRateField');
  preview.hidden=!customer;
  preview.textContent=!customer?'':rate?`לחיוב: ${fmtHours(hours)} × ${fmtMoney(rate)} לשעה = ${fmtMoney(round2(rate*hours))}${$('#itemForm').dataset.editId?'':' · יתווסף אוטומטית לתשלומים'}`:`אין תעריף לשעה ${toName(customer)} בחברה הזו. הזינו תעריף כדי שהתשלום יחושב ויתווסף.`;
  saveField.hidden=!(customer&&rate&&rate!==saved);
  $('#saveRateLabel').textContent=saved?`לעדכן את התעריף של ${customer} מ-${fmtMoney(saved)} ל-${fmtMoney(rate)} לשעה (אחרת רק לפגישה הזו)`:`לשמור ${fmtMoney(rate)} לשעה כתעריף של ${customer}`;
}
$('#itemForm').addEventListener('input',e=>{
  const name=e.target.name;
  if(name==='rate')e.target.dataset.auto=e.target.value?'':'1';
  if(['taskCustomer','taskCompany','rate','duration'].includes(name))updateChargePreview();
});
$('#itemForm').elements.taskCompany.addEventListener('change',updateChargePreview);

function savedMessage(kind,companyId,edited){
  const [what,f]=kind==='task'?['המשימה',true]:kind==='expense'?['ההוצאה',true]:['התשלום',false];
  const elsewhere=activeCompany!=='all'&&companyId!==activeCompany?companyById(companyId).name:'';
  const saved=f?'נשמרה':'נשמר',updated=f?'עודכנה':'עודכן',moved=f?'הועברה':'הועבר';
  if(edited)return elsewhere?`${what} ${updated} ו${moved} ל${elsewhere}`:`${what} ${updated}`;
  return elsewhere?`${what} ${saved} ב${elsewhere}`:`${what} ${saved}`;
}

// Suggestions for the customer field: the customers of the chosen company.
function fillCustomerList(companyId){$('#customerNames').innerHTML=customersOf(companyId).map(c=>`<option value="${esc(c.name)}">`).join('')}
$('#itemForm').elements.taskCompany.addEventListener('change',e=>fillCustomerList(e.target.value));
$('#itemForm').elements.paymentCompany.addEventListener('change',e=>fillCustomerList(e.target.value));

// The task/payment window has two tabs: פרטים (the fields) and תיאור (a long free-text description).
function setFormTab(tab){
  const form=$('#itemForm');form.dataset.tab=tab;
  $$('#itemForm .form-tab').forEach(b=>{const on=b.dataset.formTab===tab;b.classList.toggle('active',on);b.setAttribute('aria-selected',on)});
  if(tab==='description')setTimeout(()=>form.elements.description.focus(),0);
}
function updateDescriptionDot(){$('#descriptionDot').hidden=!$('#itemForm').elements.description.value.trim()}
$('#itemForm').addEventListener('click',e=>{const b=e.target.closest('[data-form-tab]');if(b)setFormTab(b.dataset.formTab)});
$('#itemForm').elements.description.addEventListener('input',updateDescriptionDot);
// A required field is empty while the description tab is open: go back so it can be filled in.
$('#itemForm').addEventListener('invalid',()=>{if($('#itemForm').dataset.tab!=='details')setFormTab('details')},true);

function closeModal(){
  $('#modalBackdrop').classList.remove('open');
  $('#itemForm').reset();
}
$('#addButton').addEventListener('click',()=>{const view=$('.nav-item.active').dataset.view;if(view==='customers'){window.openCustomerModal&&window.openCustomerModal();return}openModal(view==='payments'?'payment':'task')});
$('#closeModal').addEventListener('click',closeModal);$('#cancelModal').addEventListener('click',closeModal);
$('#modalBackdrop').addEventListener('click',e=>{if(e.target===e.currentTarget)closeModal()});
$('#itemForm').addEventListener('submit',e=>{
  e.preventDefault();
  const form=e.currentTarget;
  const type=form.dataset.type;
  const f=new FormData(form);
  const editId=Number(form.dataset.editId)||null;

  if(type==='task'){
    const name=String(f.get('name')||'').trim();
    const date=f.get('date');
    const time=f.get('time');
    if(!name||!date||!time){showToast('נא למלא את פרטי המשימה');return;}
    const wantCalendar=f.get('addToCalendar')==='on';
    const fields={
      name,duration:String(f.get('duration')||'30m').trim(),date,time,
      priority:f.get('priority'),notes:String(f.get('notes')||'').trim(),description:String(f.get('description')||'').trim(),companyId:f.get('taskCompany'),
      customer:String(f.get('taskCustomer')||'').trim(),due:f.get('due')||date
    };
    const before=editId?tasks.find(t=>t.id===editId):null,hadPrice=!!before&&meetingPrice(before)>0;
    // The hourly rate: saved as the customer's rate, or kept for this meeting only.
    const rate=Number(f.get('rate'))||0,saved=customerRate(fields.companyId,fields.customer);
    fields.rate=null;
    if(fields.customer&&rate&&rate!==saved){if(f.get('saveRate')==='on')setCustomerRate(fields.companyId,fields.customer,rate);else fields.rate=rate}
    if(fields.customer)ensureCustomer(fields.companyId,fields.customer);
    let task,payNote='';
    if(editId){
      task=tasks.find(t=>t.id===editId);
      if(!task){closeModal();showToast('המשימה הזו כבר לא קיימת');return}
      Object.assign(task,fields);
      const result=syncTaskPayment(task,hadPrice);
      payNote=result==='added'?` · נוסף תשלום של ${fmtMoney(meetingPrice(task))}`:result==='updated'?` · התשלום עודכן ל-${fmtMoney(meetingPrice(task))}`:result==='removed'?' · התשלום הממתין הוסר':'';
      savePayments();
    }else{
      localStorage.setItem('orbitCalendarSync',wantCalendar?'on':'off');
      task={id:Date.now(),...fields,done:false,createdAt:Date.now()};
      tasks.unshift(task);
      // The payment required (rate × length) is added to Payments right away, as pending.
      const p=chargeMeeting(task,true);
      if(p){savePayments();payNote=` · נוסף תשלום של ${fmtMoney(p.amount)}`}
    }
    saveTasks();
    renderTasks();renderPayments();
    if(wantCalendar){
      const updating=!!task.calendarEventId;
      showToast(`המשימה נשמרה${payNote}. ${updating?'מעדכן את יומן Google…':'מוסיף ליומן Google…'}`,6000);
      syncTaskToCalendar(task,getCalendarToken())
        .then(ev=>{task.calendarEventId=ev.id;task.calendarLink=ev.htmlLink;if(currentUser){saveTasks();renderTasks()}showToast(updating?'האירוע ביומן Google עודכן':'נוסף ליומן Google')})
        .catch(err=>showToast(`המשימה נשמרה, אבל יומן Google לא עודכן: ${err.message}`,6000));
    }else{
      showToast(savedMessage('task',task.companyId,!!editId)+payNote,payNote?4000:2200);
    }
  }else{
    const customer=String(f.get('customer')||'').trim();
    const amount=Number(f.get('amount'));
    const date=f.get('paymentDate');
    const type=f.get('paymentKind')==='expense'?'expense':'income';
    if(!customer||!date||!Number.isFinite(amount)||amount<=0){showToast(`נא להזין ${type==='expense'?'שם':'לקוח'} וסכום תקינים`);return;}
    const fields={type,category:type==='expense'?f.get('category'):'',customer,amount,date,status:f.get('status'),note:String(f.get('paymentNote')||'').trim(),description:String(f.get('description')||'').trim(),companyId:f.get('paymentCompany'),due:f.get('paymentDue')||date};
    if(type==='income')ensureCustomer(fields.companyId,customer);
    if(editId){
      const payment=payments.find(p=>p.id===editId);
      if(!payment){closeModal();showToast('התשלום הזה כבר לא קיים');return}
      Object.assign(payment,fields);
    }else{
      payments.unshift({id:Date.now(),...fields,createdAt:Date.now()});
    }
    savePayments();
    renderPayments();
    showToast(savedMessage(type==='expense'?'expense':'payment',fields.companyId,!!editId));
  }
  closeModal();
});


// ---------- New payment from a PDF (invoice or receipt) ----------
const PDFJS_URL='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const PDFJS_WORKER_URL='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
let pdfjsLoading=null;

// The PDF reader is loaded only the first time a PDF is uploaded.
function loadPdfJs(){
  if(window.pdfjsLib)return Promise.resolve(window.pdfjsLib);
  if(!pdfjsLoading)pdfjsLoading=new Promise((resolve,reject)=>{
    const s=document.createElement('script');s.src=PDFJS_URL;
    s.onload=()=>{pdfjsLib.GlobalWorkerOptions.workerSrc=PDFJS_WORKER_URL;resolve(pdfjsLib)};
    s.onerror=()=>{pdfjsLoading=null;reject(new Error('לא הצלחנו לטעון את קורא ה-PDF. בדקו את החיבור לאינטרנט.'))};
    document.head.appendChild(s);
  });
  return pdfjsLoading;
}

// Text of the first pages, one entry per printed line (words in reading order, Hebrew too).
async function readPdfLines(file){
  const lib=await loadPdfJs();
  const pdf=await lib.getDocument({data:await file.arrayBuffer()}).promise;
  const lines=[];
  for(let n=1;n<=Math.min(pdf.numPages,5);n++){
    const content=await (await pdf.getPage(n)).getTextContent();
    const rows=[];
    for(const item of content.items){
      if(!item.str||!item.str.trim())continue;
      const x=item.transform[4],y=item.transform[5];
      let row=rows.find(r=>Math.abs(r.y-y)<3);
      if(!row){row={y,items:[]};rows.push(row)}
      row.items.push({x,str:item.str});
    }
    rows.sort((a,b)=>b.y-a.y);
    for(const row of rows){
      const rtl=/[\u0590-\u05FF]/.test(row.items.map(i=>i.str).join(''));
      row.items.sort((a,b)=>rtl?b.x-a.x:a.x-b.x);
      lines.push(row.items.map(i=>i.str).join(' ').replace(/\s+/g,' ').trim()
        // bold Hebrew abbreviations can come out split, e.g. 'סה " כ' → 'סה"כ'
        .replace(/([\u0590-\u05FF])\s*(["״'׳])\s*([\u0590-\u05FF])/g,'$1"$3'));
    }
  }
  return lines.filter(Boolean);
}

const MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const pad2=n=>String(n).padStart(2,'0');
const DATE_PATTERNS=[
  {re:/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/,parts:m=>[+m[1],+m[2],+m[3]]},
  // 18/01/2026 is read day-first (as in Israel and Europe), unless that is impossible
  {re:/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/,parts:m=>{let y=+m[3];if(y<100)y+=2000;const a=+m[1],b=+m[2];return b>12&&a<=12?[y,a,b]:[y,b,a]}},
  {re:/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})\b/i,parts:m=>[+m[3],MONTHS.indexOf(m[2].toLowerCase())+1,+m[1]]},
  {re:/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i,parts:m=>[+m[3],MONTHS.indexOf(m[1].toLowerCase())+1,+m[2]]}
];
const DATE_STRIP=/\b\d{4}[-/.]\d{1,2}[-/.]\d{1,2}\b|\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g;

function dateIn(text){
  for(const {re,parts} of DATE_PATTERNS){
    const m=text.match(re);if(!m)continue;
    const [y,mo,d]=parts(m);
    if(y>1990&&y<2100&&mo>=1&&mo<=12&&d>=1&&d<=31)return `${y}-${pad2(mo)}-${pad2(d)}`;
  }
  return null;
}

// Money amounts in a line, ignoring dates, percentages, and long numbers such as phone or ID numbers.
function amountsIn(line){
  const clean=line.replace(DATE_STRIP,' ').replace(/\d+(?:[.,]\d+)?\s*%/g,' ');
  return (clean.match(/\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?/g)||[])
    .filter(s=>!(s.length>1&&s[0]==='0'&&!s.includes('.')))
    .map(s=>parseFloat(s.replace(/,/g,'')))
    .filter(n=>n>0&&n<1e7);
}

const AMOUNT_MAIN=/total due|amount due|balance due|grand total|total amount|amount payable|total to pay|סה["״']?כ\s*לתשלום|סכום\s*לתשלום|לתשלום/i;
const AMOUNT_TOTAL=/total|amount|סה["״']?כ|סכום/i;
const AMOUNT_NOT=/sub\s*-?\s*total|\bvat\b|\btax\b|discount|line\s+total|unit\s+price|מע["״']?מ|הנחה|לפני|שורה|מחיר\s+יחידה/i;
const CURRENCY=/[₪$€£]|\b(?:ils|nis|usd|eur|gbp)\b|ש["״']?ח/i;
const CUSTOMER_LABEL=/(bill(?:ed)?\s+to|invoice\s+to|sold\s+to|customer\s+name|client\s+name|customer|client|לכבוד|שם\s+הלקוח|לקוח)\s*[:：]?/i;
const INVOICE_LABEL=/invoice|receipt|\binv\b|חשבונית|קבלה/i;

function parsePaymentText(lines){
  const text=lines.join('\n');
  const result={customer:'',issuer:'',amount:null,date:null,status:'Pending',note:''};

  // Amount: the "amount due" line first, then the largest "total" line, then the largest amount with a currency sign.
  const maxOf=list=>list.length?Math.max(...list):null;
  const fromLines=test=>{const found=[];lines.forEach((l,i)=>{if(!test(l))return;let a=amountsIn(l);if(!a.length&&lines[i+1])a=amountsIn(lines[i+1]);found.push(...a)});return maxOf(found)};
  result.amount=fromLines(l=>AMOUNT_MAIN.test(l))
    ??fromLines(l=>AMOUNT_TOTAL.test(l)&&!AMOUNT_NOT.test(l))
    ??maxOf(lines.filter(l=>CURRENCY.test(l)).flatMap(amountsIn));

  // Date: a line that says "date" (but not "due date"), otherwise the first date in the file.
  const dateLine=lines.find(l=>/date|תאריך/i.test(l)&&!/due|פירעון|לתשלום עד/i.test(l)&&dateIn(l));
  result.date=dateLine?dateIn(dateLine):dateIn(text);

  // Customer: a customer you already have whose name is in the file, otherwise the "Bill to" / "לכבוד" line.
  const lower=text.toLowerCase();
  const namesOf=list=>[...new Set(list.map(p=>p.customer))].sort((a,b)=>b.length-a.length);
  const known=namesOf(payments.filter(p=>!isExpense(p)));
  result.customer=known.find(n=>n&&lower.includes(n.toLowerCase()))||'';

  // Issuer (for expenses): a supplier you already have whose name is in the file, otherwise the letterhead,
  // which is the first line that isn't a title, label, address or number.
  const suppliers=namesOf(payments.filter(isExpense));
  result.issuer=suppliers.find(n=>n&&lower.includes(n.toLowerCase()))
    ||lines.slice(0,4).find(l=>/\p{L}{2}/u.test(l)&&!INVOICE_LABEL.test(l)&&!CUSTOMER_LABEL.test(l)&&!/\d{3,}|@|tel|phone|טלפון|date|תאריך/i.test(l))||'';
  result.issuer=result.issuer.slice(0,60);
  if(!result.customer){
    for(let i=0;i<lines.length&&!result.customer;i++){
      if(!CUSTOMER_LABEL.test(lines[i]))continue;
      const rest=lines[i].replace(CUSTOMER_LABEL,'').replace(/^[\s:：\-–]+|[\s:：\-–]+$/g,'').trim();
      const next=(lines[i+1]||'').trim();
      if(rest.length>1&&!/\d{3,}/.test(rest))result.customer=rest;
      else if(!rest&&next&&!/\d{3,}/.test(next)&&!CUSTOMER_LABEL.test(next))result.customer=next;
    }
  }
  result.customer=result.customer.slice(0,60);

  // Note: the invoice or receipt number.
  for(const l of lines){
    if(!INVOICE_LABEL.test(l))continue;
    const m=l.replace(DATE_STRIP,' ').match(/\b([A-Z]{1,5}-?\d{2,}|\d{3,})\b(?![.,]\d)/i);
    if(m){result.note=/^[A-Z]/i.test(m[1])?m[1]:`חשבונית ${m[1]}`;break}
  }
  // The number can also be on its own line, e.g. "מספר 7781" under the title "חשבונית מס קבלה".
  if(!result.note&&INVOICE_LABEL.test(text)){
    for(const l of lines){
      if(/עוסק|ח\.?פ\b|טלפון|נייד|phone|\btel\b|\bvat\b|\btax\b|bank|בנק/i.test(l))continue;
      const m=l.match(/(?:^|\s)(?:מספר|מס['׳"]|number|no\.?|#)\s*[:#]?\s*([A-Z]{0,5}-?\d{3,})\b(?![.,]\d)/i);
      if(m){result.note=/^[A-Z]/i.test(m[1])?m[1]:`חשבונית ${m[1]}`;break}
    }
  }

  // Status: receipts and "paid" documents are Paid, everything else Pending.
  if(/\breceipt\b|\bpaid\b|קבלה|שולם|התקבל/i.test(text)&&!/amount due|balance due|unpaid|לא שולם/i.test(text))result.status='Paid';
  return result;
}

async function importPaymentPdf(file){
  if(!file)return;
  if(!(file.type==='application/pdf'||/\.pdf$/i.test(file.name))){showToast('נא לבחור קובץ PDF');return}
  if(file.size>20*1024*1024){showToast('קובץ ה-PDF גדול מדי (מעל 20MB)');return}
  showToast('קורא את ה-PDF…',15000);
  let lines;
  try{lines=await readPdfLines(file)}
  catch(err){showToast(/^לא הצלחנו לטעון/.test(err.message)?err.message:'לא הצלחנו לקרוא את ה-PDF. ייתכן שהוא פגום או מוגן בסיסמה.',6000);return}
  $('#toast').classList.remove('show');

  const d=lines.length?parsePaymentText(lines):{customer:'',issuer:'',amount:null,date:null,status:'Pending',note:''};
  openModal('payment'); // income, or an expense when you're on the Expenses tab
  const form=$('#itemForm'),el=form.elements;
  const expense=el.paymentKind.value==='expense';
  form.dataset.pdfNames=JSON.stringify({customer:d.customer||'',issuer:d.issuer||''}); // swapped if you switch income/expense
  const name=expense?d.issuer:d.customer;
  if(name)el.customer.value=name;
  if(d.amount)el.amount.value=d.amount;
  if(d.date)el.paymentDate.value=d.date;
  el.status.value=d.status;
  el.paymentNote.value=(d.note||`מתוך ${file.name}`).slice(0,80);
  // In "All companies", a customer you already have picks their company.
  if(activeCompany==='all'&&name){const known=payments.find(p=>p.customer===name&&isExpense(p)===expense);if(known)el.paymentCompany.value=known.companyId}
  $('#modalEyebrow').textContent='מתוך PDF';

  const missing=[!name&&(expense?'למי שולם':'הלקוח'),!d.amount&&'הסכום',!d.date&&'התאריך'].filter(Boolean);
  const hint=$('#pdfHint');
  hint.textContent=!lines.length
    ?`לא נמצא טקסט ב-${file.name}. אי אפשר לקרוא מסמכים סרוקים, אז נא להזין את התשלום ידנית.`
    :missing.length
      ?`נקרא מתוך ${file.name}. לא מצאנו את ${missing.join(', ')}, אז נא להשלים, לבדוק את השאר ולשמור.`
      :`נקרא מתוך ${file.name}. בדקו את הפרטים ושמרו.`;
  hint.hidden=false;
}

$('#uploadPdfButton').addEventListener('click',()=>$('#pdfInput').click());
$('#pdfInput').addEventListener('change',e=>{const file=e.target.files[0];e.target.value='';importPaymentPdf(file)});
const paymentCard=$('#paymentsView .content-card');
paymentCard.addEventListener('dragover',e=>{if(![...e.dataTransfer.types].includes('Files'))return;e.preventDefault();paymentCard.classList.add('drop-active')});
paymentCard.addEventListener('dragleave',e=>{if(!paymentCard.contains(e.relatedTarget))paymentCard.classList.remove('drop-active')});
paymentCard.addEventListener('drop',e=>{e.preventDefault();paymentCard.classList.remove('drop-active');importPaymentPdf(e.dataTransfer.files[0])});

OrbitAccounts.renderLogin();
setLoginBusy('');
const savedUser=readJson('orbitUser');
if(savedUser&&savedUser.sub){if(cloudOn())openFromCloud(savedUser);else startSession(savedUser)}
OrbitAccounts.showPendingToast();
setupGoogleLogin();