/* ==========================================================================
   SISTEMA DE CONTROL DE ACCESO — LÓGICA OPTIMIZADA
   Este archivo maneja el almacenamiento local, interactividad del formulario,
   dibujo de firmas en canvas táctiles/mouse, y listado de registros.
   ========================================================================== */

// Nombre de la clave utilizada para almacenar los datos en localStorage
const STORAGE_KEY = 'dc_access_records_v1';

/**
 * Carga los registros desde localStorage de manera segura.
 * Retorna un arreglo vacío si no hay registros o si ocurre un error.
 */
function loadRecords() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch (e) {
    console.error('Error cargando registros:', e);
    return [];
  }
}

/**
 * Guarda el arreglo de registros provisto en localStorage.
 */
function saveRecords(records) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch (e) {
    console.error('Error guardando registros:', e);
  }
}

/* ==========================================================================
   1. CONTROL DE PESTAÑAS (TABS)
   ========================================================================== */
const tabs = document.querySelectorAll('.tab');
const views = document.querySelectorAll('.view');

tabs.forEach(tab => {
  tab.addEventListener('click', () => {
    // Quitamos 'active' de todas las pestañas y vistas
    tabs.forEach(t => t.classList.remove('active'));
    views.forEach(v => v.classList.remove('active'));

    // Activamos la pestaña seleccionada y su vista correspondiente
    tab.classList.add('active');
    document.getElementById(tab.dataset.view).classList.add('active');

    // Carga los datos dinámicamente según la pestaña seleccionada
    if (tab.dataset.view === 'viewSalida') renderPending();
    if (tab.dataset.view === 'viewHistorial') renderHistory();
  });
});

/* ==========================================================================
   2. TOGGLE DE PROCEDENCIA (INTERNO / EXTERNO)
   ========================================================================== */
const radios = document.querySelectorAll('input[name="origen"]');
const bloqueInterno = document.getElementById('bloqueInterno');
const bloqueExterno = document.getElementById('bloqueExterno');
const areaInput = document.getElementById('area');
const empresaInput = document.getElementById('empresa');
const contactoInput = document.getElementById('contactoInterno');

/**
 * Muestra/oculta campos según el origen ("interno" o "externo")
 * y asigna/remueve el atributo "required" dinámicamente.
 */
function updateOrigen() {
  const isInterno = document.querySelector('input[name="origen"]:checked').value === 'interno';

  // Toggle de visibilidad de los bloques usando classList.toggle
  bloqueInterno.classList.toggle('active', isInterno);
  bloqueExterno.classList.toggle('active', !isInterno);

  // Asignación directa del atributo required (booleano)
  areaInput.required = isInterno;
  empresaInput.required = !isInterno;
  contactoInput.required = !isInterno;
}

// Escuchamos los cambios en los radio buttons de procedencia
radios.forEach(r => r.addEventListener('change', updateOrigen));
updateOrigen(); // Ejecución inicial para fijar el estado por defecto

/* ==========================================================================
   3. BOTONES DE TIEMPO ESTIMADO RÁPIDO (PRESETS)
   ========================================================================== */
const timePresetsContainer = document.getElementById('timePresetsContainer');
const customTimeInput = document.getElementById('customTimeInput');
const tiempoEstimadoValor = document.getElementById('tiempoEstimadoValor');
const tiempoEstimadoUnidad = document.getElementById('tiempoEstimadoUnidad');

/**
 * Asigna la duración según el botón rápido presionado o muestra entrada manual
 */
function setEstimatedTime(btn) {
  // Desactivamos el botón previamente activo y activamos el actual
  timePresetsContainer.querySelector('.preset-btn.active')?.classList.remove('active');
  btn.classList.add('active');

  const isCustom = btn.dataset.value === 'custom';

  // Si elige 'Otro', muestra los inputs numéricos; si no, los oculta
  customTimeInput.classList.toggle('active', isCustom);
  tiempoEstimadoValor.required = isCustom;

  if (!isCustom) {
    // Escribe automáticamente los valores preestablecidos del botón en los campos del formulario
    tiempoEstimadoValor.value = btn.dataset.value;
    tiempoEstimadoUnidad.value = btn.dataset.unit;
  } else {
    // Si es manual, limpia el valor anterior
    tiempoEstimadoValor.value = '';
  }
}

