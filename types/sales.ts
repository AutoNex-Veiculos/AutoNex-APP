export type ProposalStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'SENT'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'CONVERTED'
  | 'CANCELED';

export type ProposalAction = 'approve' | 'send' | 'accept' | 'reject' | 'cancel' | 'close';

export interface ProposalEvent {
  at: string;
  text: string;
}

export interface Proposal {
  id: string;
  leadId?: string;
  customerId: string;
  customerName: string;
  vehicleId: string;
  vehicleLabel: string;
  sellerName: string;
  listedPrice: number;
  offeredValue: number;
  paymentCondition: string;
  tradeIn?: string;
  validUntil: string;
  notes?: string;
  status: ProposalStatus;
  requiresApproval: boolean;
  history: ProposalEvent[];
  createdAt: string;
  saleId?: string;
}

export interface ProposalPayload {
  leadId?: string;
  customerId: string;
  vehicleId: string;
  offeredValue: number;
  paymentCondition: string;
  tradeIn?: string;
  validUntil: string;
  notes?: string;
}

export interface SalePaymentPlan {
  downPayment: number;
  tradeInCredit: number;
  installments: number;
  firstDueDate: string;
}

export interface Sale {
  id: string;
  proposalId: string;
  customerName: string;
  vehicleId: string;
  vehicleLabel: string;
  sellerName: string;
  saleValue: number;
  commissionRate: number;
  commission: number;
  closedAt: string;
  paymentCondition?: string;
  paymentPlan?: SalePaymentPlan;
  acquisitionCostSnapshot?: number;
  extraCostsSnapshot?: number;
  estimatedProfit?: number;
  marginPercent?: number;
}
