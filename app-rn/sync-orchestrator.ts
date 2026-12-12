export type BidirectionalSyncResult = {
  uploadError: unknown | null;
  pullSucceeded: boolean;
  mergeSucceeded: boolean;
};

/**
 * Upload and download are independent directions. A blocked local outbox item
 * must never prevent the employee app from receiving manager/server changes.
 */
export async function runBidirectionalSync(
  uploadPending: () => Promise<void>,
  pullFromServer: () => Promise<boolean | void>,
  mergeIntoLocal: () => Promise<boolean>,
): Promise<BidirectionalSyncResult> {
  let uploadError: unknown | null = null;

  try {
    await uploadPending();
  } catch (error) {
    uploadError = error;
  }

  const pullSucceeded = (await pullFromServer()) === true;
  if (!pullSucceeded) {
    return { uploadError, pullSucceeded: false, mergeSucceeded: false };
  }

  const mergeSucceeded = await mergeIntoLocal();
  return { uploadError, pullSucceeded: true, mergeSucceeded };
}
