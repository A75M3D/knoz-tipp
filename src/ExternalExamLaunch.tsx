import { ExternalLink } from 'lucide-react';
import type { MouseEvent } from 'react';
import { safeExternalExamUrl } from './lib/externalExam';

export default function ExternalExamLaunch({ url, onLaunch }: { url: string; onLaunch?: (event: MouseEvent<HTMLAnchorElement>) => void }) {
  const safeUrl = safeExternalExamUrl(url);
  if (!safeUrl) return <p className="mt-4 rounded-xl bg-[#fff0ed] p-3 text-xs text-[#c85f50]" role="alert">تعذر فتح الرابط لأن عنوان الامتحان غير صالح.</p>;
  return <a href={safeUrl} target="_blank" rel="noopener noreferrer" onClick={onLaunch} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-teal py-3 text-sm font-bold text-white">ابدأ الامتحان <ExternalLink size={16}/></a>;
}
