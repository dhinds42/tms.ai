/** A browser-side middleware is not an HTTP authentication boundary. */
export default class WebhookHMACValidator {
  constructor() { throw new Error('Webhook signature validation must run in a backend function.'); }
}
