import { crearError } from "../utils/error.utils.js";
import { crearErrorBaseCaida, esErrorDeConexion } from "../utils/errorBase.utils.js";

const traducirError = (error) => {
  if (error?.esParaMostrar) return error;

  if (esErrorDeConexion(error)) return crearErrorBaseCaida();

  if (error?.type === "entity.too.large") {
    return crearError("El contenido enviado es demasiado grande.", 413);
  }

  if (error?.type === "entity.parse.failed") {
    return crearError("El pedido no tiene un formato válido.", 400);
  }

  if (error?.name === "MulterError") {
    return crearError("No pudimos leer el archivo. Revisalo y probá de nuevo.", 400);
  }

  if (error?.isAxiosError) {
    return crearError("El servicio externo no respondió. Probá de nuevo en unos minutos.", 502);
  }

  return crearError("Algo falló de nuestro lado. Probá de nuevo en unos minutos.", 500);
};

export const errorMiddleware = (error, req, res, next) => {
  if (res.headersSent) return next(error);

  const visible = traducirError(error);

  // El detalle queda en los registros del servidor, no en la respuesta.
  if (visible !== error) {
    console.error(`[ERROR] ${req.method} ${req.path}:`, error?.stack || error);
  }

  return res.status(visible.status).json({ error: visible.message });
};
