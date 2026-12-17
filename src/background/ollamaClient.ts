import { getConfig, getOllamaQueue, saveOllamaState } from '@/services/storage';
import type { OllamaRuntimeState } from '@/types';

interface OllamaTagsResponse {
  models?: { name: string }[];
}

interface OllamaChatResponse {
  message?: { content?: string };
}

/**
 * Ollama サーバーへの接続テストと利用可能モデル一覧の取得を行う。
 */
export async function checkOllamaConnection(
  customEndpoint?: string,
): Promise<OllamaRuntimeState> {
  const config = await getConfig();
  const endpoint = (customEndpoint ?? config.ollama.endpoint).replace(/\/+$/, '');
  const queue = await getOllamaQueue();

  try {
    const res = await fetch(`${endpoint}/api/tags`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = (await res.json()) as OllamaTagsResponse;
    const models = (data.models ?? []).map((m) => m.name).filter(Boolean);

    return saveOllamaState({
      status: 'connected',
      availableModels: models,
      queueCount: queue.length,
      lastCheckedAt: new Date().toISOString(),
      lastError: null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return saveOllamaState({
      status: queue.length > 0 ? 'queued' : 'disconnected',
      queueCount: queue.length,
      lastCheckedAt: new Date().toISOString(),
      lastError: message,
    });
  }
}

/**
 * Ollama Chat API を呼び出し、JSON 形式で応答を取得してパースする。
 */
export async function generateOllamaJson<T>(
  endpoint: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
): Promise<T> {
  const base = endpoint.replace(/\/+$/, '');
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({
      model,
      stream: false,
      format: 'json',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Ollama API エラー (${res.status}): ${text.slice(0, 150)}`);
  }

  const data = (await res.json()) as OllamaChatResponse;
  const content = data.message?.content?.trim();
  if (!content) {
    throw new Error('Ollama から空の応答が返されました。');
  }

  return JSON.parse(content) as T;
}

/**
 * Ollama Chat API を呼び出し、プレーンテキスト（Markdown 等）を取得する。
 */
export async function generateOllamaText(
  endpoint: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
): Promise<string> {
  const base = endpoint.replace(/\/+$/, '');
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(90_000),
    body: JSON.stringify({
      model,
      stream: false,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Ollama API エラー (${res.status}): ${text.slice(0, 150)}`);
  }

  const data = (await res.json()) as OllamaChatResponse;
  const content = data.message?.content?.trim();
  if (!content) {
    throw new Error('Ollama から空の応答が返されました。');
  }
  return content;
}
