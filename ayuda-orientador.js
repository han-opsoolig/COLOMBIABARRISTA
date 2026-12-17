(() => {
'use strict';
const DUR='https://normograma.crcom.gov.co/crc/compilacion/docs/decreto_1066_2015.htm';
const pet='https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=65334';
const fiscal='https://sicecon.fiscalia.gov.co/denuncia/ingresoPrincipal';
const local='./guia-juridica.html#ruta';
const cases={
 riesgo:{
   base:['Seguridad primero','Si puedes hacerlo sin riesgo, llama al 123 o pide atención médica del evento. No te expongas para grabar. No hace falta llenar nada aquí.','tel:123','Llamar al 123'],detail:[]
 },
 autoridad:{
   base:['Distingue la denuncia de la queja','Si hay riesgo actual, usa el 123. La Fiscalía atiende posibles delitos; el canal de Policía aborda quejas de servicio; Procuraduría es una vía disciplinaria. Una no reemplaza automáticamente a otra. También puedes consultar la ruta de acompañamiento independiente.','#grupo-juridico','Ver ruta de apoyo independiente'],
   detail:[
    ['Me lesionaron o me amenazaron',['Posible hecho penal','Si necesitas atención médica, atiéndete primero. Presenta los hechos a Fiscalía sin afirmar qué delito es. Si el portal no cubre tu caso, llama al 122 o acude a una sede. Guarda la constancia oficial. No envíes pruebas por este bot.',fiscal,'Abrir portal oficial de Fiscalía']],
    ['Quiero que revisen el servicio policial',['Queja por la atención policial','En el canal de Policía narra los hechos observados, con fecha y lugar. Pide y conserva el radicado. Una posible falta disciplinaria o un posible delito se tramitan por vías distintas.','https://spqrs.policia.gov.co/pqrs/Incidente/Menu','Abrir canal oficial de Policía']],
    ['Quiero presentar una queja disciplinaria',['Vía disciplinaria externa','Consulta el canal de queja de la Procuraduría y presenta hechos verificables. La autoridad decide su competencia. Si pudo haber delito, no reemplaza la ruta ante Fiscalía.','https://sedeelectronica.procuraduria.gov.co/PQRDSF/','Abrir sede de Procuraduría']],
    ['Consulto sobre la dosis personal o un registro',['Distingue porte, consumo y distribución','Si es seguro, pide con calma el motivo, la norma aplicable y copia de cualquier decisión. La Ley 30 define la dosis para uso personal; el porte exclusivamente para consumo propio se distingue de vender o distribuir. No presume permiso para consumir o ingresar a cualquier escenario. Revisa si se trata de una regla del evento, consumo en espacio público, una medida de Policía o un posible caso penal. Si hay detención o una sanción, busca orientación de un abogado o la Defensoría y verifica los plazos.','./guia-juridica.html#policia','Leer dosis personal, reglas locales y cómo pedir el fundamento']],
    ['Me impidieron grabar un procedimiento',['Grabación de procedimientos policiales','El artículo 21 prevé la grabación del procedimiento policial, salvo restricciones expresas de ley. No te expongas para grabar, no intervengas en el procedimiento y no publiques a terceros. Si hubo restricción, anota la justificación que te comunicaron. Si es seguro, pide el fundamento y la constancia sin interferir.','https://www.funcionpublica.gov.co/eva/gestornormativo/norma_pdf.php?i=80538#page=6','Abrir Ley 1801, artículo 21']]
   ]
 },
 logistica:{
   base:['Pide respuesta por escrito al responsable','Identifica al organizador o proveedor. Guarda boleta y constancias sin publicar el QR. Si hubo una agresión, considera también la ruta penal.',local,'Consultar rutas para logística y boletería'],
   detail:[
    ['No encontré atención en la fila o en la puerta',['Pide el canal de la Comisión Local','El Estatuto prevé un mecanismo de quejas y reclamos por el evento. Pide el canal a la Alcaldía o Secretaría de Gobierno y el contacto del organizador. No necesitas entrar al PMU para buscar orientación.',DUR+'#2.2.3.1.11','Abrir Estatuto, artículo sobre quejas y reclamos']],
    ['El problema fue con la compra o devolución',['Reclamo al proveedor','Solicita por escrito al proveedor una respuesta concreta. Conserva la boleta, la publicidad aplicable y el radicado. Revisa después la ruta de protección al consumidor; no se garantiza devolución.','https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=44306','Abrir Estatuto del Consumidor, artículo 58']],
    ['Hubo una agresión de personal de logística',['Protege tu seguridad y separa las dos vías','Pide atención médica si corresponde. La queja al organizador puede documentar el servicio, pero no sustituye una posible denuncia ante Fiscalía. Conserva originales y solicita preservación de registros al responsable.',fiscal,'Abrir portal oficial de Fiscalía']]
   ]
 },
 sancion:{
   base:['Pide la decisión y el fundamento','Distingue restricción de un partido, sanción personal y problema de boletería. Si tienes un acto notificado, consulta sus instrucciones de inmediato: una petición no sustituye un recurso.','./guia-juridica.html#derechos','Consultar Estatuto y procedimiento aplicable'],
   detail:[
    ['Tengo un comparendo o una sanción notificada',['Conserva la notificación y verifica el plazo','Lee la autoridad, el artículo invocado y la fecha de audiencia. El Decreto 1085 compila un procedimiento especial de espectáculos, con recursos en la audiencia cuando ese régimen aplica. No supongas que vale para todo comparendo ni que la queja suspende el plazo.','https://www1.funcionpublica.gov.co/eva/gestornormativo/norma_pdf.php?i=77714#page=31','Abrir Decreto 1085, procedimiento especial']],
    ['Fue una restricción general del partido',['Pide el protocolo, el aparte público del acta y el motivo','Solicita al organizador y a la Comisión Local qué se decidió, quién lo decidió y a qué partido aplica. No equivale automáticamente a una sanción individual ni garantiza el ingreso.',DUR+'#2.2.3.1.18','Abrir Estatuto, artículo sobre actas']],
    ['La restricción fue por una pancarta o un trapo',['Pide una justificación verificable','El caso T-324 de 2026 de El Campín protegió una expresión crítica y exigió justificar las restricciones. No significa que cualquier mensaje u objeto deba admitirse. Guarda lo que puedas sin exponerte.', 'https://www.corteconstitucional.gov.co/relatoria/2026/T-324-26.htm','Abrir Sentencia T-324 de 2026']]
   ]
 },
 respuesta:{
   base:['Recupera la constancia de la solicitud','Identifica el destinatario, qué le pediste, la fecha y el radicado. No hay un término único. No compartas aquí el número completo ni documentos personales.',local,'Consultar rutas de seguimiento'],
   detail:[
    ['Presenté un derecho de petición ante una autoridad',['Verifica qué clase de petición hiciste','La regla general es 15 días hábiles; para documentos o información son 10, y para consultas 30, salvo término especial. Conserva la constancia y lo que te respondieron. Personería o Defensoría pueden orientarte si falta respuesta de fondo.',pet,'Abrir Ley 1755, artículos 14 y 23']],
    ['Presenté una denuncia penal',['Consulta el estado en Fiscalía','Usa la constancia o el número de noticia criminal en los canales de Fiscalía o llama al 122. Los plazos generales del derecho de petición no son un plazo para que termine la investigación. No presentes un duplicado sin verificar primero.','https://www.fiscalia.gov.co/colombia/servicios-de-informacion-al-ciudadano/donde-y-como-denunciar/','Abrir canales oficiales de Fiscalía']],
    ['Reclamé al organizador o a la empresa privada',['Distingue reclamo de consumo y petición a un privado','Guarda recibo y respuesta. Las peticiones para proteger derechos fundamentales ante organizaciones privadas tienen supuestos específicos en el artículo 32; no todo reclamo comercial cae en ese régimen. Consulta la ruta según lo que pediste.',pet,'Abrir Ley 1755, artículo 32']]
   ]
 }
};
const get=id=>document.getElementById(id), select=get('orientacion'), follow=get('orientacion-pregunta'), details=get('orientacion-detalle'), result=get('orientacion-resultado');
if(!select||!follow||!details||!result)return;
function show(data){
 if(!data){result.hidden=true;return;}
 const [heading,step,url,label]=data;
 get('orientacion-respuesta').textContent=heading;
 get('orientacion-paso').textContent=step;
 const a=get('orientacion-enlace');a.href=url;a.textContent=label;
 if(url.startsWith('https://')){a.target='_blank';a.rel='noopener noreferrer';a.textContent+=' (abre en otra pestaña)';}else{a.removeAttribute('target');a.removeAttribute('rel');}
 const offer=get('orientacion-documento');
 if(offer)offer.dataset.case=select.value;
 const safety=get('oferta-seguridad');
 if(safety)safety.hidden=select.value!=='riesgo';
 const status=get('documento-status');
 if(status)status.textContent='';
 result.hidden=false;
}
function selected(){return Object.hasOwn(cases,select.value)?cases[select.value]:null;}
select.addEventListener('change',()=>{
 const c=selected();
 follow.replaceChildren();
 details.hidden=!c?.detail.length;
 if(c?.detail.length){
  const none=document.createElement('option');none.value='';none.textContent='Selecciona el detalle que corresponde';follow.append(none);
  c.detail.forEach(([label],i)=>{const o=document.createElement('option');o.value=String(i);o.textContent=label;follow.append(o);});
 }
 show(c?.base);
});
follow.addEventListener('change',()=>{
 const c=selected(); if(!c)return;
 const row=/^[0-9]+$/.test(follow.value)?c.detail[Number(follow.value)]:null;
 show(row?.[1]||c.base);
});
})();
