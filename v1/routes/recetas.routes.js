import express from "express";
import {
  autorizationMiddleware,
  identificarMiddleware,
} from "../middlewares/auth.middleware.js";
import { roleMiddleware } from "../middlewares/role.middleware.js";
import { validateBodyMiddleware } from "../middlewares/validateBody.middleware.js";
import { validateObjectIdMiddleware } from "../middlewares/validateObjectId.middleware.js";
import { upload } from "../middlewares/upload.middleware.js";
import {
  recetaSchema,
  updateRecetaSchema,
} from "../validators/recetas.validators.js";
import {
  obtenerRecetas,
  obtenerMisRecetas,
  crearReceta,
  obtenerRecetaPorId,
  editarReceta,
  eliminarReceta,
} from "../controllers/recetas.controller.js";
import comentariosRouter from "./comentarios.routes.js";

const router = express.Router({ mergeParams: true });

// lectura pública
router.get("/", obtenerRecetas);

// solo con sesión
router.get("/mis-recetas", autorizationMiddleware, obtenerMisRecetas);

router.use(
  "/:recetaId/comentarios",
  validateObjectIdMiddleware("recetaId"),
  comentariosRouter
);

// lectura pública; el autor además ve sus borradores
router.get("/:id", validateObjectIdMiddleware("id"), identificarMiddleware, obtenerRecetaPorId);

// protegidas para chefs
router.use(autorizationMiddleware, roleMiddleware("chef"));

router.post(
  "/",
  upload.single("imagen"),
  validateBodyMiddleware(recetaSchema),
  crearReceta,
);

router.put(
  "/:id",
  validateObjectIdMiddleware("id"),
  upload.single("imagen"),
  validateBodyMiddleware(updateRecetaSchema),
  editarReceta,
);

router.delete("/:id", validateObjectIdMiddleware("id"), eliminarReceta);

export default router;