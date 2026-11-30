import {createClient} from '@supabase/supabase-js';
import {filterProducts} from './product-filters.js';
import './style.css';
const app=document.querySelector('#app');
const url=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_ANON_KEY;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safe=(s,https=false)=>{try{const u=new URL(s);return (https?u.protocol==='https:':['http:','https:'].includes(u.protocol))?u.href:''}catch{return ''}};
const accountEmail=username=>username+'@mi-santa-secreto.invalid';
let authMode='login',accountOpen=false;
let registrationEmail='',showVerificationReminder=false;
const recoverySessionKey='amigo-secreto:password-recovery';
let recoveryUserId=null;
const verifiedEmail=user=>user?.email_confirmed_at&&user.email&&!/\.invalid$/i.test(user.email);
const money=x=>x==null?'Sin precio':new Intl.NumberFormat('es-SV',{style:'currency',currency:'USD'}).format(x);
let invite=new URLSearchParams(location.search).get('invite');
const pageSizes=[5,10,15];
let pageSize=5,page=0;
const catalogStores={siman:'SIMAN',walmart:'Walmart'};
const defaultProductFilters={audience:'',min:null,max:null};
let productFilters=defaultProductFilters;
const matchingProducts=()=>filterProducts(products,productFilters);
let tabRefreshPending=false;
let exchangeEdit=null;
let client,user,exchange,groups=[],tab='home',products=[],search='',busy=false,notice='',selected=null;
const heading=(title,desc='')=>`<div class="heading"><h1>${title}</h1>${desc?`<p>${desc}</p>`:''}</div>`;
const btn=(label,action,cls='')=>`<button type="button" class="${cls}" data-action="${action}">${label}</button>`;
const form=(id,inner,label)=>`<form id="${id}">${inner}<button type="submit">${label}</button></form>`;
const field=(label,name,type='text',attrs='')=>`<label>${label}<input name="${name}" type="${type}" ${attrs}></label>`;
const rpc=async(name,args={})=>{
  const {data,error}=await client.rpc(name,args);
  if(error?.code==='23505'&&error.message.includes('members_exchange_display_name_key')){
    throw Error('Ese nombre ya está en este intercambio. Escribe otro para unirte.');
  }
  if(error)throw Error(error.message);
  return data;
};
const shell=(content,recovery=false)=>`<header><div class="brand"><img class="logo" src="/icons/tree.png" width="26" height="26" alt=""> <span>Amigo Secreto <span aria-hidden="true">🎅</span></span></div>${user&&!recovery?'<div class="account-nav">'+btn('Cuenta','account','ghost '+(verifiedEmail(user)?'account-verified':'account-unverified'))+btn('Salir','logout','ghost')+'</div>':''}</header><main>${notice?`<div class="notice" role="status">${esc(notice)}</div>`:''}${content}</main>${exchange&&!accountOpen&&!recovery?`<nav>${[['home','Inicio'],['search','Buscar'],['wishlist','Mi lista'],['match','Mi Amigo secreto'],['family','Intercambio']].map(([id,label])=>`<button data-action="tab:${id}" class="${tab===id?'active':''}"><img src="/icons/${id}.png" width="28" height="28" alt="">${label}</button>`).join('')}</nav>`:''}`;
function renderAuth(){
  const registering=authMode==='register';
  if(authMode==='recover'){
    app.innerHTML=shell(`<section class="auth-card">
      ${heading('Recupera tu contraseña','Usa el correo verificado de tu cuenta. Abre el enlace en el mismo navegador.')}
      ${form('recover',field('Correo electrónico','email','email','required maxlength="254" autocomplete="email"'),'Enviar enlace')}
      ${btn('Volver a iniciar sesión','back-to-login','ghost')}
    </section>`);
    return;
  }
  const username=`<div class="search-label">
    <label for="register-username">Usuario</label>
    <button type="button" class="search-help" data-action="username-help" aria-label="Reglas del usuario" aria-expanded="false" aria-controls="username-hint">?</button>
  </div>
  <p id="username-hint" hidden>De 5 a 30 caracteres. Puedes usar letras de A a Z, mayúsculas o minúsculas, números, guiones y guiones bajos. Evita espacios, tildes y otros símbolos.</p>
  <input id="register-username" name="username" type="text" required minlength="5" maxlength="30" pattern="[A-Za-z0-9_\\-]{5,30}" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="Ej. JohnDoe" aria-describedby="username-hint username-errors">
  <ul id="username-errors" class="username-errors" aria-live="polite" hidden></ul>`;
  const fields=registering
    ? field('Correo (opcional)','email','email','maxlength="254" autocomplete="email"')+username
    : field('Usuario o correo','username','text','required autocomplete="username" autocapitalize="none" maxlength="254"');
  const switchMode=registering
    ? btn('Ya tengo cuenta','auth-mode','secondary')
    : `${btn('¿Olvidaste tu contraseña?','open-recovery','ghost recovery-link')}<div class="auth-divider">o</div><div class="auth-switch"><span>Si no tienes cuenta</span>${btn('Crear una cuenta','auth-mode','secondary')}</div>`;
  const trees=Array.from({length:12},()=>'<img src="/icons/tree.png" alt="">').join('');
  app.innerHTML=shell(`<div class="falling-trees" aria-hidden="true">${trees}</div><section class="auth-card">
    ${heading(registering?'Crea tu cuenta':'Inicia sesión')}
    ${form(authMode,fields+passwordField(registering),registering?'Crear cuenta':'Entrar')}
    ${switchMode}
  </section>`);
}

