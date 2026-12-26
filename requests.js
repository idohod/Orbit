// Requests tab: customers asking to book, move or cancel a meeting, and money requests:
// someone asking you to transfer money, or a customer asking for an invoice / how to pay (Hebrew and English).
// Finds them in Gmail (or in a pasted WhatsApp/SMS message), works out what they want and when,
// checks your tasks and Google Calendar, and replies once you approve. Nothing changes until you press a button.
// Uses helpers and data from app.js (tasks, payments, companies, Google token, Calendar sync, toasts).
(()=>{
const GMAIL_API='https://gmail.googleapis.com/gmail/v1/users/me';
const SEARCH_DAYS=14;
// Gmail search: words people use when asking about meetings, in English and Hebrew.
const SEARCH_WORDS='meeting OR meet OR reschedule OR postpone OR cancel OR appointment OR "another time" OR "move our" OR available OR '
  +'פגישה OR להיפגש OR לקבוע OR להזיז OR לדחות OR לבטל OR ביטול OR מועד OR פנוי OR '
  +'invoice OR receipt OR payment OR transfer OR חשבונית OR קבלה OR תשלום OR להעביר OR העברה OR העברתי OR שילמתי OR לחייב';

let requests=[];          // saved per user
let loadedFor=null;       // which user the requests belong to
let selectedId=null;
let pasting=false;        // the detail panel shows the "Paste a message" form
const drafts=new Map();   // what you've set in the detail panel for each request (not saved)
let checkSeq=0;
let customerFilter='';    // rateKey of the customer whose emails and requests to show ('' = all)

const saveRequests=()=>localStorage.setItem(userKey('Requests'),JSON.stringify(requests.slice(0,150)));
const seenKey=()=>userKey('RequestsSeen');
function ensureLoaded(){
  if(!currentUser)return false;
  if(loadedFor!==currentUser.sub){requests=readJson(userKey('Requests'))||[];loadedFor=currentUser.sub;selectedId=null;drafts.clear();pasting=false}
  return true;
}

// ---------- Small helpers ----------
const pad=n=>String(n).padStart(2,'0');
const hasHebrew=s=>/[\u0590-\u05FF]/.test(s||'');
const startOfDay=d=>{const x=new Date(d);x.setHours(0,0,0,0);return x};
const plusDays=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const timeOf=d=>`${pad(d.getHours())}:${pad(d.getMinutes())}`;
const at=(date,time)=>new Date(`${date}T${time}:00`);
const displayName=r=>r.from.name||r.from.email||'לקוח';
// A person's first name for the greeting; none for companies or shared mailboxes (orders@, info@…).
const BUSINESS=/\b(ltd|inc|llc|co|company|group|studio|bakery|coffee|cafe|shop|store|events|team|office|support|services|solutions)\b|בע"?מ|חברת|סטודיו|מאפיי|קפה|בית|משרד|צוות/i;
const SHARED_BOX=/^(orders?|info|hello|hi|office|support|contact|sales|admin|billing|accounts?|team|no-?reply|mail)$/i;
function firstName(r){
  const name=(r.from.name||'').trim(),box=(r.from.email||'').split('@')[0];
  if(!name||BUSINESS.test(name)||SHARED_BOX.test(box)||name.split(/\s+/).length>3||/@/.test(name))return '';
  return name.split(/\s+/)[0];
}
const initials=r=>displayName(r).split(/[\s@.]+/).filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase();
const findTask=id=>id?tasks.find(t=>t.id===Number(id)):null;

function timeAgo(ms){
  const m=Math.round((Date.now()-ms)/60000);
  if(m<1)return 'עכשיו';if(m<60)return `לפני ${m} דק׳`;
  const h=Math.round(m/60);if(h<24)return h===1?'לפני שעה':h===2?'לפני שעתיים':`לפני ${h} שעות`;
  const d=Math.round(h/24);return d<14?(d===1?'אתמול':`לפני ${d} ימים`):new Date(ms).toLocaleDateString('he-IL',{day:'numeric',month:'short'});
}
const shortWhen=(date,time)=>{if(!date)return '';const d=at(date,time||'12:00');return d.toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'short'})+(time?` · ${time}`:'')};
// "Monday, December 22 at 11:00" / "יום שני, 22.12 בשעה 11:00"
function whenText(d,he){
  if(he)return `${d.toLocaleDateString('he-IL',{weekday:'long'})}, ${d.getDate()}.${d.getMonth()+1} בשעה ${timeOf(d)}`;
  return `${d.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})} at ${timeOf(d)}`;
}

