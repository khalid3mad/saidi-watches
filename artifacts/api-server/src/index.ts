import app from "./app";
import { logger } from "./lib/logger";
import { cleanupAbandonedSubmissionPhotos } from "./lib/submissionPhotoCleanup";

const rawPort = process.env["PORT"] ?? "5000";
const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
  const cleanupPhotos = () => {
    void cleanupAbandonedSubmissionPhotos()
      .then((count) => {
        if (count > 0) logger.info({ count }, "Removed abandoned customer submission photos");
      })
      .catch((error: unknown) => {
        logger.error({ err: error }, "Unable to clean up abandoned customer submission photos");
      });
  };
  cleanupPhotos();
  const cleanupTimer = setInterval(cleanupPhotos, 6 * 60 * 60 * 1000);
  cleanupTimer.unref();
});
