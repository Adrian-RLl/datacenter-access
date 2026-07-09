const express = require('express');
const fs = require('fs');
const path = require('path');
const os = require('os');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware para parsear JSON con mayor límite para firmas en Base64 (canvas images)
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname)));

// Rutas de archivos de base de datos
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'records.json');

// Asegurar que exista la carpeta de datos y el archivo inicial
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(DATA_FILE)) {
  fs.writeFileSync(DATA_FILE, JSON.stringify([], null, 2), 'utf8');
}

/**
 * Lee los registros desde el archivo JSON de manera segura.
 */
function readRecords() {
  try {
    const data = fs.readFileSync(DATA_FILE, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    console.error('Error leyendo el archivo de datos:', err);
    return [];
  }
}

/**
 * Guarda los registros en el archivo JSON.
 */
function writeRecords(records) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(records, null, 2), 'utf8');
  } catch (err) {
    console.error('Error escribiendo en el archivo de datos:', err);
  }
}

/**
 * Obtiene la dirección IP local de la máquina en la red local
 */
function getLocalIpAddress() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      // Ignorar localhost e IPs IPv6
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

// Lista de clientes conectados a eventos en tiempo real (SSE)
let sseClients = [];

/**
 * Transmite un evento a todos los clientes analistas conectados
 */
function broadcast(type, data) {
  const payload = JSON.stringify({ type, data });
  sseClients.forEach(client => {
    client.write(`data: ${payload}\n\n`);
  });
}

// ==========================================================================
// ENDPOINTS DE LA API REST
// ==========================================================================

// Retorna todos los registros guardados
app.get('/api/records', (req, res) => {
  const records = readRecords();
  res.json(records);
});

// Crea un nuevo registro de entrada (Visitante)
app.post('/api/records', (req, res) => {
  const { origen, area, jefeArea, empresa, contactoInterno, visitantes, labor, tiempoEstimadoValor, tiempoEstimadoUnidad, tiempoEstimadoMin, horaLimite, equipoIngresa, firmaEntrada } = req.body;

  // Validación básica
  if (!origen || !visitantes || visitantes.length === 0 || !labor || !firmaEntrada) {
    return res.status(400).json({ error: 'Faltan campos obligatorios para registrar el ingreso.' });
  }

  const horaEntradaDate = new Date();
  
  // Calcular hora límite si hay tiempo estimado
  let finalHoraLimite = horaLimite;
  if (!finalHoraLimite && tiempoEstimadoMin) {
    finalHoraLimite = new Date(horaEntradaDate.getTime() + tiempoEstimadoMin * 60000).toISOString();
  }

  const newRecord = {
    id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    origen,
    area: origen === 'interno' ? area : '',
    jefeArea: origen === 'interno' ? jefeArea : '',
    empresa: origen === 'externo' ? empresa : '',
    contactoInterno: origen === 'externo' ? contactoInterno : '',
    visitantes,
    labor,
    tiempoEstimadoValor,
    tiempoEstimadoUnidad,
    tiempoEstimadoMin,
    horaLimite: finalHoraLimite,
    equipoIngresa,
    firmaEntrada,
    horaEntrada: horaEntradaDate.toISOString(),
    firmaSalida: null,
    horaSalida: null,
    estado: 'abierto' // abierto = dentro, cerrado = salió
  };

  const records = readRecords();
  records.push(newRecord);
  writeRecords(records);

  // Notificar al analista en tiempo real
  broadcast('new_record', newRecord);

  res.status(201).json(newRecord);
});

// Registra la firma y hora de salida de un visitante (Cierre de registro)
app.put('/api/records/:id/checkout', (req, res) => {
  const { id } = req.params;
  const { firmaSalida } = req.body;

  if (!firmaSalida) {
    return res.status(400).json({ error: 'La firma de salida es obligatoria.' });
  }

  const records = readRecords();
  const recordIndex = records.findIndex(r => r.id === id);

  if (recordIndex === -1) {
    return res.status(404).json({ error: 'Registro de ingreso no encontrado.' });
  }

  const record = records[recordIndex];
  if (record.estado === 'cerrado') {
    return res.status(400).json({ error: 'Este registro ya se encuentra cerrado.' });
  }

  // Actualizar datos del registro
  record.firmaSalida = firmaSalida;
  record.horaSalida = new Date().toISOString();
  record.estado = 'cerrado';

  writeRecords(records);

  // Notificar al analista en tiempo real
  broadcast('checkout_record', record);

  res.json(record);
});

// Endpoint SSE para el panel de analista en tiempo real
app.get('/api/events', (req, res) => {
  // Establecer cabeceras HTTP para Server-Sent Events y deshabilitar buffering en Nginx/Render
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });

  // Enviar mensaje inicial de handshake
  res.write(`data: ${JSON.stringify({ type: 'handshake', message: 'Conectado a la central en tiempo real' })}\n\n`);

  // Agregar cliente a la lista
  sseClients.push(res);

  // Manejar desconexión
  req.on('close', () => {
    sseClients = sseClients.filter(client => client !== res);
  });
});


// Levantar el servidor
app.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(`SERVIDOR INICIADO CORRECTAMENTE`);
  console.log(`Puerto de escucha: http://localhost:${PORT}`);
  console.log(`Acceso para Visitantes: http://${getLocalIpAddress()}:${PORT}/`);
  console.log(`Acceso para Analista: http://localhost:${PORT}/analyst.html`);
  console.log(`=======================================================`);
});
