import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { iniciarApp } from "./ayuda.js";

let api;
before(async () => { api = await iniciarApp(); });
after(() => api.cerrar());

const cuenta = { nombre: "Ana", email: "ana@example.com", password: "clave-segura", rol: "lector" };

test("registra una cuenta y devuelve la sesión sin la contraseña", async () => {
  const r = await api.pedir("POST", "/v1/auth/register", { cuerpo: cuenta });
  assert.equal(r.estado, 201);
  assert.ok(r.datos.data.token);
  assert.equal(r.datos.data.usuario.rol, "lector");
  assert.ok(!r.texto.includes("password"));
});

test("no permite dos cuentas con el mismo correo", async () => {
  const r = await api.pedir("POST", "/v1/auth/register", { cuerpo: cuenta });
  assert.equal(r.estado, 409);
  assert.equal(r.datos.error, "El email ya está registrado");
});

test("ingresa con la contraseña correcta", async () => {
  const r = await api.pedir("POST", "/v1/auth/login", { cuerpo: { email: cuenta.email, password: cuenta.password } });
  assert.equal(r.estado, 200);
  assert.ok(r.datos.data.token);
});

test("rechaza igual una contraseña incorrecta y un correo que no existe", async () => {
  const mala = await api.pedir("POST", "/v1/auth/login", { cuerpo: { email: cuenta.email, password: "otra" } });
  const nadie = await api.pedir("POST", "/v1/auth/login", { cuerpo: { email: "nadie@example.com", password: "otra" } });
  assert.equal(mala.estado, 401);
  assert.equal(nadie.estado, 401);
  assert.deepEqual(mala.datos, nadie.datos);
});

test("pide sesión en las rutas protegidas", async () => {
  assert.equal((await api.pedir("GET", "/v1/favoritos")).estado, 401);
  assert.equal((await api.pedir("GET", "/v1/favoritos", { token: "inventado" })).estado, 403);
});

test("al ingresar con Google se puede elegir el rol de la cuenta nueva", async () => {
  const conRol = await api.pedir("POST", "/v1/auth/google", { cuerpo: { idToken: "inventado", rol: "chef" } });
  assert.equal(conRol.estado, 401); // pasa la validación y falla recién al verificar con Google
  const rolRaro = await api.pedir("POST", "/v1/auth/google", { cuerpo: { idToken: "inventado", rol: "admin" } });
  assert.equal(rolRaro.estado, 400);
});
