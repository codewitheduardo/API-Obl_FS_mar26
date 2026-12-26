// Pedir una receta a la IA, con un OpenRouter imitado.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { iniciarApp } from "./ayuda.js";

const RECETA = { titulo: "Revuelto de papas", descripcion: "Una sartén y listo.", tiempoPreparacion: 25, porciones: 2, dificultad: "facil", ingredientes: ["3 papas", "4 huevos"], pasos: ["Dorá las papas.", "Sumá los huevos."] };
const conTexto = (content, model = "modelo/uno:free") => ({ estado: 200, cuerpo: { model, choices: [{ message: { content } }] } });
const conError = (estado, message) => ({ estado, cuerpo: { error: { message } } });

let api, token, imitado, respuestas, recibidos;
before(async () => {
  imitado = http.createServer((req, res) => {
    let cuerpo = "";
    req.on("data", (parte) => { cuerpo += parte; });
    req.on("end", () => {
      recibidos.push(JSON.parse(cuerpo));
      const { estado, cuerpo: salida } = respuestas.shift();
      res.writeHead(estado, { "content-type": "application/json" }).end(JSON.stringify(salida));
    });
  });
  await new Promise((r) => imitado.listen(0, "127.0.0.1", r));
  process.env.OPENROUTER_URL = `http://127.0.0.1:${imitado.address().port}/`;
  process.env.NO_PROXY = "127.0.0.1";
  api = await iniciarApp();
  ({ token } = await api.registrar("lector"));
});
beforeEach(() => {
  process.env.OPENROUTER_API_KEY = "clave-de-prueba";
  recibidos = [];
});
after(async () => {
  imitado.close();
  await api.cerrar();
});
const pedir = (...lista) => {
  respuestas = lista;
  return api.pedir("POST", "/v1/ia/generar", { token, cuerpo: { prompt: "Una receta con papas y huevos para dos personas" } });
};

test("devuelve la receta y pide un JSON sin gastar la respuesta en razonar", async () => {
  const r = await pedir(conTexto(JSON.stringify(RECETA)));
  assert.equal(r.estado, 200);
  assert.deepEqual(JSON.parse(r.datos.data.texto), RECETA);
  assert.equal(r.datos.data.modelo, "modelo/uno:free");
  const [enviado] = recibidos;
  assert.deepEqual(enviado.response_format, { type: "json_object" });
  assert.deepEqual(enviado.reasoning, { effort: "low", exclude: true });
  assert.ok(enviado.max_tokens >= 4000);
});

for (const [caso, mala] of [
  ["vacía", conTexto("")],
  ["sin receta", conTexto("¡Claro! ¿Qué te gustaría cocinar?")],
  ["cortada", conTexto(JSON.stringify(RECETA).slice(0, 90))],
  ["con error del modelo", conError(502, "Provider returned error")],
]) {
  test(`si la primera respuesta llega ${caso}, prueba otra vez`, async () => {
    const r = await pedir(mala, conTexto("```json\n" + JSON.stringify(RECETA) + "\n```"));
    assert.equal(r.estado, 200);
    assert.deepEqual(JSON.parse(r.datos.data.texto), RECETA);
    assert.equal(recibidos.length, 2);
  });
}

test("si falla las dos veces lo dice, sin detalles técnicos", async () => {
  const r = await pedir(conTexto(""), conError(502, "Provider returned error"));
  assert.equal(r.estado, 503);
  assert.equal(r.datos.error, "La IA no pudo armar la receta esta vez. Probá de nuevo en un rato.");
});

test("si se llegó al límite gratuito, lo explica", async () => {
  const r = await pedir(conError(429, "Rate limit exceeded: free-models-per-day"), conError(429, "Rate limit exceeded"));
  assert.equal(r.estado, 503);
  assert.equal(r.datos.error, "La IA llegó a su límite de pedidos gratis. Probá de nuevo más tarde.");
});

test("si la clave falta o no sirve, no insiste y avisa que no está disponible", async () => {
  const rechazada = await pedir(conError(401, "User not found."));
  assert.equal(rechazada.estado, 503);
  assert.equal(rechazada.datos.error, "La IA no está disponible por ahora. El resto de La Mesada funciona normalmente.");
  assert.equal(recibidos.length, 1);

  delete process.env.OPENROUTER_API_KEY;
  const sinClave = await pedir();
  assert.equal(sinClave.datos.error, rechazada.datos.error);
  assert.equal(recibidos.length, 1);
});