function render(){
  if(recoveryUserId&&user?.id===recoveryUserId){
    app.innerHTML=shell(`<section class="auth-card">
      ${heading('Elige una nueva contraseña')}
      ${form('reset-password',passwordField(true,'Nueva contraseña')+
        field('Confirmar contraseña','confirmation','password','required minlength="12" maxlength="72" autocomplete="new-password"'),'Guardar contraseña')}
      ${btn('Cancelar','cancel-recovery','ghost')}
    </section>`,true);
  }else renderPage();
  const editDialog=app.querySelector('#edit-exchange-dialog');
  if(editDialog&&exchangeEdit?.id===selected)editDialog.showModal();
  if(showVerificationReminder&&user&&!verifiedEmail(user)){
    app.insertAdjacentHTML('beforeend',`<dialog class="verification-dialog" aria-labelledby="verification-reminder">
      <p id="verification-reminder">Si quieres cambiar tu contraseña, tendrás que verificar tu cuenta.</p>
      <p>Si no agregaste un correo al registrarte, no podrás cambiar tu contraseña hasta agregarlo y verificarlo. Recuérdala bien.</p>
      <div class="dialog-actions">${btn('Entendido','dismiss-verification','secondary')}${btn('Ir a Cuenta','account')}</div>
    </dialog>`);
    app.querySelector('.verification-dialog').showModal();
  }
  showVerificationReminder=false;
}

function renderPage(){if(!client){app.innerHTML=shell(heading('¡Casi listo!','Configura las variables de Supabase siguiendo el README.'));return}if(!user){renderAuth();return}if(accountOpen){renderAccount();return}if(!exchange){app.innerHTML=shell(`${heading('Mis intercambios')}${invite?`<section class="invite-card"><div class="exchange-card-header"><h2>¡Has sido invitado!</h2><button type="button" class="exchange-trash" data-action="discard-invite" aria-label="Rechazar invitación"><span aria-hidden="true">🗑</span></button></div>${form('join',field('Tu nombre','name','text','required maxlength="80"'),'Unirme al intercambio')}</section>`:''}${groups.map(g=>`<section class="group"><h2>${esc(g.name)}</h2>${btn('Abrir','open:'+g.id)}</section>`).join('')}<section><h2>Crear intercambio</h2>${form('create',field('Nombre del intercambio','name','text','required maxlength="100" placeholder="Navidad en familia"')+field('Tu nombre','member','text','required maxlength="80"')+field('Presupuesto USD','budget','number','required min="0" max="99999999" step="0.01" value="30"')+field('Fecha','date','date','class="exchange-date" required value="2026-12-24"'),'Crear intercambio')}</section>`);return}
const me=exchange.members.find(m=>m.id===user.id),recipient=exchange.members.find(m=>m.id===exchange.recipient),mine=exchange.gifts.filter(g=>g.user_id===user.id);
let body='';if(tab==='home'){const days=Math.max(0,Math.ceil((new Date(exchange.date+'T00:00:00-06:00')-Date.now())/86400000));body=`${heading('¡Hola, '+esc(me?.name)+'!','Esta Navidad, regalemos momentos especiales.')}<div class="hero"><h2>${esc(exchange.name)}</h2><div class="count">${days}<small> días</small></div><p>🎄 ${esc(exchange.date)} · ${money(exchange.budget)}</p><span class="ornament">❄</span></div><section><h2>Tu amigo secreto</h2><p>${exchange.drawn?'¡Tu asignación está lista!':'El sorteo todavía no se ha realizado.'}</p>${btn('Descubrir mi persona','tab:match')}</section><section><h2>Tu lista de deseos</h2><p>${mine.length} regalos agregados</p>${btn('Explorar regalos','tab:search','secondary')}</section>`}
if(tab==='wishlist')body=heading('Mi lista de deseos','Agrega regalos de cualquier tienda.')+giftList(mine,true)+`<section><h2>Agregar por enlace</h2>${giftForm()}</section>`;
if(tab==='match')body=heading('Mi Amigo secreto')+`<div class="hero"><h2>${recipient?'🎁 '+esc(recipient.name):'El misterio continúa'}</h2><p>${recipient?'¡No reveles el secreto!':'Espera a que el organizador realice el sorteo.'}</p></div>`+(recipient?'<h2>Su lista de deseos</h2>'+giftList(exchange.gifts.filter(g=>g.user_id===recipient.id),false):'');
if(tab==='search')body=renderSearch();
if(tab==='family'){
const status=exchange.drawn?'Sorteo realizado':'Sorteo no realizado';
const actions=exchange.admin?`<details class="exchange-actions">
  <summary aria-label="Opciones del intercambio"><span aria-hidden="true">⋯</span></summary>
  <div class="exchange-actions-panel">
    ${btn('Editar intercambio','open-edit-exchange','ghost')}
    ${btn('Borrar intercambio','open-delete-exchange','ghost exchange-action-danger')}
  </div>
</details>`:'';
body=heading('Intercambio')+`<section><div class="exchange-card-header"><div class="exchange-card-title"><h2>${esc(exchange.name)}</h2><span class="draw-status ${exchange.drawn?'draw-status-done':'draw-status-pending'}">${status}</span></div>${actions}</div><p>${money(exchange.budget)} · ${esc(exchange.date)}</p>${btn('Actualizar participantes','reload','secondary')}${exchange.members.map(m=>`<div class="member"><span class="avatar">${esc(m.name.slice(0,1).toUpperCase())}</span>${esc(m.name)} ${m.id===user.id?'<small> (Tú)</small>':''}${exchange.admin&&!exchange.drawn&&m.id!==user.id?btn('Quitar participante','kick:'+m.id,'secondary'):''}</div>`).join('')}</section>`+(exchange.admin&&!exchange.drawn?`<section><h2>Invitar a la familia</h2>${btn('Compartir por WhatsApp','invite')}${btn('Copiar invitación','copy','secondary')}</section><section><h2>Exclusiones</h2><p>Evita que una persona le regale a otra. Agrega ambas direcciones si es necesario.</p>${exclusionForm(exchange.members)}${exchange.exclusions.map(x=>`<div class="member">${esc(exchange.members.find(m=>m.id===x.giver)?.name)} → ${esc(exchange.members.find(m=>m.id===x.recipient)?.name)} ${btn('Quitar','remove:'+x.giver+':'+x.recipient,'secondary')}</div>`).join('')}</section><section><h2>Realizar sorteo</h2><p>Esta acción es definitiva. Confirma que todos se hayan unido.</p>${btn('Realizar sorteo','draw')}</section>`:'')+(!exchange.admin&&!exchange.drawn?`<section>${btn('Salir del intercambio','leave','secondary')}</section>`:'')+btn('Ver otros intercambios','groups','secondary')+(exchange.admin?`<dialog id="delete-exchange-dialog" aria-labelledby="delete-exchange-title" aria-describedby="delete-exchange-description">
  <h2 id="delete-exchange-title">¿Estás seguro de querer eliminar el intercambio «${esc(exchange.name)}»?</h2>
  <p id="delete-exchange-description">También se eliminarán las listas de deseos y las asignaciones.</p>
  <div class="dialog-actions">
    <button type="button" class="secondary" data-action="cancel-delete-exchange" autofocus>Cancelar</button>
    ${btn('Eliminar','delete-exchange','danger')}
  </div>
</dialog>`+editExchangeDialog():'');
}
app.innerHTML=shell(body);}
function editExchangeDialog(){
  const draft=exchangeEdit?.id===selected?exchangeEdit:exchange;
  return `<dialog id="edit-exchange-dialog" aria-labelledby="edit-exchange-title">
    <h2 id="edit-exchange-title">Editar intercambio</h2>
    ${exchangeEdit?.id===selected&&notice?`<p class="notice" role="alert">${esc(notice)}</p>`:''}
    <form id="edit-exchange">
      ${field('Presupuesto máximo (USD)','budget','number',`required min="0" max="99999999.99" step="0.01" inputmode="decimal" value="${esc(draft.budget)}"`)}
      ${field('Fecha del intercambio','date','date',`class="exchange-date" required min="0001-01-01" max="9999-12-31" value="${esc(draft.date)}"`)}
      <div class="dialog-actions">
        ${btn('Cancelar','cancel-edit-exchange','secondary')}
        <button type="submit">Guardar cambios</button>
      </div>
    </form>
  </dialog>`;
}

