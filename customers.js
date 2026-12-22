// Customers tab: each company's own customer list, with contact details, hourly rate and totals.
// Uses data and helpers from app.js (companies, tasks, payments, customersOf, findCustomer…).
(()=>{
let editing=null; // {companyId, id} of the customer in the form, or null for a new one

// Meetings and money for one customer in one company.
function customerStats(companyId,customer){
  const key=rateKey(customer.name);
  const meetings=tasks.filter(t=>t.companyId===companyId&&rateKey(t.customer)===key);
  const income=payments.filter(p=>p.companyId===companyId&&!isExpense(p)&&rateKey(p.customer)===key);
  const sum=list=>round2(list.reduce((a,p)=>a+p.amount,0));
  const notCharged=meetings.filter(t=>!linkedPayment(t)&&meetingPrice(t)>0);
  return {
    tasks:tasks.filter(t=>t.companyId===companyId&&rateKey(t.customer)===key).length,
    meetings:meetings.length,
    upcoming:meetings.filter(t=>!t.done&&t.date>=iso(today)).length,
    hours:round2(meetings.reduce((a,t)=>a+meetingHours(t),0)),
    paid:sum(income.filter(isPaid)),
    pending:sum(income.filter(p=>!isPaid(p))),
    notCharged:round2(notCharged.reduce((a,t)=>a+meetingPrice(t),0))
  };
}

// ---------- Summary table: invoices and meetings per customer ----------
// Invoices = income payments. "Charged" invoice = paid, "not charged yet" = pending.
// Meetings = meetings that already took place. A meeting is "charged" once it has an invoice.
// Totals: everything to charge = all invoices + meetings with no invoice yet (no double counting).
let mode='cards';
const meetingHeld=t=>{
  if(t.done)return true;
  const end=new Date(`${t.date}T${t.time||'23:59'}`);
  end.setMinutes(end.getMinutes()+(t.time?parseDuration(t.duration):0));
  return end<=new Date();
};
function summaryRow(company,customer){
  const key=rateKey(customer.name);
  const inv=payments.filter(p=>p.companyId===company.id&&!isExpense(p)&&rateKey(p.customer)===key);
  const sum=list=>round2(list.reduce((a,p)=>a+(Number(p.amount)||0),0));
  const paid=inv.filter(isPaid),pending=inv.filter(p=>!isPaid(p));
  const held=tasks.filter(t=>t.companyId===company.id&&rateKey(t.customer)===key&&meetingHeld(t));
  const mCharged=round2(held.reduce((a,t)=>{const p=linkedPayment(t);return a+(p?Number(p.amount)||0:0)},0));
  const mOpen=round2(held.filter(t=>!linkedPayment(t)).reduce((a,t)=>a+meetingPrice(t),0));
  return {company,customer,
    invCount:inv.length,invAmount:sum(inv),
    paidCount:paid.length,paidAmount:sum(paid),
    pendingCount:pending.length,pendingAmount:sum(pending),
    meetings:held.length,hours:round2(held.reduce((a,t)=>a+meetingHours(t),0)),
    mTotal:round2(mCharged+mOpen),mCharged,mOpen,
    total:round2(sum(inv)+mOpen),charged:sum(paid),open:round2(sum(pending)+mOpen)};
}
// Columns: [header, field, kind]; kind: int, money, hours.
const SUMMARY_COLUMNS=[
  ['מספר חשבוניות לחיוב','invCount','int'],['כמה כסף לחייב','invAmount','money'],
  ['מספר חשבוניות שחויבו (שולמו)','paidCount','int'],['כמה כסף חויב','paidAmount','money'],
  ['מספר חשבוניות שטרם חויבו','pendingCount','int'],['כמה כסף טרם חויב','pendingAmount','money'],
  ['מספר פגישות שהתקיימו','meetings','int'],['זמן כולל של פגישות (שעות)','hours','hours'],
  ['כמה יש לחייב עבור הפגישות','mTotal','money'],['כמה חויב עבור הפגישות','mCharged','money'],['כמה טרם חויב עבור הפגישות','mOpen','money'],
  ['סך הכול לחייב','total','money'],['סך הכול חויב','charged','money'],['סך הכול טרם חויב','open','money']
];
function summaryData(){
  const search=rateKey($('#customerSearch').value);
  const shown=activeCompany==='all'?companies:companies.filter(c=>c.id===activeCompany);
  const rows=shown.flatMap(company=>customersOf(company.id)
    .filter(c=>!search||rateKey(`${c.name} ${c.email} ${c.phone} ${c.notes}`).includes(search))
    .slice().sort((a,b)=>a.name.localeCompare(b.name,'he'))
    .map(c=>summaryRow(company,c)));
  const total={};
  for(const [,f] of SUMMARY_COLUMNS)total[f]=round2(rows.reduce((a,r)=>a+r[f],0));
  return {shown,rows,total,withCompany:shown.length>1};
}
function renderSummary(){
  const {rows,total,withCompany}=summaryData();
  const picker=`<div class="summary-bar"><label>סיכום עבור<select id="summaryCompany" class="sort-select"><option value="all">כל החברות</option>${companies.map(c=>`<option value="${c.id}" ${c.id===activeCompany?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label><button type="button" class="secondary-button" id="summaryExport">ייצוא ${activeCompany==='all'?'כל החברות':esc(companyById(activeCompany).name)} לאקסל</button></div>`;
  const cell=(v,kind)=>v?(kind==='money'?fmtMoney(v):kind==='hours'?fmtHours(v):v):'<span class="zero">–</span>';
  $('#customerSummary').innerHTML=picker+(rows.length?`<div class="summary-scroll"><table class="summary-table">
    <thead><tr><th rowspan="2" class="sticky-col">לקוח</th>${withCompany?'<th rowspan="2">חברה</th>':''}<th colspan="6" class="grp">חשבוניות</th><th colspan="5" class="grp">פגישות</th><th colspan="3" class="grp total-grp">סך הכול</th></tr>
    <tr>${SUMMARY_COLUMNS.map(([h],i)=>`<th class="${i>=11?'total-col':''}">${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(r=>`<tr><th class="sticky-col" dir="auto"><button type="button" class="link-button" data-tasks-company="${r.company.id}" data-tasks-name="${esc(r.customer.name)}" title="כל המשימות של הלקוח">${esc(r.customer.name)}</button></th>${withCompany?`<td class="company-cell"><span class="company-tag"><i style="background:${r.company.color}"></i>${esc(r.company.name)}</span></td>`:''}${SUMMARY_COLUMNS.map(([,f,k],i)=>`<td class="${i>=11?'total-col':''}">${cell(r[f],k)}</td>`).join('')}</tr>`).join('')}</tbody>
    <tfoot><tr><th class="sticky-col">סה״כ</th>${withCompany?'<td></td>':''}${SUMMARY_COLUMNS.map(([,f,k],i)=>`<td class="${i>=11?'total-col':''}">${cell(total[f],k)}</td>`).join('')}</tr></tfoot>
  </table></div>
  <p class="summary-note">חשבוניות = תשלומי הכנסה. חשבונית שחויבה = שולמה, שטרם חויבה = ממתינה. פגישה חויבה = נרשמה לה חשבונית. סך הכול לחייב = כל החשבוניות + פגישות שעוד אין להן חשבונית.</p>`
  :'<p class="customer-empty">אין לקוחות להצגה לחברה הזו.</p>');
}
function exportSummary(){
  const {shown,rows,total,withCompany}=summaryData();
  if(!rows.length){showToast('אין לקוחות לייצוא');return}
  const style={int:'int',money:'money',hours:'hours'},tStyle={int:'tInt',money:'tMoney',hours:'tHours'};
  const head=['לקוח',...(withCompany?['חברה']:[]),...SUMMARY_COLUMNS.map(c=>c[0])].map(v=>({v,s:'head'}));
  const body=rows.map(r=>[r.customer.name,...(withCompany?[r.company.name]:[]),...SUMMARY_COLUMNS.map(([,f,k])=>({v:r[f],s:style[k]}))]);
  const foot=[{v:'סה״כ',s:'tText'},...(withCompany?[{v:'',s:'tText'}]:[]),...SUMMARY_COLUMNS.map(([,f,k])=>({v:total[f],s:tStyle[k]}))];
  const sym=currencySymbols[currency];
  const name=shown.length===1?shown[0].name:'כל החברות';
  downloadXlsx(`סיכום לקוחות - ${name} - ${iso(new Date())}.xlsx`,{
    sheet:'סיכום לקוחות',rtl:true,freezeRows:1,
    moneyFormat:`"${sym}"#,##0.00`,
    columns:[{width:22},...(withCompany?[{width:16}]:[]),...SUMMARY_COLUMNS.map(()=>({width:17}))],
    rows:[head,...body,foot]
  });
  showToast(`הקובץ ירד · ${plural(rows.length,'לקוח אחד','לקוחות')}`);
}

function card(company,c){
  const s=customerStats(company.id,c);
  const contact=[c.email&&`<bdi>${esc(c.email)}</bdi>`,c.phone&&`<bdi>${esc(c.phone)}</bdi>`].filter(Boolean).join(' · ');
  const money=[s.paid&&`<span class="success-text">${fmtMoney(s.paid)} שולמו</span>`,s.pending&&`<span class="amber-text">${fmtMoney(s.pending)} ממתינים</span>`,s.notCharged&&`<span>${fmtMoney(s.notCharged)} טרם חויבו</span>`].filter(Boolean).join(' · ');
  return `<article class="customer-tile" data-company="${company.id}" data-id="${c.id}">
    <div class="customer-tile-head"><div class="request-avatar">${esc(c.name.split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase())}</div><div><strong dir="auto">${esc(c.name)}</strong><small>${contact||'אין פרטי קשר'}</small></div><span class="rate-badge ${c.rate?'':'none'}">${c.rate?`${fmtMoney(c.rate)} לשעה`:'אין תעריף'}</span></div>
    <p class="customer-tile-stats">${s.meetings?plural(s.meetings,'פגישה אחת','פגישות'):'אין פגישות'}${s.hours?` · ${Number(s.hours)} שעות`:''}${s.upcoming?` · ${s.upcoming===1?'אחת קרובה':`${s.upcoming} קרובות`}`:''}</p>
    ${money?`<p class="customer-tile-money">${money}</p>`:''}
    ${c.notes?`<p class="customer-tile-notes" dir="auto">${esc(c.notes)}</p>`:''}
    <button type="button" class="link-button customer-tasks-link" data-customer-action="tasks">${s.tasks?`כל המשימות של הלקוח (${s.tasks}) ←`:'אין משימות ללקוח עדיין'}</button>
    <div class="customer-tile-actions"><button type="button" class="secondary-button" data-customer-action="meeting">+ פגישה</button><button type="button" class="secondary-button" data-customer-action="edit">עריכה</button></div>
  </article>`;
}

function render(){
  if(!currentUser)return;
  $('#customerGrid').hidden=mode!=='cards';$('#customerSummary').hidden=mode!=='summary';
  $$('[data-customer-mode]').forEach(b=>b.classList.toggle('active',b.dataset.customerMode===mode));
  if(mode==='summary')renderSummary();
  const search=rateKey($('#customerSearch').value);
  const shown=activeCompany==='all'?companies:companies.filter(c=>c.id===activeCompany);
  const groups=shown.map(company=>{
    const list=customersOf(company.id).filter(c=>!search||rateKey(`${c.name} ${c.email} ${c.phone} ${c.notes}`).includes(search))
      .slice().sort((a,b)=>a.name.localeCompare(b.name,'he'));
    return {company,list,total:customersOf(company.id).length};
  });
  const count=groups.reduce((a,g)=>a+g.total,0);
  $('#customersTitle').textContent=shown.length===1?`הלקוחות של ${shown[0].name} · ${count}`:`לקוחות · ${count}`;
  $('#customerGrid').innerHTML=groups.map(g=>`<section class="customer-group">${shown.length>1?`<h3><i style="background:${g.company.color}"></i>${esc(g.company.name)} <small>${g.total}</small><button type="button" class="link-button" data-add-to="${g.company.id}">+ לקוח</button></h3>`:''}
    <div class="customer-tiles">${g.list.length?g.list.map(c=>card(g.company,c)).join(''):`<p class="customer-empty">${search?'לא נמצאו לקוחות.':'עדיין אין לקוחות לחברה הזו.'} <button type="button" class="link-button" data-add-to="${g.company.id}">+ הוספת לקוח</button></p>`}</div></section>`).join('');
}

// ---------- The customer form ----------
function openCustomerModal(companyId,customerId){
  const form=$('#customerForm'),el=form.elements;
  form.reset();
  const c=customerId?customersOf(companyId).find(x=>x.id===customerId):null;
  editing=c?{companyId,id:c.id}:null;
  el.company.innerHTML=companies.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('');
  el.company.value=companyId||(activeCompany!=='all'?activeCompany:companies[0].id);
  el.company.disabled=!!c; // a customer belongs to one company; to work with another, add them there too
  $('#customerModalEyebrow').textContent=c?'עריכת לקוח':'לקוח חדש';
  $('#customerModalTitle').textContent=c?c.name:'הוספת לקוח';
  $('#deleteCustomer').hidden=!c;
  $('#customerError').hidden=true;
  const hint=$('#customerHint');hint.hidden=true;
  if(c){
    el.name.value=c.name;el.email.value=c.email||'';el.phone.value=c.phone||'';el.rate.value=c.rate||'';el.notes.value=c.notes||'';
    const s=customerStats(companyId,c);
    if(s.meetings||s.paid||s.pending){hint.textContent=`שינוי השם יעדכן גם את ${[s.meetings&&'הפגישות',(s.paid||s.pending)&&'התשלומים'].filter(Boolean).join(' ואת ')} של הלקוח. שינוי התעריף משפיע רק על פגישות שעוד לא חויבו.`;hint.hidden=false}
  }
  $('#customerBackdrop').classList.add('open');
  el.name.focus();
}
function closeCustomerModal(){$('#customerBackdrop').classList.remove('open');editing=null}

function saveCustomer(e){
  e.preventDefault();
  const el=e.currentTarget.elements,error=msg=>{const x=$('#customerError');x.textContent=msg;x.hidden=false};
  const companyId=editing?editing.companyId:el.company.value;
  const company=companyById(companyId);
  const name=el.name.value.trim();
  if(!name)return error('צריך שם ללקוח.');
  const same=findCustomer(companyId,name);
  if(same&&(!editing||same.id!==editing.id))return error(`${toName(company.name)} כבר יש לקוח בשם הזה.`);
  const email=el.email.value.trim();
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return error('כתובת האימייל לא נראית תקינה.');
  const fields={name,email,phone:el.phone.value.trim(),rate:Number(el.rate.value)>0?Number(el.rate.value):0,notes:el.notes.value.trim()};
  if(editing){
    const c=customersOf(companyId).find(x=>x.id===editing.id);
    const oldKey=rateKey(c.name);
    if(oldKey!==rateKey(name)){
      // Renaming: the customer's meetings and income payments in this company follow.
      tasks.filter(t=>t.companyId===companyId&&rateKey(t.customer)===oldKey).forEach(t=>t.customer=name);
      payments.filter(p=>p.companyId===companyId&&!isExpense(p)&&rateKey(p.customer)===oldKey).forEach(p=>p.customer=name);
      saveTasks();savePayments();
    }
    Object.assign(c,fields);
  }else{
    company.customers=[...customersOf(companyId),{id:newCustomerId(),...fields}];
  }
  const wasEditing=!!editing;
  saveCompanies();
  closeCustomerModal();
  renderAll();
  showToast(wasEditing?'הלקוח עודכן':`${name} נוסף ללקוחות של ${company.name}`);
}

function deleteCustomer(){
  if(!editing)return;
  const {companyId,id}=editing,company=companyById(companyId);
  const c=customersOf(companyId).find(x=>x.id===id);if(!c)return;
  const s=customerStats(companyId,c);
  const kept=s.meetings||s.paid||s.pending?`\n\nהפגישות והתשלומים שלו יישארו כמו שהם.`:'';
  if(!confirm(`למחוק את ${c.name} מרשימת הלקוחות של ${company.name}?${kept}`))return;
  company.customers=customersOf(companyId).filter(x=>x.id!==id);
  saveCompanies();
  closeCustomerModal();
  renderAll();
  showToast(`${c.name} נמחק מרשימת הלקוחות`);
}

// "+ פגישה" on a customer: a new task for that customer, with their rate.
function newMeetingFor(companyId,customer){
  openModal('task');
  const el=$('#itemForm').elements;
  el.taskCompany.value=companyId;fillCustomerList(companyId);
  el.taskCustomer.value=customer.name;
  el.name.value=`פגישה עם ${customer.name}`;
  el.duration.value='1ש';
  el.rate.dataset.auto='1';
  updateChargePreview();
  el.time.focus();
}

$('#customerGrid').addEventListener('click',e=>{
  const add=e.target.closest('[data-add-to]');if(add){openCustomerModal(add.dataset.addTo);return}
  const b=e.target.closest('[data-customer-action]');if(!b)return;
  const tile=b.closest('.customer-tile'),companyId=tile.dataset.company;
  const c=customersOf(companyId).find(x=>x.id===tile.dataset.id);if(!c)return;
  if(b.dataset.customerAction==='tasks'){showCustomerTasks(companyId,c.name);return}
  if(b.dataset.customerAction==='edit')openCustomerModal(companyId,c.id);
  else newMeetingFor(companyId,c);
});
$('#customerSearch').addEventListener('input',render);
$$('[data-customer-mode]').forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.customerMode;render()}));
$('#exportCustomers').addEventListener('click',exportSummary);
// The summary's company picker: the table and the Excel file show only that company.
$('#customerSummary').addEventListener('change',e=>{if(e.target.id==='summaryCompany')setActiveCompany(e.target.value)});
$('#customerSummary').addEventListener('click',e=>{
  if(e.target.closest('#summaryExport')){exportSummary();return}
  const b=e.target.closest('[data-tasks-name]');if(b)showCustomerTasks(b.dataset.tasksCompany,b.dataset.tasksName);
});
$('#customerForm').addEventListener('submit',saveCustomer);
$('#deleteCustomer').addEventListener('click',deleteCustomer);
$('#closeCustomerModal').addEventListener('click',closeCustomerModal);
$('#cancelCustomerModal').addEventListener('click',closeCustomerModal);
$('#customerBackdrop').addEventListener('click',e=>{if(e.target===e.currentTarget)closeCustomerModal()});

window.renderCustomersView=render;
window.openCustomerModal=openCustomerModal;
if(currentUser)render();
})();
