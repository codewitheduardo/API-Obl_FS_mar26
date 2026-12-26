import jwt from "jsonwebtoken";

// Para rutas de lectura pública: reconoce a quien tiene sesión, sin exigirla.
// Con un token vencido o inválido se sigue como visitante.
export const identificarMiddleware = (req, res, next) => {
  const token = req.headers["authorization"]?.split(" ")[1];
  if (!token) return next();

  jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
    if (!err) req.user = decoded;
    next();
  });
};

export const autorizationMiddleware = (req, res, next) => {
  const authHeader = req.headers["authorization"];

  if (!authHeader)
    return res.status(401).json({ message: "No hay header de autorización" });

  const token = authHeader.split(" ")[1];
  if (!token) return res.status(401).json({ message: "No hay token" });

  jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
    if (err) return res.status(403).json({ message: "Token inválido" });

    req.user = decoded;
    next();
  });
};
