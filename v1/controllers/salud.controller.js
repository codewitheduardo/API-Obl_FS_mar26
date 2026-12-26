import mongoose from "mongoose";
import connectDB from "../config/db.js";

export const consultarSalud = async (req, res) => {
  res.set("Cache-Control", "no-store");

  try {
    await connectDB();
    await mongoose.connection.db.admin().ping();
    return res.status(200).json({ estado: "ok", base: "conectada" });
  } catch (error) {
    console.error("[SALUD] La base no responde:", error.message);
    return res.status(503).json({ estado: "error", base: "sin conexión" });
  }
};
