import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "127.0.0.1";
const staticFiles = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/app.js", "app.js"],
  ["/core.mjs", "core.mjs"],
  ["/styles.css", "styles.css"]
]);
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8"
};

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(value));
}

async function readJson(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 16_384) throw new RangeError("درخواست بیش از حد بزرگ است.");
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new TypeError("بدنهٔ درخواست باید JSON معتبر باشد.");
  }
}

async function generateImage(request, response) {
  if (request.method !== "POST") {
    sendJson(response, 405, { error: "فقط درخواست POST پشتیبانی می‌شود." });
    return;
  }
  if (!process.env.OPENAI_API_KEY) {
    sendJson(response, 503, { error: "کلید OPENAI_API_KEY روی سرور تنظیم نشده است." });
    return;
  }

  let input;
  try {
    input = await readJson(request);
  } catch (error) {
    sendJson(response, error instanceof RangeError ? 413 : 400, { error: error.message });
    return;
  }

  if (typeof input.prompt !== "string" || !input.prompt.trim() || input.prompt.length > 12_000) {
    sendJson(response, 400, { error: "توضیح صحنه باید بین ۱ تا ۱۲۰۰۰ نویسه باشد." });
    return;
  }
  const sizes = { "16:9": "1536x1024", "9:16": "1024x1536", "1:1": "1024x1024" };
  if (!Object.hasOwn(sizes, input.aspect)) {
    sendJson(response, 400, { error: "نسبت تصویر پشتیبانی نمی‌شود." });
    return;
  }

  try {
    const upstream = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      signal: AbortSignal.timeout(120_000),
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "gpt-image-1",
        prompt: `Create a cinematic illustration for a story scene. Show the described subjects clearly and faithfully. No text, lettering, captions, logos, or watermark. Scene: ${input.prompt.trim()}`,
        size: sizes[input.aspect],
        quality: "medium",
        n: 1
      })
    });
    const result = await upstream.json();
    if (!upstream.ok) {
      const message = result.error?.message || `سرویس OpenAI با وضعیت ${upstream.status} پاسخ داد.`;
      sendJson(response, upstream.status === 429 ? 429 : 502, { error: message });
      return;
    }

    const encoded = result.data?.[0]?.b64_json;
    if (typeof encoded !== "string" || !encoded) {
      sendJson(response, 502, { error: "پاسخ OpenAI تصویر قابل‌استفاده نداشت." });
      return;
    }
    sendJson(response, 200, { image: `data:image/png;base64,${encoded}` });
  } catch (error) {
    sendJson(response, 502, { error: `ارتباط با سرویس تصویرسازی ناموفق بود: ${error.message}` });
  }
}

const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, `http://${request.headers.host || "localhost"}`).pathname;
  if (pathname === "/api/generate-image") {
    await generateImage(request, response);
    return;
  }

  const file = staticFiles.get(pathname);
  if (!file || request.method !== "GET") {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }

  try {
    const filePath = resolve(root, file);
    const content = await readFile(filePath);
    response.writeHead(200, {
      "Content-Type": mimeTypes[extname(filePath)],
      "X-Content-Type-Options": "nosniff"
    });
    response.end(content);
  } catch (error) {
    response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    response.end(`Unable to read requested file: ${error.message}`);
  }
});

server.listen(port, host, () => {
  console.log(`Story studio listening at http://${host}:${port}`);
});
