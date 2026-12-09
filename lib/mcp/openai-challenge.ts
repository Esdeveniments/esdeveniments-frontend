export function buildOpenAiChallengeResponse(token: string): Response {
  if (!token) return new Response("Not Found", { status: 404 });
  return new Response(token, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
