type Response = { status: (code: number) => Response; json: (value: unknown) => void };

export default function handler(_req: unknown, res: Response) {
  return res.status(410).json({ error: 'تم إيقاف إنشاء ونشر الاختبارات من لوحة الإدارة نهائياً.' });
}
