import React from 'react';
import ServerIntegrationNotice from '@/components/settings/ServerIntegrationNotice';
export default function WebhookManagement() {
  return <div className="mx-auto max-w-5xl space-y-6 p-4">
    <h1 className="text-2xl font-bold md:text-3xl">Webhook Management</h1>
    <ServerIntegrationNotice name="Webhook delivery and verification" />
    <p className="text-sm text-slate-600">No provider receiver is enabled until its authentication contract, tenant mapping and replay handling are verified. Signing secrets and webhook delivery belong on the server; this screen does not generate secrets or simulate successful delivery.</p>
  </div>;
}
