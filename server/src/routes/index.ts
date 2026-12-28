import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { AuthController } from '../modules/auth/authController';
import { UserController } from '../modules/users/userController';
import { IncomeController } from '../modules/incomes/incomeController';
import { ExpenseController } from '../modules/expenses/expenseController';
import { CategoryController } from '../modules/categories/categoryController';
import { CityAuthorityController } from '../modules/cityAuthorities/cityAuthorityController';
import { AreaController } from '../modules/areas/areaController';
import { LandParcelController } from '../modules/landParcels/landParcelController';
import { LandParcelDocumentController } from '../modules/landParcels/landParcelDocumentController';
import multer from 'multer';
import { ClientController } from '../modules/clients/clientController';
import { JobFileController } from '../modules/jobFiles/jobFileController';
import { EmployeeController } from '../modules/employees/employeeController';
import { SettingsController } from '../modules/settings/settingsController';
import { AuditLogController } from '../modules/auditLogs/auditLogController';
import { BackupController } from '../modules/backup/backupController';
import { UserRecord } from '../database/schema';

import { authMiddleware, optionalAuthMiddleware } from '../middleware/authMiddleware';
import { roleMiddleware } from '../middleware/roleMiddleware';
import { permissionMiddleware } from '../middleware/permissionMiddleware';
import { auditMiddleware } from '../middleware/auditMiddleware';

const router = Router();

// مجموعات الأدوار المستخدمة في كل المسارات (نفس القيم السابقة حرفياً)
const READ_ROLES: UserRecord['role'][] = ['ADMIN', 'ACCOUNTANT', 'TREASURER', 'VIEWER'];
const WRITE_ROLES: UserRecord['role'][] = ['ADMIN', 'ACCOUNTANT', 'TREASURER'];

// مجلد مؤقت لرفع الملفات — يُنشأ عند الحاجة قبل الكتابة (multer لا ينشئه تلقائياً)
const tempUploadDir = path.join(process.cwd(), 'uploads', 'temp');
fs.mkdirSync(tempUploadDir, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({ destination: tempUploadDir }),
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB كحد أقصى للملف
});

// --- Auth Routes ---
router.get('/permissions', authMiddleware, UserController.getPermissionsCatalog);
router.post('/auth/login', AuthController.login);
router.post('/auth/change-password', authMiddleware, AuthController.changePassword);
router.get('/auth/me', authMiddleware, AuthController.me);

// --- Users Routes (ADMIN only) ---
router.get('/users', authMiddleware, roleMiddleware(['ADMIN']), UserController.getAll);
router.get('/users/:id', authMiddleware, roleMiddleware(['ADMIN']), UserController.getById);
router.post('/users', authMiddleware, roleMiddleware(['ADMIN']), auditMiddleware('CREATE_USER', 'users'), UserController.create);
router.put('/users/:id', authMiddleware, roleMiddleware(['ADMIN']), auditMiddleware('UPDATE_USER', 'users'), UserController.update);
router.delete('/users/:id', authMiddleware, roleMiddleware(['ADMIN']), auditMiddleware('DELETE_USER', 'users'), UserController.delete);

// --- Incomes Routes ---
router.get('/incomes', authMiddleware, roleMiddleware(READ_ROLES), permissionMiddleware('incomes.view'), IncomeController.getAll);
router.get('/incomes/:id', authMiddleware, roleMiddleware(READ_ROLES), permissionMiddleware('incomes.view'), IncomeController.getById);
router.post('/incomes', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('incomes.create'), auditMiddleware('CREATE_INCOME', 'incomes'), IncomeController.create);
router.put('/incomes/:id', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('incomes.update'), auditMiddleware('UPDATE_INCOME', 'incomes'), IncomeController.update);
router.delete('/incomes/:id', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('incomes.delete'), auditMiddleware('DELETE_INCOME', 'incomes'), IncomeController.delete);

