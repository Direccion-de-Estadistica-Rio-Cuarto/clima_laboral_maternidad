/* ==========================================================================
   Encuesta de Clima Laboral 2026 · Maternidad Hortensia Gardey de Kowalk
   Receptor de respuestas en Google Apps Script → Google Sheets

   Recibe por POST el JSON que arma js/encuesta.js y agrega una fila por
   respuesta en la hoja «Respuestas». Instrucciones de instalación en
   apps-script/LEEME.md.

   Anonimato: no se guarda la hora de recepción ni ningún dato del
   navegador. La única fecha es la que manda el formulario, redondeada a la
   hora. Apps Script no da acceso a la IP de quien envía.
   ========================================================================== */

var CONFIG = {
  // Identificador del formulario (atributo data-encuesta). Se rechaza cualquier otro.
  encuesta: 'clima-laboral-maternidad-kowalk-2026',
  hoja: 'Respuestas',
  // Si el script NO está vinculado a la planilla, poner el ID de la planilla en
  // Propiedades del script → ID_PLANILLA. Si está vinculado, se usa la planilla activa.
  propiedadPlanilla: 'ID_PLANILLA',
  maxBytes: 100000,        // tamaño máximo del cuerpo del POST
  maxTexto: 5000,          // caracteres máximos por celda
  separador: ' | '         // para las preguntas de selección múltiple
};

// Columnas fijas, en el orden del cuestionario. Si llega un campo que no está
// en la lista (por ejemplo, tras agregar una pregunta), se agrega al final.
var COLUMNAS = [
  'codigo', 'fecha', 'formulario', 'version',
  'p00_genero', 'p00_genero_detalle',
  'p01_area', 'p02_contratacion', 'p03_antiguedad',
  'p04_labor', 'p04_labor_otro',
  'p05_conformidad',
  'p06_disconformidad', 'p06_disconformidad_otro',
  'p07_area_preferida', 'p07_area_preferida_otro', 'p07_area_preferida_porque',
  'p08_ambiente', 'p09_tareas', 'p10_recursos', 'p11_jefatura', 'p12_equipo',
  'p13_seguridad', 'p14_comunicacion', 'p15_derechos', 'p16_deberes',
  'p17_compromiso', 'p18_uso_recursos', 'p19_motivacion', 'p20_valoracion',
  'p21_capacitacion',
  'p22_capacitaciones', 'p22_capacitaciones_otro',
  'p23a_equipamiento', 'p23b_insumos', 'p23c_ropa',
  'p23a_falla', 'p23a_falla_otro',
  'p23b_falla', 'p23b_falla_otro',
  'p23c_falla', 'p23c_falla_otro',
  'p24a_equipamiento', 'p24b_insumos', 'p24c_ropa',
  'p25_procedimientos', 'p25_motivos', 'p25_motivos_otro',
  'p26_satisfaccion',
  'p27_enps', 'p27_motivo', 'p27_motivo_otro',
  'p28_cambios',
  'p29_comentarios'
];

/* ---------- Entradas del web app -------------------------------------- */

function doPost(e) {
  try {
    var cuerpo = e && e.postData && e.postData.contents;
    if (!cuerpo) return salida({ ok: false, error: 'sin_datos' });
    if (cuerpo.length > CONFIG.maxBytes) return salida({ ok: false, error: 'demasiado_grande' });

    var r;
    try { r = JSON.parse(cuerpo); } catch (err) { return salida({ ok: false, error: 'json_invalido' }); }

    var error = validar(r);
    if (error) return salida({ ok: false, error: error });

    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      var hoja = obtenerHoja();
      // Reintento del mismo envío (p. ej., se cortó la conexión): no se duplica
      if (existeCodigo(hoja, r.codigo)) return salida({ ok: true, codigo: r.codigo, duplicado: true });
      guardar(hoja, r);
    } finally {
      lock.releaseLock();
    }
    return salida({ ok: true, codigo: r.codigo });
  } catch (err) {
    console.error(err);
    return salida({ ok: false, error: 'error_interno' });
  }
}

// Para comprobar que el despliegue responde: abrir la URL del web app en el navegador.
function doGet() {
  return salida({ ok: true, servicio: CONFIG.encuesta });
}

/* ---------- Validación ------------------------------------------------ */

