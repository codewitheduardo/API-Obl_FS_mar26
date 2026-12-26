// Lo que puede hacer alguien sin cuenta: leer recetas publicadas, y nada más.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { iniciarApp, recetaDePrueba } from "./ayuda.js";
import { RECETAS_OCULTAS } from "../v1/utils/recetasOcultas.utils.js";

let api, chef, lector, categoriaId, publicada, borrador;
before(async () => {
  api = await iniciarApp();
  chef = await api.registrar("chef");
  lector = await api.registrar("lector");
  const categoria = await api.pedir("POST", "/v1/categorias", { token: chef.token, cuerpo: { nombre: "Minutas" } });
  categoriaId = categoria.datos.data._id;
  const crear = async (cambios) =>
    (await api.pedir("POST", "/v1/recetas", { token: chef.token, cuerpo: recetaDePrueba(categoriaId, cambios) })).datos.data;
  publicada = await crear();
  borrador = await crear({ titulo: "Receta a medio escribir", estado: "borrador" });
  await api.pedir("POST", `/v1/recetas/${publicada._id}/comentarios`, {
    token: lector.token,
    cuerpo: { texto: "Salió muy rica.", valoracion: 5 },
  });
});
after(() => api.cerrar());

test("sin cuenta se ven las recetas publicadas, su detalle, sus comentarios y las categorías", async () => {
  const lista = await api.pedir("GET", "/v1/recetas");
  assert.equal(lista.estado, 200);
  assert.deepEqual(lista.datos.data.results.map((r) => r.titulo), ["Tortilla de papas"]);
  assert.equal(lista.datos.data.results[0].usuarioId.nombre, "Persona de prueba");
  assert.equal((await api.pedir("GET", `/v1/recetas/${publicada._id}`)).estado, 200);
  const comentarios = await api.pedir("GET", `/v1/recetas/${publicada._id}/comentarios`);
  assert.equal(comentarios.datos.data.results[0].texto, "Salió muy rica.");
  assert.equal((await api.pedir("GET", "/v1/categorias")).datos.data.length, 1);
});

test("ninguna lectura muestra correos, ni sin cuenta ni con cuenta", async () => {
  const rutas = ["/v1/recetas", `/v1/recetas/${publicada._id}`, `/v1/recetas/${publicada._id}/comentarios`];
  for (const token of [undefined, lector.token]) {
    for (const ruta of rutas) {
      assert.doesNotMatch((await api.pedir("GET", ruta, { token })).texto, /@example\.com|password/, ruta);
    }
  }
});

test("de quien escribió la receta solo se entrega el nombre, no la foto", async () => {
  for (const ruta of ["/v1/recetas", `/v1/recetas/${publicada._id}`]) {
    const { data } = (await api.pedir("GET", ruta)).datos;
    const { usuarioId } = data.results?.[0] ?? data;
    assert.deepEqual(Object.keys(usuarioId).sort(), ["_id", "nombre"], ruta);
  }
});

test("una receta creada como borrador queda como borrador y solo la ve su autor", async () => {
  assert.equal(borrador.estado, "borrador");
  const ruta = `/v1/recetas/${borrador._id}`;
  assert.equal((await api.pedir("GET", ruta)).estado, 403);
  assert.equal((await api.pedir("GET", ruta, { token: lector.token })).estado, 403);
  assert.equal((await api.pedir("GET", ruta, { token: chef.token })).estado, 200);
  assert.equal((await api.pedir("GET", `${ruta}/comentarios`)).estado, 403);
  assert.equal((await api.pedir("GET", `${ruta}/comentarios`, { token: chef.token })).estado, 200);
});

test("una receta de prueba oculta deja de verse, salvo para quien la escribió, y se puede volver a mostrar", async () => {
  const ruta = `/v1/recetas/${publicada._id}`;
  const total = async () => (await api.pedir("GET", "/v1/recetas")).datos.data.total;
  RECETAS_OCULTAS.add(publicada._id);
  try {
    assert.equal(await total(), 0);
    assert.equal((await api.pedir("GET", ruta)).estado, 403);
    assert.equal((await api.pedir("GET", ruta, { token: lector.token })).estado, 403);
    assert.equal((await api.pedir("GET", `${ruta}/comentarios`)).estado, 403);
    assert.equal((await api.pedir("GET", ruta, { token: chef.token })).estado, 200);
    const mias = await api.pedir("GET", "/v1/recetas/mis-recetas", { token: chef.token });
    assert.ok(mias.datos.data.results.some(({ _id }) => _id === publicada._id));
  } finally {
    RECETAS_OCULTAS.delete(publicada._id);
  }
  assert.equal(await total(), 1);
  assert.equal((await api.pedir("GET", ruta)).estado, 200);
});

test("sin cuenta no se puede escribir ni entrar a lo personal", async () => {
  const pedidos = await Promise.all([
    api.pedir("POST", "/v1/recetas", { cuerpo: recetaDePrueba(categoriaId) }),
    api.pedir("PUT", `/v1/recetas/${publicada._id}`, { cuerpo: { titulo: "Cambiada" } }),
    api.pedir("DELETE", `/v1/recetas/${publicada._id}`),
    api.pedir("POST", `/v1/recetas/${publicada._id}/comentarios`, { cuerpo: { texto: "Hola", valoracion: 1 } }),
    api.pedir("POST", "/v1/categorias", { cuerpo: { nombre: "Otra" } }),
    api.pedir("GET", "/v1/recetas/mis-recetas"),
    api.pedir("GET", "/v1/favoritos"),
    api.pedir("GET", "/v1/recetas-externas/categorias"),
    api.pedir("POST", "/v1/ia/generar", { cuerpo: { prompt: "algo rico" } }),
  ]);
  assert.deepEqual(pedidos.map((p) => p.estado), pedidos.map(() => 401));
});

test("con la sesión vencida se puede seguir leyendo, pero no escribir", async () => {
  assert.equal((await api.pedir("GET", "/v1/recetas", { token: "vencido" })).estado, 200);
  assert.equal((await api.pedir("DELETE", `/v1/recetas/${publicada._id}`, { token: "vencido" })).estado, 403);
});

test("los filtros tratan lo escrito como texto y rechazan categorías mal formadas", async () => {
  const buscar = async (consulta) => (await api.pedir("GET", `/v1/recetas?${consulta}`)).datos.data?.total;
  assert.equal(await buscar("titulo=tortilla"), 1);
  assert.equal(await buscar(`titulo=${encodeURIComponent(".*")}`), 0);
  assert.equal(await buscar(`titulo=${encodeURIComponent("(")}`), 0);
  assert.equal(await buscar(`ingrediente=${encodeURIComponent("4 papas")}`), 1);
  assert.equal((await api.pedir("GET", "/v1/recetas?categoriaId=cualquiera")).estado, 400);
});

test("la receta recuerda qué imagen subió, para poder borrarla después", async () => {
  const { default: Receta } = await import("../v1/models/receta.model.js");
  assert.equal(new Receta({ imagenPublicId: "recetas/abc" }).imagenPublicId, "recetas/abc");
});
