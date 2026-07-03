import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';

export const uploadsRoot = path.resolve(process.cwd(), 'uploads');
export const barberUploadsRoot = path.join(uploadsRoot, 'barberos');
export const landingUploadsRoot = path.join(uploadsRoot, 'landing');
export const systemLandingAssistantUploadsRoot = path.join(uploadsRoot, 'system', 'landing-assistant');

export async function ensureUploadsDirectories() {
  await mkdir(barberUploadsRoot, { recursive: true });
  await mkdir(landingUploadsRoot, { recursive: true });
  await mkdir(systemLandingAssistantUploadsRoot, { recursive: true });
}

export function publicUploadPath(...segments: string[]) {
  return `/uploads/${segments.join('/')}`;
}

export function resolveUploadPath(uploadPath: string) {
  const relativePath = uploadPath.replace(/^\/uploads\//, '');
  const absolutePath = path.resolve(uploadsRoot, relativePath);
  if (!absolutePath.startsWith(uploadsRoot)) {
    throw new Error('Invalid upload path');
  }
  return absolutePath;
}

export async function removeUpload(uploadPath?: string | null) {
  if (!uploadPath) {
    return;
  }

  try {
    await rm(resolveUploadPath(uploadPath), { force: true });
  } catch {
    // Ignore stale upload entries so API updates remain idempotent.
  }
}