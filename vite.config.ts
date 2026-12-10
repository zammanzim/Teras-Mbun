import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    cloudflare(),
    VitePWA({
      registerType: "prompt",
      includeAssets: ["favicon.svg", "icon-192.png", "icon-512.png"],
      manifest: {
        name: "Teras Mbun",
        short_name: "Teras Mbun",
        description: "Pesan jajanan, makanan hangat, dan minuman segar Teras Mbun tanpa ribet.",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#FAF7F2",
        theme_color: "#2A1810",
        lang: "id",
        icons: [
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any maskable",
          },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        // Jangan pernah cache API, WebSocket, atau halaman dapur/admin sensitif sebagai shell statis lama
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: /^\/api\/media\/.+$/,
            handler: "CacheFirst",
            options: {
              cacheName: "terasmbun-media-v1",
              expiration: {
                maxEntries: 120,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
            },
          },
        ],
      },
    }),
  ],
});
