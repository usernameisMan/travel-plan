// Vercel entrypoint. It must sit next to package.json: @vercel/node runs `pnpm install` in the
// entrypoint's directory, and with recursive-install=false pnpm installs nothing from a subfolder (travel-plan#207)
import app from "./api/index";

export default app;
