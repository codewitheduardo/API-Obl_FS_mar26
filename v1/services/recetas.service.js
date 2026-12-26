import Receta from "../models/receta.model.js";
import Usuario from "../models/usuario.model.js";
import Categoria from "../models/categoria.model.js";
import cloudinary from "../config/cloudinary.config.js";
import { crearError } from "../utils/error.utils.js";
import { obtenerPaginacion } from "../utils/pagination.utils.js";
import { construirFiltrosRecetas } from "../utils/recetas.utils.js";
import { uploadBufferToCloudinary } from "../utils/uploadToCloudinary.utils.js";
import { estaOculta, RECETAS_OCULTAS } from "../utils/recetasOcultas.utils.js";

// Si Cloudinary falla, la receta ya quedó guardada o borrada: solo se registra.
const borrarImagen = async (publicId) => {
  if (!publicId) return;

  try {
    await cloudinary.uploader.destroy(publicId);
  } catch (error) {
    console.error("[CLOUDINARY] No se pudo borrar la imagen:", publicId, error?.message);
  }
};

const filtroVisibles = () => ({ estado: "publicada", _id: { $nin: [...RECETAS_OCULTAS] } });

export const obtenerRecetasDelMapaService = () =>
  Receta.find(filtroVisibles()).select("updatedAt").sort({ createdAt: -1 }).limit(5000).lean();

export const obtenerRecetasService = async (query) => {
  const { page, limit, skip } = obtenerPaginacion(query);

  const filtros = {
    ...construirFiltrosRecetas(query),
    ...filtroVisibles(),
  };

  const total = await Receta.countDocuments(filtros);

  const recetas = await Receta.find(filtros)
    .populate("categoriaId", "nombre")
    .populate("usuarioId", "nombre")
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);

  return {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    results: recetas,
  };
};

export const obtenerMisRecetasService = async (usuarioId, query) => {
  const { page, limit, skip } = obtenerPaginacion(query);

  const filtros = {
    ...construirFiltrosRecetas(query),
    usuarioId,
  };

  const total = await Receta.countDocuments(filtros);

  const recetas = await Receta.find(filtros)
    .populate("categoriaId", "nombre")
    .populate("usuarioId", "nombre")
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);

  return {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    results: recetas,
  };
};

export const obtenerRecetaPorIdService = async (id, usuarioId = null) => {
  const receta = await Receta.findById(id)
    .populate("categoriaId", "nombre")
    .populate("usuarioId", "nombre");

  if (!receta) {
    throw crearError("Receta no encontrada", 404);
  }

  if (receta.estado === "publicada" && !estaOculta(receta)) {
    return receta;
  }

  if (!usuarioId) {
    throw crearError("No autorizado para ver esta receta", 403);
  }

  if (receta.usuarioId._id.toString() !== usuarioId) {
    throw crearError("No autorizado para ver esta receta", 403);
  }

  return receta;
};

export const crearRecetaService = async (data, usuarioId, file) => {
  const usuario = await Usuario.findById(usuarioId);

  if (!usuario) {
    throw crearError("Usuario no encontrado", 404);
  }

  if (usuario.rol !== "chef") {
    throw crearError("Solo los chefs pueden crear recetas", 403);
  }

  if (usuario.plan === "plus") {
    const cantidadRecetas = await Receta.countDocuments({ usuarioId });

    if (cantidadRecetas >= 4) {
      throw crearError("El plan plus permite crear hasta 4 recetas", 403);
    }
  }

  const categoria = await Categoria.findById(data.categoriaId);

  if (!categoria) {
    throw crearError("Categoría no encontrada", 404);
  }

  let imagenUrl = "";
  let imagenPublicId = "";

  if (file) {
    const resultadoCloudinary = await uploadBufferToCloudinary(
      cloudinary,
      file.buffer,
      {
        folder: "recetas",
        resource_type: "auto",
      },
    );

    imagenUrl = resultadoCloudinary.secure_url;
    imagenPublicId = resultadoCloudinary.public_id;
  }

  const receta = await Receta.create({
    titulo: data.titulo,
    descripcion: data.descripcion,
    ingredientes: data.ingredientes,
    pasos: data.pasos,
    tiempoPreparacion: data.tiempoPreparacion,
    porciones: data.porciones,
    dificultad: data.dificultad,
    categoriaId: data.categoriaId,
    estado: data.estado,
    imagenUrl,
    imagenPublicId,
    usuarioId,
  });

  return receta;
};

export const editarRecetaService = async (id, data, usuarioId, file) => {
  const receta = await Receta.findOne({ _id: id, usuarioId });

  if (!receta) {
    throw crearError("Receta no encontrada", 404);
  }

  const publicIdAnterior = receta.imagenPublicId;

  if (file) {
    const resultadoCloudinary = await uploadBufferToCloudinary(
      cloudinary,
      file.buffer,
      {
        folder: "recetas",
        resource_type: "auto",
      },
    );

    receta.imagenUrl = resultadoCloudinary.secure_url;
    receta.imagenPublicId = resultadoCloudinary.public_id;
  }

  receta.titulo = data.titulo ?? receta.titulo;
  receta.descripcion = data.descripcion ?? receta.descripcion;
  receta.ingredientes = data.ingredientes ?? receta.ingredientes;
  receta.pasos = data.pasos ?? receta.pasos;
  receta.tiempoPreparacion = data.tiempoPreparacion ?? receta.tiempoPreparacion;
  receta.porciones = data.porciones ?? receta.porciones;
  receta.dificultad = data.dificultad ?? receta.dificultad;
  receta.estado = data.estado ?? receta.estado;
  receta.categoriaId = data.categoriaId ?? receta.categoriaId;

  await receta.save();

  if (file) await borrarImagen(publicIdAnterior);

  return receta;
};

export const eliminarRecetaService = async (id, usuarioId) => {
  const receta = await Receta.findOne({ _id: id, usuarioId });

  if (!receta) {
    throw crearError("Receta no encontrada", 404);
  }

  await receta.deleteOne();
  await borrarImagen(receta.imagenPublicId);

  return {
    message: "Receta eliminada correctamente",
  };
};
