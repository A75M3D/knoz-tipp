type Response = { status: (code: number) => Response; json: (value: unknown) => void };

export default function handler(_req: unknown, res: Response) {
  return res.status(410).json({ error: 'تم إيقاف الاختبارات المنشورة من الإدارة نهائياً. استخدم التوليد التلقائي للمشتركين.' });
}
