import rateLimit from "express-rate-limit";

// Viene encendido. Para apagarlo (por ejemplo, en desarrollo): ENABLE_RATE_LIMIT=false
const apagado = () => process.env.ENABLE_RATE_LIMIT === "false";

const crearLimite = (opciones) =>
  rateLimit({
    standardHeaders: true,
    legacyHeaders: false,
    skip: apagado,
    ...opciones,
  });

export const limiteGeneral = crearLimite({
  windowMs: 60 * 1000,
  limit: 120,
  message: { error: "Demasiados pedidos seguidos. Esperá un minuto y probá de nuevo." },
});

// Solo cuentan los intentos fallidos: ingresar bien no gasta cupo.
export const limiteIngreso = crearLimite({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  message: { error: "Demasiados intentos. Esperá 15 minutos y probá de nuevo." },
});