function cancelExchangeEdit(){
  if(busy)return;
  exchangeEdit=null;
  notice='';
  render();
  app.querySelector('.exchange-actions summary')?.focus();
}

app.addEventListener('cancel',event=>{
  if(event.target.id!=='edit-exchange-dialog')return;
  event.preventDefault();
  cancelExchangeEdit();
},true);

function renderSearch(){
  const matches=matchingProducts();
  const first=page*pageSize;
  const pageCount=Math.ceil(matches.length/pageSize);
  const hasAudience=products.some(product=>product.audience);
  const audienceOptions=[['','Todos'],['men','Hombre'],['women','Mujer'],['unisex','Unisex']];
  const filters=`<form id="product-filters" class="product-filters">
    ${hasAudience?`<label>Para quién<select name="audience">${audienceOptions.map(([value,label])=>
      `<option value="${value}" ${productFilters.audience===value?'selected':''}>${label}</option>`).join('')}</select></label>`:''}
    ${field('Precio mín. (USD)','min','number',`min="0" step="0.01" inputmode="decimal" value="${productFilters.min??''}"`)}
    ${field('Precio máx. (USD)','max','number',`min="0" step="0.01" inputmode="decimal" value="${productFilters.max??''}"`)}
    <div class="product-filter-actions"><button type="submit" class="secondary">Aplicar filtros</button>
      ${btn('Limpiar','clear-product-filters','ghost')}</div>
  </form>`;
  const pageSizeControls=matches.length?`<div class="result-sizes" role="group" aria-label="Productos por página" id="product-results-start" tabindex="-1">${pageSizes.map(size=>
    `<button type="button" data-action="product-size:${size}" aria-pressed="${size===pageSize}" aria-label="${size} productos por página">${size}</button>`).join('')}</div>`:'';
  const pageButtons=pageCount>1?`<div class="result-navigation" role="group" aria-label="Páginas de resultados">
    <button type="button" data-action="product-prev" ${page===0?'disabled':''}>‹ Anterior</button>
    <button type="button" data-action="product-next" ${page+1>=pageCount?'disabled':''}>Siguiente ›</button></div>`:'';
  const results=matches.length?`<div class="product-grid">${matches.slice(first,first+pageSize).map(p=>`<article>
    ${safe(p.image,true)?`<img loading="lazy" referrerpolicy="no-referrer" src="${esc(safe(p.image,true))}" alt="">`:''}
    <h3>${esc(p.name)}</h3>
    ${p.brand?`<p class="product-brand">${esc(p.brand)}</p>`:''}
    ${p.description?`<p class="product-description">${esc(p.description)}</p>`:''}
    <p class="product-price">${money(p.price)}</p>
    ${btn('♡ Guardar','product:'+products.indexOf(p))}
    <a href="${esc(safe(p.url))}" target="_blank" rel="noopener noreferrer">Ver tienda</a>
  </article>`).join('')}</div>`:products.length?`<p role="status">Ningún resultado coincide con estos filtros.</p>`:'';
  const searchForm=`<form id="search">
    <div class="search-label">
      <label for="catalog-query">¿Qué estás buscando?</label>
      <button class="search-help" type="button" data-action="search-help" aria-label="Ayuda sobre la búsqueda" aria-expanded="false" aria-controls="catalog-help">?</button>
    </div>
    <p id="catalog-help" hidden>Si no encuentras el producto en el catálogo, pega el enlace de la tienda en «Agregar desde cualquier tienda».</p>
    <div class="catalog-query-row">
      <input id="catalog-query" name="query" type="search" maxlength="100" value="${esc(search)}">
      <button type="button" class="ghost catalog-clear" data-action="clear-catalog-search" aria-label="Limpiar búsqueda" ${search?'':'disabled'}>×</button>
    </div>
    <div class="catalog-search-actions">
      ${Object.entries(catalogStores).map(([id,name])=>`<button type="submit" value="${id}">Buscar en ${name}</button>`).join('')}
    </div>
  </form>`;
  return heading('Encuentra tu regalo','Busca productos de SIMAN y Walmart El Salvador.')+`<section>${searchForm}<div class="stores">${[['RadioShack','https://www.radioshackla.com/elsalvador/'],['Walmart','https://www.walmart.com.sv/']].map(([n,url])=>`<a class="store" href="${url}" target="_blank" rel="noopener noreferrer">${n} ↗</a>`).join('')}</div>${products.length?filters:''}</section>${pageSizeControls}${results}${pageButtons}
    <section><h2>Agregar desde cualquier tienda</h2>${giftForm()}</section>`;
}

