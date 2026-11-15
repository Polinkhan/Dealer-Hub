// pm2 process definition, used by scripts/deploy.sh on the server.
// Values come from the environment that deploy.sh exports (APP_DIR, APP_NAME,
// PORT, NODE_BIN), which it reads from <APP_DIR>/shared/deploy.env.
// Secrets are not set here: the Next.js server loads them from the release's
// .env, which is a symlink to <APP_DIR>/shared/.env.
const appDir = process.env.APP_DIR?.replace(/\/+$/, "");
if (!appDir) throw new Error("APP_DIR is not set. Start the app with scripts/deploy.sh, not pm2 directly.");

const port = process.env.PORT || "3010";

module.exports = {
  apps: [
    {
      name: process.env.APP_NAME || "dealer-hub",
      // The `current` symlink, so a restart always runs the active release.
      cwd: `${appDir}/current`,
      script: "server.js", // Next.js standalone server
      // The Node found on the server at deploy time (checked against the
      // version the release was built with; better-sqlite3 is native).
      interpreter: process.env.NODE_BIN || "node",
      // Keep the heap small on a 1 GB VPS; the app needs ~150–250 MB.
      node_args: "--max-old-space-size=384",
      exec_mode: "fork", // SQLite: one process
      instances: 1,
      // HOSTNAME must be set: shells often export the machine name in it,
      // and the standalone server binds to whatever HOSTNAME says.
      env: { NODE_ENV: "production", PORT: port, HOSTNAME: "127.0.0.1" },
      max_memory_restart: "450M",
      kill_timeout: 5000,
      time: true,
    },
  ],
};
