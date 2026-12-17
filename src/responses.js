/**
 * Sends the request to Ollama and yields each response as it arrives.
 *
 * - streaming request: yields many small responses
 * - non-streaming request: yields exactly one response with the full reply
 *
 * This hides the difference so callers can always use `for await`.
 */
export async function* readResponses(client, request) {
  if (!request.stream) {
    yield await client.chat(request);
    return;
  }

  const responseStream = await client.chat(request);
  for await (const response of responseStream) {
    yield response;
  }
}
