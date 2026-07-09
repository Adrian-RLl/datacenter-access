/* ==========================================================================
   LÓGICA DEL ANALISTA (analyst.js)
   Establece conexión en tiempo real con el servidor (SSE), gestiona las vistas,
   actualiza estadísticas, maneja el control de salidas y exporta reportes.
   ========================================================================== */

let allRecords = []; // Caché local de todos los registros para filtros rápidos
const exitPads = {}; // Instancias de firmas de salida por ID de registro

// Conexión SSE
let eventSource = null;

// Elementos de la interfaz
const connDot = document.getElementById('connDot');
const connText = document.getElementById('connText');
const confirmBox = document.getElementById('confirmBox');
const confirmText = document.getElementById('confirmText');

const kpiActiveCount = document.getElementById('kpiActiveCount');
const kpiOverdueCount = document.getElementById('kpiOverdueCount');
const kpiTotalToday = document.getElementById('kpiTotalToday');
const pendingBadge = document.getElementById('pendingBadge');

const activeList = document.getElementById('activeList');
const historyWrap = document.getElementById('historyWrap');
const searchActive = document.getElementById('searchActive');
const searchHistory = document.getElementById('searchHistory');
const filterEstado = document.getElementById('filterEstado');


/* ==========================================================================
   1. CONTROL DE PESTAÑAS (TABS)
   ========================================================================== */
const tabs = document.querySelectorAll('.tab');
const views = document.querySelectorAll('.view');

tabs.forEach(tab => {
  tab.addEventListener('click', () => {
    tabs.forEach(t => t.classList.remove('active'));
    views.forEach(v => v.classList.remove('active'));

    tab.classList.add('active');
    const viewId = tab.dataset.view;
    document.getElementById(viewId).classList.add('active');

    // Acciones al cambiar de pestaña
    if (viewId === 'viewActivos') {
      renderActiveList();
    } else if (viewId === 'viewHistorial') {
      renderHistoryTable();
    }
  });
});

/* ==========================================================================
   2. CONEXIÓN EN TIEMPO REAL (SSE) Y DATOS
   ========================================================================= */
function connectSSE() {
  if (eventSource) {
    eventSource.close();
  }

  eventSource = new EventSource('/api/events');

  eventSource.onopen = () => {
    if (connDot) connDot.className = 'conn-dot active';
    if (connText) connText.textContent = 'En tiempo real (Conectado)';
  };

  eventSource.onerror = (err) => {
    console.error('SSE Error:', err);
    if (connDot) connDot.className = 'conn-dot inactive';
    if (connText) connText.textContent = 'Desconectado (Reconectando...)';
    
    // Reintentar conexión después de 5 segundos
    setTimeout(connectSSE, 5000);
  };

  // Recibir handshake inicial
  eventSource.addEventListener('message', (e) => {
    try {
      const eventData = JSON.parse(e.data);
      
      if (eventData.type === 'handshake') {
        console.log(eventData.message);
        return;
      }

      if (eventData.type === 'new_record') {
        const r = eventData.data;
        const nombres = r.visitantes.map(v => `${v.nombres} ${v.apellidos}`).join(', ');
        showNotification(`Nuevo ingreso registrado: ${nombres}`);
        fetchData(); // Recargar datos locales
      }

      if (eventData.type === 'checkout_record') {
        const r = eventData.data;
        const nombres = r.visitantes.map(v => `${v.nombres} ${v.apellidos}`).join(', ');
        showNotification(`Salida procesada para: ${nombres}`);
        fetchData(); // Recargar datos locales
      }
    } catch (err) {
      console.error('Error parseando evento SSE:', err);
    }
  });
}

/**
 * Muestra una notificación temporal de sistema.
 */
function showNotification(msg) {
  confirmText.textContent = msg;
  confirmBox.classList.add('active');
  
  // Ocultar notificación tras 5 segundos
  setTimeout(() => {
    confirmBox.classList.remove('active');
  }, 6000);
}

/**
 * Carga todos los registros desde la API REST.
 */
async function fetchData() {
  try {
    const response = await fetch('/api/records');
    if (!response.ok) throw new Error('Error al cargar registros de API');
    
    allRecords = await response.json();
    
    updateKPIs();
    renderActiveList();
    renderHistoryTable();
  } catch (err) {
    console.error('Error fetching data:', err);
  }
}

/* ==========================================================================
   3. ESTADÍSTICAS Y MÉTRIQUES (KPIs)
   ========================================================================== */
