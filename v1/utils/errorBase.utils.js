import { crearError } from "./error.utils.js";

const ERRORES_DE_CONEXION = new Set([
  "MongooseServerSelectionError",
  "MongoServerSelectionError",
  "MongoNetworkError",
  "MongoNetworkTimeoutError",
  "MongoNotConnectedError",
  "MongoTopologyClosedError",
  "MongoPoolClearedError",
]);

export const esErrorDeConexion = (error) =>
  ERRORES_DE_CONEXION.has(error?.name) ||
  /buffering timed out/.test(error?.message || "");

export const crearErrorBaseCaida = () =>
  crearError(
    "No pudimos conectarnos con la base de datos. Probá de nuevo en unos minutos.",
    503,
  );
