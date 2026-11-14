// Racha y semana: la lógica de `services/streak.js`.
//
// Son unit tests: no levantan el servidor ni tocan Mongo. El modelo Progress
// va simulado (cada test dice qué días tuvo actividad) y el reloj también,
// así se puede "ser martes a las 23:30" sin esperar a que lo sea.
//
// Fechas de referencia (noviembre 2026, Nueva York en horario EST, UTC-5):
//   lun 09 · mar 10 · mié 11 · jue 12 · vie 13 · sáb 14 · dom 15 · lun 16

process.env.APP_TZ = "America/New_York";

jest.mock("../model/ProgressModel", () => ({ find: jest.fn() }));

const Progress = require("../model/ProgressModel");
const {
  dayKey,
  shiftKey,
  recomputeStreak,
  weekSeries,
  dayCounts,
} = require("../services/streak");

// Hora de Nueva York → instante real. En noviembre NY va 5 horas por detrás.
const ny = (fecha, hora = "12:00") => {
  const [h, m] = hora.split(":").map(Number);
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCHours(h + 5, m);
  return d;
};

const ahoraEs = (fecha, hora) => jest.setSystemTime(ny(fecha, hora));

// Filas de Progress: un día con la app abierta, o con estaciones concretas.
const visitado = (day) => ({ day, visited: true, stations: {} });
const conEstaciones = (day, stations) => ({ day, visited: false, stations });

// Progress.find devuelve las filas dadas; si la consulta filtra por días
// (`day: {$in: [...]}`, como hace weekSeries) aplica el filtro igual que Mongo.
function conActividad(rows) {
  Progress.find.mockImplementation(async (query) => {
    const dias = query.day?.$in;
    return dias ? rows.filter((r) => dias.includes(r.day)) : rows;
  });
}

const nuevoUsuario = () => ({ _id: "u1", save: jest.fn() });

