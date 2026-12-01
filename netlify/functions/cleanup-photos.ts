import { cleanupAbandonedSubmissionPhotos } from "../../artifacts/api-server/src/lib/submissionPhotoCleanup";

export const config = {
  schedule: "0 */6 * * *",
};

export default async function () {
  const count = await cleanupAbandonedSubmissionPhotos();

  console.log(`Removed ${count} abandoned customer photos.`);

  return new Response(
    JSON.stringify({ success: true, removed: count }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }
  );
}