function validar(r) {
  if (!r || typeof r !== 'object') return 'formato';
  if (r.encuesta !== CONFIG.encuesta) return 'encuesta_desconocida';
  if (typeof r.codigo !== 'string' || !/^[A-Z2-9]{6}$/.test(r.codigo)) return 'codigo_invalido';
  if (typeof r.fecha !== 'string' || isNaN(Date.parse(r.fecha))) return 'fecha_invalida';
  if (!r.respuestas || typeof r.respuestas !== 'object' || Array.isArray(r.respuestas)) return 'sin_respuestas';
  var claves = Object.keys(r.respuestas);
  if (!claves.length || claves.length > 200) return 'respuestas_invalidas';
  for (var i = 0; i < claves.length; i++) {
    // Solo nombres de campo del formulario: evita columnas arbitrarias
    if (!/^p\d{2}[a-z]?(_[a-z0-9]+)*$/.test(claves[i])) return 'campo_invalido';
    var v = r.respuestas[claves[i]];
    var vals = Array.isArray(v) ? v : [v];
    for (var j = 0; j < vals.length; j++) {
      if (typeof vals[j] !== 'string' && typeof vals[j] !== 'number') return 'valor_invalido';
    }
  }
  return null;
}

/* ---------- Planilla -------------------------------------------------- */

function obtenerHoja() {
  var id = PropertiesService.getScriptProperties().getProperty(CONFIG.propiedadPlanilla);
  var libro = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!libro) throw new Error('No hay planilla: vincular el script a una planilla o definir ' + CONFIG.propiedadPlanilla);
  var hoja = libro.getSheetByName(CONFIG.hoja) || libro.insertSheet(CONFIG.hoja);
  if (hoja.getLastRow() === 0) {
    hoja.appendRow(COLUMNAS);
    hoja.setFrozenRows(1);
    hoja.getRange(1, 1, 1, COLUMNAS.length).setFontWeight('bold');
  }
  return hoja;
}

function existeCodigo(hoja, codigo) {
  var filas = hoja.getLastRow() - 1;
  if (filas < 1) return false;
  return !!hoja.getRange(2, 1, filas, 1).createTextFinder(codigo).matchEntireCell(true).findNext();
}

function guardar(hoja, r) {
  var ancho = hoja.getLastColumn();
  var encabezado = hoja.getRange(1, 1, 1, ancho).getValues()[0];

  // Campos nuevos que no están en el encabezado: se agregan al final
  var nuevos = Object.keys(r.respuestas).filter(function (k) { return encabezado.indexOf(k) === -1; });
  if (nuevos.length) {
    hoja.getRange(1, ancho + 1, 1, nuevos.length).setValues([nuevos]).setFontWeight('bold');
    encabezado = encabezado.concat(nuevos);
  }

  var meta = { codigo: r.codigo, formulario: r.formulario, version: r.version };
  var fila = encabezado.map(function (col) {
    // Fecha real de Sheets (en la zona horaria de la planilla), ya redondeada a la hora
    if (col === 'fecha') return new Date(r.fecha);
    var v = meta.hasOwnProperty(col) ? meta[col] : r.respuestas[col];
    return celda(v);
  });
  hoja.appendRow(fila);
}

// Convierte un valor en algo seguro para la celda. Las escalas (Likert 1 a 5,
// eNPS 0 a 10) quedan como número para poder calcular; el resto, como texto.
function celda(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number' && isFinite(v)) return v;
  if (typeof v === 'string' && /^\d{1,2}$/.test(v)) return Number(v);
  var t = Array.isArray(v) ? v.map(String).join(CONFIG.separador) : String(v);
  t = t.slice(0, CONFIG.maxTexto);
  // Un texto libre que empieza con = + - @ se tomaría como fórmula
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
  return t;
}

function salida(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- Utilidades para correr desde el editor -------------------- */

// Crea la hoja con el encabezado. Correrla una vez antes de desplegar
// (también sirve para autorizar los permisos del script).
function prepararPlanilla() {
  var hoja = obtenerHoja();
  console.log('Hoja lista: ' + hoja.getParent().getName() + ' › ' + hoja.getName());
}

// Simula un envío. Agrega una fila de prueba que después hay que borrar.
function probarEnvio() {
  var r = doPost({ postData: { contents: JSON.stringify({
    encuesta: CONFIG.encuesta, formulario: 'FO-SGC-05-IDI.11', version: '1',
    codigo: 'PRUEB2', fecha: new Date().toISOString(),
    respuestas: { p00_genero: 'mujer', p08_ambiente: '4', p06_disconformidad: ['a', 'b'], p29_comentarios: '=prueba' }
  }) } });
  console.log(r.getContent());
}
