import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { iniciarApp, recetaDePrueba } from "./ayuda.js";

let api, chef, otroChef, lector, categoriaId;
before(async () => {
  api = await iniciarApp();
  chef = await api.registrar("chef");
  otroChef = await api.registrar("chef", "otro@example.com");
  lector = await api.registrar("lector");
  const r = await api.pedir("POST", "/v1/categorias", { token: chef.token, cuerpo: { nombre: "Minutas" } });
  categoriaId = r.datos.data._id;
});
after(() => api.cerrar());

const crear = async (cambios) =>
  (await api.pedir("POST", "/v1/recetas", { token: chef.token, cuerpo: recetaDePrueba(categoriaId, cambios) })).datos.data;
const borrar = (id) => api.pedir("DELETE", `/v1/recetas/${id}`, { token: chef.token });

test("el chef crea una receta y el lector la ve", async () => {
  const receta = await crear();
  const lista = await api.pedir("GET", "/v1/recetas", { token: lector.token });
  assert.equal(lista.datos.data.total, 1);
  assert.equal(lista.datos.data.results[0].titulo, "Tortilla de papas");
  await borrar(receta._id);
});

test("el lector no puede crear, editar ni borrar recetas", async () => {
  const receta = await crear();
  const pedidos = await Promise.all([
    api.pedir("POST", "/v1/recetas", { token: lector.token, cuerpo: recetaDePrueba(categoriaId) }),
    api.pedir("PUT", `/v1/recetas/${receta._id}`, { token: lector.token, cuerpo: { titulo: "Cambiada" } }),
    api.pedir("DELETE", `/v1/recetas/${receta._id}`, { token: lector.token }),
  ]);
  assert.deepEqual(pedidos.map((p) => p.estado), [403, 403, 403]);
  await borrar(receta._id);
});

test("el autor edita su receta y otro chef no puede tocarla", async () => {
  const receta = await crear();
  const ajena = await api.pedir("PUT", `/v1/recetas/${receta._id}`, { token: otroChef.token, cuerpo: { titulo: "Ajena" } });
  assert.equal(ajena.estado, 404);
  assert.equal((await api.pedir("DELETE", `/v1/recetas/${receta._id}`, { token: otroChef.token })).estado, 404);
  const propia = await api.pedir("PUT", `/v1/recetas/${receta._id}`, { token: chef.token, cuerpo: { titulo: "Tortilla babé" } });
  assert.equal(propia.estado, 200);
  assert.equal(propia.datos.data.titulo, "Tortilla babé");
  await borrar(receta._id);
});

test("un borrador solo lo ve su autor", async () => {
  const receta = await crear();
  await api.pedir("PUT", `/v1/recetas/${receta._id}`, { token: chef.token, cuerpo: { estado: "borrador" } });
  const ruta = `/v1/recetas/${receta._id}`;
  assert.equal((await api.pedir("GET", ruta, { token: lector.token })).estado, 403);
  assert.equal((await api.pedir("GET", ruta, { token: chef.token })).estado, 200);
  assert.equal((await api.pedir("GET", "/v1/recetas", { token: lector.token })).datos.data.total, 0);
  await borrar(receta._id);
});

test("el chef borra su receta", async () => {
  const receta = await crear();
  assert.equal((await borrar(receta._id)).estado, 200);
  assert.equal((await api.pedir("GET", `/v1/recetas/${receta._id}`, { token: chef.token })).estado, 404);
});
