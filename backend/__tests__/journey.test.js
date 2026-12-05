// Qué día del camino le toca a cada persona: `siguienteDia` en
// `services/journey.js`. Unit tests sin Mongo: los modelos van simulados con
// las filas de progreso que tendría la persona y los días sembrados.

jest.mock("../model/DailyEntryModel", () => ({ findOne: jest.fn() }));
jest.mock("../model/ProgressModel", () => ({ findOne: jest.fn() }));

const DailyEntry = require("../model/DailyEntryModel");
const Progress = require("../model/ProgressModel");
const { siguienteDia } = require("../services/journey");

// Imita `Model.findOne(...).sort({campo: -1}).select(...).lean()`: devuelve
// la fila con el valor más alto del campo por el que se ordena.
function consulta(filas) {
  let orden = null;
  const q = {
    sort: (o) => ((orden = Object.keys(o)[0]), q),
    select: () => q,
    lean: async () =>
      [...filas].sort((a, b) => (a[orden] < b[orden] ? 1 : -1))[0] || null,
  };
  return q;
}

// `diasSembrados`: cuántos días hay. `visitas`: [fecha, día que le tocó].
function escenario(diasSembrados, visitas) {
  DailyEntry.findOne.mockImplementation(() =>
    consulta(diasSembrados ? [{ dayNumber: diasSembrados }] : [])
  );
  Progress.findOne.mockImplementation(() =>
    consulta(visitas.map(([day, dayNumber]) => ({ day, dayNumber })))
  );
}

test("primera visita: Día 1", async () => {
  escenario(35, []);
  expect(await siguienteDia("u1")).toBe(1);
});

test("sin contenido sembrado: Día 1", async () => {
  escenario(0, []);
  expect(await siguienteDia("u1")).toBe(1);
});

test("camino normal: el siguiente al último visto", async () => {
  escenario(35, [
    ["2026-12-01", 1],
    ["2026-12-02", 2],
    ["2026-12-04", 3],
  ]);
  expect(await siguienteDia("u1")).toBe(4);
});

test("después del último día vuelve al Día 1", async () => {
  escenario(35, [
    ["2026-12-04", 34],
    ["2026-12-05", 35],
  ]);
  expect(await siguienteDia("u1")).toBe(1);
});

test("repitiendo, sigue avanzando un día por visita", async () => {
  escenario(35, [
    ["2026-12-05", 35],
    ["2026-12-06", 1],
    ["2026-12-07", 2],
  ]);
  expect(await siguienteDia("u1")).toBe(3);
});

test("si se añaden días mientras repite, salta a los nuevos", async () => {
  escenario(37, [
    ["2026-12-05", 35],
    ["2026-12-06", 1],
    ["2026-12-07", 2],
  ]);
  expect(await siguienteDia("u1")).toBe(36);
});

test("tras ver los días nuevos, vuelve a repetir desde el 1", async () => {
  escenario(36, [
    ["2026-12-05", 35],
    ["2026-12-06", 1],
    ["2026-12-07", 36],
  ]);
  expect(await siguienteDia("u1")).toBe(1);
});