// ---------- Understanding a message ----------
const TYPE_WORDS={
  cancel:/\bcancel|call (?:it )?off|can(?:'|no)?t make it|won'?t be able to (?:make|come|attend)|unable to (?:make|attend|come)|לבטל|ביטול|מבטל|מבטלת|נבטל|לא (?:אוכל|אצליח) להגיע|לא אגיע/i,
  move:/reschedul|\bmove\b|postpone|push (?:it|the meeting|our)|change (?:the |our )?(?:time|date|day|meeting)|instead of|another (?:time|day)|different (?:time|day)|להזיז|לדחות|לשנות|להעביר|במקום|מועד אחר|זמן אחר|יום אחר/i,
  new:/\bmeet|meeting|schedule|\bbook\b|appointment|\bcall\b|available|catch up|can we do|how about|works for you|would .{0,20}work|נוח לך|מתאים לך|פגישה|להיפגש|לקבוע|נקבע|שיחה|פנוי|פנויה|זמין/i
};
function classify(text,mentions){
  if(TYPE_WORDS.cancel.test(text))return mentions>=1&&TYPE_WORDS.move.test(text)?'move':'cancel';
  if(TYPE_WORDS.move.test(text))return 'move';
  if(TYPE_WORDS.new.test(text))return 'new';
  return null;
}

const EN_DAY_PREFIX=['sun','mon','tue','wed','thu','fri','sat'];
const HE_DAYS=['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'];
const EN_MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const HE_MONTHS=['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];

// The next given weekday after the message was sent (a weekday never means the same day).
function nextWeekday(base,wd){let diff=(wd-base.getDay()+7)%7;if(diff===0)diff=7;return plusDays(startOfDay(base),diff)}
function dayMonth(base,day,month,year){
  if(month<0||month>11||day<1||day>31)return null;
  let y=year?(year<100?2000+year:year):base.getFullYear();
  let d=new Date(y,month,day);
  if(!year&&d<plusDays(startOfDay(base),-1))d=new Date(y+1,month,day); // "24/12" said in January means next year
  return d.getDate()===day?d:null;
}
// Keeps the first of overlapping matches (they're sorted by position, longest first).
function dedupe(list){list.sort((a,b)=>a.index-b.index||b.end-a.end);const out=[];let end=-1;for(const x of list){if(x.index>=end){out.push(x);end=x.end}}return out}

function dayTokens(text,base){
  const out=[],add=(re,fn)=>{for(const m of text.matchAll(re)){const date=fn(m);if(date)out.push({index:m.index,end:m.index+m[0].length,date})}};
  const today=startOfDay(base);
  add(/\bday after tomorrow\b|מחרתיים/gi,()=>plusDays(today,2));
  add(/\btomorrow\b|מחר/gi,()=>plusDays(today,1));
  add(/\b(?:today|tonight|this (?:afternoon|evening|morning))\b|היום|הערב/gi,()=>today);
  add(/\b(?:next\s+|this\s+)?(sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?s?\b/gi,m=>nextWeekday(base,EN_DAY_PREFIX.indexOf(m[1].slice(0,3).toLowerCase())));
  add(/(?:ב|ל|מ)?יום\s+(ראשון|שני|שלישי|רביעי|חמישי|שישי)|(?:ב|ל|מ)?שבת(?![\u0590-\u05FF])/g,m=>nextWeekday(base,m[1]?HE_DAYS.indexOf(m[1]):6));
  add(/\b(\d{1,2})[/.](\d{1,2})(?:[/.](\d{4}|\d{2}))?\b/g,m=>dayMonth(base,+m[1],+m[2]-1,m[3]&&+m[3]));
  add(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:,?\s+(\d{4}))?/gi,m=>dayMonth(base,+m[1],EN_MONTHS.indexOf(m[2].toLowerCase()),m[3]&&+m[3]));
  add(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(\d{4}))?/gi,m=>dayMonth(base,+m[2],EN_MONTHS.indexOf(m[1].toLowerCase()),m[3]&&+m[3]));
  add(new RegExp(`(\\d{1,2})\\s*(?:ב|ל)?(${HE_MONTHS.join('|')})`,'g'),m=>dayMonth(base,+m[1],HE_MONTHS.indexOf(m[2])));
  return dedupe(out);
}

function timeTokens(text){
  const out=[],add=(re,fn)=>{for(const m of text.matchAll(re)){const t=fn(m);if(t&&t.h>=0&&t.h<24&&t.m>=0&&t.m<60)out.push({index:m.index,end:m.index+m[0].length,...t})}};
  const ampm=(h,s)=>{s=(s||'').toLowerCase().replace(/\./g,'');if(s==='pm'&&h<12)return h+12;if(s==='am'&&h===12)return 0;return h};
  add(/\b(\d{1,2}):(\d{2})\s*(am|pm|a\.m\.|p\.m\.)?/gi,m=>({h:ampm(+m[1],m[3]),m:+m[2]}));
  add(/\b(\d{1,2})\s*(am|pm|a\.m\.|p\.m\.)/gi,m=>({h:ampm(+m[1],m[2]),m:0}));
  // "at 3", "בשעה 14.30", "ב-11": a bare hour before 8 means the afternoon
  add(/(?:\bat|בשעה|בסביבות|ב-|ב)\s?(\d{1,2})(?:\.(00|15|30|45))?(?![\d:/.]|\s*(?:am|pm|a\.m|p\.m))/gi,m=>{let h=+m[1];if(!m[2]&&h<8)h+=12;return {h,m:m[2]?+m[2]:0}});
  return dedupe(out);
}

// How long the customer wants the meeting: "לשעתיים", "שעה וחצי", "45 דקות", "for 2 hours", "half an hour"…
// The first pattern that matches wins, so longer phrases come first. Returns minutes and where they were found.
const NOT_HE='(?<![\\u0590-\\u05FF])';
const DURATION_PATTERNS=[
  [NOT_HE+'(?:ל|של |למשך |במשך |כ)?שעתיים וחצי',()=>150],
  [NOT_HE+'(?:ל|של |למשך |במשך |כ)?שעתיים ורבע',()=>135],
  [NOT_HE+'(?:ל|של |למשך |במשך |כ)?שעתיים',()=>120],
  [NOT_HE+'(?:ל|של |למשך |במשך |כ)?(שלוש|ארבע|חמש)(?: שעות)? וחצי',m=>({'שלוש':3,'ארבע':4,'חמש':5}[m[1]])*60+30],
  [NOT_HE+'(?:ל|של |למשך |במשך |כ)?(שלוש|ארבע|חמש) שעות',m=>({'שלוש':3,'ארבע':4,'חמש':5}[m[1]])*60],
  [NOT_HE+'(?:ל|של |למשך |במשך |כ)?שעה וחצי',()=>90],
  [NOT_HE+'(?:ל|של |למשך |במשך |כ)?שעה ורבע',()=>75],
  [NOT_HE+'(?:ל|של |למשך |במשך |כ)?שלושת רבעי שעה',()=>45],
  [NOT_HE+'(?:ל|ל-|של |למשך |במשך |כ)?חצי שעה',()=>30],
  [NOT_HE+'(?:ל|ל-|של |למשך |במשך |כ)?רבע שעה',()=>15],
  ['(\\d+(?:\\.\\d+)?)\\s*(?:שעות|שע[\'׳]|ש[\'׳])(?![\\u0590-\\u05FF])',m=>parseFloat(m[1])*60],
  ['(\\d+)\\s*(?:דקות|דק[\'׳])',m=>+m[1]],
  [NOT_HE+'(?:לשעה|למשך שעה|במשך שעה|של שעה|שעה אחת)(?![\\u0590-\\u05FF]|\\s*\\d)',()=>60],
  ['\\b(?:an?|one) hour and a half\\b|\\b(?:1|one) and a half hours?\\b',()=>90],
  ['\\b(?:2|two) and a half hours?\\b',()=>150],
  ['\\bhalf an hour\\b|\\bhalf-hour\\b|\\b30[ -]min(?:ute)?s?\\b',()=>30],
  ['\\b(\\d+(?:\\.\\d+)?)[ -]?(?:hours?|hrs?)\\b',m=>parseFloat(m[1])*60],
  ['\\b(two|three|four|five)[ -]hours?\\b',m=>({two:2,three:3,four:4,five:5}[m[1].toLowerCase()])*60],
  ['\\b(\\d+)[ -]?(?:minutes?|mins?)\\b',m=>+m[1]],
  ['\\b(?:for|of|about|around) (?:an|one) hour\\b|\\b(?:an|one)[ -]hour (?:meeting|call|session)\\b',()=>60],
].map(([re,fn])=>[new RegExp(re,'i'),fn]);
function durationIn(text){
  for(const [re,fn] of DURATION_PATTERNS){
    const m=String(text||'').match(re);
    if(m){const minutes=Math.round(fn(m));if(minutes>=10&&minutes<=12*60)return {minutes,index:m.index,end:m.index+m[0].length}}
  }
  return null;
}
// Text with the meeting length blanked out, so "1.5 hours" isn't read as a date or a time.
function withoutDuration(text){
  let out=String(text||''),found;
  for(let i=0;i<3&&(found=durationIn(out));i++)out=out.slice(0,found.index)+' '.repeat(found.end-found.index)+out.slice(found.end);
  return out;
}
// 120 → "2ש", 90 → "1ש 30ד", 45 → "45ד" (the task form understands these)
const durationValue=min=>{const h=Math.floor(min/60),m=min%60;return [h&&`${h}ש`,m&&`${m}ד`].filter(Boolean).join(' ')};

// Every date/time mentioned, in order: [{index, date (Date or null), time ({h,m} or null)}]
function mentionsIn(text,base){
  text=withoutDuration(text);
  const days=dayTokens(text,base),times=timeTokens(text).filter(t=>!days.some(d=>t.index<d.end&&t.end>d.index));
  const used=new Set(),out=[];
  days.forEach((d,i)=>{
    const next=days[i+1]?days[i+1].index:Infinity,prev=i?days[i-1].end:-1;
    // A time goes with the closest day mentioned before it, or else the day right after it
    let t=times.find(t=>!used.has(t)&&t.index>=d.end&&t.index<next&&t.index-d.end<=30);
    if(!t)t=times.find(t=>!used.has(t)&&t.end<=d.index&&t.index>prev&&d.index-t.end<=20);
    if(t)used.add(t);
    out.push({index:t?Math.min(d.index,t.index):d.index,date:d.date,time:t?{h:t.h,m:t.m}:null});
  });
  for(const t of times)if(!used.has(t))out.push({index:t.index,date:null,time:{h:t.h,m:t.m}});
  return out.sort((a,b)=>a.index-b.index);
}

const toSaved=m=>m?{date:m.date?iso(m.date):null,time:m.time?`${pad(m.time.h)}:${pad(m.time.m)}`:null}:null;

// ---------- Money requests: "transfer me money" / "send me an invoice" ----------
// transfer: someone asks you to pay them (recorded as an expense).
// invoice: a customer asks for an invoice, asks how to pay you, or says they've paid (recorded as income).
const isMoney=t=>t==='invoice'||t==='transfer';
const HE_B='(?<![\\u0590-\\u05FF])',HE_E='(?![\\u0590-\\u05FF])';
const CUR='(?:₪|ש["״\'׳]?ח|שקלים|שקל|nis|ils|shekels?)';
const MONEY_WORDS={
  // The sender already paid you: "העברתי לך 500 ₪", "שילמתי", "I've paid"
  paidYou:/העברתי|שילמתי|הפקדתי|שלחתי (?:לך )?(?:את )?(?:ה)?(?:כסף|תשלום)|\bI(?:'ve| have)? (?:just )?(?:paid|transferred|sent (?:the )?(?:money|payment))/i,
  invoice:new RegExp(`חשבונית|${HE_B}קבלה${HE_E}|דרישת תשלום|חשבון עסקה|לחייב|תחייב|${HE_B}חיוב|לשלם לך|אשלם לך|איך (?:אני )?(?:יכול|יכולה)? ?(?:לשלם|משלמים)|פרטי (?:תשלום|חשבון|העברה)|לאן להעביר|\\binvoice|\\breceipt|\\bbill (?:me|us)|\\bcharge (?:me|us)|how (?:do|can) I pay`,'i'),
  transfer:new RegExp(`(?:להעביר|תעביר|תעבירי|תעבירו|העברת|לשלם|תשלם|תשלמי|תשלמו|לסלק|תסלק|להחזיר|תחזיר|תחזירי)[^.?!\\n]{0,40}?(?:כסף|תשלום|סכום|${CUR}|לחשבון|בביט|בפייבוקס|את החוב)|(?:לשלם|תשלם|תשלמי|תשלמו|להעביר|תעביר|תעבירי) לי|העברה בנקאית|מגיע לי|${HE_B}ביט${HE_E}|פייבוקס|paybox|\\b(?:transfer|wire) (?:me|the|\\d)|\\bpay me|\\bsend (?:me )?(?:the )?(?:money|payment)|you owe`,'i')
};
function moneyType(text){
  if(MONEY_WORDS.paidYou.test(text)||MONEY_WORDS.invoice.test(text))return 'invoice';
  if(MONEY_WORDS.transfer.test(text))return 'transfer';
  return null;
}
// The amount in a message: "1,200 ₪", "₪500", "500 ש״ח", "2.5 אלף שקל", "אלפיים שקל", "על סך 800", "$300".
function amountIn(text){
  const num=s=>Number(String(s).replace(/,/g,''));
  const tries=[
    [new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*אלף\\s*${CUR}?`,'i'),m=>num(m[1])*1000],
    [new RegExp(`(?:${CUR}|\\$|€)\\s*(\\d[\\d,]*(?:\\.\\d+)?)`,'i'),m=>num(m[1])],
    [new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*(?:${CUR}|\\$|€|dollars?|euros?)`,'i'),m=>num(m[1])],
    [/(?:על סך|בסך|סך(?: של)?|סכום(?: של)?|amount of)\s*(\d[\d,]*(?:\.\d+)?)/i,m=>num(m[1])],
    [new RegExp(`${HE_B}אלפיים${HE_E}`),()=>2000],
    [new RegExp(`${HE_B}אלף${HE_E}\\s*${CUR}`),()=>1000]
  ];
  for(const [re,value] of tries){const m=text.match(re);if(m){const v=value(m);if(v>0&&v<10000000)return Math.round(v*100)/100}}
  return null;
}
// What it's for: "עבור ייעוץ לחודש נובמבר", "בגין הפרויקט", "for the November work".
function purposeIn(text){
  const money=new RegExp(`[$€₪]?\\s*\\d[\\d,]*(?:\\.\\d+)?\\s*(?:אלף\\s*)?(?:${CUR}|\\$|€)?`,'gi');
  for(const m of text.matchAll(/(?:בעבור|עבור|בגין|על(?= ה)(?! הסך)|for)\s+([^\n.!?,]{2,60})/gi)){
    const p=m[1].replace(money,' ').replace(/\s+(?:עד|until|by|מתי)(?:\s.*)?$/i,'').replace(/\s+/g,' ').trim();
    const q=p.replace(/^(?:for|עבור)\s+/i,'');if(/\p{L}{2}/u.test(q))return q;
  }
  return '';
}
// The text without amounts, so "2.5 אלף" or "12.50 ₪" isn't read as a date.
const withoutMoney=text=>text.replace(new RegExp(`[$€₪]?\\s*\\d[\\d,]*(?:\\.\\d+)?\\s*(?:אלף\\s*)?(?:${CUR}|\\$|€|dollars?)|(?:${CUR}|\\$|€)\\s*\\d[\\d,]*(?:\\.\\d+)?|\\d[\\d,]*(?:\\.\\d+)?\\s*אלף`,'gi'),m=>' '.repeat(m.length));

// What the customer wants: type (new/move/cancel/invoice/transfer), the time they want and the meeting they mean.
function interpret(text,base){
  const money=moneyType(text);
  if(money){
    const due=mentionsIn(withoutMoney(text),base).find(m=>m.date);
    return {type:money,wanted:toSaved(due&&{date:due.date,time:null}),original:null,minutes:null,
      amount:amountIn(text),purpose:purposeIn(text),paid:money==='invoice'&&MONEY_WORDS.paidYou.test(text)};
  }
  const mentions=mentionsIn(text,base);
  const type=classify(text,mentions.length);
  let wanted=null,original=null;
  const instead=text.search(/instead of|rather than|במקום/i);
  if(type==='cancel'){original=mentions[0]||null}
  else if(instead>=0&&mentions.some(m=>m.index>instead)&&mentions.some(m=>m.index<instead)){
    original=mentions.find(m=>m.index>instead);
    wanted=[...mentions].reverse().find(m=>m.index<instead);
  }else if(mentions.length){
    wanted=mentions[mentions.length-1];
    if(mentions.length>1)original=mentions[0];
  }
  const length=durationIn(text);
  return {type,wanted:toSaved(wanted),original:toSaved(original),minutes:length?length.minutes:null};
}

// The upcoming task the customer most likely means: same day/time as they mention, or their name in it.
function matchTask(r,original){
  const words=s=>String(s||'').toLowerCase().split(/[^\p{L}\d]+/u);
  const nameWords=words(`${r.from.name} ${(r.from.email||'').split('@')[0]}`).filter(w=>w.length>=3);
  const subjectWords=words(r.subject).filter(w=>w.length>=4&&!/^(meeting|reschedule|change|cancel|request|about|פגישה|לגבי)$/.test(w));
  let best=null,bestScore=0;
  for(const t of tasks){
    if(t.done||t.date<iso(addDays(-1)))continue;
    const hay=`${t.name} ${t.notes||''}`.toLowerCase();let s=0;
    if(original&&original.date&&t.date===original.date)s+=3;
    if(original&&original.time&&t.time===original.time)s+=3;
    if(nameWords.some(w=>hay.includes(w)))s+=4;
    s+=subjectWords.filter(w=>hay.includes(w)).length;
    if(s>bestScore){best=t;bestScore=s}
  }
  return bestScore>=3?best:null;
}

// The sender as one of your customers: same email first, then the same name. Returns {company, customer} or null.
function customerFor(r){
  const email=rateKey(r.from.email),name=rateKey(r.from.name);
  const order=activeCompany!=='all'?[companyById(activeCompany),...companies.filter(c=>c.id!==activeCompany)]:companies;
  for(const test of [c=>email&&rateKey(c.email)===email,c=>name&&rateKey(c.name)===name])
    for(const company of order){const customer=customersOf(company.id).find(test);if(customer)return {company,customer}}
  return null;
}
// The name to use for the customer: as you saved it, or as the sender wrote it.
const customerName=r=>{const m=customerFor(r);return m?m.customer.name:displayName(r)};

// The company a request belongs to: the customer's company if you have them, else the one you're looking at.
function companyFor(r){
  const match=customerFor(r);if(match)return match.company.id;
  const name=(r.from.name||'').toLowerCase();
  const known=name&&payments.find(p=>!isExpense(p)&&(p.customer.toLowerCase()===name||(name.length>=4&&p.customer.toLowerCase().includes(name))||(p.customer.length>=4&&name.includes(p.customer.toLowerCase()))));
  if(known)return known.companyId;
  return activeCompany!=='all'?activeCompany:companies[0].id;
}
const isKnownCustomer=r=>!!customerFor(r);

function buildRequest({id,source,from,subject,body,receivedAt,extra}){
  const p=interpret(`${subject||''}\n${body}`,new Date(receivedAt));
  const r={id,source,from,subject:subject||'',body,receivedAt,status:'open',parsed:{...p,type:p.type||'new'},...extra};
  const task=r.parsed.type!=='new'&&!isMoney(r.parsed.type)?matchTask(r,p.original):null;
  r.taskId=task?task.id:null;
  return {request:r,relevant:!!p.type};
}

// ---------- One customer only ----------
// The customers of all your companies; the same name in two companies is one choice.
function filterCustomers(){
  const map=new Map();
  for(const c of companies)for(const x of customersOf(c.id)){
    const key=rateKey(x.name);if(!key)continue;
    if(!map.has(key))map.set(key,{key,name:x.name.trim(),emails:new Set()});
    if(rateKey(x.email))map.get(key).emails.add(rateKey(x.email));
  }
  return [...map.values()].sort((a,b)=>a.name.localeCompare(b.name,'he'));
}
const pickedCustomer=()=>customerFilter?filterCustomers().find(c=>c.key===customerFilter)||null:null;
// Sent by this customer: from their email address, or with their name as the sender's name.
function isFrom(r,c){
  if(c.emails.has(rateKey(r.from.email)))return true;
  const words=s=>` ${rateKey(s).replace(/[^\p{L}\p{N}]+/gu,' ').trim()} `,name=words(c.name);
  return !!name.trim()&&words(r.from.name).includes(name);
}
const inFilter=r=>{const c=pickedCustomer();return !c||isFrom(r,c)};
function renderCustomerPicker(){
  const list=filterCustomers(),select=$('#requestCustomer');
  if(customerFilter&&!list.some(c=>c.key===customerFilter))customerFilter=''; // renamed or deleted
  select.innerHTML='<option value="">כל הלקוחות</option>'+list.map(c=>`<option value="${esc(c.key)}">${esc(c.name)}</option>`).join('');
  select.value=customerFilter;select.classList.toggle('active',!!customerFilter);
}
// The Gmail search. For one customer, all their emails are looked at, not only those with the usual words.
function mailQuery(c){
  const base=`in:inbox newer_than:${SEARCH_DAYS}d -from:me -category:promotions -category:social`;
  if(!c)return `${base} (${SEARCH_WORDS})`;
  const quote=s=>`from:"${s.replace(/["\\{}()]/g,' ').trim()}"`;
  return `${base} {${[...c.emails,c.name].map(quote).join(' ')}}`;
}

// ---------- Gmail ----------
function decodeBase64Url(data){
  const bin=atob(data.replace(/-/g,'+').replace(/_/g,'/'));
  return new TextDecoder().decode(Uint8Array.from(bin,c=>c.charCodeAt(0)));
}
function base64Utf8(text){let bin='';for(const b of new TextEncoder().encode(text))bin+=String.fromCharCode(b);return btoa(bin)}
const base64Url=s=>btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const encodeHeader=s=>/^[\x20-\x7E]*$/.test(s)?s:`=?UTF-8?B?${base64Utf8(s)}?=`;

// Plain text of an email, without the quoted earlier messages.
function messageText(payload){
  const find=(part,type)=>{if(part.mimeType===type&&part.body&&part.body.data)return decodeBase64Url(part.body.data);for(const c of part.parts||[]){const x=find(c,type);if(x)return x}return ''};
  let text=find(payload,'text/plain');
  if(!text){const html=find(payload,'text/html');text=html?(new DOMParser().parseFromString(html,'text/html').body.textContent||''):''}
  const out=[];
  for(const line of text.replace(/\r/g,'').split('\n')){
    if(/^On .{5,200}wrote:\s*$/i.test(line)||/^-{2,}\s*(Original Message|Forwarded message)/i.test(line)||/^בתאריך .{3,200}(נכתב|כתב|כתבה)/.test(line)||(/^(From|מאת):\s/.test(line)&&out.length>2))break;
    if(/^\s*>/.test(line))continue;
    out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g,'\n\n').trim().slice(0,2000);
}
function parseAddress(value){
  const m=String(value||'').match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m?{name:m[1].trim(),email:m[2].trim()}:{name:'',email:String(value||'').trim()};
}
const formatAddress=a=>a.name?`${/^[\x20-\x7E]*$/.test(a.name)?`"${a.name.replace(/"/g,'')}"`:encodeHeader(a.name)} <${a.email}>`:a.email;

