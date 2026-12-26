import { OAuth2Client } from "google-auth-library";
import { crearError } from "../utils/error.utils.js";

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

export const verifyGoogleTokenService = async (idToken) => {
  let ticket;

  try {
    ticket = await client.verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
  } catch (error) {
    console.error("[GOOGLE] No se pudo verificar el token:", error.message);
    throw crearError("No pudimos verificar tu cuenta de Google. Probá de nuevo.", 401);
  }

  const payload = ticket.getPayload();

  return {
    googleId: payload.sub,
    nombre: payload.name,
    email: payload.email,
    foto: payload.picture,
    emailVerificado: payload.email_verified,
  };
};