const crypto = require('crypto');
const fs = require('fs');
const express = require('express');
const router = express.Router();
const adminController = require('../Controllers/adminController');
const userController = require('../Controllers/userController');
const eventController = require('../Controllers/eventController');
const boothController = require('../Controllers/boothController');
const exhibitorController = require('../Controllers/exhibitorController');
const adminApplicationController = require('../Controllers/adminApplicationsController');
const adminExhibitorsController = require('../Controllers/adminExhibitorsController');
const adminFeedbackController = require('../Controllers/adminFeedbackController');
const adminContactController = require('../Controllers/adminContactController');
const sessionController = require('../Controllers/sessionController');
const adminAttendeesController = require('../Controllers/adminAttendeesController');
const { requireRole } = require('../Middleware/authMiddleware');
const pay = require('../Middleware/attachPayments');

router.use(requireRole('admin'));

function csrfProtect(req, res, next) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
  res.locals.csrf = req.session.csrf;

  if (req.method === 'POST' && req.body?._csrf !== req.session.csrf) {
    if (req.file) fs.unlink(req.file.path, () => {});
    if (req.files) {
      Object.values(req.files).flat().forEach((f) => fs.unlink(f.path, () => {}));
    }
    return res.status(403).send('Form expired. Go back, refresh the page and try again.');
  }
  next();
}

router.use('/users', csrfProtect);
router.use('/booths', csrfProtect);
router.use('/sessions', csrfProtect);
router.use('/feedback', csrfProtect); 
router.use('/contact', csrfProtect);
router.use('/attendees', csrfProtect);

router.get('/', (req, res) => res.redirect('/admin/dashboard'));
router.get('/dashboard', adminController.getDashboard);
router.get('/reports/:kind', adminController.report); // sessions | booths

// Messages (admin <-> exhibitor / attendee)
router.use('/messages', require('./messageRoutes'));

// Users
router.get('/users', userController.list);                
router.post('/users', userController.postCreate);         
router.get('/users/:id/edit', userController.getEdit);     
router.post('/users/:id/edit', userController.postEdit);   
router.post('/users/:id/delete', userController.remove);   

// Events (banner upload pehle, phir token check)
router.get('/events', csrfProtect, eventController.list);
router.post('/events', eventController.uploadBanner, csrfProtect, eventController.create);
router.post('/events/:id/edit', eventController.uploadBanner, csrfProtect, eventController.update);
router.post('/events/:id/delete', csrfProtect, eventController.remove);

// Booths (floor plan)
router.get('/booths', pay.admin, boothController.index);
router.post('/booths', boothController.create);                  
router.post('/booths/generate', boothController.generate);       
router.post('/booths/:id/edit', boothController.update);
router.post('/booths/:id/assign', boothController.assign);       
router.post('/booths/:id/release', boothController.release);
router.post('/booths/:id/delete', boothController.remove);

// Sessions (event schedule: time slots, speakers, halls)
router.get('/sessions', sessionController.adminList);            
router.post('/sessions', sessionController.create);              
router.post('/sessions/:id/update', sessionController.update);   
router.post('/sessions/:id/cancel', sessionController.cancel);   
router.post('/sessions/:id/delete', sessionController.remove);   

// Exhibitors (Approved companies directory)
router.get('/exhibitors', csrfProtect, adminExhibitorsController.list);
router.post('/exhibitors/:id/revoke', csrfProtect, adminExhibitorsController.revoke);

// Attendees (profile, entry passes, gate check-in)
router.get('/attendees', adminAttendeesController.list);
router.post('/attendees/checkin', adminAttendeesController.checkin);

// Exhibitor Applications
router.get('/applications', csrfProtect, adminApplicationController.list);
router.get('/applications/:id/edit', csrfProtect, adminApplicationController.editForm);
router.post(['/applications/:id', '/applications/:id/edit'], exhibitorController.upload, csrfProtect, adminApplicationController.update);
router.post('/applications/:id/approve', csrfProtect, adminApplicationController.approve);
router.post('/applications/:id/reject', csrfProtect, adminApplicationController.reject);
router.post('/applications/:id/delete', csrfProtect, adminApplicationController.remove);

// Feedback Management (Get, Reply/Update, Status, Delete)
router.get('/feedback', adminFeedbackController.list);
router.post('/feedback/:id/reply', adminFeedbackController.reply);
router.post('/feedback/:id/status', adminFeedbackController.setStatus);
router.post('/feedback/:id/delete', adminFeedbackController.remove);

// Contact Messages (website contact form: list, reply by email, status, delete)
router.get('/contact', adminContactController.list);
router.post('/contact/:id/reply', adminContactController.reply);
router.post('/contact/:id/status', adminContactController.setStatus);
router.post('/contact/:id/delete', adminContactController.remove);

// Settings / Profile (upload pehle, phir token check)
router.get('/settings', csrfProtect, userController.getProfile);
router.post('/settings', userController.uploadPhoto, csrfProtect, userController.postProfile);
router.post('/settings/password', csrfProtect, userController.changePassword);
router.post('/settings/photo/remove', csrfProtect, userController.removePhoto);

module.exports = router;