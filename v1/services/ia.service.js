import axios from "axios";
import { crearError } from "../utils/error.utils.js";

// La API tiene 60 segundos para responder: los intentos se reparten ese tiempo.
const ESPERA_TOTAL = 55000;
const ESPERA_POR_INTENTO = 25000;
const ESPERA_MINIMA = 5000;

// Gratuitos, capaces de responder en JSON y estables. Si uno da error, OpenRouter sigue con el próximo.
const MODELOS_OPENROUTER = ["google/gemma-4-31b-it:free", "z-ai/glm-5.3:free", "particle-ai/particle-1:free"];
const AL_AZAR = "openrouter/free"; // también elige modelos que no sirven para recetas: queda para el final

const INSTRUCCIONES = `Sos un asistente de cocina. Respondé SIEMPRE en español con un JSON válido y nada más, sin texto extra, sin bloques markdown.
El JSON debe tener exactamente esta estructura:
{
  "titulo": "string",
  "descripcion": "string",
  "tiempoPreparacion": number,
  "porciones": number,
  "dificultad": "facil" | "media" | "dificil",
  "ingredientes": ["string"],
  "pasos": ["string"]
}`;

const propiedades = {
  titulo: { type: "string" },
  descripcion: { type: "string" },
  tiempoPreparacion: { type: "integer" },
  porciones: { type: "integer" },
  dificultad: { type: "string", enum: ["facil", "media", "dificil"] },
  ingredientes: { type: "array", items: { type: "string" } },
  pasos: { type: "array", items: { type: "string" } },
};

// Servicios gratuitos, en orden de preferencia. Se usan los que tengan su clave cargada.
// Lo que el modelo razona se descuenta de la respuesta: por eso se le pide poco.
const SERVICIOS = [
  {
    nombre: "groq",
    clave: () => process.env.GROQ_API_KEY,
    url: () => process.env.GROQ_URL || "https://api.groq.com/openai/v1/chat/completions",
    rutaEstado: "/models",
    modelos: () => [{ model: process.env.GROQ_MODEL || "openai/gpt-oss-120b" }],
    opciones: {
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "receta",
          strict: true,
          schema: { type: "object", properties: propiedades, required: Object.keys(propiedades), additionalProperties: false },
        },
      },
      reasoning_effort: "low",
      include_reasoning: false,
      max_completion_tokens: 4000,
    },
  },
  {
    nombre: "openrouter",
    clave: () => process.env.OPENROUTER_API_KEY,
    url: () => process.env.OPENROUTER_URL || "https://openrouter.ai/api/v1/chat/completions",
    rutaEstado: "/key",
    modelos: () => {
      const [primero, ...resto] = MODELOS_OPENROUTER;
      const elegido = process.env.OPENROUTER_MODEL;
      return [
        ...(elegido && elegido !== AL_AZAR ? [{ model: elegido }] : []),
        { model: primero, models: MODELOS_OPENROUTER },
        { model: resto[0], models: [...resto, primero] },
        { model: AL_AZAR },
      ];
    },
    opciones: {
      response_format: { type: "json_object" },
      reasoning: { effort: "low", exclude: true },
      max_tokens: 4000,
    },
  },
];

const cabeceras = (servicio) => ({ Authorization: `Bearer ${servicio.clave()}` });
const esClaveRechazada = (estado) => [401, 402, 403].includes(estado);

// Algunos modelos rodean el JSON con texto o marcas. Devuelve la receta sola, o null si no sirve.
const extraerReceta = (texto) => {
  try {
    const receta = JSON.parse(texto?.match(/\{[\s\S]*\}/)?.[0] ?? "null");
    return receta?.titulo && receta.ingredientes?.length && receta.pasos?.length ? receta : null;
  } catch {
    return null;
  }
};

const consultar = async ({ servicio, modelo }, prompt, espera) => {
  const { data } = await axios.post(
    servicio.url(),
    {
      ...modelo,
      ...servicio.opciones,
      messages: [
        { role: "system", content: INSTRUCCIONES },
        { role: "user", content: prompt },
      ],
      temperature: 0.7,
    },
    { headers: cabeceras(servicio), timeout: espera },
  );

  const eleccion = data?.choices?.[0];
  const receta = extraerReceta(eleccion?.message?.content);
  if (!receta) {
    throw new Error(`${data?.model ?? "modelo desconocido"} no devolvió una receta (fin: ${eleccion?.finish_reason ?? data?.error?.message ?? "sin dato"})`);
  }

  return { texto: JSON.stringify(receta), modelo: data.model, proveedor: servicio.nombre };
};

export const generarTextoIAService = async (prompt) => {
  const intentos = SERVICIOS.filter((servicio) => servicio.clave())
    .flatMap((servicio) => servicio.modelos().map((modelo) => ({ servicio, modelo })));
  if (!intentos.length) console.error("[IA] No hay ninguna clave cargada");

  const limite = Date.now() + ESPERA_TOTAL;
  const rechazados = new Set();
  const estados = [];

  for (const intento of intentos) {
    const { nombre } = intento.servicio;
    const queda = limite - Date.now();
    if (queda < ESPERA_MINIMA) break;
    if (rechazados.has(nombre)) continue; // insistir con una clave rechazada no cambia nada

    try {
      return await consultar(intento, prompt, Math.min(queda, ESPERA_POR_INTENTO));
    } catch (error) {
      const estado = error.response?.status;
      estados.push(estado);
      if (esClaveRechazada(estado)) rechazados.add(nombre);
      console.error(`[IA] ${nombre}, estado ${estado ?? "sin respuesta"}:`, error.response?.data?.error?.message ?? error.message);
    }
  }

  if (estados.includes(429)) throw crearError("La IA llegó a su límite de pedidos gratis. Probá de nuevo más tarde.", 503);
  if (estados.every(esClaveRechazada)) {
    throw crearError("La IA no está disponible por ahora. El resto de La Mesada funciona normalmente.", 503);
  }
  throw crearError("La IA no pudo armar la receta esta vez. Probá de nuevo en un rato.", 503);
};

const consultarEstado = async (servicio) => {
  if (!servicio.clave()) return "sin clave";
  try {
    const { data } = await axios.get(servicio.url().replace("/chat/completions", servicio.rutaEstado), {
      headers: cabeceras(servicio),
      timeout: 8000,
    });
    return data?.data?.free_model_daily_requests?.remaining === 0 ? "sin cupo por hoy" : "lista";
  } catch (error) {
    const estado = error.response?.status;
    if (estado === 429) return "sin cupo por hoy";
    return esClaveRechazada(estado) ? "clave rechazada" : "sin respuesta";
  }
};

// Para saber qué pasa sin gastar pedidos ni mirar los registros. Nunca muestra las claves.
export const estadoIAService = async () =>
  Object.fromEntries(await Promise.all(SERVICIOS.map(async (servicio) => [servicio.nombre, await consultarEstado(servicio)])));
