// El mapa del sitio que leen los buscadores.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { iniciarApp, recetaDePrueba } from "./ayuda.js";
import { RECETAS_OCULTAS } from "../v1/utils/recetasOcultas.utils.js";

let api, publicada, borrador, oculta;
before(async () => {
  api = await iniciarApp();
  const chef = await api.registrar("chef");
  const categoria = await api.pedir("POST", "/v1/categorias", { token: chef.token, cuerpo: { nombre: "Minutas" } });
  const crear = async (cambios) =>
    (await api.pedir("POST", "/v1/recetas", { token: chef.token, cuerpo: recetaDePrueba(categoria.datos.data._id, cambios) })).datos.data;
  publicada = await crear();
  borrador = await crear({ titulo: "Receta a medio escribir", estado: "borrador" });
  oculta = await crear({ titulo: "Receta de prueba" });
  RECETAS_OCULTAS.add(oculta._id);
});
after(async () => {
  RECETAS_OCULTAS.delete(oculta._id);
  await api.cerrar();
});

test("el mapa del sitio lista las páginas públicas y solo las recetas que se pueden ver", async () => {
  const respuesta = await api.pedir("GET", "/v1/sitemap.xml");
  assert.equal(respuesta.estado, 200);
  assert.match(respuesta.texto, /^<\?xml version="1\.0" encoding="UTF-8"\?>\s*<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  const direcciones = [...respuesta.texto.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url);
  assert.deepEqual(direcciones, [
    "https://lamesada.vercel.app/",
    "https://lamesada.vercel.app/recetas",
    `https://lamesada.vercel.app/recetas/${publicada._id}`,
  ]);
  assert.ok(!respuesta.texto.includes(borrador._id));
  assert.match(respuesta.texto, new RegExp(`<lastmod>${publicada.updatedAt.slice(0, 10)}</lastmod>`));
});
