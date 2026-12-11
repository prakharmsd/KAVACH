const { createServer } = require("node:http");
const minimatch = require("minimatch");

const projects = [
  { path: "active/roadmap", title: "Roadmap" },
  { path: "active/site-survey", title: "Site survey" },
  { path: "archive/pilot", title: "Archived pilot" },
];

function page(response, status, content) {
  response.writeHead(status, { "content-type": "text/html; charset=utf-8" });
  response.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Demo workspace</title><style>
      *{box-sizing:border-box}body{margin:0;background:#101823;color:#f2f6fc;font:17px/1.5 system-ui,sans-serif}
      header{padding:19px 7%;color:#c4d1e2;border-bottom:1px solid #37465a}main{margin:24px auto;width:min(86%,700px);padding:24px 30px;background:#1b2838;border:1px solid #37465a;border-radius:12px}
      h1{margin:0 0 14px;font-size:29px}ul{margin:0;padding:0;list-style:none}li{padding:11px 0;border-top:1px solid #37465a}button{padding:9px 16px;border:0;border-radius:6px;background:#b9ef98;color:#152315;font:inherit}
      main.error{border-left:4px solid #fc918b}p{margin-bottom:0;color:#c4d1e2}
    </style></head><body><header>Demo workspace</header><main${status === 500 ? ' class="error"' : ""}>${content}</main></body></html>`);
}

function createWorkspace() {
  return createServer((request, response) => {
    if (request.method === "GET" && request.url === "/") {
      return page(response, 200, '<h1>Demo workspace</h1><form method="post" action="/session"><button>Sign in as demo user</button></form>');
    }
    // This loopback fixture uses a sample identity and never asks for credentials.
    if (request.method === "POST" && request.url === "/session") {
      response.writeHead(303, { location: "/projects", "set-cookie": "demo_session=sample; HttpOnly; SameSite=Strict; Path=/" });
      return response.end();
    }
    if (request.method === "GET" && request.url === "/projects") {
      if (!request.headers.cookie?.split(/;\s*/).includes("demo_session=sample")) {
        response.writeHead(303, { location: "/" });
        return response.end();
      }
      try {
        const active = projects.filter(project => minimatch(project.path, "active/*"));
        return page(response, 200, `<h1>Active projects</h1><ul>${active.map(project => `<li>${project.title}</li>`).join("")}</ul>`);
      } catch (error) {
        console.error(error.message);
        return page(response, 500, "<h1>Project list unavailable</h1><p>Unable to load active projects.</p>");
      }
    }
    page(response, 404, "<h1>Page unavailable</h1>");
  });
}

module.exports = { createWorkspace };
