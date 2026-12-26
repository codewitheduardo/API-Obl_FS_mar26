import { obtenerRecetasDelMapaService } from "../services/recetas.service.js";

const SITIO = "https://lamesada.vercel.app";

// La web lo entrega en /sitemap.xml. Se arma con lo que hay publicado, así no hay que mantenerlo a mano.
export const obtenerSitemap = async (req, res, next) => {
  try {
    const recetas = await obtenerRecetasDelMapaService();
    const paginas = [
      `<url><loc>${SITIO}/</loc></url>`,
      `<url><loc>${SITIO}/recetas</loc></url>`,
      ...recetas.map(({ _id, updatedAt }) => `<url><loc>${SITIO}/recetas/${_id}</loc><lastmod>${updatedAt.toISOString().slice(0, 10)}</lastmod></url>`),
    ];

    res
      .set("Cache-Control", "public, s-maxage=3600")
      .type("application/xml")
      .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paginas.join("\n")}\n</urlset>\n`);
  } catch (error) {
    next(error);
  }
};
