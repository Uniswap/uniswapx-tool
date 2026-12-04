import {
  UniswapXOrder,
  UnsignedPriorityOrder,
  UnsignedV2DutchOrder,
  UnsignedV3DutchOrder,
} from '@uniswap/uniswapx-sdk';
import { BigNumber, utils, Wallet } from 'ethers';

import { permit2Address } from './approve';

export type SignOrderOptions = {
  // The quote endpoints assign nonces deterministically (last posted order
  // nonce + 1), so every fresh quote for the same swapper carries the same
  // nonce until an order posts. Signing with a fresh random nonce (the
  // default) keeps retries from reverting with NonceUsed once a previous
  // submission consumed the quoted nonce.
  readonly keepServerNonce?: boolean;
};

function freshNonce(): string {
  return BigNumber.from(utils.randomBytes(32)).toString();
}

export async function signV2Order(
  encodedOrder: string,
  wallet: Wallet,
  chainId: number,
  options: SignOrderOptions = {}
): Promise<{
  readonly serializedOrder: string;
  readonly hash: string;
  readonly signature: string;
}> {
  const parsed = UnsignedV2DutchOrder.parse(
    encodedOrder,
    chainId,
    permit2Address(chainId)
  );
  const order = options.keepServerNonce
    ? parsed
    : UnsignedV2DutchOrder.fromJSON(
        Object.assign(parsed.toJSON(), { nonce: freshNonce() }),
        chainId
      );
  const signature = await signOrder(order, wallet);
  const serializedOrder = order.serialize();
  const hash = order.hash();
  return { serializedOrder, hash, signature };
}

export async function signV3Order(
  encodedOrder: string,
  wallet: Wallet,
  chainId: number,
  options: SignOrderOptions = {}
): Promise<{
  readonly serializedOrder: string;
  readonly hash: string;
  readonly signature: string;
}> {
  const parsed = UnsignedV3DutchOrder.parse(
    encodedOrder,
    chainId,
    permit2Address(chainId)
  );
  const order = options.keepServerNonce
    ? parsed
    : UnsignedV3DutchOrder.fromJSON(
        Object.assign(parsed.toJSON(), { nonce: freshNonce() }),
        chainId
      );
  const signature = await signOrder(order, wallet);
  const serializedOrder = order.serialize();
  const hash = order.hash();
  return { serializedOrder, hash, signature };
}

export async function signPriorityOrder(
  encodedOrder: string,
  wallet: Wallet,
  chainId: number,
  options: SignOrderOptions = {}
): Promise<{
  readonly serializedOrder: string;
  readonly hash: string;
  readonly signature: string;
}> {
  const parsed = UnsignedPriorityOrder.parse(
    encodedOrder,
    chainId,
    permit2Address(chainId)
  );
  const order = options.keepServerNonce
    ? parsed
    : UnsignedPriorityOrder.fromJSON(
        Object.assign(parsed.toJSON(), { nonce: freshNonce() }),
        chainId
      );
  const signature = await signOrder(order, wallet);
  const serializedOrder = order.serialize();
  const hash = order.hash();
  return { serializedOrder, hash, signature };
}

async function signOrder(
  order: UniswapXOrder,
  wallet: Wallet
): Promise<string> {
  if (
    order.info.swapper.toLowerCase() != wallet.address.toLowerCase() ||
    order.info.outputs.some(
      (output) => output.recipient.toLowerCase() != wallet.address.toLowerCase()
    )
  ) {
    throw new Error(
      `Swapper address ${order.info.swapper} does not match wallet address ${wallet.address} or wallet is not recipient of outputs.`
    );
  }

  const { domain, types, values } = order.permitData();
  return await wallet._signTypedData(domain, types, values);
}
