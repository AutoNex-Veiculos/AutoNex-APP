import { z } from 'zod';
import { PAYMENT_CONDITIONS } from '@/constants/sales';
import { isValidIsoDate, parseNumber, todayIso } from '@/utils/format';

export const proposalSchema = z.object({
  customerId: z.string().min(1, 'Escolha o cliente'),
  vehicleId: z.string().min(1, 'Escolha o veículo'),
  offeredValue: z.string().refine((value) => {
    const amount = parseNumber(value);
    return amount !== null && amount > 0 && Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-8;
  }, 'Informe um valor válido, maior que zero e com até duas casas decimais'),
  paymentCondition: z.enum(PAYMENT_CONDITIONS as [string, ...string[]]),
  tradeIn: z.string().trim(),
  validUntil: z
    .string()
    .refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)), 'Use o formato AAAA-MM-DD')
    .refine((v) => v >= new Date().toISOString().slice(0, 10), 'A validade não pode estar no passado'),
  notes: z.string().trim(),
});

export type ProposalFormInput = z.infer<typeof proposalSchema>;

export const saleClosureSchema = z.object({
  downPayment: z.string().refine((value) => {
    const amount = parseNumber(value);
    return amount !== null && Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-8;
  }, 'Informe uma entrada válida, com até duas casas decimais'),
  tradeInCredit: z.string().refine((value) => {
    const amount = parseNumber(value);
    return amount !== null && Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-8;
  }, 'Informe um crédito de troca válido, com até duas casas decimais'),
  installments: z.string().refine(
    (value) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 60,
    'Use de 1 a 60 parcelas',
  ),
  firstDueDate: z
    .string()
    .refine(isValidIsoDate, 'Use uma data válida no formato AAAA-MM-DD')
    .refine((value) => value >= todayIso(), 'O primeiro vencimento não pode estar no passado'),
});

export type SaleClosureFormInput = z.infer<typeof saleClosureSchema>;