function passwordField(registering,label='Contraseña'){
  const inputAttributes=registering?'minlength="12" maxlength="72" autocomplete="new-password"':'autocomplete="current-password"';
  return `<label for="login-password">${label}</label><div class="password-input"><input id="login-password" name="password" type="password" required ${inputAttributes}><button type="button" data-action="password-visibility" aria-label="Mostrar contraseña" aria-pressed="false" aria-controls="login-password"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/><path class="eye-slash" d="m4 4 16 16"/></svg></button></div>`;
}

function renderAccount(){
  const hasVerifiedEmail=verifiedEmail(user);
  const legacyLogin=user.app_metadata?.registration_username?.toLowerCase()!==user.app_metadata?.login_id
    ? user.app_metadata?.login_id : '';
  const loginDetails=legacyLogin&&!hasVerifiedEmail?`<p>Usuario de acceso <strong>${esc(legacyLogin)}</strong></p>`:'';
  const currentPassword=field('Contraseña actual','current','password','required autocomplete="current-password"');
  const details=hasVerifiedEmail
    ? `<p>Correo verificado: <strong>${esc(user.email)}</strong></p>`+form('account-password',currentPassword+field('Nueva contraseña','password','password','required minlength="12" maxlength="72" autocomplete="new-password"'),'Cambiar contraseña')
    : '<p>Verifica tu correo para usarlo al iniciar sesión y habilitar el cambio de contraseña.</p>'+form('account-email',field('Correo electrónico','email','email',`required maxlength="254" autocomplete="email" value="${esc(user.new_email||registrationEmail||user.app_metadata?.registration_email)}"`)+currentPassword,'Enviar enlace de verificación');
  app.innerHTML=shell(heading('Mi cuenta')+`<section>${loginDetails}${details}</section>
  <div class="account-actions">${btn('Volver','account-back','secondary')}${btn('Borrar mi cuenta','open-delete-account','danger')}</div>
  <dialog class="account-delete-dialog" aria-labelledby="delete-account-title" aria-describedby="delete-account-details">
    <h2 id="delete-account-title">Borrar mi cuenta</h2>
    <p id="delete-account-details">Si de verdad quieres borrar tu cuenta, escribe <strong>soy grinch</strong> para borrarla. Se borrarán tus listas de deseos y los intercambios que organizas sin otros participantes. Si organizas un intercambio compartido, otro participante quedará a cargo. Los sorteos hechos conservarán tu lugar sin tu nombre.</p>
    <form id="delete-account">
      <label for="account-confirmation">Escribe soy grinch</label>
      <input id="account-confirmation" name="confirmation" type="text" required pattern="soy grinch" autocomplete="off" autocapitalize="none" spellcheck="false">
      <div class="dialog-actions">
        <button type="button" class="secondary" data-action="cancel-delete-account" autofocus>Cancelar</button>
        <button type="submit" class="danger" disabled>Borrar mi cuenta</button>
      </div>
    </form>
  </dialog>`);
}

