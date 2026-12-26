import express from "express";
import authRouter from "./routes/auth.routes.js";
import usuariosRouter from "./routes/usuarios.routes.js";
import recetasRouter from "./routes/recetas.routes.js";
import categoriasRouter from "./routes/categorias.routes.js";
import recetasExternasRouter from "./routes/recetasExternas.routes.js";
import favoritosRouter from "./routes/favoritos.routes.js";
import uploadsRouter from "./routes/uploads.routes.js";
import iaRoutes from "./routes/ia.routes.js";
import { consultarSalud } from "./controllers/salud.controller.js";
import { obtenerSitemap } from "./controllers/sitemap.controller.js";
import { consultarEstadoIA } from "./controllers/ia.controller.js";
import { autorizationMiddleware } from "./middlewares/auth.middleware.js";
import { conexionBaseMiddleware } from "./middlewares/conexionBase.middleware.js";
import { limiteIngreso } from "./middlewares/limite.middleware.js";

const router = express.Router();

//rutas desprotegidas
router.get("/salud", consultarSalud);
router.get("/salud/ia", consultarEstadoIA);
router.get("/sitemap.xml", conexionBaseMiddleware, obtenerSitemap);
router.use("/auth", limiteIngreso, conexionBaseMiddleware, authRouter);

// lectura pública: cada una de estas rutas pide sesión para escribir
router.use("/categorias", conexionBaseMiddleware, categoriasRouter);
router.use("/recetas", conexionBaseMiddleware, recetasRouter);

router.use(autorizationMiddleware);

//rutas protegidas
router.use("/usuarios", conexionBaseMiddleware, usuariosRouter);
router.use("/recetas-externas", recetasExternasRouter);
router.use("/favoritos", conexionBaseMiddleware, favoritosRouter);
router.use("/uploads", uploadsRouter);
router.use("/ia", iaRoutes);

export default router;
