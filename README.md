# Segundo Cerebro Local — Aplicación Web Autónoma

Aplicación web de grafo de conocimiento **100 % autónoma, offline y local** que se ejecuta directamente en tu ordenador, sin cuentas externas, sin servicios en la nube, sin dependencias npm ni CDNs externos.

---

## Características principales

- **Visor interactivo 2D en `<canvas>` HiDPI (60 FPS):** motor de fuerzas **Barnes-Hut** (`theta = 0.9`) integrado en JavaScript puro (100 % offline), con zoom centrado en el cursor, paneo libre, arrastre de nodos y foco local a **1 salto** al pasar el cursor o seleccionar un nodo.
- **Editor de notas Markdown integrado:** panel lateral deslizante con autoguardado, propiedades (`Tipo`, `Madurez`, `Etiquetas`), vista previa Markdown segura y soporte de **`[[Wiki-enlaces]]`** clicables (navegan a notas existentes o crean y conectan nodos nuevos con un clic).
- **Gestión directa de conexiones:** añade o quita relaciones desde el panel lateral, sincroniza menciones `[[…]]` con un clic, o usa **`Shift + clic`** directamente sobre otro nodo en el grafo.
- **Almacenamiento local real en disco (`data/brain.json`):** escrituras atómicas desde un servidor HTTP nativo en `127.0.0.1:3000`, además de exportación e importación de copias de seguridad `.json` y respaldo automático en `localStorage` si abres la interfaz sin el servidor.
- **Estética minimalista (Oscuro `#191919` / Claro `#FFFFFF`):** detección automática del tema del sistema, selector manual, parámetro `?theme=dark|light` y barra superior plegable.

---

## Estructura del proyecto

```text
.
├── .gitignore                 # Excluye data/ (tus notas personales), logs y temporales
├── package.json               # ES Modules ("type": "module"), Node 18+ nativo, 0 dependencias
├── iniciar.bat                # Lanzador local en un clic para Windows (abre http://127.0.0.1:3000)
├── README.md                  # Esta guía
├── lib/
│   ├── graph-model.mjs        # Modelo puro y saneamiento ({ nodes, edges }, "Sin título", sin ciclos ni huérfanos)
│   ├── seed-data.mjs          # 5 nodos iniciales de ejemplo en Markdown conectados entre sí
│   └── store.mjs              # Persistencia atómica en disco (data/brain.json) con CRUD completo
├── server/
│   └── local-server.mjs       # Servidor HTTP local (127.0.0.1:3000): sirve /public y la API REST /api/*
├── public/
│   ├── index.html             # Interfaz 100 % viewport (sin scrollbars) + panel lateral de edición
│   ├── styles.css             # Tema oscuro (#191919) y claro (#FFFFFF) + estilos del editor
│   ├── force-engine.js        # Motor de simulación Barnes-Hut (Quadtree theta=0.9) 100 % offline
│   ├── storage.js             # Cliente de persistencia (API local en disco + respaldo localStorage)
│   └── app.js                 # Controlador Canvas 2D, filtros, foco 1 salto, editor Markdown y [[enlaces]]
└── tests/
    └── app.test.mjs           # Suite unitaria e integración (node:test)
```

---

## Cómo ejecutarla en tu ordenador

### Opción 1 — Un clic en Windows (recomendada)

Haz doble clic sobre **`iniciar.bat`** en la carpeta del proyecto.
Detecta automáticamente Node.js (o el runtime embebido de VS Code si Node no está en tu `PATH`), arranca el servidor local en `http://127.0.0.1:3000/` y abre tu navegador.

### Opción 2 — Desde terminal (Windows, macOS o Linux con Node.js 18+)

```bash
npm start
```

Luego abre **`http://127.0.0.1:3000/`** en tu navegador.
La primera vez se creará automáticamente `data/brain.json` con 5 nodos de ejemplo listos para explorar y editar. Si el puerto `3000` estuviera ocupado, el servidor busca automáticamente el siguiente puerto libre (`3001`..`3010`) o puedes elegir uno con `PORT=3050 npm start`.

---

## Controles y atajos

| Acción | Control |
| --- | --- |
| Crear nuevo nodo | Botón **`+ Nuevo nodo`** o tecla **`N`** |
| Buscar (título, contenido, etiquetas) | Tecla **`/`** |
| Centrar el grafo completo | Botón centrar, tecla **`R`** o doble clic en fondo vacío |
| Foco local a 1 salto | Pasar el cursor o hacer clic sobre un nodo |
| Abrir editor de nota | **Doble clic** sobre un nodo (o cambia a modo **`Abrir: Clic`** en la barra) |
| Conectar / desconectar rápidamente | Con un nodo seleccionado o abierto, **`Shift + clic`** sobre otro nodo |
| Cerrar panel / quitar selección | Tecla **`Esc`** |
| Copias de seguridad | Menú **`Datos ▾`** → Exportar `.json` / Importar `.json` / Restaurar ejemplo |

---

## API REST local (`/api/*`)

El servidor escucha exclusivamente en `127.0.0.1` (solo accesible desde tu propio equipo):

- `GET /api/graph` — Devuelve `{ nodes, edges, meta }`.
- `POST /api/nodes` — Crea un nodo (y opcionalmente sus `connections`).
- `PATCH /api/nodes/:id` — Actualiza título, tipo, madurez, etiquetas, contenido o conexiones.
- `DELETE /api/nodes/:id` — Elimina el nodo y todas sus conexiones incidentes.
- `POST /api/edges` / `DELETE /api/edges` — Añade o elimina una conexión no dirigida `{ source, target }`.
- `GET /api/export` / `POST /api/import` — Descarga o importa una copia de seguridad completa en JSON.
- `POST /api/reset` — Restaura los 5 nodos de ejemplo.

---

## Ejecutar pruebas

```bash
npm test
```

Verifica el saneamiento de casos límite (grafo vacío, nodos sin título, autoenlaces, aristas a destinos inexistentes, deduplicación no dirigida), las escrituras atómicas y recuperación en disco, el motor Barnes-Hut offline y la API REST completa del servidor local.
