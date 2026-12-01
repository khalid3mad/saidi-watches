import serverless from "serverless-http";
import app from "../../artifacts/api-server/src/app";

const api = serverless(app, {
  binary: ["image/*"],
});

export const handler: typeof api = (event, context) => {
  const request = event as { path?: string };

  if (typeof request.path === "string") {
    request.path = request.path.replace(
      /^\/\.netlify\/functions\/api(?=\/|$)/,
      "/api"
    );
  }

  return api(event, context);
};