import NexvraPay, { CreatePaymentResponse, NexvraPayError } from 'nexvrapay';

async function run(): Promise<void> {
  const nexvra = new NexvraPay({
    apiKey: process.env.NEXVRAPAY_API_KEY!,
    apiSecret: process.env.NEXVRAPAY_API_SECRET!,
    baseUrl: process.env.NEXVRAPAY_API_BASE_URL || 'http://localhost:4000'
  });

  try {
    const res: CreatePaymentResponse = await nexvra.payments.create({
      amountPaise: 10000,
      orderId: `ORD_TS_${Date.now()}`,
      idempotencyKey: `idem_ts_${Date.now()}`
    });
    console.log('TS Payment:', res.payment.id, res.payment.status);
  } catch (err) {
    if (err instanceof NexvraPayError) {
      console.error('NexvraPay API Error:', err.code, err.statusCode, err.message);
    }
  }
}

run();