function requestFromGmail(msg){
  const h={};for(const x of msg.payload.headers||[])h[x.name.toLowerCase()]=x.value;
  const from=parseAddress(h.from);
  if(currentUser&&from.email.toLowerCase()===String(currentUser.email).toLowerCase())return null;
  const body=messageText(msg.payload);
  const {request,relevant}=buildRequest({
    id:'gm-'+msg.id,source:'email',from,subject:h.subject||'',body,receivedAt:Number(msg.internalDate)||Date.now(),
    extra:{gmailId:msg.id,threadId:msg.threadId,messageId:h['message-id']||'',references:h.references||'',replyTo:h['reply-to']?parseAddress(h['reply-to']):null}
  });
  return relevant?request:null;
}

function setStatus(text){$('#requestStatus').textContent=text}

async function checkEmail(){
  const button=$('#checkEmail'),picked=pickedCustomer();
  // Asked now, while the click lets Google open its window. One permission covers reading, replying and the calendar check.
  const tokenPromise=getGoogleToken([GMAIL_READ_SCOPE,GMAIL_SEND_SCOPE,CALENDAR_SCOPE]);
  button.disabled=true;setStatus(picked?`בודק את המיילים של ${picked.name}…`:'בודק את המיילים…');
  try{
    const token=await tokenPromise;
    const q=mailQuery(picked);
    const list=await calendarRequest('GET',`${GMAIL_API}/messages?maxResults=30&q=${encodeURIComponent(q)}`,token);
    const seen=new Set(readJson(seenKey())||[]);
    const ids=(list.messages||[]).map(m=>m.id).filter(id=>!seen.has(id));
    let added=0,newTasks=0;
    for(const id of ids){
      const msg=await calendarRequest('GET',`${GMAIL_API}/messages/${id}?format=full`,token);
      if(picked){
        const from=parseAddress((msg.payload.headers||[]).find(h=>h.name.toLowerCase()==='from')?.value);
        if(!isFrom({from},picked))continue; // someone else with a similar name: left for a general check
      }
      seen.add(id); // each email is looked at once
      const r=requestFromGmail(msg);
      if(r&&!requests.some(x=>x.id===r.id)){requests.unshift(r);added++;if(addTransferTask(r))newTasks++}
    }
    localStorage.setItem(seenKey(),JSON.stringify([...seen].slice(-500)));
    requests.sort((a,b)=>b.receivedAt-a.receivedAt);
    saveRequests();if(newTasks){saveTasks();renderTasks()}
    setStatus(added?`${plural(added,'נמצאה בקשה חדשה אחת','בקשות חדשות נמצאו')}.${newTasks?` ${plural(newTasks,'נוספה משימה אחת','משימות נוספו')} להעברת כסף.`:''}`:`אין בקשות חדשות${picked?` של ${picked.name}`:''} מ-${SEARCH_DAYS} הימים האחרונים.${picked&&!picked.emails.size?' ללקוח הזה אין כתובת אימייל, ולכן החיפוש היה לפי השם בלבד.':''}`);
    if(added){selectedId=requests.find(r=>r.status==='open'&&inFilter(r))?.id||selectedId;pasting=false}
    render();
  }catch(err){setStatus(`לא הצלחנו לבדוק את המיילים: ${err.message}.`)}
  finally{button.disabled=false}
}

