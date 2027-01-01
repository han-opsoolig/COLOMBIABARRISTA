// Lógica del Cursor Interactivo (Efecto Balón / Zapato)
document.addEventListener('mousedown', () => document.body.classList.add('kicking'));
document.addEventListener('mouseup', () => document.body.classList.remove('kicking'));

// FECHA DE LANZAMIENTO (Diciembre 15, 2026)
const fechaLanzamiento = new Date("2026-12-15T12:00:00-05:00").getTime();

function switchTab(tab) {
    if(CB_DJ_TEST_PREVIEW)tab='login'; // isolated fixture access only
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
const CB_DJ_TEST_PREVIEW = location.origin === 'https://pluto-dj-upload-20261229-colombiabarrista.promotoresdeculturabga.workers.dev';
const isDjFixtureEmail=email=>/^cb08-lab-[a-z0-9-]{1,55}@example\.invalid$/i.test(String(email||''));
const SUPABASE_URL = CB_DJ_TEST_PREVIEW ? 'https://gltchebgbopeppejhevi.supabase.co' : 'https://cubrswxcnhvmltlnbmtg.supabase.co';
const SUPABASE_PUBLIC_KEY = CB_DJ_TEST_PREVIEW ? "sb_publishable_mGZA34aXJJBMA2fBJIQ9og_6TIpXRmr" : 'sb_publishable_A4k9IfdLCFGd9eA4kQw_0A_rpZUFH7p';
let authClient = null;
let weeklyTravel = null, weeklyTravelAdmin = null;

function showAuthMessage(message) {
    document.getElementById('authMessage').textContent = message;
}

let currentAccount=null,currentAccountUser=null,currentRole=null,roleSeq=0,rehearsal=null,djCloud=null,djLive=null,djAutoDJ=null,djGadget=null,listenerCall=null,djCall=null;
function el(id){return document.getElementById(id);}
function syncListenerCall(){const logo=el('cb-radio-call'),lounge=el('member-tribuna');const allowed=currentRole==='listener'&&currentAccount&&!!authClient&&el('account-radio-enabled')?.checked&&logo?.dataset.callEnabled==='1'&&window.CBRadioCall?.mount;if(!allowed){const old=listenerCall;listenerCall=null;try{old?.destroy();}catch{}return;}if(!listenerCall)try{listenerCall=window.CBRadioCall.mount(lounge,{client:authClient,userId:currentAccount,role:'listener',onRevoked:()=>{if(currentAccount)void confirmRole(currentAccount,++roleSeq);}});}catch{el('cb-call-status').textContent='Llamadas no disponibles';}}
function changeAccountRadio(active){
    el('account-radio-enabled').checked=active;
    el('account-radio-player').hidden=!active;
    el('radio-al-aire').hidden=!active||currentRole!=='listener';
    el('radio-disabled-tip').hidden=active||currentRole!=='listener';
    syncListenerCall();
}
const canDj=()=>currentRole==='dj'||currentRole==='admin-dj';
const canAdmin=()=>currentRole==='admin'||currentRole==='admin-dj';
const privateViews=['#cabina-dj','#account-listener','#member-tribuna','#member-chat','#radio-al-aire','#chat-en-vivo','#panel-admin','#staff-dm','#sessionPanel','#cb-member-home','#cards-profile','#team-route','#weekly-travel','#game-device-panel'];
const accountView=()=>canAdmin()?'panel-admin':canDj()?'cabina-dj':el('cb-member-home')?.hidden===false?'cb-member-home':'auth-section';
const listenerViews=new Set(['cb-member-home','sessionPanel','auth-section','account-listener','member-tribuna','member-chat','radio-al-aire','chat-en-vivo','cards-profile','team-route','weekly-travel','game-device-panel']);
function setAccountLayout(publicView){
    for(const element of document.querySelectorAll('[data-visitor]'))element.hidden=!publicView;
    if(document.documentElement)document.documentElement.dataset.cbMemberView=publicView?'public':'account';
}
// Layout only. Role/account authorization remains under cb_staff_me and existing RPC/RLS.
function isPublicAccountHash(hash){
    if(hash==='#contenido-principal')return true;
    const node=el(hash.slice(1)),intro=el('public-intro');
    return !!node&&!!intro?.contains?.(node);
}
function syncAccountLocation(){
    if(!currentAccount||!['listener','admin','dj','admin-dj'].includes(currentRole))return;
    if(isPublicAccountHash(location.hash)){setAccountLayout(true);return;}
    setAccountLayout(false);
    if(currentRole==='listener'){
        if(['#member-chat','#chat-en-vivo','#radio-al-aire'].includes(location.hash)){history.replaceState(null,'','#member-tribuna');el('member-tribuna')?.scrollIntoView({block:'start'});}
        const id=location.hash.slice(1), target=el(id);
        if(id&&!listenerViews.has(id)&&privateViews.includes(location.hash)){
            history.replaceState(null,'','#cb-member-home');
            el('cb-member-home')?.scrollIntoView({block:'start'});
        }else if(['cards-profile','team-route'].includes(id)&&target?.hidden===false){
            target.open=true;
            target.scrollIntoView({block:'start'});
        }
    }
}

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
    const chosen=el('regEquipo').value;
    const team=CB_MEMBER_CLUBS.find(([key])=>key===chosen);
    const raw=el('regBarraOficial').value;
    // No club preference is a valid account, not a privilege or mandatory identity.
    if(!chosen)return raw&&raw!=='Sin barra'?null:{};
    if(!team||(raw&&raw!=='Sin barra'&&!team[2].some(([,name])=>name===raw)))return null;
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
    title.textContent=club?.[1]||'Mi equipo (opcional)';
    barra.textContent=group?.[1]||(hasUnconfirmed?'Barra no confirmada en el catálogo':'Sin barra registrada');
    note.textContent=club?'Ilustración del club no disponible por ahora.':favorite?'El equipo guardado no está en el catálogo actual.':'Puedes elegir un equipo en tu perfil cuando quieras.';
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
    for(const node of document.querySelectorAll('[data-cb-azura-fallback]'))node.hidden=true;
    const old=listenerCall;listenerCall=null;try{old?.destroy();}catch{}
    window.CBMemberHome?.clear();
    renderMemberClub(null,false);
    clearRehearsalMount();
    el('dj-rehearsal').open=false;
    const conversation=el('chat-en-vivo');
    if(conversation)el('listener-chat-slot').append(conversation);
    for(const id of ['account-listener','account-dj-link','account-admin-link','account-tribuna-link','account-staff-link','account-chat-link','member-chat','staff-moderation','cabina-dj','member-tribuna','panel-admin','staff-dm','account-role-retry']){if(el(id))el(id).hidden=true;}
    window.CBLiveChat?.setAccount(null,null);
    window.CBChatGreetings?.setAccount(null,null);
    window.CBAccessPanels?.setAccount(null,null);
    window.CBAdminStation?.setAccess(false);
    window.CBPortalSponsors?.setAccount(null,false);
    window.CBPortalContent?.setAccount(null,false);
    window.CBTeamRoute?.setAccount(null,false);
    window.CBRouteAdmin?.setAccount(null,false);
    weeklyTravel?.setAccess(false);
    weeklyTravelAdmin?.setAccess(false);
    window.dispatchEvent(new Event('cb-radio-stop'));
}
function clearRehearsalMount(){
    const oldCall=djCall;djCall=null;try{oldCall?.destroy();}catch{}
    const gadgets=djGadget;djGadget=null;try{gadgets?.destroy();}catch{}
    const auto=djAutoDJ;djAutoDJ=null;try{auto?.destroy();}catch{}
    const live=djLive;djLive=null;try{live?.destroy();}catch{}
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
        djCloud?.setAccess(!!(!library.hidden&&el('dj-rehearsal').open&&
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
    showAzuraFallback();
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
    try{if(el('dj-en-vivo').dataset.liveEnabled==='1'&&window.CBDjLive?.mount)djLive=window.CBDjLive.mount(cabin,{client:authClient,studio:rehearsal,userId:currentAccount,onCallInvalid:()=>djCall?.endFromBridge(),onRevoked:()=>{if(currentAccount)void confirmRole(currentAccount,++roleSeq);}});}catch{el('dj-live-status').textContent='Servicio no disponible';}
    try{if(el('dj-programar')?.dataset.autodjEnabled==='1'&&window.CBDjAutoDJ?.mount)djAutoDJ=window.CBDjAutoDJ.mount(cabin,{client:authClient,userId:currentAccount,onRevision:value=>djLive?.setPlaylistRevision(value),onRevoked:()=>{if(currentAccount)void confirmRole(currentAccount,++roleSeq);}});}catch{el('dj-program-status').textContent='Programación no disponible';}
    try{if(el('dj-gadget-greetings')?.dataset.gadgetEnabled==='1'&&window.CBDjGadget?.mount)djGadget=window.CBDjGadget.mount(cabin,{client:authClient,userId:currentAccount,studio:rehearsal,getAuthorizedLease:()=>djLive?.getAuthorizedLease(),prepareGreetingClaim:(d,lease)=>djLive?.prepareGreetingClaim(d,lease),onRevoked:()=>{if(currentAccount)void confirmRole(currentAccount,++roleSeq);}});}catch{el('gadget-queue-status').textContent='Bandeja no disponible.';}
    try{if(el('dj-call-panel')?.dataset.callEnabled==='1'&&djLive&&window.CBRadioCall?.mount)djCall=window.CBRadioCall.mount(cabin,{client:authClient,userId:currentAccount,role:'dj',studio:rehearsal,getLiveLease:()=>djLive?.getCallLease(),prepareCallPermit:(data,lease)=>djLive?.prepareCallPermit(data,lease),onRevoked:()=>{if(currentAccount)void confirmRole(currentAccount,++roleSeq);}});}catch{el('dj-call-status').textContent='Llamadas no disponibles.';}
    const library=el('dj-cloud-library');
    if(library.dataset.enabled!=='1'||typeof window.CBDjCloud?.mount!=='function')return;
    try{
        djCloud=window.CBDjCloud.mount(el('dj-cloud-mount'),{client:authClient,studio:rehearsal,userId:currentAccount,uploadEnabled:library.dataset.uploadEnabled==='1'});
        library.hidden=false;
        const add=root.querySelector('#dj-add-cloud');if(add){add.disabled=library.dataset.uploadEnabled!=='1';add.addEventListener('click',()=>{library.open=true;syncDjLibrary();library.scrollIntoView({block:'nearest'});});}
        syncDjLibrary();
    }catch{
        const optional=djCloud;
        djCloud=null;
        library.hidden=true;
        try{optional?.destroy();}catch{}
    }
}
function toggleRehearsal(){
    if(!el('dj-rehearsal').open){clearRehearsalMount();return;}
    if(!rehearsal)mountRehearsal();else syncDjLibrary();
}
function openAccountView(id,force){
    if(currentRole==='listener'&&['member-chat','radio-al-aire','chat-en-vivo'].includes(id))id='member-tribuna';
    if(!force && location.hash && !['#auth-section',...privateViews].includes(location.hash))return;
    const panel=el(id);
    if(!panel||panel.hidden)return;
    history.replaceState(null,'','#'+id);
    syncAccountLocation();
    window.dispatchEvent(new Event('cb-radio-refresh'));
    if(['cards-profile','team-route'].includes(id))panel.open=true;
    panel.querySelector('h2,h3,summary')?.focus({preventScroll:true});
    panel.scrollIntoView({block:'start'});
}
// Legacy external access is production-only; no microphone iframe, token forwarding or automatic action.
function showAzuraFallback(){
    const production=location.origin==='https://colombiabarrista.com.co'||location.origin==='https://www.colombiabarrista.com.co';
    for(const node of document.querySelectorAll('[data-cb-azura-fallback]'))node.hidden=!(production&&canAdmin());
}
function placeLiveChat(){
    showAzuraFallback();
    const chat=el('chat-en-vivo');const target=canDj()&&!el('cabina-dj').hidden?el('dj-chat-slot'):(canAdmin()||canDj())?el('staff-chat-slot'):el('listener-chat-slot');
    if(chat&&target&&chat.parentElement!==target)target.append(chat);
}
function selectStaffPanel(wantCabina){
    if(!canAdmin()||!canDj())return;
    el('cabina-dj').hidden=!wantCabina;
    el('panel-admin').hidden=wantCabina;
    if(!wantCabina){
        clearRehearsalMount();
        el('dj-rehearsal').open=false;
    }else{
        el('dj-rehearsal').open=true;mountRehearsal();
        window.dispatchEvent(new Event('cb-radio-refresh'));
    }
    placeLiveChat();openAccountView(wantCabina?'cabina-dj':'panel-admin',true);
}
el('account-dj-link').addEventListener('click',event=>{if(canAdmin()&&canDj()){event.preventDefault();selectStaffPanel(true);}});
el('account-admin-link').addEventListener('click',event=>{if(canAdmin()&&canDj()){event.preventDefault();selectStaffPanel(false);}});
function showAccountRole(role,move){
    const changed=currentRole!==role;
    if(changed)clearRole();
    currentRole=role;
    const listener=role==='listener', dj=canDj(), admin=canAdmin();
    const valid=listener||dj||admin;
    if(valid)setAccountLayout(isPublicAccountHash(location.hash));
    else { for(const element of document.querySelectorAll('[data-visitor]'))element.hidden=false; if(document.documentElement)delete document.documentElement.dataset.cbMemberView; }
    el('account-role-status').textContent=role==='error'?'No se pudo comprobar el perfil. El acceso permanece cerrado.':dj&&admin?'Administración y cabina DJ':admin?'Administración':dj?'Cabina DJ':'Miembro de la comunidad';
    el('account-title').textContent=role==='error'?'Mi cuenta':listener?'Mi Colombia Barrista':'Mi cuenta · '+(admin?'Administración':'DJ');
    el('account-listener').hidden=!listener;
    el('member-tribuna').hidden=!listener;
    renderMemberClub(currentAccountUser,listener);
    window.CBMemberHome?.setAccount(currentAccountUser,listener);
    el('member-chat').hidden=!listener;
    el('account-chat-link').hidden=true;
    el('staff-moderation').hidden=!(dj||admin);
    if(changed)el('cabina-dj').hidden=!dj||admin;
    el('account-dj-link').hidden=!dj;
    if(changed)el('panel-admin').hidden=!admin;
    el('account-admin-link').hidden=!admin;
    if(el('account-staff-link'))el('account-staff-link').hidden=!(dj||admin);
    if(el('account-tribuna-link'))el('account-tribuna-link').hidden=!listener;
    el('staff-dm').hidden=!(dj||admin);
    el('account-role-retry').hidden=role!=='error';
    placeLiveChat();
    changeAccountRadio(currentAccountUser?.user_metadata?.radio_interes===true);
    window.CBLiveChat?.setAccount(valid?currentAccountUser:null,dj?'dj':admin?'admin':'listener');
    window.CBChatGreetings?.setAccount(listener?currentAccountUser:null,listener?'listener':null);
    window.CBAccessPanels?.setAccount(dj||admin?currentAccountUser:null,role);
    window.CBAdminStation?.setAccess(admin);
    window.CBPortalSponsors?.setAccount(currentAccountUser,admin);
    window.CBPortalContent?.setAccount(currentAccountUser,admin);
    window.CBTeamRoute?.setAccount(currentAccountUser,listener);
    window.CBRouteAdmin?.setAccount(currentAccountUser,admin);
    weeklyTravel?.setAccess(listener);
    weeklyTravelAdmin?.setAccess(admin);
    if(valid)window.dispatchEvent(new Event('cb-radio-refresh'));
    if(valid&&(changed||move)){
        if(admin&&dj&&(move||location.hash==='#cabina-dj')){
            selectStaffPanel(location.hash==='#cabina-dj');
        }else if(listener){
            if(move||!location.hash||location.hash==='#auth-section'||!isPublicAccountHash(location.hash)&&!listenerViews.has(location.hash.slice(1))){
                openAccountView(accountView(),true);
            }else if(!isPublicAccountHash(location.hash)){
                const requested=location.hash.slice(1), target=el(requested);
                if(target?.hidden===false)openAccountView(requested,true);
                else openAccountView(accountView(),true);
            }
        }else{
            openAccountView(accountView(),true);
        }
    }
    if(dj&&!el('cabina-dj').hidden){el('dj-rehearsal').open=true;mountRehearsal();}
    if(valid)syncAccountLocation();
}
async function confirmRole(userId,marker,force=false){
    try{
        const {data,error}=await authClient.rpc('cb_staff_me');
        if(marker!==roleSeq||userId!==currentAccount)return;
        const r=Array.isArray(data)?data[0]:null;
        if(error||typeof r?.is_admin!=='boolean'||typeof r?.is_dj!=='boolean')throw new Error('role');
        showAccountRole(r.is_admin?(r.is_dj?'admin-dj':'admin'):(r.is_dj?'dj':'listener'),force||useForcedView);
        useForcedView=false;
        // Auth RPC has verified a listener. Extra getUser verifies the confirmed signup marker.
        // Detached from auth callbacks to avoid blocking the SDK's auth event processing.
        if(currentRole==='listener')void window.CBMemberEntry?.settle(authClient,userId,()=>currentAccount===userId&&currentRole==='listener',currentAccountUser?.user_metadata?.cb_member_welcome_pending===true);
        else window.CBMemberEntry?.clear();
    }catch{
        if(marker===roleSeq&&userId===currentAccount){showAccountRole('error',false);useForcedView=false;}
    }
}
let gameDeviceAvailable=false,gameDeviceWasEnabled=false,gameDeviceSeq=0;
async function updateGameDevicePanel(owner){
    const marker=++gameDeviceSeq;gameDeviceAvailable=false;el('game-device-panel').hidden=true;
    if(!owner)return;
    try{const response=await fetch('/api/v1/device/status',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
        if(marker!==gameDeviceSeq||currentAccount!==owner)return;
        gameDeviceAvailable=response.status===204;gameDeviceWasEnabled ||= gameDeviceAvailable;el('game-device-panel').hidden=!gameDeviceAvailable;
    }catch{/* Feature stays hidden and disabled if availability is not verified. */}
}
function renderSession(session,force=false){
    const user=session?.user??null,signedIn=!!user&&!user.is_anonymous&&(!CB_DJ_TEST_PREVIEW||isDjFixtureEmail(user.email));
    currentAccountUser=signedIn?user:null;
    el('sessionPanel').hidden=!signedIn;
    // Only a coarse presentation state for the public guide; no account identifier or token.
    document.documentElement.dataset.cbAuthState=signedIn?'member':'guest';
    el('authTabs').style.display=signedIn?'none':'';
    el('sessionEmail').textContent=signedIn?'Sesión iniciada: '+user.email:'';
    if(!signedIn){
        if(currentAccount)window.CBMemberEntry?.clear();
        gameDeviceWasEnabled=false;void updateGameDevicePanel(null);
        if(el('game-device-code'))el('game-device-code').value='';
        if(el('game-device-result'))el('game-device-result').textContent='';
        currentAccount=null;currentRole=null;++roleSeq;useForcedView=false;clearRole();
        el('account-radio-status').textContent='';
        el('account-radio-player').hidden=true;
        for(const element of document.querySelectorAll('[data-visitor]'))element.hidden=false;
        if(document.documentElement)delete document.documentElement.dataset.cbMemberView;
        const profileLink=document.querySelector?.('#public-header > .club-header > [data-auth-mode="login"], #public-header .club-header > [data-auth-mode="login"]');
        if(profileLink)profileLink.textContent='Iniciar sesión';
        if(privateViews.includes(location.hash))history.replaceState(null,'','#auth-section');
        switchTab('login');return;
    }
    el('formLogin').style.display='none';
    el('formRegister').style.display='none';
    const profileLink=document.querySelector?.('#public-header .club-header > [data-auth-mode="login"]');
    if(profileLink)profileLink.textContent='Mi perfil';
    useForcedView ||= force;
    if(user.id!==currentAccount){
        if(currentAccount)window.CBMemberEntry?.clear();
        gameDeviceWasEnabled=false;
        if(el('game-device-code'))el('game-device-code').value='';
        if(el('game-device-result'))el('game-device-result').textContent='';
        clearRole();currentRole=null;currentAccount=user.id;
        el('account-role-status').textContent='Comprobando el tipo de cuenta…';
    }
    void updateGameDevicePanel(user.id);
    const marker=++roleSeq;
    setTimeout(()=>void confirmRole(user.id,marker,force),0);
}
el('account-role-retry').addEventListener('click',()=>{
    if(!currentAccount)return;
    el('account-role-retry').hidden=true;
    el('account-role-status').textContent='Comprobando el tipo de cuenta…';
    void confirmRole(currentAccount,++roleSeq,true);
});
el('radio-inline-enable')?.addEventListener('click',event=>{const preference=el('account-radio-enabled');if(event.isTrusted&&currentRole==='listener'&&!preference.checked&&!preference.disabled)preference.click();});
el('account-radio-enabled').addEventListener('change',async event=>{
    if(!authClient||currentRole!=='listener')return;
    const b=event.currentTarget,active=b.checked,owner=currentAccount,inline=el('radio-inline-enable');
    b.disabled=true;if(inline)inline.disabled=true;
    try{
        const {data,error}=await authClient.auth.updateUser({data:{radio_interes:active}});
        if(owner!==currentAccount)return;
        if(error||!data.user)throw error||new Error();
        changeAccountRadio(active);
        if(!active)window.dispatchEvent(new Event('cb-radio-stop'));
        el('account-radio-status').textContent=active?'Radio activada. Pulsa Escuchar en vivo en tu tribuna.':'Radio desactivada en tu cuenta.';
    }catch{
        if(owner===currentAccount){changeAccountRadio(!active);el('account-radio-status').textContent='No se guardó la preferencia. Inténtalo de nuevo.';}
    }finally{b.disabled=false;if(inline)inline.disabled=false;if(owner===currentAccount&&el('radio-inline-preference-status'))el('radio-inline-preference-status').textContent=el('account-radio-status').textContent;}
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
    if(CB_DJ_TEST_PREVIEW&&(mode!=='login'||!isDjFixtureEmail(el('loginEmail').value.trim()))){showAuthMessage('Laboratorio DJ: exclusivamente identidades ficticias autorizadas. No ingreses cuentas reales.');return;}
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
            const preferences = selectedSignupClub();
            if (!preferences) {
                showAuthMessage('Elige un equipo del catálogo o continúa sin equipo. Si eliges una barra, debe pertenecer a tu equipo.');
                return;
            }

            result = await authClient.auth.signUp({ 
                email, 
                password, 
                options: { 
                    data: { 
                        ...preferences,
                        ...(window.CBMemberEntry?.signupMetadata()||{}),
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
        const hadGame=gameDeviceWasEnabled;let gameRevokeConfirmed=false;
        if(hadGame&&gameSession?.session?.access_token){
            try{const response=await fetch('/api/v1/device/revoke',{method:'POST',headers:{Authorization:'Bearer '+gameSession.session.access_token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});gameRevokeConfirmed=response.status===204;}catch{/* Short expiry is the fallback; web logout must proceed. */}
        }
        const { error } = await authClient.auth.signOut({ scope: 'local' });
        if (error) throw error;
        renderSession(null);
        showAuthMessage(!hadGame?'Sesión cerrada.':gameRevokeConfirmed?'Sesión cerrada. Accesos del juego revocados.':'Sesión cerrada. Si había un dispositivo vinculado, su acceso temporal puede durar hasta su vencimiento.');
    } catch (error) { showAuthMessage(authError(error)); }
    finally { button.disabled = false; }
}

el('game-device-form')?.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!authClient||!currentAccount||!gameDeviceAvailable)return;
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
        if(location.origin!=='https://colombiabarrista.com.co'&&!CB_DJ_TEST_PREVIEW){showAuthMessage('La autenticación no está habilitada en vistas previas.');return;}
        if(CB_DJ_TEST_PREVIEW){
            el('btnTabRegister').hidden=true;el('btnTabRegister').disabled=true;
            const recovery=el('formLogin').querySelector('a[href*="recuperar"]');if(recovery)recovery.hidden=true;
            switchTab('login');
        }
        authClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY);
        window.CBMemberHome?.mount(authClient,CB_MEMBER_CLUBS);
        window.CBLiveChat?.mount(authClient);
        window.CBChatGreetings?.mount(authClient);
        window.CBPortalSponsors?.mount(authClient);
        window.CBPortalContent?.mount(authClient);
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
            button.disabled = CB_DJ_TEST_PREVIEW&&!el('formLogin').contains(button);
        }
        showAuthMessage(CB_DJ_TEST_PREVIEW?'Laboratorio DJ: sólo identidades ficticias autorizadas. No ingreses cuentas reales.':'');
    } catch (error) {
        showAuthMessage(authError(error));
    }
}

document.addEventListener('click',event=>{
    if(currentAccount)return;
    const origin=event.target instanceof Element?event.target:null;
    if(!origin)return;
    const ball=origin.closest('[data-cb-collect-id]');
    if(ball){window.CBMemberEntry?.capture('#inicio',ball.dataset.cbCollectId);return;}
    const auth=origin.closest('[data-auth-mode],a[href="#auth-section"],a[href="/#auth-section"]');
    if(auth)window.CBMemberEntry?.capture(location.hash);
},true);
for(const link of document.querySelectorAll('[data-auth-mode]')){
    link.addEventListener('click',()=>{
        if(currentAccount)return;
        switchTab(link.dataset.authMode==='register'?'register':'login');
        requestAnimationFrame(()=>el(link.dataset.authMode==='register'?'formRegister':'formLogin')?.querySelector('input')?.focus({preventScroll:true}));
    });
}
window.addEventListener('hashchange',syncAccountLocation);
for(const link of document.querySelectorAll('[data-cb-member-target]')){
    link.addEventListener('click',event=>{
        event.preventDefault();
        const id=link.dataset.cbMemberTarget;
        if(currentRole!=='listener'||!currentAccount||!listenerViews.has(id))return;
        const target=el(id);
        if(!target||target.hidden!==false){openAccountView(accountView(),true);return;}
        openAccountView(id,true);
    });
}
window.addEventListener('cb-max-auth-request',event=>{
    if(currentAccount||!['login','register'].includes(event.detail))return;
    window.CBMemberEntry?.capture(location.hash);
    switchTab(event.detail);
    requestAnimationFrame(()=>el(event.detail==='register'?'formRegister':'formLogin')?.querySelector('input')?.focus({preventScroll:true}));
});
window.addEventListener('focus',()=>{if(currentAccount)void confirmRole(currentAccount,++roleSeq);});
window.addEventListener('pageshow',async event=>{
    if(!event.persisted||!authClient)return;
    try{const {data,error}=await authClient.auth.getSession();renderSession(error?null:data.session);}catch{renderSession(null);}
});
actualizarBarrasAsociadas();
initializeAuth();
