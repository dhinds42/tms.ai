/** Removed browser-side signing/delivery simulator. Use an authorized backend integration. */
export class CustomerWebhookSystem {
  constructor() { throw new Error('Browser webhook signing is disabled. Server-side integration setup is required.'); }
}
