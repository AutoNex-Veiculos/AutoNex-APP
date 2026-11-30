import { assertCan, session, wait } from '@/services/mock/store';
import { allCompanies } from '@/services/mock/auth.mock';
import { createLeadInternal } from '@/services/mock/crm.mock';
import { createPersistentList } from '@/services/mock/persistence';
import { loadVehicleData, vehicleRecord, vehicleRecords } from '@/services/mock/vehicles.mock';
import type { InterestPayload, Listing, PublicStore, StorefrontSettings } from '@/types/storefront';
import type { Vehicle } from '@/types/vehicle';

type DbStorefront = {
  companyId: string;
  settings: StorefrontSettings;
  publishedVehicleIds: string[];
};

const storefrontStore = createPersistentList<DbStorefront>('storefronts', [
  {
    companyId: 'c1',
    settings: {
      storeName: 'AutoNex Demo Veículos',
      slug: 'autonex-demo',
      whatsapp: '(11) 99999-0000',
      about: 'Seminovos revisados, com procedência e garantia.',
      published: true,
    },
    publishedVehicleIds: ['v1', 'v3', 'v5'],
  },
]);

const loadStorefrontData = () => storefrontStore.load();

const slugify = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function storefrontFor(companyId: string): DbStorefront {
  const existing = storefrontStore.data.find((storefront) => storefront.companyId === companyId);
  if (existing) return existing;
  const company = allCompanies().find((c) => c.id === companyId);
  const created: DbStorefront = {
    companyId,
    settings: {
      storeName: company?.tradeName ?? 'Minha loja',
      slug: slugify(company?.tradeName ?? companyId),
      published: false,
    },
    publishedVehicleIds: [],
  };
  storefrontStore.data.push(created);
  return created;
}

const settingsFor = (companyId: string) => storefrontFor(companyId).settings;

const toListing = (companyId: string) => (record: ReturnType<typeof vehicleRecords>[number]): Listing => {
  const { companyId: _c, ...vehicle } = record;
  return {
    vehicle: vehicle as Vehicle,
    published: storefrontFor(companyId).publishedVehicleIds.includes(record.id),
  };
};

export async function getSettings(): Promise<StorefrontSettings> {
  await wait(200);
  await loadStorefrontData();
  const { user, companyId } = await session();
  assertCan(user.role, 'marketing', 'Você não tem permissão para gerenciar a vitrine.');
  return { ...settingsFor(companyId) };
}

export async function saveSettings(payload: StorefrontSettings): Promise<StorefrontSettings> {
  await wait();
  await loadStorefrontData();
  const { user, companyId } = await session();
  assertCan(user.role, 'marketing', 'Você não tem permissão para gerenciar a vitrine.');
  if (!/^[a-z0-9-]{3,40}$/.test(payload.slug)) throw new Error('O endereço deve ter de 3 a 40 letras minúsculas, números ou hífens.');
  for (const company of allCompanies()) {
    if (company.id !== companyId && settingsFor(company.id).slug === payload.slug) throw new Error('Este endereço já está em uso.');
  }
  storefrontFor(companyId).settings = { ...payload };
  await storefrontStore.save();
  return { ...payload };
}

export async function listListings(): Promise<Listing[]> {
  await wait();
  await loadStorefrontData();
  const { user, companyId } = await session();
  assertCan(user.role, 'marketing', 'Você não tem permissão para gerenciar a vitrine.');
  await loadVehicleData();
  return vehicleRecords(companyId)
    .filter((v) => v.status !== 'ARCHIVED' && v.status !== 'SOLD')
    .map(toListing(companyId));
}

export async function setPublished(vehicleId: string, value: boolean): Promise<void> {
  await wait(150);
  await loadStorefrontData();
  const { user, companyId } = await session();
  assertCan(user.role, 'marketing', 'Você não tem permissão para gerenciar a vitrine.');
  await loadVehicleData();
  const vehicle = vehicleRecord(companyId, vehicleId);
  if (!vehicle) throw new Error('Veículo não encontrado.');
  if (value && vehicle.status !== 'AVAILABLE') throw new Error('Só veículos disponíveis podem ser publicados.');
  const publishedVehicleIds = storefrontFor(companyId).publishedVehicleIds;
  if (value && !publishedVehicleIds.includes(vehicleId)) publishedVehicleIds.push(vehicleId);
  else if (!value) {
    const index = publishedVehicleIds.indexOf(vehicleId);
    if (index >= 0) publishedVehicleIds.splice(index, 1);
  }
  await storefrontStore.save();
}

function findStore(slug: string) {
  for (const company of allCompanies()) {
    const s = settingsFor(company.id);
    if (s.slug === slug && s.published) return { companyId: company.id, settings: s };
  }
  return null;
}

// Público: sem login. Só devolve veículos disponíveis e publicados, sem custos nem placa.
export async function getPublicStore(slug: string): Promise<PublicStore> {
  await wait();
  await loadStorefrontData();
  await loadVehicleData();
  const found = findStore(slug);
  if (!found) throw new Error('Loja não encontrada.');
  const publishedVehicleIds = storefrontFor(found.companyId).publishedVehicleIds;
  const vehicles = vehicleRecords(found.companyId)
    .filter((v) => v.status === 'AVAILABLE' && publishedVehicleIds.includes(v.id))
    .map((v) => ({
      id: v.id,
      brand: v.brand,
      model: v.model,
      version: v.version,
      yearManufacture: v.yearManufacture,
      yearModel: v.yearModel,
      mileage: v.mileage,
      color: v.color,
      fuel: v.fuel,
      transmission: v.transmission,
      price: v.price,
      description: v.description,
      imageUrl: v.imageUrl,
    }));
  return { storeName: found.settings.storeName, slug, whatsapp: found.settings.whatsapp, about: found.settings.about, vehicles };
}

export async function submitInterest(slug: string, payload: InterestPayload): Promise<void> {
  await wait();
  await loadStorefrontData();
  await loadVehicleData();
  const found = findStore(slug);
  if (!found) throw new Error('Loja não encontrada.');
  await createLeadInternal(
    found.companyId,
    { name: payload.name, type: 'PERSON', phone: payload.phone, source: 'Vitrine', vehicleId: payload.vehicleId, note: payload.message },
    'Vitrine online',
  );
}