// Asignamos listeners a cada botón de tiempo estimado
timePresetsContainer.querySelectorAll('.preset-btn').forEach(btn => {
  btn.addEventListener('click', () => setEstimatedTime(btn));
});

// Reinicia la selección de tiempo al preset predeterminado (30 min)
function resetPresets() {
  const defaultBtn = timePresetsContainer.querySelector('.preset-btn[data-value="30"]');
  if (defaultBtn) setEstimatedTime(defaultBtn);
}
resetPresets(); // Ejecución inicial

/* ==========================================================================
   4. VISITANTES DINÁMICOS
   ========================================================================== */
const visitorsContainer = document.getElementById('visitorsContainer');
let visitorCount = 0;

/**
 * Agrega una tarjeta con campos para registrar un nuevo visitante.
 */
function addVisitorRow() {
  visitorCount++;
  const card = document.createElement('div');
  card.className = 'visitor-card';
  card.innerHTML = `
    <div class="visitor-head">
      <span class="tag">Persona ${visitorCount}</span>
      ${visitorCount > 1 ? '<button type="button" class="remove-visitor">Quitar</button>' : ''}
    </div>
    <div class="grid cols-3">
      <div>
        <label>Nombres <span class="req">*</span></label>
        <input type="text" class="v-nombres" required>
      </div>
      <div>
        <label>Apellidos <span class="req">*</span></label>
        <input type="text" class="v-apellidos" required>
      </div>
      <div>
        <label>DNI / Documento <span class="req">*</span></label>
        <input type="text" class="v-dni" inputmode="numeric" required>
      </div>
    </div>
  `;
  visitorsContainer.appendChild(card);
}

// Delegación de eventos en el contenedor de visitantes para eliminar filas
visitorsContainer.addEventListener('click', e => {
  if (e.target.classList.contains('remove-visitor')) {
    e.target.closest('.visitor-card').remove();
    renumberVisitors();
  }
});

/**
 * Renombra las etiquetas de secuencia (Persona 1, Persona 2, etc.) tras una eliminación.
 */
function renumberVisitors() {
  visitorsContainer.querySelectorAll('.visitor-card').forEach((card, idx) => {
    card.querySelector('.tag').textContent = `Persona ${idx + 1}`;
  });
}

document.getElementById('addVisitorBtn').addEventListener('click', addVisitorRow);
addVisitorRow(); // Iniciamos con el primer visitante obligatorio por defecto

/* ==========================================================================
   5. FIRMA DIGITAL (COMPACTADA E HÍBRIDA TÁCTIL/MOUSE)
   ========================================================================== */
function setupSignaturePad(canvas, tsEl) {
  const ctx = canvas.getContext('2d');
  let drawing = false, hasSignature = false;

  // Ajusta la resolución del canvas según la densidad de píxeles (Evita firmas borrosas)
  const resize = () => {
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    canvas.width = rect.width * ratio;
    canvas.height = rect.height * ratio;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0f172a';
  };

  resize();
  window.addEventListener('resize', resize);

  // Obtiene coordenadas X e Y adaptándose a eventos táctiles o de ratón
  const getPos = e => {
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches?.[0] || e;
    return { x: touch.clientX - rect.left, y: touch.clientY - rect.top };
  };

  // Callback unificado de dibujo
  const draw = (e, isStart) => {
    e.preventDefault();
    const pos = getPos(e);

    if (isStart) {
      drawing = true;
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
    } else if (drawing) {
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
      if (!hasSignature) {
        hasSignature = true;
        if (tsEl) tsEl.textContent = `Firmado: ${new Date().toLocaleString('es-PE')}`;
      }
    }
  };

  // Registrar eventos comunes
  canvas.addEventListener('mousedown', e => draw(e, true));
  canvas.addEventListener('mousemove', e => draw(e, false));
  window.addEventListener('mouseup', () => drawing = false);

  canvas.addEventListener('touchstart', e => draw(e, true), { passive: false });
  canvas.addEventListener('touchmove', e => draw(e, false), { passive: false });
  canvas.addEventListener('touchend', () => drawing = false);

  return {
    clear: () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      hasSignature = false;
      if (tsEl) tsEl.textContent = '— sin firmar —';
    },
    isEmpty: () => !hasSignature,
    dataUrl: () => canvas.toDataURL('image/png'),
    resize
  };
}

