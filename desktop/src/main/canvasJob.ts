// Keep canvas request IDs in their own namespace so the template survives retries and restarts.
const PREFIX = "canvas:";

export function canvasJobRequestId(id: string): string {
  return PREFIX + id;
}

export function isCanvasJob(job: { clientRequestId?: string | null }): boolean {
  return job.clientRequestId?.startsWith(PREFIX) ?? false;
}
