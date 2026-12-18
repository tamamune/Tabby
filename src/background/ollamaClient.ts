import { getConfig, getOllamaQueue, saveOllamaState } from '@/services/storage';
import type { OllamaRuntimeState } from '@/types';

interface OllamaTagsResponse {
  models?: { name: string }[];
}

interface OllamaChatResponse {
  message?: { content?: string; thinking?: string };
  done?: boolean;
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

function parseOllamaJsonContent<T>(rawContent: string): T {
  const trimmed = rawContent.trim();
  if (!trimmed) {
    throw new Error('Ollama から空の応答が返されました。');
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1)) as T;
    }
    throw new Error('Ollama の応答を JSON として解析できませんでした。');
  }
}

/**
 * Ollama Chat API を呼び出し、JSON 形式で応答を取得してパースする。
 * onStream が指定された場合は stream: true で生成途中のテキストを逐次通知する。
 */
export async function generateOllamaJson<T>(
  endpoint: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  onStream?: (preview: string) => void,
): Promise<T> {
  const base = endpoint.replace(/\/+$/, '');
  const useStream = Boolean(onStream);
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(90_000),
    body: JSON.stringify({
      model,
      stream: useStream,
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

  if (!useStream || !res.body) {
    const data = (await res.json()) as OllamaChatResponse;
    return parseOllamaJsonContent<T>(data.message?.content ?? '');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let contentAcc = '';
  let thinkingAcc = '';
  let lastEmitAt = 0;

  const emitPreview = (force = false) => {
    if (!onStream) return;
    const now = Date.now();
    if (!force && now - lastEmitAt < 150) return;
    lastEmitAt = now;
    const preview = thinkingAcc
      ? `[思考]\n${thinkingAcc}\n\n[生成中]\n${contentAcc}`
      : contentAcc;
    if (preview) {
      onStream(preview);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let nlIndex = buffer.indexOf('\n');
    while (nlIndex !== -1) {
      const line = buffer.slice(0, nlIndex).trim();
      buffer = buffer.slice(nlIndex + 1);
      if (line) {
        try {
          const chunk = JSON.parse(line) as OllamaChatResponse;
          if (chunk.message?.thinking) thinkingAcc += chunk.message.thinking;
          if (chunk.message?.content) contentAcc += chunk.message.content;
        } catch {
          // 不完全なJSON行は無視
        }
      }
      nlIndex = buffer.indexOf('\n');
    }
    emitPreview(false);
  }

  const tail = buffer.trim();
  if (tail) {
    try {
      const chunk = JSON.parse(tail) as OllamaChatResponse;
      if (chunk.message?.thinking) thinkingAcc += chunk.message.thinking;
      if (chunk.message?.content) contentAcc += chunk.message.content;
    } catch {
      // ignore
    }
  }
  emitPreview(true);

  return parseOllamaJsonContent<T>(contentAcc);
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
