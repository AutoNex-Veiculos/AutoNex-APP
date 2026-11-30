import { assertCan, daysAgo, dateOffset, session, today, uid, wait } from '@/services/mock/store';
import { isValidIsoDate } from '@/utils/format';
import { createPersistentList } from '@/services/mock/persistence';
import { forceVehicleStatus, loadVehicleData, persistVehicleData, vehicleLabel, vehicleRecord } from '@/services/mock/vehicles.mock';
import { createReceivableForSale, loadFinanceData, persistFinanceData } from '@/services/mock/finance.mock';
import { createDeliveryCase, loadAfterSalesData, persistAfterSalesData } from '@/services/mock/aftersales.mock';
import { attachProposalToLead, listCustomers, loadCrmData, markLeadWon, persistCrmData, validateLeadForProposal, validateLeadForSale } from '@/services/mock/crm.mock';
import { can } from '@/utils/permissions';
import {
  ACTION_LABELS,
  ACTION_PERMISSION,
  ACTION_RESULT,
  COMMISSION_RATE,
  DISCOUNT_LIMIT_PERCENT,
  STATUS_ACTIONS,
} from '@/constants/sales';
import type { Proposal, ProposalAction, ProposalPayload, Sale, SalePaymentPlan } from '@/types/sales';

// Propostas e vendas de demonstração ficam salvas no dispositivo.
type DbProposal = Proposal & { companyId: string };
type DbSale = Sale & { companyId: string };

const ev = (days: number, text: string) => ({ at: daysAgo(days), text });

const proposalStore = createPersistentList<DbProposal>('sales-proposals', [
  { id: 'p1', companyId: 'c1', customerId: 'cu2', customerName: 'Fernanda Lima', vehicleId: 'v3', vehicleLabel: 'Volkswagen T-Cross Highline 250 TSI 2022', sellerName: 'Rafael Souza', listedPrice: 124900, offeredValue: 119900, paymentCondition: 'Financiamento', validUntil: dateOffset(6), status: 'DRAFT', requiresApproval: false, history: [ev(1, 'Proposta criada por Rafael Souza.')], createdAt: daysAgo(1) },
  { id: 'p2', companyId: 'c1', customerId: 'cu3', customerName: 'Transportes Aurora Ltda', vehicleId: 'v4', vehicleLabel: 'Fiat Toro Volcano 2.0 Diesel 4x4 2021', sellerName: 'Juliana Prado', listedPrice: 139900, offeredValue: 126000, paymentCondition: 'À vista', validUntil: dateOffset(4), status: 'SENT', requiresApproval: true, history: [ev(5, 'Proposta criada por Juliana Prado.'), ev(4, 'Desconto aprovado por Carlos Mendes.'), ev(3, 'Proposta enviada ao cliente.')], createdAt: daysAgo(5) },
  { id: 'p3', companyId: 'c1', customerId: 'cu1', customerName: 'Marcos Oliveira', vehicleId: 'v2', vehicleLabel: 'Honda Civic Touring 1.5 Turbo 2019', sellerName: 'Rafael Souza', listedPrice: 109900, offeredValue: 107500, paymentCondition: 'À vista com troca', tradeIn: 'Fiat Argo 2018, 60 mil km', validUntil: dateOffset(2), status: 'ACCEPTED', requiresApproval: false, history: [ev(7, 'Proposta criada por Rafael Souza.'), ev(6, 'Proposta enviada ao cliente.'), ev(2, 'Cliente aceitou. Veículo reservado.')], createdAt: daysAgo(7) },
  { id: 'p4', companyId: 'c1', customerId: 'cu7', customerName: 'Aline Barros', vehicleId: 'v7', vehicleLabel: 'Hyundai HB20 Comfort 1.0 2019', sellerName: 'Rafael Souza', listedPrice: 51900, offeredValue: 50900, paymentCondition: 'Financiamento', validUntil: dateOffset(-12), status: 'CONVERTED', requiresApproval: false, history: [ev(18, 'Proposta criada por Rafael Souza.'), ev(14, 'Cliente aceitou. Veículo reservado.'), ev(12, 'Venda fechada.')], createdAt: daysAgo(18), saleId: 's1' },
]);

const saleStore = createPersistentList<DbSale>('sales-records', [
  { id: 's1', companyId: 'c1', proposalId: 'p4', customerName: 'Aline Barros', vehicleId: 'v7', vehicleLabel: 'Hyundai HB20 Comfort 1.0 2019', sellerName: 'Rafael Souza', saleValue: 50900, commissionRate: COMMISSION_RATE, commission: 1018, closedAt: daysAgo(12), paymentCondition: 'Financiamento', acquisitionCostSnapshot: 44000, extraCostsSnapshot: 1500, estimatedProfit: 4382, marginPercent: 8.61 },
]);
const proposals = proposalStore.data;
const sales = saleStore.data;

const strip = ({ companyId: _c, ...rest }: DbProposal): Proposal => rest;
const stripSale = ({ companyId: _c, ...rest }: DbSale): Sale => rest;
const discountPercent = (listed: number, offered: number) => ((listed - offered) / listed) * 100;