const canvasEntrada = document.getElementById('canvasEntrada');
const tsEntrada = document.getElementById('tsEntrada');
const padEntrada = setupSignaturePad(canvasEntrada, tsEntrada);
document.getElementById('clearEntrada').addEventListener('click', () => padEntrada.clear());

/* ==========================================================================
   6. SUBMIT: NUEVO INGRESO
   ========================================================================== */
const form = document.getElementById('accessForm');
const confirmBox = document.getElementById('confirmBox');
const confirmText = document.getElementById('confirmText');

form.addEventListener('submit', e => {
  e.preventDefault();

  if (padEntrada.isEmpty()) {
    return alert('La firma de entrada es obligatoria para guardar el registro.');
  }

  // Mapeamos los datos de los visitantes dinámicos recorriendo el contenedor
  const visitantes = Array.from(visitorsContainer.querySelectorAll('.visitor-card')).map(card => ({
    nombres: card.querySelector('.v-nombres').value.trim(),
    apellidos: card.querySelector('.v-apellidos').value.trim(),
    dni: card.querySelector('.v-dni').value.trim()
  }));

  if (visitantes.some(v => !v.nombres || !v.apellidos || !v.dni)) {
    return alert('Complete todos los campos requeridos para los visitantes.');
  }

  const origen = document.querySelector('input[name="origen"]:checked').value;
  const tiempoValor = Number(tiempoEstimadoValor.value);
  const tiempoUnidad = tiempoEstimadoUnidad.value;
  const tiempoEstimadoMin = tiempoUnidad === 'horas' ? tiempoValor * 60 : tiempoValor;
  const horaEntradaDate = new Date();
  const horaLimiteDate = new Date(horaEntradaDate.getTime() + tiempoEstimadoMin * 60000);

  // Armamos el objeto del registro
  const record = {
    id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    origen,
    area: origen === 'interno' ? areaInput.value.trim() : '',
    jefeArea: origen === 'interno' ? document.getElementById('jefeArea').value.trim() : '',
    empresa: origen === 'externo' ? empresaInput.value.trim() : '',
    contactoInterno: origen === 'externo' ? contactoInput.value.trim() : '',
    visitantes,
    labor: document.getElementById('labor').value.trim(),
    tiempoEstimadoValor: tiempoValor,
    tiempoEstimadoUnidad: tiempoUnidad,
    tiempoEstimadoMin,
    horaLimite: horaLimiteDate.toISOString(),
    equipoIngresa: document.getElementById('equipoIngresa').value.trim(),
    firmaEntrada: padEntrada.dataUrl(),
    horaEntrada: horaEntradaDate.toISOString(),
    firmaSalida: null,
    horaSalida: null,
    estado: 'abierto'
  };

  // Cargamos los registros actuales, agregamos el nuevo y guardamos
  const records = loadRecords();
  records.push(record);
  saveRecords(records);

  // Mostramos mensaje de confirmación superior
  const nombresTxt = visitantes.map(v => `${v.nombres} ${v.apellidos}`).join(', ');
  confirmText.textContent = `${nombresTxt} — ingreso registrado a las ${horaEntradaDate.toLocaleTimeString('es-PE')}. Pendiente de firma de salida.`;
  confirmBox.classList.add('active');
  confirmBox.scrollIntoView({ behavior: 'smooth', block: 'start' });

  // Reiniciamos formulario y tarjetas de visitante
  form.reset();
  padEntrada.clear();
  visitorsContainer.innerHTML = '';
  visitorCount = 0;
  addVisitorRow();
  updateOrigen();
  resetPresets();
  updatePendingCount();
});

