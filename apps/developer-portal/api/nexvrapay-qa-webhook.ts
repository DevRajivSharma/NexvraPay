import { MongoClient } from 'mongodb';
import { createQaWebhookHandler, readQaWebhookConfig } from '../server/qa-webhook.js';
import { createQaReceiptStore } from '../server/qa-webhook-receipts.js';

const config = readQaWebhookConfig(process.env);
const handler = createQaWebhookHandler(config, (uri) => createQaReceiptStore(new MongoClient(uri, {
  maxPoolSize: 3,
  serverSelectionTimeoutMS: 5_000,
  timeoutMS: 7_000,
  writeConcern: { w: 'majority' }
})));

export default { fetch: handler };
