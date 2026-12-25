/* Công Khống Đảng – Sủng Công Đảng | Workspaces for browser and PWA. */
(function () {
'use strict';
if (window.SCDStealth || !/\/read\.html$/.test(location.pathname)) return;
const KEY='scd_work_stealth_v1', SESSION=KEY+'_session', LAST=KEY+'_last', $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function read(k,f,s=false){try{return JSON.parse((s?sessionStorage:localStorage).getItem(k))??f;}catch(_){return f;}}
function write(k,v,s=false){try{(s?sessionStorage:localStorage).setItem(k,JSON.stringify(v));}catch(_){}}
const valid=s=>['off','excel','zalo'].includes(s);
function prefs(){const p=read(KEY,{});return {skin:valid(p?.skin)?p.skin:'off',autoWorkHours:p?.autoWorkHours===true,fontSize:Math.max(13,Math.min(18,Number(p?.fontSize)||15))};}
function workHours(d=new Date()){const m=d.getHours()*60+d.getMinutes();return d.getDay()>0&&d.getDay()<6&&m>=480&&m<1050;}
function preferred(){const p=prefs(),last=read(LAST,'zalo');return p.skin!=='off'?p.skin:['excel','zalo'].includes(last)?last:'zalo';}
// Explicit URL choice wins over the per-tab session override and saved defaults.
const query=new URLSearchParams(location.search).get('work'),override=read(SESSION,null,true);
let skin=valid(query)?query:valid(override)?override:prefs().skin;
if(!valid(query)&&!valid(override)&&prefs().autoWorkHours&&workHours())skin=preferred();
if(valid(query)){write(SESSION,query,true);if(query!=='off')write(LAST,query);}
let originalTitle=document.title;
const originalTheme=$('meta[name="theme-color"]')?.content;
const icons=Array.from(document.querySelectorAll('link[rel~="icon"]')).map(el=>({el,href:el.getAttribute('href'),type:el.getAttribute('type')}));
let root,menu,content,scroll,pane,decoy,ready=false,panic=false,frame=0,signature='',renderedKey='',renderedFirst=null,restoreFocus;
let savedScroll=0,pageY=0,lastEscape=0,selectedRow=4,infoOpen=true;
const positions=new Map();
const paths={chat:'<path d="M4 4h16v12H9l-5 4Z"/>',contacts:'<rect x="5" y="3" width="15" height="18" rx="2"/><circle cx="12" cy="9" r="2"/><path d="M8 17c0-5 8-5 8 0M2 7h4M2 12h4"/>',task:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 6-7"/>',cloud:'<path d="M6 18a5 5 0 0 1-1-10 7 7 0 0 1 13-1 5 5 0 0 1 0 11Z"/>',shield:'<path d="m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6Z"/><path d="m8 12 3 3 5-6"/>',grid:'<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',exit:'<path d="M10 3H4v18h6m4-14 5 5-5 5m-6-5h13"/>',image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1"/><path d="m3 17 6-5 4 3 4-5 4 6"/>',attach:'<path d="m8 14 7-7a3 3 0 0 1 4 4L9 21a5 5 0 0 1-7-7L13 3"/>',smile:'<circle cx="12" cy="12" r="9"/><path d="M8 9h.01M16 9h.01M7 14q5 6 10 0"/>',format:'<path d="M3 5h18M12 5v16M7 21h10"/>',pin:'<path d="m8 3 8 0-1 6 4 4H5l4-4Zm4 10v9"/>',capture:'<path d="M3 8V3h5m8 0h5v5m0 8v5h-5M8 21H3v-5"/><rect x="7" y="7" width="10" height="10"/>'};
const svg=n=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[n]||paths.task}</svg>`;
const btn=(a,t,c='',l='')=>`<button type="button" class="${c}" data-work-action="${a}"${l?` aria-label="${esc(l)}" title="${esc(l)}"`:''}>${t}</button>`;
function chapter(){const s=$('#chapter-jump');return {current:Math.max(1,(s?.selectedIndex??0)+1),total:s?.options.length||0};}
const key=()=>location.hash+':'+chapter().current;
const neutralTitle=()=>skin==='excel'?'Bao_cao_doi_soat_ke_hoach_Q4.xlsx - Excel':'Zalo - Nhóm Dự Án & Vận Hành Nội Bộ';
function metadata(){document.title=neutralTitle();const color=skin==='excel'?'#107c41':'#0068ff';const data='data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="${color}"/><text x="16" y="23" text-anchor="middle" font-family="Arial" font-weight="bold" font-size="23" fill="white">${skin==='excel'?'X':'Z'}</text></svg>`);icons.forEach(({el})=>{el.href=data;el.type='image/svg+xml';});const theme=$('meta[name="theme-color"]');if(theme)theme.content=color;}
// A source-node check blocks stale/empty sheets during chapter loading and unlocking.
function getProgress(){if(skin==='off')return null;if(!scroll||panic||!renderedKey||renderedKey!==key()||content?.querySelector('.lock-card')||!renderedFirst||renderedFirst!==content?.querySelector('p.reader-para,p[data-pidx]')||scroll.clientHeight===0)return {ratio:0,paused:true};const max=scroll.scrollHeight-scroll.clientHeight;return {ratio:max>1?Math.min(1,Math.max(0,scroll.scrollTop/max)):1,paused:false};}
function progress(){const p=getProgress();root?.querySelectorAll('[data-work-progress]').forEach(el=>{el.textContent=`${Math.round((p?.ratio||0)*100)}%`;});window.dispatchEvent(new CustomEvent('scd-page-progress',{detail:p}));}
window.SCDStealth={get active(){return skin!=='off';},get skin(){return skin;},getProgress,workHours,setTitle(title){originalTitle=title;if(skin!=='off')metadata();else document.title=title;},setSkin:next=>setSkin(next,true),togglePanic:()=>togglePanic()};
// Run in the head so automatic work mode never flashes the normal reader.
if(skin!=='off'){document.documentElement.classList.add('scd-stealth-boot');metadata();}
function jump(label='Tất cả biên bản'){const c=chapter();return `<label class="work-jump"><span>${label} (${c.current}/${c.total||'…'})</span><select data-work-jump aria-label="${esc(label)}">${Array.from({length:c.total},(_,i)=>`<option value="${i}" ${i+1===c.current?'selected':''}>${skin==='excel'?'Sheet · Đợt_':'Biên bản đợt '}${i+1}</option>`).join('')}</select></label>`;}
function navigate(delta){if(panic)return;const el=$(delta<0?'#btn-prev-top':'#btn-next-top');if(el&&!el.disabled)el.click();}
function endActions(){const c=chapter();return `<div class="work-end"><span>${skin==='excel'?'[KẾT THÚC ĐỢT ĐỐI SOÁT]':`Đã tải hết biên bản đợt ${c.current}`}</span><div>${btn('prev',skin==='excel'?'← Sheet trước':'← Xem đợt trước','','Đợt trước')}${btn('next',skin==='excel'?'Sheet tiếp theo →':`Xem đợt tiếp theo (${c.current+1}) →`,'','Đợt tiếp theo')}</div></div>`;}
function authBox(){const local=!!$('#unlock-form');return `<section class="work-auth"><span class="work-auth-symbol">${svg('shield')}</span><h2>${skin==='excel'?'Tệp bảng tính được bảo vệ':'Tài liệu nội bộ được mã hóa'}</h2><p>${local?(skin==='excel'?'Nhập mã xác thực để mở Sheet.':'Nhập mã truy cập để tải nội dung.'):'Tài liệu này cần được mở tại hệ thống nguồn.'}</p>${local?'<form data-work-unlock><label for="work-pass">Mã truy cập</label><input id="work-pass" type="password" autocomplete="off" required><button type="submit">Xác thực</button><p data-work-auth-status role="status"></p></form>':btn('source','Mở hệ thống nguồn ↗')}</section>`;}
// Clone text only: never move the real reader or copy inline comment controls.
function paragraphs(){return Array.from(content.querySelectorAll('p.reader-para,p[data-pidx]')).map(p=>{const copy=p.cloneNode(true);copy.querySelectorAll('button,.para-comment-btn,.scd-para-count').forEach(el=>el.remove());return copy.textContent.trim();}).filter(Boolean);}
function excelRows(paras){const departments=['Vận hành','Kế hoạch','Đối soát','Tổng hợp','Kiểm định'];return `<table class="excel-grid"><colgroup><col class="row-number"><col class="col-a"><col class="col-b"><col class="col-c"><col class="col-d"><col class="col-e"><col class="col-f"></colgroup><thead><tr>${['◢','A','B','C','D','E','F'].map(x=>`<th scope="col">${x}</th>`).join('')}</tr></thead><tbody><tr class="excel-table-head"><th scope="row">1</th>${['Mã chứng từ','Hạng mục','Diễn giải chi tiết & ghi chú nghiệp vụ','Tỷ lệ','Phụ trách','Trạng thái'].map(x=>`<td>${x}</td>`).join('')}</tr>${paras.map((p,i)=>`<tr data-work-row="${i+2}"><th scope="row">${i+2}</th><td>KH-${26001+i}</td><td>${departments[i%5]}</td><td class="excel-story" tabindex="0">${esc(p)}</td><td class="excel-percent">${[100,95,88,98,96][i%5]}%</td><td>${['N.T.H','L.M.Q','T.V.A','P.K.L'][i%4]}</td><td>${['Đã đối chiếu','Hoàn tất','Đang rà soát'][i%3]}</td></tr>`).join('')}</tbody></table>${endActions()}`;}
function zaloMessages(paras){const c=chapter(),senders=['Điều phối dự án','Tổ vận hành','Tổ kiểm soát','Tổ kế hoạch'],initials=['DA','VH','KS','KH'];let last='';return `<div class="zalo-date">Hôm nay · Biên bản đợt ${c.current}</div><div class="zalo-messages">${paras.map((p,i)=>{const self=/^[“"]/.test(p)||i%6===5,who=Math.floor(i/3)%4,sender=self?'self':String(who),continued=last===sender;last=sender;return `<article class="zalo-message ${self?'is-self':''} ${continued?'is-continued':''}" data-work-message><span class="zalo-person">${initials[who]}</span><div class="zalo-bubble">${!self&&!continued?`<small class="zalo-sender">${senders[who]}</small>`:''}<p>${esc(p)}</p><small class="zalo-time">11:${String(10+Math.floor(i/3)%50).padStart(2,'0')}${self?' · Đã xem':''}</small></div></article>`;}).join('')}</div>${endActions()}`;}
function panicHTML(){
if(skin==='zalo')return `<div class="zalo-date">Hôm nay · Tổng hợp KPI & lịch họp tuần</div><div class="work-kpi-chat"><span class="zalo-person">PM</span><article class="zalo-bubble"><small class="zalo-sender">Điều phối dự án · 11:20</small><h2>Tổng hợp KPI & lịch họp tuần</h2><p>Đề nghị các tổ cập nhật số liệu trước 16:30 để tổng hợp báo cáo tuần.</p><ul><li>09:00 Thứ hai: Rà soát tiến độ và phân bổ nguồn lực.</li><li>14:00 Thứ tư: Đối soát ngân sách Q4.</li><li>16:00 Thứ sáu: Chốt biên bản và kế hoạch tuần tiếp theo.</li></ul><p>☑ Vận hành: Hoàn thành 98% khối lượng.</p><p>☑ Kế hoạch: Đã đối chiếu 24/24 hạng mục.</p><p>☐ Kiểm soát: Bổ sung chứng từ đợt 04 trước 15:00.</p><div class="work-file">${svg('grid')} Bao_cao_KPI_Q4.xlsx <small>248 KB · Bản cập nhật 11:15</small></div><small class="zalo-time">11:20 · Đã xem</small></article></div>${btn('panic','Quay lại đợt đang xem','work-return')}`;
return `<div class="work-kpi"><h1>Đối soát ngân sách & hiệu suất Q4</h1><p>Kỳ báo cáo: Tháng 10–12 · Đơn vị: Triệu đồng · Cập nhật 11:15</p><div class="work-kpi-cards"><div>Tổng ngân sách<strong>2.450</strong></div><div>Đã giải ngân<strong>2.184</strong></div><div>Hiệu suất bình quân<strong>96,4%</strong></div></div><table class="excel-grid work-kpi-table"><thead><tr>${['','A','B','C','D','E'].map(s=>`<th>${s}</th>`).join('')}</tr></thead><tbody><tr><th>1</th><td>Bộ phận</td><td>Ngân sách</td><td>Thực hiện</td><td>Tiến độ</td><td>Đánh giá</td></tr>${['Vận hành','Kế hoạch','Đối soát','Kiểm định','Tổng hợp'].map((s,i)=>`<tr><th>${i+2}</th><td>${s}</td><td>${[680,520,450,390,410][i]}</td><td>${[646,489,405,355,289][i]}</td><td><span class="work-bar" style="--value:${[98,96,94,97,97][i]}%">${[98,96,94,97,97][i]}%</span></td><td>Trong kế hoạch</td></tr>`).join('')}<tr><th>7</th><td>Tổng cộng</td><td>2.450</td><td>2.184</td><td>96,4%</td><td>=AVERAGE(D2:D6)</td></tr></tbody></table><p>Ghi chú: Các bộ phận hoàn tất đối chiếu trước 16:30 thứ sáu.</p>${btn('panic','Quay lại đợt đang xem','work-return')}</div>`;}
function buildExcel(){root.innerHTML=`<header class="excel-titlebar"><div class="excel-filename"><span class="excel-autosave">AutoSave <i></i> · ▣ ↶ ↷</span><strong>Bao_cao_doi_soat_ke_hoach_Q4.xlsx</strong><span> · Đã lưu vào máy</span></div><input class="excel-search" type="search" data-work-search placeholder="Tìm trong bảng tính..." aria-label="Tìm trong bảng tính"><div class="excel-window-actions">${btn('smaller','−','','Giảm cỡ chữ')}<span data-work-zoom>100%</span>${btn('larger','+','','Tăng cỡ chữ')}${btn('panic','Tạm ẩn (Esc)')}${btn('zalo','Sang Zalo')}${btn('off','Thoát Công sở')}</div></header><nav class="excel-ribbon-tabs" aria-label="Ribbon">${['File','Home','Insert','Page Layout','Formulas','Data','Review','View'].map(s=>btn('ribbon',s,s==='Home'?'is-active':'')).join('')}</nav><div class="excel-ribbon"><div><span>Clipboard</span><strong>▣ Paste</strong></div><div><span class="excel-font-box">Segoe UI　⌄</span><span>11　⌄</span><b>B</b><i>I</i><u>U</u><span>▦　▱　A</span></div><div><span>≡　☷　≣</span><span class="excel-wrap-active">Wrap Text</span><small>Alignment</small></div><div><span>General　⌄</span><span>Number / %</span></div><div><span>▥ Conditional Formatting</span><span>↧ Sort & Filter</span></div></div><div class="excel-formula"><output id="work-cell-name">C4</output><span>✕　✓　<i>fx</i></span><input id="work-formula" aria-label="Thanh công thức" value='=CONCATENATE(B4," - Đã kiểm tra")'></div><section class="work-reading-pane"><div class="scd-stealth-scroll excel-scroll" tabindex="0" aria-label="Nội dung bảng tính"></div></section><section class="work-panic-pane" hidden aria-label="Tổng quan ngân sách"></section><footer class="excel-sheets"><span>◄　►</span>${btn('panic','Tổng_quan','excel-overview')}<div data-work-tabs></div>${jump('Tất cả Sheet')}</footer><div class="excel-status"><span>Ready</span><span>Tiến độ đọc: <b data-work-progress>0%</b> · Số dòng: <b data-work-lines>0</b> · Average: 96.4% · Sum: 100%</span>${btn('claim','Đối soát hoàn tất','work-claim')}<label>Thu phóng <input type="range" min="13" max="18" data-work-font aria-label="Cỡ chữ bảng tính"></label></div>`;}
function buildZalo(){
const conversations=[['Cloud của tôi','Lưu trữ tài liệu cá nhân','09:40','cloud'],['Nhóm Dự Án & Vận Hành Nội Bộ','Đã cập nhật biên bản mới','11:20','chat'],['Tổng hợp KPI Q4','Chốt số liệu trước 16:30','11:15','panic'],['Phòng kế hoạch & tài chính','Đã nhận kế hoạch tháng tới','10:52','contacts'],['Thông báo hành chính','Lịch họp giao ban tuần','Hôm qua','task'],['Đối soát hệ thống','Số liệu đã được đối chiếu','Hôm qua','task'],['Nhóm báo cáo tuần','Đã gửi bản tổng hợp','Thứ hai','task']];
root.innerHTML=`<nav class="zalo-rail" aria-label="Điều hướng công việc"><span class="zalo-rail-avatar">NV<i></i></span>${btn('chat',svg('chat'),'is-active','Tin nhắn')}${btn('contacts',svg('contacts'),'','Danh bạ')}${btn('task',svg('task'),'','Công việc')}${btn('cloud',svg('cloud'),'','Cloud')}<div class="zalo-rail-bottom">${btn('font','Aa','','Cỡ chữ')}${btn('panic',svg('shield'),'','Tạm ẩn (Esc)')}${btn('excel',svg('grid'),'','Sang Excel')}${btn('off',svg('exit'),'','Thoát Công sở')}</div></nav><aside class="zalo-sidebar"><div class="zalo-sidebar-top"><input type="search" data-work-conversations placeholder="⌕ Tìm kiếm" aria-label="Tìm cuộc hội thoại"><div><b>Ưu tiên</b><span>Khác</span></div></div><div class="zalo-conversations">${conversations.map(([title,preview,time,action],i)=>`<button type="button" class="zalo-conversation ${action==='chat'?'is-active':''}" data-work-action="${action}" data-work-conversation><span class="zalo-contact-avatar">${['CL','DA','KPI','KH','HC','ĐS','BC'][i]}</span><span><strong>${title}</strong><small>${preview}</small></span><time>${time}</time></button>`).join('')}</div><details class="zalo-batches" open><summary>Tài liệu theo đợt</summary>${jump('Chuyển biên bản')}</details><div class="zalo-mobile-settings">${btn('font','Aa · Cỡ chữ')}${btn('excel','Sang Excel')}${btn('settings','Cài đặt công sở')}${btn('off','Thoát Công sở')}</div></aside><main class="zalo-chat"><header class="zalo-header">${btn('drawer','‹','zalo-mobile-back','Mở danh sách biên bản')}<span class="zalo-group-avatar">DA</span><button type="button" class="zalo-heading" data-work-action="chapters"><strong data-work-heading>Nhóm Dự Án & Vận Hành Nội Bộ</strong><small data-work-subtitle>14 thành viên</small></button><div class="zalo-header-actions">${btn('prev','◄','zalo-desktop-action','Đợt trước')}${btn('next','►','zalo-desktop-action','Đợt tiếp theo')}${btn('smaller','A−','zalo-desktop-action','Giảm cỡ chữ')}${btn('larger','A+','zalo-desktop-action','Tăng cỡ chữ')}${btn('info','◨','zalo-info-toggle','Thông tin hội thoại')}${btn('panic',svg('shield'),'','Tạm ẩn (Esc)')}${btn('off',svg('exit'),'zalo-desktop-action','Thoát Công sở')}</div></header><section class="work-reading-pane"><div class="scd-stealth-scroll zalo-stream" tabindex="0" aria-label="Biên bản nội bộ"></div></section><section class="work-panic-pane zalo-stream" hidden aria-label="Tổng hợp KPI"></section><footer class="zalo-composer"><div class="zalo-composer-tools">${['smile','image','attach','capture','format','pin'].map((s,i)=>btn('composer',svg(s),'',['Nhãn dán','Hình ảnh','Đính kèm tệp','Chụp màn hình','Định dạng','Ưu tiên'][i])).join('')}<span class="work-spacer"></span>${btn('claim','✓ Xác nhận hoàn tất đợt (+Xu)','work-claim')}</div><form class="zalo-composer-input" data-work-composer><input aria-label="Soạn tin nhắn công việc" placeholder="Nhập @, tin nhắn tới Nhóm Dự Án & Vận Hành Nội Bộ..."><button type="button" data-work-action="next">Đợt tiếp →</button></form></footer></main><aside class="zalo-info"><h2>Thông tin hội thoại</h2><span class="zalo-group-avatar">DA</span><h3>Nhóm Dự Án & Vận Hành Nội Bộ</h3><p>Tắt thông báo　·　Ghim hội thoại</p><h4 data-work-batch-heading>Danh sách biên bản</h4><div class="zalo-batch-list" data-work-batches></div><h4>Tệp được chia sẻ</h4><div class="work-file">${svg('grid')} Ke_hoach_Q4.xlsx<small>248 KB</small></div><div class="work-file">${svg('attach')} Bien_ban_hop.docx<small>42 KB</small></div>${btn('settings','Cài đặt công sở')}</aside><button type="button" class="zalo-drawer-shade" data-work-action="drawer" aria-label="Đóng danh sách biên bản"></button><output class="work-notice" role="status" hidden></output>`;}
// Ignore comment-only mutations; preserve authentication input and scroll position.
function render(force=false){
frame=0;if(!ready||skin==='off')return;
const currentKey=key(),locked=!!content.querySelector('.lock-card'),paras=locked?[]:paragraphs();
const nextSignature=JSON.stringify([skin,currentKey,chapter().total,locked,!!$('#unlock-form'),paras]);
const err=$('#pass-err')?.textContent.trim(),status=root.querySelector('[data-work-auth-status]');
if(status)status.textContent=err?'Mã truy cập chưa đúng. Vui lòng kiểm tra lại.':'';
if(!force&&signature===nextSignature)return;
if(renderedKey&&renderedKey===currentKey)positions.set(renderedKey,scroll.scrollTop);
renderedKey=currentKey;signature=nextSignature;renderedFirst=paras.length?content.querySelector('p.reader-para,p[data-pidx]'):null;
scroll.innerHTML=locked?authBox():paras.length?(skin==='excel'?excelRows(paras):zaloMessages(paras)):'<div class="work-loading" role="status">Đang tải tài liệu nội bộ…</div>';
const c=chapter();
root.querySelectorAll('[data-work-jump]').forEach(el=>{el.closest('.work-jump').outerHTML=jump(skin==='excel'?'Tất cả Sheet':'Chuyển biên bản');});
const tabs=root.querySelector('[data-work-tabs]');
if(tabs)tabs.innerHTML=Array.from({length:Math.min(5,c.total)},(_,j)=>{const i=Math.max(1,Math.min(c.current-2,c.total-4))+j;return `<button type="button" data-work-index="${i-1}" class="${i===c.current?'is-active':''}">Đợt_${i}</button>`;}).join('');
root.querySelectorAll('[data-work-lines]').forEach(el=>{el.textContent=paras.length;});
const subtitle=root.querySelector('[data-work-subtitle]');if(subtitle)subtitle.textContent=`14 thành viên · Biên bản đợt ${c.current}/${c.total||'…'}`;
const batches=root.querySelector('[data-work-batches]');if(batches)batches.innerHTML=Array.from({length:c.total},(_,i)=>`<button type="button" data-work-index="${i}" ${i+1===c.current?'aria-current="true"':''}>${svg('attach')} Đợt ${String(i+1).padStart(2,'0')}</button>`).join('');
const heading=root.querySelector('[data-work-batch-heading]');if(heading)heading.textContent=`Danh sách biên bản (${c.total} đợt)`;
root.querySelectorAll('[data-work-action="prev"]').forEach(el=>{el.disabled=!c.total||c.current===1;});
root.querySelectorAll('[data-work-action="next"]').forEach(el=>{el.disabled=!c.total||c.current===c.total;});
const send=root.querySelector('[data-work-composer] button');if(send)send.disabled=!c.total||c.current>=c.total;
scroll.scrollTop=positions.get(currentKey)||0;
applyFont();updateClaim();progress();
}
function schedule(){if(!frame)frame=requestAnimationFrame(()=>render());}
function applyFont(){const size=prefs().fontSize;root?.style.setProperty('--work-font-size',size+'px');root?.querySelectorAll('[data-work-font]').forEach(el=>{el.value=size;});root?.querySelectorAll('[data-work-zoom]').forEach(el=>{el.textContent=`${Math.round(size/15*100)}%`;});}
function font(delta){const p=prefs();p.fontSize=Math.max(13,Math.min(18,p.fontSize+delta));write(KEY,p);applyFont();progress();}
function updateClaim(){const source=$('#btn-claim-chapter');root?.querySelectorAll('.work-claim').forEach(el=>{el.hidden=!source||panic;el.disabled=!source||source.disabled;el.textContent=source&&!source.disabled?'✓ Xác nhận hoàn tất đợt (+Xu)':'Đang đối soát tiến độ';});}
// Keep the reading pane mounted and inert while the office-only dashboard is shown.
function togglePanic(value=!panic){
if(skin==='off'||!ready||panic===value)return;
panic=value;lastEscape=0;
if(panic){savedScroll=scroll.scrollTop;restoreFocus=document.activeElement;document.activeElement?.blur();window.getSelection()?.removeAllRanges();menu.hidden=true;}
pane.hidden=panic;pane.inert=panic;decoy.hidden=!panic;root.classList.toggle('is-panic',panic);root.classList.remove('drawer-open');
if(skin==='zalo'){root.querySelector('[data-work-heading]').textContent=panic?'Tổng hợp KPI & lịch họp tuần':'Nhóm Dự Án & Vận Hành Nội Bộ';root.querySelector('.zalo-composer').inert=panic;}
if(!panic){scroll.scrollTop=savedScroll;if(restoreFocus?.isConnected&&!restoreFocus.closest('[hidden]'))restoreFocus.focus({preventScroll:true});}
const cell=$('#work-cell-name');if(cell)cell.textContent=panic?'D7':`C${selectedRow}`;
const formula=$('#work-formula');if(formula)formula.value=panic?'=AVERAGE(D2:D6)':(scroll.querySelector(`[data-work-row="${selectedRow}"] .excel-story`)?.textContent||'');
progress();updateClaim();
}
function setSkin(next,manual=false){
if(!valid(next))return;
if(manual){const p=prefs();p.skin=next;write(KEY,p);write(SESSION,next,true);if(next!=='off')write(LAST,next);const u=new URL(location.href);u.searchParams.delete('work');history.replaceState(null,'',u);}
if(!ready){skin=next;return;}
if(skin!=='off'&&scroll)positions.set(renderedKey,panic?savedScroll:scroll.scrollTop);
if(skin==='off'&&next!=='off')pageY=window.scrollY;
skin=next;panic=false;signature='';renderedKey='';menu.hidden=true;
document.body.classList.toggle('scd-stealth-active',next!=='off');document.body.classList.toggle('scd-stealth-excel',next==='excel');document.body.classList.toggle('scd-stealth-zalo',next==='zalo');
document.documentElement.classList.remove('scd-stealth-boot');root.hidden=next==='off';
document.querySelectorAll('.wrap-reader,.fab-stack,#quick-popover,#scd-companion').forEach(el=>{el.inert=next!=='off';});
if(next==='off'){
document.title=originalTitle;
icons.forEach(({el,href,type})=>{if(href===null)el.removeAttribute('href');else el.setAttribute('href',href);if(type===null)el.removeAttribute('type');else el.setAttribute('type',type);});
if(window.SCDTet2027)window.SCDTet2027.syncTheme();
else if($('meta[name="theme-color"]')&&originalTheme)$('meta[name="theme-color"]').content=originalTheme;
window.scrollTo(0,pageY);
}else{
window.speechSynthesis?.cancel();metadata();root.className=`scd-workspace work-${next}`;if(next==='excel')buildExcel();else buildZalo();root.classList.toggle('info-closed',!infoOpen);
scroll=root.querySelector('.scd-stealth-scroll');pane=root.querySelector('.work-reading-pane');decoy=root.querySelector('.work-panic-pane');decoy.innerHTML=panicHTML();
scroll.addEventListener('scroll',()=>{if(!panic)positions.set(renderedKey,scroll.scrollTop);progress();},{passive:true});
render(true);root.querySelector('[data-work-action="panic"]')?.focus({preventScroll:true});
}
window.dispatchEvent(new CustomEvent('scd-stealth-change',{detail:{skin:next}}));progress();
}
function openMenu(anchor){menu.querySelector('[data-work-auto]').checked=prefs().autoWorkHours;menu.querySelectorAll('[data-work-skin]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.workSkin===skin)));menu.hidden=!menu.hidden;if(!menu.hidden){restoreFocus=anchor;menu.querySelector('button').focus();}}
function notice(text){const out=root.querySelector('.work-notice');if(out){out.hidden=false;out.textContent=text;setTimeout(()=>{out.hidden=true;},3000);}}
function selectRow(row){scroll.querySelector('.excel-selected')?.classList.remove('excel-selected');row.classList.add('excel-selected');selectedRow=Number(row.dataset.workRow);$('#work-cell-name').textContent=`C${selectedRow}`;$('#work-formula').value=row.querySelector('.excel-story').textContent;}
function init(){
content=$('#chapter-content');if(!content){document.documentElement.classList.remove('scd-stealth-boot');return;}
root=document.createElement('div');root.id='scd-workspace';root.hidden=true;document.body.append(root);
menu=document.createElement('section');menu.className='scd-work-menu';menu.hidden=true;menu.setAttribute('aria-label','Chế độ công sở');menu.setAttribute('role','dialog');
menu.innerHTML=`<div class="work-menu-heading"><strong>Chế độ công sở</strong>${btn('close-menu','×','','Đóng cài đặt')}</div>${[['off','📖 Trang sách mặc định'],['excel','📊 Bảng tính Excel (Máy tính)'],['zalo','💬 Khung chat Zalo (PC & Điện thoại)']].map(([k,text])=>`<button type="button" data-work-skin="${k}" aria-pressed="false">${text}</button>`).join('')}<label><input type="checkbox" data-work-auto> Tự bật trong giờ làm (08:00–17:30, T2–T6)</label><p>Nhấn đúp phím Esc (hoặc nút Tạm ẩn) để bật màn hình số liệu khẩn cấp.</p>`;document.body.append(menu);
document.querySelectorAll('.topbar-tools,.reader-toolbar,#quick-popover').forEach(host=>{const entry=document.createElement('button');entry.type='button';entry.className='icon-pill work-entry';entry.textContent='💼 Công sở';entry.setAttribute('aria-haspopup','dialog');entry.onclick=()=>openMenu(entry);host.append(entry);});
menu.addEventListener('click',e=>{const choice=e.target.closest('[data-work-skin]');if(choice)setSkin(choice.dataset.workSkin,true);if(e.target.closest('[data-work-action="close-menu"]')){menu.hidden=true;restoreFocus?.focus({preventScroll:true});}});
menu.querySelector('[data-work-auto]').onchange=e=>{const p=prefs();p.autoWorkHours=e.target.checked;write(KEY,p);if(p.skin!=='off')write(LAST,p.skin);};
document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!menu.contains(e.target)&&!e.target.closest('.work-entry,[data-work-action="settings"]'))menu.hidden=true;});
root.addEventListener('click',e=>{
const index=e.target.closest('[data-work-index]');if(index&&!panic){const real=$('#chapter-jump');real.value=index.dataset.workIndex;real.dispatchEvent(new Event('change',{bubbles:true}));root.classList.remove('drawer-open');return;}
const action=e.target.closest('[data-work-action]')?.dataset.workAction;
if(['off','excel','zalo'].includes(action))setSkin(action,true);
else if(action==='panic')togglePanic();
else if(action==='prev'||action==='next')navigate(action==='prev'?-1:1);
else if(action==='larger'||action==='smaller')font(action==='larger'?1:-1);
else if(action==='font')font(prefs().fontSize>=18?-5:1);
else if(action==='info'){infoOpen=!infoOpen;root.classList.toggle('info-closed',!infoOpen);}
else if(action==='drawer')root.classList.toggle('drawer-open');
else if(action==='chapters'){if(innerWidth<860)root.classList.toggle('drawer-open');else root.querySelector('[data-work-jump]')?.focus();}
else if(action==='settings')openMenu(e.target);
else if(action==='claim'&&!panic)$('#btn-claim-chapter')?.click();
else if(action==='source')content.querySelector('.lock-card a[target="_blank"]')?.click();
else if(action==='chat'){if(panic)togglePanic(false);}
else if(['contacts','task','cloud'].includes(action)){if(!panic)togglePanic(true);}
else if(action==='composer'){root.querySelector('[data-work-composer] input')?.focus();notice('Nhập ghi chú công việc tại ô tin nhắn.');}
const row=e.target.closest('[data-work-row]');if(row&&!panic)selectRow(row);
});
root.addEventListener('focusin',e=>{const row=e.target.closest('[data-work-row]');if(row)selectRow(row);});
root.addEventListener('change',e=>{
if(e.target.matches('[data-work-jump]')&&!panic){const real=$('#chapter-jump');real.value=e.target.value;real.dispatchEvent(new Event('change',{bubbles:true}));root.classList.remove('drawer-open');}
if(e.target.matches('[data-work-font]')){const p=prefs();p.fontSize=Number(e.target.value);write(KEY,p);applyFont();progress();}
});
root.addEventListener('input',e=>{
if(e.target.matches('[data-work-search]')){const q=e.target.value.trim().toLocaleLowerCase('vi');scroll.querySelectorAll('[data-work-row]').forEach(row=>row.classList.toggle('work-search-match',!!q&&row.querySelector('.excel-story').textContent.toLocaleLowerCase('vi').includes(q)));if(q)scroll.querySelector('.work-search-match')?.scrollIntoView({block:'center'});}
if(e.target.matches('[data-work-conversations]')){const q=e.target.value.toLocaleLowerCase('vi');root.querySelectorAll('[data-work-conversation]').forEach(el=>{el.hidden=!el.textContent.toLocaleLowerCase('vi').includes(q);});}
});
// Delegate authentication and rewards to existing handlers; no duplicate unlock logic.
root.addEventListener('submit',e=>{
e.preventDefault();
if(e.target.matches('[data-work-unlock]')&&!panic){
const real=$('#pass-input'),form=$('#unlock-form');if(!real||!form)return;
real.value=e.target.querySelector('input').value;real.dispatchEvent(new Event('input',{bubbles:true}));form.requestSubmit();
const status=root.querySelector('[data-work-auth-status]');if(status)status.textContent=$('#pass-err')?.textContent.trim()?'Mã truy cập chưa đúng. Vui lòng kiểm tra lại.':'Đang xác thực…';
}
if(e.target.matches('[data-work-composer]')&&!panic){const input=e.target.querySelector('input');if(!input.value.trim()||input.value.trim().toLowerCase()==='next'){input.value='';navigate(1);}else{notice('Đã lưu ghi chú trên thiết bị.');write(KEY+'_draft',input.value,true);}}
});
document.addEventListener('keydown',e=>{
if(skin==='off'||e.repeat||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||document.documentElement.classList.contains('scd-privacy-pending'))return;
if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();menu.hidden=true;if(panic)togglePanic(false);else{const now=performance.now();if(lastEscape&&now-lastEscape<=600)togglePanic(true);else lastEscape=now;}}
else if(['`','ArrowLeft','ArrowRight'].includes(e.key)&&!e.target.closest?.('input,textarea,select,[contenteditable="true"]')){e.preventDefault();e.stopImmediatePropagation();if(e.key==='`')togglePanic();else navigate(e.key==='ArrowLeft'?-1:1);}
},true);
new MutationObserver(schedule).observe(content,{childList:true,subtree:true,characterData:true});
if($('#scd-coin-bar'))new MutationObserver(updateClaim).observe($('#scd-coin-bar'),{childList:true,subtree:true,attributes:true,characterData:true});
window.addEventListener('scd-reader-chapter',schedule);
window.addEventListener('scd-work-preferences',e=>{
  const p=prefs();
  if(e.detail?.activate)setSkin(p.skin,true);
  else if(read(SESSION,null,true)!=='off')setSkin(p.autoWorkHours&&workHours()?preferred():p.skin);
});
window.addEventListener('storage',e=>{if(e.key===KEY){const p=prefs();if(read(SESSION,null,true)==='off'){applyFont();return;}setSkin(p.autoWorkHours&&workHours()&&p.skin==='off'?preferred():p.skin);}});
window.addEventListener('resize',progress,{passive:true});
new MutationObserver(()=>{if(skin!=='off'&&!document.documentElement.classList.contains('scd-privacy-pending')&&document.title!==neutralTitle())metadata();}).observe($('title'),{childList:true});
ready=true;setSkin(skin);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