/* ==========================================================================
   7. VISTA: REGISTRAR SALIDA (LISTADO DE PENDIENTES)
   ========================================================================== */
const pendingList = document.getElementById('pendingList');
const searchPending = document.getElementById('searchPending');
const pendingCountBadge = document.getElementById('pendingCount');
const exitPads = {}; // Almacena instancias de firmas de salida por id: { [id]: pad }

/**
 * Actualiza el contador de pendientes de salida y destaca alertas vencidas
 */
function updatePendingCount() {
  const records = loadRecords().filter(r => r.estado === 'abierto');
  const count = records.length;
  const overdueCount = records.filter(r => getElapsedInfo(r).overdue).length;

  if (overdueCount > 0) {
    pendingCountBadge.style.background = 'var(--red-500)';
    pendingCountBadge.style.color = '#fff';
    pendingCountBadge.textContent = `${count} · ${overdueCount} ⚠`;
  } else {
    pendingCountBadge.style.background = '';
    pendingCountBadge.style.color = '';
    pendingCountBadge.textContent = count;
  }
}

/**
 * Convierte minutos a un formato de lectura simple (ej: 1h 30min o 45min)
 */
function formatDuration(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}min` : `${m}min`;
}

/**
 * Determina el tiempo transcurrido de un registro y si ha excedido su tiempo límite.
 */
function getElapsedInfo(record) {
  const start = new Date(record.horaEntrada);
  const now = new Date();
  const elapsedMin = Math.floor((now - start) / 60000);

  if (!record.horaLimite) {
    return { text: `${formatDuration(elapsedMin)} dentro`, overdue: false };
  }

  const limite = new Date(record.horaLimite);
  const overdueMin = Math.floor((now - limite) / 60000);

  return overdueMin > 0
    ? { text: `Excedió por ${formatDuration(overdueMin)}`, overdue: true }
    : { text: `${formatDuration(elapsedMin)} dentro`, overdue: false };
}

/**
 * Renderiza la lista de registros con estado 'abierto' (sin salida firmada).
 */
function renderPending() {
  const query = (searchPending.value || '').toLowerCase().trim();
  const records = loadRecords().filter(r => r.estado === 'abierto');

  // Filtramos registros por el query de búsqueda (nombre, apellido, DNI, empresa)
  const filtered = records.filter(r => {
    const haystack = [
      r.empresa, r.area, r.contactoInterno,
      ...r.visitantes.map(v => `${v.nombres} ${v.apellidos} ${v.dni}`)
    ].join(' ').toLowerCase();
    return !query || haystack.includes(query);
  });

  if (filtered.length === 0) {
    pendingList.innerHTML = `<div class="empty-state"><div class="icon">✓</div>No hay ingresos pendientes de salida${query ? ' que coincidan con la búsqueda' : ''}.</div>`;
    return;
  }

  // Generamos el HTML completo usando mapeo de arreglos (más rápido y limpio)
  pendingList.innerHTML = filtered.map(record => {
    const procedencia = record.origen === 'interno'
      ? `Interno · ${record.area || 'sin área'}`
      : `Externo · ${record.empresa || 'sin empresa'}`;

    const nombresTxt = record.visitantes.map(v => `${v.nombres} ${v.apellidos} (DNI ${v.dni})`).join('<br>');
    const elapsedInfo = getElapsedInfo(record);
    const tiempoTxt = record.tiempoEstimadoValor
      ? `Tiempo estimado: ${record.tiempoEstimadoValor} ${record.tiempoEstimadoUnidad}` +
        (record.horaLimite ? ` · Límite: ${new Date(record.horaLimite).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}` : '')
      : '';

    return `
      <div class="pending-item ${elapsedInfo.overdue ? 'is-overdue' : ''}">
        <div class="row1">
          <div>
            <div class="who">${nombresTxt}</div>
            <div class="meta">${procedencia} · ingresó ${new Date(record.horaEntrada).toLocaleString('es-PE')}</div>
          </div>
          <span class="elapsed ${elapsedInfo.overdue ? 'overdue' : ''}">
            ${elapsedInfo.overdue ? '⚠ ' : ''}${elapsedInfo.text}
          </span>
        </div>
        <div class="labor">${record.labor || 'Sin descripción de labor'}${tiempoTxt ? ' · ' + tiempoTxt : ''}</div>
        <div class="exit-actions">
          <button type="button" class="btn-secondary" data-toggle-exit="${record.id}">Firmar salida</button>
        </div>
        <div class="exit-sig-wrap" id="exitwrap-${record.id}">
          <div class="sig-card">
            <h4>Firma de salida</h4>
            <p class="sig-sub">se registra al abandonar la sala</p>
            <canvas id="exitcanvas-${record.id}"></canvas>
            <div class="sig-actions">
              <span class="timestamp" id="exitts-${record.id}">— sin firmar —</span>
              <button type="button" class="clear-btn" data-clear-exit="${record.id}">Limpiar</button>
            </div>
          </div>
          <div class="exit-actions" style="margin-top:10px;">
            <button type="button" class="btn-confirm-exit" data-confirm-exit="${record.id}">Confirmar salida</button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

