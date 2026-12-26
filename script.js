// Lógica del Cursor Interactivo (Efecto Balón / Zapato)
document.addEventListener('mousedown', () => document.body.classList.add('kicking'));
document.addEventListener('mouseup', () => document.body.classList.remove('kicking'));

// FECHA DE LANZAMIENTO (Diciembre 15, 2026)
const fechaLanzamiento = new Date("2026-12-15T12:00:00-05:00").getTime();

function switchTab(tab) {
    if(tab==='register'&&location.origin!=='https://colombiabarrista.com.co')tab='login';
    const btnLogin = document.getElementById('btnTabLogin');
    const btnRegister = document.getElementById('btnTabRegister');
    const formLogin = document.getElementById('formLogin');
    const formRegister = document.getElementById('formRegister');

    if (tab === 'login') {
        btnLogin.classList.add('active');
        btnRegister.classList.remove('active');
        formLogin.style.display = 'block';
        formRegister.style.display = 'none';
    } else {
        btnRegister.classList.add('active');
        btnLogin.classList.remove('active');
        formRegister.style.display = 'block';
        formLogin.style.display = 'none';
    }
}

// CONEXIÓN SUPABASE Y GESTIÓN DE SESIÓN
const SUPABASE_URL = 'https://cubrswxcnhvmltlnbmtg.supabase.co';
const SUPABASE_PUBLIC_KEY = 'sb_publishable_A4k9IfdLCFGd9eA4kQw_0A_rpZUFH7p';
let authClient = null;
let weeklyTravel = null, weeklyTravelAdmin = null;

function showAuthMessage(message) {
    document.getElementById('authMessage').textContent = message;
}

let currentAccount=null,currentAccountUser=null,currentRole=null,roleSeq=0,rehearsal=null,djCloud=null;
function el(id){return document.getElementById(id);}
function changeAccountRadio(active){
    el('account-radio-enabled').checked=active;
    el('account-radio-player').hidden=!active;
    el('radio-al-aire').hidden=!active||currentRole!=='listener';
    el('radio-disabled-tip').hidden=active||currentRole!=='listener';
}
const canDj=()=>currentRole==='dj'||currentRole==='admin-dj';
const canAdmin=()=>currentRole==='admin'||currentRole==='admin-dj';
const privateViews=['#cabina-dj','#account-listener','#member-tribuna','#member-chat','#radio-al-aire','#chat-en-vivo','#panel-admin','#staff-dm'];
const accountView=()=>canAdmin()?'panel-admin':canDj()?'cabina-dj':'member-tribuna';
let useForcedView=false;
// Ficha visual del oyente; solo catálogo, no escribe datos de cuenta.
const CB_MEMBER_CLUBS = [
    ["AguilasDoradas","Águilas Doradas",[]],
    ["AlianzaValledupar","Alianza Valledupar FC",[]],
    ["AmericaDeCali","América de Cali",[["baron-rojo","Barón Rojo","Barón Rojo Sur (América)"],["disturbio","Disturbio"]]],
    ["AtleticoBucaramanga","Atlético Bucaramanga",[["fortaleza-leoparda-sur","La Fortaleza Leoparda Sur 1998"],["gran-familia","La Gran Familia"]]],
    ["AtleticoNacional","Atlético Nacional",[["los-del-sur","Los del Sur","Los Del Sur (Nacional)"],["nacion-verdolaga","La Nación Verdolaga"],["banda-pirata","La Banda Pirata"]]],
    ["BoyacaChico","Boyacá Chicó",[]],
    ["CucutaDeportivo","Cúcuta Deportivo",[["banda-del-indio","La Banda del Indio"]]],
    ["DeportesTolima","Deportes Tolima",[]],
    ["DeportivoCali","Deportivo Cali",[]],
    ["DeportivoPasto","Deportivo Pasto",[["banda-tricolor","La Banda Tricolor"],["atake-masivo-pasto","Atake Masivo Pasto"]]],
    ["Pereira","Deportivo Pereira",[]],
    ["Fortaleza","Fortaleza CEIF",[]],
    ["Medellin","Independiente Medellín",[]],
    ["SantaFe","Independiente Santa Fe",[["guardia-albiroja-sur","La Guardia Albiroja Sur","La Guardia Albi-Roja Sur"]]],
    ["InternacionalBogota","Internacional de Bogotá",[]],
    ["Jaguares","Jaguares de Córdoba",[]],
    ["Junior","Junior de Barranquilla",[]],
    ["Llaneros","Llaneros FC",[]],
    ["Millonarios","Millonarios",[["blurain","Blurain","Blue Rain (Millonarios)"],["comandos-azules-distrito-capital","Comandos Azules Distrito Capital"]]],
    ["OnceCaldas","Once Caldas",[["holocausto-norte","Holocausto Norte","Holocausto Norte (Once Caldas)"]]],
    ["AtleticoFC","Atlético FC",[]],
    ["BarranquillaFC","Barranquilla FC",[]],
    ["BocaJuniorsCali","Boca Juniors de Cali",[]],
    ["BogotaFC","Bogotá FC",[]],
    ["DeportesQuindio","Deportes Quindío",[]],
    ["Envigado","Envigado FC",[]],
    ["IndependienteValle","Independiente Valle del Cauca",[]],
    ["InternacionalPalmira","Internacional FC de Palmira",[]],
    ["Leones","Leones FC",[]],
    ["Orsomarso","Orsomarso SC",[]],
    ["Patriotas","Patriotas FC",[]],
    ["RealCartagena","Real Cartagena",[]],
    ["RealCundinamarca","Real Cundinamarca",[]],
    ["RealSantander","Real Santander",[]],
    ["Tigres","Tigres FC",[]],
    ["UnionMagdalena","Unión Magdalena",[]]
];
function actualizarBarrasAsociadas() {
    const team = CB_MEMBER_CLUBS.find(([key])=>key===el('regEquipo').value);
    const select = el('regBarraOficial');
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Sin barra';
    select.replaceChildren(placeholder);
    select.value = '';
    select.disabled = !team;
    el('regBarraGrupo').hidden = !team;
    el('regBarraAyuda').textContent = !team ? '' : team[2].length
        ? 'Escoge una barra de tu equipo o continúa sin barra.'
        : 'Aún no tenemos barras de este equipo en el catálogo. Puedes continuar sin barra.';
    for (const [,name] of team?.[2] || []) {
        const option = document.createElement('option');
        option.value = name;
        option.textContent = name;
        select.append(option);
    }
}
function selectedSignupClub() {
    const team = CB_MEMBER_CLUBS.find(([key])=>key===el('regEquipo').value);
    const raw = el('regBarraOficial').value;
    if (!team || (raw && raw !== 'Sin barra' && !team[2].some(([,name])=>name===raw))) return null;
    return {equipo_favorito:team[0],barra_oficial:raw||'Sin barra'};
}

