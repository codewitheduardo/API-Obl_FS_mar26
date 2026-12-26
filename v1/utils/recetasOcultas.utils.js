// Recetas de prueba que quedaron publicadas y cuyo autor no puede entrar a su cuenta.
// Se tratan como borradores: solo las ve quien las escribió. La base no se toca:
// para volver a mostrarlas alcanza con sacarlas de esta lista.
export const RECETAS_OCULTAS = new Set([
  "6a332f4f16b6a6edf42a22a6", // Pastel de carne con crema y nuez moscada
  "6a332e90af89a0566dbefd58", // wretyu
  "6a332e53af89a0566dbefd56", // Rollitos de jamón rellenos de huevo
  "6a332c40863db955363d7b25", // Focaccia de tomate cherry
  "6a331282f15d5bf7c14f72ca", // Huevo frito
]);

export const estaOculta = (receta) => RECETAS_OCULTAS.has(String(receta._id));
