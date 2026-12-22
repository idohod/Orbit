// Details window: every field of a task or payment, with its full description.
// Opens by double-clicking a row in Tasks or Payments, or from the row's ••• menu ("כל הפרטים").
(()=>{
  let current=null; // {kind,id}

  const longDate=d=>d?HE_DATE(new Date(d+'T12:00:00'),{weekday:'long',day:'numeric',month:'long',year:'numeric'}):'—';
  const row=(label,value)=>value===''||value==null?'':`<div class="detail-fact"><dt>${label}</dt><dd>${value}</dd></div>`;
  // Text with line breaks kept and web addresses turned into links.
  const richText=text=>esc(text).replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g,'<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
  const block=(title,text,cls='')=>text&&text.trim()?`<section class="detail-text ${cls}"><h3>${title}</h3><div dir="auto">${richText(text.trim())}</div></section>`:'';
  const createdText=item=>{const ms=createdOf(item);if(!ms)return '';const x=new Date(ms);return `${longDate(iso(x))} · ${String(x.getHours()).padStart(2,'0')}:${String(x.getMinutes()).padStart(2,'0')}`};
  const lateMark=late=>late?' <span class="late">· באיחור</span>':'';
  const companyText=id=>{const c=companyById(id);return c?`<span class="company-tag"><i style="background:${c.color}"></i>${esc(c.name)}</span>`:''};

  function taskFacts(t){
    const p=linkedPayment(t),price=meetingPrice(t),calc=typeof calcText==='function'?calcText(t):'';
    const charge=p?`${fmtMoney(p.amount)} · ${isPaid(p)?'שולם':'ממתין לתשלום'}`:price?`${fmtMoney(price)}${calc?` (${esc(calc)})`:''} · טרם חויב`:'';
    return [
      row('חברה',companies.length>1?companyText(t.companyId):''),
      row('לקוח',t.customer?esc(t.customer):''),
      row('תאריך',`${longDate(t.date)}${t.time?` · ${esc(t.time)}`:''}`),
      row('משך',t.duration?esc(durationHe(t.duration)):''),
      row('תאריך יעד',t.due?longDate(t.due)+lateMark(!t.done&&t.due<iso(today)):''),
      row('נוצר',createdText(t)),
      row('עדיפות',`<span class="priority ${esc(String(t.priority).toLowerCase())}">${esc(priorityHe(t.priority))}</span>`),
      row('סטטוס',t.done?'<span class="detail-status done">הושלמה</span>':'<span class="detail-status open">פתוחה</span>'),
      row('חיוב',charge),
      row('יומן Google',t.calendarLink?`<a href="${esc(t.calendarLink)}" target="_blank" rel="noopener noreferrer">פתיחת האירוע ביומן</a>`:t.calendarEventId?'נוסף ליומן':'')
    ].join('');
  }

  function paymentFacts(p){
    const out=isExpense(p),meeting=p.meetingId?tasks.find(t=>t.id===p.meetingId):null;
    return [
      row('סוג',out?'הוצאה · כסף יוצא':'הכנסה · כסף נכנס'),
      row('חברה',companies.length>1?companyText(p.companyId):''),
      row(out?'שולם ל':'לקוח',esc(p.customer)),
      row('סכום',`<strong class="${out?'red-text':''}">${out?'−':''}${fmtMoney(p.amount)}</strong>`),
      row('תאריך',longDate(p.date)),
      row('תאריך יעד לתשלום',longDate(paymentDue(p))+lateMark(paymentLate(p))),
      row('נוצר',createdText(p)),
      row('סטטוס',`<span class="payment-status ${esc(String(p.status).toLowerCase())}">${esc(statusHe(p.status))}</span>`),
      row('קטגוריה',out?esc(categoryHe(p.category||'Other')):''),
      row('פגישה',meeting?`${esc(meeting.name)} · ${esc(formatDate(meeting.date))}`:'')
    ].join('');
  }

  function showDetails(kind,id){
    const list=kind==='task'?tasks:payments,item=list.find(x=>x.id===id);if(!item)return;
    current={kind,id};
    const isTask=kind==='task';
    $('#detailEyebrow').textContent=isTask?'פרטי משימה':isExpense(item)?'פרטי הוצאה':'פרטי תשלום';
    $('#detailTitle').textContent=isTask?item.name:item.customer;
    const notes=isTask?item.notes:item.note;
    $('#detailBody').innerHTML=`<dl class="detail-facts">${isTask?taskFacts(item):paymentFacts(item)}</dl>`
      +block('תיאור',item.description,'main')
      +block(isTask?'הערות':'הערה',notes)
      +(!item.description?`<p class="detail-empty">אין תיאור עדיין. <button type="button" class="link-button" id="detailAddDescription">הוספת תיאור</button></p>`:'');
    $('#detailBackdrop').classList.add('open');
    $('#detailEdit').focus();
  }

  function closeDetails(){$('#detailBackdrop').classList.remove('open');current=null}
  function editCurrent(toDescription){
    if(!current)return;
    const {kind,id}=current,item=(kind==='task'?tasks:payments).find(x=>x.id===id);
    closeDetails();if(!item)return;
    openModal(kind,item);
    if(toDescription)setFormTab('description');
  }

  $('#detailClose').addEventListener('click',closeDetails);
  $('#closeDetail').addEventListener('click',closeDetails);
  $('#detailEdit').addEventListener('click',()=>editCurrent(false));
  $('#detailBody').addEventListener('click',e=>{if(e.target.id==='detailAddDescription')editCurrent(true)});
  $('#detailBackdrop').addEventListener('click',e=>{if(e.target.id==='detailBackdrop')closeDetails()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#detailBackdrop').classList.contains('open'))closeDetails()});

  // Double-click a row (its name or anywhere but its buttons) to see everything.
  const onDouble=(listId,rowClass,kind)=>$(listId).addEventListener('dblclick',e=>{
    const r=e.target.closest(rowClass);if(!r||e.target.closest('button,a,input'))return;
    window.getSelection()?.removeAllRanges(); // a double-click selects a word; not wanted here
    showDetails(kind,Number(r.dataset.id));
  });
  onDouble('#taskList','.task-row','task');
  onDouble('#paymentList','.payment-row','payment');

  window.showDetails=showDetails;
})();
