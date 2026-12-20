import { config } from '../config.js';
export async function aiRequest(endpoint, body, signal) {
  const response = await fetch(`${config.ai}/${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Service-Key': config.aiKey
    },
    body: JSON.stringify(body),
    signal: signal || AbortSignal.timeout(7200000)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'AI processing failed. Check AI service logs.');
  return result;
}
