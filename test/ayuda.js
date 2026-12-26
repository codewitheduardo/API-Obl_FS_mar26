// Base MongoDB temporal y servidor HTTP para las pruebas. Nunca usa la base real.
import { MongoMemoryServer } from "mongodb-memory-server-core";
import mongoose from "mongoose";

export const iniciarApp = async ({ conBase = true } = {}) => {
  let base = null;

  process.env.NODE_ENV = "test";
  process.env.JWT_SECRET = "secreto-solo-para-pruebas";
  process.env.JWT_EXPIRES_IN = "1h";
  process.env.BCRYPT_SALT_ROUNDS = "4";
  process.env.ENABLE_RATE_LIMIT ??= "false";
  delete process.env.MONGO_URI_DEV;

  if (conBase) {
    base = await MongoMemoryServer.create();
    process.env.MONGO_URI = base.getUri("cookbook-pruebas");
  }

  const { default: app } = await import("../app.js");
  const servidor = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const url = `http://127.0.0.1:${servidor.address().port}`;

  const pedir = async (metodo, ruta, { cuerpo, token, crudo } = {}) => {
    const inicio = Date.now();
    const respuesta = await fetch(url + ruta, {
      method: metodo,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: crudo ?? (cuerpo ? JSON.stringify(cuerpo) : undefined),
    });
    const texto = await respuesta.text();
    let datos = texto;
    try {
      datos = JSON.parse(texto);
    } catch {
      // la respuesta no era JSON: se devuelve el texto
    }
    return {
      estado: respuesta.status,
      datos,
      texto,
      encabezados: respuesta.headers,
      ms: Date.now() - inicio,
    };
  };

  const registrar = async (rol, email = `${rol}@example.com`) => {
    const { datos } = await pedir("POST", "/v1/auth/register", {
      cuerpo: { nombre: "Persona de prueba", email, password: "clave-segura", rol },
    });
    return datos.data;
  };

  const cerrar = async () => {
    servidor.closeAllConnections();
    await new Promise((resolve) => servidor.close(resolve));
    await mongoose.disconnect();
    if (base) await base.stop();
  };

  return { pedir, registrar, cerrar, base };
};

export const recetaDePrueba = (categoriaId, cambios = {}) => ({
  titulo: "Tortilla de papas",
  descripcion: "Una tortilla clásica, jugosa por dentro.",
  ingredientes: ["4 papas", "6 huevos"],
  pasos: ["Freír las papas en aceite.", "Sumar los huevos y cuajar."],
  tiempoPreparacion: 40,
  porciones: 4,
  dificultad: "facil",
  categoriaId,
  ...cambios,
});
