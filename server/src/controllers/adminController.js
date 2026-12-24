export function createAdminController({ adminService }) {
  const ok = (fn, status = 200) => (req, res, next) => {
    try {
      const data = fn(req);
      return res.status(status).json({ data });
    } catch (err) {
      return next(err);
    }
  };

  return {
    getEstablishment: ok((req) => adminService.getEstablishment(req.user.establishment_id)),
    updateEstablishment: ok((req) =>
      adminService.updateEstablishment({ establishmentId: req.user.establishment_id, body: req.body || {} }),
    ),
    listDepartments: ok((req) => adminService.listDepartments(req.user.establishment_id)),
    createDepartment: ok(
      (req) => adminService.createDepartment({ establishmentId: req.user.establishment_id, body: req.body || {} }),
      201,
    ),
    updateDepartment: ok((req) =>
      adminService.updateDepartment({ id: req.params.id, establishmentId: req.user.establishment_id, body: req.body || {} }),
    ),
    listServices: ok((req) => adminService.listServices(req.user.establishment_id)),
    createService: ok(
      (req) =>
        adminService.createService({
          establishmentId: req.user.establishment_id,
          departmentId: req.params.id,
          body: req.body || {},
        }),
      201,
    ),
    updateService: ok((req) =>
      adminService.updateService({ id: req.params.id, establishmentId: req.user.establishment_id, body: req.body || {} }),
    ),
    listCounters: ok((req) => adminService.listCounters(req.user.establishment_id)),
    createCounter: ok(
      (req) =>
        adminService.createCounter({
          serviceId: req.params.id,
          establishmentId: req.user.establishment_id,
          body: req.body || {},
        }),
      201,
    ),
    updateCounter: ok((req) =>
      adminService.updateCounter({ id: req.params.id, establishmentId: req.user.establishment_id, body: req.body || {} }),
    ),
    listStaff: ok((req) => adminService.listStaff(req.user.establishment_id)),
    async createStaff(req, res, next) {
      try {
        const data = await adminService.createStaff({
          establishmentId: req.user.establishment_id,
          body: req.body || {},
        });
        return res.status(201).json({ data });
      } catch (err) {
        return next(err);
      }
    },
    updateStaff: ok((req) =>
      adminService.updateStaff({
        publicId: req.params.publicId,
        establishmentId: req.user.establishment_id,
        body: req.body || {},
        currentAdminId: req.user.id,
      }),
    ),
    getSettings: ok((req) => adminService.getSettings(req.user.establishment_id)),
    updateSettings: ok((req) =>
      adminService.updateSettings({ establishmentId: req.user.establishment_id, body: req.body || {} }),
    ),
    getAnalyticsSummary: ok((req) =>
      adminService.getAnalyticsSummary({
        establishmentId: req.user.establishment_id,
        fromDate: req.query.from,
        toDate: req.query.to,
      }),
    ),
    getPeakHours: ok((req) =>
      adminService.getPeakHours({
        establishmentId: req.user.establishment_id,
        fromDate: req.query.from,
        toDate: req.query.to,
      }),
    ),
    getPriorityAudit: ok((req) =>
      adminService.getPriorityAudit({
        establishmentId: req.user.establishment_id,
        limit: req.query.limit,
      }),
    ),
  };
}
