import { clerkClient, getAuth } from "@clerk/express";
import type { RequestHandler } from "express";

const allowedAdminEmails = new Set(
  (process.env.SAIDI_ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLocaleLowerCase("en"))
    .filter(Boolean),
);

export const requireAdmin: RequestHandler = async (req, res, next): Promise<void> => {
  if (allowedAdminEmails.size === 0) {
    res.status(503).json({ error: "Admin access has not been configured." });
    return;
  }

  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in to continue." });
    return;
  }

  try {
    const user = await clerkClient.users.getUser(userId);
    const hasAdminEmail = user.emailAddresses.some((address) =>
      allowedAdminEmails.has(address.emailAddress.trim().toLocaleLowerCase("en")),
    );
    if (!hasAdminEmail) {
      res.status(403).json({ error: "Admin access is required." });
      return;
    }
  } catch (err) {
    req.log.error({ err }, "Unable to verify admin account");
    res.status(503).json({ error: "Unable to verify admin access right now." });
    return;
  }

  next();
};
