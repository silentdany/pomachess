import type { MetadataRoute } from "next";

// Pour « Ajouter à l'écran d'accueil » sur la tablette : l'appli s'ouvre comme une appli.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PomaChess",
    short_name: "PomaChess",
    description: "Jouer aux échecs entre copains de l'école.",
    lang: "fr",
    start_url: "/",
    display: "standalone",
    background_color: "#163A2C",
    theme_color: "#163A2C",
    icons: [
      { src: "/icone-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icone-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icone-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
