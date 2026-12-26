import mongoose from "mongoose";

const CONECTADA = 1;
const ESPERA_MAXIMA_MS = 5000;

// Se guarda la promesa, no solo la conexión: así los pedidos que llegan juntos
// comparten un único intento, y la función serverless reutiliza la conexión.
let conexionEnCurso = null;

const obtenerUri = () =>
  process.env.NODE_ENV === "development"
    ? process.env.MONGO_URI_DEV
    : process.env.MONGO_URI;

const conectar = async () => {
  const uri = obtenerUri();

  if (!uri) {
    throw new Error("No se encontró la URI de conexión a MongoDB");
  }

  // Si la conexión anterior se cortó, se cierra antes de abrir otra.
  if (mongoose.connection.readyState !== 0 || mongoose.connection.client) {
    await mongoose.disconnect();
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: ESPERA_MAXIMA_MS });
};

const connectDB = async () => {
  if (mongoose.connection.readyState === CONECTADA) return;

  conexionEnCurso ??= conectar().finally(() => {
    conexionEnCurso = null;
  });

  await conexionEnCurso;
};

export default connectDB;