function giftForm(){return form('gift',field('Nombre','name','text','required maxlength="200"')+field('Enlace del producto','url','url','required maxlength="2048" placeholder="https://"')+field('Precio USD (opcional)','price','number','min="0" max="99999999" step="0.01"')+field('Talla, color o notas','note','text','maxlength="500"'),'♡ Agregar regalo')}
function giftList(items,own){return items.length?items.map(g=>`<section class="gift">${safe(g.image,true)?`<img src="${esc(safe(g.image,true))}" loading="lazy" referrerpolicy="no-referrer" alt="">`:'<span class="gift-icon">🎁</span>'}<div><h3>${esc(g.name)}</h3><strong>${money(g.price)}</strong><p>${esc(g.note)}</p>${safe(g.url)?`<a href="${esc(safe(g.url))}" target="_blank" rel="noopener noreferrer">Ver producto ↗</a>`:''}${own?btn('Eliminar','delete:'+g.id,'ghost'):''}</div></section>`).join(''):'<section><p>Esta lista todavía está vacía.</p></section>'}
async function refresh(){
  groups=await rpc('my_exchanges');
  if(invite){
    const code=invite, viewer=user?.id;
    if(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(code)){
      const memberExchange=await rpc('my_exchange_for_invite',{p_invite:code});
      if(memberExchange){
        const memberView=await rpc('exchange_view',{p_id:memberExchange});
        if(invite!==code||user?.id!==viewer)return;
        selected=memberExchange;
        exchange=memberView;
        tab='home';
        accountOpen=false;
        clearInvite();
        notice='Ya formas parte de este intercambio.';
        return;
      }
    }else{
      clearInvite();
      notice='Esta invitación no es válida.';
    }
  }
  if(selected&&!groups.some(group=>group.id===selected)){
    selected=null;
    exchange=null;
    tab='home';
    notice='Ya no perteneces a este intercambio.';
  }
  if(selected)exchange=await rpc('exchange_view',{p_id:selected});
}
async function run(fn){if(busy)return;busy=true;notice='';app.setAttribute('aria-busy','true');try{await fn()}catch(e){notice=e.message||'Ocurrió un error.'}finally{busy=false;app.removeAttribute('aria-busy');render();if(tabRefreshPending){tabRefreshPending=false;if(user&&selected)void run(refresh);}}}
function inviteLink(){const u=new URL(location.origin);u.searchParams.set('invite',exchange.invite);return u.href}
function exclusionForm(members){
  if(members.length<2)return '<p>Agrega al menos dos participantes para crear una exclusión.</p>';
  const options=members.map(({id,name})=>`<option value="${id}">${esc(name)}</option>`).join('');
  const recipients=members.map(({id,name},index)=>`<option value="${id}" ${index===0?'disabled':''}>${esc(name)}</option>`).join('');
  return form('exclude',`<label>Quien regala<select name="giver" required>${options}</select></label>
    <label>No puede regalar a<select name="recipient" required>
      <option value="" selected disabled>Elige a otra persona</option>${recipients}
    </select></label>`,'Agregar exclusión');
}

app.addEventListener('change',e=>{
  const giver=e.target;
  if(giver.name!=='giver'||giver.form?.id!=='exclude')return;
  const recipient=giver.form.elements.namedItem('recipient');
  if(recipient.value===giver.value)recipient.value='';
  for(const option of recipient.options){
    option.disabled=!option.value||option.value===giver.value;
  }
});

function clearInvite(){
  const pageUrl=new URL(location.href);
  pageUrl.searchParams.delete('invite');
  history.replaceState(null,'',pageUrl);
  invite=null;
}

function clearCatalogSearch(){
  search='';
  products=[];
  productFilters=defaultProductFilters;
  page=0;
  notice='';
}

app.addEventListener('input',e=>{
  if(e.target.id==='catalog-query'){
    app.querySelector('.catalog-clear').disabled=!(e.target.value||search);
    return;
  }
  if(e.target.id==='account-confirmation'){
    e.target.form.querySelector('button[type="submit"]').disabled=e.target.value!=='soy grinch';
    return;
  }
  if(e.target.id!=='register-username')return;
  const value=e.target.value;
  const issues=[];
  if(/\s/.test(value))issues.push('No se permiten espacios.');
  if(/[^A-Za-z0-9_\s-]/.test(value))issues.push('Solo se permiten letras de A a Z, números, guiones y guiones bajos.');
  if(value&&value.length<5)issues.push('Escribe al menos 5 caracteres.');
  const list=app.querySelector('#username-errors');
  list.innerHTML=issues.map(issue=>`<li>${issue}</li>`).join('');
  list.hidden=issues.length===0;
  e.target.setAttribute('aria-invalid',String(issues.length>0));
  e.target.setCustomValidity(issues[0]||'');
});

document.addEventListener('click',event=>{
  const menu=app.querySelector('.exchange-actions[open]');
  if(menu&&!menu.contains(event.target))menu.open=false;
});
app.addEventListener('keydown',event=>{
  const menu=event.target.closest('.exchange-actions[open]');
  if(event.key!=='Escape'||!menu)return;
  event.preventDefault();
  menu.open=false;
  menu.querySelector('summary').focus();
});

