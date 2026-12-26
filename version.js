// The app's version. Raise it for every change you publish (1.1 → 1.2 …).
// deploy.ps1 copies it into version.json, and copies of the app that are already open
// see the new number within a minute and offer to refresh.
window.ORBIT_VERSION='1.6';

(()=>{
const CHECK_EVERY=60*1000;
document.querySelectorAll('[data-app-version]').forEach(el=>el.textContent=`גרסה ${ORBIT_VERSION}`);

function showUpdateBar(newVersion){
  if(document.getElementById('updateBar'))return;
  const bar=document.createElement('div');
  bar.id='updateBar';bar.className='update-bar';bar.setAttribute('role','status');
  bar.innerHTML=`<span>גרסה חדשה זמינה (${String(newVersion).replace(/[<>&"]/g,'')})</span><button type="button" class="update-now">לחצו לרענון</button><button type="button" class="update-later" aria-label="אחר כך">×</button>`;
  bar.querySelector('.update-now').addEventListener('click',async e=>{
    e.target.disabled=true;e.target.textContent='מרענן…';
    // Save anything still on its way to the cloud before reloading.
    try{if(window.OrbitCloud&&OrbitCloud.enabled)await OrbitCloud.flush()}catch{}
    location.reload();
  });
  bar.querySelector('.update-later').addEventListener('click',()=>bar.remove());
  document.body.appendChild(bar);
}

// '1.10' is newer than '1.9'; an older published number (for example while testing a new one) is ignored.
function isNewer(a,b){
  const x=String(a).split('.').map(Number),y=String(b).split('.').map(Number);
  for(let i=0;i<Math.max(x.length,y.length);i++){const d=(x[i]||0)-(y[i]||0);if(d)return d>0}
  return false;
}

async function check(){
  try{
    const r=await fetch(`version.json?t=${Date.now()}`,{cache:'no-store'});
    if(!r.ok)return;
    const {version}=await r.json();
    if(version&&isNewer(version,ORBIT_VERSION))showUpdateBar(version);
  }catch{} // offline or no version.json yet: try again later
}
setInterval(check,CHECK_EVERY);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});
check();
window.orbitCheckVersion=check;
})();
