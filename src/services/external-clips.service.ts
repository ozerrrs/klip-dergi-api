import {
  ExternalClipSchema,
  ExternalClipsResponseSchema,
  type ExternalClip,
} from "../schemas/external-clips";

type InvalidRecord = {
  index: number;
  reel: string | null;
  error: string;
};

type FetchExternalClipsOptions = {
  url: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
};

export async function fetchExternalClips({
  url,
  apiKey,
  fetchImpl = fetch,
}: FetchExternalClipsOptions) {
  if (!url || !apiKey) {
    throw new Error("Dış API URL veya API anahtarı eksik.");
  }

  const response = await fetchImpl(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    throw new Error(`Dış API hatası: HTTP ${response.status}`);
  }

  const payload: unknown = await response.json();

  const envelope = ExternalClipsResponseSchema.safeParse(payload);

  if (!envelope.success) {
    throw new Error("Dış API cevabı beklenen formatta değil.");
  }

  const validClips: ExternalClip[] = [];
  const invalidRecords: InvalidRecord[] = [];

  envelope.data.klipler.forEach((record, index) => {
    const result = ExternalClipSchema.safeParse(record);

    if (result.success) {
      validClips.push(result.data);
      return;
    }

    const reel =
      typeof record === "object" &&
      record !== null &&
      "reel" in record &&
      typeof record.reel === "string"
        ? record.reel
        : null;

    invalidRecords.push({
      index,
      reel,
      error: result.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; "),
    });
  });

  return {
    validClips,
    invalidRecords,
    totalReceived: envelope.data.klipler.length,
  };
}
