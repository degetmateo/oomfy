import { Router } from 'express';
import { LegalDocKeyParamSchema } from '@oomfy/shared';
import { ValidateRequest } from '../middlewares/ValidateRequest.js';
import { LegalDocumentController } from '../controllers/LegalDocumentController.js';

const router = Router();
router.get('/:key', ValidateRequest.params(LegalDocKeyParamSchema), LegalDocumentController.getPublic);

export default router;
