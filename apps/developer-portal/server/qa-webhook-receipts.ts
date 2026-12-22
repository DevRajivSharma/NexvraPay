import { MongoServerError, type MongoClient } from 'mongodb';

const DAY_MS = 24 * 60 * 60 * 1000;

export type ReceiptStatus = 'processed' | 'duplicate' | 'retry_requested';
export type RecordReceipt = (eventId: string, failFirst: boolean) => Promise<ReceiptStatus>;

interface Receipt {
  _id: string;
  processed: boolean;
  expiresAt: Date;
}

export function createQaReceiptStore(client: MongoClient): RecordReceipt {
  const receipts = client.db('nexvrapay_webhook_qa').collection<Receipt>('receipts');
  let ttlIndex: Promise<string> | undefined;

  return async (eventId, failFirst) => {
    ttlIndex ??= receipts.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch((error) => {
      ttlIndex = undefined;
      throw error;
    });
    await ttlIndex;

    try {
      await receipts.insertOne({
        _id: eventId,
        processed: !failFirst,
        expiresAt: new Date(Date.now() + DAY_MS)
      });
      return failFirst ? 'retry_requested' : 'processed';
    } catch (error) {
      if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
    }

    // The first delivery that finds a pending receipt claims processing atomically.
    const { modifiedCount } = await receipts.updateOne({ _id: eventId, processed: false }, {
      $set: { processed: true }
    });
    return modifiedCount === 1 ? 'processed' : 'duplicate';
  };
}
