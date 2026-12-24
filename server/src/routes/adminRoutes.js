import { Router } from 'express';
import { createAdminController } from '../controllers/adminController.js';
import { requireRole } from '../middleware/auth.js';

export function createAdminRoutes({ adminService }) {
  const router = Router();
  const c = createAdminController({ adminService });

  router.use(requireRole('ADMIN'));

  router.get('/establishment', c.getEstablishment);
  router.patch('/establishment', c.updateEstablishment);

  router.get('/departments', c.listDepartments);
  router.post('/departments', c.createDepartment);
  router.patch('/departments/:id', c.updateDepartment);

  router.get('/services', c.listServices);
  router.post('/departments/:id/services', c.createService);
  router.patch('/services/:id', c.updateService);

  router.get('/counters', c.listCounters);
  router.post('/services/:id/counters', c.createCounter);
  router.patch('/counters/:id', c.updateCounter);

  router.get('/staff', c.listStaff);
  router.post('/staff', c.createStaff);
  router.patch('/staff/:publicId', c.updateStaff);

  router.get('/settings', c.getSettings);
  router.put('/settings', c.updateSettings);

  router.get('/analytics/summary', c.getAnalyticsSummary);
  router.get('/analytics/peak-hours', c.getPeakHours);
  router.get('/analytics/priority-audit', c.getPriorityAudit);

  return router;
}
