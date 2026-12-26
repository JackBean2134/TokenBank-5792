import { type Address, type WalletClient, encodeFunctionData } from 'viem';
import { sendCalls, waitForCallsStatus } from 'viem/actions';
import { ERC20_ABI, TOKEN_BANK_ABI } from './abis';

export interface SendApproveAndDepositParams {
  walletClient: WalletClient;
  account: Address;
  tokenAddress: Address;
  bankAddress: Address;
  amount: bigint;
}

/**
 * 利用 EIP-5792 wallet_sendCalls 批量发送 approve + deposit 两个调用
 * 一次钱包确认（原子批处理）完成授权与存入
 * 说明：forceAtomic: true 对应 EIP-5792 的 atomicRequired: true
 */
export async function sendApproveAndDepositCalls({
  walletClient,
  account,
  tokenAddress,
  bankAddress,
  amount,
}: SendApproveAndDepositParams): Promise<{ id: string }> {
  const result = await sendCalls(walletClient, {
    account,
    forceAtomic: true,
    calls: [
      {
        to: tokenAddress,
        data: encodeFunctionData({
          abi: ERC20_ABI,
          functionName: 'approve',
          args: [bankAddress, amount],
        }),
      },
      {
        to: bankAddress,
        data: encodeFunctionData({
          abi: TOKEN_BANK_ABI,
          functionName: 'deposit',
          args: [amount],
        }),
      },
    ],
  });

  return result;
}

/** 等待 sendCalls 批次执行完成（wallet_getCallsStatus） */
export async function waitForBatchStatus(walletClient: WalletClient, callId: string) {
  try {
    return await waitForCallsStatus(walletClient, { id: callId });
  } catch (error) {
    console.warn('waitForCallsStatus 警告 (可能钱包未完全实现 getCallsStatus):', error);
    await new Promise((resolve) => setTimeout(resolve, 3000));
    return null;
  }
}
