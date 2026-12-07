import type { ReactElement } from 'react';
export default function ServerIntegrationNotice({ name = 'Integration' }: { name?: string }): ReactElement {
  return <section role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4">
    <h2 className="text-xl font-semibold text-amber-950">{name}: server setup required</h2>
    <p className="mt-2 text-sm text-amber-900">A workspace administrator must configure provider credentials in the Base44 dashboard's Secrets area and verify the integration before enabling it. Credentials cannot be entered, read or saved in this browser.</p>
    <p className="mt-2 text-sm text-amber-900">If this device used the earlier credential form, rotate those provider credentials and remove legacy browser copies after server setup. Browser storage is not a secure credential vault.</p>
  </section>;
}
