import { generarTextoIAService } from "../services/ia.service.js";

export const generarTextoIA = async (req, res, next) => {
  try {
    const data = await generarTextoIAService(req.validatedBody.prompt);

    return res.status(200).json({ message: "Texto generado correctamente", data });
  } catch (error) {
    next(error);
  }
};