const cbClubNormalize = value => typeof value==='string'&&value.length<=180
    ? value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/^\s*\d+\.\s*/, '')
        .toLowerCase().replace(/[^a-z0-9]+/g,' ').trim() : '';
let cbClubRevision=0, cbClubState='';
function renderMemberClub(user,allowed) {
    const panel=el('member-team-identity'), figure=el('member-team-figure'), image=el('member-team-art');
    const title=el('member-team-name'), barra=el('member-team-group'), note=el('member-team-note');
    if (![panel,figure,image,title,barra,note].every(Boolean)) return;
    const show=allowed===true&&!!user?.id&&!user.is_anonymous;
    const data=show?user.user_metadata||{}:{};
    const favorite=cbClubNormalize(data.equipo_favorito);
    const club=show&&favorite ? CB_MEMBER_CLUBS.find(([key,name])=>
        cbClubNormalize(key)===favorite||cbClubNormalize(name)===favorite) : null;
    const legacy=cbClubNormalize(data.barra_oficial);
    const group=club?.[2].find(([key,name,...aliases])=>
        data.barra_key ? data.barra_key===key
            : !!legacy&&[name,...aliases].some(label=>cbClubNormalize(label)===legacy));
    const hasUnconfirmed=!!data.barra_key||!!(legacy&&legacy!=='sin barra'&&legacy!=='sin barra registrada');
    const available=Array.isArray(window.CBApprovedTeamCrests)?window.CBApprovedTeamCrests:[];
    const path=club&&available.includes(club[0])?'./club-crest-'+club[0]+'.png':'';
    const state=show?JSON.stringify([user.id,club?.[0],group?.[0],hasUnconfirmed,path]):'';
    if(state===cbClubState&&((show&&!panel.hidden)||(!show&&panel.hidden)))return;
    cbClubState=state;
    const ticket=++cbClubRevision;
    panel.hidden=true;figure.hidden=true;panel.removeAttribute('data-crest-ready');
    image.onload=image.onerror=null;image.removeAttribute('src');image.alt='';
    title.textContent=barra.textContent=note.textContent='';
    if(!show)return;
    title.textContent=club?.[1]||'Mi equipo';
    barra.textContent=group?.[1]||(hasUnconfirmed?'Barra no confirmada en el catálogo':'Sin barra registrada');
    note.textContent=club?'Ilustración del club no disponible por ahora.':'El equipo guardado no está en el catálogo actual.';
    if(path){
        note.textContent='Cargando la ilustración del club…';
        image.alt='Ilustración de '+club[1]+' en relieve';
        image.onload=()=>{
            if(ticket!==cbClubRevision)return;
            figure.hidden=false;panel.setAttribute('data-crest-ready','');
            note.textContent='Ilustración en relieve hecha para Colombia Barrista.';
        };
        image.onerror=()=>{
            if(ticket!==cbClubRevision)return;
            figure.hidden=true;panel.removeAttribute('data-crest-ready');
            note.textContent='Ilustración del club no disponible por ahora.';
        };
        image.src=path;
    }
    panel.hidden=false;
}

