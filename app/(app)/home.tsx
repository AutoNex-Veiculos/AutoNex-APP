import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Screen } from '@/components/ui/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FormError } from '@/components/ui/FormError';
import { ImageSlot } from '@/components/ui/ImageSlot';
import { Badge } from '@/components/ui/Badge';
import { Txt } from '@/components/ui/Txt';
import { Section } from '@/components/ui/Section';
import { Kpi, KpiRow } from '@/components/ui/Kpi';
import { ResponsiveGrid } from '@/components/ui/ResponsiveGrid';
import { ModuleCard } from '@/components/ui/ModuleCard';
import { VehicleCard } from '@/components/ui/VehicleCard';
import { useAuth } from '@/context/AuthContext';
import { ROLE_LABELS } from '@/constants/roles';
import { MODULES } from '@/constants/modules';
import { STOCK_VALUE_STATUSES } from '@/constants/vehicle';
import { images } from '@/constants/images';
import { colors, fill, fonts, spacing } from '@/constants/theme';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { vehicleService } from '@/services/vehicle.service';
import { crmService } from '@/services/crm.service';
import { salesService } from '@/services/sales.service';
import { financeService } from '@/services/finance.service';
import { aftersalesService } from '@/services/aftersales.service';
import { formatCurrency, todayIso } from '@/utils/format';
import { getErrorMessage } from '@/services/api';
import { can } from '@/utils/permissions';

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

