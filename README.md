# Segundo Cerebro en Notion — Grafo Interactivo 2D

Aplicación web ligera (Node.js 18+ nativo, cero dependencias en backend) para aprovisionar una base de datos de conocimiento en Notion y explorar sus conexiones como un grafo interactivo de fuerzas (`d3-force@3` Barnes-Hut sobre `<canvas>` 2D a 60 FPS), diseñada para ejecutarse **en local** sin alojamiento externo.

---

## Estructura del proyecto

```text
.
├── .env.example                 # Variables requeridas (sin valores reales)
├── .gitignore                   # Excluye .env, logs y temporales
├── package.json                 # ES Modules ("type": "module"), sin dependencias backend
├── README.md                    # Esta guía
├── scripts/
│   └── provision_notion.mjs     # Módulo A: crea BD maestra, añade relación autorreferencial y siembra 5 nodos
├── lib/
│   ├── env.mjs                  # Cargador minimalista de .env y validadores de IDs
│   ├── notion-client.mjs        # Cliente REST (Notion-Version: 2022-06-28), timeout y backoff 429/5xx
│   └── graph-transform.mjs      # Extracción pura { nodes, edges }, paginación completa (>100 nodos y >25 relaciones)
├── api/
│   └── graph.mjs                # Módulo B (Proxy): valida GRAPH_ACCESS_KEY, caché 60 s y respaldo ante fallos
├── server/
│   └── dev-server.mjs           # Servidor local (Node HTTP nativo) para servir /public y /api/graph
├── public/
│   ├── index.html               # Visor 100 % viewport (sin scrollbars) con barra superior plegable
│   ├── styles.css               # Paleta nativa de Notion (#191919 oscuro / #FFFFFF claro)
│   └── graph.js                 # ES Module puro: d3-force@3 (Barnes-Hut) en Canvas HiDPI, filtros y foco 1 salto
└── tests/
    └── edge-cases.test.mjs      # Suite unitaria y de integración (node:test) sin credenciales reales
```

> **Nota sobre alojamiento:** Esta aplicación está configurada exclusivamente para ejecución local mediante `server/dev-server.mjs` y **no** despliega ni aloja nada en servicios externos.

---

## Requisitos previos

- **Node.js 18 o superior** (utiliza `fetch`, `AbortController`, `node:http`, `node:crypto` y `node:test` nativos; no requiere `npm install`).
- Una cuenta de **Notion** con permiso para crear integraciones internas y editar la página destino.

---

## Paso 1: Crear la integración interna en Notion y dar permisos