// --- Expenses Routes ---
router.get('/expenses', authMiddleware, roleMiddleware(READ_ROLES), permissionMiddleware('expenses.view'), ExpenseController.getAll);
router.get('/expenses/:id', authMiddleware, roleMiddleware(READ_ROLES), permissionMiddleware('expenses.view'), ExpenseController.getById);
router.post('/expenses', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('expenses.create'), auditMiddleware('CREATE_EXPENSE', 'expenses'), ExpenseController.create);
router.put('/expenses/:id', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('expenses.update'), auditMiddleware('UPDATE_EXPENSE', 'expenses'), ExpenseController.update);
router.delete('/expenses/:id', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('expenses.delete'), auditMiddleware('DELETE_EXPENSE', 'expenses'), ExpenseController.delete);

// --- Categories Routes ---
router.get('/categories', authMiddleware, roleMiddleware(READ_ROLES), permissionMiddleware('categories.view'), CategoryController.getAll);
router.post('/categories', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('categories.create'), auditMiddleware('CREATE_CATEGORY', 'categories'), CategoryController.create);
router.put('/categories/:id', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('categories.update'), auditMiddleware('UPDATE_CATEGORY', 'categories'), CategoryController.update);
router.delete('/categories/:id', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('categories.delete'), auditMiddleware('DELETE_CATEGORY', 'categories'), CategoryController.delete);

// --- City Authorities Routes ---
router.get('/city-authorities', authMiddleware, roleMiddleware(READ_ROLES), permissionMiddleware('cityAuthorities.view'), CityAuthorityController.getAll);
router.post('/city-authorities', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('cityAuthorities.create'), auditMiddleware('CREATE_CITY_AUTHORITY', 'city_authorities'), CityAuthorityController.create);
router.put('/city-authorities/:id', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('cityAuthorities.update'), auditMiddleware('UPDATE_CITY_AUTHORITY', 'city_authorities'), CityAuthorityController.update);
router.delete('/city-authorities/:id', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('cityAuthorities.delete'), auditMiddleware('DELETE_CITY_AUTHORITY', 'city_authorities'), CityAuthorityController.delete);

// --- Areas Routes ---
router.get('/areas', authMiddleware, roleMiddleware(READ_ROLES), permissionMiddleware('areas.view'), AreaController.getAll);
router.post('/areas', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('areas.create'), auditMiddleware('CREATE_AREA', 'areas'), AreaController.create);
router.put('/areas/:id', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('areas.update'), auditMiddleware('UPDATE_AREA', 'areas'), AreaController.update);
router.delete('/areas/:id', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('areas.delete'), auditMiddleware('DELETE_AREA', 'areas'), AreaController.delete);

// --- Land Parcels Routes ---
router.get('/land-parcels/:id/documents', authMiddleware, roleMiddleware(READ_ROLES), permissionMiddleware('landParcels.documents.view'), LandParcelDocumentController.getDocuments);
router.get('/land-parcels/:id/documents/download', authMiddleware, roleMiddleware(READ_ROLES), permissionMiddleware('landParcels.documents.view'), LandParcelDocumentController.downloadDocument);
router.post('/land-parcels/:id/documents', authMiddleware, roleMiddleware(READ_ROLES), permissionMiddleware('landParcels.documents.upload'), upload.single('file'), auditMiddleware('UPLOAD_LAND_PARCEL_DOCUMENT', 'land_parcels'), LandParcelDocumentController.uploadDocument);
router.delete('/land-parcels/:id/documents', authMiddleware, roleMiddleware(READ_ROLES), permissionMiddleware('landParcels.documents.delete'), auditMiddleware('DELETE_LAND_PARCEL_DOCUMENT', 'land_parcels'), LandParcelDocumentController.deleteDocument);
router.get('/land-parcels', authMiddleware, roleMiddleware(READ_ROLES), permissionMiddleware('landParcels.view'), LandParcelController.getAll);
router.post('/land-parcels', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('landParcels.create'), auditMiddleware('CREATE_LAND_PARCEL', 'land_parcels'), LandParcelController.create);
router.put('/land-parcels/:id', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('landParcels.update'), auditMiddleware('UPDATE_LAND_PARCEL', 'land_parcels'), LandParcelController.update);
router.delete('/land-parcels/:id', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('landParcels.delete'), auditMiddleware('DELETE_LAND_PARCEL', 'land_parcels'), LandParcelController.delete);

