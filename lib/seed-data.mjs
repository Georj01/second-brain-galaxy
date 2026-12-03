/**
 * Conjunto inicial de 5 nodos conectados que se siembra automáticamente
 * la primera vez que arranca tu Segundo Cerebro local.
 */
export function createSeedGraph(nowIso = new Date().toISOString()) {
  const nodes = [
    {
      id: 'node-segundo-cerebro',
      title: 'Segundo Cerebro Local',
      type: 'Síntesis',
      maturity: 'Consolidado',
      tags: ['Segundo Cerebro', 'Sistema'],
      content: [
        '# Tu espacio de conocimiento 100 % local',
        '',
        'Esta aplicación funciona de forma completamente autónoma en tu ordenador, sin cuentas externas ni nube.',
        '',
        '### Primeros pasos rápidos',
        '- Pulsa **+ Nuevo nodo** (o la tecla `N`) para capturar una idea nueva.',
        '- Haz clic en cualquier nodo para fijar el foco a **1 salto**; haz **doble clic** (o cambia a modo *Clic*) para abrir este editor.',
        '- Usa **Conexiones** abajo o escribe `[[Notas Atómicas (Zettelkasten)]]` para enlazar ideas.',
        '- Todo se guarda automáticamente en `data/brain.json` en tu equipo.',
        '',
        'Relacionado con [[Notas Atómicas (Zettelkasten)]], [[Las conexiones explícitas aceleran la síntesis]] y [[Simulación Barnes-Hut sobre Canvas 2D]].',
      ].join('\n'),
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'node-notas-atomicas',
      title: 'Notas Atómicas (Zettelkasten)',
      type: 'Concepto',
      maturity: 'Consolidado',
      tags: ['Zettelkasten', 'Método'],
      content: [
        'Cada nota debe capturar **una sola idea autocontenida**, expresada con tus propias palabras.',
        '',
        'Cuando una nota es pequeña y clara:',
        '- Es mucho más fácil reutilizarla en distintos proyectos.',
        '- Las conexiones con otros conceptos son más precisas.',
        '- El grafo refleja relaciones reales en lugar de carpetas rígidas.',
        '',
        'Inspirado en [[How to Take Smart Notes (Sönke Ahrens)]].',
      ].join('\n'),
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'node-smart-notes',
      title: 'How to Take Smart Notes (Sönke Ahrens)',
      type: 'Fuente',
      maturity: 'Contrastado',
      tags: ['Zettelkasten', 'Lectura'],
      content: [
        'Libro de referencia sobre el método **Zettelkasten** de Niklas Luhmann.',
        '',
        '### Ideas clave',
        '1. **Notas fugaces**: captura rápida sin fricción.',
        '2. **Notas de literatura**: resume fuentes con tus propias palabras.',
        '3. **Notas permanentes**: conecta cada idea con lo que ya sabes dentro de tu [[Segundo Cerebro Local]].',
      ].join('\n'),
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'node-hipotesis-enlaces',
      title: 'Las conexiones explícitas aceleran la síntesis',
      type: 'Hipótesis',
      maturity: 'Borrador',
      tags: ['Método', 'Conocimiento'],
      content: [
        'Enlazar una nota recién creada con al menos dos notas previas obliga a responder una pregunta clave:',
        '',
        '> *¿En qué contradice, complementa o generaliza esta idea a lo que ya sabía?*',
        '',
        'Pendiente de contrastar revisando semanalmente nodos con madurez **Borrador** y conectándolos con [[Notas Atómicas (Zettelkasten)]].',
      ].join('\n'),
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'node-barnes-hut',
      title: 'Simulación Barnes-Hut sobre Canvas 2D',
      type: 'Concepto',
      maturity: 'Contrastado',
      tags: ['Sistema', 'Grafos'],
      content: [
        'El motor físico integrado en esta app funciona **100 % offline** usando un árbol cuaternario (*Quadtree*) con parámetro `theta = 0.9`.',
        '',
        'Agrupa nodos lejanos en centros de masa para reducir el cálculo de repulsión de O(n²) a O(n log n), manteniendo la navegación suave a 60 FPS en tu navegador.',
      ].join('\n'),
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const edges = [
    { source: 'node-notas-atomicas', target: 'node-segundo-cerebro' },
    { source: 'node-hipotesis-enlaces', target: 'node-segundo-cerebro' },
    { source: 'node-barnes-hut', target: 'node-segundo-cerebro' },
    { source: 'node-notas-atomicas', target: 'node-smart-notes' },
    { source: 'node-hipotesis-enlaces', target: 'node-notas-atomicas' },
    { source: 'node-hipotesis-enlaces', target: 'node-smart-notes' },
    { source: 'node-barnes-hut', target: 'node-hipotesis-enlaces' },
  ];

  return { nodes, edges };
}
