import NexvraPay from 'nexvrapay';

const client = new NexvraPay({
  apiKey: process.env.NEXVRAPAY_API_KEY,
  apiSecret: process.env.NEXVRAPAY_API_SECRET,
  baseUrl: process.env.NEXVRAPAY_API_BASE_URL || 'http://localhost:4000'
});

const created = await client.payments.create({
  amountPaise: 49900,
  orderId: `ORD_ESM_${Date.now()}`,
  idempotencyKey: `idem_esm_${Date.now()}`,
  description: 'ESM Quickstart Test Payment'
});

console.log('Created payment:', created.payment.id, created.payment.environment, created.checkoutUrl);
