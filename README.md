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
npm run seed                # SOLO base vacía: siembra devocionales, camino del día y avisos (es/en)
npm run server              # nodemon (o npm start)
```
Servidor en `http://localhost:8000` (o el `PORT` del `.env`).

## Autenticación (OTP)
- `POST /api/auth/request-code` `{ email, firstName?, locale? }` → crea el usuario
  si no existe y envía un código de 6 dígitos.
  - `MAIL_DRIVER=stub` (por defecto): **no envía email**, loguea el código y — fuera
    de producción — lo devuelve en `devCode` para probar.
  - `MAIL_DRIVER=brevo`: envía de verdad con Brevo (requiere `BREVO_API_KEY` y un remitente verificado en `MAIL_FROM_EMAIL`).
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
/api/notifications                avisos (bandeja in-app)
/api/devices                      registrar / dar de baja el teléfono (push)
/api/devices/reminder             estado del recordatorio de quien llama
/api/devices/test                 push de prueba a uno mismo
```

## Modelos
- `User` — perfil, `locale`, `onboarding`, `streak` agregada y OTP embebido
  (hasheado). Campos `googleId`/`appleId`/`authProvider` listos para SSO futuro.
- `Devotional` — biblioteca (quote/body/practice bilingües, `type`, `tint`),
  numerada con `dayNumber`: solo se ven los días ya recorridos.
- `DailyEntry` — el camino de un día: oración, reflexión (→ Devotional),
  práctica, tarea, recordatorio. Va numerado por `dayNumber` (Día 1, 2, 3…),
  **no fechado**.
- `Progress` — progreso por (usuario, fecha). Guarda las dos cosas: `day`
  (fecha de calendario, fuente de verdad de la racha) y `dayNumber` (qué día
  del camino le tocó esa fecha).
- `Conversation` — chat con el Compañero.
- `Notification` — avisos ("La voz de AHORA").
- `Device` — un teléfono registrado para push: token de FCM (único), plataforma
  y zona horaria. Una persona puede tener varios.

## El camino (contenido relativo a cada persona)
El contenido no va por calendario: está numerado (Día 1, Día 2, Día 3…) y cada
persona lo recorre desde su propio Día 1. Quien se registra el 5 de febrero
empieza igual que quien se registró el 1 de enero.

El camino **avanza un día cada vez que la persona abre la app**, no cada 24h:
si deja de entrar una semana, al volver retoma donde lo dejó y no pierde
contenido. La racha sí es de calendario — son dos ejes distintos, a propósito.

La lógica vive en `services/journey.js`.

## Contenido: panel de admin
**La base de datos es la fuente de verdad del contenido.** La clienta lo edita
desde un panel web (proyecto aparte, `ahora-admin`) y la app lo lee directo de la base: no
hace falta sembrar ni desplegar.

- Cada día son dos documentos: `DailyEntry` (las estaciones) y `Devotional`
  (la Lección). `services/content.js` traduce entre ellos y la forma "un día"
  que usan el panel, la exportación y el seed. Las comillas “ ” de oraciones y
  citas las pone ese módulo: en el panel se escribe sin ellas.
- Los días nuevos siempre van **al final** (meterlos en medio cambiaría lo que
  ve quien ya va por ese número).
- Si falta el inglés de un texto, se guarda el español en su lugar.

**Acceso.** Cuentas con `role: "admin"`. El rol solo se da con el script (no
se puede pedir desde la app):
```
npm run hacer-admin -- clienta@correo.com           # cuenta ya existente
npm run hacer-admin -- clienta@correo.com --crear "Nombre"
npm run hacer-admin -- clienta@correo.com --quitar
npm run hacer-admin -- --lista
```
El panel tiene su propio login por código (`/api/admin/auth/*`): solo manda
código a emails de admin, nunca crea cuentas y la sesión dura 7 días.

**Rutas** (`protect` + `adminOnly`): `GET /api/admin/days`,
`GET|PUT /api/admin/days/:n`, `POST /api/admin/days` (crea el siguiente).

**El panel** es un proyecto aparte (`../ahora-admin`, React). Solo habla con
estas rutas por HTTP; este repo no tiene nada de interfaz.

**Copias de seguridad.**
```
npm run export-content                 # -> backend/seed/exports/contenido-AAAA-MM-DD.json
npm run seed -- --from <export.json>   # siembra una base vacía desde una exportación
npm run seed -- --force                # reemplaza el contenido (antes guarda una copia en seed/exports/)
```
`npm run seed` se niega a correr si la base ya tiene días, para no borrar lo
editado en el panel. Nunca toca usuarios ni progreso.

## Contenido original (`seed/content.json`)
El texto del PDF de la clienta, agrupado por estación con `es` / `en`. Ya no se
edita: es la semilla para una base vacía y la copia histórica. Lo actual está
en la base (y en las exportaciones).

`seed/dailyContent.js` compone los días desde esas listas: un día por
reflexión, y las demás listas se recorren en ciclo.


## Notificaciones push (recordatorio diario)

Cada persona elige en el onboarding a qué hora quiere su momento con Dios
(`onboarding.reminderTime`, en formato `HH:MM` de 24h). El backend le manda un
push a esa hora **en su zona horaria**, no en la del servidor.

### Cómo funciona
1. La app pide permiso de notificaciones al elegir la hora, y al abrir sesión
   registra el teléfono con `POST /api/devices` (token de FCM + zona IANA).
   Lo repite en cada arranque: FCM rota los tokens y la gente viaja.
2. Un cron (`services/scheduler.js`) llama cada 5 minutos a
   `runReminderTick()`. **No** corre a la hora de nadie: en cada pase pregunta
   "¿a quién le tocaba ya y aún no le ha salido?".
3. `services/reminders.js` compara, con `Intl`, la hora local de cada persona
   contra la que eligió. Si está dentro de la ventana, manda el push, deja el
   mismo aviso en la bandeja in-app y sella `push.lastReminderOn`.
4. Ese sello es lo que garantiza **un solo aviso al día** aunque el barrido
   corra cada minuto. Se guarda con la fecha del momento en que *tocaba*, no la
   de hoy: alguien que pide las 23:45 y recibe a las 00:05 sigue contando como
   el aviso de ayer, y no le llega dos veces.
5. Si FCM contesta que un token ya no existe (app desinstalada), ese `Device`
   se marca `disabledAt` y deja de intentarse.

Con `PUSH_DRIVER=stub` (por defecto) **no sale nada al teléfono**: el barrido
corre igual y escribe por consola lo que habría enviado. Es lo que quieres en
local.

### Puesta en marcha con Firebase
FCM entrega a Android directamente y a iOS a través de APNs, así que el backend
solo habla con Firebase — nunca con Apple.

1. **Proyecto de Firebase** (consola de Firebase, un proyecto para toda la app).
2. **App Android**: registra el paquete y baja `google-services.json` a
   `ahora-app/android/app/`.
3. **App iOS**: registra el bundle id y baja `GoogleService-Info.plist` a
   `ahora-app/ios/Ahora/` (añadiéndolo al target desde Xcode).
4. **Llave APNs**: en el portal de Apple Developer crea una *APNs Auth Key*
   (`.p8`) y súbela en Firebase → Configuración del proyecto → Cloud Messaging,
   con tu Key ID y Team ID. Sin esto iOS no recibe nada.
5. **Cuenta de servicio**: Configuración del proyecto → Cuentas de servicio →
   "Generar nueva clave privada". El JSON va al backend en
   `FIREBASE_SERVICE_ACCOUNT_BASE64` (ver `.env.example`), y `PUSH_DRIVER=fcm`.

### Probar sin esperar a la hora
```bash
# Con sesión iniciada desde la app, o con un token cualquiera:
curl -X POST localhost:8000/api/devices/test -H "Authorization: Bearer <token>"

# Ver cómo ha quedado el recordatorio de esa persona:
curl localhost:8000/api/devices/reminder -H "Authorization: Bearer <token>"
```
`/reminder` devuelve la hora normalizada, la zona detectada, cuántos aparatos
hay registrados y si ahora mismo hay un aviso pendiente. Es lo primero que hay
que mirar cuando alguien diga "no me llega".

## i18n
Los textos de contenido se guardan como `{ es, en }` (helper `model/localized.js`).
La app elige el idioma con `L(campo, locale)`. Esto incluye la cita bíblica:
`reference` es `{ es: "Oseas 14:9", en: "Hosea 14:9" }`, no un string suelto.

## Notas
- El Compañero responde con un repertorio sereno sembrado
  (`controllers/conversationController.js`); se puede sustituir por un modelo de
  lenguaje más adelante.
- El contenido es el del PDF "CONTENIDO App Ahora actualizado", completo y
  traducido al inglés. El material nuevo lo mete la clienta desde el panel
  (`/admin`), no en `seed/content.json`.
