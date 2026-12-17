(() => {
  'use strict';
  const teams = [
    ['AtleticoBucaramanga','Atlético Bucaramanga'],['AtleticoNacional','Atlético Nacional'],
    ['AmericaDeCali','América de Cali'],['Millonarios','Millonarios'],['SantaFe','Independiente Santa Fe'],
    ['Junior','Junior'],['DeportivoCali','Deportivo Cali'],['Medellin','Independiente Medellín'],
    ['OnceCaldas','Once Caldas'],['DeportesTolima','Deportes Tolima'],['Pereira','Deportivo Pereira']
  ];
  const tmpl = `<h3>Partidos de visita verificados</h3>
  <p>Primero crea la entrada de la ruta diaria. Luego confirma aquí que el equipo juega como visitante, con la programación oficial.</p>
  <form data-selection>
    <label>Equipo <select name="team" required></select></label>
    <label>Fecha del partido <input name="matchDate" type="date" required></label>
    <button type="submit">Consultar entrada de calendario</button>
  </form>
  <p data-status role="status"></p>
  <form data-edit hidden>
    <p data-match></p>
    <label>Ciudad base del equipo <input name="origin" maxlength="100" required></label>
    <label>Enlace oficial que confirma la visita <input name="fixture" type="url" maxlength="512" required></label>
    <p><a data-source hidden target="_blank" rel="noopener noreferrer">Revisar programación registrada (nueva pestaña)</a></p>
    <label>Distancia entre cabeceras <select name="distanceMode">
       <option value="none">Dejar distancia pendiente</option>
       <option value="keep">Conservar distancia publicada</option>
       <option value="compute">Calcular con centroides oficiales DANE</option>
    </select></label>
    <fieldset data-distance hidden disabled>
     <legend>Datos públicos de las cabeceras municipales</legend>
     <p><a target="_blank" rel="noopener noreferrer" href="https://geoportal.dane.gov.co/mparcgis/rest/services/Divipola/Serv_DIVIPOLA_MGN_2025/FeatureServer/305">Consultar fuente DANE</a>. Usa centros de cabeceras WGS84, nunca trayectos ni ubicaciones de personas.</p>
     <label>Código DIVIPOLA de origen (5 dígitos) <input name="originCode" inputmode="numeric" pattern="[0-9]{5}" required></label>
     <label>Latitud de origen <input name="originLat" type="number" min="-5" max="14" step="any" required></label>
     <label>Longitud de origen <input name="originLon" type="number" min="-83" max="-66" step="any" required></label>
     <label>Código DIVIPOLA de destino (5 dígitos) <input name="destinationCode" inputmode="numeric" pattern="[0-9]{5}" required></label>
     <label>Latitud de destino <input name="destinationLat" type="number" min="-5" max="14" step="any" required></label>
     <label>Longitud de destino <input name="destinationLon" type="number" min="-83" max="-66" step="any" required></label>
    </fieldset>
    <p data-current-distance></p>
    <label>Estado del recordatorio <select name="state"><option value="draft">Borrador / retirar</option><option value="active">Publicar para oyentes</option></select></label>
    <button type="submit">Guardar recordatorio</button>
  </form>`;
  function todayBogota() {
    const pieces = new Intl.DateTimeFormat('en',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'America/Bogota'}).formatToParts(new Date());
    const p = t=>pieces.find(i=>i.type===t)?.value;
    return [p('year'),p('month'),p('day')].join('-');
  }
  function mount(root, client) {
    if (!root || typeof client?.rpc !== 'function') throw Error('Panel o Supabase no disponible.');
    let generation=0, active=false, selected=null;
    root.hidden=true;
    function clear() { root.replaceChildren(); selected=null; }
    function show() {
      root.innerHTML=tmpl; // Static author-owned HTML; all database values use textContent/value.
      const selection=root.querySelector('[data-selection]');
      const editor=root.querySelector('[data-edit]');
      const status=root.querySelector('[data-status]');
      const field=root.querySelector('[data-distance]');
      const link=root.querySelector('[data-source]');
      const s=n=>selection.elements.namedItem(n);
      const e=n=>editor.elements.namedItem(n);
      const match=root.querySelector('[data-match]');
      const dist=root.querySelector('[data-current-distance]');
      const updateMode=()=>{ const enabled=e('distanceMode').value==='compute';field.hidden=!enabled;field.disabled=!enabled; };
      for(const [key,name] of teams){ const opt=document.createElement('option');opt.value=key;opt.textContent=name;s('team').append(opt);}
      s('matchDate').value=todayBogota();
      selection.addEventListener('change',()=>{generation++;selected=null;editor.hidden=true;status.textContent='Consulta la entrada elegida.';});
      e('distanceMode').addEventListener('change',updateMode);
      function hydrate(row) {
        match.textContent=row.title+' · '+row.destination_city+
          (row.route_published?' · Ruta diaria publicada.':' · Ruta diaria en borrador; ningún oyente verá este aviso aún.')+
          (row.requires_review?' Cambió el calendario. Verifica y vuelve a guardarlo antes de publicarlo.':'');
        e('origin').value=row.origin_city||'';
        e('fixture').value=row.fixture_source_url||'';
        link.hidden=true;link.removeAttribute('href');
        try {
          const url=new URL(row.fixture_source_url);
          if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
             /^(?:www\.)?(?:dimayor\.com\.co|fcf\.com\.co)$/.test(url.hostname)) {
              link.href=url.href;link.hidden=false;
          }
        } catch {}
        e('state').value=(row.active&&!row.requires_review)?'active':'draft';
        e('distanceMode').value=Number.isInteger(row.distance_km)?'keep':'none';
        dist.textContent=Number.isInteger(row.distance_km)?`Última distancia: ${row.distance_km} km en línea recta.`:'Sin distancia verificada.';
        updateMode();
        editor.hidden=false;
      }
      async function get(key, date, done) {
        const current=++generation;
        editor.hidden=true; selected=null; status.textContent='Consultando…';
        try {
          const {data,error}=await client.rpc('cb_weekly_away_admin_read',{p_team_key:key,p_date:date});
          if (!active||current!==generation) return;
          if(error) throw error;
          if(!Array.isArray(data)||!data[0]){status.textContent='Primero crea una entrada de ruta diaria para ese equipo y fecha.';return;}
          selected={key,date}; hydrate(data[0]); status.textContent=done||'Entrada lista para revisar.';
        } catch {
          if(active&&current===generation) status.textContent='No fue posible cargar la entrada.';
        }
      }
      selection.addEventListener('submit',ev=>{ev.preventDefault();if(active)void get(s('team').value,s('matchDate').value);});
      editor.addEventListener('submit',async ev=>{
        ev.preventDefault();
        if(!active||!selected) return;
        const current=++generation;
        const {key,date}=selected;
        const mode=e('distanceMode').value;
        const button=editor.querySelector('button[type="submit"]');
        const args={p_team_key:key,p_date:date,p_origin_city:e('origin').value.trim(),p_fixture_source:e('fixture').value.trim(),
          p_active:e('state').value==='active',p_keep_distance:mode==='keep'};
        if(mode==='compute') Object.assign(args,{
          p_origin_code:e('originCode').value,p_destination_code:e('destinationCode').value,
          p_origin_lat:e('originLat').valueAsNumber,p_origin_lon:e('originLon').valueAsNumber,
          p_destination_lat:e('destinationLat').valueAsNumber,p_destination_lon:e('destinationLon').valueAsNumber
        });
        button.disabled=true;status.textContent='Guardando…';
        try {
          const {data,error}=await client.rpc('cb_weekly_away_save',args);
          if(!active||current!==generation) return;
          if(error || data!==true) {
            status.textContent=error?.code==='22023' && typeof error.message==='string' ? error.message : 'No fue posible guardar el aviso.';
            return;
          }
          await get(key,date,'Recordatorio guardado.');
        } catch {
          if(active&&current===generation) status.textContent='No fue posible guardar el aviso.';
        } finally {button.disabled=false;}
      });
    }
    return Object.freeze({
      setAccess(allowed){
        if(allowed===true){if(active)return;active=true;root.hidden=false;show();return;}
        active=false;generation++;clear();root.hidden=true;
      },
      destroy(){active=false;generation++;clear();root.hidden=true;}
    });
  }
  window.CBWeeklyAwayAdmin=Object.freeze({mount});
})();
