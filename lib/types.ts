import type { Category, TxStatus } from "./catalog";
export type { Category, TxStatus };

export interface WalletTx {
  id: string;
  reference: string;
  category: Category | "wallet";
  description: string;
  amount: number; // NGN, positive = purchase price / deposit amount
  kind: "purchase" | "deposit" | "refund" | "payme_in" | "payme_out";
  status: TxStatus;
  recipient: string;
  serviceLabel?: string;
  token?: string;
  pin?: string;
  serial?: string;
  createdAt: string;
}

