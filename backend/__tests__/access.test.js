const { registrarApertura, accessOf, requireAccess, FREE_DAYS } = require("../services/access");

// Usuario de mentira con el `set` de mongoose sobre rutas "a.b".
function fakeUser(extra = {}) {
  const u = { timezone: "America/Mexico_City", access: {}, billing: { plan: "free" }, ...extra };
  u.set = (path, v) => {
    const [a, b] = path.split(".");
    u[a] = { ...(u[a] || {}), [b]: v };
  };
  return u;
}

const dia = (d, h = 15) => new Date(Date.UTC(2026, 11, d, h)); // diciembre 2026

describe("días gratis por apertura", () => {
  test("varias aperturas el mismo día cuentan una", () => {
    const u = fakeUser();
    expect(registrarApertura(u, dia(1, 14))).toBe(true);
    expect(registrarApertura(u, dia(1, 20))).toBe(false);
    expect(u.access.daysUsed).toBe(1);
  });

  test("cuenta días distintos aunque haya huecos de calendario", () => {
    const u = fakeUser();
    registrarApertura(u, dia(1));
    registrarApertura(u, dia(9)); // volvió a la semana
    expect(u.access.daysUsed).toBe(2);
    expect(accessOf(u)).toMatchObject({ locked: false, daysLeft: FREE_DAYS - 2 });
  });

  test("el día se mide en la zona de la persona", () => {
    const u = fakeUser();
    // 2 dic 03:00 UTC = 1 dic 21:00 en CDMX; 2 dic 15:00 UTC ya es el 2.
    registrarApertura(u, new Date(Date.UTC(2026, 11, 2, 3)));
    registrarApertura(u, dia(2));
    expect(u.access.daysUsed).toBe(2);
  });

  test("el tercer día es el último y el cuarto bloquea", () => {
    const u = fakeUser();
    [1, 2, 3].forEach((d) => registrarApertura(u, dia(d)));
    expect(accessOf(u)).toMatchObject({ locked: false, daysLeft: 0 });
    registrarApertura(u, dia(4));
    expect(accessOf(u)).toMatchObject({ locked: true, showIntro: false });
  });

  test("con plan nunca se bloquea", () => {
    const u = fakeUser({ access: { daysUsed: 30 }, billing: { plan: "pro", status: "trial" } });
    expect(accessOf(u)).toMatchObject({ locked: false, daysLeft: null, showIntro: false });
  });

  test("el pop-up de inicio sale hasta que se marca como visto", () => {
    const u = fakeUser();
    expect(accessOf(u).showIntro).toBe(true);
    u.set("access.introSeenAt", new Date());
    expect(accessOf(u).showIntro).toBe(false);
  });
});

describe("requireAccess", () => {
  const run = (user) => {
    const res = { status: jest.fn() };
    const next = jest.fn();
    requireAccess({ user }, res, next);
    return { res, next };
  };

  test("deja pasar dentro de los días gratis", () => {
    const { next } = run(fakeUser({ access: { daysUsed: FREE_DAYS } }));
    expect(next).toHaveBeenCalledWith();
  });

  test("bloqueado: 402 con código PAYWALL", () => {
    const { res, next } = run(fakeUser({ access: { daysUsed: FREE_DAYS + 1 } }));
    expect(res.status).toHaveBeenCalledWith(402);
    expect(next.mock.calls[0][0].code).toBe("PAYWALL");
  });
});
