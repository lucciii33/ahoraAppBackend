// Da (o quita) acceso al panel de contenido (/admin) a una cuenta.
//
// La cuenta tiene que existir: la persona entra una vez en la app con su
// email (o se crea aquí con --crear) y después se le da el rol. El rol no se
// puede pedir desde la app ni desde el panel: solo con este script.
//
// Uso:
//   npm run hacer-admin -- clienta@correo.com
//   npm run hacer-admin -- clienta@correo.com --crear "Nombre"
//   npm run hacer-admin -- clienta@correo.com --quitar
//   npm run hacer-admin -- --lista
require("dotenv").config();
require("colors");
const mongoose = require("mongoose");
const User = require("../model/userModel");

async function main() {
  const args = process.argv.slice(2);
  await mongoose.connect(process.env.MONGO_URL);

  if (args.includes("--lista")) {
    const admins = await User.find({ role: "admin" }).select("email firstName").lean();
    console.log(
      admins.length
        ? admins.map((a) => `· ${a.email} (${a.firstName})`).join("\n")
        : "No hay administradores."
    );
    return;
  }

  const email = (args.find((a) => !a.startsWith("--")) || "").toLowerCase().trim();
  if (!email.includes("@")) {
    throw new Error("Indica el email: npm run hacer-admin -- clienta@correo.com");
  }

  let user = await User.findOne({ email });
  if (!user && args.includes("--crear")) {
    const nombre = args[args.indexOf("--crear") + 1];
    user = await User.create({
      email,
      firstName: nombre && !nombre.startsWith("--") ? nombre : email.split("@")[0],
    });
    console.log(`Cuenta creada para ${email}.`.cyan);
  }
  if (!user) {
    throw new Error(
      `No hay ninguna cuenta con ${email}. Que entre una vez en la app, o usa --crear "Nombre".`
    );
  }

  user.role = args.includes("--quitar") ? "user" : "admin";
  await user.save();
  console.log(
    user.role === "admin"
      ? `${email} ya puede entrar al panel (/admin).`.green
      : `${email} ya no tiene acceso al panel.`.yellow
  );
}

main()
  .catch((e) => {
    console.error(e.message.red);
    process.exitCode = 1;
  })
  .finally(() => mongoose.connection.close());
