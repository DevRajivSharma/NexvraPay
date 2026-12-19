import NexvraPay from 'nexvrapay';

const nexvra = new NexvraPay({
  apiKey: process.env.NEXVRAPAY_API_KEY,
  apiSecret: process.env.NEXVRAPAY_API_SECRET,
  baseUrl: process.env.NEXVRAPAY_API_BASE_URL || 'http://localhost:4000'
});

const payment = await nexvra.payments.create({
  amountPaise: 50000,
  orderId: `ORD_SBX_${Date.now()}`,
  idempotencyKey: `idem_sbx_${Date.now()}`
});

const emailOnly = await nexvra.sandbox.simulate({
  paymentId: payment.payment.id,
  scenario: 'EMAIL_ONLY'
});
console.log('After EMAIL_ONLY:', emailOnly.currentStatus);

const fullSuccess = await nexvra.sandbox.simulate({
  paymentId: payment.payment.id,
  scenario: 'DUAL_SOURCE_SUCCESS'
});
console.log('After DUAL_SOURCE_SUCCESS:', fullSuccess.currentStatus);
