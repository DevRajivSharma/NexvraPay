import express from 'express';
import NexvraPay from 'nexvrapay';

const app = express();
const nexvra = new NexvraPay({
  apiKey: process.env.NEXVRAPAY_API_KEY,
  apiSecret: process.env.NEXVRAPAY_API_SECRET,
  baseUrl: process.env.NEXVRAPAY_API_BASE_URL || 'http://localhost:4000'
});

const processedEventIds = new Set();
const orders = new Map();

// Webhook route MUST receive raw body BEFORE express.json() parses it
app.post('/webhooks/nexvrapay', express.raw({ type: 'application/json' }), async (req, res) => {
  const sig = req.header('x-nexvrapay-signature') || req.header('x-rgs-signature') || '';
  try {
    const event = NexvraPay.constructWebhookEvent(
      req.body,
      sig,
      process.env.NEXVRAPAY_WEBHOOK_SECRET || 'whsec_test'
    );

    if (processedEventIds.has(event.id)) {
      return res.status(200).json({ received: true, duplicate: true });
    }

    const orderId = event.data?.orderId;
    const order = orders.get(orderId);
    if (order && event.data?.amountPaise === order.amountPaise && event.environment === 'SANDBOX') {
      order.status = event.data?.status || order.status;
    }

    processedEventIds.add(event.id);
    return res.status(200).json({ received: true });
  } catch {
    return res.status(400).json({ error: 'Invalid webhook signature' });
  }
});

app.use(express.json());

app.post('/checkout', async (req, res) => {
  const orderId = req.body.orderId || `ORD_${Date.now()}`;
  const amountPaise = Number(req.body.amountPaise || 49900);
  orders.set(orderId, { orderId, amountPaise, status: 'PENDING' });

  const payment = await nexvra.payments.create({
    amountPaise,
    orderId,
    idempotencyKey: `${orderId}_payment`
  });

  res.status(201).json({
    orderId,
    paymentId: payment.payment.id,
    checkoutUrl: payment.checkoutUrl
  });
});

const port = Number(process.env.PORT || 3099);
app.listen(port, () => console.log(`Express example listening on http://localhost:${port}`));
