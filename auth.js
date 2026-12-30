(()=>{'use strict';
const SUPABASE_URL='https://dndywuldnugkehqntcar.supabase.co';
const SUPABASE_KEY='sb_publishable_6GDIhr-ypwT8gF0X_OmI9w_G7MiEfYG';
// A biblioteca fica em vendor/ para o app abrir mesmo sem internet; se ainda assim
// ela não carregar, a tela de acesso mostra um aviso em vez de quebrar.
const client=window.supabase?.createClient?window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY):null;
const OFFLINE_TEXT='Você está sem conexão. Seus dados ficam guardados com segurança na nuvem: assim que a internet voltar, o acesso continua automaticamente.';
const isNetworkError=e=>navigator.onLine===false||e instanceof TypeError||/fetch|network|Failed to fetch|Load failed/i.test(String(e?.message||''));
let session=null,appReady=false,activated=false,timer=null,saving=false,financasRole='common',financasModuleAccess={};
let appWorkerRegistration=null;
function refreshAppWorker(){
 if(!('serviceWorker'in navigator))return Promise.resolve(null);
 return navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'})
  .then(reg=>{appWorkerRegistration=reg;return reg.update().then(()=>reg)})
  .catch(error=>{console.warn('Não foi possível verificar atualizações do aplicativo:',error);return null});
}
refreshAppWorker();

const $=s=>document.querySelector(s);
function mount(){if($('#auth-screen'))return;const root=document.createElement('section');root.id='auth-screen';root.innerHTML=`<div class="auth-site">${window.FinancasLanding?.html||'<main class="auth-landing" id="auth-landing" hidden></main>'}
<section class="auth-access" id="auth-access" hidden><button type="button" class="auth-back-home" data-auth-home>← Voltar ao início</button><div class="auth-card"><div class="auth-card-mark">f.</div><p class="auth-kicker" id="auth-kicker">SEU ESPAÇO FINANCEIRO</p><h1 id="auth-title">Bem-vindo de volta.</h1><p class="auth-subtitle" id="auth-subtitle">Entre para acessar seu espaço financeiro.</p><form id="auth-form"><label id="auth-name-wrap" hidden>Como podemos chamar você?<input id="auth-name" autocomplete="name" placeholder="Seu nome"></label><label>E-mail<input id="auth-email" type="email" autocomplete="email" placeholder="voce@email.com" required></label><label id="auth-password-wrap">Senha<input id="auth-password" type="password" autocomplete="current-password" minlength="8" placeholder="Sua senha" required></label><label id="auth-confirm-wrap" hidden>Confirme sua senha<input id="auth-confirm" type="password" autocomplete="new-password" minlength="8" placeholder="Digite a senha novamente"></label><div class="auth-form-meta"><span>ACESSO À SUA CONTA</span><button type="button" id="auth-forgot">Esqueci minha senha</button></div><p id="auth-error" role="alert" aria-live="polite"></p><button class="auth-submit" type="submit" id="auth-submit">Entrar</button><p class="auth-privacy-note" id="auth-privacy-note" hidden>Antes de criar a conta, leia a <a href="privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a>.</p></form><div class="auth-links"><span id="auth-switch-text">Ainda não tem uma conta?</span><button type="button" id="auth-switch">Cadastre-se aqui</button></div></div><p class="auth-access-foot">FINANÇAS PESSOAIS · ACESSO INDIVIDUAL</p></section></div>`;document.body.prepend(root);const shell=document.querySelector('.app-shell');if(shell){shell.style.visibility='hidden';shell.style.display='none'}wire();}
function message(t){const el=$('#auth-error');if(el)el.textContent=t||''}
function mode(m){const root=$('#auth-screen');root.classList.add('auth-is-access');$('#auth-landing').hidden=true;$('#auth-access').hidden=false;window.scrollTo({top:0,behavior:'auto'});$('#auth-form').dataset.mode=m;message('');$('#auth-name-wrap').hidden=m!=='signup';$('#auth-privacy-note').hidden=m!=='signup';$('#auth-confirm-wrap').hidden=!['signup','new-password'].includes(m);$('#auth-password-wrap').hidden=m==='reset';$('#auth-password').required=m!=='reset';$('#auth-confirm').required=['signup','new-password'].includes(m);$('#auth-kicker').textContent=m==='signup'?'COMECE SUA ORGANIZAÇÃO':m==='reset'?'RECUPERE SEU ACESSO':m==='new-password'?'SEGURANÇA DA SUA CONTA':'SEU ESPAÇO FINANCEIRO';$('#auth-title').textContent=m==='signup'?'Crie seu espaço.':m==='reset'?'Esqueceu sua senha?':m==='new-password'?'Defina uma nova senha.':'Que bom ter você de volta.';$('#auth-subtitle').textContent=m==='signup'?'Sua vida financeira mais clara começa por aqui.':m==='reset'?'Informe seu e-mail e enviaremos um link para redefinir sua senha.':m==='new-password'?'Escolha uma nova senha para continuar.':'Entre na sua conta para continuar de onde parou.';$('#auth-submit').textContent=m==='signup'?'Criar minha conta':m==='reset'?'Enviar link de recuperação':m==='new-password'?'Salvar nova senha':'Entrar na minha conta';$('#auth-forgot').hidden=m!=='login';$('#auth-switch-text').textContent=m==='signup'?'Já tem uma conta?':'Ainda não tem uma conta?';$('#auth-switch').hidden=m==='new-password'||m==='reset';$('#auth-switch').textContent=m==='signup'?'Fazer login':'Cadastre-se aqui';root.classList.toggle('auth-is-access',true);}
function wire(){$('#auth-landing').hidden=false;$('#auth-access').hidden=true;document.querySelectorAll('[data-auth-mode]').forEach(b=>b.addEventListener('click',()=>mode(b.dataset.authMode)));document.querySelectorAll('[data-auth-anchor]').forEach(b=>b.addEventListener('click',e=>{e.preventDefault();$('#auth-access').hidden=true;$('#auth-landing').hidden=false;document.getElementById(b.dataset.authAnchor)?.scrollIntoView({behavior:'smooth'})}));document.querySelectorAll('[data-auth-home]').forEach(b=>b.addEventListener('click',e=>{e.preventDefault();$('#auth-access').hidden=true;$('#auth-landing').hidden=false;$('#auth-screen').classList.remove('auth-is-access');message('');window.scrollTo({top:0,behavior:'smooth'})}));$('#auth-switch').onclick=()=>mode($('#auth-form').dataset.mode==='signup'?'login':'signup');$('#auth-forgot').onclick=()=>mode('reset');$('#auth-form').onsubmit=async e=>{e.preventDefault();const m=e.currentTarget.dataset.mode,email=$('#auth-email').value.trim(),password=$('#auth-password').value;message('');$('#auth-submit').disabled=true;try{if(m==='signup'){if(password!==$('#auth-confirm').value)throw Error('As senhas não coincidem.');const {data,error}=await client.auth.signUp({email,password,options:{data:{display_name:$('#auth-name').value.trim(),financas_new_account:true}}});if(error)throw error;if(data.session){session=data.session;await activate(data.user)}else message('Cadastro iniciado! Confirme seu e-mail e depois faça login.')}else if(m==='new-password'){if(password!==$('#auth-confirm').value)throw Error('As senhas não coincidem.');const {error}=await client.auth.updateUser({password});if(error)throw error;message('Senha atualizada. Entre com a nova senha.');mode('login')}else if(m==='reset'){const {error}=await client.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});if(error)throw error;message('Se o endereço estiver cadastrado, você receberá um link de recuperação.')}else{const {data,error}=await client.auth.signInWithPassword({email,password});if(error)throw error;session=data.session;await activate(data.user)}}catch(err){message(err.message||'Não foi possível concluir. Tente novamente.')}finally{$('#auth-submit').disabled=false}}}
// Sincronização com controle de versão: cada gravação só substitui a nuvem se ela
// ainda estiver na mesma versão que este aparelho carregou. Assim um aparelho com
// dados antigos nunca apaga o que foi salvo em outro.
let cloudVersion=null,dirty=false,syncConflict=false,retryDelay=0;
function syncError(code,text){const e=Error(text);e.code=code;return e}
function syncStatus(text){const saved=$('#saved');if(saved){saved.textContent=text;saved.classList.add('on')}}
async function fetchCloud(uid){const {data,error}=await client.from('user_data').select('state,updated_at').eq('user_id',uid).maybeSingle();if(error)throw error;return data}
async function pushState(uid,state){
 const updated_at=new Date().toISOString();
 if(cloudVersion){
  const {data,error}=await client.from('user_data').update({state,updated_at}).eq('user_id',uid).eq('updated_at',cloudVersion).select('updated_at');
  if(error)throw error;
  if(!data||!data.length)throw syncError('FINANCAS_CONFLICT','Os dados foram alterados em outro aparelho.');
  cloudVersion=data[0].updated_at;return;
 }
 const {data,error}=await client.from('user_data').insert({user_id:uid,state,updated_at}).select('updated_at').single();
 if(error){if(error.code==='23505')throw syncError('FINANCAS_CONFLICT','Os dados foram criados em outro aparelho.');throw error}
 cloudVersion=data.updated_at;
}
async function flushState(){
 if(!dirty||syncConflict||!session?.user||!activated)return;
 if(saving)return;
 if(navigator.onLine===false){syncStatus('Sem conexão · alterações pendentes');return}
 saving=true;dirty=false;
 try{await pushState(session.user.id,window.FinancasBridge.getState());retryDelay=0;syncStatus('Salvo na nuvem')}
 catch(e){
  dirty=true;
  if(e.code==='FINANCAS_CONFLICT'){
   // Se a nuvem já tem exatamente o mesmo conteúdo (ex.: os dois aparelhos fizeram
   // a mesma atualização automática ao abrir), basta adotar a versão dela.
   let same=false;
   try{const row=await fetchCloud(session.user.id);if(row&&JSON.stringify(row.state)===JSON.stringify(window.FinancasBridge.getState())){cloudVersion=row.updated_at;dirty=false;same=true;syncStatus('Salvo na nuvem')}}catch(err){}
   if(!same){syncConflict=true;showConflict()}
  }
  else{retryDelay=Math.min(60000,(retryDelay||2500)*2);syncStatus('Falha ao salvar na nuvem · tentando novamente');console.error('Falha na sincronização com a nuvem:',e)}
 }finally{
  saving=false;
  if(dirty&&!syncConflict){clearTimeout(timer);timer=setTimeout(flushState,retryDelay||500)}
 }
}
async function loadCloudVersion(){
 const row=await fetchCloud(session.user.id);
 if(!row?.state||!window.FinancasBridge.isValidState(row.state))throw Error('Os dados salvos na nuvem estão em formato inválido.');
 window.FinancasBridge.setState(row.state);cloudVersion=row.updated_at;dirty=false;syncConflict=false;window.FinancasBridge.refresh();
}
async function checkRemoteChanges(){
 if(!session?.user||!activated||financasRole==='master'||syncConflict)return;
 if(dirty||saving){flushState();return}
 try{
  const {data,error}=await client.from('user_data').select('updated_at').eq('user_id',session.user.id).maybeSingle();
  if(error||!data||data.updated_at===cloudVersion||dirty||saving)return;
  await loadCloudVersion();
  window.FinancasBridge.toast?.('Seus dados foram atualizados com as alterações feitas em outro aparelho.','success');
 }catch(e){console.warn('Não foi possível verificar atualizações na nuvem:',e)}
}
function showConflict(){
 if(document.getElementById('finance-sync-conflict'))return;
 const d=document.createElement('dialog');d.id='finance-sync-conflict';d.className='finance-dialog finance-signout-dialog';
 d.innerHTML='<div class="signout-mark">⇅</div><span class="account-center-kicker">SINCRONIZAÇÃO</span><h2>Seus dados mudaram em outro aparelho</h2><p>Para não apagar nada, as alterações feitas aqui ainda não foram enviadas. Escolha qual versão deve continuar valendo. Se tiver dúvida, exporte um backup antes.</p><div class="signout-actions"><button type="button" class="button secondary" data-sync-cloud>Usar versão da nuvem</button><button type="button" class="button primary" data-sync-local>Manter esta versão</button></div>';
 document.body.appendChild(d);
 d.addEventListener('cancel',e=>e.preventDefault());
 const busy=on=>d.querySelectorAll('button').forEach(b=>b.disabled=on);
 d.querySelector('[data-sync-cloud]').onclick=async()=>{busy(true);try{await loadCloudVersion();d.close();d.remove();syncStatus('Dados da nuvem carregados')}catch(e){busy(false);window.FinancasBridge.toast?.(e.message||'Não foi possível carregar a versão da nuvem.','error')}};
 d.querySelector('[data-sync-local]').onclick=async()=>{busy(true);try{const row=await fetchCloud(session.user.id);cloudVersion=row?.updated_at||null;syncConflict=false;dirty=true;d.close();d.remove();await flushState()}catch(e){busy(false);window.FinancasBridge.toast?.(e.message||'Não foi possível salvar esta versão.','error')}};
 d.showModal();
}
window.addEventListener('online',()=>{if(dirty)flushState();else checkRemoteChanges()});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkRemoteChanges();else if(dirty)flushState()});
window.addEventListener('beforeunload',e=>{if(dirty||saving){e.preventDefault();e.returnValue=''}});
async function activate(user){
 if(activated||!appReady)return;
 message('Carregando seu acesso…');
 try{
  const {data:profile,error:profileError}=await client.from('profiles').select('role,module_access').eq('user_id',user.id).maybeSingle();
  if(profileError)throw profileError;
  financasRole=profile?.role==='master'?'master':'common';
  financasModuleAccess=profile?.module_access&&typeof profile.module_access==='object'?profile.module_access:{};
  if(financasRole==='master'){
   window.FinancasBridge.setState(window.FinancasBridge.emptyState());
  }else{
   const data=await fetchCloud(user.id);
   let cloud=data?.state;cloudVersion=data?.updated_at||null;
   if(!cloud||!Object.keys(cloud).length){cloud=window.FinancasBridge.emptyState();await pushState(user.id,cloud)}
   if(!window.FinancasBridge.isValidState(cloud))throw Error('Os dados salvos na nuvem estão em formato inválido. Nenhum dado local foi utilizado.');
   window.FinancasBridge.setState(cloud);
  }
  await client.rpc('touch_financas_last_seen');
  session=client.auth.getSession?session:null;activated=true;finish(user.id);
 }catch(e){
  if(isNetworkError(e)){mode('login');message(OFFLINE_TEXT);window.addEventListener('online',()=>{message('Carregando seu acesso…');activate(user)},{once:true});return}
  message('Não foi possível validar seu acesso. O aplicativo permanece bloqueado para proteger suas informações. '+(e.message||''))}
}
function finish(uid){localStorage.setItem('financas.local-owner',uid);$('#auth-screen').remove();document.querySelector('.app-shell').style.display='';document.querySelector('.app-shell').style.visibility='visible';window.FinancasBridge.start()}
// Chama uma função do servidor e devolve o motivo real quando ela falha. A
// biblioteca do Supabase só informa "non-2xx status code"; o texto útil vem no corpo.
async function callFunction(name,payload){
 const {data,error}=await client.functions.invoke(name,{body:payload});
 if(!error){if(data?.error)throw Error(data.error);if(data?.success!==true)throw Error('O servidor não confirmou a operação. Atualize a página e confira antes de tentar de novo.');return data}
 const response=error.context;let detail='';
 if(typeof response?.json==='function'){try{const body=await response.json();detail=body?.error||''}catch(e){}}
 if(detail)throw Error(detail);
 if(response?.status===404)throw Error('Esta operação ainda não está disponível: a função "'+name+'" não foi publicada no servidor.');
 if(response?.status===401)throw Error('Sua sessão expirou. Saia, entre novamente e tente outra vez.');
 if(isNetworkError(error)||error.name==='FunctionsFetchError')throw Error('Não foi possível falar com o servidor. Verifique sua conexão e tente novamente.');
 throw Error('O servidor não conseguiu concluir a operação'+(response?.status?' (código '+response.status+')':'')+'. Nada foi confirmado.');
}
window.FinancasCloud={getEmail(){return session?.user?.email||''},getDisplayName(){return String(session?.user?.user_metadata?.display_name||'').trim()},getRole(){return financasRole},getModuleAccess(){return financasModuleAccess||{}},async listProfiles(){if(financasRole!=='master')throw Error('Acesso restrito ao usuário master.');const {data,error}=await client.from('profiles').select('user_id,email,display_name,role,module_access,created_at,last_seen_at').order('created_at',{ascending:false});if(error)throw error;return data||[]},async setUserRole(userId,role){if(financasRole!=='master')throw Error('Acesso restrito ao usuário master.');const {error}=await client.rpc('set_financas_user_role',{target_user:userId,new_role:role});if(error)throw error},async manageUser(payload){if(financasRole!=='master')throw Error('Acesso restrito ao usuário master.');return callFunction('admin-users',payload)},async deleteAccount(password){if(!session?.user)throw Error('Sessão não encontrada. Entre novamente.');await callFunction('delete-account',{password,confirmation:'EXCLUIR'});clearTimeout(timer);dirty=false;activated=false;try{await client.auth.signOut({scope:'local'})}catch(e){}try{localStorage.removeItem('financas.local-owner');sessionStorage.setItem('financas.account-deleted','1')}catch(e){}location.reload()},async updateEmail(email){const {error}=await client.auth.updateUser({email});if(error)throw error},async updatePassword(password){const {error}=await client.auth.updateUser({password});if(error)throw error},async verifyPassword(password){const email=session?.user?.email;if(!email)throw Error('Sessão não encontrada. Entre novamente.');const {data,error}=await client.auth.signInWithPassword({email,password});if(error)throw Error('Senha incorreta. Nenhum dado foi apagado.');session=data.session;return true},async signOut(){const {error}=await client.auth.signOut();if(error)throw error;try{sessionStorage.setItem('financas.just-logged-out','1')}catch(e){}await refreshAppWorker();location.reload()},appReady(){appReady=true;if(session?.user)activate(session.user)},schedule(){if(!session?.user||!activated||financasRole==='master')return;dirty=true;if(syncConflict){showConflict();return}clearTimeout(timer);timer=setTimeout(flushState,500)}};
mount();try{const accountDeleted=sessionStorage.getItem('financas.account-deleted')==='1';if(accountDeleted||sessionStorage.getItem('financas.just-logged-out')==='1'){sessionStorage.removeItem('financas.just-logged-out');sessionStorage.removeItem('financas.account-deleted');const note=document.createElement('div');note.className='auth-logout-note';note.setAttribute('role','status');note.setAttribute('aria-live','polite');note.innerHTML='<span>✓</span><div><b>'+(accountDeleted?'Conta excluída':'Sessão encerrada')+'</b><small>'+(accountDeleted?'Seu acesso e seus registros foram apagados do aplicativo.':'Você saiu da sua conta com segurança. Até a próxima!')+'</small></div><button type="button" class="auth-logout-note-close" aria-label="Fechar aviso" title="Fechar aviso">×</button>';const closeButton=note.querySelector('.auth-logout-note-close');closeButton.addEventListener('click',()=>{note.classList.remove('is-visible');window.setTimeout(()=>note.remove(),350)});if(!document.getElementById('auth-logout-note-close-style')){const style=document.createElement('style');style.id='auth-logout-note-close-style';style.textContent='.auth-logout-note{position:relative;padding-right:48px}.auth-logout-note-close{position:absolute;top:10px;right:10px;display:grid;place-items:center;width:30px;height:30px;padding:0;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:23px;line-height:1;cursor:pointer;opacity:.72;transition:background .18s ease,opacity .18s ease,transform .18s ease}.auth-logout-note-close:hover{background:#ffffff18;opacity:1;transform:scale(1.06)}.auth-logout-note-close:focus-visible{outline:2px solid currentColor;outline-offset:2px;opacity:1}@media(prefers-reduced-motion:reduce){.auth-logout-note-close{transition:none}}';document.head.appendChild(style)}document.querySelector('#auth-screen')?.appendChild(note);requestAnimationFrame(()=>note.classList.add('is-visible'));window.setTimeout(()=>{if(!note.isConnected)return;note.classList.remove('is-visible');window.setTimeout(()=>note.remove(),350)},10000)}}catch(e){}if(!client){$('#auth-screen').classList.add('ready');mode('login');message(navigator.onLine===false?OFFLINE_TEXT:'Não foi possível carregar o serviço de acesso. Recarregue a página para tentar novamente.');window.addEventListener('online',()=>location.reload(),{once:true});return}client.auth.getSession().then(({data,error})=>{if(error){message(error.message);return}session=data.session;if(session?.user&&appReady)activate(session.user);else if(!session?.user)$('#auth-screen').classList.add('ready')});client.auth.onAuthStateChange((event,s)=>{if(event==='SIGNED_OUT'){session=null;activated=false;financasRole='common';cloudVersion=null;dirty=false;syncConflict=false;clearTimeout(timer)}if(event==='PASSWORD_RECOVERY'){session=s;$('#auth-screen').classList.add('ready');mode('new-password')}});
})();