export async function listProposals(): Promise<Proposal[]> {
  await wait();
  const { user, companyId } = await session();
  assertCan(user.role, 'sales', 'Você não tem permissão para ver vendas.');
  await proposalStore.load();
  return proposals.filter((p) => p.companyId === companyId).map(strip).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getProposal(id: string): Promise<Proposal> {
  await wait(200);
  const { user, companyId } = await session();
  assertCan(user.role, 'sales', 'Você não tem permissão para ver vendas.');
  await proposalStore.load();
  const found = proposals.find((p) => p.id === id && p.companyId === companyId);
  if (!found) throw new Error('Proposta não encontrada.');
  return strip(found);
}

export async function listSales(): Promise<Sale[]> {
  await wait();
  const { user, companyId } = await session();
  assertCan(user.role, 'sales', 'Você não tem permissão para ver vendas.');
  await saleStore.load();
  const canViewCosts = can(user.role, 'vehicles:costs');
  return sales
    .filter((sale) => sale.companyId === companyId)
    .sort((a, b) => b.closedAt.localeCompare(a.closedAt))
    .map((sale) => {
      const result = stripSale(sale);
      if (!canViewCosts) {
        delete result.acquisitionCostSnapshot;
        delete result.extraCostsSnapshot;
        delete result.estimatedProfit;
        delete result.marginPercent;
      }
      return result;
    });
}

export async function createProposal(payload: ProposalPayload): Promise<Proposal> {
  await wait();
  const { user, companyId } = await session();
  assertCan(user.role, 'sales', 'Você não tem permissão para criar propostas.');
  await Promise.all([proposalStore.load(), loadCrmData(), loadVehicleData()]);
  const vehicle = vehicleRecord(companyId, payload.vehicleId);
  if (!vehicle) throw new Error('Veículo não encontrado.');
  if (vehicle.status !== 'AVAILABLE' && vehicle.status !== 'NEGOTIATING') {
    throw new Error('Só é possível propor venda de veículos disponíveis ou em negociação.');
  }
  const customer = (await listCustomers()).find((c) => c.id === payload.customerId);
  if (!customer) throw new Error('Cliente não encontrado.');
  if (
    !Number.isFinite(payload.offeredValue) ||
    payload.offeredValue <= 0 ||
    Math.abs(payload.offeredValue * 100 - Math.round(payload.offeredValue * 100)) > 1e-8
  ) {
    throw new Error('O valor da proposta deve ser maior que zero e ter até duas casas decimais.');
  }
  if (payload.validUntil < today()) throw new Error('A validade não pode estar no passado.');
  if (payload.leadId) validateLeadForProposal(companyId, payload.leadId, payload.customerId);

  const requiresApproval = discountPercent(vehicle.price, payload.offeredValue) > DISCOUNT_LIMIT_PERCENT;
  const created: DbProposal = {
    ...payload,
    id: uid('p'),
    companyId,
    customerName: customer.name,
    vehicleLabel: vehicleLabel(companyId, vehicle.id),
    sellerName: user.name,
    listedPrice: vehicle.price,
    status: requiresApproval ? 'PENDING_APPROVAL' : 'DRAFT',
    requiresApproval,
    history: [
      { at: new Date().toISOString(), text: `Proposta criada por ${user.name}.` },
      ...(requiresApproval ? [{ at: new Date().toISOString(), text: `Desconto acima de ${DISCOUNT_LIMIT_PERCENT}%: aguardando aprovação.` }] : []),
    ],
    createdAt: new Date().toISOString(),
  };
  proposals.push(created);
  if (created.leadId) attachProposalToLead(companyId, created.leadId, created.customerId, created.id, user.name);
  await Promise.all([proposalStore.save(), ...(created.leadId ? [persistCrmData()] : [])]);
  return strip(created);
}

export async function runProposalAction(
  id: string,
  action: ProposalAction,
  paymentPlan?: SalePaymentPlan,
): Promise<Proposal> {
  await wait(250);
  const { user, companyId } = await session();
  assertCan(user.role, 'sales', 'Você não tem permissão para alterar propostas.');
  const permission = ACTION_PERMISSION[action];
  if (permission) assertCan(user.role, permission, 'Só gerente ou proprietário pode aprovar descontos.');

  await Promise.all([proposalStore.load(), loadVehicleData()]);
  const proposal = proposals.find((p) => p.id === id && p.companyId === companyId);
  if (!proposal) throw new Error('Proposta não encontrada.');
  if (proposal.saleId && action === 'close') throw new Error('Esta venda já foi fechada.');
  if (!STATUS_ACTIONS[proposal.status].includes(action)) throw new Error('Esta ação não é permitida no status atual da proposta.');
  if (action === 'close') {
    if (!paymentPlan) throw new Error('Informe as condições de pagamento para fechar a venda.');
    if (
      !Number.isFinite(paymentPlan.downPayment) ||
      !Number.isFinite(paymentPlan.tradeInCredit) ||
      paymentPlan.downPayment < 0 ||
      paymentPlan.tradeInCredit < 0 ||
      paymentPlan.downPayment + paymentPlan.tradeInCredit > proposal.offeredValue ||
      Math.abs(paymentPlan.downPayment * 100 - Math.round(paymentPlan.downPayment * 100)) > 1e-8 ||
      Math.abs(paymentPlan.tradeInCredit * 100 - Math.round(paymentPlan.tradeInCredit * 100)) > 1e-8
    ) {
      throw new Error('Entrada e crédito da troca devem estar dentro do valor da venda e usar até duas casas decimais.');
    }
    if (proposal.tradeIn && paymentPlan.tradeInCredit <= 0) {
      throw new Error('Informe o valor de crédito do veículo recebido na troca.');
    }
    if (!proposal.tradeIn && paymentPlan.tradeInCredit > 0) {
      throw new Error('Não é possível informar crédito de troca sem um veículo registrado na proposta.');
    }
    if (!Number.isInteger(paymentPlan.installments) || paymentPlan.installments < 1 || paymentPlan.installments > 60) {
      throw new Error('O número de parcelas deve estar entre 1 e 60.');
    }
    const balanceCents = Math.round((proposal.offeredValue - paymentPlan.downPayment - paymentPlan.tradeInCredit) * 100);
    if (balanceCents > 0 && paymentPlan.installments > balanceCents) {
      throw new Error('O número de parcelas não pode exceder os centavos do saldo a receber.');
    }
    if (!isValidIsoDate(paymentPlan.firstDueDate) || paymentPlan.firstDueDate < today()) {
      throw new Error('Informe um primeiro vencimento válido, hoje ou no futuro.');
    }
    await Promise.all([
      saleStore.load(),
      loadFinanceData(),
      loadAfterSalesData(),
      ...(proposal.leadId ? [loadCrmData()] : []),
    ]);
  }

  const vehicle = vehicleRecord(companyId, proposal.vehicleId);
  if (!vehicle) throw new Error('Veículo não encontrado.');
  if (action === 'close' && proposal.leadId) validateLeadForSale(companyId, proposal.leadId);
  const at = new Date().toISOString();
  let vehicleChanged = false;

  if (action === 'accept') {
    if (vehicle.status !== 'AVAILABLE' && vehicle.status !== 'NEGOTIATING') {
      throw new Error('O veículo não está mais disponível para reserva.');
    }
    forceVehicleStatus(companyId, vehicle.id, 'RESERVED');
    vehicleChanged = true;
  }

  if (action === 'cancel' && proposal.status === 'ACCEPTED' && vehicle.status === 'RESERVED') {
    forceVehicleStatus(companyId, vehicle.id, 'AVAILABLE');
    vehicleChanged = true;
  }

  if (action === 'close') {
    const plan = paymentPlan;
    if (!plan) throw new Error('Informe as condições de pagamento para fechar a venda.');
    if (vehicle.status === 'SOLD') throw new Error('Este veículo já foi vendido.');
    if (vehicle.status !== 'RESERVED') throw new Error('O veículo não está mais reservado para esta proposta.');
    const acquisitionCostSnapshot = vehicle.acquisitionCost;
    const extraCostsSnapshot = vehicle.extraCosts ?? 0;
    const saleValue = proposal.offeredValue;
    const commission = Math.round(saleValue * COMMISSION_RATE * 100) / 100;
    const profitability =
      acquisitionCostSnapshot === undefined
        ? {}
        : {
            acquisitionCostSnapshot,
            extraCostsSnapshot,
            estimatedProfit: Math.round((saleValue - acquisitionCostSnapshot - extraCostsSnapshot - commission) * 100) / 100,
            marginPercent: Math.round(((saleValue - acquisitionCostSnapshot - extraCostsSnapshot - commission) / saleValue) * 10000) / 100,
          };
    const sale: DbSale = {
      id: uid('s'),
      companyId,
      proposalId: proposal.id,
      customerName: proposal.customerName,
      vehicleId: proposal.vehicleId,
      vehicleLabel: proposal.vehicleLabel,
      sellerName: proposal.sellerName,
      saleValue,
      commissionRate: COMMISSION_RATE,
      commission,
      closedAt: at,
      paymentCondition: proposal.paymentCondition,
      paymentPlan: { ...plan },
      ...profitability,
    };
    sales.push(sale);
    forceVehicleStatus(companyId, vehicle.id, 'SOLD');
    vehicleChanged = true;
    createReceivableForSale(companyId, stripSale(sale), plan);
    createDeliveryCase(companyId, stripSale(sale));
    proposal.saleId = sale.id;
    if (proposal.leadId) markLeadWon(companyId, proposal.leadId, user.name);
  }

  proposal.status = ACTION_RESULT[action];
  proposal.history.push({ at, text: `${ACTION_LABELS[action]} por ${user.name}.` });
  const saves: Promise<void>[] = [proposalStore.save()];
  if (vehicleChanged) saves.push(persistVehicleData());
  if (action === 'close') {
    saves.push(saleStore.save(), persistFinanceData(), persistAfterSalesData());
    if (proposal.leadId) saves.push(persistCrmData());
  }
  await Promise.all(saves);
  return strip(proposal);
}
