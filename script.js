// Lógica del Cursor Interactivo (Efecto Balón / Zapato)
document.addEventListener('mousedown', () => document.body.classList.add('kicking'));
document.addEventListener('mouseup', () => document.body.classList.remove('kicking'));

// FECHA DE LANZAMIENTO (Diciembre 15, 2026)
const fechaLanzamiento = new Date("2026-12-15T12:00:00-05:00").getTime();

function switchTab(tab) {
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

// 📌 LIBRERÍA DINÁMICA DE BARRAS (MINISTERIO DEL INTERIOR)
const barrasPorEquipo = {
    AtleticoBucaramanga: [
        { id: "comandos_azules_bga", nombre: "1. La Barra El Indio / Comandos Azules (Bucaramanga)" },
        { id: "frente_rojoblan_bga", nombre: "2. Frente Aliancista y Popular Bucaramanga" }
    ],
    AtleticoNacional: [
        { id: "los_del_sur", nombre: "1. Los Del Sur (Nacional)" },
        { id: "nacion_verdolaga", nombre: "2. Nación Verdolaga Convivencia" }
    ],
    AmericaDeCali: [
        { id: "baron_rojo_sur", nombre: "1. Barón Rojo Sur (América)" },
        { id: "distrito_rojo", nombre: "2. Distrito Rojo Popular" }
    ],
    Millonarios: [
        { id: "comandos_azules", nombre: "1. Comandos Azules Distrito Capital" },
        { id: "blue_rain", nombre: "2. Blue Rain (Millonarios)" }
    ],
    SantaFe: [
        { id: "guardia_albiroja", nombre: "1. La Guardia Albi-Roja Sur" }
    ],
    Junior: [
        { id: "frente_roji_blanco", nombre: "1. Frente Roji-Blanco Sur" },
        { id: "los_kuervos", nombre: "2. Los Kuervos de Barranquilla" }
    ],
    DeportivoCali: [
        { id: "frente_radical_verde", nombre: "1. Frente Radical Verdiblanco" },
        { id: "grueso_cali", nombre: "2. La Gloriosa Banda de Cali" }
    ],
    Medellin: [
        { id: "rex_ixtix", nombre: "1. RexixtenCia Norte (DIM)" }
    ],
    OnceCaldas: [
        { id: "holocausto_norte", nombre: "1. Holocausto Norte (Once Caldas)" }
    ],
    DeportesTolima: [
        { id: "revolucion_vinotinto", nombre: "1. Revolución Vinotinto Sur" }
    ],
    Pereira: [
        { id: "lobo_sur", nombre: "1. Lobo Sur Pereira" }
    ],
    JuniorEquiposB: [
        { id: "barras_a_b", nombre: "1. Red de Barras Acreditadas Categoría B y Cundinamarca" }
    ]
};

function actualizarBarrasAsociadas() {
    const equipoSelect = document.getElementById('regEquipo');
    const barraSelect = document.getElementById('regBarraOficial');
    const equipoSeleccionado = equipoSelect.value;
    const grupoOtroEquipo = document.getElementById('grupoOtroEquipo');
    const otroEquipo = document.getElementById('regOtroEquipo');
    grupoOtroEquipo.hidden = equipoSeleccionado !== 'OtroEquipo';
    otroEquipo.required = equipoSeleccionado === 'OtroEquipo';

    barraSelect.innerHTML = '<option value="">-- Selecciona una barra (lista orientativa) --</option>';

    if (barrasPorEquipo[equipoSeleccionado]) {
        barrasPorEquipo[equipoSeleccionado].forEach(barra => {
            const opt = document.createElement('option');
            opt.value = barra.nombre;
            opt.textContent = barra.nombre;
            barraSelect.appendChild(opt);
        });
    }

    const optCrear = document.createElement('option');
    optCrear.value = "CREAR_NUEVA";
    optCrear.textContent = "➕ ¡Mi barra no está / Registrar y crear mi propia barra!";
    barraSelect.appendChild(optCrear);

    document.getElementById('grupoCrearBarra').hidden = true;
    document.getElementById('regNuevaBarra').required = false;
}

function verificarCreacionBarra() {
    const barraSelect = document.getElementById('regBarraOficial');
    const grupoCrear = document.getElementById('grupoCrearBarra');
    
    if (barraSelect.value === "CREAR_NUEVA") {
        grupoCrear.hidden = false;
        document.getElementById('regNuevaBarra').required = true;
    } else {
        grupoCrear.hidden = true;
        document.getElementById('regNuevaBarra').required = false;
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
function clearRole(){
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
function revealRehearsal(){
    if(!canDj()||el('cabina-dj').hidden)return;
    el('dj-rehearsal').open=true;
    mountRehearsal();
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
        revealRehearsal();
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
            if(dj&&!admin)revealRehearsal();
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
el('cabina-dj').querySelector('a[href="#dj-rehearsal"]')?.addEventListener('click',revealRehearsal);
window.addEventListener('cb-station-mode',event=>{
    const mode=event.detail;
    el('dj-station-status').textContent=mode==='live'?'Al aire · locución en directo':mode==='auto'?'Al aire · rotación automática 24/7':mode==='off'?'Emisora fuera del aire':'Estado de la emisora sin confirmar';
});

function authError(error) {
    console.error('[Colombia Barrista] Error de autenticación:', { code: error?.code, status: error?.status, message: error?.message });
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
    if (messages[error?.code]) return messages[error.code];
    if (error?.message && /fetch|network|failed to fetch/i.test(error.message)) return 'No hay conexión con Supabase. Comprueba Internet y abre la página desde un servidor HTTP/HTTPS.';
    return `No se pudo completar la solicitud (${error?.code || error?.status || 'sin código'}). Revisa la consola del navegador (F12) para conocer el detalle.`;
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
        const email = document.getElementById(registering ? 'regEmail' : 'loginEmail').value.trim();
        const password = document.getElementById(registering ? 'regPassword' : 'loginPassword').value;
        let result;

        if (registering) {
            if (password.length < 12) {
                showAuthMessage('Usa una contraseña de al menos 12 caracteres.');
                return;
            }
            const equipoSeleccionado = document.getElementById('regEquipo').value;
            const equipo = equipoSeleccionado === 'OtroEquipo' ? document.getElementById('regOtroEquipo').value.trim() : equipoSeleccionado;
            const barraSelect = document.getElementById('regBarraOficial').value;
            const nuevaBarraInput = document.getElementById('regNuevaBarra').value.trim();
            
            const nombreBarraFinal = barraSelect === "CREAR_NUEVA" ? nuevaBarraInput : barraSelect;
            
            if (!equipo || !nombreBarraFinal || nombreBarraFinal === "CREAR_NUEVA") { 
                showAuthMessage('Selecciona tu equipo y tu barra u organización.'); 
                button.disabled = false;
                return; 
            }

            result = await authClient.auth.signUp({ 
                email, 
                password, 
                options: { 
                    data: { 
                        equipo_favorito: equipo, 
                        barra_oficial: nombreBarraFinal,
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
        const { error } = await authClient.auth.signOut({ scope: 'local' });
        if (error) throw error;
        renderSession(null);
        showAuthMessage('Sesión cerrada.');
    } catch (error) { showAuthMessage(authError(error)); }
    finally { button.disabled = false; }
}

async function initializeAuth() {
    const local = location.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    if (location.protocol !== 'https:' && !local) {
        showAuthMessage('Abre la versión HTTPS para iniciar sesión o registrarte.');
        return;
    }
    try {
        if (!window.supabase) throw new Error('SDK unavailable');
        authClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY);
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
        console.error('[Colombia Barrista] Inicialización Supabase:', error);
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
initializeAuth();