export default function HomeScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { isWide } = useBreakpoint();
  const role = session?.user.role;

  const canViewVehicles = can(role, 'vehicles');
  const canViewLeads = can(role, 'customers');
  const canViewProposals = can(role, 'sales');
  const canViewEntries = can(role, 'finance');
  const canViewCases = can(role, 'aftersales');
  const canApproveSales = can(role, 'sales:approve');
  const vehiclesQ = useQuery({ queryKey: ['vehicles'], queryFn: vehicleService.list, enabled: canViewVehicles });
  const leadsQ = useQuery({ queryKey: ['leads'], queryFn: crmService.listLeads, enabled: canViewLeads });
  const proposalsQ = useQuery({ queryKey: ['proposals'], queryFn: salesService.listProposals, enabled: canViewProposals });
  const salesQ = useQuery({ queryKey: ['sales'], queryFn: salesService.listSales, enabled: canViewProposals });
  const entriesQ = useQuery({ queryKey: ['entries'], queryFn: financeService.list, enabled: canViewEntries });
  const casesQ = useQuery({ queryKey: ['cases'], queryFn: aftersalesService.list, enabled: canViewCases });

  if (!session) return null;
  const { user, company } = session;
  const firstName = user.name.split(' ')[0];
  const modules = MODULES.filter((m) => can(user.role, m.key));
  const vehicles = vehiclesQ.data ?? [];
  const featured = vehicles.filter((v) => v.status === 'AVAILABLE').slice(0, 3);
  const today = todayIso();
  const isRefreshing =
    (canViewVehicles && vehiclesQ.isRefetching) ||
    (canViewLeads && leadsQ.isRefetching) ||
    (canViewProposals && proposalsQ.isRefetching) ||
    (canViewProposals && salesQ.isRefetching) ||
    (canViewEntries && entriesQ.isRefetching) ||
    (canViewCases && casesQ.isRefetching);
  const dashboardError = [
    canViewVehicles && vehiclesQ.isError ? vehiclesQ.error : null,
    canViewLeads && leadsQ.isError ? leadsQ.error : null,
    canViewProposals && proposalsQ.isError ? proposalsQ.error : null,
    canViewProposals && salesQ.isError ? salesQ.error : null,
    canViewEntries && entriesQ.isError ? entriesQ.error : null,
    canViewCases && casesQ.isError ? casesQ.error : null,
  ].find((error) => error != null);
  const retryDashboard = () => {
    void Promise.all([
      ...(canViewVehicles ? [vehiclesQ.refetch()] : []),
      ...(canViewLeads ? [leadsQ.refetch()] : []),
      ...(canViewProposals ? [proposalsQ.refetch()] : []),
      ...(canViewProposals ? [salesQ.refetch()] : []),
      ...(canViewEntries ? [entriesQ.refetch()] : []),
      ...(canViewCases ? [casesQ.refetch()] : []),
    ]);
  };
  const monthKey = new Date().toISOString().slice(0, 7);
  const salesThisMonth = (salesQ.data ?? []).filter((sale) => sale.closedAt.slice(0, 7) === monthKey);
  const priorities: { key: string; title: string; count: number; route: '/sales' | '/finance' | '/aftersales' }[] = [];

  if (canApproveSales && proposalsQ.data) {
    const count = proposalsQ.data.filter((proposal) => proposal.status === 'PENDING_APPROVAL').length;
    if (count > 0) priorities.push({ key: 'approvals', title: 'Descontos aguardando aprovação', count, route: '/sales' });
  }
  if (canViewEntries && entriesQ.data) {
    const count = entriesQ.data.filter((entry) => entry.status === 'PENDING' && entry.dueDate < today).length;
    if (count > 0) priorities.push({ key: 'finance', title: 'Contas vencidas', count, route: '/finance' });
  }
  if (canViewCases && casesQ.data) {
    const count = casesQ.data.filter((caseItem) => caseItem.status !== 'DONE' && caseItem.dueDate < today).length;
    if (count > 0) priorities.push({ key: 'aftersales', title: 'Atendimentos atrasados', count, route: '/aftersales' });
  }
  const prioritiesLoaded =
    (!canApproveSales || proposalsQ.isSuccess) &&
    (!canViewEntries || entriesQ.isSuccess) &&
    (!canViewCases || casesQ.isSuccess);
  const hasPriorityAccess = canApproveSales || canViewEntries || canViewCases;
  const hasQuickActions =
    can(user.role, 'vehicles:write') || canViewLeads || canViewProposals || canViewCases;

  const kpis: { key: string; label: string; value: string; tone?: 'accent' | 'danger' | 'ink' }[] = [];
  if (salesQ.data) {
    kpis.push({
      key: 'sales-month',
      label: 'Vendas no mês',
      value: formatCurrency(salesThisMonth.reduce((sum, sale) => sum + sale.saleValue, 0)),
      tone: 'ink',
    });
  }
  if (vehiclesQ.data) {
    kpis.push({ key: 'avail', label: 'Veículos disponíveis', value: String(vehicles.filter((v) => v.status === 'AVAILABLE').length) });
    kpis.push({ key: 'stock', label: 'Valor do estoque', value: formatCurrency(vehicles.filter((v) => STOCK_VALUE_STATUSES.includes(v.status)).reduce((s, v) => s + v.price, 0)), tone: 'ink' });
  }
  if (leadsQ.data) kpis.push({ key: 'leads', label: 'Leads em aberto', value: String(leadsQ.data.filter((l) => l.stage !== 'WON' && l.stage !== 'LOST').length) });
  if (proposalsQ.data) kpis.push({ key: 'props', label: 'Propostas em aberto', value: String(proposalsQ.data.filter((p) => ['DRAFT', 'PENDING_APPROVAL', 'SENT', 'ACCEPTED'].includes(p.status)).length) });
  if (entriesQ.data) {
    const pending = entriesQ.data.filter((e) => e.status === 'PENDING');
    kpis.push({ key: 'rec', label: 'A receber (pendente)', value: formatCurrency(pending.filter((e) => e.type === 'RECEIVABLE').reduce((s, e) => s + e.amount, 0)) });
    kpis.push({ key: 'pay', label: 'A pagar (pendente)', value: formatCurrency(pending.filter((e) => e.type === 'PAYABLE').reduce((s, e) => s + e.amount, 0)), tone: 'ink' });
  }
  if (casesQ.data) {
    const open = casesQ.data.filter((c) => c.status !== 'DONE');
    kpis.push({ key: 'cases', label: 'Atendimentos em aberto', value: String(open.length), tone: open.some((c) => c.dueDate < today) ? 'danger' : 'accent' });
  }

  return (
    <Screen refreshing={isRefreshing} onRefresh={retryDashboard}>
      <ImageSlot source={images.homeBanner} aspectRatio={isWide ? 3.4 : 1.7} hint="Banner da loja" overlay={!!images.homeBanner}>
        <View style={[styles.bannerContent, isWide ? styles.bannerWide : null]}>
          <View style={styles.badges}>
            <Badge label={company?.tradeName ?? 'Sem empresa'} tone="glass" />
            <Badge label={ROLE_LABELS[user.role]} tone="glass" />
          </View>
          <Txt style={[styles.bannerTitle, isWide ? styles.bannerTitleWide : null]}>
            {greeting()}, {firstName}
          </Txt>
        </View>
      </ImageSlot>

      {kpis.length > 0 ? (
        <KpiRow>
          {kpis.map((k) => (
            <Kpi key={k.key} label={k.label} value={k.value} tone={k.tone} />
          ))}
        </KpiRow>
      ) : null}

      {dashboardError ? (
        <View style={styles.errorBox}>
          <FormError message={getErrorMessage(dashboardError)} />
          <Button label="Tentar novamente" variant="secondary" size="sm" loading={isRefreshing} onPress={retryDashboard} />
        </View>
      ) : null}

      {hasPriorityAccess && (priorities.length > 0 || prioritiesLoaded) ? (
        <Section title="Atenção necessária" subtitle="Pendências que podem exigir uma ação hoje.">
          {priorities.length > 0 ? (
            <ResponsiveGrid minItemWidth={240}>
              {priorities.map((item) => (
                <Card key={item.key}>
                  <Txt variant="displayM" color={colors.danger}>{item.count}</Txt>
                  <Txt variant="label">{item.title}</Txt>
                  <Button label="Ver pendências" variant="secondary" size="sm" onPress={() => router.navigate(item.route)} />
                </Card>
              ))}
            </ResponsiveGrid>
          ) : (
            <Card>
              <Txt variant="heading">Tudo em dia</Txt>
              <Txt variant="small">Nenhuma pendência crítica encontrada nos módulos que você acessa.</Txt>
            </Card>
          )}
        </Section>
      ) : null}

      {hasQuickActions ? (
        <Section title="Ações rápidas" subtitle="Comece uma tarefa sem precisar procurar o módulo.">
          <ResponsiveGrid minItemWidth={220}>
            {can(user.role, 'vehicles:write') ? (
              <Card>
                <Txt variant="label">Cadastrar veículo</Txt>
                <Button label="Novo veículo" icon="add" size="sm" onPress={() => router.navigate('/vehicles/new')} />
              </Card>
            ) : null}
            {canViewLeads ? (
              <Card>
                <Txt variant="label">Adicionar oportunidade</Txt>
                <Button label="Novo lead" icon="add" size="sm" onPress={() => router.navigate('/crm/new')} />
              </Card>
            ) : null}
            {canViewProposals ? (
              <Card>
                <Txt variant="label">Negociar com um cliente</Txt>
                <Button label="Nova proposta" icon="add" size="sm" onPress={() => router.navigate('/sales/new')} />
              </Card>
            ) : null}
            {canViewCases ? (
              <Card>
                <Txt variant="label">Acompanhar um cliente</Txt>
                <Button label="Novo atendimento" icon="add" size="sm" onPress={() => router.navigate('/aftersales/new')} />
              </Card>
            ) : null}
          </ResponsiveGrid>
        </Section>
      ) : null}

      <Section title="Módulos" subtitle="Tudo o que o seu perfil pode acessar.">
        <ResponsiveGrid>
          {modules.map((m) => (
            <ModuleCard
              key={m.key}
              title={m.title}
              description={m.description}
              icon={m.icon}
              image={images.modules[m.key]}
              available
              onPress={() => router.navigate(m.route)}
            />
          ))}
        </ResponsiveGrid>
      </Section>

      {can(user.role, 'vehicles') ? (
        <Section title="Estoque em destaque" subtitle={featured.length > 0 ? 'Últimos veículos disponíveis.' : 'Os veículos disponíveis aparecerão aqui.'}>
          <ResponsiveGrid minItemWidth={240}>
            {featured.length > 0
              ? featured.map((vehicle) => (
                  <VehicleCard key={vehicle.id} vehicle={vehicle} onPress={() => router.navigate({ pathname: '/vehicles/[id]', params: { id: vehicle.id } })} />
                ))
              : [0, 1, 2].map((i) => <VehicleCard key={i} />)}
          </ResponsiveGrid>
        </Section>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  bannerContent: { ...fill, padding: spacing.lg, justifyContent: 'space-between' },
  bannerWide: { padding: 36 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bannerTitle: { fontFamily: fonts.display, fontSize: 40, lineHeight: 42, color: colors.onPanel },
  bannerTitleWide: { fontSize: 64, lineHeight: 64 },
  errorBox: { gap: spacing.sm },
});
