import connectDB from "../config/db.js";
import { crearErrorBaseCaida } from "../utils/errorBase.utils.js";

export const conexionBaseMiddleware = async (req, res, next) => {
  try {
    await connectDB();
  } catch (error) {
    console.error("[BD] No se pudo conectar:", error.message);
    throw crearErrorBaseCaida();
  }

  next();
};
