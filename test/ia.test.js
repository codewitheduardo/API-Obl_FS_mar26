// Pedir una receta a la IA, con los servicios imitados.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { iniciarApp } from "./ayuda.js";

const RECETA = { titulo: "Revuelto de papas", descripcion: "Una sartén y listo.", tiempoPreparacion: 25, porciones: 2, dificultad: "facil", ingredientes: ["3 papas", "4 huevos"], pasos: ["Dorá las papas.", "Sumá los huevos."] };
const conTexto = (content, model = "modelo/uno:free") => ({ estado: 200, cuerpo: { model, choices: [{ message: { content } }] } });
const conError = (estado, message) => ({ estado, cuerpo: { error: { message } } });
const NO_DISPONIBLE = "La IA no está disponible por ahora. El resto de La Mesada funciona normalmente.";

let api, token, imitado, respuestas, recibidos;
before(async () => {
  imitado = http.createServer((req, res) => {
    let cuerpo = "";
    req.on("data", (parte) => { cuerpo += parte; });
    req.on("end", () => {
      recibidos.push({ ruta: req.url, clave: req.headers.authorization, ...(cuerpo && JSON.parse(cuerpo)) });
      // Las consultas de estado salen juntas: se contestan por servicio, no por orden de llegada.
      const { estado, cuerpo: salida } = respuestas.length > 1 && req.method === "GET" ? respuestas[req.url.startsWith("/groq") ? 0 : 1] : respuestas.shift();
      res.writeHead(estado, { "content-type": "application/json" }).end(JSON.stringify(salida));
    });
  });
  await new Promise((r) => imitado.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${imitado.address().port}`;
  process.env.GROQ_URL = `${base}/groq/chat/completions`;
  process.env.OPENROUTER_URL = `${base}/openrouter/chat/completions`;
  process.env.NO_PROXY = "127.0.0.1";
  api = await iniciarApp();
  ({ token } = await api.registrar("lector"));
});
beforeEach(() => {
  process.env.OPENROUTER_API_KEY = "clave-openrouter";
  delete process.env.GROQ_API_KEY;
  delete process.env.OPENROUTER_MODEL;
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
const consultarEstado = (...lista) => {
  respuestas = lista;
  return api.pedir("GET", "/v1/salud/ia");
};

test("con OpenRouter pide un JSON y que no razone, para que conteste rápido", async () => {
  const r = await pedir(conTexto(JSON.stringify(RECETA)));
  assert.equal(r.estado, 200);
  assert.deepEqual(JSON.parse(r.datos.data.texto), RECETA);
  assert.equal(r.datos.data.modelo, "modelo/uno:free");
  assert.equal(r.datos.data.proveedor, "openrouter");
  const [enviado] = recibidos;
  assert.deepEqual(enviado.response_format, { type: "json_object" });
  assert.deepEqual(enviado.reasoning, { enabled: false });
  assert.ok(enviado.max_tokens >= 4000);
});

test("si hay clave de Groq la usa primero y le exige la forma de la receta", async () => {
  process.env.GROQ_API_KEY = "clave-groq";
  const r = await pedir(conTexto(JSON.stringify(RECETA), "openai/gpt-oss-120b"));
  assert.equal(r.datos.data.proveedor, "groq");
  const [enviado] = recibidos;
  assert.equal(enviado.ruta, "/groq/chat/completions");
  assert.equal(enviado.clave, "Bearer clave-groq");
  assert.equal(enviado.model, "openai/gpt-oss-120b");
  assert.equal(enviado.reasoning_effort, "low");
  assert.equal(enviado.include_reasoning, false);
  assert.equal(enviado.reasoning, undefined);
  const { strict, schema } = enviado.response_format.json_schema;
  assert.equal(strict, true);
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.required, Object.keys(RECETA));
});

for (const [caso, mala] of [
  ["llegó a su límite", conError(429, "Rate limit reached")],
  ["rechaza la clave", conError(401, "Invalid API Key")],
  ["no contesta una receta", conTexto("")],
]) {
  test(`si Groq ${caso}, sigue con OpenRouter`, async () => {
    process.env.GROQ_API_KEY = "clave-groq";
    const r = await pedir(mala, conTexto(JSON.stringify(RECETA)));
    assert.equal(r.datos.data.proveedor, "openrouter");
    assert.deepEqual(recibidos.map(({ clave }) => clave), ["Bearer clave-groq", "Bearer clave-openrouter"]);
  });
}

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

test("elige modelos conocidos, cambia el orden al reintentar y deja el azar para el final", async () => {
  await pedir(conTexto(""), conTexto(""), conTexto(JSON.stringify(RECETA)));
  const [primero, segundo, ultimo] = recibidos;
  assert.equal(primero.models.length, 3);
  assert.ok(primero.models.every((modelo) => modelo.endsWith(":free")), "ninguno se cobra");
  assert.notEqual(segundo.models[0], primero.models[0]);
  assert.deepEqual([...segundo.models].sort(), [...primero.models].sort());
  assert.equal(primero.model, primero.models[0]);
  assert.equal(segundo.model, segundo.models[0]);
  assert.equal(ultimo.model, "openrouter/free");
  assert.equal(ultimo.models, undefined);
  assert.deepEqual(ultimo.reasoning, { effort: "low", exclude: true }, "al azar puede tocar un modelo que solo sabe razonar");
});

test("OPENROUTER_MODEL se prueba primero, salvo que sea la elección al azar", async () => {
  process.env.OPENROUTER_MODEL = "openrouter/free";
  await pedir(conTexto(JSON.stringify(RECETA)));
  assert.ok(recibidos[0].models);

  process.env.OPENROUTER_MODEL = "otro/modelo:free";
  await pedir(conTexto(JSON.stringify(RECETA)));
  assert.equal(recibidos[1].model, "otro/modelo:free");
});

test("si fallan todos los intentos lo dice, sin detalles técnicos", async () => {
  const r = await pedir(conTexto(""), conError(502, "Provider returned error"), conTexto(""));
  assert.equal(r.estado, 503);
  assert.equal(r.datos.error, "La IA no pudo armar la receta esta vez. Probá de nuevo en un rato.");
});

test("si los modelos están saturados pide esperar un minuto, aunque la otra clave no sirva", async () => {
  process.env.GROQ_API_KEY = "clave-groq";
  const r = await pedir(conError(429, "Provider returned error"), conError(401, "User not found."));
  assert.equal(r.estado, 503);
  assert.equal(r.datos.error, "La IA tiene muchos pedidos en este momento. Probá de nuevo en un minuto.");
});

test("si se terminó el cupo del día lo dice y no insiste", async () => {
  const r = await pedir(conError(429, "Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day"));
  assert.equal(r.estado, 503);
  assert.equal(r.datos.error, "La IA llegó a su límite de pedidos gratis por hoy. Probá de nuevo mañana.");
  assert.equal(recibidos.length, 1);
});

test("si la clave falta o no sirve, no insiste y avisa que no está disponible", async () => {
  const rechazada = await pedir(conError(401, "User not found."));
  assert.equal(rechazada.estado, 503);
  assert.equal(rechazada.datos.error, NO_DISPONIBLE);
  assert.equal(recibidos.length, 1);

  delete process.env.OPENROUTER_API_KEY;
  const sinClave = await pedir();
  assert.equal(sinClave.datos.error, NO_DISPONIBLE);
  assert.equal(recibidos.length, 1);
});

test("el estado de la IA se consulta sin sesión, sin gastar pedidos ni mostrar claves", async () => {
  process.env.GROQ_API_KEY = "clave-groq";
  const r = await consultarEstado(
    { estado: 200, cuerpo: { data: [{ id: "openai/gpt-oss-120b" }] } },
    { estado: 200, cuerpo: { data: { label: "sk-or-v1-abc", free_model_daily_requests: { used: 50, limit: 50, remaining: 0 } } } },
  );
  assert.equal(r.estado, 200);
  assert.deepEqual(r.datos, { groq: "lista", openrouter: "sin cupo por hoy" });
  assert.deepEqual(recibidos.map(({ ruta }) => ruta).sort(), ["/groq/models", "/openrouter/key"]);
});

test("el estado distingue una clave que falta de una rechazada", async () => {
  const r = await consultarEstado(conError(401, "User not found."));
  assert.deepEqual(r.datos, { groq: "sin clave", openrouter: "clave rechazada" });
});