app.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b)return;const [a,x,y]=b.dataset.action.split(':');if(a==='auth-mode'&&!busy){authMode=authMode==='login'?'register':'login';notice='';render();return}if(a==='password-visibility'){
  const input=app.querySelector('#login-password');
  const visible=input.type==='password';
  input.type=visible?'text':'password';
  b.setAttribute('aria-pressed',String(visible));
  b.setAttribute('aria-label',visible?'Ocultar contraseña':'Mostrar contraseña');
  return;
}
if((a==='open-recovery'||a==='back-to-login')&&!busy&&!user){
  authMode=a==='open-recovery'?'recover':'login';
  notice='';
  render();
  return;
}
if(a==='cancel-recovery'){
  if(recoveryUserId&&user?.id===recoveryUserId)run(()=>finishPasswordRecovery(''));
  return;
}
if(a==='clear-catalog-search'){
  if(!busy){
    clearCatalogSearch();
    render();
    app.querySelector('#catalog-query')?.focus();
  }
  return;
}
if(a==='clear-product-filters'){
  if(!busy){productFilters=defaultProductFilters;page=0;render();}
  return;
}
if(a==='dismiss-verification'){app.querySelector('.verification-dialog').close();return;}
if(a==='open-delete-account'||a==='cancel-delete-account'){
  if(!busy&&user&&accountOpen){
    const dialog=app.querySelector('.account-delete-dialog');
    if(a==='open-delete-account'){
      const form=dialog.querySelector('form');
      form.reset();
      form.querySelector('button[type="submit"]').disabled=true;
      dialog.showModal();
    }else dialog.close();
  }
  return;
}
if(a==='account'||a==='account-back'){
  if(!busy&&user){accountOpen=a==='account';notice='';render();}
  return;
}
if(a==='product-size'){
  const size=Number(x);
  if(busy||!pageSizes.includes(size)||size===pageSize)return;
  pageSize=size;
  page=0;
  render();
  app.querySelector(`[data-action="product-size:${size}"]`)?.focus();
  return;
}
if(a==='product-prev'||a==='product-next'){
  if(busy)return;
  page=Math.max(0,Math.min(Math.ceil(matchingProducts().length/pageSize)-1,page+(a==='product-next'?1:-1)));
  render();
  app.querySelector('#product-results-start')?.focus();
  return;
}
if(a==='search-help'||a==='username-help'){
  const help=app.querySelector(a==='search-help'?'#catalog-help':'#username-hint');
  help.hidden=!help.hidden;
  b.setAttribute('aria-expanded',String(!help.hidden));
  return;
}
if(a==='discard-invite'){
  if(!busy&&user&&invite){
    clearInvite();
    notice='Invitación descartada.';
    render();
  }
  return;
}
if(a==='open-edit-exchange'){
  if(!busy&&exchange?.admin){
    notice='';
    exchangeEdit={id:selected,budget:exchange.budget,date:exchange.date};
    render();
  }
  return;
}
if(a==='cancel-edit-exchange'){
  cancelExchangeEdit();
  return;
}
if(a==='open-delete-exchange'){
  if(!busy&&exchange?.admin){
    const menu=b.closest('.exchange-actions');
    if(menu){
      menu.open=false;
      menu.querySelector('summary').focus();
    }
    app.querySelector('#delete-exchange-dialog').showModal();
  }
  return;
}
if(a==='cancel-delete-exchange'){
  if(!busy)app.querySelector('#delete-exchange-dialog').close();
  return;
}
if(a==='tab'){
  tab=x;
  if(busy){tabRefreshPending=true;render();return;}
  run(refresh);
  return;
}if(a==='invite'){window.open('https://wa.me/?text='+encodeURIComponent('🎄 ¡Únete a nuestro intercambio de amigo secreto! '+inviteLink()),'_blank','noopener,noreferrer');return}run(async()=>{
if(a==='delete-exchange'){
  if(!exchange?.admin||!app.querySelector('#delete-exchange-dialog')?.open)return;
  b.disabled=true;
  await rpc('delete_exchange',{p_id:selected});
  selected=null;
  exchange=null;
  tab='home';
  notice='Intercambio eliminado.';
  await refresh();
  return;
}
if(a==='logout'){const {error}=await client.auth.signOut();if(error)throw error;user=null;exchange=null;selected=null;groups=[];products=[];accountOpen=false;registrationEmail='';return}if(a==='copy'){await navigator.clipboard.writeText(inviteLink());notice='Invitación copiada.';return}if(a==='groups'){selected=null;exchange=null;tab='home';return}if(a==='open'){selected=x;tab='home';await refresh();return}if(a==='reload'){await refresh();return}if(a==='kick'||a==='leave'){
  const leaving=a==='leave';
  const member=leaving?user.id:x;
  if(!confirm(leaving?'¿Salir del intercambio? Se eliminará tu lista de deseos.':'¿Quitar a este participante? Se eliminará su lista de deseos.'))return;
  await rpc('remove_exchange_member',{p_id:selected,p_member:member});
  if(leaving){selected=null;exchange=null;tab='home';}
  notice=leaving?'Saliste del intercambio.':'Participante eliminado.';
  await refresh();
  return;
}
if(a==='draw'){await refresh();if(!selected||!confirm('¿Realizar el sorteo definitivo?'))return;await rpc('draw_exchange',{p_id:selected});tab='match'}if(a==='delete'){if(!confirm('¿Eliminar este regalo?'))return;await rpc('delete_gift',{p_gift:x})}if(a==='remove')await rpc('set_exclusion',{p_id:selected,p_giver:x,p_recipient:y,p_enabled:false});if(a==='product'){const p=products[Number(x)];await rpc('add_gift',{p_id:selected,p_name:p.name,p_url:p.url,p_price:p.price,p_note:[p.brand,p.description].filter(Boolean).join(' · ').slice(0,300),p_image:p.image});notice='Regalo guardado.'}await refresh()})});
app.addEventListener('submit',e=>{e.preventDefault();const f=e.target,d=Object.fromEntries(new FormData(f));run(async()=>{switch(f.id){case 'register':{
  const email=d.email.trim().toLowerCase();
  if(/\.invalid$/i.test(email))throw Error('Ingresa un correo válido.');
  const {error}=await client.functions.invoke('register',{body:{email:email||undefined,username:d.username,password:d.password}});
  if(error){
    const detail=await error.context?.json?.().catch(()=>null);
    throw Error(detail?.error||'No se pudo crear la cuenta.');
  }
  await signIn(d.username,d.password);
  registrationEmail=email;
  if(!email)return;
  try{
    await sendVerification(email);
  }catch{
    notice='Tu cuenta está lista. Puedes usarla y volver a solicitar la verificación desde Cuenta.';
  }
  return;
}
case 'edit-exchange':{
  if(!exchange?.admin||!selected||!f.closest('dialog')?.open||exchangeEdit?.id!==selected)return;
  const id=selected;
  exchangeEdit={id,budget:d.budget,date:d.date};
  const budget=Number(d.budget);
  if(d.budget===''||!Number.isFinite(budget)||budget<0||budget>99999999.99){
    throw Error('Ingresa un presupuesto válido en USD.');
  }
  if(!d.date)throw Error('Ingresa una fecha válida.');
  await rpc('update_exchange_settings',{p_id:id,p_budget:budget,p_date:d.date});
  exchangeEdit=null;
  if(exchange?.id===id)exchange={...exchange,budget,date:d.date};
  notice='Cambios guardados.';
  return;
}
case 'product-filters':{
  const min=d.min===''?null:Number(d.min);
  const max=d.max===''?null:Number(d.max);
  if((min!==null&&(!Number.isFinite(min)||min<0))||(max!==null&&(!Number.isFinite(max)||max<0))){
    throw Error('Ingresa un rango de precios válido.');
  }
  if(min!==null&&max!==null&&min>max)throw Error('El precio mínimo no puede superar al máximo.');
  productFilters={audience:d.audience||'',min,max};
  page=0;
  return;
}
case 'recover':{
  if(authMode!=='recover'||user)return;
  const email=d.email.trim().toLowerCase();
  if(/\.invalid$/i.test(email))throw Error('Ingresa el correo verificado de tu cuenta.');
  const {error}=await client.auth.resetPasswordForEmail(email,{redirectTo:location.origin+'/'});
  if(error&&error.code!=='user_not_found')throw Error('No pudimos enviar el enlace. Intenta más tarde.');
  notice='Si el correo está verificado, recibirás un enlace para restablecer tu contraseña.';
  return;
}
case 'reset-password':{
  if(!recoveryUserId||user?.id!==recoveryUserId||!verifiedEmail(user))return;
  if(d.password!==d.confirmation)throw Error('Las contraseñas no coinciden.');
  if(d.password.length<12||new TextEncoder().encode(d.password).length>72)throw Error('Usa al menos 12 caracteres y un máximo de 72 bytes.');
  const {error}=await client.auth.updateUser({password:d.password});
  if(error?.code==='same_password')throw Error('Elige una contraseña diferente de la anterior.');
  if(error)throw Error('No pudimos guardar la contraseña. Solicita un enlace nuevo si el actual venció.');
  await finishPasswordRecovery('Contraseña actualizada. Inicia sesión con tu nueva contraseña.');
  return;
}
case 'login':
  await signIn(d.username,d.password);
  return;
case 'account-email':{
  if(verifiedEmail(user))throw Error('Tu correo ya está verificado.');
  const email=d.email.trim().toLowerCase();
  if(/\.invalid$/i.test(email))throw Error('Ingresa un correo válido.');
  const {error:loginError}=await client.auth.signInWithPassword({email:user.email,password:d.current});
  if(loginError)throw Error('La contraseña actual no es correcta.');
  registrationEmail=email;
  await sendVerification(email);
  return;
}
case 'delete-account':{
  if(!user||!accountOpen||!app.querySelector('.account-delete-dialog')?.open)return;
  if(d.confirmation!=='soy grinch')throw Error('Escribe soy grinch para confirmar.');
  await rpc('delete_my_account',{p_confirmation:d.confirmation});
  user=null;
  exchange=null;
  selected=null;
  groups=[];
  products=[];
  registrationEmail='';
  accountOpen=false;
  authMode='login';
  tab='home';
  await client.auth.signOut({scope:'local'});
  notice='Tu cuenta fue eliminada.';
  return;
}
case 'account-password':{
  if(!verifiedEmail(user))throw Error('Verifica tu correo antes de cambiar la contraseña.');
  if(new TextEncoder().encode(d.password).length>72)throw Error('La nueva contraseña es demasiado larga.');
  const {error}=await client.auth.updateUser({password:d.password,current_password:d.current});
  if(error)throw Error('No pudimos cambiar la contraseña. Revisa la contraseña actual e intenta de nuevo.');
  notice='Contraseña actualizada.';
  return;
}case 'join':selected=await rpc('join_exchange',{p_invite:invite,p_name:d.name});clearInvite();break;case 'create':selected=await rpc('create_exchange',{p_name:d.name,p_budget:Number(d.budget),p_date:d.date,p_member:d.member});break;case 'gift':if(!safe(d.url))throw Error('Usa un enlace http o https válido.');await rpc('add_gift',{p_id:selected,p_name:d.name,p_url:d.url,p_price:d.price===''?null:Number(d.price),p_note:d.note});tab='wishlist';notice='Regalo guardado.';break;case 'exclude':if(!d.giver||!d.recipient||d.giver===d.recipient)throw Error('Elige a dos personas distintas para la exclusión.');await rpc('set_exclusion',{p_id:selected,p_giver:d.giver,p_recipient:d.recipient,p_enabled:true});break;case 'search':{
  search=d.query.trim();
  if(!search){
    clearCatalogSearch();
    return;
  }
  const catalogStore=e.submitter?.value==='walmart'?'walmart':'siman';
  products=[];
  page=0;
  if(search.length<2)throw Error('Escribe al menos dos caracteres para buscar.');
  const {data,error}=await client.functions.invoke('catalog',{body:{query:search,store:catalogStore}});
  if(error||data?.error){
    notice='El catálogo de '+catalogStores[catalogStore]+' no está disponible. Puedes abrir la tienda o agregar un enlace.';
    return;
  }
  products=data.products||[];
  if(!products.some(product=>product.audience))productFilters={...productFilters,audience:''};
  if(!products.length)notice='No encontramos productos disponibles en '+catalogStores[catalogStore]+'.';
  return;
}}
await refresh()})});
function notifyVerifiedAccount(){
  if(verifiedEmail(user)){
    void client.functions.invoke('verification-receipt').catch(()=>{});
  }
}

