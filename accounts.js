// Several Google accounts on one computer.
// Every account that signed in here is remembered (name, email, photo: nothing secret) in orbitAccounts,
// and orbitUser is the one that opens. Each account has its own data; switching never mixes them.
// Switching reloads the page, so nothing of the previous account stays on screen or in memory.
// Uses app.js ($, esc, readJson, currentUser, showToast…) and cloud.js (OrbitCloud).
(()=>{
const LIST='orbitAccounts';
const list=()=>{const a=readJson(LIST);return Array.isArray(a)?a.filter(x=>x&&x.sub):[]};
const save=a=>localStorage.setItem(LIST,JSON.stringify(a));
const label=u=>u.email||u.name||'חשבון Google';
let busy=false;

function remember(user){
  const a=list(),i=a.findIndex(x=>x.sub===user.sub);
  if(i<0)a.push(user);else a[i]=user;
  save(a);
}
const forget=sub=>save(list().filter(x=>x.sub!==sub));

// A message shown after the page reloads.
function reloadWith(text){sessionStorage.setItem('orbitToast',text);location.reload()}
function showPendingToast(){const t=sessionStorage.getItem('orbitToast');if(t){sessionStorage.removeItem('orbitToast');showToast(t,3500)}}

// Finish what's still on its way: a calendar event being deleted, and changes not yet in the cloud.
async function finishWork(){
  await Promise.race([Promise.resolve(commitPendingDelete()).catch(()=>{}),new Promise(r=>setTimeout(r,6000))]);
  if(cloudOn())await OrbitCloud.flushAll();
}
// Runs one account action at a time.
async function once(action){
  if(busy)return;busy=true;closeMenu();
  try{await action()}finally{busy=false}
}

const switchTo=sub=>once(async()=>{
  const user=list().find(x=>x.sub===sub);if(!user||currentUser&&currentUser.sub===sub)return;
  if(currentUser){
    showToast(`עוברים אל ${label(user)}…`,8000);
    try{await finishWork()}catch{showToast('השינויים האחרונים עוד לא נשמרו בענן, אז לא החלפנו חשבון. בדקו את החיבור ונסו שוב.',6000);return}
  }
  localStorage.setItem('orbitUser',JSON.stringify(user));
  reloadWith(`עברת אל ${label(user)}`);
});

// Google returned an account while another one is open: add it and open it.
const add=(user,idToken)=>once(async()=>{
  closeAdd();
  if(user.sub===currentUser.sub){remember(user);showToast(`החשבון ${label(user)} כבר פתוח`);return}
  showToast(`מוסיפים את ${label(user)}…`,10000);
  try{await finishWork()}catch{showToast('השינויים האחרונים עוד לא נשמרו בענן, אז החשבון לא נוסף. בדקו את החיבור ונסו שוב.',6000);return}
  if(cloudOn())try{await OrbitCloud.addAccount(idToken,user.sub)}catch(err){showToast(`החשבון לא נוסף: ${err&&err.message||err}`,6000);return}
  remember(user);
  localStorage.setItem('orbitUser',JSON.stringify(user));
  reloadWith(`החשבון ${label(user)} נוסף`);
});

// Signs out of the open account, or of every account on this computer.
const signOutOf=all=>once(async()=>{
  if(!currentUser)return;
  const subs=all?[...new Set([currentUser.sub,...list().map(x=>x.sub)])]:[currentUser.sub];
  if(all&&!confirm(`לצאת מכל ${subs.length} החשבונות במחשב הזה?`))return;
  try{await finishWork()}
  catch{if(!confirm('השינויים האחרונים עוד לא נשמרו בענן, ויאבדו אם תצאו עכשיו. לצאת בכל זאת?'))return}
  for(const sub of subs){
    if(cloudOn())try{await OrbitCloud.signOut(sub)}catch{}
    forget(sub);
  }
  localStorage.removeItem('orbitUser');
  if(window.google&&google.accounts&&google.accounts.id)google.accounts.id.disableAutoSelect();
  reloadWith(all?'יצאת מכל החשבונות':'יצאת מהחשבון');
});

// ---------- Account menu ----------
function avatarHtml(u){
  const letters=(u.name||u.email||'?').split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase();
  return `<span class="avatar account-avatar">${u.picture?`<img src="${esc(u.picture)}" alt="" referrerpolicy="no-referrer">`:esc(letters)}</span>`;
}
const accountButton=(u,current)=>`<button type="button" class="account-row" data-account="${esc(u.sub)}" ${current?'aria-current="true"':''}>${avatarHtml(u)}<span class="account-text"><b dir="auto">${esc(u.name||label(u))}</b><span dir="ltr">${esc(u.email||'')}</span></span>${current?'<span class="account-check" title="החשבון הפתוח">✓</span>':''}</button>`;

let opener=null;
function openMenu(button){
  const menu=$('#accountMenu');
  if(!menu.hidden){closeMenu();return}
  if(!currentUser||busy)return;
  opener=button;
  const all=list();
  menu.innerHTML=`<p class="row-popup-title">חשבונות במחשב הזה</p>${all.map(u=>accountButton(u,u.sub===currentUser.sub)).join('')}
    <button type="button" data-account-action="add"><span class="account-plus">+</span>הוספת חשבון Google</button><hr>
    <button type="button" data-account-action="out">יציאה מהחשבון הזה</button>${all.length>1?'<button type="button" class="danger" data-account-action="out-all">יציאה מכל החשבונות</button>':''}`;
  menu.hidden=false;button.setAttribute('aria-expanded','true');
  const r=button.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight;
  menu.style.left=Math.max(8,Math.min(r.right-w,innerWidth-w-8))+'px';
  menu.style.top=Math.max(8,r.bottom+6+h>innerHeight-8?r.top-h-6:r.bottom+6)+'px';
  menu.querySelector('button').focus();
}
function closeMenu(){
  const menu=$('#accountMenu');if(menu.hidden)return;
  menu.hidden=true;if(opener){opener.setAttribute('aria-expanded','false');opener=null}
}

// ---------- "Add account" window (holds Google's own sign-in button) ----------
function openAdd(){
  const slot=$('#addAccountButton');slot.textContent='';
  if(window.google&&google.accounts&&google.accounts.id)google.accounts.id.renderButton(slot,{theme:'outline',size:'large',shape:'pill',text:'continue_with',width:280,locale:'he'});
  else slot.textContent='אין חיבור ל-Google. בדקו את החיבור לאינטרנט וטענו את הדף מחדש.';
  $('#addAccountBackdrop').classList.add('open');
}
function closeAdd(){$('#addAccountBackdrop').classList.remove('open')}

// The sign-in screen lists the accounts that are still signed in here.
function renderLogin(){
  const all=list(),box=$('#loginAccounts');
  box.hidden=!all.length;
  box.innerHTML=all.length?`<p>המשך עם חשבון שכבר נוסף</p>${all.map(u=>accountButton(u,false)).join('')}<p>או חשבון אחר</p>`:'';
}

document.addEventListener('click',e=>{
  const open=e.target.closest('[data-open-accounts]');if(open){openMenu(open);return}
  const account=e.target.closest('[data-account]');
  if(account){if(currentUser&&account.dataset.account===currentUser.sub)closeMenu();else switchTo(account.dataset.account);return}
  const action=e.target.closest('[data-account-action]');
  if(action){const a=action.dataset.accountAction;if(a==='add'){closeMenu();openAdd()}else signOutOf(a==='out-all');return}
  if(e.target.id==='addAccountBackdrop'||e.target.closest('[data-close-add-account]')){closeAdd();return}
  if(!e.target.closest('#accountMenu'))closeMenu();
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeMenu();closeAdd()}});

window.OrbitAccounts={list,remember,forget,switchTo,add,signOutOf,renderLogin,showPendingToast};
})();
