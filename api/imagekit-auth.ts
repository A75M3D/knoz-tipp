import crypto from 'node:crypto';

export default function handler(req: any, res: any) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const privateKey = process.env.IMAGEKIT_PRIVATE_KEY;
  if (!privateKey) return res.status(500).json({ error: 'ImageKit is not configured' });
  const token = crypto.randomBytes(24).toString('hex');
  const expire = Math.floor(Date.now() / 1000) + 10 * 60;
  const signature = crypto.createHmac('sha1', privateKey).update(token + expire).digest('hex');
  return res.status(200).json({ token, expire, signature, publicKey: process.env.IMAGEKIT_PUBLIC_KEY || 'public_j28lK972Pt8igvDeQ88WXmmVtWA=' });
}
