// Los errores creados acá tienen un mensaje pensado para mostrarle a la persona.
// Cualquier otro error se considera interno y su detalle nunca sale de la API.
export const crearError = (message, statusCode) => {
  const error = new Error(message);
  error.status = statusCode;
  error.esParaMostrar = true;
  return error;
};
