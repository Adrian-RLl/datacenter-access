/* ==========================================================================
   LÓGICA DEL VISITANTE (visitor.js)
   Maneja el lienzo de firma, interactividad del formulario de auto-registro,
   y envía la solicitud de ingreso al servidor Express.
   ========================================================================== */

/* ==========================================================================
   1. TOGGLE DE PROCEDENCIA (INTERNO / EXTERNO)
   ========================================================================== */
const radios = document.querySelectorAll('input[name="origen"]');
const bloqueInterno = document.getElementById('bloqueInterno');
const bloqueExterno = document.getElementById('bloqueExterno');
const areaInput = document.getElementById('area');
const empresaInput = document.getElementById('empresa');
const contactoInput = document.getElementById('contactoInterno');

function updateOrigen() {
  const isInterno = document.querySelector('input[name="origen"]:checked').value === 'interno';

  bloqueInterno.classList.toggle('active', isInterno);
  bloqueExterno.classList.toggle('active', !isInterno);

  areaInput.required = isInterno;
  empresaInput.required = !isInterno;
  contactoInput.required = !isInterno;
}

radios.forEach(r => r.addEventListener('change', updateOrigen));
updateOrigen(); // Estado inicial

/* ==========================================================================
   2. BOTONES DE TIEMPO ESTIMADO RÁPIDO (PRESETS)
   ========================================================================== */
const timePresetsContainer = document.getElementById('timePresetsContainer');
const customTimeInput = document.getElementById('customTimeInput');
const tiempoEstimadoValor = document.getElementById('tiempoEstimadoValor');
const tiempoEstimadoUnidad = document.getElementById('tiempoEstimadoUnidad');

function setEstimatedTime(btn) {
  timePresetsContainer.querySelector('.preset-btn.active')?.classList.remove('active');
  btn.classList.add('active');

  const isCustom = btn.dataset.value === 'custom';
  customTimeInput.classList.toggle('active', isCustom);
  tiempoEstimadoValor.required = isCustom;

  if (!isCustom) {
    tiempoEstimadoValor.value = btn.dataset.value;
    tiempoEstimadoUnidad.value = btn.dataset.unit;
  } else {
    tiempoEstimadoValor.value = '';
  }
}

timePresetsContainer.querySelectorAll('.preset-btn').forEach(btn => {
  btn.addEventListener('click', () => setEstimatedTime(btn));
});

function resetPresets() {
  const defaultBtn = timePresetsContainer.querySelector('.preset-btn[data-value="30"]');
  if (defaultBtn) setEstimatedTime(defaultBtn);
}
resetPresets(); // Estado inicial

/* ==========================================================================
   3. VISITANTES DINÁMICOS
   ========================================================================== */
const visitorsContainer = document.getElementById('visitorsContainer');
let visitorCount = 0;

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
        <input type="text" class="v-dni" inputmode="numeric" maxlength="8" oninput="this.value = this.value.replace(/[^0-9]/g, '')" placeholder="Ej. 12345678" required>
      </div>
    </div>
  `;
  visitorsContainer.appendChild(card);
}

visitorsContainer.addEventListener('click', e => {
  if (e.target.classList.contains('remove-visitor')) {
    e.target.closest('.visitor-card').remove();
    renumberVisitors();
  }
});

function renumberVisitors() {
  visitorsContainer.querySelectorAll('.visitor-card').forEach((card, idx) => {
    card.querySelector('.tag').textContent = `Persona ${idx + 1}`;
  });
}

document.getElementById('addVisitorBtn').addEventListener('click', addVisitorRow);
addVisitorRow(); // Agregar el primer visitante obligatorio por defecto

/* ==========================================================================
   4. CANVA DE FIRMA DIGITAL
   ========================================================================== */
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

  // Pequeño retardo para asegurar que el canvas esté renderizado en el DOM
  setTimeout(resize, 100);
  window.addEventListener('resize', resize);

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

const canvasEntrada = document.getElementById('canvasEntrada');
const tsEntrada = document.getElementById('tsEntrada');
const padEntrada = setupSignaturePad(canvasEntrada, tsEntrada);
document.getElementById('clearEntrada').addEventListener('click', () => padEntrada.clear());

/* ==========================================================================
   5. ENVÍO DEL FORMULARIO (POST A API)
   ========================================================================== */
const form = document.getElementById('accessForm');
const successCard = document.getElementById('successCard');
const successDesc = document.getElementById('successDesc');
const btnResetForm = document.getElementById('btnResetForm');

form.addEventListener('submit', async e => {
  e.preventDefault();

  if (padEntrada.isEmpty()) {
    return alert('La firma de entrada es obligatoria para enviar el registro.');
  }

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

  const payload = {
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
    equipoIngresa: document.getElementById('equipoIngresa').value.trim(),
    firmaEntrada: padEntrada.dataUrl()
  };

  try {
    const response = await fetch('/api/records', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error('Error en el servidor');
    }

    const savedRecord = await response.json();

    // Mostrar pantalla de éxito y esconder formulario
    const nombresTxt = savedRecord.visitantes.map(v => `${v.nombres} ${v.apellidos}`).join(', ');
    successDesc.innerHTML = `El ingreso de <strong>${nombresTxt}</strong> ha sido registrado correctamente a las ${new Date(savedRecord.horaEntrada).toLocaleTimeString('es-PE')}.<br><br>Por favor, comuníquese con el personal de seguridad en recepción para validar su acceso.`;
    
    form.style.display = 'none';
    successCard.classList.add('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });

  } catch (error) {
    console.error('Error al registrar:', error);
    alert('Hubo un problema al guardar el registro en el servidor. Por favor, intente nuevamente o avise al encargado de red.');
  }
});

/* ==========================================================================
   6. RESETEAR FORMULARIO (NUEVO REGISTRO)
   ========================================================================== */
btnResetForm.addEventListener('click', () => {
  form.reset();
  padEntrada.clear();
  visitorsContainer.innerHTML = '';
  visitorCount = 0;
  addVisitorRow();
  updateOrigen();
  resetPresets();

  successCard.classList.remove('active');
  form.style.display = 'block';
  setTimeout(() => padEntrada.resize(), 50);
});
