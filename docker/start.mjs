import { spawn } from "node:child_process";

function envWithDefaults(extra = {}) {
  const env = { ...process.env, ...extra };

  env.BACKEND_PORT ||= "3001";
  env.FRONTEND_PORT ||= "3000";

  // Next rewrite target (inside container)
  env.BACKEND_ORIGIN ||= `http://127.0.0.1:${env.BACKEND_PORT}`;

  // Nest CORS origin (browser-facing)
  env.FRONTEND_URL ||= `http://localhost:${env.FRONTEND_PORT}`;

  // Nest listens on PORT
  env.PORT ||= env.BACKEND_PORT;

  return env;
}

function run(name, cmd, args, { cwd, env }) {
  const child = spawn(cmd, args, { cwd, env, stdio: "inherit" });
  child.on("exit", (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    process.exit(code ?? 1);
  });
  return child;
}

const env = envWithDefaults();

run("backend", "node", ["backend/dist/main.js"], { cwd: process.cwd(), env });
run(
  "frontend",
  "node",
  ["node_modules/next/dist/bin/next", "start", "-p", env.FRONTEND_PORT, "-H", "0.0.0.0"],
  { cwd: "frontend", env },
);