// Delegación de eventos en pendingList para controlar las firmas de salida
pendingList.addEventListener('click', e => {
  const target = e.target;
  const id = target.dataset.toggleExit || target.dataset.clearExit || target.dataset.confirmExit;
  if (!id) return;

  if (target.dataset.toggleExit) {
    // Alterna visualización del canvas de firma de salida
    const wrap = document.getElementById(`exitwrap-${id}`);
    wrap.classList.toggle('active');

    if (wrap.classList.contains('active') && !exitPads[id]) {
      const canvas = document.getElementById(`exitcanvas-${id}`);
      const ts = document.getElementById(`exitts-${id}`);
      exitPads[id] = setupSignaturePad(canvas, ts);
      setTimeout(() => exitPads[id].resize(), 30);
    }
  } else if (target.dataset.clearExit) {
    // Limpia el lienzo de firma de salida
    exitPads[id]?.clear();
  } else if (target.dataset.confirmExit) {
    // Valida y confirma el cierre del registro de ingreso
    const pad = exitPads[id];
    if (!pad || pad.isEmpty()) {
      return alert('La firma de salida es obligatoria para cerrar el registro.');
    }

    const records = loadRecords();
    const record = records.find(r => r.id === id);
    if (!record) return;

    // Actualizamos datos en el registro
    record.firmaSalida = pad.dataUrl();
    record.horaSalida = new Date().toISOString();
    record.estado = 'cerrado';
    saveRecords(records);

    // Notificamos éxito y hacemos scroll
    confirmText.textContent = `Salida registrada correctamente a las ${new Date().toLocaleTimeString('es-PE')}.`;
    confirmBox.classList.add('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    // Limpiamos referencias
    delete exitPads[id];
    renderPending();
    updatePendingCount();
  }
});

// Filtra la lista de pendientes al escribir en el buscador
searchPending.addEventListener('input', renderPending);

/* ==========================================================================
   8. VISTA: HISTORIAL
   ========================================================================== */
function renderHistory() {
  const records = loadRecords().slice().sort((a, b) => new Date(b.horaEntrada) - new Date(a.horaEntrada));
  const wrap = document.getElementById('historyWrap');

  if (records.length === 0) {
    wrap.innerHTML = `<div class="empty-state"><div class="icon">—</div>Todavía no hay registros.</div>`;
    return;
  }

  // Creamos las filas de la tabla de forma ágil usando map
  const rows = records.map(r => {
    const nombres = r.visitantes.map(v => `${v.nombres} ${v.apellidos}`).join('<br>');
    const dnis = r.visitantes.map(v => v.dni).join('<br>');
    const procedencia = r.origen === 'interno' ? (r.area || 'Interno') : (r.empresa || 'Externo');
    const entrada = new Date(r.horaEntrada).toLocaleString('es-PE');
    const salida = r.horaSalida ? new Date(r.horaSalida).toLocaleString('es-PE') : '—';

    return `
      <tr>
        <td>${nombres}</td>
        <td>${dnis}</td>
        <td>${procedencia}</td>
        <td>${r.labor || ''}</td>
        <td>${entrada}</td>
        <td>${salida}</td>
        <td>
          <span class="status-pill ${r.estado === 'abierto' ? 'open' : 'closed'}">
            ${r.estado === 'abierto' ? 'Dentro' : 'Salió'}
          </span>
        </td>
      </tr>
    `;
  }).join('');

  // Seteamos la tabla en pantalla
  wrap.innerHTML = `
    <table class="history">
      <thead>
        <tr>
          <th>Visitante(s)</th>
          <th>DNI</th>
          <th>Procedencia</th>
          <th>Labor</th>
          <th>Entrada</th>
          <th>Salida</th>
          <th>Estado</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

/**
 * Exporta todo el historial a un archivo CSV compatible con Excel.
 * Funciona directamente en navegadores de tabletas y computadoras de forma local.
 */
function exportToCSV() {
  // Cargamos y ordenamos los registros por fecha de entrada de forma descendente (más reciente primero)
  const records = loadRecords().slice().sort((a, b) => new Date(b.horaEntrada) - new Date(a.horaEntrada));
  if (records.length === 0) {
    return alert('No hay registros almacenados para exportar.');
  }

  // Cabecera del archivo Excel (CSV) - Separamos Nombres, Apellidos y DNI en sus propias columnas
  const headers = ['Nombres', 'Apellidos', 'DNI', 'Procedencia', 'Labor', 'Tiempo Estimado', 'Entrada', 'Salida', 'Estado'];

  const rows = [];
  records.forEach(r => {
    const procedencia = r.origen === 'interno' ? (r.area || 'Interno') : (r.empresa || 'Externo');
    const tiempo = r.tiempoEstimadoValor ? `${r.tiempoEstimadoValor} ${r.tiempoEstimadoUnidad}` : '—';
    const entrada = new Date(r.horaEntrada).toLocaleString('es-PE');
    const salida = r.horaSalida ? new Date(r.horaSalida).toLocaleString('es-PE') : '—';
    const estado = r.estado === 'abierto' ? 'Dentro' : 'Salió';

    // Para cada persona registrada, creamos una fila individual en el Excel
    r.visitantes.forEach(v => {
      rows.push([
        `"${(v.nombres || '').replace(/"/g, '""')}"`,
        `"${(v.apellidos || '').replace(/"/g, '""')}"`,
        `"${(v.dni || '').replace(/"/g, '""')}"`,
        `"${procedencia.replace(/"/g, '""')}"`,
        `"${(r.labor || '').replace(/"/g, '""')}"`,
        `"${tiempo}"`,
        `"${entrada}"`,
        `"${salida}"`,
        `"${estado}"`
      ]);
    });
  });

  // Usamos el punto y coma (;) como delimitador, que es el predeterminado en Excel para español (Latinoamérica/España)
  // Esto asegura que Excel abra automáticamente cada dato en su columna correspondiente
  const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map(e => e.join(';'))].join('\n');

  // Creación y descarga del archivo CSV en el navegador
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `reporte_datacenter_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// Evento click para disparar la exportacion
document.getElementById('exportCsvBtn').addEventListener('click', exportToCSV);

/* ==========================================================================
   9. INICIALIZACIÓN Y POLLING
   ========================================================================== */
updatePendingCount();

// Polling cada 30 segundos para refrescar tiempos dentro y badges
setInterval(() => {
  updatePendingCount();
  if (document.getElementById('viewSalida').classList.contains('active')) {
    renderPending();
  }
}, 30000);
