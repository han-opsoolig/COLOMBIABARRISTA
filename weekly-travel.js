(() => {
  'use strict';
  const dateFmt = new Intl.DateTimeFormat('es-CO', {weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
  const numberFmt = new Intl.NumberFormat('es-CO');
  function text(tag, value) {
    const el = document.createElement(tag);
    el.textContent = value;
    return el;
  }
  function source(url, label, allowed) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port ||
          !allowed.includes(parsed.hostname)) return null;
      const anchor = text('a', label);
      anchor.href = parsed.href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      return anchor;
    } catch { return null; }
  }
  function mount(root, client) {
    if (!root || typeof client?.rpc !== 'function') throw Error('Contenedor o acceso de Supabase no disponible.');
    let generation = 0;
    let active = false;
    root.hidden = true;
    function clear() { root.replaceChildren(); }
    async function refresh() {
      if (!active) return;
      const current = ++generation;
      const headline = text('h2', 'Tu equipo de visita esta semana');
      const status = text('p', 'Consultando la agenda…');
      status.setAttribute('role', 'status');
      root.replaceChildren(headline, status);
      try {
        const {data, error} = await client.rpc('cb_weekly_team_travel');
        if (!active || current !== generation) return;
        if (error) throw error;
        if (!Array.isArray(data) || !data.length) {
          status.textContent = 'No hay partidos de visita confirmados para tu equipo en esta agenda esta semana.';
          return;
        }
        status.textContent = 'Agenda editorial de lunes a domingo, hora de Colombia.';
        const list = document.createElement('ul');
        for (const match of data) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(match.match_date || '')) continue;
          const time = new Date(match.match_date+'T00:00:00Z');
          if (!Number.isFinite(time.valueOf())) continue;
          const li = document.createElement('li');
          li.append(text('strong', match.title || match.team_name),
            text('p', dateFmt.format(time)+' · '+match.origin_city+' → '+match.destination_city));
          const km = match.distance_km;
          if (Number.isInteger(km) && km > 0 && km <= 2600) {
            li.append(text('p','Aprox. '+numberFmt.format(km)+' km en línea recta entre cabeceras. No es distancia vial.'));
            const distance = source(match.distance_source_url,'Ver fuente cartográfica del DANE',
              ['geoportal.dane.gov.co']);
            if (distance) li.append(distance);
          } else li.append(text('p','Distancia aún no verificada.'));
          const fixture = source(match.fixture_source_url, 'Ver programación oficial',
            ['dimayor.com.co','www.dimayor.com.co','fcf.com.co','www.fcf.com.co']);
          if (fixture) li.append(fixture);
          list.append(li);
        }
        if (list.childElementCount) root.append(list);
        else status.textContent = 'No se encontraron partidos con fechas válidas.';
      } catch {
        if (active && current === generation) status.textContent = 'Todavía no podemos consultar la agenda de visitas.';
      }
    }
    return Object.freeze({
      setAccess(allowed) {
        const next = allowed === true;
        if (!next) {active=false;generation++;clear();root.hidden=true;return;}
        if (active) return;
        active=true;root.hidden=false;void refresh();
      },
      refresh,
      destroy() { active=false;generation++;clear();root.hidden=true; }
    });
  }
  window.CBWeeklyTravel=Object.freeze({mount});
})();