async function signIn(identifier,password){
  const login=identifier.trim().toLowerCase();
  const email=login.includes('@')?login:accountEmail(login);
  const {data,error}=await client.auth.signInWithPassword({email,password});
  if(error)throw Error('Los datos de acceso no son correctos.');
  user=data.user;
  authMode='login';
  showVerificationReminder=!verifiedEmail(user);
  notifyVerifiedAccount();
  await refresh();
}

async function sendVerification(email){
  const {error}=await client.auth.updateUser({email},{emailRedirectTo:location.origin+'/'});
  if(error)throw Error('No pudimos enviar el correo de verificación. Intenta más tarde.');
  notice='Revisa tu correo y abre el enlace en este mismo navegador. Después de verificarlo, entra con tu correo y tu contraseña.';
}

async function finishPasswordRecovery(message){
  const {error}=await client.auth.signOut({scope:'local'});
  if(error)throw Error('No pudimos cerrar la sesión. Intenta de nuevo.');
  sessionStorage.removeItem(recoverySessionKey);
  recoveryUserId=null;
  user=null;
  authMode='login';
  notice=message;
}

async function start(){
  if(url&&key){
    const callback=new URLSearchParams(location.search);
    const hash=new URLSearchParams(location.hash.slice(1));
    let initializing=true;
    let recovered=false;
    client=createClient(url,key,{auth:{flowType:'pkce',detectSessionInUrl:false}});
    client.auth.onAuthStateChange((event,session)=>{
      const next=session?.user??null;
      if(event==='PASSWORD_RECOVERY'&&verifiedEmail(next)){
        recovered=true;
        sessionStorage.setItem(recoverySessionKey,next.id);
      }
      if(initializing)return;
      if(event==='SIGNED_OUT'){
        recoveryUserId=null;
        sessionStorage.removeItem(recoverySessionKey);
      }
      if(next?.id===user?.id){user=next;return;}
      user=next;
      accountOpen=false;
      exchange=null;
      selected=null;
      groups=[];
      products=[];
      productFilters=defaultProductFilters;
      if(!busy)setTimeout(()=>{
        if(busy)return;
        if(user&&!recoveryUserId)run(refresh);
        else render();
      },0);
    });

    const code=callback.get('code');
    const hasCallbackError=callback.has('error')||hash.has('error');
    const callbackResult=code&&!hasCallbackError?await client.auth.exchangeCodeForSession(code):null;
    const {data}=await client.auth.getSession();
    user=data.session?.user??null;
    const recoveryId=sessionStorage.getItem(recoverySessionKey);
    recoveryUserId=verifiedEmail(user)&&recoveryId===user.id?recoveryId:null;
    if(!recoveryUserId)sessionStorage.removeItem(recoverySessionKey);

    if(code||hasCallbackError){
      const cleanUrl=new URL(location.pathname,location.origin);
      if(invite)cleanUrl.searchParams.set('invite',invite);
      history.replaceState(null,'',cleanUrl);
      if(callbackResult?.error||hasCallbackError){
        notice='El enlace es inválido, venció o se abrió en otro navegador. Solicita uno nuevo.';
      }else if(!recovered&&verifiedEmail(user)){
        accountOpen=true;
        notice='Correo verificado.';
        notifyVerifiedAccount();
      }
    }

    if(user&&!recoveryUserId)try{await refresh();}catch(error){notice=error.message;}
    initializing=false;
  }
  render();
  if(import.meta.env.PROD&&'serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(console.error);
}
start().catch(error=>{notice=error.message;render()});
