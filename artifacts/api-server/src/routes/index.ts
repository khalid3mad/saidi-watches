import { Router, type IRouter } from "express";
import healthRouter from "./health";
import adminRouter from "./admin";
import settingsRouter from "./settings";
import submissionsRouter from "./submissions";
import watchPhotosRouter from "./watchPhotos";
import watchesRouter from "./watches";

const router: IRouter = Router();

router.use(healthRouter);
router.use(watchesRouter);
router.use(watchPhotosRouter);
router.use(submissionsRouter);
router.use(settingsRouter);
router.use(adminRouter);

export default router;
