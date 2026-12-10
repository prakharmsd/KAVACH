const { createServer } = require("node:http");
const minimatch = require("minimatch");

const projects = [
  { path: "active/roadmap", title: "Roadmap" },
  { path: "active/site-survey", title: "Site survey" },
  { path: "archive/pilot", title: "Archived pilot" },
];

function page(response, status, content) {
  response.writeHead(status, { "content-type": "text/html; charset=utf-8" });
  response.end(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Demo workspace</title><main>${content}</main></html>`);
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
        return page(response, 500, "<h1>Project list unavailable</h1>");
      }
    }
    page(response, 404, "<h1>Page unavailable</h1>");
  });
}

module.exports = { createWorkspace };
