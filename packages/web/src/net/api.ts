import type {
  Note,
  PositionCard,
  PriceChart,
  ProjectInfo,
  PushKey,
  PushSubscribed,
  PushSubscribeRequest,
  PushUnsubscribeRequest,
  WorkerTask,
} from '@shared/protocol';

const getJson = <T>(path: string): Promise<T> => fetch(path).then(r => r.json() as Promise<T>);

async function request(method: string, path: string, body?: unknown): Promise<Response> {
  const res = await fetch(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res;
}

export const fetchTask = (id: string): Promise<WorkerTask> => getJson(`/api/tasks/${id}`);

export const fetchProject = (id: string): Promise<ProjectInfo> => getJson(`/api/project/${id}`);

export const fetchNotes = (): Promise<Note[]> => getJson('/api/notes');

export const fetchPositionCard = async (ticker: string): Promise<PositionCard> =>
  (await request('GET', `/api/portfolio/card?t=${encodeURIComponent(ticker)}`)).json() as Promise<PositionCard>;

export const fetchPriceChart = async (ticker: string, range: string): Promise<PriceChart> =>
  (
    await request('GET', `/api/portfolio/chart?t=${encodeURIComponent(ticker)}&range=${encodeURIComponent(range)}`)
  ).json() as Promise<PriceChart>;

export const fetchPushKey = async (): Promise<PushKey> =>
  (await request('GET', '/api/push')).json() as Promise<PushKey>;

export const savePushSubscription = async (body: PushSubscribeRequest): Promise<PushSubscribed> =>
  (await request('POST', '/api/push/subscriptions', body)).json() as Promise<PushSubscribed>;

export const removePushSubscription = async (body: PushUnsubscribeRequest): Promise<void> => {
  await request('DELETE', '/api/push/subscriptions', body);
};
