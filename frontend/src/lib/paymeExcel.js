// paymeExcel.js — Payme Excel ko'chirmasini brauzerda o'qish (kutubxonasiz) va to'lovlarni turlarga ajratish («Karta rasxodlari»).
export const KINDS={kraska:['Kraska','#d6247f'],material:['Material','#96602f'],oylik:['Oylik','#2f6fdc'],taksi:['Taksi va yetkazish','#e0a800'],ai:['AI va xizmatlar','#8257e0'],reklama:['Reklama','#e2502b'],dokon:["Do'kon va ovqat",'#239a5b'],boshqa:['Boshqa','#8793a3'],naqd:['Naqd pul','#5f7387'],konv:['Konvertatsiya','#3c4f66']};

// r: {n nomi, c izoh, k bank toifasi}. Egasining izohi bank toifasidan ustun.
export function kindOf(r){
  const c=(r.c||'').toLowerCase(),n=(r.n||'').toLowerCase(),k=(r.k||'').toLowerCase(),has=x=>x.test(c);
  if(k==='конвертация')return'konv';
  if(k==='наличные'||has(/\bnaqd/))return'naqd';
  if(has(/\bqarz/))return'boshqa';
  if(has(/\boylik/))return'oylik';
  if(has(/\breklama/))return'reklama';
  if(has(/\b(taxi|taksi|taks)\b|\byand/))return'taksi';
  if(has(/\bai\b|gemini|cl[ao]u?ude|\bgpt|higgsfield/))return'ai';
  if(has(/\bka?ra?ska?\b/))return'kraska';
  if(has(/\bmat\b|material|xolst|akril|latta|galovka/))return'material';
  if(/\batto\b/.test(n)||k==='транспорт')return'taksi';
  if(k==='интернет'||k==='услуги')return'ai';
  if((k==='прочее'||k==='магазин')&&!/\boplata\b/.test(n))return'dokon';
  return'boshqa';
}

const fail=t=>Object.assign(Error(t),{uz:t});

// .xlsx = zip ichida XML: kutubxonasiz o'qiladi
async function unzip(buf){
  const v=new DataView(buf),u=new Uint8Array(buf),files={};let e=buf.byteLength-22;
  while(e>=0&&v.getUint32(e,true)!==0x06054b50)e--;
  if(e<0)throw fail("Bu .xlsx fayl emas. Payme'dan Excel ko'rinishida yuklab oling.");
  let p=v.getUint32(e+16,true);
  for(let i=v.getUint16(e+10,true);i--;){
    const m=v.getUint16(p+10,true),cs=v.getUint32(p+20,true),nl=v.getUint16(p+28,true),o=v.getUint32(p+42,true);
    const name=new TextDecoder().decode(u.subarray(p+46,p+46+nl)),s=o+30+v.getUint16(o+26,true)+v.getUint16(o+28,true);
    files[name]=async()=>{const raw=u.slice(s,s+cs);return m?new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text():new TextDecoder().decode(raw)};
    p+=46+nl+v.getUint16(p+30,true)+v.getUint16(p+32,true);
  }
  return files;
}
const tags=(x,t)=>[...x.getElementsByTagNameNS('*',t)];
async function readSheet(buf){
  const z=await unzip(buf),xml=async n=>new DOMParser().parseFromString(await z[n](),'application/xml');
  const sn=Object.keys(z).filter(n=>/^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()[0];
  if(!sn)throw fail("Fayl ichida jadval topilmadi.");
  const ss=z['xl/sharedStrings.xml']?tags(await xml('xl/sharedStrings.xml'),'si').map(s=>tags(s,'t').map(t=>t.textContent).join('')):[];
  return tags(await xml(sn),'row').map(r=>{const o=[];tags(r,'c').forEach((c,i)=>{
    const ref=(c.getAttribute('r')||'').replace(/\d/g,''),x=ref?[...ref].reduce((a,ch)=>a*26+ch.charCodeAt(0)-64,0)-1:i,t=c.getAttribute('t'),val=tags(c,'v')[0]?.textContent??'';
    o[x]=t==='s'?ss[+val]:t==='inlineStr'?tags(c,'t').map(q=>q.textContent).join(''):val});return o});
}

// Natija: { rows: [{ d, t, s, n, c, k, card, in? }], skipped }. Kartaning faqat oxirgi 4 raqami olinadi, to'lov kodlari olinmaydi.
export async function parsePayme(buf){
  const [head=[],...body]=await readSheet(buf),col=Object.fromEntries(head.map((h,i)=>[String(h).trim(),i]));
  const need=['Дата платежа','Время платежа','Тип операции','Имя поставщика','Сумма платежа','Состояние чека'];
  if(need.some(n=>!(n in col)))throw fail("Bu Payme ko'chirmasiga o'xshamaydi: kerakli ustunlar topilmadi.");
  const rows=[];let skipped=0;
  for(const r of body){
    const g=n=>String(r[col[n]]??'').trim(),s=parseFloat(g('Сумма платежа').replace(/\s/g,'').replace(',','.')),n=g('Имя поставщика');
    if(!n&&!s)continue;
    if(g('Состояние чека')!=='Оплачен'){skipped++;continue}
    const dm=/^(\d\d)[-.](\d\d)[-.](\d{4})/.exec(g('Дата платежа')),tm=/^\d{1,2}:\d\d(:\d\d)?/.exec(g('Время платежа')),type=g('Тип операции');
    if(!dm||!tm||!(s>=0)||!/^(Списание|Поступление)$/.test(type))throw fail(`Bitta qator o'qilmadi (${n}), hech narsa qo'shilmadi.`);
    if(!s)continue;
    rows.push({d:`${dm[3]}-${dm[2]}-${dm[1]}`,t:tm[0].padStart(tm[1]?8:5,'0'),s,n,c:g('Комментарий к платежу'),k:g('Категория'),card:(/(\d{4})$/.exec(g('Номер карты'))||[])[1]||'',...(type==='Поступление'?{in:1}:{})});
  }
  if(!rows.length)throw fail("Faylda to'lov topilmadi.");
  return{rows,skipped};
}
