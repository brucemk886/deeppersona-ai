import { ownedReport } from '@/db/payment-store';
import { PaymentError, paymentError, privateJson, requireSameOrigin } from '@/lib/payment-http';
import { readProfileId } from '@/lib/profile-cookie';
import { createHandoffToken } from '@/lib/result-links';

export const dynamic = 'force-dynamic';

// TikTok's in-app browser and Safari/Chrome do not share cookies. This gives the current owner a 24-hour link that opens the same report elsewhere.
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const body = await request.json() as { reportId?: unknown };
    if (typeof body.reportId !== 'string') throw new PaymentError('Choose a report first.');
    const report = await ownedReport(body.reportId, readProfileId(request), request);
    const token = await createHandoffToken(report.id);
    if (!token) throw new PaymentError('Too many links for this report. Please use the link in your email.', 429);
    return privateJson({ path: `/api/report-access?token=${token}` });
  } catch (error) {
    return paymentError(error);
  }
}