beforeEach(() => {
  jest.useFakeTimers();
  Progress.find.mockReset();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("la racha sube de un día al siguiente", () => {
  test("lunes y martes con actividad → racha 2", async () => {
    ahoraEs("2026-11-10", "15:00");
    conActividad([visitado("2026-11-09"), visitado("2026-11-10")]);

    const racha = await recomputeStreak(nuevoUsuario());

    expect(racha.current).toBe(2);
    expect(racha.longest).toBe(2);
    expect(racha.lastActiveDate).toBe("2026-11-10");
  });

  test("una semana entera seguida → racha 7", async () => {
    ahoraEs("2026-11-15", "20:00");
    const semana = Array.from({ length: 7 }, (_, i) =>
      visitado(shiftKey("2026-11-09", i))
    );
    conActividad(semana);

    expect((await recomputeStreak(nuevoUsuario())).current).toBe(7);
  });

  test("hoy todavía sin actividad no rompe la racha de ayer", async () => {
    // Miércoles por la mañana, aún no abrió la app: lunes y martes siguen contando.
    ahoraEs("2026-11-11", "07:00");
    conActividad([visitado("2026-11-09"), visitado("2026-11-10")]);

    expect((await recomputeStreak(nuevoUsuario())).current).toBe(2);
  });

  test("guarda la racha en el usuario", async () => {
    ahoraEs("2026-11-10");
    conActividad([visitado("2026-11-10")]);
    const user = nuevoUsuario();

    await recomputeStreak(user);

    expect(user.save).toHaveBeenCalled();
    expect(user.streak.current).toBe(1);
  });
});

describe("la racha se rompe si te saltas un día", () => {
  test("lunes sí, martes no, miércoles sí → racha 1", async () => {
    ahoraEs("2026-11-11", "15:00");
    conActividad([visitado("2026-11-09"), visitado("2026-11-11")]);

    const racha = await recomputeStreak(nuevoUsuario());

    expect(racha.current).toBe(1);
    expect(racha.longest).toBe(1);
  });

  test("dos días sin entrar → racha 0", async () => {
    // Lunes y martes sí; es jueves y no hubo nada el miércoles.
    ahoraEs("2026-11-12", "15:00");
    conActividad([visitado("2026-11-09"), visitado("2026-11-10")]);

    const racha = await recomputeStreak(nuevoUsuario());

    expect(racha.current).toBe(0);
    expect(racha.longest).toBe(2); // la mejor racha no se pierde
  });

  test("la racha más larga se conserva aunque la actual sea menor", async () => {
    ahoraEs("2026-11-13", "15:00");
    conActividad([
      visitado("2026-11-02"),
      visitado("2026-11-03"),
      visitado("2026-11-04"),
      // hueco
      visitado("2026-11-12"),
      visitado("2026-11-13"),
    ]);

    const racha = await recomputeStreak(nuevoUsuario());

    expect(racha.current).toBe(2);
    expect(racha.longest).toBe(3);
  });

  test("una fila sin visita ni estaciones no cuenta como día", async () => {
    ahoraEs("2026-11-11", "15:00");
    conActividad([
      visitado("2026-11-09"),
      conEstaciones("2026-11-10", {}), // fila vacía: el martes no cuenta
      visitado("2026-11-11"),
    ]);

    expect((await recomputeStreak(nuevoUsuario())).current).toBe(1);
  });
});

describe("qué cuenta como día activo", () => {
  test("abrir la app cuenta", () => {
    expect(dayCounts(visitado("2026-11-09"))).toBe(true);
  });

  test.each(["oracion", "reflexion", "practica", "tarea", "recordatorio"])(
    "completar solo %s cuenta",
    (estacion) => {
      expect(dayCounts(conEstaciones("2026-11-09", { [estacion]: true }))).toBe(
        true
      );
    }
  );

  test("sin fila o sin nada hecho no cuenta", () => {
    expect(dayCounts(null)).toBe(false);
    expect(dayCounts(conEstaciones("2026-11-09", {}))).toBe(false);
  });
});

describe("la semana se reinicia", () => {
  test("la semana va de lunes a domingo y marca hoy", async () => {
    ahoraEs("2026-11-11", "15:00"); // miércoles
    conActividad([visitado("2026-11-09"), visitado("2026-11-11")]);

    const semana = await weekSeries(nuevoUsuario());

    expect(semana.map((d) => d.d)).toEqual(["L", "M", "M", "J", "V", "S", "D"]);
    expect(semana[0].day).toBe("2026-11-09");
    expect(semana[6].day).toBe("2026-11-15");
    expect(semana.map((d) => d.done)).toEqual([
      true, false, true, false, false, false, false,
    ]);
    expect(semana.filter((d) => d.today).map((d) => d.day)).toEqual([
      "2026-11-11",
    ]);
  });

  test("el domingo todavía es la misma semana", async () => {
    ahoraEs("2026-11-15", "22:00");
    conActividad([visitado("2026-11-09"), visitado("2026-11-15")]);

    const semana = await weekSeries(nuevoUsuario());

    expect(semana[0].day).toBe("2026-11-09");
    expect(semana[0].done).toBe(true);
    expect(semana[6]).toMatchObject({ day: "2026-11-15", done: true, today: true });
  });

  test("el lunes empieza limpia: la semana anterior no aparece marcada", async () => {
    ahoraEs("2026-11-16", "08:00");
    // Semana anterior completa, nada todavía esta semana.
    conActividad(
      Array.from({ length: 7 }, (_, i) => visitado(shiftKey("2026-11-09", i)))
    );

    const semana = await weekSeries(nuevoUsuario());

    expect(semana[0]).toMatchObject({ day: "2026-11-16", today: true });
    expect(semana.every((d) => d.done === false)).toBe(true);
  });

  test("el reinicio de la semana no rompe la racha", async () => {
    // Domingo hecho, lunes recién empezado: la semana sale vacía
    // pero la racha sigue viva.
    ahoraEs("2026-11-16", "08:00");
    conActividad([visitado("2026-11-14"), visitado("2026-11-15")]);

    expect((await recomputeStreak(nuevoUsuario())).current).toBe(2);
  });
});

describe("zonas horarias: el día cambia a medianoche de Nueva York", () => {
  test("23:30 en Nueva York sigue siendo el mismo día (aunque en UTC ya sea mañana)", () => {
    const instante = ny("2026-11-10", "23:30");
    expect(instante.toISOString().slice(0, 10)).toBe("2026-11-11"); // UTC ya es miércoles
    expect(dayKey(instante)).toBe("2026-11-10"); // la app sigue en martes
  });

  test("00:30 en Nueva York ya es el día siguiente", () => {
    expect(dayKey(ny("2026-11-11", "00:30"))).toBe("2026-11-11");
  });

  test("a las 19:00 de Nueva York el día no cambia antes de tiempo", () => {
    // Medianoche UTC: el servidor (en UTC) cambiaría de día aquí; la app no.
    expect(dayKey(new Date("2026-11-11T00:00:00Z"))).toBe("2026-11-10");
  });

  test("actividad a las 23:30 cuenta para ese día en la racha y en la semana", async () => {
    ahoraEs("2026-11-10", "23:30"); // martes noche NY = miércoles UTC
    conActividad([visitado("2026-11-09"), visitado("2026-11-10")]);

    expect((await recomputeStreak(nuevoUsuario())).current).toBe(2);
    const semana = await weekSeries(nuevoUsuario());
    expect(semana.find((d) => d.today).day).toBe("2026-11-10");
  });

  test("domingo 23:30 en Nueva York: la semana aún no se reinicia", async () => {
    ahoraEs("2026-11-15", "23:30"); // en UTC ya es lunes
    conActividad([visitado("2026-11-15")]);

    const semana = await weekSeries(nuevoUsuario());

    expect(semana[0].day).toBe("2026-11-09");
    expect(semana[6]).toMatchObject({ day: "2026-11-15", done: true, today: true });
  });

  test("el cambio de horario no salta ni repite días", () => {
    // Fin del horario de verano (1 nov 2026) y comienzo (8 mar 2026).
    expect(shiftKey("2026-10-31", 1)).toBe("2026-11-01");
    expect(shiftKey("2026-11-01", 1)).toBe("2026-11-02");
    expect(shiftKey("2026-03-07", 1)).toBe("2026-03-08");
    expect(shiftKey("2026-03-08", 1)).toBe("2026-03-09");
    expect(shiftKey("2026-11-02", -1)).toBe("2026-11-01");
  });

  test("racha que cruza el cambio de horario de noviembre", async () => {
    ahoraEs("2026-11-02", "10:00");
    conActividad([
      visitado("2026-10-31"),
      visitado("2026-11-01"),
      visitado("2026-11-02"),
    ]);

    expect((await recomputeStreak(nuevoUsuario())).current).toBe(3);
  });
});