function clearRole(){
    renderMemberClub(null,false);
    clearRehearsalMount();
    el('dj-web-frame').replaceChildren();
    el('dj-web-open').disabled=false;
    el('dj-rehearsal').open=false;
    const conversation=el('chat-en-vivo');
    if(conversation)el('listener-chat-slot').append(conversation);
    for(const id of ['account-listener','account-dj-link','account-admin-link','account-tribuna-link','account-staff-link','account-chat-link','member-chat','staff-moderation','cabina-dj','member-tribuna','panel-admin','staff-dm','account-role-retry']){if(el(id))el(id).hidden=true;}
    window.CBLiveChat?.setAccount(null,null);
    window.CBAccessPanels?.setAccount(null,null);
    window.CBAdminStation?.setAccess(false);
    window.CBTeamRoute?.setAccount(null,false);
    window.CBRouteAdmin?.setAccount(null,false);
    weeklyTravel?.setAccess(false);
    weeklyTravelAdmin?.setAccess(false);
    window.dispatchEvent(new Event('cb-radio-stop'));
}
function clearRehearsalMount(){
    const optional=djCloud;
    djCloud=null;
    try{optional?.destroy();}catch{}
    const library=el('dj-cloud-library');
    library.hidden=true; library.open=false;
    rehearsal?.destroy(); rehearsal=null;
    el('dj-rehearsal-mount').replaceChildren();
}
function syncDjLibrary(){
    const library=el('dj-cloud-library');
    try{
        djCloud?.setAccess(!!(library.open&&!library.hidden&&el('dj-rehearsal').open&&
            !el('cabina-dj').hidden&&canDj()&&currentAccount&&rehearsal));
    }catch{
        const optional=djCloud;
        djCloud=null;
        library.hidden=true;
        try{optional?.destroy();}catch{}
    }
}
function mountRehearsal(){
    const studio=el('dj-rehearsal'), cabin=el('cabina-dj');
    if(!studio?.open||cabin.hidden||rehearsal||!canDj()||!currentAccount||!authClient)return;
    const root=el('dj-rehearsal-mount');
    root.replaceChildren(el('dj-template').content.cloneNode(true));
    try{
        rehearsal=window.CBStudioDJ.mount(root,{client:authClient,userId:currentAccount});
    }catch{
        clearRehearsalMount();
        const message=document.createElement('p'), retry=document.createElement('button');
        message.setAttribute('role','status');
        message.textContent='No se pudo iniciar la consola de mezcla.';
        retry.type='button';retry.className='cb-action';retry.textContent='Volver a abrir la consola';
        retry.addEventListener('click',mountRehearsal,{once:true});
        root.replaceChildren(message,retry);
        return;
    }
    const library=el('dj-cloud-library');
    if(library.dataset.enabled!=='1'||typeof window.CBDjCloud?.mount!=='function')return;
    try{
        djCloud=window.CBDjCloud.mount(el('dj-cloud-mount'),{client:authClient,studio:rehearsal,userId:currentAccount});
        el('dj-cloud-library').hidden=false;
        syncDjLibrary();
    }catch{
        const optional=djCloud;
        djCloud=null;
        library.hidden=true;
        try{optional?.destroy();}catch{}
    }
}
function toggleRehearsal(){
    if(el('dj-rehearsal').open&&!rehearsal)mountRehearsal();
    else syncDjLibrary();
}
function openAccountView(id,force){
    if(!force && location.hash && !['#auth-section',...privateViews].includes(location.hash))return;
    const panel=el(id);
    if(!panel||panel.hidden)return;
    history.replaceState(null,'','#'+id);
    panel.querySelector('h2,h3')?.focus({preventScroll:true});
    panel.scrollIntoView({block:'start'});
}
function selectStaffPanel(wantCabina){
    if(!canAdmin()||!canDj())return;
    el('cabina-dj').hidden=!wantCabina;
    el('panel-admin').hidden=wantCabina;
    if(!wantCabina){
        clearRehearsalMount();
        el('dj-web-frame').replaceChildren();el('dj-web-open').disabled=false;el('dj-rehearsal').open=false;
    }else{
        window.dispatchEvent(new Event('cb-radio-refresh'));
    }
    openAccountView(wantCabina?'cabina-dj':'panel-admin',true);
}
el('account-dj-link').addEventListener('click',event=>{if(canAdmin()&&canDj()){event.preventDefault();selectStaffPanel(true);}});
el('account-admin-link').addEventListener('click',event=>{if(canAdmin()&&canDj()){event.preventDefault();selectStaffPanel(false);}});
function showAccountRole(role,move){
    const changed=currentRole!==role;
    if(changed)clearRole();
    currentRole=role;
    const listener=role==='listener', dj=canDj(), admin=canAdmin();
    const valid=listener||dj||admin;
    for(const element of document.querySelectorAll('[data-visitor]'))element.hidden=valid;
    el('account-role-status').textContent=role==='error'?'No se pudo comprobar el perfil. El acceso permanece cerrado.':dj&&admin?'Administración y cabina DJ':admin?'Administración':dj?'Cabina DJ':'Interfaz de oyente';
    el('account-title').textContent=role==='error'?'Mi cuenta':'Mi cuenta · '+(admin?'Administración':dj?'DJ':'Oyente');
    el('account-listener').hidden=!listener;
    el('member-tribuna').hidden=!listener;
    renderMemberClub(currentAccountUser,listener);
    el('member-chat').hidden=!listener;
    el('account-chat-link').hidden=!listener;
    el('staff-moderation').hidden=!(dj||admin);
    if(changed)el('cabina-dj').hidden=!dj||admin;
    el('account-dj-link').hidden=!dj;
    if(changed)el('panel-admin').hidden=!admin;
    el('account-admin-link').hidden=!admin;
    if(el('account-staff-link'))el('account-staff-link').hidden=!(dj||admin);
    if(el('account-tribuna-link'))el('account-tribuna-link').hidden=!listener;
    el('staff-dm').hidden=!(dj||admin);
    el('account-role-retry').hidden=role!=='error';
    if(dj||admin)el('staff-chat-slot').append(el('chat-en-vivo'));
    changeAccountRadio(currentAccountUser?.user_metadata?.radio_interes===true);
    window.CBLiveChat?.setAccount(valid?currentAccountUser:null,dj||admin?'dj':'listener');
    window.CBAccessPanels?.setAccount(dj||admin?currentAccountUser:null,role);
    window.CBAdminStation?.setAccess(admin);
    window.CBTeamRoute?.setAccount(currentAccountUser,listener);
    window.CBRouteAdmin?.setAccount(currentAccountUser,admin);
    weeklyTravel?.setAccess(listener);
    weeklyTravelAdmin?.setAccess(admin);
    if(valid)window.dispatchEvent(new Event('cb-radio-refresh'));
    if(valid&&(changed||move)){
        if(admin&&dj&&(move||location.hash==='#cabina-dj')){
            selectStaffPanel(location.hash==='#cabina-dj');
        }else{
            openAccountView(accountView(),true);
        }
    }
}
async function confirmRole(userId,marker,force=false){
    try{
        const {data,error}=await authClient.rpc('cb_staff_me');
        if(marker!==roleSeq||userId!==currentAccount)return;
        const r=Array.isArray(data)?data[0]:null;
        if(error||typeof r?.is_admin!=='boolean'||typeof r?.is_dj!=='boolean')throw new Error('role');
        showAccountRole(r.is_admin?(r.is_dj?'admin-dj':'admin'):(r.is_dj?'dj':'listener'),force||useForcedView);
        useForcedView=false;
    }catch{
        if(marker===roleSeq&&userId===currentAccount){showAccountRole('error',false);useForcedView=false;}
    }
}
function renderSession(session,force=false){
    const user=session?.user??null,signedIn=!!user&&!user.is_anonymous;
    currentAccountUser=signedIn?user:null;
    el('sessionPanel').hidden=!signedIn;
    el('authTabs').style.display=signedIn?'none':'';
    el('sessionEmail').textContent=signedIn?'Sesión iniciada: '+user.email:'';
    if(!signedIn){
        if(el('game-device-code'))el('game-device-code').value='';
        if(el('game-device-result'))el('game-device-result').textContent='';
        currentAccount=null;currentRole=null;++roleSeq;useForcedView=false;clearRole();
        el('account-radio-status').textContent='';
        el('account-radio-player').hidden=true;
        for(const element of document.querySelectorAll('[data-visitor]'))element.hidden=false;
        if(privateViews.includes(location.hash))history.replaceState(null,'','#auth-section');
        switchTab('login');return;
    }
    el('formLogin').style.display='none';
    el('formRegister').style.display='none';
    useForcedView ||= force;
    if(user.id!==currentAccount){
        if(el('game-device-code'))el('game-device-code').value='';
        if(el('game-device-result'))el('game-device-result').textContent='';
        clearRole();currentRole=null;currentAccount=user.id;
        el('account-role-status').textContent='Comprobando el tipo de cuenta…';
    }
    const marker=++roleSeq;
    setTimeout(()=>void confirmRole(user.id,marker,force),0);
}
el('account-role-retry').addEventListener('click',()=>{
    if(!currentAccount)return;
    el('account-role-retry').hidden=true;
    el('account-role-status').textContent='Comprobando el tipo de cuenta…';
    void confirmRole(currentAccount,++roleSeq,true);
});
el('account-radio-enabled').addEventListener('change',async event=>{
    if(!authClient||currentRole!=='listener')return;
    const b=event.currentTarget,active=b.checked,owner=currentAccount;
    b.disabled=true;
    try{
        const {data,error}=await authClient.auth.updateUser({data:{radio_interes:active}});
        if(owner!==currentAccount)return;
        if(error||!data.user)throw error||new Error();
        changeAccountRadio(active);
        if(!active)window.dispatchEvent(new Event('cb-radio-stop'));
        el('account-radio-status').textContent=active?'Radio activada. Pulsa Escuchar en vivo en tu tribuna.':'Radio desactivada en tu cuenta.';
    }catch{
        if(owner===currentAccount){changeAccountRadio(!active);el('account-radio-status').textContent='No se guardó la preferencia. Inténtalo de nuevo.';}
    }finally{b.disabled=false;}
});
el('dj-web-open').addEventListener('click',()=>{
    if(!canDj())return;
    const frame=document.createElement('iframe');
    frame.title='Consola Web DJ de AzuraCast';
    frame.src='https://radio.colombiabarrista.com.co/public/colombiabarrista/dj';
    frame.allow='microphone';
    frame.referrerPolicy='strict-origin-when-cross-origin';
    el('dj-web-frame').replaceChildren(frame);
    el('dj-web-open').disabled=true;
});
el('dj-rehearsal').addEventListener('toggle',toggleRehearsal);
el('dj-cloud-library').addEventListener('toggle',syncDjLibrary);
window.addEventListener('cb-station-mode',event=>{
    const mode=event.detail;
    el('dj-station-status').textContent=mode==='live'?'Al aire · locución en directo':mode==='auto'?'Al aire · rotación automática 24/7':mode==='off'?'Emisora fuera del aire':'Estado de la emisora sin confirmar';
});

