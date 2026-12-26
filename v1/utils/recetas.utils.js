import mongoose from "mongoose";
import { crearError } from "./error.utils.js";

// Lo que escribe la persona se busca como texto, nunca como expresión regular.
const contiene = (texto) => ({
  $regex: String(texto).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  $options: "i",
});

export const construirFiltrosRecetas = (query) => {
  const filtros = {};

  if (query.categoriaId) {
    if (!mongoose.isValidObjectId(query.categoriaId)) {
      throw crearError("La categoría elegida no es válida", 400);
    }
    filtros.categoriaId = String(query.categoriaId);
  }

  if (query.dificultad) {
    filtros.dificultad = String(query.dificultad);
  }

  if (query.titulo) {
    filtros.titulo = contiene(query.titulo);
  }

  if (Number(query.tiempoPreparacion)) {
    filtros.tiempoPreparacion = Number(query.tiempoPreparacion);
  }

  if (query.ingrediente) {
    filtros.ingredientes = contiene(query.ingrediente);
  }

  return filtros;
};
