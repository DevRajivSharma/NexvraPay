import NexvraPay from 'nexvrapay';

const nexvra = new NexvraPay({
  apiKey: process.env.NEXVRAPAY_API_KEY!,
  apiSecret: process.env.NEXVRAPAY_API_SECRET!
});

export async function POST(req: Request): Promise<Response> {
  const body = (await req.json()) as { orderId: string; amountPaise: number };
  const created = await nexvra.payments.create({
    orderId: body.orderId,
    amountPaise: body.amountPaise,
    idempotencyKey: `nextjs_${body.orderId}`
  });
  return Response.json({ checkoutUrl: created.checkoutUrl, paymentId: created.payment.id }, { status: 201 });
}
