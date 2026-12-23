import { sendLoginMail } from '../lib/admin-mail';
import { processReportEmails } from '../lib/report-email';
import { processResultEmails } from '../lib/result-links';
import { syncBeehiiv } from '../lib/beehiiv-sync';
export default {
  fetch: sendLoginMail,
  // Independent jobs: a beehiiv outage must not delay paid report emails, and the other way round.
  async scheduled() { 
    // Paid deliveries first, then saved-result links; a failure in one never stops the other.
    const mail = processReportEmails().catch(() => undefined).then(processResultEmails);
    await Promise.allSettled([mail, syncBeehiiv()]);
   },
};