async function sendEmailReply(r,text,token){
  const subject=/^re:/i.test(r.subject)?r.subject:`Re: ${r.subject}`.trim();
  const headers=[`To: ${formatAddress(r.replyTo||r.from)}`,`Subject: ${encodeHeader(subject)}`,'MIME-Version: 1.0','Content-Type: text/plain; charset="UTF-8"','Content-Transfer-Encoding: base64'];
  if(r.messageId)headers.push(`In-Reply-To: ${r.messageId}`,`References: ${(r.references?r.references+' ':'')+r.messageId}`);
  const raw=headers.join('\r\n')+'\r\n\r\n'+base64Utf8(text).replace(/.{76}/g,'$&\r\n');
  await calendarRequest('POST',`${GMAIL_API}/messages/send`,token,{raw:base64Url(raw),threadId:r.threadId});
}

// ---------- Your schedule ----------
const WORKDAYS=Intl.DateTimeFormat().resolvedOptions().timeZone==='Asia/Jerusalem'?[0,1,2,3,4]:[1,2,3,4,5];
const DAY_START=9*60,DAY_END=18*60;

// Busy times between two dates: your open tasks, plus Google Calendar if the app has access.
async function busyBetween(from,to,excludeTaskId){
  const list=[];
  for(const t of tasks){
    if(t.done||t.id===excludeTaskId||!t.time)continue;
    const s=at(t.date,t.time),e=new Date(s.getTime()+parseDuration(t.duration)*60000);
    if(e>from&&s<to)list.push({start:s,end:e,title:t.name,source:'Task'});
  }
  let calendarChecked=false;
  if(hasToken([CALENDAR_SCOPE])){
    try{
      const url=`${EVENTS_URL}?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=${encodeURIComponent(from.toISOString())}&timeMax=${encodeURIComponent(to.toISOString())}`;
      const data=await calendarRequest('GET',url,calendarToken.value);
      const taskEvents=new Set(tasks.map(t=>t.calendarEventId).filter(Boolean)); // already counted as tasks
      for(const ev of data.items||[]){
        if(ev.status==='cancelled'||ev.transparency==='transparent'||!ev.start||!ev.start.dateTime||taskEvents.has(ev.id))continue;
        if((ev.attendees||[]).some(a=>a.self&&a.responseStatus==='declined'))continue;
        list.push({start:new Date(ev.start.dateTime),end:new Date(ev.end.dateTime),title:ev.summary||'Busy',source:'Google Calendar'});
      }
      calendarChecked=true;
    }catch{}
  }
  return {list,calendarChecked};
}

// The nearest free times in working hours (9:00–18:00), at most two a day, two hours apart.
function freeSlots(busy,from,minutes,count=3){
  const out=[],perDay={};
  let t=new Date(Math.max(from.getTime(),Date.now()));
  t.setSeconds(0,0);const r=t.getMinutes()%30;if(r)t.setMinutes(t.getMinutes()+30-r);
  const limit=plusDays(t,14);
  while(t<limit&&out.length<count){
    const mins=t.getHours()*60+t.getMinutes(),key=iso(t);
    if(!WORKDAYS.includes(t.getDay())||mins+minutes>DAY_END||(perDay[key]||0)>=2){t=plusDays(startOfDay(t),1);t.setHours(9,0,0,0);continue}
    if(mins<DAY_START){t.setHours(9,0,0,0);continue}
    const end=new Date(t.getTime()+minutes*60000);
    if(!busy.some(b=>b.start<end&&b.end>t)){out.push(new Date(t));perDay[key]=(perDay[key]||0)+1;t=new Date(t.getTime()+Math.max(minutes,120)*60000);continue}
    t=new Date(t.getTime()+30*60000);
  }
  return out;
}

// ---------- Detail panel state ----------
function draftFor(r){
  if(drafts.has(r.id))return drafts.get(r.id);
  const p=r.parsed,task=findTask(r.taskId);
  // The length the customer asked for (also read again for requests saved before lengths were understood).
  const minutes=p.minutes||(durationIn(`${r.subject||''}\n${r.body}`)||{}).minutes||60;
  const d={type:p.type,taskId:task?String(task.id):'',date:p.wanted?.date||'',time:p.wanted?.time||'',
    title:`פגישה עם ${customerName(r)}`,duration:durationValue(minutes),rate:customerRate(companyFor(r),customerName(r))||'',mode:'approve',modeChosen:false,suggestion:null,reply:'',replyDirty:false,avail:null};
  // Money requests: who, which company, how much, for what, and the date.
  Object.assign(d,{customer:customerName(r),companyId:companyFor(r),amount:p.amount||'',purpose:p.purpose||'',
    payDate:(isMoney(p.type)&&p.wanted?.date)||iso(new Date()),paid:!!p.paid,category:'Other',useMeetings:false});
  // An invoice with no amount: offer the customer's meetings that weren't charged yet.
  if(p.type==='invoice'&&!d.amount){const list=unbilledMeetings(d.companyId,d.customer);if(list.length){d.useMeetings=true;d.amount=unbilledTotal(list)}}
  if(d.type==='move'&&task){if(!d.date)d.date=task.date;if(!d.time)d.time=task.time}
  if(d.type==='move'&&!d.date&&p.original?.date)d.date=p.original.date;
  if(d.type==='cancel'&&task){d.date=task.date;d.time=task.time}
  drafts.set(r.id,d);return d;
}
// The customer's meetings that already took place, have a price and weren't paid yet
// (their payment is pending, or was never added).
function unbilledMeetings(companyId,name){
  const k=rateKey(name);
  return k?tasks.filter(t=>t.companyId===companyId&&rateKey(t.customer)===k&&(linkedPayment(t)?!isPaid(linkedPayment(t)):meetingPrice(t)>0)&&t.date<=iso(new Date())):[];
}
const openAmount=t=>{const p=linkedPayment(t);return p?Number(p.amount)||0:meetingPrice(t)};
const unbilledTotal=list=>round2(list.reduce((a,t)=>a+openAmount(t),0));
const meetingMinutes=d=>{const t=findTask(d.taskId);return d.type==='new'||!t?parseDuration(d.duration):parseDuration(t.duration)};

async function checkAvailability(r){
  const d=draftFor(r),seq=++checkSeq;
  if(d.type==='cancel'||isMoney(d.type)){d.avail=null;renderAvailability(r);updateReply(r);return}
  const task=findTask(d.taskId),minutes=meetingMinutes(d);
  const start=d.date&&d.time?at(d.date,d.time):null;
  const ref=start||(d.date?at(d.date,'00:00'):null);
  const from=startOfDay(ref&&ref>new Date()?ref:new Date());
  d.avail={checking:true};renderAvailability(r);
  const {list,calendarChecked}=await busyBetween(from,plusDays(from,16),task?task.id:null);
  if(seq!==checkSeq||selectedId!==r.id)return;
  const end=start&&new Date(start.getTime()+minutes*60000);
  const conflicts=start?list.filter(b=>b.start<end&&b.end>start):[];
  const past=!!start&&start<new Date();
  // Only a day was asked for ("Wednesday, for two hours"): suggest free times on that day first.
  const dayOnly=!start&&d.date?at(d.date,'00:00'):null;
  const suggestions=freeSlots(list,start||dayOnly||new Date(),minutes,3);
  d.avail={start,minutes,conflicts,past,calendarChecked,suggestions};
  if(!d.modeChosen)d.mode=(conflicts.length||past||!start)?'suggest':'approve';
  if(!d.suggestion||d.mode==='suggest'&&!d.customSuggestion&&!suggestions.some(s=>s.getTime()===d.suggestion))d.suggestion=suggestions[0]?.getTime()||null;
  syncControls(r);renderAvailability(r);renderSuggestions(r);updateReply(r);
}

function buildReply(r,d){
  const he=hasHebrew(`${r.subject} ${r.body}`);
  const n=firstName(r),me=currentUser.firstName||currentUser.name||'';
  const start=d.date&&d.time?at(d.date,d.time):null;
  const when=start?whenText(start,he):'';
  const task=findTask(d.taskId);
  const suggesting=d.type!=='cancel'&&!isMoney(d.type)&&d.mode==='suggest';
  let body;
  if(isMoney(d.type)){
    const amount=Number(d.amount)>0?fmtMoney(d.amount):'';
    const forWhat=d.purpose.trim()?(he?` עבור ${d.purpose.trim()}`:` for ${d.purpose.trim()}`):'';
    const due=d.payDate&&d.payDate>iso(new Date())?at(d.payDate,'12:00'):null;
    const dueHe=due?`עד ${due.toLocaleDateString('he-IL',{weekday:'long'})}, ${due.getDate()}.${due.getMonth()+1}`:'בימים הקרובים';
    const dueEn=due?`by ${due.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})}`:'in the next few days';
    if(d.type==='invoice'){
      if(d.paid)body=he?`תודה, התשלום${amount?` של ${amount}`:''}${forWhat} התקבל. הקבלה תישלח אליך בהקדם.`
        :`Thank you, I've received your payment${amount?` of ${amount}`:''}${forWhat}. I'll send you the receipt shortly.`;
      else body=he?`תודה על הפנייה! החשבונית${amount?` על סך ${amount}`:''}${forWhat} תישלח אליך בהקדם.`
        :`Thanks for getting in touch! I'll send you the invoice${amount?` for ${amount}`:''}${forWhat} shortly.`;
    }else{
      if(d.paid)body=he?`העברתי את התשלום${amount?` של ${amount}`:''}${forWhat}. אשמח לאישור שהכסף התקבל.`
        :`I've transferred the payment${amount?` of ${amount}`:''}${forWhat}. Please let me know once you've received it.`;
      else body=he?`קיבלתי, אעביר את התשלום${amount?` של ${amount}`:''}${forWhat} ${dueHe}.`
        :`Got it, I'll transfer the payment${amount?` of ${amount}`:''}${forWhat} ${dueEn}.`;
    }
  }else if(d.type==='cancel'){
    const old=task?whenText(at(task.date,task.time),he):'';
    body=he?`אין בעיה, ביטלתי את הפגישה${old?` שנקבעה ל${old}`:''}. אשמח לקבוע מועד חדש מתי שנוח לך.`
      :`No problem, I've cancelled our meeting${old?` on ${old}`:''}. Let me know whenever you'd like to set a new time.`;
  }else if(suggesting){
    const others=(d.avail?.suggestions||[]).map(s=>s.getTime()).filter(s=>s!==d.suggestion).slice(0,2);
    const options=[d.suggestion,...others].filter(Boolean).map(s=>whenText(new Date(s),he));
    if(!options.length)body=he?'לצערי המועד הזה לא מתאים לי. מתי עוד נוח לך?':"Unfortunately that time doesn't work for me. What other times would suit you?";
    else if(he)body=`${when?`לצערי ${when} לא מתאים לי. `:'תודה על הפנייה! '}האם ${options[0]} יתאים לך?${options.length>1?`\nאפשרויות נוספות: ${options.slice(1).join(' / ')}.`:''}`;
    else body=`${when?`Unfortunately ${when} doesn't work for me. Would ${options[0]} work for you instead?`:`Thanks for getting in touch. Would ${options[0]} work for you?`}${options.length>1?`\nOther options: ${options.slice(1).join(' or ')}.`:''}`;
  }else if(d.type==='move'){
    body=he?`אין בעיה, העברתי את הפגישה ל${when}.`:`No problem, I've moved our meeting to ${when}.`;
  }else{
    body=he?`${when} מתאים לי, קבעתי לנו את הפגישה.`:`${when} works for me, so I've booked our meeting.`;
  }
  const hi=he?`היי${n?' '+n:''},`:`Hi${n?' '+n:''},`;
  const bye=he?(d.type==='cancel'||suggesting||isMoney(d.type)?'תודה,':'נתראה,'):(d.type==='cancel'||suggesting||isMoney(d.type)?'Best,':'See you then,');
  return `${hi}\n\n${body}\n\n${bye}${me?'\n'+me:''}`;
}
function updateReply(r){
  const d=draftFor(r),box=$('#rqReply');if(!box)return;
  if(!d.replyDirty){d.reply=buildReply(r,d);box.value=d.reply}
  $('#rqRewrite').hidden=!d.replyDirty;
}

