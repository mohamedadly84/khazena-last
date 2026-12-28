import { Request, Response } from 'express';
import { db } from '../../database/db';
import { successResponse, errorResponse, errorMessage } from '../../utils/response';
import fs from 'fs';
import path from 'path';

const INVALID_FS_CHARS = /[\\/:*?"<>|]/g;
const sanitize = (name: string): string =>
  String(name).replace(INVALID_FS_CHARS, '_').replace(/\s+/g, ' ').trim().slice(0, 120) || 'غير_معروف';

const baseDir = (): string => path.join(process.cwd(), 'uploads', 'land_documents');

/** الترتيب المطلوب بالضبط: اسم الجهاز > اسم المنطقة > رقم القطعة */
function parcelDir(parcelId: number): { dir: string; agencyName: string; areaName: string; parcelNum: string } | null {
  const parcel = db.landParcels.get(parcelId);
  if (!parcel) return null;
  const agency = db.cityAuthorities.get(parcel.city_authority_id);
  const area = db.areas.get(parcel.area_id);
  const agencyName = sanitize(agency?.name || 'جهاز_غير_معروف');
  const areaName = sanitize(area?.name || 'منطقة_غير_معروفة');
  const parcelNum = sanitize(String(parcel.parcel_number || 'قطعة_غير_معروفة'));
  return { dir: path.join(baseDir(), agencyName, areaName, parcelNum), agencyName, areaName, parcelNum };
}

function describeFile(fullPath: string) {
  try {
    const st = fs.statSync(fullPath);
    return {
      name: path.basename(fullPath),
      size: st.size,
      sizeText: st.size >= 1024 * 1024 ? `${(st.size / (1024 * 1024)).toFixed(2)} MB` : `${Math.max(1, Math.round(st.size / 1024))} KB`,
      ext: path.extname(fullPath).replace('.', '').toLowerCase(),
      modifiedAt: st.mtime.toISOString(),
    };
  } catch {
    return null;
  }
}

function uniqueTargetPath(dir: string, originalName: string): string {
  const safeName = sanitize(path.basename(originalName)) || 'ملف_بدون_اسم';
  const ext = path.extname(safeName);
  const stem = path.basename(safeName, ext);
  let candidate = path.join(dir, safeName);
  let n = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${stem} (${n})${ext}`);
    n += 1;
  }
  return candidate;
}

function resolveInsideDir(dir: string, requestedName: string): string | null {
  const name = sanitize(path.basename(String(requestedName || '')));
  if (!name || name === '.' || name === '..') return null;
  const full = path.resolve(dir, name);
  const root = path.resolve(dir);
  if (full !== root && !full.startsWith(root + path.sep)) return null;
  return full;
}

function cleanupTemp(req: Request) {
  try {
    const f = (req as any).file;
    if (f?.path && fs.existsSync(f.path)) fs.unlinkSync(f.path);
  } catch (_) {}
}

export class LandParcelDocumentController {
  public static async uploadDocument(req: Request, res: Response) {
    try {
      const parcelId = parseInt(req.params.id, 10);
      const info = parcelDir(parcelId);
      if (!info) {
        cleanupTemp(req);
        return errorResponse(res, 'NOT_FOUND', 404, 'قطعة الأرض غير موجودة');
      }

      const file = req.file;
      if (!file) {
        return errorResponse(res, 'VALIDATION_ERROR', 400, 'لم يتم اختيار ملف (حقل file مطلوب)');
      }

      fs.mkdirSync(info.dir, { recursive: true });
      const target = uniqueTargetPath(info.dir, file.originalname || file.filename || 'ملف');

      if (path.resolve(file.path) !== path.resolve(target)) {
        try {
          fs.renameSync(file.path, target);
        } catch (e: any) {
          // عبر أقراص مختلفة على Windows قد يفشل rename — نسخ ثم حذف الأصل
          if (e?.code === 'EXDEV') {
            fs.copyFileSync(file.path, target);
            fs.unlinkSync(file.path);
          } else {
            throw e;
          }
        }
      }

      return successResponse(res, { file: describeFile(target), folder: info.dir }, 'تم رفع الملف بنجاح', 201);
    } catch (error: unknown) {
      cleanupTemp(req);
      return errorResponse(res, 'UPLOAD_FAILED', 500, errorMessage(error));
    }
  }

  public static async getDocuments(req: Request, res: Response) {
    try {
      const parcelId = parseInt(req.params.id, 10);
      const info = parcelDir(parcelId);
      if (!info) return errorResponse(res, 'NOT_FOUND', 404, 'قطعة الأرض غير موجودة');

      if (!fs.existsSync(info.dir)) {
        return successResponse(res, { files: [], folder: info.dir, agency: info.agencyName, area: info.areaName, parcelNumber: info.parcelNum });
      }

      const files = fs
        .readdirSync(info.dir)
        .map((name) => describeFile(path.join(info.dir, name)))
        .filter((f): f is NonNullable<typeof f> => !!f && fs.statSync(path.join(info.dir, f.name)).isFile())
        .sort((a, b) => a.name.localeCompare(b.name, 'ar'));

      return successResponse(res, { files, folder: info.dir, agency: info.agencyName, area: info.areaName, parcelNumber: info.parcelNum });
    } catch (error: unknown) {
      return errorResponse(res, 'READ_FAILED', 500, errorMessage(error));
    }
  }

  public static async downloadDocument(req: Request, res: Response) {
    try {
      const parcelId = parseInt(req.params.id, 10);
      const info = parcelDir(parcelId);
      if (!info) return errorResponse(res, 'NOT_FOUND', 404, 'قطعة الأرض غير موجودة');

      const fileName = String((req.query.file as string) || req.params.fileName || '');
      if (!fileName) return errorResponse(res, 'VALIDATION_ERROR', 400, 'اسم الملف مطلوب (?file=...)');

      const full = resolveInsideDir(info.dir, fileName);
      if (!full) return errorResponse(res, 'FORBIDDEN', 403, 'مسار غير مسموح');
      if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
        return errorResponse(res, 'NOT_FOUND', 404, 'الملف غير موجود');
      }

      return res.download(full, path.basename(full));
    } catch (error: unknown) {
      return errorResponse(res, 'DOWNLOAD_FAILED', 500, errorMessage(error));
    }
  }

  public static async deleteDocument(req: Request, res: Response) {
    try {
      const parcelId = parseInt(req.params.id, 10);
      const info = parcelDir(parcelId);
      if (!info) return errorResponse(res, 'NOT_FOUND', 404, 'قطعة الأرض غير موجودة');

      const fileName = String((req.query.file as string) || req.body?.file || req.body?.fileName || '');
      if (!fileName) return errorResponse(res, 'VALIDATION_ERROR', 400, 'اسم الملف مطلوب (?file=...)');

      const full = resolveInsideDir(info.dir, fileName);
      if (!full) return errorResponse(res, 'FORBIDDEN', 403, 'مسار غير مسموح');
      if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
        return errorResponse(res, 'NOT_FOUND', 404, 'الملف غير موجود');
      }

      fs.unlinkSync(full);
      return successResponse(res, { deleted: path.basename(full) }, 'تم حذف الملف بنجاح');
    } catch (error: unknown) {
      return errorResponse(res, 'DELETE_FAILED', 500, errorMessage(error));
    }
  }
}
