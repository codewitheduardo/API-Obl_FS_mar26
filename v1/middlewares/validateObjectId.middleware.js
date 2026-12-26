import mongoose from "mongoose";
import { crearError } from "../utils/error.utils.js";

export const validateObjectIdMiddleware = (paramName = "id") => {
  return (req, res, next) => {
    const value = req.params[paramName];

    if (!mongoose.isValidObjectId(value)) {
      return next(crearError("ID inválido", 400));
    }

    next();
  };
};