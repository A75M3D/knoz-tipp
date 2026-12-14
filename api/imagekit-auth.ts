import crypto from 'node:crypto';
import { requireIdentity } from './_auth.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  let identity: { uid: string };
  try { identity = await requireIdentity(req); }
  catch (error) { return res.status(401).json({ error: error instanceof Error ? error.message : 'Authentication required.' }); }
  const folder = req.body && typeof req.body.folder === 'string' ? req.body.folder : '';
  if (folder !== 'profiles' && folder !== 'covers') return res.status(400).json({ error: 'Invalid image folder.' });
  const privateKey = process.env.IMAGEKIT_PRIVATE_KEY;
  const publicKey = process.env.IMAGEKIT_PUBLIC_KEY;
  if (!privateKey || !publicKey) return res.status(500).json({ error: 'ImageKit is not configured' });
  const token = crypto.randomBytes(24).toString('hex');
  const expire = Math.floor(Date.now() / 1000) + 10 * 60;
  const signature = crypto.createHmac('sha1', privateKey).update(token + expire).digest('hex');
  return res.status(200).json({ token, expire, signature, publicKey, folder: `/knoz-tipp/users/${identity.uid}/${folder}` });
}
