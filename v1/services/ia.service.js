import axios from "axios";
import { crearError } from "../utils/error.utils.js";

const INTENTOS = 2;
const ESPERA = 25000; // dos intentos entran en los 65 segundos que espera la web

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

const NO_DISPONIBLE = "La IA no está disponible por ahora. El resto de La Mesada funciona normalmente.";

// Algunos modelos rodean el JSON con texto o marcas. Devuelve la receta sola, o null si no sirve.
const extraerReceta = (texto) => {
  try {
    const receta = JSON.parse(texto?.match(/\{[\s\S]*\}/)?.[0] ?? "null");
    return receta?.titulo && receta.ingredientes?.length && receta.pasos?.length ? receta : null;
  } catch {
    return null;
  }
};

const consultar = async (prompt) => {
  const { data } = await axios.post(
    process.env.OPENROUTER_URL || "https://openrouter.ai/api/v1/chat/completions",
    {
      model: process.env.OPENROUTER_MODEL || "openrouter/free",
      messages: [
        { role: "system", content: INSTRUCCIONES },
        { role: "user", content: prompt },
      ],
      response_format: { type: "json_object" },
      // Lo que el modelo razona se descuenta de max_tokens: sin límite, puede no quedar lugar para la receta.
      reasoning: { effort: "low", exclude: true },
      temperature: 0.7,
      max_tokens: 4000,
    },
    {
      headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` },
      timeout: ESPERA,
    },
  );

  const eleccion = data?.choices?.[0];
  const receta = extraerReceta(eleccion?.message?.content);
  if (!receta) {
    throw new Error(`${data?.model ?? "modelo desconocido"} no devolvió una receta (fin: ${eleccion?.finish_reason ?? data?.error?.message ?? "sin dato"})`);
  }

  return { texto: JSON.stringify(receta), modelo: data.model, proveedor: "openrouter" };
};

export const generarTextoIAService = async (prompt) => {
  if (!process.env.OPENROUTER_API_KEY) {
    console.error("[IA] Falta OPENROUTER_API_KEY");
    throw crearError(NO_DISPONIBLE, 503);
  }

  let estado;
  for (let intento = 1; intento <= INTENTOS; intento += 1) {
    try {
      return await consultar(prompt);
    } catch (error) {
      estado = error.response?.status;
      console.error(`[IA] Intento ${intento}, estado ${estado ?? "sin respuesta"}:`, error.response?.data?.error?.message ?? error.message);
      // Clave rechazada o cuenta sin saldo: insistir no cambia nada.
      if ([401, 402, 403].includes(estado)) throw crearError(NO_DISPONIBLE, 503);
    }
  }

  throw crearError(
    estado === 429
      ? "La IA llegó a su límite de pedidos gratis. Probá de nuevo más tarde."
      : "La IA no pudo armar la receta esta vez. Probá de nuevo en un rato.",
    503,
  );
};
