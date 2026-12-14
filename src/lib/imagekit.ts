const IMAGEKIT_UPLOAD_URL = 'https://upload.imagekit.io/api/v1/files/upload';
const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
import { getCurrentUserIdToken } from './auth';

export async function uploadImage(file: File, folder: 'profiles' | 'covers') {
  if (!ALLOWED_TYPES.includes(file.type)) throw new Error('اختر صورة JPG أو PNG أو WEBP فقط.');
  if (file.size > MAX_IMAGE_SIZE) throw new Error('حجم الصورة يجب ألا يتجاوز 8 ميجابايت.');
  const authResponse = await fetch('/api/imagekit-auth', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${await getCurrentUserIdToken()}` },
    body: JSON.stringify({ folder }),
  });
  if (!authResponse.ok) throw new Error('تعذر تجهيز رفع الصورة. تأكد من إعداد ImageKit في Vercel.');
  const auth = await authResponse.json() as { token: string; expire: number; signature: string; publicKey: string; folder: string };
  const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const form = new FormData();
  form.append('file', file);
  form.append('fileName', `knoz-${folder}-${Date.now()}.${extension}`);
  form.append('publicKey', auth.publicKey);
  form.append('signature', auth.signature);
  form.append('expire', String(auth.expire));
  form.append('token', auth.token);
  form.append('folder', auth.folder);
  form.append('useUniqueFileName', 'true');
  const response = await fetch(IMAGEKIT_UPLOAD_URL, { method: 'POST', body: form });
  const result = await response.json() as { url?: string; fileId?: string; message?: string };
  if (!response.ok || !result.url) throw new Error(result.message || 'فشل رفع الصورة إلى ImageKit.');
  return { url: result.url, fileId: result.fileId || '' };
}