// ---------- Rendering ----------
const TYPE_LABEL={new:'פגישה חדשה',move:'שינוי תאריך או שעה',cancel:'ביטול פגישה',invoice:'חשבונית / חיוב לקוח',transfer:'בקשה להעברת כסף'};
const TYPE_SHORT={new:'פגישה חדשה',move:'שינוי',cancel:'ביטול',invoice:'חשבונית',transfer:'העברת כסף'};
// "חיוב של ₪500 ל-Toshiba (ממתין)" — what a money request recorded.
function moneyResultText(x){
  const who=toName(x.customer||'');
  if(x.action==='invoiced')return `נרשם חיוב של ${fmtMoney(x.amount)} ${who} (${x.paid?'שולם':'ממתין לתשלום'})${x.meetings?` · כולל ${plural(x.meetings,'פגישה אחת','פגישות')}`:''}`;
  return `נרשמה העברה של ${fmtMoney(x.amount)} ${who} (${x.paid?'הועבר':'ממתין להעברה'})`;
}

function summary(r){
  if(r.status==='dismissed')return 'נדחתה';
  if(r.status==='done'&&r.result&&(r.result.action==='invoiced'||r.result.action==='transferred'))return `${r.result.action==='invoiced'?'חשבונית':'העברה'} · ${fmtMoney(r.result.amount)}${r.result.paid?' · שולם':''}`;
  if(r.status==='done'){const x=r.result||{};return {booked:'נקבעה',moved:'הוזזה',cancelled:'בוטלה',suggested:'הוצע מועד אחר'}[x.action]+(x.action==='suggested'?(x.suggestion?` · ${shortWhen(iso(new Date(x.suggestion)),timeOf(new Date(x.suggestion)))}`:''):x.date&&x.action!=='cancelled'?` · ${shortWhen(x.date,x.time)}`:'')}
  if(isMoney(r.parsed.type)){const p=r.parsed;return `${TYPE_SHORT[p.type]}${p.amount?` · ${fmtMoney(p.amount)}`:''}${p.paid?' · שולם':''}${p.purpose?` · ${p.purpose}`:''}`}
  const p=r.parsed,t=findTask(r.taskId),w=p.type==='cancel'?(t?{date:t.date,time:t.time}:p.original):p.wanted;
  return `${TYPE_SHORT[p.type]}${w&&w.date?` · ${shortWhen(w.date,w.time)}`:w&&w.time?` · ${w.time}`:''}${p.type!=='cancel'&&p.minutes?` · ${durationHe(`${p.minutes}m`)}`:''}`;
}

function renderList(){
  const filter=$('#requestTabs .tab.active')?.dataset.filter||'open';
  const picked=pickedCustomer(),shown=requests.filter(r=>(filter==='open'?r.status==='open':r.status!=='open')&&(!picked||isFrom(r,picked)));
  $('#requestList').innerHTML=shown.length?shown.map(r=>`<button type="button" class="request-card ${r.id===selectedId&&!pasting?'active':''}" data-id="${esc(r.id)}"><div class="request-avatar">${esc(initials(r))}</div><div><strong>${esc(displayName(r))}${(m=>m?` <span class="known-tag">לקוח${companies.length>1?` · ${esc(m.company.name)}`:''}</span>`:'')(customerFor(r))}</strong><p><span class="type-chip ${r.status==='open'?r.parsed.type:'done'}">${r.source==='email'?'מייל':'הודעה'}</span>${esc(summary(r))}</p></div><time>${esc(timeAgo(r.receivedAt))}</time></button>`).join('')
    :`<div class="request-empty">${picked?(filter==='open'?`אין בקשות פתוחות של ${esc(picked.name)}.<br>לחצו על <b>בדיקת מיילים</b> כדי לחפש רק במיילים שלו.`:`עדיין לא טופלו בקשות של ${esc(picked.name)}.`):filter==='open'?'אין בקשות פתוחות.<br>לחצו על <b>בדיקת מיילים</b> כדי לחפש בקשות חדשות, או על <b>הדבקת הודעה</b> עבור WhatsApp או SMS.':'עדיין לא טופלו בקשות.'}</div>`;
  const open=requests.filter(r=>r.status==='open').length,badge=$('#requestBadge');
  badge.textContent=open;badge.hidden=!open;
}