// --- Clients Routes ---
router.get('/clients', authMiddleware, roleMiddleware(READ_ROLES), permissionMiddleware('clients.view'), ClientController.getAll);
router.post('/clients', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('clients.create'), auditMiddleware('CREATE_CLIENT', 'clients'), ClientController.create);
router.put('/clients/:id', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('clients.update'), auditMiddleware('UPDATE_CLIENT', 'clients'), ClientController.update);
router.delete('/clients/:id', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('clients.delete'), auditMiddleware('DELETE_CLIENT', 'clients'), ClientController.delete);

// --- Job Files Routes ---
router.get('/job-files', authMiddleware, roleMiddleware(READ_ROLES), permissionMiddleware('jobFiles.view'), JobFileController.getAll);
router.post('/job-files', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('jobFiles.create'), auditMiddleware('CREATE_JOB_FILE', 'job_files'), JobFileController.create);
router.put('/job-files/:id', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('jobFiles.update'), auditMiddleware('UPDATE_JOB_FILE', 'job_files'), JobFileController.update);
router.delete('/job-files/:id', authMiddleware, roleMiddleware(WRITE_ROLES), permissionMiddleware('jobFiles.delete'), auditMiddleware('DELETE_JOB_FILE', 'job_files'), JobFileController.delete);

// --- Employees Routes ---
router.get('/employees', authMiddleware, roleMiddleware(READ_ROLES), permissionMiddleware('employees.view'), EmployeeController.getAll);
router.get('/employees/:id/custody-statement', authMiddleware, roleMiddleware(READ_ROLES), permissionMiddleware('employees.view'), EmployeeController.getCustodyStatement);
router.post('/employees', authMiddleware, roleMiddleware(['ADMIN', 'ACCOUNTANT']), permissionMiddleware('employees.create'), auditMiddleware('CREATE_EMPLOYEE', 'employees'), EmployeeController.create);
router.put('/employees/:id', authMiddleware, roleMiddleware(['ADMIN', 'ACCOUNTANT']), permissionMiddleware('employees.update'), auditMiddleware('UPDATE_EMPLOYEE', 'employees'), EmployeeController.update);
router.delete('/employees/:id', authMiddleware, roleMiddleware(['ADMIN', 'ACCOUNTANT']), permissionMiddleware('employees.delete'), auditMiddleware('DELETE_EMPLOYEE', 'employees'), EmployeeController.delete);

// --- Audit Logs Routes (ADMIN, ACCOUNTANT) ---
router.get('/audit-logs', authMiddleware, roleMiddleware(['ADMIN', 'ACCOUNTANT']), permissionMiddleware('activity.view'), AuditLogController.getAll);

// --- Settings Routes ---
router.get('/settings', optionalAuthMiddleware, SettingsController.getSettings);
router.put('/settings', authMiddleware, roleMiddleware(['ADMIN']), permissionMiddleware('settings.update'), auditMiddleware('UPDATE_SETTINGS', 'settings'), SettingsController.updateSettings);

// --- Backup & Restore Routes (Comprehensive full backup of all system and financial data) ---
router.get('/backup', authMiddleware, roleMiddleware(['ADMIN', 'ACCOUNTANT']), permissionMiddleware('backup.view'), BackupController.getBackup);
router.post('/backup/restore', authMiddleware, roleMiddleware(['ADMIN', 'ACCOUNTANT']), permissionMiddleware('backup.restore'), auditMiddleware('RESTORE_BACKUP', 'system'), BackupController.restoreBackup);

export default router;
