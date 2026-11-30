import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Screen } from '@/components/ui/Screen';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Txt } from '@/components/ui/Txt';
import { Button } from '@/components/ui/Button';
import { FormError } from '@/components/ui/FormError';
import { FormField } from '@/components/ui/FormControls';
import { ACTION_LABELS, ACTION_PERMISSION, DISCOUNT_LIMIT_PERCENT, PROPOSAL_STATUS_LABELS, PROPOSAL_STATUS_TONES, STATUS_ACTIONS } from '@/constants/sales';
import { useAuth } from '@/context/AuthContext';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { salesService } from '@/services/sales.service';
import { getErrorMessage } from '@/services/api';
import { can } from '@/utils/permissions';
import { addDaysIso, formatCurrency, formatCurrencyExact, formatDate, parseNumber } from '@/utils/format';
import { colors, spacing } from '@/constants/theme';
import { saleClosureSchema, type SaleClosureFormInput } from '@/utils/schemas/sales';
import type { ProposalAction, SalePaymentPlan } from '@/types/sales';

type ActionInput = { action: ProposalAction; paymentPlan?: SalePaymentPlan };

export default function ProposalDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isWide } = useBreakpoint();
  const { session } = useAuth();
  const [confirming, setConfirming] = useState<ProposalAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const closeForm = useForm<SaleClosureFormInput>({
    resolver: zodResolver(saleClosureSchema),
    defaultValues: { downPayment: '0', tradeInCredit: '0', installments: '1', firstDueDate: addDaysIso(3) },
  });
  const downPaymentInput = useWatch({ control: closeForm.control, name: 'downPayment' });
  const tradeInCreditInput = useWatch({ control: closeForm.control, name: 'tradeInCredit' });

  const query = useQuery({ queryKey: ['proposal', id], queryFn: () => salesService.getProposal(id), enabled: !!id });
  const run = useMutation({
    mutationFn: ({ action, paymentPlan }: ActionInput) => salesService.runAction(id, action, paymentPlan),
    onSuccess: (proposal) =>
      Promise.all([
        ...['proposal', 'proposals', 'sales', 'vehicles', 'entries', 'cases'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
        ...(proposal.leadId
          ? [
              queryClient.invalidateQueries({ queryKey: ['lead', proposal.leadId] }),
              queryClient.invalidateQueries({ queryKey: ['leads'] }),
            ]
          : []),
      ]),
  });

  const back = <BackLink href="/sales" label="Voltar às vendas" />;
  if (query.isLoading) return <Screen>{back}<Txt variant="small">Carregando…</Txt></Screen>;
  if (query.isError || !query.data) return <Screen>{back}<FormError message={query.error ? getErrorMessage(query.error) : 'Proposta não encontrada.'} /></Screen>;

  const p = query.data;
  const role = session?.user.role;
  const canViewFinance = can(role, 'finance');
  const canViewAftersales = can(role, 'aftersales');
  const actions = STATUS_ACTIONS[p.status].filter((a) => {
    const permission = ACTION_PERMISSION[a];
    return !permission || can(role, permission);
  });
  const discount = ((p.listedPrice - p.offeredValue) / p.listedPrice) * 100;

  async function applyAction(action: ProposalAction, paymentPlan?: SalePaymentPlan) {
    setError(null);
    try {
      await run.mutateAsync({ action, paymentPlan });
      setConfirming(null);
    } catch (e) {
      setError(getErrorMessage(e));
    }
  }

  async function confirm() {
    if (!confirming) return;
    if (confirming !== 'close') {
      await applyAction(confirming);
      return;
    }

    await closeForm.handleSubmit(async (values) => {
      const downPayment = parseNumber(values.downPayment);
      const tradeInCredit = parseNumber(values.tradeInCredit);
      if (downPayment === null || tradeInCredit === null || downPayment + tradeInCredit > p.offeredValue) {
        setError('Entrada e crédito da troca não podem ser maiores que o valor da venda.');
        return;
      }
      if (p.tradeIn && tradeInCredit <= 0) {
        setError('Informe o valor de crédito do veículo recebido na troca.');
        return;
      }
      const balanceCents = Math.round((p.offeredValue - downPayment - tradeInCredit) * 100);
      if (balanceCents > 0 && Number(values.installments) > balanceCents) {
        setError('O número de parcelas não pode exceder os centavos do saldo a receber.');
        return;
      }
      await applyAction('close', {
        downPayment,
        tradeInCredit,
        installments: Number(values.installments),
        firstDueDate: values.firstDueDate,
      });
    })();
  }

  const downPayment = parseNumber(downPaymentInput) ?? 0;
  const tradeInCredit = parseNumber(tradeInCreditInput) ?? 0;
  const remainingBalance = Math.max(0, p.offeredValue - downPayment - tradeInCredit);

  const rows: [string, string][] = [
    ['Cliente', p.customerName],
    ['Veículo', p.vehicleLabel],
    ['Vendedor', p.sellerName],
    ['Preço de tabela', formatCurrency(p.listedPrice)],
    ['Valor da proposta', formatCurrency(p.offeredValue)],
    ['Desconto', `${discount.toFixed(1).replace('.', ',')}%`],
    ['Pagamento', p.paymentCondition],
    ...(p.tradeIn ? ([['Na troca', p.tradeIn]] as [string, string][]) : []),
    ['Válida até', formatDate(p.validUntil)],
  ];

  return (
    <Screen maxWidth={1000}>
      <View style={styles.header}>
        {back}
        <View style={styles.titleRow}>
          <Txt variant="displayL" accessibilityRole="header" style={styles.title}>Proposta de {p.customerName}</Txt>
          <Badge label={PROPOSAL_STATUS_LABELS[p.status]} tone={PROPOSAL_STATUS_TONES[p.status]} />
        </View>
      </View>

      <View style={[styles.columns, isWide ? styles.columnsWide : null]}>
        <View style={[styles.col, isWide ? styles.colWide : null]}>
          <Card>
            <Txt variant="heading">Condições</Txt>
            {rows.map(([label, value]) => (
              <View key={label} style={styles.row}>
                <Txt variant="small">{label}</Txt>
                <Txt variant="label" style={styles.value}>{value}</Txt>
              </View>
            ))}
            {p.notes ? <Txt variant="small">Observações: {p.notes}</Txt> : null}
            {p.requiresApproval ? <Txt variant="caption">Desconto acima de {DISCOUNT_LIMIT_PERCENT}%: exige aprovação de gerente ou proprietário.</Txt> : null}
          </Card>

          {actions.length > 0 ? (
            <Card>
              <Txt variant="heading">Próximos passos</Txt>
              <FormError message={error} />
              {confirming ? (
                <View style={styles.confirm}>
                  <Txt variant="body">Confirmar: {ACTION_LABELS[confirming].toLowerCase()}?</Txt>
                  {confirming === 'close' ? <Txt variant="caption">O veículo será marcado como vendido, o plano de recebimentos será gerado no financeiro e um atendimento de entrega será aberto.</Txt> : null}
                  {confirming === 'close' ? (
                    <View style={styles.paymentPlan}>
                      <Txt variant="label">Condições da venda</Txt>
                      <Txt variant="small">Valor total: {formatCurrency(p.offeredValue)}</Txt>
                      <FormField
                        control={closeForm.control}
                        name="downPayment"
                        label="Entrada em dinheiro (R$)"
                        keyboardType="decimal-pad"
                        placeholder="0,00"
                      />
                      {p.tradeIn ? (
                        <>
                          <Txt variant="small">Veículo na troca: {p.tradeIn}</Txt>
                          <FormField
                            control={closeForm.control}
                            name="tradeInCredit"
                            label="Crédito da troca (R$)"
                            keyboardType="decimal-pad"
                            placeholder="0,00"
                          />
                          <Txt variant="caption">O veículo recebido na troca precisa ser cadastrado no estoque separadamente.</Txt>
                        </>
                      ) : null}
                      <FormField
                        control={closeForm.control}
                        name="installments"
                        label="Parcelas do saldo (1 a 60)"
                        keyboardType="number-pad"
                      />
                      <FormField
                        control={closeForm.control}
                        name="firstDueDate"
                        label="Primeiro vencimento (AAAA-MM-DD)"
                        placeholder={addDaysIso(3)}
                      />
                      <Txt variant="caption">
                        Saldo a receber: {formatCurrencyExact(remainingBalance)}. Entrada e parcelas serão lançadas como pendentes, com vencimentos mensais.
                      </Txt>
                      <Txt variant="caption">O plano não calcula juros; informe as condições finais acordadas com o cliente.</Txt>
                      {downPayment + tradeInCredit > p.offeredValue ? (
                        <Txt variant="small" color={colors.danger}>Entrada e crédito da troca excedem o valor da venda.</Txt>
                      ) : null}
                    </View>
                  ) : null}
                  <View style={styles.actions}>
                    <Button label="Confirmar" size="sm" loading={run.isPending} onPress={() => void confirm()} />
                    <Button label="Voltar" variant="secondary" size="sm" onPress={() => setConfirming(null)} />
                  </View>
                </View>
              ) : (
                <View style={styles.actions}>
                  {actions.map((a) => (
                    <Button
                      key={a}
                      label={ACTION_LABELS[a]}
                      size="sm"
                      variant={a === 'close' ? 'primary' : a === 'cancel' || a === 'reject' ? 'danger' : 'secondary'}
                      onPress={() => {
                        setError(null);
                        if (a === 'close') {
                          closeForm.reset({
                            downPayment: '0',
                            tradeInCredit: '0',
                            installments: '1',
                            firstDueDate: addDaysIso(3),
                          });
                        }
                        setConfirming(a);
                      }}
                    />
                  ))}
                </View>
              )}
            </Card>
          ) : null}

          {p.status === 'CONVERTED' ? (
            <Card>
              <Txt variant="heading">Venda fechada</Txt>
              <Txt variant="small">O veículo foi baixado do estoque, os recebimentos estão no financeiro e a entrega foi aberta no pós-venda.</Txt>
              {canViewFinance || canViewAftersales ? (
                <View style={styles.actions}>
                  {canViewFinance ? <Button label="Ver financeiro" size="sm" variant="secondary" onPress={() => router.navigate('/finance')} /> : null}
                  {canViewAftersales ? <Button label="Ver pós-venda" size="sm" variant="secondary" onPress={() => router.navigate('/aftersales')} /> : null}
                </View>
              ) : null}
            </Card>
          ) : null}
        </View>

        <View style={[styles.col, isWide ? styles.colWide : null]}>
          <Card>
            <Txt variant="heading">Histórico</Txt>
            {[...p.history].reverse().map((e, i) => (
              <View key={`${e.at}-${i}`} style={styles.event}>
                <Txt variant="body">{e.text}</Txt>
                <Txt variant="caption">{formatDate(e.at)}</Txt>
              </View>
            ))}
          </Card>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 6 },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md },
  title: { flexShrink: 1 },
  columns: { gap: spacing.lg },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  col: { gap: spacing.lg },
  colWide: { flex: 1 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  value: { flexShrink: 1, textAlign: 'right' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  confirm: { gap: spacing.md },
  paymentPlan: { gap: spacing.sm },
  event: { gap: 2, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.line },
});
