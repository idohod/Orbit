// Cloud storage for the web version: each user's data is kept in Firebase (Firestore),
// under users/{their Firebase uid}/data/{Tasks|Payments|Companies|…}, so it follows them to any computer.
//
// The app keeps working with localStorage as before; this file copies the user's keys
// from the cloud into localStorage when they sign in, and sends every change back.
//
// On localhost (building and testing) the cloud is off: data stays in that browser only,
// so test data never mixes with the real data on the website.
(()=>{
const cfg=(window.ORBIT_CONFIG||{}).firebase||{};
const host=location.hostname;
const devHost=host===''||host==='localhost'||host==='127.0.0.1'||host==='[::1]'||host.endsWith('.localhost');
const enabled=!!(cfg.apiKey&&cfg.projectId)&&!devHost&&location.protocol==='https:';
const SDK='https://www.gstatic.com/firebasejs/10.12.2/';
const KEY=/^orbit([A-Za-z]+):(.+)$/; // orbitTasks:<google sub>, orbitCompanies:<google sub>, …
const rawSet=Storage.prototype.setItem,rawRemove=Storage.prototype.removeItem;

let loading=null,db=null;
let uid=null,activeSub=null;       // Firebase user id, and the Google account whose keys are synced
const pending=new Set();           // key names waiting to be saved
let timer=null,saving=null,status='';

function loadScript(src){
  return new Promise((resolve,reject)=>{
    const s=document.createElement('script');s.src=src;s.async=true;
    s.onload=resolve;s.onerror=()=>reject(new Error('לא ניתן לטעון את Firebase. בדקו את החיבור לאינטרנט.'));
    document.head.appendChild(s);
  });
}
function ready(){
  if(!loading)loading=(async()=>{
    await loadScript(SDK+'firebase-app-compat.js');
    await Promise.all([loadScript(SDK+'firebase-auth-compat.js'),loadScript(SDK+'firebase-firestore-compat.js')]);
    firebase.initializeApp(cfg);
  })();
  return loading;
}
const dataCol=()=>db.collection('users').doc(uid).collection('data');
const googleSub=user=>((user&&user.providerData||[]).find(p=>p.providerId==='google.com')||{}).uid||null;

// ---------- Status chip (top of the page) ----------
function setStatus(s,detail){
  status=s;
  const el=document.getElementById('cloudStatus');if(!el)return;
  el.hidden=!s;el.className='cloud-status '+s;
  el.textContent=s==='saving'?'שומר…':s==='saved'?'נשמר בענן':s==='error'?'לא נשמר – מנסה שוב':'';
  el.title=s==='error'&&detail?detail:s==='saved'?'הנתונים נשמרים בחשבון שלך וזמינים מכל מחשב':'';
}

// ---------- Sign in / resume / sign out ----------
// Several Google accounts can be signed in on one browser: each has its own Firebase session,
// kept in a Firebase app named after the account. (Before version 1.6 there was one session, in the
// default app. It still works for the account it belongs to.)
const appFor=sub=>{const name='acct-'+sub;return firebase.apps.find(a=>a.name===name)||firebase.initializeApp(cfg,name)};
const savedSession=app=>new Promise(res=>{const off=app.auth().onAuthStateChanged(u=>{off();res(u)})});
async function sessionsOf(sub){
  await ready();
  const found=[];
  for(const app of [appFor(sub),firebase.app()]){const user=await savedSession(app);if(user&&googleSub(user)===sub)found.push({app,user})}
  return found;
}
function use(app,user){db=app.firestore();uid=user.uid}
// After "Sign in with Google": the same Google ID token signs the user in to Firebase.
async function signInApp(idToken,sub){
  await ready();
  const app=appFor(sub);
  const r=await app.auth().signInWithCredential(firebase.auth.GoogleAuthProvider.credential(idToken));
  return {app,user:r.user};
}
async function signIn(idToken,sub){const s=await signInApp(idToken,sub);use(s.app,s.user)}
// Signs in another account without touching the one that's open.
async function addAccount(idToken,sub){await signInApp(idToken,sub)}
// On page load: is this Google account still signed in to Firebase on this browser?
async function resume(sub){
  const [s]=await sessionsOf(sub);
  if(!s)return false;
  use(s.app,s.user);return true;
}
// Copies the user's data from the cloud into this browser. Keys this browser has that the cloud
// doesn't (for example data saved before the cloud was set up) are uploaded.
async function pull(sub){
  const snap=await dataCol().get();
  const inCloud=new Set();
  snap.forEach(doc=>{const v=doc.data().value;if(typeof v==='string'){inCloud.add(doc.id);rawSet.call(localStorage,`orbit${doc.id}:${sub}`,v)}});
  activeSub=sub;
  for(let i=0;i<localStorage.length;i++){
    const m=KEY.exec(localStorage.key(i));
    if(m&&m[2]===sub&&!inCloud.has(m[1]))pending.add(m[1]);
  }
  if(pending.size)schedule();else setStatus('saved');
}
// Removes one account's data from the browser (it stays in the cloud), so the next person on this
// computer can't see it, and ends its session. Call flushAll() first to save what's left.
async function signOut(sub){
  if(sub===activeSub){clearTimeout(timer);uid=null;activeSub=null;pending.clear();setStatus('')}
  const keys=[];
  for(let i=0;i<localStorage.length;i++){const m=KEY.exec(localStorage.key(i));if(m&&m[2]===sub)keys.push(localStorage.key(i))}
  keys.forEach(k=>rawRemove.call(localStorage,k));
  for(const s of await sessionsOf(sub))await s.app.auth().signOut();
}

// ---------- Saving ----------
function schedule(){setStatus('saving');clearTimeout(timer);timer=setTimeout(()=>flush().catch(()=>{}),500)}
async function flush(){
  clearTimeout(timer);
  if(saving)await saving.catch(()=>{});
  if(!uid||!activeSub||!pending.size)return;
  const names=[...pending];pending.clear();
  const batch=db.batch();
  for(const name of names){
    const value=localStorage.getItem(`orbit${name}:${activeSub}`);
    const ref=dataCol().doc(name);
    if(value==null)batch.delete(ref);
    else batch.set(ref,{value,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
  }
  saving=batch.commit();
  try{
    await saving;
    if(!pending.size)setStatus('saved');
  }catch(err){
    names.forEach(n=>pending.add(n));
    setStatus('error',err.message);
    timer=setTimeout(()=>flush().catch(()=>{}),5000);
    throw err;
  }finally{saving=null}
}
// Saves everything that's waiting. Fails if that isn't done within 8 seconds (for example offline).
function flushAll(){
  let late=false;
  const work=(async()=>{while(!late&&(pending.size||saving))await flush()})();
  return Promise.race([work,new Promise((_,no)=>setTimeout(()=>{late=true;no(new Error('timeout'))},8000))]);
}
function watch(storage,key){
  if(storage!==localStorage||!uid||!activeSub)return;
  const m=KEY.exec(key);
  if(m&&m[2]===activeSub){pending.add(m[1]);schedule()}
}
if(enabled){
  // Every save the app makes to localStorage is also sent to the cloud.
  Storage.prototype.setItem=function(k,v){rawSet.call(this,k,v);watch(this,k)};
  Storage.prototype.removeItem=function(k){rawRemove.call(this,k);watch(this,k)};
  // Warn before closing the tab while changes are still on their way.
  addEventListener('beforeunload',e=>{if(pending.size||saving){e.preventDefault();e.returnValue=''}});
  ready().catch(()=>{}); // start loading Firebase early
}

window.OrbitCloud={enabled,signIn,addAccount,resume,pull,signOut,flush,flushAll,get status(){return status}};
})();
