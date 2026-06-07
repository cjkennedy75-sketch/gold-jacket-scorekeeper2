const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const ROOT = __dirname;
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, "data");
const STATE_FILE = path.join(DATA_DIR, "tournament-state.json");
const PORT = Number(process.env.PORT || 8766);

const clients = new Set();

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

fs.mkdirSync(DATA_DIR, { recursive: true });

function readState() {
  try {
    return fs.readFileSync(STATE_FILE, "utf8");
  } catch {
    return "";
  }
}

function writeState(body) {
  JSON.parse(body);
  const temporary = `${STATE_FILE}.tmp`;
  fs.writeFileSync(temporary, body);
  fs.renameSync(temporary, STATE_FILE);
  broadcast(body);
}

function readStateObject() {
  const state = readState();
  return state ? JSON.parse(state) : {};
}

function writeStateObject(state) {
  writeState(JSON.stringify(state));
}

function applyPatch(patch) {
  if (!Array.isArray(patch.path) || patch.path.length === 0 || patch.path.length > 8) {
    throw new Error("Invalid patch path");
  }
  const state = readStateObject();
  let target = state;
  for (let index = 0; index < patch.path.length - 1; index += 1) {
    const segment = patch.path[index];
    if (typeof segment !== "string" && typeof segment !== "number") throw new Error("Invalid patch segment");
    if (target[segment] === undefined) target[segment] = typeof patch.path[index + 1] === "number" ? [] : {};
    target = target[segment];
  }
  target[patch.path.at(-1)] = patch.value;
  writeStateObject(state);
}

function broadcast(body) {
  for (const res of clients) {
    res.write(`event: state\n`);
    res.write(`data: ${body}\n\n`);
  }
}

function send(res, status, body, type = "text/plain; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(body);
}

function requestBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 5_000_000) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function serveFile(req, res) {
  const requested = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  const safePath = requested === "/" ? "/index.html" : requested;
  const filePath = path.normalize(path.join(ROOT, safePath));
  if (!filePath.startsWith(ROOT)) return send(res, 403, "Forbidden");
  fs.readFile(filePath, (error, data) => {
    if (error) return send(res, 404, "Not found");
    const ext = path.extname(filePath);
    send(res, 200, data, types[ext] || "application/octet-stream");
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    return res.end();
  }

  if (url.pathname === "/api/state" && req.method === "GET") {
    return send(res, 200, readState(), "application/json; charset=utf-8");
  }

  if (url.pathname === "/api/health" && req.method === "GET") {
    return send(
      res,
      200,
      JSON.stringify({ ok: true, clients: clients.size, stateBytes: Buffer.byteLength(readState()) }),
      "application/json; charset=utf-8"
    );
  }

  if (url.pathname === "/api/state" && req.method === "POST") {
    try {
      const body = await requestBody(req);
      writeState(body);
      return send(res, 200, JSON.stringify({ ok: true }), "application/json; charset=utf-8");
    } catch (error) {
      return send(res, 400, JSON.stringify({ ok: false, error: error.message }), "application/json; charset=utf-8");
    }
  }

  if (url.pathname === "/api/patch" && req.method === "POST") {
    try {
      const body = await requestBody(req);
      applyPatch(JSON.parse(body));
      return send(res, 200, JSON.stringify({ ok: true }), "application/json; charset=utf-8");
    } catch (error) {
      return send(res, 400, JSON.stringify({ ok: false, error: error.message }), "application/json; charset=utf-8");
    }
  }

  if (url.pathname === "/api/events" && req.method === "GET") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    });
    res.write("event: hello\ndata: {}\n\n");
    clients.add(res);
    req.on("close", () => clients.delete(res));
    return;
  }

  if (req.method === "GET" || req.method === "HEAD") {
    return serveFile(req, res);
  }

  send(res, 405, "Method not allowed");
});

server.listen(PORT, "0.0.0.0", () => {
  const addresses = Object.values(os.networkInterfaces())
    .flat()
    .filter((item) => item && item.family === "IPv4" && !item.internal)
    .map((item) => `http://${item.address}:${PORT}`);
  console.log(`Gold Jacket live server running:`);
  console.log(`Local:   http://127.0.0.1:${PORT}`);
  for (const address of addresses) console.log(`Network: ${address}`);
  console.log(`Data:    ${STATE_FILE}`);
});
