import {createClient} from '@supabase/supabase-js';
import './style.css';
const app=document.querySelector('#app');
const url=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_ANON_KEY;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safe=(s,https=false)=>{try{const u=new URL(s);return (https?u.protocol==='https:':['http:','https:'].includes(u.protocol))?u.href:''}catch{return ''}};
const accountEmail=username=>username+'@mi-santa-secreto.invalid';
let authMode='login';
const money=x=>x==null?'Sin precio':new Intl.NumberFormat('es-SV',{style:'currency',currency:'USD'}).format(x);
const callbackParams=new URLSearchParams(location.search);
const callbackHash=new URLSearchParams(location.hash.slice(1));
const pendingInviteKey='mi-amigo-google-invite';
let invite=callbackParams.get('invite');
const pageSizes=[5,10,15];
let pageSize=5,page=0;
let tabRefreshPending=false;
let client,user,exchange,groups=[],tab='home',products=[],search='',busy=false,notice='',selected=null;
const heading=(small,title,desc='')=>`<div class="heading"><span class="eyebrow">${small}</span><h1>${title}</h1>${desc?`<p>${desc}</p>`:''}</div>`;
const btn=(label,action,cls='')=>`<button type="button" class="${cls}" data-action="${action}">${label}</button>`;
const form=(id,inner,label)=>`<form id="${id}">${inner}<button type="submit">${label}</button></form>`;
const field=(label,name,type='text',attrs='')=>`<label>${label}<input name="${name}" type="${type}" ${attrs}></label>`;
const rpc=async(name,args={})=>{const {data,error}=await client.rpc(name,args);if(error)throw Error(error.message);return data};
const shell=content=>`<header><div class="brand"><img class="logo" src="/icons/tree.png" width="26" height="26" alt=""> MI AMIGO SECRETO</div>${user?btn('Salir','logout','ghost'):''}</header><main>${notice?`<div class="notice" role="status">${esc(notice)}</div>`:''}${content}</main>${exchange?`<nav>${[['home','Inicio'],['search','Buscar'],['wishlist','Mi lista'],['match','Mi Amigo secreto'],['family','Intercambio']].map(([id,label])=>`<button data-action="tab:${id}" class="${tab===id?'active':''}"><img src="/icons/${id}.png" width="28" height="28" alt="">${label}</button>`).join('')}</nav>`:''}`;
function render(){if(!client){app.innerHTML=shell(heading('CONFIGURACIÓN','¡Casi listo!','Configura las variables de Supabase siguiendo el README.'));return}if(!user){app.innerHTML=shell(`<div class="hero intro"><span class="eyebrow">LA MAGIA DE REGALAR</span><h1>Navidad en familia.</h1><p>Un pequeño secreto, una gran ilusión.</p><img class="ornament ornament-tree" src="/icons/tree.png" width="145" height="145" alt=""></div><section>${heading('BIENVENIDO',authMode==='register'?'Crea tu cuenta':'Inicia sesión',authMode==='register'?'Guarda tu contraseña. La cuenta no usa correo ni ofrece recuperación.':'Usa tu nombre de usuario y contraseña.')}${form(authMode,field('Usuario','username','text','required minlength="4" maxlength="30" pattern="[a-z0-9_\\-]{4,30}" autocomplete="username" autocapitalize="none"')+field('Contraseña','password','password',authMode==='register'?'required minlength="12" maxlength="72" autocomplete="new-password"':'required autocomplete="current-password"'),authMode==='register'?'Crear cuenta':'Entrar')}${btn(authMode==='register'?'Ya tengo cuenta':'Crear una cuenta','auth-mode','secondary')}${btn('Continuar con Google','google-login','secondary')}</section>`);return}if(!exchange){app.innerHTML=shell(`${heading('TU NAVIDAD','Mis intercambios')}${invite?`<section><h2>¡Estás invitado!</h2>${form('join',field('Tu nombre','name','text','required maxlength="80"'),'Unirme al intercambio')}</section>`:''}${groups.map(g=>`<section class="group"><h2>${esc(g.name)}</h2>${btn('Abrir','open:'+g.id)}</section>`).join('')}<section><h2>Crear intercambio</h2>${form('create',field('Nombre del intercambio','name','text','required maxlength="100" placeholder="Navidad en familia"')+field('Tu nombre','member','text','required maxlength="80"')+field('Presupuesto USD','budget','number','required min="0" max="99999999" step="0.01" value="30"')+field('Fecha','date','date','required value="2026-12-24"'),'Crear intercambio')}</section>`);return}
const me=exchange.members.find(m=>m.id===user.id),recipient=exchange.members.find(m=>m.id===exchange.recipient),mine=exchange.gifts.filter(g=>g.user_id===user.id);
let body='';if(tab==='home'){const days=Math.max(0,Math.ceil((new Date(exchange.date+'T00:00:00-06:00')-Date.now())/86400000));body=`${heading('LA MAGIA DE REGALAR','¡Hola, '+esc(me?.name)+'!','Esta Navidad, regalemos momentos especiales.')}<div class="hero"><span class="eyebrow">INTERCAMBIO FAMILIAR</span><h2>${esc(exchange.name)}</h2><div class="count">${days}<small> días</small></div><p>🎄 ${esc(exchange.date)} · ${money(exchange.budget)}</p><span class="ornament">❄</span></div><section><h2>Tu amigo secreto</h2><p>${exchange.drawn?'¡Tu asignación está lista!':'El sorteo todavía no se ha realizado.'}</p>${btn('Descubrir mi persona','tab:match')}</section><section><h2>Tu lista de deseos</h2><p>${mine.length} regalos agregados</p>${btn('Explorar regalos','tab:search','secondary')}</section>`}
if(tab==='wishlist')body=heading('TUS FAVORITOS','Mi lista de deseos','Agrega regalos de cualquier tienda.')+giftList(mine,true)+`<section><h2>Agregar por enlace</h2>${giftForm()}</section>`;
if(tab==='match')body=heading('SOLO PARA TI','Mi Amigo secreto')+`<div class="hero"><span class="eyebrow">TU PERSONA ASIGNADA</span><h2>${recipient?'🎁 '+esc(recipient.name):'El misterio continúa'}</h2><p>${recipient?'¡No reveles el secreto!':'Espera a que el organizador realice el sorteo.'}</p></div>`+(recipient?'<h2>Su lista de deseos</h2>'+giftList(exchange.gifts.filter(g=>g.user_id===recipient.id),false):'');
if(tab==='search'){
const first=page*pageSize;
const pageCount=Math.ceil(products.length/pageSize);
const pageSizeControls=products.length?`<div class="result-sizes" role="group" aria-label="Productos por página" id="product-results-start" tabindex="-1">${pageSizes.map(size=>`<button type="button" data-action="product-size:${size}" aria-pressed="${size===pageSize}" aria-label="${size} productos por página">${size}</button>`).join('')}</div>`:'';
const pageButtons=pageCount>1?`<div class="result-navigation" role="group" aria-label="Páginas de resultados"><button type="button" data-action="product-prev" ${page===0?'disabled':''}>‹ Anterior</button><button type="button" data-action="product-next" ${page+1>=pageCount?'disabled':''}>Siguiente ›</button></div>`:'';

body=heading('COMPRA LOCAL','Encuentra tu regalo','Busca productos de SIMAN o explora otras tiendas.')+`<section>${form('search',`<div class="search-label"><label for="catalog-query">¿Qué estás buscando?</label><button class="search-help" type="button" data-action="search-help" aria-label="Ayuda sobre la búsqueda" aria-expanded="false" aria-controls="catalog-help">?</button></div><p id="catalog-help" hidden>Si no encuentras lo que buscas en SIMAN, búscalo en otra tienda y pega el enlace en «Agregar desde cualquier tienda».</p><input id="catalog-query" name="query" type="search" required minlength="2" maxlength="100" value="${esc(search)}">`,'Buscar en SIMAN')}<div class="stores">${[['RadioShack','https://www.radioshackla.com/elsalvador/'],['Walmart','https://www.walmart.com.sv/']].map(([n,url])=>`<a class="store" href="${url}" target="_blank" rel="noopener noreferrer">${n} ↗</a>`).join('')}</div></section>${pageSizeControls}${products.length?`<div class="product-grid">${products.slice(first,first+pageSize).map((p,i)=>`<article>${safe(p.image,true)?`<img loading="lazy" referrerpolicy="no-referrer" src="${esc(safe(p.image,true))}" alt="">`:''}<h3>${esc(p.name)}</h3><p>${money(p.price)}</p>${btn('♡ Guardar','product:'+(first+i))}<a href="${esc(safe(p.url))}" target="_blank" rel="noopener noreferrer">Ver tienda</a></article>`).join('')}</div>`:''}${pageButtons}<section><h2>Agregar desde cualquier tienda</h2>${giftForm()}</section>`;
}
if(tab==='family'){let opts=exchange.members.map(m=>`<option value="${m.id}">${esc(m.name)}</option>`).join('');body=heading('NUESTRO INTERCAMBIO','Intercambio')+`<section><h2>${esc(exchange.name)}</h2><p>${money(exchange.budget)} · ${esc(exchange.date)}</p>${btn('Actualizar participantes','reload','secondary')}${exchange.members.map(m=>`<div class="member"><span class="avatar">${esc(m.name.slice(0,1).toUpperCase())}</span>${esc(m.name)} ${m.id===user.id?'<small> (Tú)</small>':''}${exchange.admin&&!exchange.drawn&&m.id!==user.id?btn('Quitar participante','kick:'+m.id,'secondary'):''}</div>`).join('')}</section>`+(exchange.admin&&!exchange.drawn?`<section><h2>Invitar a la familia</h2>${btn('Compartir por WhatsApp','invite')}${btn('Copiar invitación','copy','secondary')}</section><section><h2>Exclusiones</h2><p>Evita que una persona le regale a otra. Agrega ambas direcciones si es necesario.</p>${form('exclude',`<label>Quien regala<select name="giver">${opts}</select></label><label>No puede regalar a<select name="recipient">${opts}</select></label>`,'Agregar exclusión')}${exchange.exclusions.map(x=>`<div class="member">${esc(exchange.members.find(m=>m.id===x.giver)?.name)} → ${esc(exchange.members.find(m=>m.id===x.recipient)?.name)} ${btn('Quitar','remove:'+x.giver+':'+x.recipient,'secondary')}</div>`).join('')}</section><section><h2>Realizar sorteo</h2><p>Esta acción es definitiva. Confirma que todos se hayan unido.</p>${btn('Realizar sorteo','draw')}</section>`:`<section><h2>${exchange.drawn?'Sorteo realizado':'Esperando el sorteo'}</h2></section>`)+(!exchange.admin&&!exchange.drawn?`<section>${btn('Salir del intercambio','leave','secondary')}</section>`:'')+btn('Ver otros intercambios','groups','secondary')+(exchange.admin?'<div class="exchange-delete">'+btn('Eliminar intercambio','delete-exchange','danger')+'</div>':'')}
app.innerHTML=shell(body);}
function giftForm(){return form('gift',field('Nombre','name','text','required maxlength="200"')+field('Enlace del producto','url','url','required maxlength="2048" placeholder="https://"')+field('Precio USD (opcional)','price','number','min="0" max="99999999" step="0.01"')+field('Talla, color o notas','note','text','maxlength="500"'),'♡ Agregar regalo')}
function giftList(items,own){return items.length?items.map(g=>`<section class="gift">${safe(g.image,true)?`<img src="${esc(safe(g.image,true))}" loading="lazy" referrerpolicy="no-referrer" alt="">`:'<span class="gift-icon">🎁</span>'}<div><h3>${esc(g.name)}</h3><strong>${money(g.price)}</strong><p>${esc(g.note)}</p>${safe(g.url)?`<a href="${esc(safe(g.url))}" target="_blank" rel="noopener noreferrer">Ver producto ↗</a>`:''}${own?btn('Eliminar','delete:'+g.id,'ghost'):''}</div></section>`).join(''):'<section><p>Esta lista todavía está vacía.</p></section>'}
async function refresh(){groups=await rpc('my_exchanges');if(selected&&!groups.some(group=>group.id===selected)){selected=null;exchange=null;tab='home';notice='Ya no perteneces a este intercambio.';}if(selected)exchange=await rpc('exchange_view',{p_id:selected});}
async function run(fn){if(busy)return;busy=true;notice='';app.setAttribute('aria-busy','true');try{await fn()}catch(e){notice=e.message||'Ocurrió un error.'}finally{busy=false;app.removeAttribute('aria-busy');render();if(tabRefreshPending){tabRefreshPending=false;if(user&&selected)void run(refresh);}}}
function inviteLink(){const u=new URL(location.origin);u.searchParams.set('invite',exchange.invite);return u.href}
app.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b)return;const [a,x,y]=b.dataset.action.split(':');if(a==='auth-mode'&&!busy){authMode=authMode==='login'?'register':'login';notice='';render();return}if(a==='product-size'){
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
  page=Math.max(0,Math.min(Math.ceil(products.length/pageSize)-1,page+(a==='product-next'?1:-1)));
  render();
  app.querySelector('#product-results-start')?.focus();
  return;
}
if(a==='search-help'){
  const help=app.querySelector('#catalog-help');
  help.hidden=!help.hidden;
  b.setAttribute('aria-expanded',String(!help.hidden));
  return;
}
if(a==='tab'){
  tab=x;
  if(busy){tabRefreshPending=true;render();return;}
  run(refresh);
  return;
}if(a==='invite'){window.open('https://wa.me/?text='+encodeURIComponent('🎄 ¡Únete a nuestro intercambio de amigo secreto! '+inviteLink()),'_blank','noopener,noreferrer');return}run(async()=>{
if(a==='google-login'){
  const settings=await fetch(new URL('/auth/v1/settings',url),{headers:{apikey:key},cache:'no-store'});
  if(!settings.ok)throw Error('No pudimos verificar el acceso con Google. Intenta de nuevo.');
  if(!(await settings.json()).external?.google)throw Error('El acceso con Google aún no está disponible. Puedes entrar con tu usuario y contraseña.');
  if(invite)sessionStorage.setItem(pendingInviteKey,invite);
  else sessionStorage.removeItem(pendingInviteKey);
  const {data,error}=await client.auth.signInWithOAuth({
    provider:'google',
    options:{redirectTo:location.origin+'/',skipBrowserRedirect:true},
  });
  if(error)throw Error('No pudimos iniciar sesión con Google. Intenta de nuevo o usa tu usuario y contraseña.');
  location.assign(data.url);
  return;
}
if(a==='delete-exchange'){
  if(!exchange?.admin||!confirm('¿Eliminar este intercambio de forma permanente? Se borrarán las listas de deseos y las asignaciones de todos.'))return;
  await rpc('delete_exchange',{p_id:selected});
  selected=null;
  exchange=null;
  tab='home';
  notice='Intercambio eliminado.';
  await refresh();
  return;
}
if(a==='logout'){const {error}=await client.auth.signOut();if(error)throw error;user=null;exchange=null;selected=null;groups=[];products=[];return}if(a==='copy'){await navigator.clipboard.writeText(inviteLink());notice='Invitación copiada.';return}if(a==='groups'){selected=null;exchange=null;tab='home';return}if(a==='open'){selected=x;tab='home';await refresh();return}if(a==='reload'){await refresh();return}if(a==='kick'||a==='leave'){
  const leaving=a==='leave';
  const member=leaving?user.id:x;
  if(!confirm(leaving?'¿Salir del intercambio? Se eliminará tu lista de deseos.':'¿Quitar a este participante? Se eliminará su lista de deseos.'))return;
  await rpc('remove_exchange_member',{p_id:selected,p_member:member});
  if(leaving){selected=null;exchange=null;tab='home';}
  notice=leaving?'Saliste del intercambio.':'Participante eliminado.';
  await refresh();
  return;
}
if(a==='draw'){await refresh();if(!selected||!confirm('¿Realizar el sorteo definitivo?'))return;await rpc('draw_exchange',{p_id:selected});tab='match'}if(a==='delete'){if(!confirm('¿Eliminar este regalo?'))return;await rpc('delete_gift',{p_gift:x})}if(a==='remove')await rpc('set_exclusion',{p_id:selected,p_giver:x,p_recipient:y,p_enabled:false});if(a==='product'){const p=products[Number(x)];await rpc('add_gift',{p_id:selected,p_name:p.name,p_url:p.url,p_price:p.price,p_note:'',p_image:p.image});notice='Regalo guardado.'}await refresh()})});
app.addEventListener('submit',e=>{e.preventDefault();const f=e.target,d=Object.fromEntries(new FormData(f));run(async()=>{switch(f.id){case 'register':{const {error}=await client.functions.invoke('register',{body:{username:d.username,password:d.password}});if(error){const detail=await error.context?.json?.().catch(()=>null);throw Error(detail?.error||'No se pudo crear la cuenta.');}} // Fall through to sign in after registration.
case 'login':{const {data,error}=await client.auth.signInWithPassword({email:accountEmail(d.username),password:d.password});if(error)throw Error('Usuario o contraseña incorrectos.');user=data.user;authMode='login';await refresh();return}case 'join':selected=await rpc('join_exchange',{p_invite:invite,p_name:d.name});history.replaceState(null,'',location.pathname);invite=null;break;case 'create':selected=await rpc('create_exchange',{p_name:d.name,p_budget:Number(d.budget),p_date:d.date,p_member:d.member});break;case 'gift':if(!safe(d.url))throw Error('Usa un enlace http o https válido.');await rpc('add_gift',{p_id:selected,p_name:d.name,p_url:d.url,p_price:d.price===''?null:Number(d.price),p_note:d.note});tab='wishlist';notice='Regalo guardado.';break;case 'exclude':await rpc('set_exclusion',{p_id:selected,p_giver:d.giver,p_recipient:d.recipient,p_enabled:true});break;case 'search':search=d.query;products=[];page=0;{const {data,error}=await client.functions.invoke('catalog',{body:{query:search}});if(error||data?.error){notice='El catálogo no está disponible. Usa los enlaces de tiendas o agrega un producto manualmente.';return}products=data.products||[];if(!products.length)notice='No encontramos productos disponibles.';return}}await refresh()})});
const authStorage={
  getItem:key=>localStorage.getItem(key),
  removeItem:key=>localStorage.removeItem(key),
  setItem(key,value){
    // Keep only the app session. This app never calls Google APIs.
    if(value.startsWith('{')){
      const session=JSON.parse(value);
      delete session.provider_token;
      delete session.provider_refresh_token;
      value=JSON.stringify(session);
    }
    localStorage.setItem(key,value);
  },
};

async function start(){if(url&&key){
client=createClient(url,key,{auth:{flowType:'pkce',storage:authStorage}});
const {data}=await client.auth.getSession();
user=data.session?.user??null;
if(['code','error','error_code','error_description'].some(param=>callbackParams.has(param)||callbackHash.has(param))){
  invite=invite??sessionStorage.getItem(pendingInviteKey);
  sessionStorage.removeItem(pendingInviteKey);
  const cleanUrl=new URL(location.pathname,location.origin);
  if(invite)cleanUrl.searchParams.set('invite',invite);
  history.replaceState(null,'',cleanUrl);
  if(!user)notice='No pudimos iniciar sesión con Google. Intenta de nuevo o usa tu usuario y contraseña.';
}
if(user)try{await refresh()}catch(e){notice=e.message}client.auth.onAuthStateChange((event,session)=>{const next=session?.user??null;if(next?.id===user?.id)return;user=next;exchange=null;selected=null;groups=[];products=[];setTimeout(()=>run(async()=>{if(user)await refresh()}),0)})}render();if(import.meta.env.PROD&&'serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(console.error);

}
start().catch(error=>{notice=error.message;render()});
