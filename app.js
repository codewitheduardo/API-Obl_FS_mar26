import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import { limiteGeneral } from "./v1/middlewares/limite.middleware.js";
import { notFoundMiddleware } from "./v1/middlewares/notFound.middleware.js";
import { errorMiddleware } from "./v1/middlewares/error.middleware.js";
import v1Router from "./v1/index.js";

dotenv.config();

const app = express();

// Confía en el proxy para obtener la IP real del cliente
app.set("trust proxy", 1);

app.use(cors());
app.use(limiteGeneral);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/", (req, res) => {
  res.send("Bienvenido a la API de La Mesada");
});

app.use("/v1", v1Router);

app.use(notFoundMiddleware);
app.use(errorMiddleware);

export default app;