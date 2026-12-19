const NexvraPay = require('nexvrapay');

async function main() {
  const client = new NexvraPay({
    apiKey: process.env.NEXVRAPAY_API_KEY,
    apiSecret: process.env.NEXVRAPAY_API_SECRET,
    baseUrl: process.env.NEXVRAPAY_API_BASE_URL || 'http://localhost:4000'
  });

  const created = await client.payments.create({
    amountPaise: 25000,
    orderId: `ORD_CJS_${Date.now()}`,
    idempotencyKey: `idem_cjs_${Date.now()}`
  });

  console.log('CJS Payment ID:', created.payment.id, 'Status:', created.payment.status);
}

main().catch((err) => {
  console.error(err.name, err.code, err.message);
  process.exit(1);
});
