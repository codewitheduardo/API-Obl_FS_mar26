import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { iniciarApp } from "./ayuda.js";

let api;
before(async () => {
  process.env.ENABLE_RATE_LIMIT = "";
  api = await iniciarApp();
});
after(() => api.cerrar());

test("sin configurar nada, frena los intentos de ingreso repetidos", async () => {
  const cuerpo = { email: "nadie@example.com", password: "clave-segura" };
  const estados = [];
  let ultimo;
  for (let i = 0; i < 21; i++) {
    ultimo = await api.pedir("POST", "/v1/auth/login", { cuerpo });
    estados.push(ultimo.estado);
  }
  assert.deepEqual(estados.slice(0, 20), Array(20).fill(401));
  assert.equal(ultimo.estado, 429);
  assert.match(ultimo.datos.error, /Demasiados intentos/);
});

test("frena el exceso de pedidos en general con un mensaje legible", async () => {
  const respuestas = await Promise.all(Array.from({ length: 130 }, () => api.pedir("GET", "/")));
  const frenada = respuestas.find((r) => r.estado === 429);
  assert.ok(frenada);
  assert.match(frenada.datos.error, /Demasiados pedidos/);
});

test("ENABLE_RATE_LIMIT=false lo apaga", async () => {
  process.env.ENABLE_RATE_LIMIT = "false";
  assert.equal((await api.pedir("GET", "/")).estado, 200);
});