1. Abre [https://www.notion.so/profile/integrations](https://www.notion.so/profile/integrations) y pulsa **Nueva integración** (*New integration*).
2. Elige tipo **Interna** (*Internal*), selecciona tu espacio de trabajo y dale un nombre (por ejemplo, `Segundo Cerebro Grafo`).
3. En **Capacidades** (*Capabilities*), asegúrate de activar:
   - **Leer contenido** (*Read content*)
   - **Actualizar contenido** (*Update content*)
   - **Insertar contenido** (*Insert content*)
4. Guarda y copia el **Secreto de integración interna** (`ntn_...` o `secret_...`). Será tu `NOTION_API_KEY`.
5. En Notion, abre la **página padre** donde quieras crear la base de datos del Segundo Cerebro:
   - Pulsa el menú **`•••`** (esquina superior derecha) → **Conexiones** (*Connections* / *Connect to*) → selecciona tu integración (`Segundo Cerebro Grafo`) y confirma.
   - Copia el enlace de esa página padre (el script acepta tanto la URL completa como el UUID de 32 caracteres).

---

## Paso 2: Configurar `.env`

Crea tu archivo `.env` local a partir de la plantilla:

```bash
cp .env.example .env
```

Rellena inicialmente estas variables en `.env`:

```dotenv
NOTION_API_KEY=ntn_tu_token_real_aqui
NOTION_PARENT_PAGE_ID=https://www.notion.so/Tu-Pagina-Padre-0123456789abcdef0123456789abcdef
NOTION_DATABASE_ID=
GRAPH_ACCESS_KEY=genera_una_clave_larga_y_aleatoria
HOST=127.0.0.1
PORT=3000
```

Puedes generar una clave segura para `GRAPH_ACCESS_KEY` con Node:

```bash
node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"
```

---

## Paso 3: Aprovisionar la base de datos maestra (Módulo A)

Ejecuta el script de provisión:

```bash
npm run provision
```

El aprovisionador utiliza exclusivamente endpoints oficiales de la API REST de Notion (`Notion-Version: 2022-06-28`):

1. `POST /v1/databases`: crea **«Nodos (Segundo Cerebro)»** con:
   - `Nombre` (`title`)
   - `Tipo` (`select`: `Concepto`, `Fuente`, `Hipótesis`, `Síntesis`)
   - `Madurez` (`select`: `Borrador`, `Contrastado`, `Consolidado`)
   - `Etiquetas` (`multi_select`)
2. `PATCH /v1/databases/{database_id}`: añade la propiedad autorreferencial **`Conexiones`** (`type: "single_property"`, `single_property: {}`).
3. `POST /v1/pages` y `PATCH /v1/pages/{page_id}`: siembra **5 nodos de verificación** interconectados respetando un ritmo controlado (~3 req/s).

Al finalizar, el script imprimirá:

```text
NOTION_DATABASE_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
```

Copia ese valor en tu archivo `.env` (`NOTION_DATABASE_ID=...`).

---

## Paso 4: Arrancar el visor en local (Módulo B)

Inicia el servidor HTTP local:

```bash
npm start
```

Abre en tu navegador:

- **`http://127.0.0.1:3000/`** — Mostrará el diálogo de desbloqueo local donde puedes introducir tu `GRAPH_ACCESS_KEY` (se guarda solo en `sessionStorage` de la pestaña).
- **`http://127.0.0.1:3000/?key=TU_GRAPH_ACCESS_KEY`** — Desbloqueo directo por parámetro de URL.
- **`http://127.0.0.1:3000/?theme=dark`** o **`?theme=light`** — Fuerza el tema visual independientemente de la preferencia del sistema.

### Controles del visor

- **Rueda del ratón / pellizco táctil**: zoom centrado en el cursor.
- **Arrastrar fondo**: paneo libre.
- **Arrastrar nodo**: fija temporalmente el nodo y recalcula el entorno con la simulación de fuerzas.
- **Pasar cursor / clic sobre nodo**: foco local a **1 salto** (resalta vecinos directos y atenúa el resto).
- **Abrir en Notion**: configurable desde la barra superior entre **Doble clic** (por defecto) o **Clic** (`window.open(node.url, '_blank', 'noopener,noreferrer')`).
- **Atajos de teclado**: `/` enfoca el buscador · `R` centra la vista · `Esc` limpia la selección.
- **Barra superior plegable**: pulsa el botón `^` para reducir los controles a una píldora discreta.

---

## 2 ajustes manuales verificables en Notion

La API REST de Notion (`2022-06-28`) no ofrece endpoints para crear plantillas de base de datos, insertar vistas vinculadas auto-filtradas ni modificar las opciones visuales de *backlinks* de una página. Para completar la experiencia dentro de Notion, realiza estos 2 ajustes manuales una sola vez:

### Ajuste 1 — Plantilla predeterminada con vista vinculada auto-filtrada

1. Abre la base de datos **«Nodos (Segundo Cerebro)»** en Notion.
2. Pulsa la flecha desplegable junto al botón azul **`Nuevo`** (*New*) → **`+ Nueva plantilla`** (*New template*).
3. Ponle un nombre descriptivo (por ejemplo, `Plantilla de Nodo`).
4. En el cuerpo de la plantilla escribe `/vista vinculada` (`/linked view of database`) y selecciona **«Nodos (Segundo Cerebro)»**.
5. En esa vista vinculada añade un filtro:
   - **`Conexiones`** → **`Contiene`** → **`Plantilla de Nodo`** (el filtro autorreferencial de la plantilla).
6. Vuelve al menú de plantillas (flecha junto a `Nuevo`) → menú `•••` de `Plantilla de Nodo` → **Establecer como predeterminada** (*Set as default*) para todas las vistas.

> **Resultado verificable:** Al crear cualquier nodo nuevo con esa plantilla, su cuerpo mostrará automáticamente una tabla/lista con todos los nodos que apunten hacia él en `Conexiones`.

### Ajuste 2 — Visibilidad de `Conexiones` y *Backlinks* en las páginas

1. Abre cualquiera de los 5 nodos de ejemplo en **«Nodos (Segundo Cerebro)»**.
2. Pulsa el menú **`•••`** (esquina superior derecha) → **Personalizar página** (*Customize page*).
3. Configura:
   - **Enlaces de retorno** (*Backlinks*): selecciona **`Mostrar en popover`** (*Show in popover*) o **`Expandido`** (*Expanded*).
   - En **Propiedades** (*Properties*), busca **`Conexiones`** y selecciónala como **`Mostrar siempre`** (*Always show*) o **`Mostrar como sección de página`** (*Show as page section*).

> **Resultado verificable:** Cada nodo mostrará tanto sus relaciones explícitas (`Conexiones`) como las menciones contextuales (`@Nodo`) que recibas desde cualquier otra página del workspace.

---

## Nota sobre incrustación (`/embed`)

El servidor local configura cabeceras de seguridad compatibles con incrustación (`Content-Security-Policy: frame-ancestors 'self' https://www.notion.so https://notion.so`, `Referrer-Policy: no-referrer` y sin `X-Frame-Options: DENY`).

Ten en cuenta que Notion solo permite incrustar mediante `/embed` URLs accesibles por **HTTPS**; mientras ejecutes la app únicamente en `http://127.0.0.1:3000`, puedes utilizarla directamente en tu navegador local en paralelo con Notion sin alojarla en ningún servidor externo.

---

## Pruebas unitarias y casos límite

La suite `tests/edge-cases.test.mjs` verifica todos los casos límite sin depender de credenciales ni red real:

```bash
npm test
```

Casos cubiertos:
- Base de datos vacía (`{ nodes: [], edges: [] }`).
- Nodos sin título (`"Sin título"`) y concatenación defensiva de fragmentos `plain_text`.
- Filtrado estricto de páginas archivadas (`archived`), en papelera (`in_trash`), autoenlaces y aristas a destinos inaccesibles.
- Paginación completa de bases de datos (>100 nodos) y de propiedades `relation` en nodos concentradores (>25 relaciones vía `GET /v1/pages/{page_id}/properties/{property_id}`).
- Reintentos con backoff exponencial + jitter respetando `Retry-After` en HTTP `429` y errores `5xx`/red.
- Seguridad del proxy (`401` con comparación en tiempo constante, caché privada de 60 s, `?refresh=1`, respaldo con caché vencida `X-Graph-Stale: 1`, respuesta `503` depurada sin filtrar `NOTION_API_KEY`).
- Flujo completo del aprovisionador y pruebas del servidor HTTP local (incluyendo protección contra *path traversal*).
