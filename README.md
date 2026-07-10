# AHORA — Backend (Express + MongoDB)

API de la app devocional AHORA. Auth por código al email (OTP, sin contraseña),
devocionales bilingües (es/en), Compañero (chat), camino del día y racha.

Sigue las convenciones del backend de referencia: `config/`, `middleware/`,
`model/`, `controllers/`, `routes/`, `services/`.

## Requisitos
- Node ≥ 20
- MongoDB (Atlas o local)

## Configurar y arrancar
```bash
npm install
cp .env.example .env        # rellena MONGO_URL y JWT_SECRET_NODE
npm run seed                # siembra devocionales, camino del día y avisos (es/en)
npm run server              # nodemon (o npm start)
```
Servidor en `http://localhost:5000`.

## Autenticación (OTP)
- `POST /api/auth/request-code` `{ email, firstName?, locale? }` → crea el usuario
  si no existe y envía un código de 6 dígitos.
  - `MAIL_DRIVER=stub` (por defecto): **no envía email**, loguea el código y — fuera
    de producción — lo devuelve en `devCode` para probar.
  - `MAIL_DRIVER=mailjet`: envía de verdad (requiere `MJ_APIKEY_*` y remitente).
- `POST /api/auth/verify-code` `{ email, code }` → devuelve `{ ...user, token }`.
- `GET /api/auth/me` · `PUT /api/auth/me` (protegidas con `Bearer <token>`).

## Rutas principales (todas protegidas salvo /auth)
```
/api/auth/*                       OTP + perfil
/api/daily/today                  camino del día + progreso
/api/daily/today/station          marcar estación / guardar tarea
/api/daily/streak                 racha + semana
/api/devotionals?page=&limit=     biblioteca paginada
/api/devotionals/recent           recientes (dashboard)
/api/devotionals/:id              un devocional
/api/conversations                lista / crear
/api/conversations/:id            detalle
/api/conversations/:id/messages   enviar mensaje (responde el Compañero)
/api/notifications                avisos
```

## Modelos
- `User` — perfil, `locale`, `onboarding`, `streak` agregada y OTP embebido
  (hasheado). Campos `googleId`/`appleId`/`authProvider` listos para SSO futuro.
- `Devotional` — biblioteca (quote/body/practice bilingües, `type`, `tint`).
- `DailyEntry` — "camino de hoy": oración, reflexión (→ Devotional), práctica,
  tarea, recordatorio.
- `Progress` — progreso por (usuario, día); fuente de verdad de la racha.
- `Conversation` — chat con el Compañero.
- `Notification` — avisos ("La voz de AHORA").

## i18n
Los textos de contenido se guardan como `{ es, en }` (helper `model/localized.js`).
La app elige el idioma con `L(campo, locale)`.

## Notas
- El Compañero responde con un repertorio sereno sembrado
  (`controllers/conversationController.js`); se puede sustituir por un modelo de
  lenguaje más adelante.
- El contenido definitivo (tareas, reflexiones del día, notas de la noche…) lo
  dará la clienta; el `seed` deja datos reales de arranque que reemplazan los
  mocks del prototipo.
