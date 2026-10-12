// ─────────────────────────────────────────────────────────────────────────
//  CONTENIDO DIARIO DE "AHORA"  ·  El camino de cada día
// ─────────────────────────────────────────────────────────────────────────
//
//  Los textos viven en `content.json` (fuente de verdad, bilingüe es/en),
//  agrupados por estación tal como vienen en el PDF de la clienta:
//
//    morningPrayers · reflections · practices · tasks · reminders · nightPrayers
//
//  Este módulo NO guarda texto: solo compone los días del camino a partir de
//  esas listas y expone el mismo `{ days, L }` que consume `seed.js`.
//
//  ── Cómo se arma un día ──
//  La reflexión es la columna vertebral: hay un día por reflexión, y cada uno
//  genera su propio devocional (la "Lección"), sin repetidos en la biblioteca.
//  Las demás listas son más cortas o más largas, así que se recorren en ciclo
//  con `pick()`: el Día 20 toma la oración 20 - 19 = 1, y así sucesivamente.
//
//  ── Cómo agregar contenido ──
//  Añade la pieza al final de su lista en `content.json` (siempre con `es` y
//  `en`) y vuelve a sembrar. Una reflexión nueva = un día nuevo al final del
//  camino; quien iba por el Día 12 sigue por el Día 12.
//
//  ⚠️  Hoy hay 34 reflexiones, 40 prácticas y 35 recordatorios: las prácticas
//     35–40 y el recordatorio 35 quedan fuera del camino hasta que existan
//     más reflexiones (o hasta que se suba `TOTAL_DIAS` a mano, asumiendo
//     reflexiones repetidas).
// ─────────────────────────────────────────────────────────────────────────

const content = require("./content.json");

const L = (es, en) => ({ es, en });

// Copia defensiva: `days` se consume varias veces y no queremos que un
// consumidor mute el JSON cacheado por require().
const loc = (campo) => L(campo.es, campo.en);

// Recorre una lista en ciclo cuando es más corta que el camino.
const pick = (lista, i) => lista[i % lista.length];

const {
  morningPrayers,
  reflections,
  practices,
  tasks,
  reminders,
  nightPrayers,
  labels,
} = content;

// Un día por reflexión: es lo que fija el largo del camino.
const TOTAL_DIAS = reflections.length;

const days = Array.from({ length: TOTAL_DIAS }, (_, i) => {
  const reflexion = reflections[i];
  const practica = pick(practices, i);

  return {
    morningPrayer: loc(pick(morningPrayers, i)),
    reflection: {
      quote: loc(reflexion.quote),
      // Localizado: "Oseas 14:9" / "Hosea 14:9".
      reference: loc(reflexion.reference),
      summary: loc(reflexion.summary),
      body: reflexion.body.map(loc),
      // El PDF no trae oración de cierre por reflexión: cerramos con la cita.
      closingPrayer: loc(reflexion.quote),
    },
    practice: {
      title: loc(labels.practiceTitle),
      text: loc(practica.text),
      // Frase o pregunta destacada; vacía cuando la práctica no termina en una.
      question: loc(practica.question),
    },
    task: {
      title: loc(labels.taskTitle),
      prompt: loc(pick(tasks, i)),
    },
    nightReminder: {
      title: loc(labels.nightReminderTitle),
      text: loc(pick(reminders, i)),
    },
    nightPrayer: loc(pick(nightPrayers, i)),
  };
});

module.exports = { days, L, content };
