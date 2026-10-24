import { Router } from 'express';
import { listExtractors } from '../services/resolver.js';
import { limitGeneral } from '../middleware/rateLimit.js';
import { sendError } from '../utils/errors.js';

const router = Router();

router.get('/', limitGeneral, async (req, res) => {
  try {
    const all = await listExtractors();
    const { search } = req.query;
    const filtered = search ? all.filter((e) => e.toLowerCase().includes(search.toLowerCase())) : all;
    res.json({ success: true, total: filtered.length, extractors: filtered });
  } catch (err) {
    sendError(res, err);
  }
});

export default router;
