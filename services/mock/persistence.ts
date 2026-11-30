import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const STORAGE_PREFIX = 'autonex.mock.data.v1.';

async function getStoredValue(key: string): Promise<string | null> {
  if (Platform.OS === 'web' && typeof localStorage === 'undefined') return null;
  return AsyncStorage.getItem(key);
}

async function setStoredValue(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web' && typeof localStorage === 'undefined') {
    throw new Error('Não é possível salvar os dados de demonstração fora do navegador.');
  }
  await AsyncStorage.setItem(key, value);
}

export function createPersistentList<T>(name: string, initialData: T[]) {
  const key = `${STORAGE_PREFIX}${name}`;
  const data = [...initialData];
  let loadPromise: Promise<void> | null = null;
  let pendingWrite: Promise<void> = Promise.resolve();

  function load(): Promise<void> {
    if (!loadPromise) {
      loadPromise = (async () => {
        const stored = await getStoredValue(key);
        if (stored === null) return;

        let parsed: unknown;
        try {
          parsed = JSON.parse(stored);
        } catch {
          throw new Error(`Os dados locais de demonstração (${name}) estão inválidos.`);
        }
        if (!Array.isArray(parsed)) throw new Error(`Os dados locais de demonstração (${name}) estão inválidos.`);
        data.splice(0, data.length, ...(parsed as T[]));
      })();
    }
    return loadPromise;
  }

  async function save(): Promise<void> {
    await load();
    const snapshot = JSON.stringify(data);
    const write = pendingWrite.catch(() => undefined).then(() => setStoredValue(key, snapshot));
    pendingWrite = write;
    await write;
  }

  return { data, load, save };
}