function authError(error) {
    const messages = {
        invalid_credentials: 'Correo o contraseña incorrectos.',
        email_not_confirmed: 'Confirma primero tu correo mediante el enlace recibido.',
        user_already_exists: 'Ya existe una cuenta con ese correo. Intenta iniciar sesión.',
        weak_password: 'La contraseña no cumple los requisitos de seguridad.',
        over_email_send_rate_limit: 'Se alcanzó el límite de correos. Espera antes de volver a intentarlo.',
        over_request_rate_limit: 'Demasiados intentos. Espera antes de volver a intentarlo.',
        signup_disabled: 'El registro está desactivado en la configuración del proyecto.',
        invalid_api_key: 'La clave pública de Supabase no es válida. Verifica Project Settings → API Keys.',
        validation_failed: 'Los datos de acceso no superaron la validación de Supabase.'
    };
    if (typeof error?.code==='string' && Object.hasOwn(messages,error.code)) return messages[error.code];
    if (error?.message && /fetch|network|failed to fetch/i.test(error.message)) return 'No hay conexión con Supabase. Comprueba Internet y abre la página desde un servidor HTTP/HTTPS.';
    return 'No se pudo completar la solicitud. Intenta de nuevo más tarde.';
}

async function submitAuth(event, mode) {
    event.preventDefault();
    const form = event.currentTarget || event.target;
    if (!form.reportValidity()) return;
    if (!authClient) { showAuthMessage('No se pudo cargar Supabase. Comprueba Internet y recarga la página.'); return; }
    
    const button = form.querySelector('button[type="submit"]');
    if (button.disabled) return;
    button.disabled = true;
    showAuthMessage(mode === 'register' ? 'Procesando registro…' : 'Iniciando sesión…');

    try {
        const registering = mode === 'register';
        if(registering&&location.origin!=='https://colombiabarrista.com.co')throw new Error('Registro desactivado en vista previa');
        const email = document.getElementById(registering ? 'regEmail' : 'loginEmail').value.trim();
        const password = document.getElementById(registering ? 'regPassword' : 'loginPassword').value;
        let result;

        if (registering) {
            if (password.length < 12) {
                showAuthMessage('Usa una contraseña de al menos 12 caracteres.');
                return;
            }
            const preferences = selectedSignupClub();
            if (!preferences) {
                showAuthMessage('Selecciona un equipo del catálogo y, si eliges una barra, que sea de ese equipo.');
                return;
            }

            result = await authClient.auth.signUp({ 
                email, 
                password, 
                options: { 
                    data: { 
                        ...preferences,
                        radio_interes: document.getElementById('regRadio').checked 
                    } 
                } 
            });
        } else {
            result = await authClient.auth.signInWithPassword({ email, password });
        }

        if (result.error) throw result.error;
        renderSession(result.data.session,true);
        showAuthMessage(registering && !result.data.session
            ? 'Solicitud de registro recibida. Si se requiere confirmación, revisa tu correo y spam. Si ya tenías cuenta, inicia sesión.'
            : 'Sesión iniciada correctamente.');
        form.reset();
        if (registering) actualizarBarrasAsociadas();
    } catch (error) {
        showAuthMessage(authError(error));
    } finally {
        button.disabled = false;
    }
}