function renderDetail(){
  const box=$('#requestDetail');
  if(pasting){renderPasteForm();return}
  const r=requests.find(x=>x.id===selectedId);
  if(!r){box.innerHTML=`<div class="request-placeholder"><strong>בקשות מלקוחות</strong><p><b>בדיקת מיילים</b> מחפשת ב-Gmail שלך, ב-${SEARCH_DAYS} הימים האחרונים, לקוחות שמבקשים לקבוע, להזיז או לבטל פגישה, לקבל חשבונית או העברת כסף.<br>בחרו בקשה כדי לבדוק את השעה ולהשיב. שום דבר לא משתנה ושום דבר לא נשלח עד שלוחצים על כפתור.</p></div>`;return}
  const head=`<div class="panel-heading"><div><p class="eyebrow">${r.source==='email'?'מייל':'הודעה שהודבקה'} · ${esc(new Date(r.receivedAt).toLocaleString('he-IL',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}))}</p><h2 dir="auto">${esc(r.subject||`הודעה מ${displayName(r)}`)}</h2></div><span class="status-chip neutral" id="rqChip"></span></div>`;
  const message=`<div class="message-box"><div class="message-from"><strong dir="auto">${esc(displayName(r))}</strong>${r.from.email?` <bdi>&lt;${esc(r.from.email)}&gt;</bdi>`:''}</div><p dir="auto">${esc(r.body)}</p></div>`;

  if(r.status!=='open'){
    const x=r.result||{};
    const what=r.status==='dismissed'?'נדחתה. שום דבר לא שונה ולא נשלח.'
      :x.action==='invoiced'||x.action==='transferred'?`${moneyResultText(x)} · התשובה ${x.sentBy==='email'?'נשלחה במייל':'הועתקה'} ${timeAgo(x.at)}.`
      :`${x.action==='suggested'?`הוצע ${x.suggestion?whenText(new Date(x.suggestion),true):'מועד אחר'}`:x.action==='cancelled'?'הפגישה בוטלה':`הפגישה ${x.action==='booked'?'נקבעה':'הוזזה'} ל${whenText(at(x.date,x.time),true)}`} · התשובה ${x.sentBy==='email'?'נשלחה במייל':'הועתקה'} ${timeAgo(x.at)}.${x.calendarError?` יומן Google לא עודכן: ${x.calendarError}.`:''}`;
    box.innerHTML=head+`<div class="request-detail">${message}<div class="result-card">${esc(what)}</div>${x.reply?`<label>התשובה שלך</label><div class="reply-preview" dir="auto">${esc(x.reply)}</div>`:''}<div class="request-actions">${r.source!=='email'&&x.reply?`<a class="secondary-button" href="https://wa.me/?text=${encodeURIComponent(x.reply)}" target="_blank" rel="noopener">פתיחה ב-WhatsApp</a>`:''}<button type="button" class="secondary-button" data-action="reopen">פתיחה מחדש</button></div></div>`;
    $('#rqChip').textContent=r.status==='dismissed'?'נדחתה':'טופלה';
    return;
  }

  const d=draftFor(r);
  const options=tasks.filter(t=>!t.done&&(t.date>=iso(addDays(-1))||String(t.id)===d.taskId)).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))
    .map(t=>`<option value="${t.id}" ${String(t.id)===d.taskId?'selected':''}>${esc(t.name)} · ${esc(shortWhen(t.date,t.time))}</option>`).join('');
  box.innerHTML=head+`<div class="request-detail">${message}
    <div class="form-row"><label>בקשה<select id="rqType">${Object.entries(TYPE_LABEL).map(([k,v])=>`<option value="${k}" ${k===d.type?'selected':''}>${v}</option>`).join('')}</select></label>
      <label id="rqTaskField">פגישה<select id="rqTask"><option value="">${d.type==='move'?'לא במשימות שלי (להוסיף כחדשה)':'לא במשימות שלי'}</option>${options}</select></label></div>
    <div id="rqMoney">
      <div class="form-row"><label><span id="rqWhoLabel">לקוח</span><input id="rqCustomer" list="rqCustomers" value="${esc(d.customer)}" autocomplete="off"></label><label>חברה<select id="rqCompany">${companies.map(c=>`<option value="${c.id}" ${c.id===d.companyId?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label></div>
      <datalist id="rqCustomers">${customersOf(d.companyId).map(c=>`<option value="${esc(c.name)}">`).join('')}</datalist>
      <div class="form-row"><label>סכום (${currencySymbols[currency]})<input id="rqAmount" type="number" min="0" step="any" value="${esc(d.amount)}" placeholder="0"></label><label><span id="rqPayDateLabel">תאריך</span><input type="date" id="rqPayDate" value="${esc(d.payDate)}"></label></div>
      <label>עבור<input id="rqPurpose" value="${esc(d.purpose)}" placeholder="למשל: ייעוץ לחודש נובמבר" dir="auto"></label>
      <div id="rqMeetingsHint"></div>
      <div class="reply-mode" id="rqPaidRow" role="radiogroup" aria-label="סטטוס"><label><input type="radio" name="rqPaid" value="no"> <span id="rqPendingText"></span></label><label><input type="radio" name="rqPaid" value="yes"> <span id="rqPaidText"></span></label></div>
      <label id="rqCategoryField">קטגוריה<select id="rqCategory">${Object.entries(CATEGORY_HE).map(([k,v])=>`<option value="${k}" ${k===d.category?'selected':''}>${v}</option>`).join('')}</select></label>
    </div>
    <div class="form-row" id="rqNewFields"><label>כותרת<input id="rqTitle" value="${esc(d.title)}"></label><label>משך<input id="rqDuration" value="${esc(d.duration)}" placeholder="1ש"></label><label>תעריף לשעה<input id="rqRate" type="number" min="0" step="any" value="${esc(d.rate)}" placeholder="ללא חיוב"></label></div>
    <div class="form-row" id="rqTimeRow"><label><span id="rqDateLabel">תאריך</span><input type="date" id="rqDate" value="${esc(d.date)}"></label><label>שעה<input type="time" id="rqTime" value="${esc(d.time)}"></label></div>
    <div id="rqAvailability"></div>
    <div class="reply-mode" id="rqModeRow" role="radiogroup" aria-label="תשובה"><label><input type="radio" name="rqMode" value="approve"> לאשר את המועד</label><label><input type="radio" name="rqMode" value="suggest"> להציע מועד אחר</label></div>
    <div class="suggest-box" id="rqSuggestions"></div>
    <label>התשובה שלך <button type="button" class="link-button" id="rqRewrite" hidden>לכתוב אותה מחדש</button><textarea id="rqReply" dir="auto" rows="6"></textarea></label>
    <p class="request-note" id="rqNote"></p>
    <div class="request-actions"><button type="button" class="secondary-button" data-action="dismiss">דחייה</button><button type="button" class="primary-button" id="rqSend" data-action="send"></button></div>
  </div>`;
  syncControls(r);renderAvailability(r);renderSuggestions(r);updateReply(r);
  checkAvailability(r); // always fresh: tasks or the calendar may have changed (an older check still running is ignored)
}

// Shows the fields that fit the request type and labels the main button.
function syncControls(r){
  const d=draftFor(r);if(!$('#rqSend'))return;
  const cancel=d.type==='cancel',isNew=d.type==='new',money=isMoney(d.type);
  $('#rqMoney').hidden=!money;
  if(money){
    for(const id of ['#rqTaskField','#rqNewFields','#rqTimeRow','#rqModeRow','#rqSuggestions'])$(id).hidden=true;
    const inv=d.type==='invoice';
    $('#rqWhoLabel').textContent=inv?'לקוח':'למי להעביר';
    $('#rqPayDateLabel').textContent=inv?'תאריך החיוב':'להעביר עד';
    $('#rqPendingText').textContent=inv?'ממתין לתשלום':'להעביר (ממתין)';
    $('#rqPaidText').textContent=inv?'הלקוח כבר שילם':'כבר העברתי';
    $('#rqCategoryField').hidden=inv;
    for(const radio of $$('input[name="rqPaid"]'))radio.checked=(radio.value==='yes')===d.paid;
    $('#rqAmount').disabled=inv&&d.useMeetings;
    renderMeetingsHint(r);
    const via=r.source==='email'?'שליחת תשובה':'העתקת התשובה';
    $('#rqSend').textContent=r.applied?via:`${inv?'רישום החיוב':d.paid?'רישום ההעברה':'רישום ההעברה כממתינה'} ו${via}`;
    $('#rqNote').textContent=r.lastError||'';$('#rqNote').classList.remove('warning');
    return;
  }
  $('#rqTaskField').hidden=isNew;
  $('#rqNewFields').hidden=!(isNew||(d.type==='move'&&!d.taskId));
  $('#rqTimeRow').hidden=cancel;
  $('#rqDateLabel').textContent=d.type==='move'?'תאריך חדש':'תאריך';
  $('#rqModeRow').hidden=cancel;
  $('#rqSuggestions').hidden=cancel||d.mode!=='suggest';
  for(const radio of $$('input[name="rqMode"]'))radio.checked=radio.value===d.mode;
  const via=r.source==='email'?'שליחת תשובה':'העתקת התשובה';
  const label=cancel?`ביטול הפגישה ו${via}`:d.mode==='suggest'?`הצעת המועד ו${via}`:isNew||!d.taskId?`קביעת הפגישה ו${via}`:`הזזת הפגישה ו${via}`;
  $('#rqSend').textContent=r.applied&&!cancel&&d.mode!=='suggest'?via:label;
  const a=d.avail;
  $('#rqNote').textContent=r.lastError||(d.mode==='approve'&&!cancel&&a&&a.conflicts&&a.conflicts.length?'המועד הזה תפוס. אישור שלו ייצור כפל פגישות.':'');
  $('#rqNote').classList.toggle('warning',!r.lastError);
}

// For an invoice: the customer's meetings that weren't charged yet, to include in it.
function renderMeetingsHint(r){
  const d=draftFor(r),box=$('#rqMeetingsHint');if(!box)return;
  const list=d.type==='invoice'?unbilledMeetings(d.companyId,d.customer):[];
  if(!list.length){box.innerHTML='';d.useMeetings=false;return}
  box.innerHTML=`<label class="check-row"><input type="checkbox" id="rqUseMeetings" ${d.useMeetings?'checked':''}> לחייב על ${plural(list.length,'הפגישה שטרם שולמה','פגישות שטרם שולמו')} (${fmtMoney(unbilledTotal(list))})<small>${list.map(t=>`${esc(t.name)} · ${esc(shortWhen(t.date,t.time))} · ${fmtMoney(openAmount(t))}`).join('<br>')}</small></label>`;
}

function renderAvailability(r){
  const d=draftFor(r),box=$('#rqAvailability'),chip=$('#rqChip');if(!box)return;
  const card=(kind,title,small,extra='')=>`<div class="conflict-card ${kind}"><div class="conflict-icon"><svg viewBox="0 0 24 24">${kind==='taken'?'<path d="M6 6l12 12M18 6L6 18"/>':kind==='free'?'<path d="M5 12l4 4L19 6"/>':'<circle cx="12" cy="12" r="8"/><path d="M12 8v4l2 2"/>'}</svg></div><div><strong>${title}</strong><small>${small}</small>${extra}</div></div>`;
  const setChip=(cls,text)=>{chip.className=`status-chip ${cls}`;chip.textContent=text};
  if(isMoney(d.type)){
    const inv=d.type==='invoice',amount=Number(d.amount)>0?fmtMoney(d.amount):'';
    const company=companyById(d.companyId);
    chip.className=`status-chip ${inv?'free':'neutral'}`;chip.textContent=inv?'חשבונית':'העברת כסף';
    if(!amount){box.innerHTML=card('neutral','לא נמצא סכום בהודעה','הזינו את הסכום למטה.');return}
    const title=inv?`יירשם חיוב של ${amount} ${esc(toName(d.customer||'לקוח'))}`:`תירשם הוצאה של ${amount} ${esc(toName(d.customer||''))}`;
    const small=[company&&companies.length>1?esc(company.name):'',inv?(d.paid?'שולם':'ממתין לתשלום'):(d.paid?'הועבר':'ממתין להעברה'),d.purpose.trim()?`עבור ${esc(d.purpose.trim())}`:'',inv&&d.useMeetings?'כולל הפגישות שטרם שולמו':''].filter(Boolean).join(' · ');
    box.innerHTML=card(inv?'free':'neutral',title,small+' · יופיע בלשונית תשלומים.');
    return;
  }
  if(d.type==='cancel'){
    const t=findTask(d.taskId);
    box.innerHTML=card('neutral',t?`מבטל את „${esc(t.name)}”`:'לא נמצאה משימה מתאימה',t?esc(shortWhen(t.date,t.time))+(t.calendarEventId?' · יימחק גם מיומן Google':''):'בחרו את הפגישה למעלה, או פשוט שלחו תשובה.');
    setChip('taken-soft','ביטול');return;
  }
  const a=d.avail;
  if(!a||a.checking){box.innerHTML=card('neutral','בודק את הלו״ז שלך…','');setChip('neutral','בודק');return}
  const calNote=a.calendarChecked?'נבדקו המשימות שלך ויומן Google.':'נבדקו רק המשימות שלך.';
  const calButton=a.calendarChecked?'':' <button type="button" class="link-button" data-action="check-calendar">לבדוק גם ביומן Google</button>';
  if(!a.start){box.innerHTML=card('neutral',d.date?`ביקשו את ${esc(at(d.date,'12:00').toLocaleDateString('he-IL',{weekday:'long',day:'numeric',month:'numeric'}))}, בלי שעה`:'לא נמצאה שעה בהודעה',`${d.date?'בחרו שעה, או הציעו אחד מהמועדים הפנויים למטה.':'בחרו את התאריך והשעה שהלקוח ביקש, או הציעו מועד.'} משך הפגישה: ${esc(durationHe(d.duration))}.`);setChip('neutral','אין שעה');return}
  if(a.past){box.innerHTML=card('taken','המועד הזה כבר עבר',esc(whenText(a.start,true)));setChip('taken','עבר');return}
  if(!a.conflicts.length){box.innerHTML=card('free','המועד פנוי',`${esc(whenText(a.start,true))}. ${calNote}${calButton}`);setChip('free','פנוי');return}
  const list=`<ul class="conflict-list">${a.conflicts.map(c=>`<li>${esc(c.title)} · ${timeOf(c.start)}–${timeOf(c.end)} <em>(${c.source==='Task'?'משימה':'יומן Google'})</em></li>`).join('')}</ul>`;
  box.innerHTML=card('taken','המועד תפוס',`${esc(whenText(a.start,true))}. ${calNote}${calButton}`,list);setChip('taken','תפוס');
}

function renderSuggestions(r){
  const d=draftFor(r),box=$('#rqSuggestions');if(!box)return;
  const slots=d.avail?.suggestions||[];
  const custom=d.customSuggestion&&d.suggestion?localDateTime(new Date(d.suggestion)).slice(0,16):'';
  box.innerHTML=(slots.length?'<span class="suggest-label">מועדים פנויים:</span>':'<span class="suggest-label">לא נמצאו מועדים פנויים בשבועיים הקרובים.</span>')
    +slots.map(s=>`<button type="button" class="slot-chip ${s.getTime()===d.suggestion&&!d.customSuggestion?'active':''}" data-slot="${s.getTime()}">${esc(s.toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'short'}))} · ${timeOf(s)}</button>`).join('')
    +`<label class="custom-slot">או<input type="datetime-local" id="rqCustomSlot" value="${custom}" step="900"></label>`;
}

function renderPasteForm(){
  const names=[...new Set(payments.filter(p=>!isExpense(p)).map(p=>p.customer))];
  $('#requestDetail').innerHTML=`<div class="panel-heading"><div><p class="eyebrow">WhatsApp, SMS או כל דבר אחר</p><h2>הדבקת הודעה</h2></div></div>
    <form class="request-detail" id="pasteForm"><label>שם הלקוח<input id="pasteName" list="pasteNames" required placeholder="מי שלח את ההודעה?" autocomplete="off"></label><datalist id="pasteNames">${names.map(n=>`<option value="${esc(n)}">`).join('')}</datalist>
    <label>הודעה<textarea id="pasteText" required dir="auto" rows="6" placeholder="למשל: היי, אפשר להזיז את הפגישה של מחר ליום חמישי ב-11:00?"></textarea></label>
    <div class="request-actions"><button type="button" class="secondary-button" data-action="paste-cancel">ביטול</button><button type="submit" class="primary-button">בדיקת ההודעה</button></div></form>`;
  $('#pasteName').focus();
}

function render(){
  if(!ensureLoaded())return;
  const filter=$('#requestTabs .tab.active')?.dataset.filter||'open';
  renderCustomerPicker();
  const visible=requests.filter(r=>(filter==='open'?r.status==='open':r.status!=='open')&&inFilter(r));
  if(!pasting&&!visible.some(r=>r.id===selectedId))selectedId=visible[0]?.id||null;
  renderList();renderDetail();
}

// ---------- Actions ----------
// Money requests: record the charge (income) or the transfer (expense) in Payments, then reply.
async function respondMoney(r,d){
  const inv=d.type==='invoice',name=d.customer.trim(),amount=round2(Number(d.amount)||0);
  if(!name){showToast(inv?'הזינו את שם הלקוח':'הזינו למי להעביר');return}
  if(!(amount>0)){showToast('הזינו סכום');return}
  if(!d.reply.trim()){showToast('כתבו קודם תשובה');return}
  const tokenPromise=r.source==='email'?getGoogleToken([GMAIL_SEND_SCOPE]):Promise.resolve(null);
  let copied=false;
  if(r.source!=='email'){try{await navigator.clipboard.writeText(d.reply);copied=true}catch{}}
  const button=$('#rqSend');button.disabled=true;r.lastError='';
  let token;
  try{token=await tokenPromise}
  catch(err){r.lastError=`שום דבר לא נרשם ולא נשלח: ${err.message}.`;button.disabled=false;syncControls(r);return}

  // 1. Payments (only once, even if sending the reply has to be tried again)
  if(!r.applied){
    const status=d.paid?'Paid':'Pending';
    // Already paid / transferred: dated today. Otherwise the date asked for (the due date).
    const date=d.paid&&!inv?iso(new Date()):d.payDate||iso(new Date());
    const note=[d.purpose.trim(),`מבקשה של ${displayName(r)}`].filter(Boolean).join(' · ');
    const description=[r.subject&&`נושא: ${r.subject}`,(r.body||'').trim()].filter(Boolean).join('\n\n');
    const created=[];let meetings=0;
    if(inv){
      const known=ensureCustomer(d.companyId,name,{email:r.from.email||''});
      if(known&&!known.email&&r.from.email&&rateKey(name)===rateKey(customerName(r))){known.email=r.from.email;saveCompanies()}
      // Each meeting gets its own charge, linked to it, so it shows as charged everywhere.
      if(d.useMeetings)for(const t of unbilledMeetings(d.companyId,name)){const p=linkedPayment(t)||chargeMeeting(t,true);if(p){p.status=status;created.push(p);meetings++}}
      const rest=round2(amount-created.reduce((a,p)=>a+p.amount,0));
      if(rest>0){const p={id:newId(),createdAt:Date.now(),due:date,type:'income',category:'',customer:name,amount:rest,date,status,note,description,companyId:d.companyId};payments.unshift(p);created.push(p)}
    }else{
      const p={id:newId(),createdAt:Date.now(),due:d.payDate||date,type:'expense',category:d.category||'Other',customer:name,amount,date,status,note,description,companyId:d.companyId};
      payments.unshift(p);created.push(p);
      updateTransferTask(r,d,p.id);
    }
    r.applied={type:d.type,paymentIds:created.map(p=>p.id),amount:round2(created.reduce((a,p)=>a+p.amount,0)),meetings,at:Date.now()};
    saveTasks();savePayments();saveRequests();renderAll();
  }

  // 2. The reply
  try{
    if(r.source==='email')await sendEmailReply(r,d.reply,token);
    else if(!copied)throw new Error('הדפדפן לא איפשר העתקה. סמנו את התשובה והעתיקו אותה בעצמכם');
  }catch(err){
    r.lastError=`${inv?'החיוב נרשם':'ההעברה נרשמה'}, אבל התשובה לא ${r.source==='email'?'נשלחה':'הועתקה'}: ${err.message}. לחצו על הכפתור כדי לנסות שוב.`;
    saveRequests();button.disabled=false;syncControls(r);return;
  }
  r.status='done';r.lastError='';
  r.result={action:inv?'invoiced':'transferred',amount:r.applied.amount,customer:name,paid:d.paid,meetings:r.applied.meetings,reply:d.reply,sentBy:r.source==='email'?'email':'copied',at:Date.now()};
  saveRequests();drafts.delete(r.id);
  const done=moneyResultText(r.result);
  showToast(r.source==='email'?`${done} והתשובה נשלחה`:`${done}. התשובה הועתקה, הדביקו אותה ב-WhatsApp`,4500);
  render();
}

async function respond(r){
  const d0=draftFor(r);if(isMoney(d0.type))return respondMoney(r,d0);
  const d=draftFor(r),cancel=d.type==='cancel',approve=cancel||d.mode==='approve';
  if(!cancel&&approve&&!(d.date&&d.time)){showToast('בחרו קודם תאריך ושעה');return}
  if(!cancel&&!approve&&!d.suggestion&&!d.replyDirty){showToast('בחרו קודם מועד להציע');return}
  if(!d.reply.trim()){showToast('כתבו קודם תשובה');return}
  let task=findTask(d.taskId);
  const apply=approve&&!r.applied;
  if(apply&&cancel&&task&&!confirm(`לבטל את „${task.name}” ב${shortWhen(task.date,task.time)}?\n\nהמשימה${task.calendarEventId?', האירוע שלה ביומן Google':''} וכל תשלום ממתין עליה יימחקו.`))return;

  // Ask Google now, while the click lets it open its window.
  const syncCalendar=localStorage.getItem('orbitCalendarSync')!=='off';
  const needCalendar=apply&&(cancel?!!task?.calendarEventId:!!(task?.calendarEventId||syncCalendar));
  const scopes=[...(r.source==='email'?[GMAIL_SEND_SCOPE]:[]),...(needCalendar?[CALENDAR_SCOPE]:[])];
  const tokenPromise=scopes.length?getGoogleToken(scopes):Promise.resolve(null);
  let copied=false;
  if(r.source!=='email'){try{await navigator.clipboard.writeText(d.reply);copied=true}catch{}}

  const button=$('#rqSend');button.disabled=true;r.lastError='';
  let token;
  try{token=await tokenPromise}
  catch(err){r.lastError=`שום דבר לא שונה ולא נשלח: ${err.message}.`;button.disabled=false;syncControls(r);return}

  // 1. Your schedule (only once, even if sending the reply has to be tried again)
  let calendarWork=null;
  if(apply){
    if(cancel){
      if(task){tasks.splice(tasks.indexOf(task),1);removePendingCharge(task);if(task.calendarEventId)calendarWork=deleteCalendarEvent(task.calendarEventId,Promise.resolve(token))}
    }else{
      if(!task){
        task={id:Date.now(),createdAt:Date.now(),name:d.title.trim()||`פגישה עם ${customerName(r)}`,duration:d.duration.trim()||'1ש',date:d.date,time:d.time,priority:'Medium',due:d.date,
          notes:`ביקש/ה: ${displayName(r)}${r.from.email?` (${r.from.email})`:''}`,done:false,companyId:companyFor(r),
          customer:customerName(r),rate:null};
        // The sender joins the company's customers, with their email so their next email is recognised.
        const known=ensureCustomer(task.companyId,task.customer,{email:r.from.email||''});
        if(known&&!known.email&&r.from.email){known.email=r.from.email;saveCompanies()}
        // The customer's hourly rate: saved for the customer if they had none, otherwise kept for this meeting.
        const rate=Number(d.rate)||0,saved=customerRate(task.companyId,task.customer);
        if(rate&&!saved)setCustomerRate(task.companyId,task.customer,rate);else if(rate&&rate!==saved)task.rate=rate;
        tasks.unshift(task);chargeMeeting(task,true);
      }else{
        if(task.due===task.date)task.due=d.date;
        task.date=d.date;task.time=d.time;syncTaskPayment(task,true);
      }
      if(task.calendarEventId||syncCalendar){const t=task;calendarWork=syncTaskToCalendar(t,Promise.resolve(token)).then(ev=>{t.calendarEventId=ev.id;t.calendarLink=ev.htmlLink;saveTasks();renderTasks()})}
    }
    r.applied={type:d.type,taskId:task?task.id:null,date:d.date,time:d.time,at:Date.now()};
    saveTasks();savePayments();saveRequests();renderAll();
  }
  let calendarError='';
  if(calendarWork)try{await calendarWork}catch(err){calendarError=err.message}

  // 2. The reply
  try{
    if(r.source==='email')await sendEmailReply(r,d.reply,token);
    else if(!copied)throw new Error('הדפדפן לא איפשר העתקה. סמנו את התשובה והעתיקו אותה בעצמכם');
  }catch(err){
    r.lastError=apply?`הלו״ז עודכן, אבל התשובה לא ${r.source==='email'?'נשלחה':'הועתקה'}: ${err.message}. לחצו על הכפתור כדי לנסות שוב.`:`התשובה לא ${r.source==='email'?'נשלחה':'הועתקה'}: ${err.message}.`;
    saveRequests();button.disabled=false;syncControls(r);return;
  }

  const action=!approve?'suggested':cancel?'cancelled':(r.applied.type==='new'||!d.taskId)?'booked':'moved';
  r.status='done';r.lastError='';
  r.result={action,date:d.date,time:d.time,suggestion:approve?null:d.suggestion,reply:d.reply,sentBy:r.source==='email'?'email':'copied',at:Date.now(),calendarError};
  saveRequests();drafts.delete(r.id);
  const done={booked:'הפגישה נקבעה',moved:'הפגישה הוזזה',cancelled:'הפגישה בוטלה',suggested:'הוצע מועד אחר'}[action];
  showToast(r.source==='email'?`${done} והתשובה נשלחה`:`${done}. התשובה הועתקה, הדביקו אותה ב-WhatsApp`,4000);
  render();
}

// ---------- A task for each request to transfer money ----------
// Made as soon as the request arrives, so the payment shows up in Tasks with its due date.
// It has no customer, so it's never priced as a meeting.
function transferTaskFields(r,d){
  const p=r.parsed,payee=(d?d.customer:customerName(r))||displayName(r)||'';
  const amount=Number(d?d.amount:p.amount)||0,purpose=((d?d.purpose:p.purpose)||'').trim();
  const date=(d?d.payDate:p.wanted?.date)||iso(new Date());
  const soon=date<=iso(addDays(2));
  const message=(r.body||'').trim();
  return {name:`העברת ${amount?fmtMoney(amount)+' ':'כסף '}${toName(payee)}${purpose?` עבור ${purpose}`:''}`,
    date,due:date,time:'09:00',duration:'15m',priority:soon?'High':'Medium',companyId:d?d.companyId:companyFor(r),
    notes:`בקשה מ${displayName(r)}${r.source==='email'?' (מייל)':''}`,
    description:[r.subject&&`נושא: ${r.subject}`,message].filter(Boolean).join('\n\n')};
}
function transferTask(r){return r.autoTaskId?tasks.find(t=>t.id===r.autoTaskId)||null:null}
// Adds the task (once) for a new transfer request. Returns it, or null.
function addTransferTask(r){
  if(r.parsed.type!=='transfer'||r.status!=='open'||transferTask(r))return null;
  const t={id:newId(),createdAt:Date.now(),...transferTaskFields(r),customer:'',rate:null,done:false,requestId:r.id};
  tasks.unshift(t);r.autoTaskId=t.id;
  return t;
}
// Recording the transfer: the task gets the edited details, and is done if the money was already sent.
function updateTransferTask(r,d,paymentId){
  let t=transferTask(r);
  if(!t){t={id:newId(),createdAt:Date.now(),customer:'',rate:null,done:false,requestId:r.id};tasks.unshift(t);r.autoTaskId=t.id}
  Object.assign(t,transferTaskFields(r,d),{done:!!d.paid,paymentId:undefined,transferPaymentId:paymentId||null});
}

function dismiss(r){
  // A transfer task that wasn't done yet goes away with the request.
  const t=transferTask(r),removed=t&&!t.done;
  if(removed){tasks=tasks.filter(x=>x!==t);delete r.autoTaskId;saveTasks();renderTasks()}
  r.status='dismissed';r.result={action:'dismissed',at:Date.now()};saveRequests();drafts.delete(r.id);render();
  showToast(removed?'הבקשה נדחתה והמשימה שלה הוסרה':'הבקשה נדחתה');
}
function reopen(r){r.status='open';delete r.result;if(addTransferTask(r)){saveTasks();renderTasks()}saveRequests();$$('#requestTabs .tab').forEach(t=>t.classList.toggle('active',t.dataset.filter==='open'));selectedId=r.id;render()}

function addPasted(name,text){
  const {request}=buildRequest({id:'p-'+Date.now(),source:'paste',from:{name,email:''},subject:'',body:text,receivedAt:Date.now()});
  requests.unshift(request);
  const t=addTransferTask(request);if(t){saveTasks();renderTasks()}
  saveRequests();
  pasting=false;selectedId=request.id;
  if(!inFilter(request))customerFilter=''; // so the new message is on screen
  $$('#requestTabs .tab').forEach(t=>t.classList.toggle('active',t.dataset.filter==='open'));
  render();
  if(t)showToast(`נוספה משימה: ${t.name}`,4000);
}

// ---------- Events ----------
// A money field changed: update the summary card, the meetings option and the reply.
function refreshMoney(r){syncControls(r);renderAvailability(r);updateReply(r)}
let recheckTimer;
const recheckSoon=r=>{clearTimeout(recheckTimer);recheckTimer=setTimeout(()=>checkAvailability(r),350)};
const current=()=>requests.find(x=>x.id===selectedId);

$('#checkEmail').addEventListener('click',checkEmail);
$('#requestCustomer').addEventListener('change',e=>{customerFilter=e.target.value;pasting=false;setStatus('');render()});
$('#pasteRequest').addEventListener('click',()=>{pasting=true;renderList();renderDetail()});
$('#requestList').addEventListener('click',e=>{const card=e.target.closest('.request-card');if(!card)return;pasting=false;selectedId=card.dataset.id;renderList();renderDetail()});

const detail=$('#requestDetail');
detail.addEventListener('submit',e=>{
  if(e.target.id!=='pasteForm')return;e.preventDefault();
  const name=$('#pasteName').value.trim(),text=$('#pasteText').value.trim();
  if(!name||!text){showToast('הזינו שם והודעה');return}
  addPasted(name,text);
});
detail.addEventListener('click',e=>{
  const action=e.target.closest('[data-action]')?.dataset.action,slot=e.target.closest('[data-slot]');
  if(action==='paste-cancel'){pasting=false;render();return}
  const r=current();if(!r)return;
  const d=r.status==='open'?draftFor(r):null;
  if(slot&&d){d.suggestion=Number(slot.dataset.slot);d.customSuggestion=false;d.mode='suggest';d.modeChosen=true;syncControls(r);renderSuggestions(r);updateReply(r);return}
  if(e.target.id==='rqRewrite'&&d){d.replyDirty=false;updateReply(r);return}
  if(action==='send')respond(r);
  else if(action==='dismiss')dismiss(r);
  else if(action==='reopen')reopen(r);
  else if(action==='check-calendar')getCalendarToken().then(()=>checkAvailability(r)).catch(err=>showToast(`יומן Google לא נבדק: ${err.message}`,5000));
});
detail.addEventListener('change',e=>{
  const r=current();if(!r||r.status!=='open')return;const d=draftFor(r),id=e.target.id;
  if(id==='rqType'){
    d.type=e.target.value;d.modeChosen=false;d.replyDirty=false;
    const t=findTask(d.taskId);
    if(d.type==='cancel'&&t){d.date=t.date;d.time=t.time}
    renderDetail();return;
  }
  if(id==='rqCompany'){d.companyId=e.target.value;$('#rqCustomers').innerHTML=customersOf(d.companyId).map(c=>`<option value="${esc(c.name)}">`).join('');refreshMoney(r);return}
  if(id==='rqCategory'){d.category=e.target.value;return}
  if(e.target.name==='rqPaid'){d.paid=e.target.value==='yes';refreshMoney(r);return}
  if(id==='rqUseMeetings'){d.useMeetings=e.target.checked;if(d.useMeetings)d.amount=unbilledTotal(unbilledMeetings(d.companyId,d.customer));$('#rqAmount').value=d.amount;refreshMoney(r);return}
  if(id==='rqTask'){
    d.taskId=e.target.value;const t=findTask(d.taskId);
    if(t&&(d.type==='cancel'||!d.date)){d.date=t.date;if(d.type==='cancel'||!d.time)d.time=t.time;$('#rqDate').value=d.date;$('#rqTime').value=d.time}
    syncControls(r);checkAvailability(r);return;
  }
  if(e.target.name==='rqMode'){d.mode=e.target.value;d.modeChosen=true;syncControls(r);renderSuggestions(r);updateReply(r);return}
  if(id==='rqCustomSlot'){const v=e.target.value;if(v){d.suggestion=new Date(v).getTime();d.customSuggestion=true;d.mode='suggest';d.modeChosen=true;syncControls(r);renderSuggestions(r);updateReply(r)}return}
});
detail.addEventListener('input',e=>{
  const r=current();if(!r||r.status!=='open')return;const d=draftFor(r),id=e.target.id;
  if(id==='rqDate'){d.date=e.target.value;d.modeChosen=false;recheckSoon(r)}
  else if(id==='rqTime'){d.time=e.target.value;d.modeChosen=false;recheckSoon(r)}
  else if(id==='rqDuration'){d.duration=e.target.value;recheckSoon(r)}
  else if(id==='rqTitle'){d.title=e.target.value}
  else if(id==='rqRate'){d.rate=e.target.value}
  else if(id==='rqCustomer'){d.customer=e.target.value;refreshMoney(r)}
  else if(id==='rqAmount'){d.amount=e.target.value;refreshMoney(r)}
  else if(id==='rqPurpose'){d.purpose=e.target.value;refreshMoney(r)}
  else if(id==='rqPayDate'){d.payDate=e.target.value;refreshMoney(r)}
  else if(id==='rqReply'){d.reply=e.target.value;d.replyDirty=true;$('#rqRewrite').hidden=false}
});

window.renderRequestsView=render;
window.resetRequestsView=()=>{requests=[];customerFilter='';loadedFor=null;selectedId=null;drafts.clear();pasting=false;$('#requestList').innerHTML='';$('#requestDetail').innerHTML='';setStatus('');$('#requestBadge').hidden=true};
// For testing in the browser console: how a message is understood.
window.orbitInterpret=(text,base=new Date())=>interpret(text,base);

if(currentUser)render();
})();
