import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const svc = (port: number, name: string) => ({
  target: `http://localhost:${port}`,
  changeOrigin: true,
  rewrite: (p: string) => p.replace(new RegExp(`^/svc/${name}`), ""),
});

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/svc/agent": svc(4000, "agent"),
      "/svc/firewall": svc(4100, "firewall"),
      "/svc/payments": svc(4200, "payments"),
      "/svc/post": svc(4300, "post"),
      "/svc/merchants": svc(4400, "merchants"),
    },
  },
});
