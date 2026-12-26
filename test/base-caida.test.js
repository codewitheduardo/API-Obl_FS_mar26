import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import jwt from "jsonwebtoken";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { iniciarApp } from "./ayuda.js";

let api, cortador;
const ingreso = { cuerpo: { email: "nadie@example.com", password: "clave-segura" } };

before(async () => {
  // acepta la conexión y la corta, como hace Atlas con una IP no permitida
  cortador = net.createServer((c) => { c.on("error", () => {}); c.destroy(); });
  await new Promise((r) => cortador.listen(0, "127.0.0.1", r));
  api = await iniciarApp({ conBase: false });
});
after(async () => { await api.cerrar(); cortador.close(); });

const comprobar503 = (r, maximoMs) => {
  assert.equal(r.estado, 503);
  assert.match(r.datos.error, /base de datos/);
  assert.doesNotMatch(r.texto, /mongo|buffering|ECONN|URI|127\.0\.0\.1/i);
  assert.ok(r.ms < maximoMs, `tardó ${r.ms} ms`);
};

test("sin URI responde 503 enseguida y no tira abajo el proceso", async () => {
  delete process.env.MONGO_URI;
  comprobar503(await api.pedir("POST", "/v1/auth/login", ingreso), 1000);
  assert.equal((await api.pedir("GET", "/")).estado, 200);
});

test("si la base no contesta responde 503 en menos de 7 segundos", async () => {
  process.env.MONGO_URI = `mongodb://127.0.0.1:${cortador.address().port}/x`;
  comprobar503(await api.pedir("POST", "/v1/auth/login", ingreso), 7000);
});

test("salud informa 503 cuando no hay base", async () => {
  delete process.env.MONGO_URI;
  const r = await api.pedir("GET", "/v1/salud");
  assert.equal(r.estado, 503);
  assert.deepEqual(r.datos, { estado: "error", base: "sin conexión" });
});

test("un pedido sin sesión sigue dando 401 aunque no haya base", async () => {
  assert.equal((await api.pedir("GET", "/v1/favoritos")).estado, 401);
});

test("se recupera sola cuando la base vuelve, y avisa si se corta después", async () => {
  const base = await MongoMemoryServer.create();
  try {
    process.env.MONGO_URI = base.getUri("x");
    assert.equal((await api.pedir("POST", "/v1/auth/login", ingreso)).estado, 401);
    const salud = await api.pedir("GET", "/v1/salud");
    assert.equal(salud.estado, 200);
    assert.deepEqual(salud.datos, { estado: "ok", base: "conectada" });
    assert.equal(salud.encabezados.get("cache-control"), "no-store");
  } finally {
    await base.stop();
  }
  comprobar503(await api.pedir("POST", "/v1/auth/login", ingreso), 7000);
  const token = jwt.sign({ id: "64b000000000000000000000", rol: "lector" }, process.env.JWT_SECRET);
  comprobar503(await api.pedir("GET", "/v1/categorias", { token }), 7000);
});

test("varios pedidos juntos comparten una sola conexión", async () => {
  const { default: mongoose } = await import("mongoose");
  const base = await MongoMemoryServer.create();
  const original = mongoose.connect;
  let intentos = 0;
  mongoose.connect = function (...args) { intentos++; return original.apply(this, args); };
  try {
    await mongoose.disconnect();
    process.env.MONGO_URI = base.getUri("x");
    const r = await Promise.all(Array.from({ length: 5 }, () => api.pedir("POST", "/v1/auth/login", ingreso)));
    assert.deepEqual(r.map((x) => x.estado), [401, 401, 401, 401, 401]);
    assert.equal(intentos, 1);
  } finally {
    mongoose.connect = original;
    await mongoose.disconnect();
    await base.stop();
  }
});