function handleRegister(event) { return submitAuth(event, 'register'); }
function handleLogin(event) { return submitAuth(event, 'login'); }

async function handleLogout() {
    if (!authClient) return;
    const button = document.getElementById('logoutButton');
    button.disabled = true;
    try {
        // Best-effort revoke game access before ending the web session; never log the token.
        const {data:gameSession}=await authClient.auth.getSession();
        let gameRevokeConfirmed=false;
        if(gameSession?.session?.access_token){
            try{const response=await fetch('/api/v1/device/revoke',{method:'POST',headers:{Authorization:'Bearer '+gameSession.session.access_token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});gameRevokeConfirmed=response.status===204;}catch{/* Short expiry is the fallback; web logout must proceed. */}
        }
        const { error } = await authClient.auth.signOut({ scope: 'local' });
        if (error) throw error;
        renderSession(null);
        showAuthMessage(gameRevokeConfirmed?'Sesión cerrada. Accesos del juego revocados.':'Sesión cerrada. Si había un dispositivo vinculado, su acceso temporal puede durar hasta su vencimiento.');
    } catch (error) { showAuthMessage(authError(error)); }
    finally { button.disabled = false; }
}

el('game-device-form')?.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!authClient||!currentAccount)return;
    const button=event.currentTarget.querySelector('button'),field=el('game-device-code'),status=el('game-device-result');
    const user_code=field.value.trim().toUpperCase().replace(/-/g,'');
    if(!/^[A-HJ-NP-Z2-9]{10}$/.test(user_code)){status.textContent='Comprueba los 10 caracteres del juego.';return;}
    button.disabled=true;status.textContent='Comprobando tu dispositivo…';
    const owner=currentAccount;
    try{
        const {data,error}=await authClient.auth.getSession();
        if(error||!data?.session?.access_token||data.session.user.id!==owner||currentAccount!==owner)throw new Error();
        const response=await fetch('/api/v1/device/approve',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({user_code}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
        if(currentAccount!==owner)return;
        if(response.ok){status.textContent='Dispositivo autorizado. Continúa en el juego.';field.value='';}
        else if(response.status===503){status.textContent='La vinculación no está disponible todavía.';}
        else{status.textContent='No se pudo autorizar. Comprueba el código en tu juego y vuelve a intentarlo.';}
    }catch{if(currentAccount===owner)status.textContent='No se pudo comprobar tu sesión.';}
    finally{button.disabled=false;}
});
async function initializeAuth() {
    const local = location.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    if (location.protocol !== 'https:' && !local) {
        showAuthMessage('Abre la versión HTTPS para iniciar sesión o registrarte.');
        return;
    }
    try {
        if (!window.supabase) throw new Error('SDK unavailable');
        let provider=SUPABASE_URL,key=SUPABASE_PUBLIC_KEY;
        if(location.origin!=='https://colombiabarrista.com.co'){
            // Preview must not fall back to production auth. Only exact isolated config
            // from this deployed Worker, containing a publishable key (never a service key).
            if(location.protocol!=='https:'||!location.hostname.endsWith('.workers.dev')||location.port)throw new Error('Preview origin not authorized');
            const config=await fetch('/api/v1/device/config',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
            if(!config.ok)throw new Error('No isolated preview authentication configured');
            const stage=await config.json(),testURL=new URL(stage.supabase_url);
            if(stage.environment!=='staging'||stage.origin!==location.origin||testURL.origin!==stage.supabase_url||testURL.protocol!=='https:'||!(/^[a-z0-9]{20}\.supabase\.co$/.test(testURL.hostname))||testURL.origin===SUPABASE_URL||testURL.port||typeof stage.publishable_key!=='string'||!(/^sb_publishable_[A-Za-z0-9_-]{8,256}$/.test(stage.publishable_key)))throw new Error('Isolated preview configuration rejected');
            provider=testURL.origin;key=stage.publishable_key;
            el('btnTabRegister').hidden=true;el('formRegister').hidden=true;
            for(const link of document.querySelectorAll('[data-auth-mode="register"]'))link.hidden=true;
            switchTab('login');
        }
        authClient = window.supabase.createClient(provider,key);
        window.CBLiveChat?.mount(authClient);
        window.CBAccessPanels?.mount(authClient);
        window.CBTeamRoute?.mount(authClient);
        window.CBRouteAdmin?.mount(authClient);
        weeklyTravel=window.CBWeeklyTravel?.mount(el("weekly-travel"),authClient);
        weeklyTravelAdmin=window.CBWeeklyAwayAdmin?.mount(el("weekly-away-admin"),authClient);
        authClient.auth.onAuthStateChange((_event, session) => renderSession(session));
        const { data, error } = await authClient.auth.getSession();
        if (error) throw error;
        window.CBCounts?.settleHomeVisit(!data.session?.user||data.session.user.is_anonymous===true);
        renderSession(data.session);
        for (const button of document.querySelectorAll('#auth-section form button[type="submit"]')) {
            button.disabled = false;
        }
        showAuthMessage('');
    } catch (error) {
        showAuthMessage(authError(error));
    }
}

for(const link of document.querySelectorAll('[data-auth-mode]')){
    link.addEventListener('click',()=>{
        if(currentAccount)return;
        switchTab(link.dataset.authMode==='register'?'register':'login');
        requestAnimationFrame(()=>el(link.dataset.authMode==='register'?'formRegister':'formLogin')?.querySelector('input')?.focus({preventScroll:true}));
    });
}
window.addEventListener('focus',()=>{if(currentAccount)void confirmRole(currentAccount,++roleSeq);});
actualizarBarrasAsociadas();
initializeAuth();
