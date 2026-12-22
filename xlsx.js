// A small Excel (.xlsx) writer: one sheet, right-to-left, no libraries.
// downloadXlsx(fileName, {sheet, columns:[{width}], rows:[[cell…]], moneyFormat, freezeRows, rtl})
// A cell is a string, a number, null, or {v, s} where s is a style name:
//   'head' (bold header), 'money', 'hours', 'int', and the bold total-row versions 'tText', 'tMoney', 'tHours', 'tInt'.
(()=>{
const STYLE_IDS={text:0,head:1,money:2,hours:3,int:4,tText:5,tMoney:6,tHours:7,tInt:8};
const xmlEsc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'');
const colName=i=>{let s='';i++;while(i){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26)}return s};

function sheetXml({columns=[],rows=[],freezeRows=1,rtl=true}){
  const cols=columns.length?`<cols>${columns.map((c,i)=>`<col min="${i+1}" max="${i+1}" width="${c.width||14}" customWidth="1"/>`).join('')}</cols>`:'';
  const pane=freezeRows?`<pane ySplit="${freezeRows}" topLeftCell="A${freezeRows+1}" activePane="bottomLeft" state="frozen"/>`:'';
  const body=rows.map((row,r)=>`<row r="${r+1}">${row.map((cell,c)=>{
    if(cell==null||cell==='')return '';
    const o=typeof cell==='object'?cell:{v:cell};
    const ref=colName(c)+(r+1),s=STYLE_IDS[o.s]||0;
    return typeof o.v==='number'&&Number.isFinite(o.v)
      ?`<c r="${ref}" s="${s}"><v>${o.v}</v></c>`
      :`<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(o.v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${rtl?' rightToLeft="1"':''}>${pane}</sheetView></sheetViews>${cols}<sheetData>${body}</sheetData></worksheet>`;
}

function stylesXml(moneyFormat){
  const fmt=xmlEsc(moneyFormat||'#,##0.00');
  // xf order matches STYLE_IDS.
  const xf=(numFmt,font,fill)=>`<xf numFmtId="${numFmt}" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="${fmt}"/><numFmt numFmtId="165" formatCode="0.00"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFEFFF"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF4F5F8"/></patternFill></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">${xf(0,0,0)}${xf(0,1,2)}${xf(164,0,0)}${xf(165,0,0)}${xf(1,0,0)}${xf(0,1,3)}${xf(164,1,3)}${xf(165,1,3)}${xf(1,1,3)}</cellXfs>
</styleSheet>`;
}

// ---------- ZIP (stored, no compression) ----------
const CRC_TABLE=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc32=bytes=>{let c=0xFFFFFFFF;for(let i=0;i<bytes.length;i++)c=CRC_TABLE[(c^bytes[i])&0xFF]^(c>>>8);return (c^0xFFFFFFFF)>>>0};
function zip(files){
  const enc=new TextEncoder(),parts=[],central=[];let offset=0;
  const now=new Date();
  const dosTime=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1);
  const dosDate=((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate();
  for(const [name,text] of files){
    const nameBytes=enc.encode(name),data=enc.encode(text),crc=crc32(data);
    const local=new DataView(new ArrayBuffer(30));
    local.setUint32(0,0x04034b50,true);local.setUint16(4,20,true);local.setUint16(6,0x0800,true);local.setUint16(8,0,true);
    local.setUint16(10,dosTime,true);local.setUint16(12,dosDate,true);local.setUint32(14,crc,true);
    local.setUint32(18,data.length,true);local.setUint32(22,data.length,true);local.setUint16(26,nameBytes.length,true);local.setUint16(28,0,true);
    parts.push(new Uint8Array(local.buffer),nameBytes,data);
    const cd=new DataView(new ArrayBuffer(46));
    cd.setUint32(0,0x02014b50,true);cd.setUint16(4,20,true);cd.setUint16(6,20,true);cd.setUint16(8,0x0800,true);cd.setUint16(10,0,true);
    cd.setUint16(12,dosTime,true);cd.setUint16(14,dosDate,true);cd.setUint32(16,crc,true);cd.setUint32(20,data.length,true);cd.setUint32(24,data.length,true);
    cd.setUint16(28,nameBytes.length,true);cd.setUint32(42,offset,true);
    central.push(new Uint8Array(cd.buffer),nameBytes);
    offset+=30+nameBytes.length+data.length;
  }
  const cdSize=central.reduce((a,p)=>a+p.length,0);
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);end.setUint32(12,cdSize,true);end.setUint32(16,offset,true);
  return new Blob([...parts,...central,new Uint8Array(end.buffer)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}

function buildXlsx(opts){
  const sheet=xmlEsc((opts.sheet||'Sheet1').replace(/[\\/?*[\]:]/g,' ').slice(0,31));
  return zip([
    ['[Content_Types].xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView${opts.rtl===false?'':' rightToLeft="1"'}/></bookViews><sheets><sheet name="${sheet}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/worksheets/sheet1.xml',sheetXml(opts)],
    ['xl/styles.xml',stylesXml(opts.moneyFormat)]
  ]);
}

function downloadXlsx(fileName,opts){
  const url=URL.createObjectURL(buildXlsx(opts));
  const a=document.createElement('a');a.href=url;a.download=fileName.endsWith('.xlsx')?fileName:fileName+'.xlsx';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}

window.buildXlsx=buildXlsx;
window.downloadXlsx=downloadXlsx;
})();
