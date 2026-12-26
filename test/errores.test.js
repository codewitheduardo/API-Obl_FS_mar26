import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import multer from "multer";
import { iniciarApp } from "./ayuda.js";
import { errorMiddleware } from "../v1/middlewares/error.middleware.js";
import { crearError } from "../v1/utils/error.utils.js";

let api;
before(async () => { api = await iniciarApp(); });
after(() => api.cerrar());

const responder = async (error) => {
  const app = express();
  app.get("/", () => { throw error; });
  app.use(errorMiddleware);
  const servidor = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  try {
    const r = await fetch(`http://127.0.0.1:${servidor.address().port}/`);
    return { estado: r.status, datos: await r.json() };
  } finally {
    servidor.closeAllConnections();
    servidor.close();
  }
};

test("un error inesperado no muestra su detalle interno", async () => {
  const r = await responder(new TypeError("Cannot read properties of undefined (reading 'x')"));
  assert.equal(r.estado, 500);
  assert.equal(r.datos.error, "Algo falló de nuestro lado. Probá de nuevo en unos minutos.");
});

test("los errores que escribimos nosotros llegan tal cual", async () => {
  assert.deepEqual(await responder(crearError("Receta no encontrada", 404)), {
    estado: 404,
    datos: { error: "Receta no encontrada" },
  });
});

test("un error de un servicio externo no muestra su detalle", async () => {
  const externo = Object.assign(new Error("Request failed with status code 429"), { isAxiosError: true, status: 429 });
  const r = await responder(externo);
  assert.equal(r.estado, 502);
  assert.doesNotMatch(r.datos.error, /status code/);
});

test("un archivo mal enviado responde 400", async () => {
  const r = await responder(new multer.MulterError("LIMIT_UNEXPECTED_FILE", "otro"));
  assert.equal(r.estado, 400);
  assert.doesNotMatch(r.datos.error, /Unexpected/);
});

test("un JSON roto responde 400 sin detalle técnico", async () => {
  const r = await api.pedir("POST", "/v1/auth/login", { crudo: "{roto" });
  assert.equal(r.estado, 400);
  assert.equal(r.datos.error, "El pedido no tiene un formato válido.");
});

test("un ID inválido responde 400 con su mensaje", async () => {
  const { token } = await api.registrar("lector");
  const r = await api.pedir("GET", "/v1/recetas/no-es-un-id", { token });
  assert.equal(r.estado, 400);
  assert.equal(r.datos.error, "ID inválido");
});

test("un token de Google inválido responde 401 con un mensaje claro", async () => {
  const r = await api.pedir("POST", "/v1/auth/google", { cuerpo: { idToken: "inventado" } });
  assert.equal(r.estado, 401);
  assert.equal(r.datos.error, "No pudimos verificar tu cuenta de Google. Probá de nuevo.");
});
