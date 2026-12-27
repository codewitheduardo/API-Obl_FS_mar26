import axios from "axios";
import { crearError } from "../utils/error.utils.js";

// La API tiene 60 segundos para responder: los intentos se reparten ese tiempo.
const ESPERA_TOTAL = 55000;
const ESPERA_POR_INTENTO = 18000;
const ESPERA_MINIMA = 5000;

// Gratuitos y medidos con pedidos reales: contestan en pocos segundos si no razonan.
// Si uno está saturado, OpenRouter sigue con el próximo.
// No sumar modelos que exijan razonar: contestan 400 y cortan la cadena.
const MODELOS_OPENROUTER = [
  "nvidia/nemotron-3.5-super-vl:free",
  "particle-ai/particle-1:free", // escribe bien, pero suele estar saturado
  "nvidia/nemotron-3.5-lightning:free", // casi siempre libre, pero erra más las cantidades
];
const AL_AZAR = "openrouter/free"; // puede tocar un modelo lento o que no sirva para recetas: queda para el final

const INSTRUCCIONES = `Sos un asistente de cocina. Respondé SIEMPRE en español con un JSON válido y nada más, sin texto extra, sin bloques markdown.
Escribí en español rioplatense, con voseo en todos los pasos (cortá, agregá, serví).
Cada ingrediente lleva su cantidad para las porciones pedidas. Los pasos dicen el tiempo de cocción y cómo darse cuenta de que está listo.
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
// Razonar demora y se descuenta de la respuesta: por eso se apaga o se pide poco.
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
        { model: AL_AZAR, reasoning: { effort: "low", exclude: true } },
      ];
    },
    opciones: {
      response_format: { type: "json_object" },
      reasoning: { enabled: false },
      max_tokens: 4000,
    },
  },
];

const cabeceras = (servicio) => ({ Authorization: `Bearer ${servicio.clave()}` });
const esClaveRechazada = (estado) => [401, 402, 403].includes(estado);
const esCupoDiario = (estado, detalle) => estado === 429 && /per[- ]day|daily/i.test(detalle);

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
      ...servicio.opciones,
      ...modelo,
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
  const agotados = new Set(); // servicios con los que insistir no cambia nada
  const estados = [];
  let sinCupo = false;

  for (const intento of intentos) {
    const { nombre } = intento.servicio;
    const queda = limite - Date.now();
    if (queda < ESPERA_MINIMA) break;
    if (agotados.has(nombre)) continue;

    try {
      return await consultar(intento, prompt, Math.min(queda, ESPERA_POR_INTENTO));
    } catch (error) {
      const estado = error.response?.status;
      const detalle = error.response?.data?.error?.message ?? error.message;
      const esElCupo = esCupoDiario(estado, detalle);
      estados.push(estado);
      sinCupo ||= esElCupo;
      if (esElCupo || esClaveRechazada(estado)) agotados.add(nombre);
      console.error(`[IA] ${nombre}, estado ${estado ?? "sin respuesta"}:`, detalle);
    }
  }

  if (sinCupo) throw crearError("La IA llegó a su límite de pedidos gratis por hoy. Probá de nuevo mañana.", 503);
  if (estados.includes(429)) throw crearError("La IA tiene muchos pedidos en este momento. Probá de nuevo en un minuto.", 503);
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