function updateKPIs() {
  // Filtro de visitas activas (adentro)
  const activeRecords = allRecords.filter(r => r.estado === 'abierto');
  kpiActiveCount.textContent = activeRecords.length;
  pendingBadge.textContent = activeRecords.length;

  // Filtro de vencidos
  const now = new Date();
  const overdueCount = activeRecords.filter(r => {
    if (!r.horaLimite) return false;
    return new Date(r.horaLimite) < now;
  }).length;
  
  kpiOverdueCount.textContent = overdueCount;

  // Destacar el KPI de retraso si es mayor a 0
  const overdueCard = document.querySelector('.kpi-overdue');
  if (overdueCount > 0) {
    overdueCard.style.backgroundColor = '#fdecec';
  } else {
    overdueCard.style.backgroundColor = '';
  }

  // Filtro de total de visitas hoy (desde las 00:00)
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const totalToday = allRecords.filter(r => new Date(r.horaEntrada) >= today).length;
  kpiTotalToday.textContent = totalToday;
}

/* ==========================================================================
   4. RENDER: MONITOREO ACTIVO (SALIDAS PENDIENTES)
   ========================================================================== */
function renderActiveList() {
  const query = searchActive.value.toLowerCase().trim();
  const activeRecords = allRecords.filter(r => r.estado === 'abierto');

  // Filtrar localmente si el usuario escribe en el buscador
  const filtered = activeRecords.filter(r => {
    const searchString = [
      r.empresa, r.area, r.contactoInterno, r.labor,
      ...r.visitantes.map(v => `${v.nombres} ${v.apellidos} ${v.dni}`)
    ].join(' ').toLowerCase();
    return !query || searchString.includes(query);
  });

  if (filtered.length === 0) {
    activeList.innerHTML = `
      <div class="empty-state">
        <div class="icon">✓</div>
        No hay ingresos activos en este momento${query ? ' que coincidan con la búsqueda' : ''}.
      </div>`;
    return;
  }

  activeList.innerHTML = filtered.map(r => {
    const procedencia = r.origen === 'interno'
      ? `Interno · ${r.area || 'sin área'}`
      : `Externo · ${r.empresa || 'sin empresa'}`;

    const nombresTxt = r.visitantes.map(v => `<strong>${v.nombres} ${v.apellidos}</strong> (DNI ${v.dni})`).join('<br>');
    const elapsedInfo = getElapsedInfo(r);
    
    const tiempoTxt = r.tiempoEstimadoValor
      ? `Tiempo estimado: ${r.tiempoEstimadoValor} ${r.tiempoEstimadoUnidad}` +
        (r.horaLimite ? ` · Límite: ${new Date(r.horaLimite).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}` : '')
      : '';

    return `
      <div class="pending-item ${elapsedInfo.overdue ? 'is-overdue' : ''}">
        <div class="row1">
          <div>
            <div class="who">${nombresTxt}</div>
            <div class="meta">${procedencia} · Ingresó ${new Date(r.horaEntrada).toLocaleString('es-PE')}</div>
          </div>
          <span class="elapsed ${elapsedInfo.overdue ? 'overdue' : ''}">
            ${elapsedInfo.overdue ? '⚠ ' : ''}${elapsedInfo.text}
          </span>
        </div>
        <div class="labor">
          <strong>Labor:</strong> ${r.labor || 'Sin descripción'}
          ${tiempoTxt ? ' <br> ' + tiempoTxt : ''}
          ${r.equipoIngresa ? `<br><strong>Equipos:</strong> ${r.equipoIngresa}` : ''}
        </div>
        <div class="exit-actions">
          <button type="button" class="btn-secondary" data-toggle-exit="${r.id}">Firmar salida del visitante</button>
        </div>
        
        <div class="exit-sig-wrap" id="exitwrap-${r.id}">
          <div class="sig-card" style="margin-top:10px;">
            <h4>Firma de salida</h4>
            <p class="sig-sub">El visitante debe firmar a continuación para confirmar su salida</p>
            <canvas id="exitcanvas-${r.id}"></canvas>
            <div class="sig-actions">
              <span class="timestamp" id="exitts-${r.id}">— sin firmar —</span>
              <button type="button" class="clear-btn" data-clear-exit="${r.id}">Limpiar lienzo</button>
            </div>
          </div>
          <div class="exit-actions" style="margin-top:10px;">
            <button type="button" class="btn-confirm-exit" data-confirm-exit="${r.id}">Confirmar y finalizar salida</button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

// Delegación de eventos en la lista de activos
activeList.addEventListener('click', e => {
  const target = e.target;
  const id = target.dataset.toggleExit || target.dataset.clearExit || target.dataset.confirmExit;
  if (!id) return;

  if (target.dataset.toggleExit) {
    const wrap = document.getElementById(`exitwrap-${id}`);
    wrap.classList.toggle('active');

    if (wrap.classList.contains('active') && !exitPads[id]) {
      const canvas = document.getElementById(`exitcanvas-${id}`);
      const ts = document.getElementById(`exitts-${id}`);
      exitPads[id] = setupSignaturePad(canvas, ts);
    }
  } else if (target.dataset.clearExit) {
    exitPads[id]?.clear();
  } else if (target.dataset.confirmExit) {
    confirmCheckout(id);
  }
});

searchActive.addEventListener('input', renderActiveList);

/* ==========================================================================
   5. FIRMA DE SALIDA Y API PUT
   ========================================================================== */
async function confirmCheckout(id) {
  const pad = exitPads[id];
  if (!pad || pad.isEmpty()) {
    return alert('La firma de salida es obligatoria para cerrar el registro.');
  }

  try {
    const response = await fetch(`/api/records/${id}/checkout`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ firmaSalida: pad.dataUrl() })
    });

    if (!response.ok) {
      throw new Error('Error al registrar la salida en el servidor.');
    }

    delete exitPads[id];
    fetchData(); // Recargar datos
  } catch (err) {
    console.error('Error checkout:', err);
    alert('No se pudo procesar la salida. Intente de nuevo.');
  }
}

/**
 * Ajusta y configura un lienzo de firma.
 */
function setupSignaturePad(canvas, tsEl) {
  const ctx = canvas.getContext('2d');
  let drawing = false, hasSignature = false;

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

  // Pequeño retardo
  setTimeout(resize, 40);

  const getPos = e => {
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches?.[0] || e;
    return { x: touch.clientX - rect.left, y: touch.clientY - rect.top };
  };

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

/**
 * Calcula y formatea información del tiempo que lleva la visita en la sala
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

function formatDuration(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}min` : `${m}min`;
}

/* ==========================================================================
   6. RENDER: HISTORIAL GENERAL CON FILTROS
   ========================================================================== */
function renderHistoryTable() {
  const query = searchHistory.value.toLowerCase().trim();
  const stateFilter = filterEstado.value;

  // Filtrar
  const filtered = allRecords.filter(r => {
    // Filtro por Estado
    if (stateFilter !== 'todos' && r.estado !== stateFilter) return false;

    // Filtro por búsqueda de texto
    const haystack = [
      r.empresa, r.area, r.contactoInterno, r.labor,
      ...r.visitantes.map(v => `${v.nombres} ${v.apellidos} ${v.dni}`)
    ].join(' ').toLowerCase();

    return !query || haystack.includes(query);
  });

  // Ordenar desc (los ingresos más nuevos arriba)
  filtered.sort((a, b) => new Date(b.horaEntrada) - new Date(a.horaEntrada));

  if (filtered.length === 0) {
    historyWrap.innerHTML = `<div class="empty-state"><div class="icon">—</div>No se encontraron registros en el historial.</div>`;
    return;
  }

  const rows = filtered.map(r => {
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
        <td title="${r.labor || ''}">${r.labor ? (r.labor.length > 40 ? r.labor.slice(0, 37) + '...' : r.labor) : ''}</td>
        <td>${entrada}</td>
        <td>${salida}</td>
        <td>
          <span class="status-pill ${r.estado === 'abierto' ? 'open' : 'closed'}">
            ${r.estado === 'abierto' ? 'Adentro' : 'Salió'}
          </span>
        </td>
      </tr>
    `;
  }).join('');

  historyWrap.innerHTML = `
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

searchHistory.addEventListener('input', renderHistoryTable);
filterEstado.addEventListener('change', renderHistoryTable);

/* ==========================================================================
   7. EXPORTACIÓN A EXCEL (CSV)
   ========================================================================== */
function exportToCSV() {
  if (allRecords.length === 0) {
    return alert('No hay registros almacenados para exportar.');
  }

  const headers = ['Nombres', 'Apellidos', 'DNI', 'Procedencia', 'Labor', 'Tiempo Estimado', 'Entrada', 'Salida', 'Estado'];
  const rows = [];

  allRecords.forEach(r => {
    const procedencia = r.origen === 'interno' ? (r.area || 'Interno') : (r.empresa || 'Externo');
    const tiempo = r.tiempoEstimadoValor ? `${r.tiempoEstimadoValor} ${r.tiempoEstimadoUnidad}` : '—';
    const entrada = new Date(r.horaEntrada).toLocaleString('es-PE');
    const salida = r.horaSalida ? new Date(r.horaSalida).toLocaleString('es-PE') : '—';
    const estado = r.estado === 'abierto' ? 'Dentro' : 'Salió';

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

  // UTF-8 BOM para soporte correcto de tildes y caracteres en Excel en Español
  const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map(e => e.join(';'))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `reporte_datacenter_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

document.getElementById('exportCsvBtn').addEventListener('click', exportToCSV);



/* ==========================================================================
   9. INICIALIZACIÓN
   ========================================================================== */
fetchData();
connectSSE();

// Timer periódico para refrescar el tiempo transcurrido en pantalla (cada 30 seg)
setInterval(() => {
  updateKPIs();
  if (document.getElementById('viewActivos').classList.contains('active')) {
    renderActiveList();
  }
}, 30000);
